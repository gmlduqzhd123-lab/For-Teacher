import assert from 'node:assert/strict';
import { classify } from './link-check.mjs';
import { articleText, fingerprint } from './law-check.mjs';
import { citeKey, collectCites, parseCites } from './law-cites.mjs';
import { lawChangeDate, upcomingLaws, weeklyLoad } from './review-plan.mjs';
import fs from 'node:fs';
import { APP_PARTS } from './app-parts.mjs';

// App code lives in index.html plus js/data.js and js/app-*.js (see app-parts.mjs); read them together in load order
const html = ['../index.html', '../js/data.js', ...APP_PARTS.map(f => `../${f}`)].map(file => fs.readFileSync(new URL(file, import.meta.url), 'utf8')).join('\n');
const between = (start, end) => {
  const first = html.indexOf(start);
  const last = html.indexOf(end, first);
  assert(first >= 0 && last > first, `source section: ${start}`);
  return html.slice(first, last);
};

const backup = new Function(`${between("const BACKUP_EXCLUDE", "function backupData")}; return { parseBackup, validBackupDate };`)();
const wrap = data => JSON.stringify({ app: 'gyojik-baekseo-1000', version: 3, data });
assert.deepEqual(backup.parseBackup(wrap({ bookmarks: [1, 153, 295] })), [['bookmarks', [1, 153, 295]]]);
assert.deepEqual(backup.parseBackup(wrap({ checklist_3: { 0: true, 1: false } })), [['checklist_3', { 0: true, 1: false }]]);
assert.deepEqual(backup.parseBackup(wrap({ quiz_history: [{ date: '10/19/2026', score: 80, level: 'Lv.4' }] })).length, 1);
// settings may hold the school calendar (dates) and the agenda reminder flag; situation runs hold check times only
assert.equal(backup.parseBackup(wrap({ settings: { schoolName: '한빛초', weeklyReminder: true, usageStats: false, calendar: { winterStart: '2026-12-24' } } })).length, 1);
assert.equal(backup.parseBackup(wrap({ start_courses: { active: 'newbie', done: { newbie: { 'term:3': true, 'situation:05': true } } } })).length, 1);
assert.equal(backup.parseBackup(wrap({ situation_runs: { 'situation:student-injury': { startedAt: '2026-10-25T01:00:00.000Z', checks: { s0: '2026-10-25T01:02:00.000Z' } } } })).length, 1);
for (const bad of [
  wrap({ bookmarks: {} }),
  wrap({ bookmarks: [1, '2'] }),
  wrap({ year_task_dates: { '2026_3_1': '2026-02-30' } }),
  wrap({ settings: JSON.parse('{"__proto__": {"admin": true}}') }),
  wrap({ unknown_key: [] }),
  wrap({ settings: { calendar: { winterStart: '2026-13-01' } } }),
  wrap({ settings: { weeklyReminder: 'yes', calendar: [] } }),
  wrap({ situation_runs: { x: { startedAt: 1, checks: {} } } }),
  wrap({ start_courses: { active: 'newbie', done: { newbie: { 'term:3': 'yes' } } } }),
  JSON.stringify({ app: 'other-app', version: 3, data: { bookmarks: [1] } }),
  JSON.stringify({ app: 'gyojik-baekseo-1000', version: 4, data: { bookmarks: [1] } }),
  JSON.stringify({ app: 'gyojik-baekseo-1000', version: 3, data: [] }),
]) assert.throws(() => backup.parseBackup(bad));
assert(backup.validBackupDate('2026-02-28'));
assert(!backup.validBackupDate('2026-02-30'));

