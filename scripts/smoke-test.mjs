// 화면 점검: 정적 서버로 앱을 띄워 모든 화면을 열고, 페이지 오류가 하나라도 나면 실패
// 실행: npm i --no-save playwright && npx playwright install chromium && node scripts/smoke-test.mjs
//   (설치된 Chrome 사용: npm i --no-save playwright-core && CHROMIUM_PATH=/usr/bin/google-chrome node scripts/smoke-test.mjs)
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

function findLocalBrowser() {
  const candidates = [
    process.env.CHROMIUM_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ].filter(Boolean);
  return candidates.find(p => fs.existsSync(p));
}

function createCdpChromium() {
  return {
    async launch(opts = {}) {
      const exe = opts.executablePath || findLocalBrowser();
      if (!exe) throw new Error('Playwright or local Chrome/Chromium not found');
      const port = 9300 + Math.floor(Math.random() * 500);
      const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb1000-smoke-'));
      const proc = spawn(exe, [
        '--headless=new',
        `--remote-debugging-port=${port}`,
        `--user-data-dir=${userDataDir}`,
        '--disable-gpu',
        '--no-first-run',
        'about:blank'
      ]);
      for (let i = 0; i < 40; i++) {
        try {
          const r = await fetch(`http://127.0.0.1:${port}/json/version`);
          if (r.ok) break;
        } catch {}
        await new Promise(r => setTimeout(r, 100));
      }
      return {
        async newPage({ viewport, hasTouch } = {}) {
          const targets = await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json());
          const target = targets.find(t => t.type === 'page') || (await fetch(`http://127.0.0.1:${port}/json/new`, { method: 'PUT' }).then(r => r.json()));
          const ws = new WebSocket(target.webSocketDebuggerUrl);
          await new Promise(r => { ws.onopen = r; });
          let seq = 1, currentUrl = 'about:blank';
          const pending = new Map(), listeners = { pageerror: [], dialog: [] };
          ws.onmessage = ev => {
            const msg = JSON.parse(ev.data);
            if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
            if (msg.method === 'Runtime.exceptionThrown') {
              const text = msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'Uncaught exception';
              listeners.pageerror.forEach(fn => fn(new Error(text)));
            }
            if (msg.method === 'Page.javascriptDialogOpening') {
              listeners.dialog.forEach(fn => fn({ dismiss: () => send('Page.handleJavaScriptDialog', { accept: false }) }));
            }
          };
          const send = (method, params = {}) => new Promise(resolve => {
            const id = seq++; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params }));
          });
          await send('Page.enable');
          await send('Runtime.enable');
          if (viewport) await send('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: viewport.width < 768 });
          if (hasTouch) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
          return {
            on(evt, fn) { if (listeners[evt]) listeners[evt].push(fn); },
            url() { return currentUrl; },
            async goto(url) { currentUrl = url; await send('Page.navigate', { url }); await new Promise(r => setTimeout(r, 400)); },
            async evaluate(fn, arg) {
              const expr = typeof fn === 'function' ? `(${fn.toString()})(${arg === undefined ? '' : JSON.stringify(arg)})` : String(fn);
              const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
              return res.result?.result?.value;
            },
            async waitForFunction(fn, _arg, { timeout = 30000 } = {}) {
              const deadline = Date.now() + timeout;
              while (Date.now() < deadline) {
                if (await this.evaluate(fn)) return;
                await new Promise(r => setTimeout(r, 100));
              }
              throw new Error('waitForFunction timeout');
            },
            async waitForTimeout(ms) { await new Promise(r => setTimeout(r, ms)); },
            async close() { ws.close(); }
          };
        },
        async close() {
          proc.kill();
          try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
        }
      };
    }
  };
}

let chromium;
try { ({ chromium } = await import('playwright')); }
catch { try { ({ chromium } = await import('playwright-core')); } catch { chromium = createCdpChromium(); } }

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
// 프록시를 거쳐야 CDN(글꼴·아이콘)에 닿는 환경에서는 프록시를 쓰고, 이 정적 서버만 직접 연결
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const host = proxy ? 'smoke.test' : '127.0.0.1';
const base = `http://${host}:${server.address().port}/`;