const memory = new Map();
let denyWrites = false;
const storageApi = {
  getItem(key) { return memory.has(key) ? memory.get(key) : null; },
  setItem(key, value) { if (denyWrites) throw new Error('quota'); memory.set(key, value); },
  removeItem(key) { memory.delete(key); },
  get length() { return memory.size; },
  key(index) { return [...memory.keys()][index] || null; },
};
const alerts = [];
const Storage = new Function('localStorage', 'showToast', `${between('const Storage =', 'const FOOTER_HTML')}; return Storage;`)(storageApi, (...args) => alerts.push(args));
assert(Storage.set('record_drafts', { area: 'original' }));
denyWrites = true;
assert.equal(Storage.set('record_drafts', { area: 'new' }), false);
assert.deepEqual(Storage.get('record_drafts', {}), { area: 'original' });
assert(alerts.some(([, type]) => type === 'error'));
denyWrites = false;
memory.set(Storage.PREFIX + 'bookmarks', '{broken');
memory.set(Storage.LEGACY + 'bookmarks', '[153,295]');
assert.deepEqual(Storage.get('bookmarks', []), [153, 295]);
assert.equal(Storage.set('bookmarks', [11]), false);
assert.equal(memory.get(Storage.PREFIX + 'bookmarks'), '{broken');

let editor = { value: 'previous draft' };
const status = { textContent: '', innerHTML: '' };
const draftData = {};
const timers = new Map();
let timerId = 0;
const draftFunctions = new Function('Storage', 'document', 'getRecordDrafts', 'router', 'updateRecordAnalysis', 'setTimeout', 'clearTimeout',
  `let recordArea = 'a'; ${between('let pendingRecordDraft', 'function updateRecordAnalysis')} return { captureRecordDraft, saveRecordDraftNow, switchRecordArea, onRecordInput, area: () => recordArea };`
)(
  { set(key, value) { if (key !== 'record_drafts' || denyWrites) return false; Object.assign(draftData, value); return true; } },
  { getElementById(id) { return id === 'record-editor' ? editor : id === 'record-save-status' ? status : null; } },
  () => ({ ...draftData }),
  { render() { editor = { value: draftData[draftFunctions.area()] || '' }; } },
  () => {},
  callback => { const id = ++timerId; timers.set(id, callback); return id; },
  id => timers.delete(id),
);
editor.value = 'last edit';
draftFunctions.onRecordInput();
draftFunctions.switchRecordArea('b');
assert.equal(draftData.a, 'last edit');
assert.equal(draftFunctions.area(), 'b');
editor.value = 'area b';
draftFunctions.onRecordInput();
for (const callback of timers.values()) callback();
assert.equal(draftData.b, 'area b');
denyWrites = true;
editor.value = 'unsaved';
draftFunctions.onRecordInput();
draftFunctions.switchRecordArea('a');
assert.equal(draftFunctions.area(), 'b');
assert.equal(editor.value, 'unsaved');
assert(status.innerHTML.includes('다시 시도'));
denyWrites = false;

// 번호를 붙인 명단: 이름만 가려내고, AI로 보낼 글에서 이름을 가리고, 예전에 번호째 저장된 기록을 같은 학생으로 이음
{
  const data = {}, store = { get: (k, d) => k in data ? structuredClone(data[k]) : d, set: (k, v) => { data[k] = structuredClone(v); return true; } };
  const roster = new Function('Storage', 'getSettings', `let recordStudent = ''; const ATT_KINDS = {}; ${between('function bareName(', 'const CHO_LIST')} ${between('function aiMask(', 'function openAiAssist(')} ${between('function getRecordDrafts(', 'function getRecordLimit(')} ${between('function getCounsel(', 'function saveCounsel(')} return { bareName, parseNameList, classRoster, studentLabel, studentName, aiMask, aiUnmask, addressLike, getRecordDrafts, getCounsel };`)(store, () => ({ teacherName: '김교사', schoolName: '행복초등학교' }));
  for (const [raw, name] of [['1.강하늘', '강하늘'], ['2번 김바다', '김바다'], ['3) 박별', '박별'], ['4 최바람', '최바람'], ['5이슬', '이슬'], ['12번.한봄', '한봄'], ['10101 정가을', '정가을'], ['강하늘', '강하늘'], ['1번', '1번'], ['3모둠', '3모둠'], ['7', '7']]) assert.equal(roster.bareName(raw), name, raw);
  assert.deepEqual(roster.parseNameList('1.김민수, 2.강하늘\n15.김민수'), ['1.김민수', '강하늘', '15.김민수'], '이름이 같은 학생은 번호로 구별');
  data.class_names = '1.강하늘, 2.김바다, 4.박별';
  assert.deepEqual(roster.classRoster().map(x => x.no), [1, 2, 4], '빠진 번호를 당겨 세지 않음');
  assert.equal(roster.studentLabel('박별'), '4. 박별');
  const text = '강하늘은 김바다와 행복초등학교에서 잘 지냄', sent = roster.aiMask(text);
  assert(!/강하늘|김바다|행복초등학교/.test(sent.masked), sent.masked); assert.equal(roster.aiUnmask(sent.masked, sent.map), text);
  for (const t of ['하늘이는 바다와 잘 지냄. 강 하늘 학생, 강하늘군', '박별과 하늘이, 우리하늘', '강하늘 하늘이 강  하늘']) { const m = roster.aiMask(t); assert(!/(?<![가-힣])하늘|강하늘|(?<![가-힣])바다|박별/.test(m.masked), m.masked); assert.equal(roster.aiUnmask(m.masked, m.map), t); }
  assert.deepEqual([roster.addressLike('서울시 강남구 역삼동 12-3에 삶').length, roster.addressLike('행복로 12').length, roster.addressLike('101동 502호').length, roster.addressLike('모둠으로 3번 발표함. 서로 도움').length], [1, 1, 1, 0]);
  data.record_drafts = { behavior: '공통', 'student:1.강하늘:behavior': '가', 'student:2.김바다:behavior': '나', 'student:김바다:behavior': '다', 'student:4.박별:subject': '라', 'student:박별:subject': '' };
  assert.deepEqual(roster.getRecordDrafts(), { behavior: '공통', 'student:강하늘:behavior': '가', 'student:2.김바다:behavior': '나', 'student:김바다:behavior': '다', 'student:박별:subject': '라' }, '서로 다른 글은 둘 다 남김');
  data.counsel_records = [{ id: 'a', student: '1.강하늘' }, { id: 'b', student: '강하늘' }];
  assert.deepEqual(roster.getCounsel().map(r => r.student), ['강하늘', '강하늘']);
}