const views = ['home', 'search', 'situations', 'navigator', 'year', 'quiz', 'card', 'mybox', 'start', 'tools-doc', 'tools-class', 'tools-board', 'tools-edutech', 'timetable', 'tools-record', 'counsel', 'attendance'];
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  ...(proxy ? { proxy: { server: proxy, bypass: host }, args: ['--ignore-certificate-errors', `--host-resolver-rules=MAP ${host} 127.0.0.1`] } : {}),
});
const failures = [];
let searchCases = 0;
// SMOKE_WIDTH=390 처럼 주면 그 크기만 검사 (세 크기를 동시에 돌려 시간을 줄일 때)
const only = Number(process.env.SMOKE_WIDTH) || 0;
const viewports = [{ width: 1366, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 640 }].filter(v => !only || v.width === only);
if (!viewports.length) throw new Error('SMOKE_WIDTH는 1366, 390, 320 중 하나여야 합니다');
for (const viewport of viewports) {
  const mobile = viewport.width < 768;
  const page = await browser.newPage({ viewport, isMobile: mobile, hasTouch: mobile });
  page.on('pageerror', err => failures.push(`${viewport.width}px ${page.url()}: ${err.message}`));
  page.on('dialog', d => d.dismiss());
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof router !== 'undefined' && document.querySelector('#app-view')?.textContent.length > 50, null, { timeout: 30000 });
  // 보안 정책 위반이나 연결되지 않은 버튼이 있으면 실패로 봄
  await page.evaluate(() => {
    window.__blocked = [];
    document.addEventListener('securitypolicyviolation', e => window.__blocked.push(`CSP ${e.violatedDirective} ${e.blockedURI}`));
    const warn = console.warn; console.warn = (...a) => { if (/동작/.test(String(a[0]))) window.__blocked.push(a.join(' ')); warn(...a); };
    window.__checkActions = () => [...document.querySelectorAll('*')].flatMap(el => [...el.attributes].filter(a => a.name.startsWith('data-on-') || a.name === 'data-act').filter(a => a.name === 'data-act' ? !uiFunction(a.value) : a.value && !(parseUiCalls(a.value) || []).every(c => c.name.startsWith('event.') || uiFunction(c.name)) || (a.name !== 'data-act' && a.value && !parseUiCalls(a.value))).map(a => `${a.name}="${a.value.slice(0, 80)}"`));
  });
  for (const view of views) {
    await page.evaluate(v => router.navigate(v), view);
    await page.waitForTimeout(150);
    const text = await page.evaluate(() => document.getElementById('app-view').textContent);
    for (const bad of await page.evaluate(() => window.__checkActions())) failures.push(`${viewport.width}px ${view}: button is not connected: ${bad}`);
    if (text.includes('화면 로딩 오류')) failures.push(`${viewport.width}px ${view}: error screen shown`);
    // 휴대폰에서 화면이 옆으로 밀리면(가로 넘침) 버튼이 화면 밖으로 나가므로 실패로 봄
    const overflow = await page.evaluate(() => { const a = document.getElementById('app-view'); return a.scrollWidth - a.clientWidth; });
    if (overflow > 1) failures.push(`${viewport.width}px ${view}: content is ${overflow}px wider than the screen`);
  }
  // 홈: 분야별 바로가기·곧 바뀌는 법령·목록 창이 열리고, 홈에서 뺀 기능이 전체 메뉴에 남아 있는지
  const homeIssues = await page.evaluate(() => {
    const issues = [], modal = document.getElementById('setup-wizard-modal'), body = document.getElementById('setup-wizard-content');
    router.navigate('home');
    if (document.querySelectorAll('.home-tiles button').length !== 5) issues.push('home must show 5 sections');
    if (!/근거 법령 조문 \d+곳 확인/.test(document.querySelector('.home-hero').textContent)) issues.push('home must show when the laws were checked');
    const laws = upcomingLaws(new Date(2026, 11, 25));
    if (!laws.length || upcomingLaws(new Date(2099, 0, 1)).length) issues.push('upcoming laws must drop out after their date');
    if (startedLaws(new Date(2027, 0, 10)).length !== 1 || startedLaws(new Date(2027, 1, 5)).length) issues.push('started laws must stay for a month');
    for (const [name, open] of [['laws', () => openUpcomingLaws()], ...['records', 'monthly', 'pins', 'first'].map(k => [k, () => openHomeSheet(k)])]) {
      open(); if (modal.classList.contains('hidden') || !document.getElementById('setup-wizard-title')) issues.push(`${name}: list window must open`);
      for (const bad of window.__checkActions()) issues.push(`${name}: button is not connected: ${bad}`);
      if (body.scrollWidth > body.clientWidth + 1) issues.push(`${name}: list window overflows`);
      closeSetupWizard();
    }
    // 없앤 화면의 옛 주소는 검색으로, 교사의 1년은 휴대폰에서 이번 달만 펼침, 양식을 고르면 이름과 복사 버튼이 화면 안에 보임
    for (const [old, param] of [['map', null], ['career', '승진']]) { const was = location.hash; history.replaceState(null, '', `#view=${old}`); const to = parseHash(); history.replaceState(null, '', was || '#'); if (to.view !== 'search' || to.param !== param) issues.push(`old address ${old} must open search`); }
    const wide = innerWidth >= 768, area = document.getElementById('app-view').getBoundingClientRect();
    router.navigate('year');
    const openMonths = document.querySelectorAll('.year-month[open]').length, nowMonth = document.querySelector('.year-month.is-now');
    if (document.querySelectorAll('.year-month').length !== 12 || openMonths !== (wide ? 12 : 1) || !nowMonth?.open) issues.push(`year screen opened ${openMonths} months`);
    router.navigate('tools-doc'); document.querySelectorAll('.doc-pick-item')[2].click();
    const inView = el => { const r = el.getBoundingClientRect(); return r.height > 0 && r.top >= area.top - 2 && r.bottom <= area.bottom + 2; };
    const copyButton = [...document.querySelectorAll('#doc-page [data-act="copyDocText"]')].find(el => el.getBoundingClientRect().height > 0);
    if (!document.getElementById('doc-current-title').textContent || ![document.getElementById('doc-current-title'), document.querySelector('.doc-var-input'), copyButton].every(inView)) issues.push('a chosen form must show its name, first blank and copy button at once');
    const typed = document.querySelector('.doc-var-input'); typed.value = '확인'; typed.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('doc-change').click();
    if (!inView(document.querySelector('.doc-pick-item')) || document.querySelector('.doc-var-input').value !== '확인') issues.push('reopening the form list must keep what was typed');
    // 기록 화면: 빠진 칸 표시, 저장한 기록이 바로 보임, 문장 조각을 눌러도 화면이 튀지 않음, 시간표 칸이 넉넉함
    const keep = Object.fromEntries(['class_names', 'counsel_records', 'attendance_evidence', 'record_drafts', 'timetable'].map(k => [k, Storage.get(k, null)]));
    Storage.set('class_names', '1.강하늘, 2.김바다, 4.박별'); Storage.set('counsel_records', []); Storage.set('attendance_evidence', []); Storage.set('record_drafts', {});
    const scroller = document.getElementById('app-view'), press = label => [...document.querySelectorAll('#app-view button')].find(b => b.textContent.trim() === label && b.getBoundingClientRect().height > 0)?.click();
    for (const [view, student, fill] of [['counsel', 'cs-student', () => { document.getElementById('cs-topic').value = '교우관계'; }], ['attendance', 'att-student', () => {}]]) {
      router.navigate(view); press('기록 저장'); const field = document.getElementById(student);
      if (field.getAttribute('aria-invalid') !== 'true' || document.activeElement !== field || !document.getElementById(`${student}-error`)) issues.push(`${view}: a missing name must be marked on its field`);
      for (const name of ['1.강하늘', '김바다', '강하늘']) { if (!document.getElementById(student).getBoundingClientRect().height) press('새 상담 기록 쓰기'); document.getElementById(student).value = name; fill(); press('기록 저장'); }
      const saved = document.querySelector('.rec.is-new'); if (!saved || !inView(saved) || !saved.textContent.includes('강하늘') || /1\.강하늘/.test(scroller.textContent)) issues.push(`${view}: the saved record must be shown at once under one name`);
    }
    router.navigate('tools-record'); switchRecordStudent('박별'); const phrase = [...document.querySelectorAll('.phrase')].filter(b => b.getBoundingClientRect().height > 0)[2]; phrase.scrollIntoView({ block: 'end', behavior: 'instant' }); const at = scroller.scrollTop; phrase.click();
    const edit = document.getElementById('record-editor');
    if (!edit.value.includes(phrase.dataset.p) || Math.abs(scroller.scrollTop - at) > 2 || !phrase.classList.contains('is-used')) issues.push('a phrase must be added without moving the screen');
    if (innerWidth < 1024 && !inView(edit)) issues.push('the record editor must stay visible while choosing phrases');
    if (!document.querySelector('.record-edit label').textContent.startsWith('4. 박별')) issues.push('student numbers must stay as written');
    router.navigate('timetable'); const subject = [...document.querySelectorAll('#app-view input[type=text]')].find(el => el.getBoundingClientRect().height > 0);
    if (subject.getBoundingClientRect().width < (wide ? 60 : 150)) issues.push('timetable cells are too narrow');
    // 창은 모두 '닫기' 글자 버튼, 빠른 이동은 처음에 8개만, 우리 반 정보는 창 한 곳에서만 고침
    for (const [name, open, shut] of [['calc', () => openCalcModal(), closeSetupWizard], ['class info', () => openSetupWizard(), closeSetupWizard], ['year prep', () => openYearPrep(), closeSetupWizard], ['feedback', () => openFeedback('error'), closeSetupWizard], ['audit', () => openRecordAudit(), closeSetupWizard], ['term', () => openDetail(3), () => closeModal(true)]]) {
      open(); const box = [...document.querySelectorAll('[role="dialog"]')].find(d => !d.classList.contains('hidden')), shutButton = [...box.querySelectorAll('button')].find(b => b.textContent.trim() === '닫기');
      if (!shutButton || shutButton.getBoundingClientRect().height < 44) issues.push(`${name}: the window needs a 닫기 button`);
      shut();
    }
    const shown = id => (document.getElementById(id)?.getBoundingClientRect().height || 0) > 0;
    router.navigate('tools-doc', 't7'); if (shown('tpl-edit-btn') || shown('tpl-del-btn') || !shown('tpl-copy-btn')) issues.push('built-in forms can be copied but not edited or deleted');
    router.navigate('mybox', 'settings'); if ([...document.querySelectorAll('#app-view [data-act="openSetupWizard"]')].filter(b => b.getBoundingClientRect().height > 0).length !== 1) issues.push('settings must show one class info button');
    openCommandPalette(); if (document.querySelectorAll('#command-palette-list button').length !== 8) issues.push('quick menu must start with 8 items'); closeCommandPalette();
    router.navigate('mybox', 'settings'); if ([...document.querySelectorAll('#app-view input')].some(el => el.value === getSettings().schoolName && el.value)) issues.push('class info must be edited in one place');
    pendingRecordDraft = null; recordStudent = ''; counselFormOpen = false; for (const [k, v] of Object.entries(keep)) { if (v === null) localStorage.removeItem(Storage.PREFIX + k); else Storage.set(k, v); }
    for (const view of ['counsel', 'attendance']) { router.navigate(view); if (document.querySelectorAll('#app-view [data-save-badge]').length !== 1) issues.push(`${view}: storage notice must appear once`); }
    router.navigate('home');
    const menu = document.getElementById('mobile-menu-modal').textContent;
    for (const word of ['내 고정핀', '빠른 이동', '이달의 브리핑', '출석·병가 계산기', '교직력 테스트', '역할별 시작 코스', '오늘 우리 반']) if (!menu.includes(word)) issues.push(`full menu must keep ${word}`);
    return issues;
  });
  failures.push(...homeIssues.map(issue => `${viewport.width}px: ${issue}`));
  // '뒤로': 열린 창만 닫히고 화면은 그대로, 창에서 다른 화면으로 갔다가 뒤로 오면 원래 화면. 글자 크기 설정은 홈에도 적용
  const backIssues = await page.evaluate(async () => {
    const issues = [], wait = ms => new Promise(done => setTimeout(done, ms)), closed = id => document.getElementById(id).classList.contains('hidden');
    const back = async () => { history.back(); await wait(120); };
    router.navigate('year'); await wait(30); router.navigate('home'); await wait(30);
    for (const [name, open, id] of [['SOS', () => openSosModal(), 'setup-wizard-modal'], ['list', () => openHomeSheet('records'), 'setup-wizard-modal'], ['menu', () => openMobileMenu(), 'mobile-menu-modal'], ['palette', () => openCommandPalette(), 'command-palette-modal']]) {
      open(); await wait(30); await back();
      if (router.current !== 'home' || !closed(id)) issues.push(`Back must close only the ${name} window`);
    }
    openSosModal(); await wait(30); closeSetupWizard(); await wait(120); // 닫기 단추로 닫으면 '뒤로' 칸이 남지 않아야 함
    openHomeSheet('records'); await wait(30); closeSetupWizard(); router.navigate('counsel'); await wait(60); await back();
    if (router.current !== 'home') issues.push(`Back from a screen opened in a window must return home (now ${router.current})`);
    await back(); if (router.current !== 'year') issues.push(`closed windows must not leave extra Back steps (now ${router.current})`);
    router.navigate('home'); const px = () => parseFloat(getComputedStyle(document.querySelector('.home-row')).fontSize), base = px();
    setFontScale('120'); if (px() < base * 1.15) issues.push('font size setting must reach the home screen'); setFontScale('100');
    return issues;
  });
  failures.push(...backIssues.map(issue => `${viewport.width}px: ${issue}`));
  // 우리 학교 팩·물어볼 것·오늘 우리 반: 저장 → 홈에 보임 → 담당자 표시까지, 일정이 많아도 마감이 가려지지 않는지
  const schoolIssues = await page.evaluate(() => {
    const issues = [], day = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
    const before = ['school_pack', 'ask_notes', 'reply_deadlines'].map(k => [k, Storage.get(k, null)]);
    saveSchoolPack({ name: '시험초', contacts: [{ duty: '학교 행사', who: '행사부' }, { duty: '현장체험학습', who: '학년부장' }], events: Array.from({ length: 12 }, (_, i) => ({ date: day(i), title: `학교 일정 ${i}` })) });
    Storage.set('reply_deadlines', [{ title: '회신 마감 시험', date: day(10), done: false }]);
    Storage.set('ask_notes', [{ id: 'q1', text: '질문 시험', who: '', done: false, at: day(0) }]);
    router.navigate('home');
    const agenda = document.getElementById('weekly-agenda').textContent;
    if (!agenda.includes('회신 마감 시험')) issues.push('school events must not hide reply deadlines on home');
    if (!agenda.includes('물어볼 것 1개')) issues.push('open questions must show on home');
    if (!agenda.includes('학교 일정 0') || !/외 9개/.test(agenda)) issues.push('home must show school events and how many are hidden');
    router.navigate('mybox', 'pack');
    if (document.getElementById('school-pack-card')?.hidden !== false) issues.push('school pack card must be visible from its shortcut');
    openSchoolPackPreview(getSchoolPack());
    if (!document.getElementById('setup-wizard-content').textContent.includes('시험초')) issues.push('shared pack preview must open');
    closeSetupWizard();
    router.navigate('mybox', 'ask');
    if (!document.getElementById('ask-notes-card')?.textContent.includes('질문 시험')) issues.push('question note must be listed');
    const overlay = document.getElementById('present-overlay'); overlay.requestFullscreen = undefined; // 전체 화면 전환이 뒤 초점 검사에 끼어들지 않게
    openPresent('today');
    if (!document.querySelector('#present-overlay #present-memo-input') || document.querySelector('#present-overlay .now-clock')?.textContent === '--:--') issues.push('today board must render with a clock');
    closePresent(); delete overlay.requestFullscreen;
    before.forEach(([k, v]) => { if (v === null) localStorage.removeItem('eb_1000_final_' + k); else Storage.set(k, v); });
    return issues;
  });
  failures.push(...schoolIssues.map(issue => `${viewport.width}px: ${issue}`));
  // 교사가 실제로 쓸 말로 검색했을 때 맞는 내용이 앞쪽에 나오는지 (scripts/search-cases.json)
  if (viewport.width === 1366 || only) {
    const cases = JSON.parse(fs.readFileSync(path.join(root, 'scripts/search-cases.json'), 'utf8'));
    const missed = await page.evaluate(list => list.map(({ q, want }) => {
      router.navigate('search', q);
      const view = document.getElementById('app-view'), found = [];
      const read = el => {
        const term = (el.dataset.onClick || '').match(/openDetail\((\d+)\)/);
        found.push(term ? `term:${canonicalTermId(Number(term[1]))}` : el.dataset.publicId || (el.dataset.navParam ? `doc:${el.dataset.navParam}` : `view:${el.dataset.nav}`));
      };
      view.querySelectorAll('#search-featured-result button[data-on-click], #search-related-results button').forEach(read);
      [...view.querySelectorAll('#search-results-grid .search-term-card')].slice(0, 4).forEach(read);
      return want.some(w => found.includes(w)) ? null : `검색 '${q}': ${want.join(' 또는 ')}가 앞쪽에 없음 (나온 것: ${found.slice(0, 5).join(', ') || '없음'})`;
    }).filter(Boolean), cases);
    failures.push(...missed.map(m => `${viewport.width}px: ${m}`));
    searchCases = cases.length;
  }
  // 용어 창의 '관련 도구와 양식': 표(TERM_TOOLS)에 적은 것이 모두, 그것만 보임
  failures.push(...(await page.evaluate(() => DB.filter(d => !d._baseId && !d._generated).flatMap(d => {
    const want = (TERM_TOOLS[d.id] || '').split(' ').filter(Boolean).length; openDetail(d.id, false);
    const head = [...document.querySelectorAll('#modal-content h3')].find(h => h.textContent === '관련 도구와 양식');
    const got = head ? head.closest('section').querySelectorAll('.term-link').length : 0;
    const ask = [...document.querySelectorAll('#modal-content h3')].find(h => h.textContent === '누구에게 물어볼까요?')?.closest('section').querySelectorAll('p b') || [];
    const askWant = [d.partner?.school, d.partner?.external].filter(Boolean).length;
    if (!askWant || ask.length !== askWant) return [`term:${d.id} ${d.keyword}: 문의처 ${askWant}줄이어야 하는데 ${ask.length}줄`];
    return got === want && !!head === want > 0 ? [] : [`term:${d.id} ${d.keyword}: 도구 링크 ${want}개여야 하는데 ${got}개`];
  }))).map(m => `${viewport.width}px: ${m}`));
  await page.evaluate(() => openDetail(1)); await page.waitForTimeout(150);
  // Both base and supplemental terms must display their own verified sources.
  for (const id of [39, 71, 78, 135, 150, 3003, 3007]) {
    const rendered = await page.evaluate(termId => {
      openDetail(termId);
      const panel = document.querySelector('#modal-content [aria-label="내용 확인 정보"]');
      return /공식 근거와 대조 완료|학년도 지침 기준/.test(panel?.textContent || '') && !!panel.querySelector('a[href^="https://"]');
    }, id);
    if (!rendered) failures.push(`${viewport.width}px term:${id}: verified content panel or source link missing`);
  }
  const contentReviewWorks = await page.evaluate(() => {
    const checkedPanel = selector => {
      const details = [...document.querySelectorAll(selector)].find(d => d.querySelector('[aria-label="내용 확인 정보"]'));
      if (!details) return false;
      details.querySelector('summary').click();
      const panel = details.querySelector('[aria-label="내용 확인 정보"]');
      return details.open && /공식 근거와 대조 완료|학년도 지침 기준/.test(panel?.textContent || '') && !!panel.querySelector('a[href^="https://"]');
    };
    router.navigate('situations', 'situation:01');
    const situation = checkedPanel('[id="situation-situation:01"] details');
    router.navigate('navigator', 'workflow:01');
    const workflow = checkedPanel('[id="course-workflow:01"] details');
    return situation && workflow;
  });
  if (!contentReviewWorks) failures.push(`${viewport.width}px: reviewed situation or workflow source missing`);
  const savedSituationWorks = await page.evaluate(() => {
    const id = 'situation:01';
    const saved = '2026-10-19T09:00:00.000Z';
    Storage.set('situation_runs', { [id]: { startedAt: saved, checks: { s0: saved } } });
    openSituationRun(id);
    const modal = document.querySelector('#setup-wizard-content');
    const legacyCheckSeparated = !modal.querySelector('input:checked') && modal.textContent.includes('순서가 새로 바뀌었으니');
    const firstStep = modal.querySelector('input[data-step-key^="s:"]');
    if (!firstStep) return false;
    const key = firstStep.dataset.stepKey;
    firstStep.click();
    const checks = Storage.get('situation_runs', {})[id].checks;
    return legacyCheckSeparated && checks.s0 === saved && typeof checks[key] === 'string' && modal.querySelectorAll('input:checked').length === 1;
  });
  if (!savedSituationWorks) failures.push(`${viewport.width}px: situation checklist attached a saved check to the wrong step`);
  if (mobile) {
    const mobileIssues = await page.evaluate(async useDark => {
      const issues = [];
      const app = document.getElementById('app-view');
      const oldTheme = Storage.get('theme_mode', 'light');
      Storage.set('situation_runs', {});
      if (useDark) setThemeMode('dark', true);
      const firstScreen = node => {
        const bounds = node?.getBoundingClientRect();
        const appBounds = app.getBoundingClientRect();
        const bottom = document.querySelector('.editorial-bottom-nav').getBoundingClientRect().top;
        return bounds && bounds.height >= 40 && bounds.top >= appBounds.top - 1 && bounds.bottom <= Math.min(appBounds.bottom, bottom) &&
          bounds.left >= appBounds.left && bounds.right <= appBounds.right;
      };
      router.navigate('home');
      const input = document.getElementById('home-search-input');
      if (!firstScreen(input.form) || !firstScreen(input) || !firstScreen(document.getElementById('home-sos'))) issues.push('home search and SOS must fit the first screen');
      input.value = '학생이 다쳤어요';
      input.form.requestSubmit();
      const firstResult = () => document.querySelector('#search-featured-result article');
      const initialResult = firstResult();
      if (initialResult?.dataset.resultKind !== 'situation' || !firstScreen(initialResult) || document.elementFromPoint(...(r => [r.left + 40, r.top + r.height / 2])(initialResult.querySelector('p').getBoundingClientRect())) !== initialResult.querySelector('button') /* 카드 어디를 눌러도 열림 */) {
        issues.push('student injury should open with a visible situation action');
      } else {
        initialResult.querySelector('button').click();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const injury = document.getElementById('situation-situation:01');
        const action = injury?.querySelector('[data-situation-start]');
        if (!injury?.querySelector('.situation-first') || !firstScreen(action)) issues.push('injury checks and action must be easy to reach');
        action?.click();
        const modal = document.getElementById('setup-wizard-content');
        if (document.getElementById('setup-wizard-modal').classList.contains('hidden') || !modal.querySelector('[data-step-key^="s:"]')) {
          issues.push('injury action should open the checklist');
        } else {
          modal.querySelector('[data-step-key^="s:"]').click();
          closeSetupWizard();
          router.navigate('home');
          const resume = document.getElementById('home-resume-situation');
          if (resume?.dataset.publicId !== 'situation:01' || resume.previousElementSibling !== document.getElementById('home-search-input').form || !firstScreen(resume)) {
            issues.push('unfinished checklist should appear immediately below home search');
          } else {
            const homeInput = document.getElementById('home-search-input');
            homeInput.value = '작성 중인 검색어';
            resume.click();
            const unchecked = modal.querySelectorAll('input[data-step-key]:not(:checked)').length;
            for (let step = 0; step < unchecked; step++) modal.querySelector('input[data-step-key]:not(:checked)')?.click();
            if (!resume.hidden || modal.querySelectorAll('input[data-step-key]:not(:checked)').length) {
              issues.push('completing the last check should hide the home resume action immediately');
            }
            [...modal.querySelectorAll('button')].find(b => b.textContent === '닫기').click();
            if (resume.getClientRects().length || homeInput.value !== '작성 중인 검색어' || document.getElementById(homeInput.id) !== homeInput) {
              issues.push('closing a finished checklist should keep the home search input and remove the visible resume action');
            }
          }
        }
      }
      const incidentQueries = [
        ['다침', 'situation:01'],
        ['학생 다쳤어요', 'situation:01'],
        ['학폭', 'situation:03'],
        ['학폭 신고', 'situation:03'],
      ];
      for (const [query, id] of incidentQueries) {
        router.navigate('search', query);
        const result = firstResult();
        const action = result?.querySelector('button');
        if (result?.dataset.resultKind !== 'situation' || action?.dataset.publicId !== id || !firstScreen(result)) {
          issues.push(query + ': search should prioritize its situation guide on the first screen');
        }
      }
      router.navigate('situations');
      const situationsInput = document.getElementById('situation-search-input');
      for (const [query, id] of incidentQueries) {
        situationsInput.value = query;
        situationsInput.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 200));
        if (document.querySelector('#situations-grid article')?.id !== 'situation-' + id) issues.push(query + ': situation guide search should show the matching guide first');
      }
      router.navigate('search', '물건 살 때');
      const purchasing = firstResult();
      const purchaseButtons = [...(purchasing?.querySelectorAll('button') || [])];
      if (purchasing?.dataset.resultKind !== 'workflow' || !purchasing.textContent.includes('물품 구입 한 번에 끝내기') || purchaseButtons.length !== 2 || !firstScreen(purchasing)) {
        issues.push('purchase search should show the workflow and its form');
      } else {
        purchaseButtons[0].click();
        if (router.current !== 'navigator' || router.param !== 'workflow:06') issues.push('purchase workflow did not open');
        router.navigate('search', '물건 살 때');
        firstResult().querySelectorAll('button')[1].click();
        if (document.getElementById('doc-template-select')?.value !== 't12') issues.push('purchase form did not open');
      }
      router.navigate('search', '연가');
      const leave = firstResult();
      if (leave?.dataset.resultKind !== 'term' || leave.querySelector('h3')?.textContent !== '연가') issues.push('exact term search should prioritize the definition');
      else {
        leave.querySelector('button').click();
        if (document.querySelector('#modal-title')?.textContent.trim() !== '연가') issues.push('leave definition did not open');
        closeModal(false);
      }
      router.navigate('search', '상담');
      if (firstResult()) issues.push('broad queries should not label an unrelated result as the first answer');
      if (useDark) setThemeMode(oldTheme, true);
      return issues;
    }, viewport.width === 390);
    failures.push(...mobileIssues.map(issue => `${viewport.width}px: ${issue}`));
  }
  if (mobile) {
    const menuIssues = await page.evaluate(() => {
      const issues = [];
      const menu = document.getElementById('mobile-menu-modal');
      const panel = menu.querySelector('.editorial-menu-panel');
      const menuButton = document.getElementById('mob-menu');
      const menuTheme = menu.querySelector('[data-theme-toggle]');
      const headerInstall = document.querySelector('.editorial-header [data-ys-install-guide]');
      const savedTheme = Storage.get('theme_mode', 'light');
      const luminance = color => {
        const channels = color.match(/\d+/g).slice(0, 3).map(value => {
          const channel = Number(value) / 255;
          return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        });
        return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
      };
      const contrast = (text, surface) => {
        const values = [luminance(getComputedStyle(text).color), luminance(getComputedStyle(surface).backgroundColor)];
        return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
      };
      setThemeMode('light', true);
      for (const mode of ['light', 'dark']) {
        router.navigate('search');
        const hint = document.querySelector('#app-view .editorial-help');
        if (contrast(hint, document.getElementById('app-view')) < 4.5 || !getComputedStyle(hint).fontFamily.includes('Pretendard')) issues.push(mode + ': search guidance readability');
        if (document.querySelector('#app-view h2').textContent !== '검색' || document.getElementById('mob-search').getAttribute('aria-current') !== 'page') issues.push(mode + ': search route name or active tab');
        menuButton.focus();
        menuButton.click();
        const headings = [...menu.querySelectorAll('.editorial-menu-group h3')].map(h => h.textContent.trim()).join('|');
        if (headings !== '찾기|업무|수업과 기록|내 자료와 설정' || menuButton.getAttribute('aria-expanded') !== 'true') issues.push(mode + ': mobile menu groups or open state');
        if (panel.scrollWidth > panel.clientWidth + 1 || document.querySelector('.editorial-bottom-nav').scrollWidth > innerWidth) issues.push(mode + ': mobile menu overflows');
        const situation = menu.querySelector('[data-menu-view="situations"]');
        if (situation.getBoundingClientRect().height < 44 || contrast(situation, panel) < 4.5 || contrast(situation.querySelector('small'), panel) < 4.5) issues.push(mode + ': menu action size or contrast');
        situation.click();
        if (router.current !== 'situations' || !menu.classList.contains('hidden') || document.querySelector('#app-view h2').textContent !== '상황 가이드') issues.push(mode + ': menu route does not open the matching screen');
        headerInstall.focus();
        headerInstall.click();
        const appGuide = document.querySelector('.ysi-card');
        const qrButton = appGuide?.querySelector('[data-qr]');
        if (!qrButton || !document.querySelector('.editorial-header [data-qr]') || contrast(appGuide.querySelector('.ysi-sub'), appGuide) < 4.5) {
          issues.push(mode + ': app guide, guide QR or header QR is missing or hard to read');
          appGuide?.querySelector('[data-ysi-close]').click();
        } else {
          qrButton.click();
          const qrCard = document.querySelector('.yq-card');
          if (!qrCard?.querySelector('svg[role="img"]') || document.querySelector('.ysi-back')) issues.push(mode + ': the QR dialog did not open on its own');
          qrCard?.querySelector('.yq-close').click();
          if (document.activeElement !== headerInstall) issues.push(mode + ': closing the QR should restore focus');
        }
        menuButton.click();
        if (menuTheme.textContent.trim() !== (mode === 'light' ? '다크 모드' : '라이트 모드')) issues.push(mode + ': mode switch label');
        menuTheme.click();
        if (document.documentElement.classList.contains('dark') !== (mode === 'light') || menuButton.getAttribute('aria-expanded') !== 'false') issues.push(mode + ': changing mode through settings');
      }
      setThemeMode(savedTheme, true);
      return issues;
    });
    failures.push(...menuIssues.map(issue => `${viewport.width}px: ${issue}`));
  }
  if (mobile) {
    const restorationIssues = await page.evaluate(async useDark => {
      const issues = [];
      const previousTheme = Storage.get('theme_mode', 'light');
      const previousScale = getSettings().fontScale || '100';
      const app = document.getElementById('app-view');
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const firstScreen = node => {
        const bounds = node.getBoundingClientRect();
        const area = app.getBoundingClientRect();
        const nav = document.querySelector('.editorial-bottom-nav').getBoundingClientRect();
        return bounds.top >= area.top - 1 && bounds.bottom <= Math.min(nav.top, area.bottom) + 1 &&
          bounds.left >= area.left - 1 && bounds.right <= area.right + 1;
      };

      setThemeMode(useDark ? 'dark' : 'light', true);
      router.navigate('home');
      router.navigate('search');
      const input = document.getElementById('main-search-input');
      input.value = '물건 살 때';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await wait(220);
      const form = document.querySelector('#search-featured-result .term-link');
      if (!form) {
        issues.push('typed search should offer the purchase form');
      } else {
        app.scrollTo({ top: 140, behavior: 'instant' });
        const previousTop = app.scrollTop;
        form.click();
        await wait(140);
        if (router.current !== 'tools-doc' || document.getElementById('doc-template-select').value !== 't12') issues.push('purchase form did not open');
        history.back();
        await wait(420);
        const restored = document.getElementById('main-search-input');
        if (router.current !== 'search' || restored?.value !== '물건 살 때' || previousTop < 1 || Math.abs(app.scrollTop - previousTop) > 3) {
          issues.push(`browser Back did not restore typed search and scroll (${previousTop} → ${app.scrollTop})`);
        }
        if (location.hash.includes(encodeURIComponent('물건 살 때'))) issues.push('a typed search should stay out of the URL');
      }

      router.navigate('search', '전보');
      const category = [...document.querySelectorAll('#search-filters button')].find(button => button.dataset.cat === '인사·발령');
      if (category) {
        category.click();
        const sort = document.getElementById('sort-select');
        sort.value = 'name';
        sort.dispatchEvent(new Event('change'));
        const filters = document.getElementById('search-filters');
        filters.scrollLeft = 150;
        const previousFiltersLeft = filters.scrollLeft;
        app.scrollTo({ top: 220, behavior: 'instant' });
        const previousTop = app.scrollTop;
        router.navigate('year');
        await wait(140);
        history.back();
        await wait(420);
        if (document.querySelector('#search-filters [aria-pressed="true"]')?.dataset.cat !== '인사·발령' ||
            document.getElementById('sort-select')?.value !== 'name' ||
            document.getElementById('search-filters')?.scrollLeft !== previousFiltersLeft ||
            Math.abs(app.scrollTop - previousTop) > 3) issues.push('Back restoration ' + JSON.stringify({ category: document.querySelector('#search-filters [aria-pressed=true]')?.dataset.cat, sort: document.getElementById('sort-select')?.value, left: [previousFiltersLeft, document.getElementById('search-filters')?.scrollLeft], top: [previousTop, app.scrollTop], saved: history.state?.searchResults }));
      } else {
        issues.push('search category controls missing');
      }

      saveSetting('fontScale', '120');
      applyFontScale();
      router.navigate('search', '학생이 다쳤어요');
      await wait(300);
      const action = document.querySelector('#search-featured-result button');
      if (!action || !firstScreen(action)) issues.push('the primary search action must fit at 120%');
      const searchActions = document.querySelectorAll('#search-filters button:not(.is-empty), .editorial-field-action:not(.hidden)');
      if ([...searchActions].some(button => {
        const box = button.getBoundingClientRect();
        return box.width < 43.5 || box.height < 43.5;
      })) issues.push('search filter and icon touch targets must be at least 44px');

      document.getElementById('mob-menu').click();
      const shortcut = document.getElementById('menu-settings-shortcut');
      const panel = document.querySelector('.editorial-menu-panel');
      const panelBottom = panel.getBoundingClientRect().bottom;
      if (shortcut.getBoundingClientRect().bottom > panelBottom) issues.push('settings shortcut must be visible when the menu opens');
      shortcut.click();
      const menuHeader = document.querySelector('.editorial-menu-head');
      for (const control of document.querySelectorAll('#menu-settings [data-theme-toggle], #menu-settings [data-font-toggle]')) {
        const box = control.getBoundingClientRect();
        if (box.top < menuHeader.getBoundingClientRect().bottom || box.bottom > panelBottom) issues.push('settings shortcut should reveal theme and font controls');
      }
      if (document.activeElement?.id !== 'menu-settings-title') issues.push('settings shortcut should move focus to the settings group');
      closeMobileMenu();
      saveSetting('fontScale', previousScale);
      applyFontScale();
      setThemeMode(previousTheme, true);
      return issues;
    }, viewport.width === 390);
    failures.push(...restorationIssues.map(issue => `${viewport.width}px: ${issue}`));
  }
  // 창(모달)들의 버튼 연결과, 막힌 코드가 없었는지
  const leftovers = await page.evaluate(() => {
    const out = [];
    for (const m of Object.keys(YEAR_TASKS)) YEAR_TASKS[m].forEach((_, i) => { openTaskHelp(Number(m), i); out.push(...window.__checkActions().map(b => `할 일 풀이 ${m}월 ${i}: ${b}`)); });
    closeModal(false);
    openDetail(DB.find(d => d.partner).id); document.querySelector('#modal-content [data-act="openAskNoteInput"]').click();
    const ask = document.querySelector('#modal-content form'); ask.querySelector('input').value = '언제까지 하나요?'; ask.requestSubmit();
    if (!getAskNotes()[0]?.text.endsWith(': 언제까지 하나요?')) out.push('the question typed in a term window must be saved');
    localStorage.removeItem('eb_1000_final_ask_notes'); closeModal(false);
    const opens = [() => openDetail(1), () => openDetail(1001), () => openTaskHelp(3, 0), () => openSosModal(0), () => openCalcModal('duty'), () => openCalcModal('att'), () => openSetupWizard(), () => openGuideModal(), () => openCommandPalette(), () => openFeedback('error', '', ''), () => openSchoolPackEditor(), () => openBundleBuilder(), () => openPresent('today'), () => openPresent('pick'), () => openPresent('seats')];
    document.getElementById('present-overlay').requestFullscreen = undefined;
    for (const open of opens) { try { open(); } catch (e) { out.push(`${open}: ${e.message}`); } out.push(...window.__checkActions().map(b => `${open}: ${b}`)); if (isModalOpen()) closeModal(false); closeSetupWizard(); closeCommandPalette(); closePresent(); }
    return [...new Set([...out, ...window.__blocked])];
  });
  failures.push(...leftovers.map(b => `${viewport.width}px: ${b}`));
  await page.close();
}
await browser.close(); server.close();
if (failures.length) {
  console.error(failures.map(f => `✗ ${f}`).join('\n'));
  if (process.env.GITHUB_ACTIONS) failures.slice(0, 20).forEach(f => console.log(`::error title=smoke-test::${f.replace(/\n/g, ' ')}`)); // Actions 화면·API에 오류 내용 표시
  process.exit(1);
}
console.log(`Smoke test passed: ${views.length} screens × ${viewports.length} viewport size(s), school pack/agenda/question note/today board, ${searchCases} everyday searches, review panels, saved checklist, mobile home → search → guide, incident aliases, live checklist completion, search Back restoration, 120% mobile controls, menus in light and dark mode.`);