const links = JSON.parse(fs.readFileSync(new URL('../data/public-links.json', import.meta.url), 'utf8'));
const terms = JSON.parse(fs.readFileSync(new URL('../terms.json', import.meta.url), 'utf8'));
const map = JSON.parse(fs.readFileSync(new URL('../data/legacy-map.json', import.meta.url), 'utf8'));
assert.equal(new Set(links.situations.map(item => item.id)).size, terms.situations.length);
assert.equal(new Set(links.courses.map(item => item.id)).size, terms.courses.length);
assert.deepEqual(links.situations.map(item => item.title), terms.situations.map(item => item.title));
assert.deepEqual(links.courses.map(item => item.title), terms.courses.map(item => item.title));
const metadata = JSON.parse(fs.readFileSync(new URL('../data/content-meta.json', import.meta.url), 'utf8'));
assert.equal(metadata.metadataSchemaVersion, 1);
assert.equal(metadata.contentVersion, `${terms.version}-${terms.updatedAt}`);
const extraTerms = JSON.parse(fs.readFileSync(new URL('../data/terms-extra.json', import.meta.url), 'utf8'));
assert.equal(metadata.extraTermsUpdatedAt, extraTerms.updatedAt);
assert.equal(metadata.extraTermsVersion, extraTerms.version);
assert.equal(Object.keys(metadata.items).length, terms.terms.length + extraTerms.terms.length + terms.situations.length + extraTerms.situations.length + terms.courses.length + extraTerms.courses.length);
// 덧붙인 상황 가이드: 번호는 16부터 빈칸 없이, 공개 ID가 기준 상황과 겹치지 않음
extraTerms.situations.forEach((s, i) => {
  const n = terms.situations.length + 1 + i;
  assert.equal(s.id, n); assert.equal(s.publicId, `situation:${String(n).padStart(2, '0')}`);
  assert.ok(Object.hasOwn(metadata.items, s.publicId) && !links.situations.some(l => l.id === s.publicId || l.title === s.title));
  assert.ok(s.firstCheck.length && s.steps.length >= 3 && s.caution.length && s.relatedKeywords.every(k => [...terms.terms, ...extraTerms.terms].some(t => t.keyword === k)), s.title);
});
// 검수 우선 목록: 있는 항목만, 대조할 근거는 등록된 근거만
for (const entry of metadata.reviewPriority || []) {
  assert.ok(Object.hasOwn(metadata.items, entry.id), `reviewPriority: unknown item ${entry.id}`);
  for (const id of entry.suggestedSourceIds || []) assert.ok(metadata.sources.some(src => src.id === id), `reviewPriority: unknown source ${id}`);
}
const sourceIds = new Set(metadata.sources.map(src => src.id));
assert.equal(sourceIds.size, metadata.sources.length);
for (const src of metadata.sources) assert.match(src.url, /^https:\/\/(www\.law\.go\.kr|www\.moe\.go\.kr|gogo\.sen\.go\.kr|www\.mohw\.go\.kr|www\.goe\.go\.kr|www\.keris\.or\.kr|star\.moe\.go\.kr|www\.sports\.or\.kr|www\.kdca\.go\.kr|health\.kdca\.go\.kr|school\.cbe\.go\.kr|www\.cbe\.go\.kr|www\.gbe\.kr|dbedu\.sen\.go\.kr|www\.epki\.go\.kr|okep\.moe\.go\.kr|www\.korea\.kr|www\.110\.go\.kr|d4u\.stop\.or\.kr)\//);
for (const item of Object.values(metadata.items)) {
  assert.ok(['needs-review', 'reviewed', 'needs-update'].includes(item.reviewStatus));
  if (item.changedAt !== undefined) { assert.match(item.changedAt, /^\d{4}-\d{2}-\d{2}$/); assert.ok(['fix', 'add'].includes(item.changeType)); assert.ok(item.change && item.change.length <= 60); }
  for (const id of item.sourceIds) assert.ok(sourceIds.has(id), `unknown source ${id}`);
  // 'reviewed' must carry both an official source and a check date
  if (item.reviewStatus === 'reviewed') {
    assert.match(item.checkedAt, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(item.sourceIds.length > 0);
  }
  if (item.reviewStatus === 'needs-review') assert.equal(item.checkedAt, null);
}
// 다시 확인할 날: 대조한 항목마다 있고, 한 주에 몰리지 않음 (정하는 규칙: scripts/review-plan.mjs)
for (const [id, item] of Object.entries(metadata.items)) if (item.reviewStatus === 'reviewed') {
  assert.match(item.recheckBy || '', /^\d{4}-\d{2}-\d{2}$/, `${id}: recheckBy 없음 (node scripts/content-review.mjs plan)`);
  const days = (Date.parse(item.recheckBy) - Date.parse(item.checkedAt)) / 86400000;
  assert.ok(days > 0 && days <= 420, `${id}: 다시 확인할 날이 이상함 ${item.recheckBy}`);
}
assert.ok(Math.max(...weeklyLoad(metadata).values()) <= 15, '한 주에 다시 확인할 항목이 15개를 넘음 (node scripts/content-review.mjs plan)');
for (const src of metadata.sources) if (src.schoolYear !== undefined) assert.ok(Number.isInteger(src.schoolYear) && src.schoolYear > 2000 && src.schoolYear < 2100, src.id);
{ // 새 학년도가 되면 지난 학년도 지침 표시, 다시 확인할 날이 지나면 재확인 표시
  const code = between('const REVIEW_STATUS = {', 'function reviewLabel(');
  const at = (now, item, sources) => new Function('CONTENT_META', 'Date', 'EXTRA_TERMS_UPDATED', 'EXTRA_TERMS_VERSION', 'DATA_META', `${code}; const i = reviewInfo('x'); return i.status + '|' + reviewStatusText(i);`)(
    { items: { x: item }, sources }, class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return Date.parse(now); } }, '', 1, { updatedAt: '' });
  const item = { reviewStatus: 'reviewed', checkedAt: '2026-12-24', sourceIds: ['g'], recheckBy: '2027-04-11' };
  const guide = [{ id: 'g', schoolYear: 2026 }], law = [{ id: 'g' }];
  assert.match(at('2027-02-27T09:00:00', item, guide), /^reviewed\|/);
  assert.equal(at('2027-03-02T09:00:00', item, guide), 'old-guide|2026학년도 지침 기준 · 새 지침 확인 필요');
  assert.match(at('2027-04-10T09:00:00', item, law), /^reviewed\|/);
  assert.match(at('2027-04-13T09:00:00', item, law), /^stale\|/);
  assert.match(at('2027-06-01T09:00:00', { ...item, recheckBy: undefined }, law), /^reviewed\|/);
  assert.match(at('2027-07-01T09:00:00', { ...item, recheckBy: undefined }, law), /^stale\|/);
  assert.match(at('2027-03-02T09:00:00', { ...item, reviewStatus: 'needs-update' }, guide), /^needs-update\|/);
}
{ // 근거 법령: 쓰는 조문마다 기록이 있고, 시행 예정일이 지나기 전에 확인을 끝내 버리지 않음
  const watch = JSON.parse(fs.readFileSync(new URL('../data/law-watch.json', import.meta.url), 'utf8'));
  const missing = [...collectCites().keys()].filter(k => !watch.articles[k]);
  assert.deepEqual(missing, [], '기록 없는 근거 조문 (node scripts/law-check.mjs --save)');
  const status = JSON.parse(fs.readFileSync(new URL('../data/law-status.json', import.meta.url), 'utf8'));
  assert.match(status.checkedAt, /^\d{4}-\d{2}-\d{2}$/); assert.equal(status.articles, collectCites().size, '홈에 보이는 근거 조문 수 (node scripts/law-check.mjs --save)');
  for (const u of upcomingLaws()) { assert.match(u.date, /^\d{4}-\d{2}-\d{2}$/); assert.ok(u.title && u.title.length <= 22 && u.text, `law-status upcoming: ${u.law} title(22자 이하)·text`); for (const id of u.items) assert.ok(metadata.items[id], `law-status upcoming: ${id}`); }
  for (const [id, r] of Object.entries(metadata.items)) {
    const change = lawChangeDate(id, r, upcomingLaws()); if (!change || !r.recheckBy) continue;
    assert.ok((Date.parse(r.recheckBy) - Date.parse(change)) / 86400000 <= 14, `${id}: ${change} 시행인데 다시 확인할 날이 ${r.recheckBy} (node scripts/content-review.mjs plan)`);
  }
  for (const [id, r] of Object.entries(metadata.items)) if (r.notice) assert.ok(r.notice.text.length <= 200 && /^\d{4}-\d{2}-\d{2}$/.test(r.notice.until), `${id}: notice`);
  const keys = text => parseCites(text).map(citeKey).join(' ');
  assert.equal(keys('교육공무원 승진규정 제28조의6·7, 제40조'), '교육공무원 승진규정|28의6 교육공무원 승진규정|28의7 교육공무원 승진규정|40');
  assert.equal(keys('학교급식법 제16조제3항, 같은 법 시행규칙 제7조제2항'), '학교급식법|16 학교급식법 시행규칙|7');
  assert.equal(keys('서울특별시교육청 공립학교회계 규칙 제32조'), '');
  const a = articleText('<h1>조문정보</h1>저작권법 [시행 2026. 10. 29.] 제37조(출처의 명시) ①이 관에 &lt;개정 2011.12.2&gt; 따라'), b = articleText('저작권법 [시행 2027. 4. 21.] 제37조(출처의 명시) ① 이 관에 따라 [전문개정 2027. 1. 1.]');
  assert.equal(a.eff, '2026. 10. 29.'); assert.equal(fingerprint(a.text), fingerprint(b.text), '띄어쓰기·개정 표시만 다르면 같은 글');
}
{ // 링크 점검 판정
  const html = body => ({ status: 200, type: 'text/html', text: body });
  assert.equal(classify({ status: 404 }).state, 'gone');
  assert.equal(classify({ error: '시간 초과' }).state, 'unknown');
  assert.equal(classify({ status: 503 }).state, 'unknown');
  assert.equal(classify({ status: 200, type: 'application/pdf' }).state, 'ok');
  assert.equal(classify(html('<title>x</title><p>요청하신 페이지를 찾을수 없습니다</p>')).state, 'gone');
  assert.equal(classify(html("<script>alert('게시물이 존재하지않습니다.');history.back();</script>시스템안내")).state, 'gone');
  assert.equal(classify(html('<p>2026 현장체험학습 운영 길라잡이</p>'), '2026 현장체험학습 운영 길라잡이').state, 'ok');
  assert.equal(classify(html('<p>자료실 목록 2026</p>'), '2026 현장체험학습 운영 길라잡이').state, 'unknown');
}
assert.equal(map.termIdMap['295'], 'term:11');
assert.equal(map.termIdMap['153'], 'term:11');

const searchCode = `${between('const CHO_LIST', 'function highlightText')}\nlet DB = [];\n${between('let LEGACY_TERM_MAP', 'let SITUATIONS')}\n${between('function rankTerms', 'function handleSearch')}\nreturn { rankTerms, setData(items, idMap) { DB = items; LEGACY_TERM_MAP = idMap; }, getChosung };`;
const search = new Function(searchCode)();
const searchable = terms.terms.map(item => ({
  ...item,
  _keywordLower: item.keyword.toLowerCase(),
  _searchText: `${item.keyword} ${(item.aliases || []).join(' ')} ${item.category} ${item.description} ${item.simple} ${(item.tags || []).join(' ')}`.toLowerCase(),
  _chosung: search.getChosung(item.keyword),
}));
for (const [id, keyword, baseId] of [[175, '초등 가족수당', 33]]) {
  const base = searchable.find(item => item.id === baseId);
  searchable.push({ ...base, id, keyword, _baseId: baseId, _keywordLower: keyword.toLowerCase(), _searchText: `${keyword} ${base._searchText}`, _chosung: search.getChosung(keyword) });
}
search.setData(searchable, map.termIdMap);
for (const [query, expected] of [
  ['현장체험학습 준비', 120], ['학생이 다쳤어요', 10], ['다침', 10],
  ['학폭', 4], ['물건 살 때', 3], ['출석인정결석', 80],
  ['초등 가족수당', 33], ['ㄱㅇㅈㅂ', 1],
]) {
  const ids = search.rankTerms(query).slice(0, 3).map(item => item.id);
  assert(ids.includes(expected), `${query}: expected ${expected}, got ${ids.join(', ')}`);
}
assert.equal(new Set(search.rankTerms('초등 가족수당').map(item => item.id)).size, search.rankTerms('초등 가족수당').length);
for (const query of ['학생이 다쳤어요', '다침']) assert(search.rankTerms(query).slice(0, 3).some(item => item.id === 1002));

{ // 용어 창의 도구 링크: 용어마다 TERM_TOOLS나 NO_TOOLS 가운데 한 곳에만 있어야 함
  const { TERM_TOOLS, NO_TOOLS } = new Function(`${between('const TERM_TOOLS = {', 'const CALC_NAMES')}; return { TERM_TOOLS, NO_TOOLS };`)();
  const listed = [...Object.keys(TERM_TOOLS).map(Number), ...NO_TOOLS].sort((a, b) => a - b);
  assert.deepEqual(listed, [...terms.terms, ...extraTerms.terms].map(t => t.id).sort((a, b) => a - b), '도구 링크를 정하지 않았거나 두 번 적은 용어 (js/app-1-core.js TERM_TOOLS·NO_TOOLS)');
}
{ // 문의처: 용어마다 TERM_ASK에 한 번씩, 전화번호는 공식 페이지에서 확인한 전국 번호만 (근거: docs/DEVELOPING.md)
  const TERM_ASK = new Function(`${between('const TERM_ASK = [', 'function termAsk')}; return TERM_ASK;`)();
  assert.deepEqual(TERM_ASK.flatMap(r => r[2]).sort((a, b) => a - b), [...terms.terms, ...extraTerms.terms].map(t => t.id).sort((a, b) => a - b), '문의처를 정하지 않았거나 두 번 적은 용어 (js/app-1-core.js TERM_ASK)');
  const known = ['109', '112', '117', '119', '126', '1388', '1395', '1336', '1342', '1366', '1588-4321', '1600-7440'];
  for (const [school, external] of TERM_ASK) {
    assert.ok(school || external, '교내와 교육청·외부가 모두 비어 있음');
    for (const [n] of `${school} ${external}`.matchAll(/\d[\d-]*/g)) assert.ok(known.includes(n), `확인하지 않은 전화번호: ${n}`);
  }
}
// 일상어 검색 연결: 용어 번호는 실제 용어(terms.json), 상황·코스 번호는 public-links.json에 있어야 함 (예전 번호가 남아 엉뚱한 용어로 연결되는 것 방지)
{
  const SEARCH_LINKS = new Function(`${between('const SEARCH_LINKS =', 'const QUICK_CONVERSATIONAL_CHIPS')}; return SEARCH_LINKS;`)();
  const terms = JSON.parse(fs.readFileSync(new URL('../terms.json', import.meta.url), 'utf8'));
  const extraTerms = JSON.parse(fs.readFileSync(new URL('../data/terms-extra.json', import.meta.url), 'utf8')).terms;
  const termIds = new Set([...(terms.terms || terms), ...extraTerms].map(t => t.id));
  // 덧붙인 용어: 3001 이상·중복 없음·필수 항목, 기준 용어와 이름이 겹치지 않음
  const baseKeywords = new Set((terms.terms || terms).map(t => t.keyword));
  assert.equal(new Set(extraTerms.map(t => t.id)).size, extraTerms.length, 'terms-extra 번호 중복');
  for (const t of extraTerms) {
    assert(Number.isInteger(t.id) && t.id >= 3001, `terms-extra 번호는 3001 이상: ${t.id}`);
    assert(t.keyword && t.simple && t.description && t.category, `terms-extra 필수 항목 누락: ${t.id}`);
    assert(!baseKeywords.has(t.keyword), `terms-extra 용어 이름이 기준 용어와 겹침: ${t.keyword}`);
  }
  const links = JSON.parse(fs.readFileSync(new URL('../data/public-links.json', import.meta.url), 'utf8'));
  const sitCount = links.situations.length + JSON.parse(fs.readFileSync(new URL('../data/terms-extra.json', import.meta.url), 'utf8')).situations.length, courseCount = links.courses.length + JSON.parse(fs.readFileSync(new URL('../data/terms-extra.json', import.meta.url), 'utf8')).courses.length;
  for (const link of SEARCH_LINKS) {
    for (const id of link.terms) assert(termIds.has(id), `검색 연결 '${link.words[0]}'의 용어 번호 ${id}가 terms.json·terms-extra.json에 없음`);
    for (const n of link.situations) assert(n >= 1 && n <= sitCount, `검색 연결 '${link.words[0]}'의 상황 번호 ${n}`);
    for (const n of link.courses) assert(n >= 1 && n <= courseCount, `검색 연결 '${link.words[0]}'의 코스 번호 ${n}`);
  }
}


// 복무 신청 도우미: 사용 시간·겹치는 수업·진단서 기준
{
  const parseYMD = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(NaN); };
  const toMin = hhmm => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  const plan = new Function('parseYMD', 'toMin', `${between('const DUTY_TYPES', 'function dutyHelperHTML')}; return planDutyRequest;`)(parseYMD, toMin);
  const tt = { periods: [{ start: '09:00', end: '09:40' }, { start: '13:20', end: '14:00' }], grid: { 2: ['국어', '수학'] } }; // 2026-11-04 = 수요일
  const half = plan({ type: 'leave', date: '2026-11-04', allDay: false, start: '13:00', end: '17:00', timetable: tt });
  assert.equal(half.kind, '반일 연가'); assert.deepEqual(half.classes, ['2교시(수학)']);
  assert.match(half.message, /보결/);
  const full = plan({ type: 'leave', date: '2026-11-04', allDay: true, timetable: tt });
  assert.deepEqual(full.classes, ['1교시(국어)', '2교시(수학)']);
  assert.equal(plan({ type: 'sick', date: '2026-11-04', allDay: true, sickDays: 5, timetable: tt }).needsDoctor, false); // 누계 6일 = 기준 이하
  assert.equal(plan({ type: 'sick', date: '2026-11-04', allDay: false, start: '13:00', end: '14:00', sickDays: 6, timetable: tt }).needsDoctor, true); // 6일 1시간
  assert.equal(plan({ type: 'trip', date: '2026-11-07', allDay: true, timetable: tt }).classes.length, 0); // 토요일
  assert.equal(plan({ type: 'leave', date: '', timetable: tt }).valid, false);
}
console.log('Usability storage, draft, backup, search, and public ID, search link, duty helper checks passed.');
