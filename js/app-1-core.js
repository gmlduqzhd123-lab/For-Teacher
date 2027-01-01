// 교직백서 1000 — 앱 동작 코드 1/8: 공용 함수·저장소·데이터 불러오기·라우터
// 고전 스크립트 8개를 index.html에서 순서대로 불러옵니다 (전역 함수·변수를 함께 씀). 빌드 과정 없음.
        function escapeHTML(str) { return String(str ?? '').replace(/[&<>'"]/g, tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)); }
        // 화면 동작 문장: data-on-click="closeModal(false); router.navigate('year')"처럼 '함수 호출만' 적을 수 있는 작은 문법.
        // 브라우저가 코드를 실행하는 onclick과 달리 아래 규칙에 맞는 것만 읽으므로, 보안 정책에서 인라인 코드를 막을 수 있음.
        // 인자로 쓸 수 있는 것: '글자' 숫자 true false null event this this.value(.trim()) this.checked this.open this.dataset.이름 Number(this.…)
        // 조건·대입·계산이 필요하면 함수를 하나 만들어 그 이름을 적음
        const UI_ARG = /^(?:'((?:[^'\\]|\\.)*)'|(-?\d+(?:\.\d+)?)|(true|false|null)|(event)|(Number\()?this(?:\.(value|checked|open)(\.trim\(\))?|\.dataset\.(\w+))?(\))?)$/;
        const uiCallCache = new Map();
        function parseUiCalls(code) {
            if (uiCallCache.has(code)) return uiCallCache.get(code);
            const calls = []; let ok = true, rest = code.trim();
            while (rest && ok) {
                const m = rest.match(/^([A-Za-z_]\w*(?:\.\w+)?)\(((?:'(?:[^'\\]|\\.)*'|Number\([\w.]*\)|\.trim\(\)|[^'()])*)\)\s*(?:;\s*|$)/);
                if (!m) { ok = false; break; }
                const args = m[2].trim() ? (m[2].match(/'(?:[^'\\]|\\.)*'|[^,']+/g) || []).map(a => a.trim()).filter(Boolean).map(a => a.match(UI_ARG)) : [];
                if (args.some(a => !a || !!a[5] !== !!a[9])) { ok = false; break; }
                calls.push({ name: m[1], args });
                rest = rest.slice(m[0].length);
            }
            const out = ok && calls.length ? calls : null;
            uiCallCache.set(code, out);
            return out;
        }
        // 동작 문장에서 쓸 수 있는 앱 객체. 그 밖의 이름은 앱에서 선언한 함수만 (eval·fetch 같은 브라우저 기본 함수는 거절)
        const uiObject = name => ({ router: () => router, Storage: () => Storage, Vault: () => Vault, Usage: () => Usage, pickedNames: () => pickedNames }[name] || (() => null))();
        function uiFunction(name) {
            const [obj, method] = name.split('.');
            if (method) { const o = uiObject(obj), own = o && o[method]; return typeof own === 'function' ? own.bind(o) : null; }
            const fn = window[obj];
            return typeof fn === 'function' && !/\{\s*\[native code\]\s*\}$/.test(Function.prototype.toString.call(fn)) ? fn : null;
        }
        function uiArg(a, el, event) {
            if (a[1] !== undefined) return a[1].replace(/\\(.)/g, '$1');
            if (a[2] !== undefined) return Number(a[2]);
            if (a[3]) return { true: true, false: false, null: null }[a[3]];
            if (a[4]) return event;
            let v = a[6] ? el[a[6]] : a[8] ? el.dataset[a[8]] : el;
            if (a[7]) v = v.trim();
            return a[5] ? Number(v) : v;
        }
        function runUiCalls(code, el, event) {
            if (!code) return;
            const calls = parseUiCalls(code);
            if (!calls) { console.warn('[교직백서] 읽을 수 없는 동작:', code); return; }
            for (const { name, args } of calls) {
                if (name === 'event.preventDefault') { event.preventDefault(); continue; }
                if (name === 'event.stopPropagation') { event.stopPropagation(); continue; }
                const fn = uiFunction(name);
                if (!fn) { console.warn('[교직백서] 없는 동작:', name); return; }
                fn.apply(el, args.map(a => uiArg(a, el, event)));
            }
        }
        // 버튼 동작 연결: data-on-이벤트="함수 호출"
        //   짧은 표기: data-act="함수이름" [data-arg="문자열" | data-arg-num="숫자" | data-arg-key="데이터키"], data-nav="화면" [data-nav-param="값" | data-nav-key="데이터키"]
        // 누른 요소부터 바깥 요소까지 차례로 실행 (event.stopPropagation()을 부르면 거기서 멈춤)
        function runShortAction(el) {
            const d = el.dataset;
            if (d.nav !== undefined || d.navKey !== undefined) {
                if (d.nav !== undefined) router.navigate(d.nav, d.navParam !== undefined ? d.navParam : null); else router.navigate(d[d.navKey]);
            } else if (d.act) {
                const fn = uiFunction(d.act);
                if (!fn) { console.warn('[교직백서] 없는 동작:', d.act); return; }
                if (d.arg !== undefined) fn.call(el, d.arg);
                else if (d.argNum !== undefined) fn.call(el, Number(d.argNum));
                else if (d.argKey !== undefined) fn.call(el, d[d.argKey]);
                else fn.call(el);
            }
        }
        ['click', 'change', 'input', 'submit', 'keydown', 'mousedown', 'compositionend'].forEach(type => document.addEventListener(type, e => {
            const attr = `data-on-${type}`;
            for (const el of e.composedPath()) { // 화면이 다시 그려져도 처음 눌린 경로를 끝까지 따라감
                if (!(el instanceof Element)) continue;
                if (el.hasAttribute(attr)) runUiCalls(el.getAttribute(attr), el, e);
                if (type === 'click') runShortAction(el);
                if (e.cancelBubble) break;
            }
        }));
        // 바깥으로 퍼지지 않는 이벤트는 해당 요소에서만
        ['toggle', 'mouseenter'].forEach(type => document.addEventListener(type, e => {
            if (e.target instanceof Element && e.target.hasAttribute(`data-on-${type}`)) runUiCalls(e.target.getAttribute(`data-on-${type}`), e.target, e);
        }, true));
        function closeOnBackdrop(event, el, closer) { if (event.target === el) window[closer](); }
        function closeModalIfOpen() { if (isModalOpen()) closeModal(); }
        function goView(view, param) { if (isModalOpen()) closeModal(false); router.navigate(view, param || null); }
        function focusEl(selector) { document.querySelector(selector)?.focus(); }
        function removeParent(el) { el.parentElement?.remove(); }
        function reloadPage() { location.reload(); }
        function copyFieldValue(id, message) { copyText(document.getElementById(id)?.value || '', message); }
        function retryPersist() { persistAsked = false; requestPersistOnce(); }
        function debounce(func, wait) { let timeout; return function(...args) { clearTimeout(timeout); timeout = setTimeout(() => func.apply(this, args), wait); }; }
        function hashCode(str) { let hash = 0; for (let i = 0; i < str.length; i++) { hash = ((hash << 5) - hash) + str.charCodeAt(i); hash |= 0; } return hash; }
        // 빠졌거나 잘못 적은 칸을 표시하고 그 칸으로 옮김. 고치기 시작하면 표시가 사라짐
        function fieldError(id, message) {
            const el = document.getElementById(id); if (!el) { showToast(message, 'error'); return; }
            document.getElementById(`${id}-error`)?.remove();
            const p = document.createElement('p'); p.id = `${id}-error`; p.className = 'field-error'; p.setAttribute('role', 'alert'); p.textContent = message;
            el.after(p); el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', p.id);
            el.addEventListener('input', () => { p.remove(); el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); }, { once: true });
            el.scrollIntoView({ block: 'center', behavior: 'instant' }); el.focus({ preventScroll: true });
        }
        function showNewRecord(id) {
            const el = document.querySelector(`[data-rec="${CSS.escape(id)}"]`); if (!el) return;
            el.classList.add('is-new'); el.scrollIntoView({ block: 'center', behavior: 'instant' });
        }
        // 편향 없는 셔플 (Fisher-Yates)
        function shuffle(arr) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

        // ---- 학급 명단: 적은 글은 그대로 저장하고, 읽을 때 번호와 이름을 나눔 ----
        // '1.강하늘', '2번 김바다', '3) 박별', '4최바람' → 이름만. '1번', '1모둠'처럼 번호가 곧 이름이면 그대로
        function bareName(text) {
            return String(text || '').trim().replace(/^\d{1,5}(?:\s*번\s*[.):-]?\s*(?=[^\d\s])|\s*[.):-]\s*(?=\S)|\s+(?=\S)|(?=[가-힣]{2,4}$)(?!모둠|학년|번째))/, '').trim();
        }
        function splitNames(text) { return String(text || '').split(/[,\n]/).map(x => x.trim()).filter(Boolean); }
        // 번호를 떼면 이름이 같아지는 학생들은 적은 그대로 두어 서로 구별함
        function parseNameList(text) {
            const raw = splitNames(text), bare = raw.map(bareName);
            return raw.map((n, i) => bare.indexOf(bare[i]) === bare.lastIndexOf(bare[i]) ? bare[i] : n);
        }
        // 예전에 번호째 저장한 기록('1.강하늘')을 지금 명단의 이름으로 바꿔 읽음
        function studentName(name, known = parseNameList(Storage.get('class_names', ''))) { const n = String(name || '').trim(); return known.includes(n) ? n : bareName(n); }
        // 글 속에서 학생 이름을 찾는 방법: 온전한 이름('강하늘'), 띄어 쓴 이름('강 하늘'), 성을 뺀 이름('하늘이가')
        // 성을 뺀 이름은 다른 낱말의 일부가 아니게 앞에 한글이 없을 때만 찾음. 외자 이름은 온전한 이름만 찾음
        // 묶음 1은 앞 글자, 묶음 2가 이름. 뒤돌아보기 (?<!…)는 iOS 16.3 이하에서 앱이 멈추므로 쓰지 않음
        const LONG_SURNAMES = /^(?:남궁|황보|제갈|선우|사공|독고|서문|동방)/;
        function namePatterns(name) {
            const n = bareName(name); if (!/^[가-힣]{2,5}$/.test(n)) return n.length >= 2 ? [new RegExp(`()(${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'g')] : [];
            const cut = n.length >= 4 && LONG_SURNAMES.test(n) ? 2 : 1, family = n.slice(0, cut), given = n.slice(cut);
            return [new RegExp(`()(${n})`, 'g'), ...(given.length >= 2 ? [new RegExp(`(^|[^가-힣])(${family}\\s+${given})`, 'g'), new RegExp(`(^|[^가-힣])(${given})`, 'g')] : [])];
        }
        function classRoster() {
            const text = Storage.get('class_names', ''), raw = splitNames(text);
            return parseNameList(text).map((name, i) => ({ name, no: bareName(raw[i]) !== raw[i] ? Number(/^\d+/.exec(raw[i])[0]) : /^\d/.test(raw[i]) ? null : i + 1 }));
        }
        function studentLabel(name, roster = classRoster()) { const r = roster.find(x => x.name === name); return r && r.no ? `${r.no}. ${bareName(name)}` : name; }

        const CHO_LIST = ["ㄱ","ㄲ","ㄴ","ㄷ","ㄸ","ㄹ","ㅁ","ㅂ","ㅃ","ㅅ","ㅆ","ㅇ","ㅈ","ㅉ","ㅊ","ㅋ","ㅌ","ㅍ","ㅎ"];
        function getChosung(str) { let r=""; for(let i=0; i<str.length; i++){ const c=str.charCodeAt(i)-44032; if(c>-1&&c<11172) r+=CHO_LIST[Math.floor(c/588)]; else r+=str.charAt(i); } return r; }
        function highlightText(text, query) { if(!query||!text) return escapeHTML(text); const sT=escapeHTML(text); const sQ=escapeHTML(query); try{ const r=new RegExp(`(${sQ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'); return sT.replace(r, '<span class="bg-amber-200 dark:bg-amber-800 text-slate-900 dark:text-white px-0.5 rounded">$1</span>'); } catch(e){ return sT; } }
        // 저장 상태 표시: 제목 옆 [data-save-badge="키,키"]에 마지막 저장 시각과 암호화 여부를 보여 줌
        const savedAt = {};
        function noteSaved(k) { savedAt[k] = Date.now(); refreshSaveBadges(); if (PERSIST_KEYS.includes(k)) requestPersistOnce(); }
        // 오래 보관 요청: 기록을 처음 저장할 때 브라우저에 '이 사이트 자료를 지우지 말아 달라'고 한 번 요청 (사파리·크롬이 공간 정리 때 지우지 않게)
        const PERSIST_KEYS = ['class_names', 'counsel_records', 'attendance_evidence', 'record_drafts', 'board_tasks', 'timetable'];
        let persistAsked = false;
        async function requestPersistOnce() {
            if (persistAsked || !navigator.storage?.persist) return; persistAsked = true;
            try { if (!(await navigator.storage.persisted())) await navigator.storage.persist(); } catch (_) {}
            const el = document.getElementById('persist-status'); if (el) updatePersistStatus();
        }
        async function updatePersistStatus() {
            const el = document.getElementById('persist-status'); if (!el) return;
            if (!navigator.storage?.persisted) { el.innerHTML = '이 브라우저는 오래 보관 요청을 지원하지 않아요. 백업을 자주 받아 두세요.'; return; }
            let ok = false; try { ok = await navigator.storage.persisted(); } catch (_) {}
            el.innerHTML = ok ? '이 브라우저가 자료를 지우지 않고 보관하도록 허용했어요.' : `저장 공간이 부족하거나 오래 열지 않으면 브라우저가 자료를 정리할 수 있어요. 홈 화면에 앱으로 설치하면 더 안전해요. <button type="button" data-on-click="retryPersist()" class="font-bold underline">오래 보관 요청</button>`;
        }
        function saveBadgeHTML(keys) { return `<span class="save-badge" data-save-badge="${keys.join(',')}" aria-live="polite"></span>`; }
        function refreshSaveBadges() {
            document.querySelectorAll('[data-save-badge]').forEach(el => {
                const keys = el.dataset.saveBadge.split(',');
                const last = Math.max(0, ...keys.map(k => savedAt[k] || 0));
                const locked = typeof Vault !== 'undefined' && Vault.state === 'unlocked' && keys.some(k => Vault.KEYS.includes(k));
                const ago = !last ? '' : Date.now() - last < 60000 ? '방금' : `${Math.floor((Date.now() - last) / 60000)}분 전`;
                const left = locked ? Math.max(1, Math.ceil((Vault.IDLE_MS - (Date.now() - (Vault.lastTouch || Date.now()))) / 60000)) : 0;
                el.innerHTML = `${locked ? '<i class="fa-solid fa-lock" aria-hidden="true"></i> 암호화 저장' : '<i class="fa-solid fa-floppy-disk" aria-hidden="true"></i> 이 기기에 저장'}${ago ? ` · ${ago}` : ''}${locked ? ` · ${left}분 뒤 자동 잠금` : ''}`;
            });
        }
        setInterval(refreshSaveBadges, 30000);
        // 알림: 한 번에 하나만 (새 알림이 오면 앞의 것을 바로 바꿈). action = { label, run } 이면 버튼을 붙이고 5초 동안 보여 줌
        let toastTimer = null;
        function showToast(msg, type = 'success', action = null) {
            const c = document.getElementById('toast-container'); if (!c) return;
            clearTimeout(toastTimer); c.replaceChildren();
            const t = document.createElement('div');
            const bgs = { success: 'bg-slate-900 dark:bg-white text-white dark:text-slate-900', error: 'bg-rose-700 text-white', info: 'bg-blue-700 text-white' };
            t.className = `${bgs[type] || bgs.success} max-w-full px-4 py-3 rounded-2xl shadow-xl text-xs font-bold pointer-events-auto transform translate-y-2 opacity-0 transition-all duration-300 flex items-center gap-2`;
            t.setAttribute('role', type === 'error' ? 'alert' : 'status');
            t.innerHTML = `<i class="fa-solid fa-${type === 'error' ? 'circle-exclamation' : 'circle-check'}" aria-hidden="true"></i> <span class="min-w-0">${escapeHTML(msg)}</span>`;
            if (action) {
                const b = document.createElement('button'); b.type = 'button'; b.textContent = action.label;
                b.className = 'ml-1 shrink-0 min-h-[40px] px-3 rounded-full bg-white text-slate-900 border border-slate-300';
                b.addEventListener('click', () => { clearTimeout(toastTimer); t.remove(); action.run(); });
                t.appendChild(b);
            }
            t.dataset.at = Date.now(); if (action) t.dataset.keep = '1';
            c.appendChild(t);
            setTimeout(() => t.classList.remove('translate-y-2', 'opacity-0'), 10);
            toastTimer = setTimeout(() => { t.classList.add('translate-y-2', 'opacity-0'); setTimeout(() => t.remove(), 300); }, action ? 5000 : 2500);
        }
        // 화면을 옮기면 이전 화면의 알림은 닫기 (되돌리기 알림과 이동 직전에 띄운 안내는 남김)
        function dismissStaleToast() {
            const c = document.getElementById('toast-container'); if (!c) return;
            [...c.children].forEach(t => { if (!t.dataset.keep && Date.now() - Number(t.dataset.at || 0) > 400) { clearTimeout(toastTimer); t.remove(); } });
        }
        // 지우기 되돌리기: 바로 지우고 5초 동안 '되돌리기' (확인 창 대신)
        function deleteWithUndo(msg, restore) { showToast(msg, 'info', { label: '되돌리기', run: () => { if (restore() !== false) showToast('되돌렸어요.'); } }); }

        // 클립보드 복사 (카카오톡 인앱 브라우저 등 Clipboard API가 막힌 환경용 대체 경로 포함)
        function copyText(text, msg = '클립보드에 복사되었습니다.') {
            if (!text) return;
            const fallback = () => {
                const ta = document.createElement('textarea');
                ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.opacity = '0';
                document.body.appendChild(ta); ta.select();
                let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
                ta.remove();
                showToast(ok ? msg : '복사에 실패했습니다. 직접 선택해서 복사해 주세요.', ok ? 'success' : 'error');
            };
            if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(() => showToast(msg)).catch(fallback);
            else fallback();
        }
        // 일반 텍스트(메신저용)와 HTML 표(한글·워드·엑셀 붙여넣기용)를 동시에 클립보드에 복사
        function copyRichTable(plainText, htmlTable, msg = '클립보드에 복사되었습니다.') {
            if (!plainText) return;
            if (navigator.clipboard && window.isSecureContext && typeof ClipboardItem !== 'undefined' && htmlTable) {
                try {
                    const item = new ClipboardItem({
                        'text/plain': new Blob([plainText], { type: 'text/plain' }),
                        'text/html': new Blob([htmlTable], { type: 'text/html' })
                    });
                    navigator.clipboard.write([item]).then(() => showToast(msg)).catch(() => copyText(plainText, msg));
                    return;
                } catch (_) {}
            }
            copyText(plainText, msg);
        }

        const Storage = {
            PREFIX: 'eb_1000_final_', LEGACY: 'eb_1000_v7_',
            error: null,
            warned: false,
            warnReadError() {
                if (!this.warned) { this.warned = true; showToast('일부 저장 자료를 읽지 못했습니다. 기존 자료는 보존했습니다.', 'error'); }
            },
            get(k, def) {
                if (typeof Vault !== 'undefined' && Vault && Vault.protects(k)) return Vault.get(k, def);
                try {
                    const current = localStorage.getItem(this.PREFIX+k);
                    const legacy = localStorage.getItem(this.LEGACY+k);
                    if (current !== null) {
                        try { return JSON.parse(current); } catch (_) {
                            this.error = { key: k, kind: 'damaged' };
                            this.warnReadError();
                            if (legacy !== null) { try { return JSON.parse(legacy); } catch (_) {} }
                            return def;
                        }
                    }
                    if (legacy !== null) { try { return JSON.parse(legacy); } catch (_) { this.error = { key: k, kind: 'damaged' }; this.warnReadError(); } }
                } catch (_) { this.error = { key: k, kind: 'unavailable' }; this.warnReadError(); }
                return def;
            },
            set(k, v) {
                if (typeof Vault !== 'undefined' && Vault && Vault.protects(k)) { const ok = Vault.set(k, v); if (ok && typeof noteSaved === 'function') noteSaved(k); return ok; }
                try {
                    // A damaged current value is kept intact for recovery instead of being overwritten.
                    const raw = localStorage.getItem(this.PREFIX+k);
                    if (raw !== null) { try { JSON.parse(raw); } catch (_) { throw new Error('damaged'); } }
                    const serialized = JSON.stringify(v);
                    if (typeof serialized !== 'string') throw new Error('invalid');
                    localStorage.setItem(this.PREFIX+k, serialized);
                    this.error = null;
                    if (typeof noteSaved === 'function') noteSaved(k);
                    return true;
                } catch (_) {
                    this.error = { key: k, kind: 'write-failed' };
                    showToast('저장하지 못했습니다. 입력을 복사하거나 다시 시도해 주세요.', 'error');
                    return false;
                }
            },
            ownKeys() {
                const out = new Set();
                try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!k) continue; if (k.startsWith(this.PREFIX)) out.add(k.slice(this.PREFIX.length)); else if (k.startsWith(this.LEGACY)) out.add(k.slice(this.LEGACY.length)); } } catch(e) { this.error = { kind: 'unavailable' }; this.warnReadError(); }
                if (typeof Vault !== 'undefined' && Vault) Vault.presentKeys().forEach(k => out.add(k));
                return [...out];
            },
            // github.io 도메인은 같은 계정의 다른 앱과 localStorage를 공유하므로 이 앱의 키만 삭제
            clearAll() {
                try { const ks = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && (k.startsWith(this.PREFIX) || k.startsWith(this.LEGACY))) ks.push(k); } ks.forEach(k => localStorage.removeItem(k)); return true; }
                catch (_) { showToast('일부 자료를 지우지 못했습니다. 새로고침 후 확인해 주세요.', 'error'); return false; }
            }
        };

        const FOOTER_HTML = `<div class="app-footer"><span>© 2026 엽쌤. All rights reserved.</span><a href="https://gmlduqzhd123-lab.github.io/YScode/">엽쌤의 다른 앱 보기</a></div>`;

        const STRICT_CATEGORY_MAP = {
            "인사·발령": ["전보", "파견", "복직", "퇴직", "면직", "해임", "파면", "인사내신", "승진", "전출", "전입", "호봉", "경력", "근평", "근무성적", "다면평가", "상훈", "모범공무원"],
            "승진·전직": ["교장", "교감", "장학", "교육연구관", "수석교사", "교육전문직"],
            "복무·휴가": ["휴직", "휴가", "연가", "병가", "공가", "조퇴", "지각", "결근", "외출", "출장", "근무", "유연근무", "겸직"],
            "학교회계·예산": ["품의", "결의", "결산", "예산", "회계", "세입", "세출", "계약", "검수", "수당", "에듀파인", "물품구입", "조달청"],
            "급여·수당·연금": ["급여", "본봉", "연금", "퇴직금", "기여금", "보험료", "복지포인트"],
            "학교조직·행정": ["나이스", "NEIS", "교무", "기안", "결재", "행정", "공문", "위원회"],
            "교육과정": ["교육과정", "시수", "수업일수", "창체", "동아리", "자율활동"],
            "수업": ["수업", "학습", "지도안", "플립러닝", "프로젝트", "하브루타", "블렌디드"],
            "평가": ["평가", "성취도", "성적"],
            "학적·출결": ["학적", "출결", "출석", "결석", "입학", "졸업", "진급", "유예", "면제", "전학", "자퇴", "퇴학", "취학", "수료", "생활기록부", "생기부", "세특", "행특"],
            "학생생활": ["생활지도", "규정", "자치회", "인성교육", "안전지도", "교통안전"],
            "학교폭력": ["학교폭력", "학폭", "사안조사", "심의위원회", "접촉금지", "가해학생", "피해학생"],
            "교육활동보호": ["교권", "침해", "보호위원회"],
            "학부모": ["학부모", "상담주간", "총회"],
            "상담": ["상담", "위클래스", "위센터", "심리검사"],
            "기초학력": ["기초학력", "부진", "두드림", "진단평가"],
            "특수교육": ["특수교육", "통합교육", "개별화", "특수학급", "장애"],
            "연구·연수": ["연수", "연구", "학습공동체", "전학공"],
            "연구대회": ["대회", "자료전", "실천사례"],
            "체육": ["체육", "팝스", "PAPS", "운동부", "소년체전", "수영", "스포츠클럽"],
            "보건·안전": ["보건", "응급처치", "심폐소생술", "재해", "공제회", "소방", "지진", "미세먼지", "감염병"],
            "급식": ["급식", "식단", "조리", "위생", "식중독"],
            "늘봄·방과후": ["늘봄", "돌봄", "방과후"],
            "현장체험학습": ["체험학습", "수학여행", "수련활동"],
            "시설·물품": ["시설", "물품", "기자재", "비품", "당직", "보수"],
            "AI·에듀테크": ["에듀테크", "디지털", "스마트", "AI", "패블릿", "코딩", "메타버스", "소프트웨어"],
            "교직생활": ["신규", "멘토링", "교무실", "스승의날"]
        };
        // 띄어쓰기 차이("다면 평가" vs "다면평가")로 분류가 틀어지지 않도록 공백 제거 후 비교
        function assignCategory(kw) {
            const n = String(kw).replace(/\s/g, '');
            for (const [c, ks] of Object.entries(STRICT_CATEGORY_MAP)) { if (ks.some(k => n.includes(k.replace(/\s/g, '')))) return c; }
            return "학교조직·행정";
        }
        const CATEGORIES = Object.keys(STRICT_CATEGORY_MAP);

        const QUOTES = ["선생님의 오늘 하루도 아이들에게는 우주입니다.", "완벽하지 않아도 괜찮아요, 매일 성장하고 있으니까요.", "퇴근 후에는 온전히 나를 위한 시간을 보내세요.", "힘들 땐 동학년 선생님과 커피 한 잔 어때요?", "아이들의 긍정적인 변화는 느리지만 반드시 일어납니다.", "선생님의 따뜻한 눈빛 하나가 아이의 하루를 구합니다.", "오늘도 무사히 하루를 마친 선생님, 정말 고생 많으셨습니다."];
        const DOC_TEMPLATES = [
            { id: 't1', title: '학폭 발생 초기 학부모 안내', content: '학부모님 안녕하십니까. [학교명] [학년반] 담임교사 [담임]입니다. 오늘 교내에서 [학생이름] 학생 관련 다툼 사안이 접수되었습니다. 학교에서는 관련 법령과 절차에 따라 공정하게 사실관계를 확인 중이며, 학생의 심리적 안정과 보호를 최우선으로 조치하고 있습니다. 추가로 확인이 필요하신 사항은 [연락가능시간]에 교무실로 연락 주시기 바랍니다.' },
            { id: 't2', title: '현장체험학습 품의서', content: '1. 관련: [학교명] [학년/반] 현장체험학습 운영 계획\n2. 위와 관련하여 현장체험학습 예산을 다음과 같이 집행하고자 합니다.\n 가. 일시: [일시]\n 나. 장소: [장소]\n 다. 대상: [학년/반] 학생 [인원]명 및 인솔교사\n 라. 소요예산: 금 [예산액]원\n 마. 예산과목: [예산과목]\n끝.' },
            { id: 't3', title: '보건실 응급처치 안내', content: '[학생이름] 학부모님 안녕하십니까. [학교명] [학년반] 담임교사 [담임]입니다. 오늘 [발생시간]경 [장소]에서 [학생이름] 학생이 [부상내용]으로 보건실에서 소독 및 응급처치를 받았습니다. 현재 상태는 안정적이나 귀가 후에도 통증이 지속될 경우 병원 진료를 권장드리며, 학교안전공제회 보상 절차가 필요하신 경우 언제든 말씀해 주세요.' },
            { id: 't4', title: '운동부 출전 품의서', content: '1. 대회명: [대회명]\n2. 일시/장소: [일시] / [장소]\n3. 출전인원: [참가인원]명\n4. 소요예산: 금 [예산액]원 (출전비, 식비, 간식비 등)\n5. 예산과목: [예산과목]\n끝.' },
            { id: 't5', title: 'PAPS 측정 결과 안내장', content: '학부모님 안녕하십니까. 학생들의 건강 체력 향상을 위한 학생건강체력평가(PAPS) 측정 결과를 안내해 드립니다.\n\n- 대상 학생: [학년반] [학생이름]\n- 심폐지구력: [심폐지구력기록]\n- 유연성: [유연성기록]\n- 근력·근지구력: [근력기록]\n\n가정에서도 규칙적인 운동과 건강한 생활 습관을 기를 수 있도록 격려 부탁드립니다.' },
            { id: 't6', title: '학부모 상담주간 안내 및 신청서', content: '학부모님 안녕하십니까. [학교명] [학년반] 담임교사 [담임]입니다.\n새 학기 아이들의 학교 적응과 성장을 함께 나누기 위해 아래와 같이 학부모 상담주간을 운영합니다.\n\n1. 상담 기간: [상담기간]\n2. 상담 가능 시간: [상담시간] (1인당 약 15~20분)\n3. 상담 방법: 대면 상담 또는 전화 상담 중 선택\n4. 신청 방법: [신청방법]으로 희망 일시 1·2순위를 회신해 주세요.\n\n항상 따뜻한 관심과 협조에 감사드립니다.' },
            { id: 't7', title: '교외체험학습 신청·보고서 안내', content: '학부모님 안녕하십니까. 가족 동반 교외체험학습 출석인정 절차를 안내해 드립니다.\n\n1. 신청서 제출: 체험학습 시작 [신청기한]일 전까지 담임교사에게 제출 후 학교장 사전 승인 확인\n2. 결과보고서 제출: 체험학습 종료 후 [보고기한]일 이내에 보고서 및 증빙자료 제출\n3. 연간 인정 일수: 본교 학칙 기준 연간 [인정일수]일 이내\n\n※ 사전 승인 없이 실시하거나 기한 내 보고서를 제출하지 않을 경우 미인정 결석으로 처리되오니 유의해 주시기 바랍니다.' },
            { id: 't8', title: '감염병(독감·수두 등) 등교중지 및 출석인정 안내', content: '[학생이름] 학부모님 안녕하십니까. [학년반] 담임교사 [담임]입니다.\n학교 내 감염병 확산 예방을 위해 법정 감염병([감염병명]) 진단 시 전염 기간 동안 등교중지(출석인정 결석)가 적용됩니다.\n\n- 등교중지 기간: 의사 소견서상 격리 권고 기간\n- 등교 시 제출 서류: 진료확인서, 의사소견서, 진단서 중 1부 ([감염병명] 및 격리기간 명시)\n\n학생이 충분히 쉬고 건강하게 쾌유하기를 바랍니다.' },
            { id: 't9', title: '미등교·결석 학생 보호자 확인 및 결석계 안내', content: '[학생이름] 학부모님 안녕하십니까. [학교명] [학년반] 담임교사 [담임]입니다.\n오늘([오늘]) [학생이름] 학생이 등교 시각까지 등교하지 않아 안전 확인차 연락드립니다. 현재 학생의 소재와 건강 상태를 회신해 주시기 바랍니다.\n\n질병으로 결석한 경우, 결석한 날부터 5일 이내에 결석 신고서와 해당 증빙서류를 제출해 주세요. 필요한 서류는 결석 기간과 사유에 따라 다르므로 학교 안내를 확인해 주세요.' },
            { id: 't10', title: '식품 알레르기 및 건강 상태 사전 조사 안내', content: '학부모님 안녕하십니까. 안전한 학교 급식 및 요리·체험 활동을 위해 학생별 식품 알레르기 및 특이 건강 상태를 조사합니다.\n\n- 조사 항목: 알레르기 유발 식품 번호, 증상 정도, 에피펜 소지 여부, 체육 활동 시 유의사항\n- 회신 기한: [회신기한]까지\n\n변동 사항이 생기면 언제든 담임교사([담임])에게 알려주시기 바랍니다.' },
            { id: 't11', title: '민원 면담 사전 예약 및 소통 창구 안내', content: '학부모님 안녕하십니까. [학교명] [학년반] 담임교사 [담임]입니다.\n학생들의 수업권 보호와 깊이 있는 상담을 위해 교사 면담 및 유선 상담은 사전 예약제로 운영되고 있습니다.\n\n- 연락 가능 시간: 평일 [연락가능시간] (수업 시간 중에는 통화가 어렵습니다)\n- 방문 면담 신청: 방문 전 하이톡/학교 대표번호로 일시 사전 협의\n\n학생 지도에 최선을 다하겠습니다. 감사합니다.' },
            { id: 't12', title: '학급 교육활동 물품 구입 품의서', content: '1. 관련: [학교명] 교육과정 운영 계획\n2. [학년/반] 원활한 수업 및 학급 운영을 위하여 다음과 같이 교육활동 물품을 구입하고자 합니다.\n 가. 품목 및 수량: [품목명] 외 [수량]종 (붙임 내역서 참조)\n 나. 소요예산: 금 [예산액]원\n 다. 예산과목: [예산과목]\n 라. 구입방법: 학교장터(S2B) 또는 신용카드 구입\n붙임  물품 구입 내역서 1부.  끝.' },
            { id: 't13', title: '개인정보 수집·이용 및 제3자 제공 동의 안내', content: '학부모님 안녕하십니까. [학교명]에서는 [사업또는행사명] 운영을 위하여 「개인정보 보호법」에 따라 아래와 같이 개인정보 수집·이용 및 제3자 제공 동의를 받고자 합니다.\n\n1. 수집·제공받는 자: [제공기관명]\n2. 목적: [수집목적]\n3. 항목: 학년, 반, 성명, [추가항목]\n4. 보유 및 이용 기간: [보유기간]\n\n동의서를 확인하신 후 [제출기한]까지 회신해 주시기 바랍니다.' },
            { id: 't14', title: '통합학급 교육활동 안내 및 협력 지도 협조문', content: '학부모님 안녕하십니까. [학교명] [학년반] 담임교사 [담임]입니다.\n우리 반은 서로의 다름을 이해하고 함께 성장하는 통합교육 학급으로 운영됩니다. 특수교사 선생님과 긴밀히 협력하여 모든 학생이 배려와 존중을 배우고 안전하게 수업에 참여할 수 있도록 세심히 지도하겠습니다. 가정에서도 따뜻한 격려와 응원을 부탁드립니다.' },
            { id: 't15', title: '복무(출장·연가·병가)에 따른 보결 및 합반 협조 요청', content: '[동학년선생님] 선생님, 안녕하십니까. [학년반] [담임]입니다.\n[일시] [복무사유]로 인하여 부득이하게 자리를 비우게 되어 보결(자습 감독) 협조를 부탁드립니다.\n\n- 대상 교시: [대상교시]\n- 학생 활동 안내: [자습과제내용]\n- 특이사항: [주의할학생및전달사항]\n\n교탁 위에 학습지와 안내 자료를 준비해 두었습니다. 늘 배려해 주셔서 진심으로 감사합니다.' },
            { id: 't16', title: '복직 교원 부임 및 학급 운영 안내장', content: '학부모님 안녕하십니까. [오늘]자로 복직하여 [학교명] [학년반] 학생들과 함께하게 된 교사 [담임]입니다.\n아이들이 학기 중 변화에도 안정감을 느끼고 즐겁게 학교생활을 이어갈 수 있도록 기존 학급 규칙과 일과를 존중하며 정성껏 지도하겠습니다. 궁금하신 점이나 전달하실 사항은 편히 연락 주시기 바랍니다.' },
            { id: 't17', title: '학기말 학교생활기록부 마감 전 출결·기록 확인 안내', content: '학부모님 안녕하십니까. [학년반] 담임교사 [담임]입니다.\n학기말 학교생활기록부 마감을 앞두고 출결 증빙서류(결석계, 교외체험학습 보고서 등) 미제출 건이 있는지 최종 확인하고 있습니다.\n\n- 마감 기한: [마감기한]까지\n- 확인 사항: 미제출 결석계·진료확인서, 체험학습 보고서, 개명·주민번호 정정 사항 등\n\n기한 이후에는 정정이 어려우니 기한 내 제출을 부탁드립니다.' },
            { id: 't18', title: '학부모 공개수업 참관 안내장', content: '학부모님 안녕하십니까. 자녀의 학교생활과 수업 모습을 살펴보실 수 있도록 학부모 공개수업을 다음과 같이 실시합니다.\n\n1. 일시: [공개수업일시]\n2. 장소: [학년반] 교실\n3. 과목 및 주제: [과목명] — [수업주제]\n4. 유의사항: 수업 중 사진·동영상 촬영 및 녹음은 학생 초상권과 교육활동 보호를 위해 금지되어 있습니다.\n\n바쁘시더라도 참석하시어 아이들에게 큰 격려를 보내주시기 바랍니다.' },
            { id: 't19', title: '기초학력 맞춤형 지도(두드림·보충지도) 참여 동의 안내', content: '[학생이름] 학부모님 안녕하십니까. [학교명] [학년반] 담임교사 [담임]입니다.\n학생의 기초 학습 자신감을 높이고 맞춤형 성장을 돕기 위해 아래와 같이 보충 학습 지원 프로그램을 운영하고자 합니다.\n\n1. 운영 기간 및 요일: [운영기간] ([운영요일및시간])\n2. 지도 영역: [지도영역]\n3. 참가비: 무료 (학교 예산 전액 지원)\n\n동봉된 참여 동의서를 작성하시어 [제출기한]까지 보내주시기 바랍니다.' },
            { id: 't20', title: '수업 집중 및 생활지도 가정 연계 협조 안내', content: '[학생이름] 학부모님 안녕하십니까. [학년반] 담임교사 [담임]입니다.\n평소 밝게 생활하는 [학생이름] 학생이 최근 수업 중 [관찰행동] 모습을 보여, 학교에서도 바른 학습 습관을 기를 수 있도록 격려하며 지도하고 있습니다.\n가정에서도 학생이 규칙을 지키고 친구들과 배려하며 지낼 수 있도록 따뜻한 대화와 관심 부탁드립니다. 통화 가능하신 시간을 알려주시면 자세히 말씀 나누겠습니다.' },
            { id: 't21', title: '학교에서 약 먹기 보호자 확인서', content: '[학교명] [학년반] 담임교사 [담임] 선생님께\n\n아래와 같이 학교에서 약을 먹어야 하여 알려 드립니다.\n\n1. 학생: [학생이름]\n2. 까닭(증상): [증상]\n3. 약 이름: [약이름]\n4. 한 번 먹는 양: [먹는양]\n5. 먹는 시간과 기간: [먹는시간]\n6. 보관 방법과 주의할 점: [주의할점]\n7. 알레르기: [알레르기여부]\n\n※ 약 봉투에 학생 이름을 적어 한 번 먹을 양만 보내 주세요.\n※ 학교 보건실 기준에 따라 도와드리기 어려운 약이 있을 수 있습니다.\n\n날짜: [오늘]\n보호자: [보호자이름] (서명)' },
            { id: 't22', title: '학급 규칙과 보상 안내 및 의견 받기', content: '학부모님 안녕하십니까. [학교명] [학년반] 담임교사 [담임]입니다.\n학생들과 함께 정한 우리 반 규칙과 칭찬 방법을 안내드립니다. 살펴보시고 의견이 있으면 [회신기한]까지 알려 주세요.\n\n1. 우리 반 규칙\n [학급규칙]\n2. 칭찬과 보상 방법\n [보상방법]\n3. 규칙을 지키지 못했을 때\n [지도방법]\n\n모든 내용은 학교 규칙 안에서 운영하며, 보내 주신 의견을 살펴 고치겠습니다. 감사합니다.' },
            { id: 't23', title: '수업 중 휴대전화 사용 안내', content: '학부모님 안녕하십니까. [학교명] [학년반] 담임교사 [담임]입니다.\n초·중등교육법에 따라 학생은 수업 중에 휴대전화 등 스마트기기를 쓸 수 없습니다. 장애가 있는 학생의 보조기기, 교육 목적, 긴급한 상황으로 학교가 허용한 때는 쓸 수 있습니다.\n\n- 우리 학교 규칙: [학교규칙]\n- 급한 연락: [학교전화]로 전화해 주시면 학생에게 전하겠습니다.\n\n가정에서도 휴대전화를 바르게 쓰도록 함께 이야기해 주시기 바랍니다.' }
        ];
        // 상황 가이드에 대한 맞춤형 문서 양식(doc) 및 업무 플로우(course) 매핑
        const SITUATION_ACTION_MAP = {
            1: { doc: 't3', course: null, docLabel: '보건실 응급처치 알림장' },
            2: { doc: 't11', course: 9, docLabel: '민원 면담 사전예약 안내문' },
            3: { doc: 't1', course: 5, docLabel: '학폭 초기 학부모 안내문' },
            4: { doc: 't12', course: 6, docLabel: '물품 구입 품의서 양식' },
            5: { doc: 't15', course: null, docLabel: '보결 수업 협조 요청문' },
            6: { doc: 't9', course: null, docLabel: '미등교 확인 및 결석계 안내' },
            7: { doc: 't20', course: 9, docLabel: '생활지도 가정 연계 안내' },
            8: { doc: 't11', course: 9, docLabel: '교육활동 보호 안내문' },
            9: { doc: 't2', course: 1, docLabel: '현장체험학습 품의서' },
            10: { doc: 't8', course: null, docLabel: '감염병 등교중지 안내문' },
            11: { doc: 't10', course: null, docLabel: '알레르기 사전 조사 안내' },
            12: { doc: 't16', course: null, docLabel: '복직 인사 및 학급 안내장' },
            13: { doc: 't14', course: null, docLabel: '통합학급 협력 안내문' },
            14: { doc: 't13', course: null, docLabel: '개인정보 제공 동의 안내' },
            15: { doc: 't17', course: null, docLabel: '생기부 마감 전 확인 안내' },
            18: { doc: null, course: 5 },
            23: { doc: null, course: 5 },
            24: { doc: 't20', course: null, docLabel: '생활지도 가정 연계 안내' },
            27: { doc: 't21', course: null, docLabel: '약 먹기 보호자 확인서' }
        };
        const EDUCATION_OFFICES = [
            { code: 'seoul', name: '서울특별시교육청', url: 'https://www.sen.go.kr' },
            { code: 'gyeonggi', name: '경기도교육청', url: 'https://www.goe.go.kr' },
            { code: 'incheon', name: '인천광역시교육청', url: 'https://www.ice.go.kr' },
            { code: 'busan', name: '부산광역시교육청', url: 'https://www.pen.go.kr' },
            { code: 'daegu', name: '대구광역시교육청', url: 'https://www.dge.go.kr' },
            { code: 'gwangju', name: '광주광역시교육청', url: 'https://www.gen.go.kr' },
            { code: 'daejeon', name: '대전광역시교육청', url: 'https://www.dje.go.kr' },
            { code: 'ulsan', name: '울산광역시교육청', url: 'https://www.use.go.kr' },
            { code: 'sejong', name: '세종특별자치시교육청', url: 'https://www.sje.go.kr' },
            { code: 'gangwon', name: '강원특별자치도교육청', url: 'https://www.gwe.go.kr' },
            { code: 'chungbuk', name: '충청북도교육청', url: 'https://www.cbe.go.kr' },
            { code: 'chungnam', name: '충청남도교육청', url: 'https://www.cne.go.kr' },
            { code: 'jeonbuk', name: '전북특별자치도교육청', url: 'https://www.jbe.go.kr' },
            { code: 'jeonnam', name: '전라남도교육청', url: 'https://www.jne.go.kr' },
            { code: 'gyeongbuk', name: '경상북도교육청', url: 'https://www.gbe.kr' },
            { code: 'gyeongnam', name: '경상남도교육청', url: 'https://www.gne.go.kr' },
            { code: 'jeju', name: '제주특별자치도교육청', url: 'https://www.jje.go.kr' }
        ];
        const EDUTECH_TOOLS = [
            { name: "Canva (캔바)", desc: "수업 PPT · 학급 게시물 디자인", url: "https://www.canva.com", prompt: "초등 3학년 체육 수업 안전규칙 포스터 양식 찾아줘" },
            { name: "Suno", desc: "학급송 · 계기교육 창작곡 AI", url: "https://suno.com", prompt: "초등학생이 부르기 쉬운 밝은 학급 규칙 동요 만들어줘" },
            { name: "Cursor AI", desc: "교실 미니 웹앱 코딩 AI 에디터", url: "https://cursor.sh", prompt: "바닐라 JS로 전자칠판에서 쓸 1분 구구단 퀴즈 웹앱 짜줘" },
            { name: "ChatGPT", desc: "가정통신문 초안 · 수업 아이디어 자동화", url: "https://chatgpt.com", prompt: "초등 운동회 학년군별 협동 릴레이 게임 아이디어 5가지 추천해줘" },
            { name: "Padlet (패들릿)", desc: "모둠 활동 결과물을 함께 붙이는 게시판", url: "https://padlet.com", prompt: "독서 토론 후 모둠별 한 줄 감상평과 질문을 포스트잇으로 붙여보세요" },
            { name: "Kahoot! / 띵커벨", desc: "실시간 참여형 형성평가 퀴즈", url: "https://www.tkbell.co.kr", prompt: "오늘 배운 사회 단원 핵심 개념 OX 및 4지선다 퀴즈 10문항 출제" }
        ];

        // ----------------------------------------------------
        // 2. 데이터 (terms.json에서 불러오고, 실패하면 아래 내장 데이터 사용)
        //    ※ 용어·상황 가이드·내비게이터·연간 업무를 고치려면 terms.json만 수정하면 됩니다.
        // ----------------------------------------------------
        // 아래 내장 데이터는 terms.json과 같은 내용입니다 (terms.json을 못 불러올 때 사용)

        let DB = [];
        let LEGACY_TERM_MAP = {};
        let PUBLIC_LINKS = { situations: [], courses: [] };
        let CONTENT_META = null;
        const SEARCH_LINKS = [
            { words: ['퇴근 후 연락', '밤에 연락', '주말 연락', '학부모 민원', '민원', '민원 대응', '민원 응대', '보호자 민원'], terms: [97, 101], situations: [2, 8], courses: [9] },
            { words: ['나이스 출결', '출결 입력', '출결 마감', '출결 처리'], terms: [83, 80, 5], situations: [6], courses: [] },
            { words: ['연수 시간', '연수 이수', '연수 학점', '연수 실적'], terms: [112, 114, 3013], situations: [], courses: [] },
            { words: ['졸업식', '졸업 처리', '졸업장'], terms: [88], situations: [], courses: [] },
            { words: ['담임 업무', '담임 할 일', '학급 담임', '담임 수당'], terms: [149, 3005, 83], situations: [], courses: [] },
            { words: ['방학 근무', '방학 중 근무', '방학 연수 계획'], terms: [3013, 3001], situations: [], courses: [] },
            { primary: 'workflow', words: ['현장체험학습 준비', '현장체험학습 준비해요'], terms: [120], situations: [9], courses: [1] },
            { primary: 'situation', words: ['학생이 다쳤어요', '학생 다쳤어요', '애가 다쳤어요', '아이가 다쳤어요', '학생 부상', '피가 나요', '다침'], terms: [10, 1002], situations: [1], courses: [] },
            { primary: 'situation', words: ['학폭', '학폭 신고', '학교폭력 신고'], terms: [4, 2005], situations: [3], courses: [5] },
            { primary: 'workflow', words: ['물건 살 때', '학급 물품 구입'], terms: [3], situations: [4], courses: [6] },
            { words: ['출석인정결석'], terms: [80], situations: [], courses: [] },
            { words: ['응급처치', '병원 치료비', '공제회 청구', '보건실'], terms: [10, 50, 1002], situations: [1], courses: [] },
            { primary: 'situation', words: ['아파서 못가요', '출근 못해요', '몸살', '병가 내기', '진단서 기준', '조퇴할래요', '병원 다녀올게요'], terms: [1001, 82, 5], situations: [5], courses: [] },
            { words: ['내일 쉬고 싶어요', '연차 쓰기', '휴가 신청', '나이스 복무', '반차', '지참'], terms: [3001, 5, 82, 1001, 35], situations: [5], courses: [] },
            { words: ['부모님 전화', '엄마가 화났어요', '학부모 항의', '악성 민원', '폭언', '교권 침해', '밤에 전화'], terms: [97, 2003, 99], situations: [2, 8], courses: [9] },
            { words: ['아이들이 싸웠어요', '다툼', '괴롭힘', '단톡방 욕설'], terms: [4, 2005], situations: [3], courses: [5] },
            { primary: 'situation', words: ['무단결석', '무단 결석', '미인정결석'], terms: [79, 83, 3019], situations: [6], courses: [] },
            { primary: 'situation', words: ['애가 안 왔어요', '연락두절', '미등교', '결석계 서류', '아파서 결석'], terms: [80, 5], situations: [6], courses: [] },
            { words: ['가족여행', '교외체험학습 신청', '체험학습 보고서', '국내외 체험학습'], terms: [120, 80], situations: [9], courses: [1] },
            { words: ['독감 걸렸어요', '코로나', '수두', '전염병', '법정감염병', '등교중지'], terms: [131, 80, 50], situations: [10], courses: [] },
            { words: ['전학 왔어요', '전학 가요', '전학생', '전입생', '전출생', '반 배정'], terms: [85, 5], situations: [], courses: [] },
            { words: ['생기부 뭐 써요', '행특 예시', '세특 작성', '바이트 계산', '생기부 금지어'], terms: [2001, 5], situations: [15], courses: [] },
            { primary: 'workflow', words: ['돈 어떻게 써요', '예산 집행', '법인카드 결제', '견적서', '물건 도착', '검수하기'], terms: [3, 6, 53, 55, 56], situations: [4], courses: [6] },
            { words: ['공문 어떻게 써요', '기안 올리기', '결재 취소', '문서 반려', '공람 처리'], terms: [65, 60, 61, 62, 63, 64, 6], situations: [], courses: [] },
            { primary: 'situation', words: ['수업 방해해요', '돌아다니는 아이', '말 안 듣는 학생', '말을 안 들어요', '소리를 질러요', '수업 시간에 떠들어요', '훈육 방법', '분리 조치'], terms: [150, 97], situations: [7], courses: [] },
            { primary: 'workflow', words: ['상담주간 준비', '학부모 상담 신청', '학부모 총회'], terms: [100, 101, 40], situations: [], courses: [7] },
            { words: ['월급 명세서', '수당 신청', '출산 수당', '결혼 수당', '복지포인트', '호봉 언제 올라요'], terms: [30, 31, 32, 33, 34, 35], situations: [], courses: [] },
            { words: ['이사 가요', '학교 옮기기', '학교 옮기고 싶어요', '전근', '다른 학교 가고 싶어요', '전보', '전보 점수', '관내 전보', '벽지', '도서벽지', '벽지 점수', '전보 내신', '만기 언제예요', '타시도 교류'], terms: [1, 11, 12, 13, 14, 20], situations: [], courses: [4] },
            { words: ['육아휴직', '육아휴직 복직', '휴직 신청', '복직 신청', '복직', '휴직 끝나가요'], terms: [3002, 16], situations: [12], courses: [] },
            { words: ['급식 알레르기', '우유', '편식', '급식 지도', '우유 급식', '배탈 났어요'], terms: [135, 49, 44], situations: [11], courses: [] },
            { words: ['통합학급', '특수학급 아이', '개별화교육', 'IEP'], terms: [109, 52, 110], situations: [13], courses: [] },
            { words: ['기초학력 부진', '한글 못 읽어요', '진단검사', '두드림'], terms: [103, 106, 104], situations: [], courses: [8] },
            { words: ['공개수업 준비', '수업 지도안', '동료장학'], terms: [102], situations: [], courses: [] },
            { words: ['교실 고장났어요', '에어컨 고장', '문 고장', '수리 요청'], terms: [42, 43, 57], situations: [], courses: [] },
            { words: ['개인정보 파일', '명단 암호', '정보공개 청구'], terms: [58, 59], situations: [14], courses: [] },
            // 복무·수당 등 자주 찾는 말 (3001~ 용어는 data/terms-extra.json)
            { words: ['연가', '연차'], terms: [3001, 35, 5], situations: [], courses: [] },
            { words: ['출장', '출장 신청', '여비'], terms: [3003, 5], situations: [], courses: [] },
            { words: ['초과근무', '시간외근무', '야근 수당'], terms: [3004, 5], situations: [], courses: [] },
            { words: ['담임수당', '교직수당', '보직수당'], terms: [3005], situations: [], courses: [] },
            { words: ['성과급', '성과상여금'], terms: [3006, 22, 23], situations: [], courses: [] },
            { words: ['아동학대 신고', '아동학대', '학대', '학대 의심', '멍이 들었어요', '맞고 왔어요'], terms: [3007, 3027], situations: [17], courses: [] },
            { words: ['보결', '보강 수업', '결강', '보결수당', '보결 수당'], terms: [3008, 28], situations: [], courses: [] },
            // 줄임말·입말. docs = 문서 양식 번호, views = 함께 보여 줄 화면
            { words: ['시간외수당', '시간외 수당', '시간외 근무', '초근', '초과근무수당', '야근'], terms: [3004, 5], situations: [], courses: [] },
            { primary: 'situation', words: ['애가 안 와요', '아이가 안 와요', '학생이 안 와요', '학생이 안 왔어요', '아이가 학교에 안 와요', '학생이 학교에 안 와요', '등교를 안 했어요', '등교 안 했어요', '전화를 안 받아요', '전화 안 받아요', '연락이 안 돼요', '학생 가출', '가출'], terms: [79, 80, 83], situations: [6], courses: [], docs: ['t9'] },
            { primary: 'situation', words: ['학부모가 화났어요', '학부모가 화를 내요', '학부모가 소리 질러요', '학부모가 찾아왔어요', '학부모 전화 무서워요'], terms: [97, 101, 99], situations: [2, 8], courses: [9], docs: ['t11'] },
            { primary: 'situation', words: ['독감', '감기', '수족구', '수족구병', '장염', '노로바이러스', '눈병', '열나요', '열나는', '열이 나요', '볼거리', '홍역', '인플루엔자'], terms: [131, 80, 78], situations: [10], courses: [], docs: ['t8'] },
            { words: ['행특', '세특', '행동특성', '교과세특', '특기사항', '생기부 문장', '행발', '행발 예시', '행동발달'], terms: [2001], situations: [15], courses: [], docs: ['t17'], views: ['tools-record'] },
            { words: ['통지표', '성적표', '생활통지표', '학기말 통지표'], terms: [2001, 74, 73], situations: [15], courses: [], docs: ['t17'], views: ['tools-record'] },
            { words: ['생기부 마감', '생기부 입력', '학기말 마감', '학년말 마감'], terms: [2001, 5], situations: [15], courses: [], docs: ['t17'], views: ['tools-record'] },
            { primary: 'workflow', words: ['1정', '1정 연수', '1급 정교사', '정교사 1급', '일정 연수'], terms: [113, 32], situations: [], courses: [10] },
            { words: ['자리 배치', '자리 바꾸기', '짝 바꾸기', '자리표', '발표자 뽑기', '타이머', '뽑기'], terms: [149], situations: [], courses: [], views: ['tools-class'] },
            { words: ['가정통신문', '안내장', '알림장', '동의서'], terms: [65], situations: [], courses: [], views: ['tools-doc'] },
            { words: ['결석계', '결석 신고서', '결석신고서', '진단서', '처방전', '진료 확인서'], terms: [78, 80, 79], situations: [6], courses: [], docs: ['t9'], views: ['attendance'] },
            { except: [143], words: ['버스', '현장학습 버스', '버스 계약', '전세버스', '체험학습 버스', '차량 임차'], terms: [120, 55, 3], situations: [9], courses: [1], docs: ['t2'] },
            { words: ['월급', '급여', '봉급', '월급날', '급여명세서'], terms: [32, 30, 3005, 33, 34], situations: [], courses: [] },
            { words: ['반편성', '반 편성', '새 학년 준비', '새학기 준비'], terms: [151, 149], situations: [], courses: [], views: ['year', 'start'] },
            { words: ['첫 출근', '첫날', '신규 발령', '발령', '초임', '신규교사', '새내기 교사'], terms: [147, 148, 151], situations: [], courses: [], views: ['start'] },
            { words: ['퇴근 시간', '출근 시간', '근무 시간', '점심시간 근무', '근무시간', '조기 퇴근'], terms: [3001, 3004, 3011, 82], situations: [], courses: [] },
            { words: ['나이스 접속', '나이스 오류'], terms: [5, 3046], situations: [], courses: [] },
            { words: ['에듀파인 오류', '에듀파인 로그인', '품의 올리기', '품의서'], terms: [3, 6], situations: [4], courses: [6], docs: ['t12'] },
            { words: ['한글 미해득', '한글을 몰라요', '한글 모르는 아이', '글을 못 읽어요', '공부 못 따라와요'], terms: [103, 106, 107, 105], situations: [], courses: [8], docs: ['t19'] },
            { words: ['임신', '임산부', '모성보호시간', '출산', '출산휴가', '난임', '배우자 출산', '태아 검진'], terms: [3010, 3002, 3011], situations: [], courses: [] },
            { words: ['결혼', '장례', '조부모상', '부친상', '경조사', '경조 휴가', '경조사 휴가'], terms: [3010, 80, 34], situations: [], courses: [] },
            { words: ['인사기록', '경력증명서', '재직증명서', '인사기록카드', '경력 확인'], terms: [5, 23, 32], situations: [], courses: [] },
            { words: ['체벌', '손들고 서기', '벌 세우기', '혼내도 되나요', '훈계'], terms: [150, 97], situations: [7], courses: [] },
            { words: ['녹음', '몰래 녹음', '수업 녹음', '촬영', '몰래 촬영'], terms: [97, 59, 99], situations: [2], courses: [9] },
            { words: ['입학식', '신입생', '입학생', '1학년 담임'], terms: [151, 149, 84], situations: [], courses: [], views: ['year'] },
            { words: ['방학식', '방학 준비', '종업식', '개학', '개학 준비'], terms: [3013, 151, 2001], situations: [], courses: [], views: ['year'] },
            { words: ['학부모총회', '학부모 총회 준비', '상담주간', '학부모 상담'], terms: [100, 101, 40], situations: [], courses: [7], docs: ['t6'], views: ['counsel'] },
            { words: ['사직', '그만두고 싶어요', '퇴사', '사표'], terms: [19, 17, 36], situations: [], courses: [] },
            { words: ['다툼 중재', '친구랑 싸워요', '친구를 때렸어요', '때렸어요', '맞았어요', '따돌림', '왕따', '은따'], terms: [4, 2005, 2004], situations: [3], courses: [5], docs: ['t1'] },
            // 청렴·겸직·연말정산·위기학생·저작권 등 (용어 3014~3026)
            { words: ['김영란법', '선물', '학부모 선물', '학부모가 선물을 줘요', '스승의 날', '스승의날 선물', '촌지', '청렴', '음료수 받아도 되나요', '카네이션'], terms: [3014], situations: [], courses: [] },
            { words: ['겸직', '겸직 신청', '유튜브', '유튜브 해도 되나요', '블로그 수익', '부업', '알바', '투잡', '책 출판'], terms: [3015, 3016], situations: [], courses: [] },
            { words: ['외부강의', '외부 강의', '강의료', '강사료', '강의 나가요', '원고료'], terms: [3016, 3015], situations: [], courses: [] },
            { words: ['연말정산', '소득공제', '세액공제', '13월의 월급', '세금 환급', '원천징수', '원천징수영수증', '월세 공제', '안경 공제', '의료비 공제', '카드 공제', '기부금', '부양가족'], terms: [3017, 32], situations: [], courses: [] },
            { primary: 'situation', words: ['자해', '자살', '죽고 싶어요', '죽고 싶대요', '죽고 싶다고 해요', '손목 자해', '손목 상처', '위기학생', '우울', '생명존중'], terms: [3018, 51, 3019], situations: [16], courses: [], views: ['counsel'] },
            { words: ['학맞통', '통합지원', '교육복지', '도움이 필요한 학생', '가정 형편', '저소득'], terms: [3019, 104], situations: [], courses: [] },
            { words: ['성폭력', '성희롱', '성추행', '성범죄', '불법촬영'], terms: [3020, 4], situations: [18], courses: [] },
            { words: ['다문화', '다문화 학생', '외국인 학생', '이주배경', '중도입국', '한국말을 못해요', '한국어를 못해요', '한국어 교육'], terms: [3021, 84, 85], situations: [], courses: [] },
            { words: ['틱', '틱장애', '틱 증상', 'ADHD', '정서행동', '정서행동검사', '정서행동특성검사', '관심군', '마음건강', '심리검사', '산만해요', '주의력'], terms: [3022, 51, 3018], situations: [], courses: [], views: ['counsel'] },
            { words: ['도난', '돈이 없어졌어요', '물건이 없어졌어요', '훔쳤어요', '소지품 검사', '가방 검사', '물건 분실', '휴대폰 압수', '핸드폰 압수', '물건 압수', '소지품'], terms: [3023, 150], situations: [7], courses: [] },
            { words: ['초상권', '학생 사진', '사진 올리기', '사진 게시', '사진 동의', '학급 SNS', '학급 밴드', '졸업앨범'], terms: [3024, 59], situations: [14], courses: [] },
            { words: ['저작권', '영상 틀어주기', '영화 보여주기', '유튜브 틀어주기', '폰트', '학습지 공유', '음악 틀기'], terms: [3025], situations: [], courses: [] },
            { words: ['학급운영비', '학급 운영비', '학급비', '간식비', '학급 간식', '간식 사기', '담임 돈'], terms: [3026, 3], situations: [4], courses: [6] },
            // 긴급·교사 보호·휴직·학교 운영 (용어 3027~3040, 상황 16~21)
            { primary: 'situation', words: ['아동학대로 신고당했어요', '신고당했어요', '아동학대 신고 당함', '고소당했어요', '고소', '경찰 조사', '학부모가 고소', '피소', '아동학대로 신고당함', '신고당함', '신고를 당했어요'], terms: [3027, 99, 98], situations: [19], courses: [] },
            { words: ['변호사', '소송', '법률 상담'], terms: [99, 3027, 98], situations: [19], courses: [] },
            { words: ['갑질', '직장 내 괴롭힘', '직장 괴롭힘', '동료랑 갈등', '동료 갈등', '부당한 지시', '관리자 갈등', '선배가 괴롭혀요'], terms: [3028, 152, 3029], situations: [], courses: [], except: [4, 2005] },
            { words: ['번아웃', '지쳤어요', '너무 힘들어요', '교사 상담', '상담받고 싶어요', '심리상담', 'EAP', '마음건강 휴가', '우울해요', '출근하기 싫어요', '교원 치유'], terms: [3029, 1001, 3030], situations: [], courses: [] },
            { words: ['휴직', '간병휴직', '가족돌봄휴직', '질병휴직', '고용휴직', '유학휴직', '동반휴직', '자율연수휴직', '무급휴직', '난임휴직', '휴직 종류', '휴직 급여'], terms: [3030, 3002, 16], situations: [12], courses: [] },
            { words: ['육아기 단축근무', '단축근무', '시간선택제', '근무시간 단축', '짧게 일하기'], terms: [3031, 3011, 3002], situations: [], courses: [] },
            { words: ['대학원', '교육대학원', '야간대학원', '계절제', '석사', '박사'], terms: [3032, 3013, 3030], situations: [], courses: [], except: [3015] },
            { words: ['당직', '일직', '숙직', '방학 중 출근', '방학 당번'], terms: [3033, 3013], situations: [], courses: [], except: [38, 3015] },
            { words: ['임용대기', '임용 대기', '발령 대기', '미발령', '발령 언제'], terms: [3034, 147], situations: [], courses: [] },
            { words: ['한부모', '이혼', '이혼 가정', '친권', '양육권', '면접교섭', '결손가정', '조손가정'], terms: [3035, 59], situations: [20], courses: [] },
            { primary: 'situation', words: ['친부가 찾아왔어요', '아이를 데려가요', '아이를 데려가겠대요', '따로 사는 부모', '아빠가 데리러 왔어요', '엄마가 데리러 왔어요'], terms: [3035], situations: [20], courses: [] },
            { words: ['휴업', '휴교', '재량휴업일', '임시휴업', '단축수업', '등교 시간 조정', '폭염 휴업', '눈 와요 휴교', '태풍', '폭설'], terms: [3036, 130], situations: [], courses: [] },
            { primary: 'situation', words: ['지진', '여진', '교실이 흔들려요', '지진 대피'], terms: [3037, 128], situations: [21], courses: [] },
            { words: ['상장', '시상', '표창장', '수상경력', '수상'], terms: [3038], situations: [], courses: [] },
            { words: ['시수', '시수표', '수업일수', '주간학습안내', '주안', '주간학습'], terms: [3039, 67], situations: [], courses: [] },
            { words: ['학생회', '학생자치회', '전교회장', '반장 선거', '학급 임원', '임원 선거', '학급회의'], terms: [3040, 69], situations: [], courses: [] },
            // 징계·교육과정·물품·인증서·교육비·정치적 중립·해외 근무 (용어 3041~3049)
            { words: ['징계', '징계위원회', '소청', '소청심사', '음주운전', '음주 단속', '음주', '견책', '감봉', '정직', '파면', '해임', '징계 받으면', '품위유지'], terms: [3041, 99], situations: [], courses: [], except: [4, 2004, 2005] },
            { words: ['학교자율시간', '학교 자율시간', '자율시간', '학교장 개설 과목'], terms: [3042, 3043, 67], situations: [], courses: [], except: [69] },
            { words: ['범교과', '범교과 학습', '인성교육', '통일교육', '독도교육', '민주시민교육', '환경교육', '인권교육', '경제교육', '안전교육', '안전교육 시간', '안전교육 시수', '성교육', '성교육 시간', '성교육 시수', '의무 시수'], terms: [3043, 3039], situations: [], courses: [] },
            { words: ['영재', '영재교육', '영재교육원', '영재학급', '정보영재', '과학영재', '영재 추천서', '추천서', '추천서 써 달래요'], terms: [3044], situations: [], courses: [] },
            { words: ['물품 폐기', '폐기 물품', '비품 폐기', '책상 폐기', '컴퓨터 폐기', '책상 버리기', '컴퓨터 버리기', '낡은 책상', '물건 버리기', '불용품', '불용 처리', '불용 결정', '재물조사', '재물 조사', '물품 대장', '물품 스티커'], terms: [3045, 56], situations: [], courses: [] },
            { words: ['업무포털', '업무포털 로그인', '인증서', '인증서 갱신', '인증서 만료', '인증서 비밀번호', '인증서 재발급', '인증서 발급', '교육행정전자서명', 'EPKI', 'GPKI', '나이스 로그인', '나이스 비밀번호', '비밀번호 초기화', '비밀번호 분실', '비밀번호 잊어버렸어요', '비번', '로그인이 안 돼요'], terms: [3046, 5], situations: [], courses: [] },
            { words: ['교육비', '교육비 지원', '교육비 신청', '교육급여', '교육활동지원비', '기초생활수급', '기초생활수급자', '기초수급', '수급자', '차상위', '저소득층', '저소득', '가정 형편', '형편이 어려워요'], terms: [3047, 3019], situations: [], courses: [] },
            { words: ['정치', '정치적 중립', '정치 활동', '정치 이야기', '정치 글', '선거운동', '출마', '정당 가입', '정당 활동', '대통령 선거', '지방선거', '시국선언'], terms: [3048], situations: [], courses: [] },
            { words: ['해외 파견', '해외 근무', '해외 학교', '해외 한국학교', '재외한국학교', '한국학교', '재외교육기관', '파견교사', '파견 교사', '외국 학교 근무'], terms: [3049, 15, 3030], situations: [], courses: [] },
            // 있는 내용으로 이어 주는 입말
            { primary: 'situation', words: ['뼈가 부러졌어요', '부러졌어요', '골절', '피가 나요', '이가 부러졌어요', '쓰러졌어요', '기절했어요', '숨을 못 쉬어요', '목에 걸렸어요', '화상', '데었어요', '발목을 삐었어요', '눈을 다쳤어요', '넘어졌어요', '넘어져서', '피나요', '피가 나'], terms: [1002, 10, 50], situations: [1], courses: [], docs: ['t3'] },
            { primary: 'situation', words: ['싸움이 났어요', '싸움', '싸웠어요', '애들이 싸워요', '아이들이 싸워요', '몸싸움', '주먹질을 했어요'], terms: [4, 2005, 2004], situations: [3], courses: [5], docs: ['t1'] },
            { words: ['기간제 구하기', '기간제 채용', '기간제 계약', '강사 구하기', '강사비', '시간강사 계약'], terms: [28, 29], situations: [], courses: [] },
            { words: ['단체보험', '실비 청구', '실손보험', '복지포인트'], terms: [31], situations: [], courses: [] },
            { words: ['승진하려면', '승진', '승진 점수', '교감 되려면', '교감 승진', '교장 되려면'], terms: [8, 23, 21, 9], situations: [], courses: [] },
            { words: ['동료평가', '동료교원평가'], terms: [22, 3012], situations: [], courses: [] },
            { words: ['기프티콘', '커피 기프티콘', '커피 받아도 되나요'], terms: [3014], situations: [], courses: [] },
            { words: ['영화', '영화 틀어도 되나요', '영상 시청', '영화 감상'], terms: [3025], situations: [], courses: [] },
            { words: ['학급문고', '도서관', '책 빌리기'], terms: [48, 3026], situations: [], courses: [] },
            { words: ['교무회의', '교직원 회의', '직원회의'], terms: [152, 148], situations: [], courses: [] },
            { words: ['주말 출근', '주말 근무', '휴일 근무'], terms: [3004, 3033], situations: [], courses: [] },
            { words: ['휴대폰 사용', '핸드폰 사용', '수업 중 휴대폰', '생활지도 거부', '지도에 안 따라요', '휴대폰 수거', '핸드폰 수거', '휴대폰 걷기', '교실 분리', '수업 방해 분리', '학생 핸드폰', '학생 휴대폰', '핸드폰 걷기', '스마트폰', '휴대전화'], terms: [146, 150, 3023, 97], situations: [7], courses: [], docs: ['t23', 't20'] },
            { words: ['업무 떠넘기기', '일을 떠넘겨요', '업무 과다'], terms: [3028, 152, 3029], situations: [], courses: [] },
            { words: ['부장 하기 싫어요', '부장 거절'], terms: [3005, 152], situations: [], courses: [] },
            { words: ['돌봄 대기', '돌봄 신청', '돌봄 자리'], terms: [137, 45], situations: [], courses: [] },
            { words: ['cctv', 'cctv 열람', '씨씨티비'], terms: [59, 58], situations: [14], courses: [] },
            { words: ['전학 서류', '전학 가요', '전학 왔어요', '전입생', '전학생'], terms: [85, 5, 149], situations: [], courses: [] },
            { words: ['장기결석', '장기 결석', '며칠째 안 와요'], terms: [79, 83, 3019], situations: [6], courses: [] },
            { words: ['반배정', '반 배정'], terms: [151, 149], situations: [], courses: [], views: ['year'] },
            { words: ['지각했어요', '늦게 왔어요', '지각생'], terms: [81, 83], situations: [], courses: [] },
            { words: ['조퇴 신청', '외출 신청', '외출', '조퇴증', '외출증'], terms: [3001, 1001, 82], situations: [5], courses: [] },
            { words: ['연금 얼마', '연금 언제', '퇴직금'], terms: [37, 36], situations: [], courses: [] },
            { words: ['실수령액', '월급 얼마', '기간제 월급'], terms: [32, 3005, 28], situations: [], courses: [] },
            { words: ['계약직', '시간강사'], terms: [28, 29], situations: [], courses: [] },
            { primary: 'situation', words: ['등하교 사고', '교통사고', '학교 밖 사고', '코피', '경련', '발작', '토했어요', '아이가 토했어요', '벌에 쏘였어요', '머리를 다쳤어요', '의식이 없어요', '쓰러졌어요'], terms: [1002, 10, 50], situations: [1], courses: [] },
            { primary: 'situation', words: ['알레르기 쇼크', '아나필락시스', '두드러기'], terms: [1002, 135], situations: [11], courses: [] },
            { words: ['체험학습비', '현장학습 불참', '안전요원', '숙박', '사전답사', '졸업여행'], terms: [120, 119, 121], situations: [9], courses: [1] },
            { words: ['누가기록', '행동발달', '독서기록', '독서활동', '나이스 상담기록', '생기부 정정'], terms: [2001, 5], situations: [15], courses: [], views: ['tools-record'] },
            { words: ['봉사시간', '봉사 시간'], terms: [71, 2001], situations: [], courses: [] },
            { words: ['시험지', '단원평가', '채점', '시험 출제'], terms: [75, 74, 76], situations: [], courses: [] },
            { words: ['성적', '성적 처리', '성적 입력'], terms: [2001, 73, 75], situations: [15], courses: [] },
            { words: ['부장 맡으래요', '부장 수당', '보직 수당', '보직교사', '정보부장', '부장교사', '업무분장'], terms: [3005, 151, 152], situations: [], courses: [] },
            { words: ['회의록', '협의록'], terms: [65, 60], situations: [], courses: [] },
            { primary: 'situation', words: ['지출결의', '영수증', '영수증 분실', '법카', '법인카드', '도서 구입', '택배'], terms: [3, 56, 3026], situations: [4], courses: [6], except: [3023, 150] },
            { words: ['병가', '병가 며칠', '병가 진단서', '병원 갔다 와도', '병원 가려면', '수술', '입원'], terms: [1001, 3001, 78], situations: [5], courses: [] },
            { words: ['자녀돌봄', '자녀 돌봄', '가족돌봄휴가', '자녀 학교 행사', '아이 병원', '자녀 병원', '우리 아이가 아파요', '가족 간호'], terms: [3010, 3011, 3030], situations: [], courses: [] },
            { words: ['조퇴하고 싶어요', '조퇴할게요', '일찍 퇴근', '늦게 출근', '늦잠'], terms: [3001, 1001, 35], situations: [5], courses: [], except: [87] },
            { words: ['돌아가셨어요', '부모님 돌아가셨어요', '신혼여행', '이사 휴가'], terms: [3010, 3001], situations: [], courses: [] },
            { words: ['퇴직하고 싶어요', '그만두고 싶어요', '학교 그만두기', '퇴직 종류'], terms: [19, 17, 18, 37], situations: [], courses: [] },
            { words: ['수당 종류', '무슨 수당', '첫 월급'], terms: [32, 3005, 33, 30, 34, 3004], situations: [], courses: [] },
            { words: ['근평', '근평 점수', '부장 점수'], terms: [23, 21, 22], situations: [], courses: [] },
            { words: ['예산 남았어요', '예산 남으면', '남은 예산'], terms: [54, 53, 3], situations: [], courses: [] },
            { words: ['공문 답장', '공문 회신', '공문 못 받았어요', '공문 접수', '공문 왔어요'], terms: [62, 65, 60], situations: [], courses: [] },
            { words: ['명렬표', '학생 명단', '학생 전화번호'], terms: [59, 58], situations: [14], courses: [] },
            { words: ['사진 찍어도 되나요', '사진 촬영', '영상 촬영'], terms: [3024, 59], situations: [], courses: [] },
            { words: ['유튜브 수업', '수업에 유튜브'], terms: [3025, 1004], situations: [], courses: [] },
            { words: ['수영', '수영 수업'], terms: [122], situations: [], courses: [] },
            { words: ['가정방문', '가정 방문'], terms: [100], situations: [], courses: [], views: ['counsel'] },
            { words: ['기초학력', '기초학력 진단', '진단평가', '부진', '수학 부진'], terms: [103, 106, 105], situations: [], courses: [8] },
            { words: ['급식 안 먹어요', '급식 지도', '급식 당번', '젓가락질'], terms: [149, 135, 49], situations: [], courses: [] },
            { primary: 'situation', words: ['아이가 사라졌어요', '애가 없어졌어요', '학생이 없어졌어요', '학생이 사라졌어요', '학생 실종', '실종', '교실을 뛰쳐나갔어요', '무단 외출', '무단 이탈'], terms: [79, 10], situations: [22, 6], courses: [] },
            { primary: 'situation', words: ['떠들어요', '떠드는', '떠드는 아이', '말 안 들어요'], terms: [150, 149], situations: [7], courses: [] },
            { words: ['호봉', '호봉 올려'], terms: [32, 30], situations: [], courses: [] },
            { words: ['보건교사', '보건 교사', '보건선생님'], terms: [50, 1002], situations: [1], courses: [] },
            { words: ['생일 파티', '생일잔치', '간식 나눠주기', '간식 줘도 되나요', '음식 반입', '외부 음식', '생일 케이크'], terms: [135, 3026], situations: [11], courses: [] },
            { words: ['모둠', '모둠 정하기', '모둠 뽑기', '발표자 뽑기', '칠판', '타이머'], terms: [149], situations: [], courses: [], views: ['tools-class', 'tools-board'] },
            { words: ['시간표', '시간표 짜기', '시간표 만들기'], terms: [3039], situations: [], courses: [], views: ['timetable'] },
            { words: ['대체 강사', '대체강사', '수업 대신 들어갈 사람'], terms: [29, 28, 3008], situations: [], courses: [] },
            { words: ['연구점수', '연구 점수', '가산점'], terms: [21, 9, 23], situations: [], courses: [] },
            { words: ['컴퓨터', '와이파이', '크롬북', '태블릿'], terms: [146, 57], situations: [], courses: [] },
            { words: ['녹색어머니', '학부모 봉사', '교통 지도', '교통지도'], terms: [40], situations: [], courses: [] },
            { words: ['유급', '조기진급'], terms: [90, 89], situations: [], courses: [] },
            { words: ['선배 교사', '동학년 회의', '회식'], terms: [152, 148], situations: [], courses: [] },
            { words: ['수업 컨설팅'], terms: [102, 115], situations: [], courses: [] },
            { words: ['1인 1역', '1인1역', '청소', '청소 당번', '역할 분담'], terms: [149, 151], situations: [], courses: [], views: ['tools-class'] },
            { primary: 'situation', words: ['가정폭력', '아빠가 때려요', '엄마가 때려요', '집에서 맞아요', '굶어요', '밥을 안 줘요', '옷이 더러워요', '집에 가기 싫대요', '방임'], terms: [3007, 3019], situations: [17], courses: [] },
            { words: ['등교거부', '학교 안 가고 싶대요', '학교에 안 가려고 해요', '안 가려고 해요', '학교 가기 싫대요', '학교 부적응', '숙려제', '학업중단', '대안학교', '위탁교육'], terms: [3019, 51, 84], situations: [6], courses: [] },
            { primary: 'situation', words: ['욕을 해요', '거짓말해요', '아이가 소리질러요', '수업 태도'], terms: [150, 149], situations: [7], courses: [], docs: ['t20'] },
            { words: ['애가 울어요', '발표를 안 해요', '말을 안 해요', '친구가 없어요', '스마트폰 중독', '게임 중독'], terms: [51, 3022, 3019], situations: [], courses: [], views: ['counsel'] },
            { words: ['칼을 가져왔어요', '위험한 물건'], terms: [3023, 150], situations: [], courses: [] },
            { words: ['느린 학습자', '경계선 지능', '수포자', '학습코칭', '구구단', '받아쓰기', '한글 지도'], terms: [106, 103, 107, 3019], situations: [], courses: [8] },
            { words: ['도움반', '특수반', '특수아동', '장애 이해교육', '언어치료', '말더듬', '휠체어'], terms: [108, 109, 52], situations: [13], courses: [] },
            { words: ['시력검사', '구강검진', '건강기록부', '당뇨', '천식'], terms: [50, 125, 1002], situations: [], courses: [] },
            { words: ['예방접종', '결핵', '머릿니'], terms: [131, 50], situations: [10], courses: [] },
            { words: ['준비물', '학습준비물', '학급 물품'], terms: [3, 3026], situations: [4], courses: [6] },
            { words: ['해외여행', '공무외 국외여행', '휴가 며칠', '남은 연가'], terms: [3001, 3013, 3010], situations: [], courses: [] },
            { words: ['예비군', '민방위', '군대'], terms: [3009, 3030], situations: [], courses: [] },
            { words: ['의무연수', '법정의무교육', '장애인식개선교육', '청렴교육'], terms: [112, 114], situations: [], courses: [] },
            { words: ['학부모 단톡방', '학부모 연락처', '전화번호 공개', '카톡'], terms: [101, 97, 59], situations: [2], courses: [] },
            { words: ['학년 배정', '담임 배정', '기피 학년'], terms: [151, 152], situations: [], courses: [], views: ['year'] },
            { words: ['소풍', '현장학습 도시락'], terms: [120], situations: [9], courses: [1] },
            { words: ['정기고사', '시험 문제'], terms: [75, 74], situations: [], courses: [] },
            { words: ['노트북 대여', '기기 대여'], terms: [146], situations: [], courses: [] },
            { words: ['교실이 추워요', '교실 수리', '전등', '컴퓨터 고장', '전자칠판 고장', '인터넷 안 돼요', '비품'], terms: [57, 43, 42], situations: [], courses: [] },
            // 교실에서 바로 겪는 일 (용어 3050~3064, 상황 22~28, 업무 순서 11~13)
            { primary: 'situation', words: ['딥페이크', '합성 사진', '불법 합성물', '디지털 성범죄', '나체 합성', '얼굴 합성'], terms: [3050, 3020, 3024], situations: [23, 18], courses: [5] },
            { words: ['사이버폭력', '악성 댓글', '악플', '사이버 따돌림', '저격 글', '카톡 따돌림'], terms: [3050, 4, 2005], situations: [3, 23], courses: [5] },
            { words: ['2차 가해', '2차 피해', '보복', '신고했다고 괴롭혀요'], terms: [92, 95, 2005], situations: [3], courses: [5] },
            { primary: 'situation', words: ['흡연', '담배', '전자담배', '담배 피워요', '금연', '액상 담배'], terms: [3051, 3023], situations: [24], courses: [], docs: ['t20'] },
            { primary: 'situation', words: ['도박', '온라인 도박', '돈내기', '불법 도박', '사다리 게임'], terms: [3052, 4], situations: [25], courses: [] },
            { primary: 'situation', words: ['마약', '마약류', '약물', '약물 오남용', '수상한 약', '이상한 젤리'], terms: [3053, 1002], situations: [26], courses: [] },
            { primary: 'situation', words: ['투약', '약 먹이기', '약 먹여 달래요', '두통 약 주기', '약 주기', '감기약', '해열제', '두통약', '머리 아프대요', '인슐린'], terms: [3054, 50], situations: [27], courses: [], docs: ['t21'] },
            { primary: 'situation', words: ['배변 실수', '소변 실수', '대변 실수', '바지에 쌌어요', '오줌 쌌어요', '똥 쌌어요', '옷에 실수', '화장실 실수', '화장실 못 가요'], terms: [149, 50], situations: [28], courses: [] },
            { words: ['생리', '생리통', '월경', '생리 결석', '생리 공결', '첫 생리', '초경', '생리대'], terms: [3055, 80, 82], situations: [], courses: [], views: ['attendance'] },
            { words: ['일기', '일기 검사', '일기장', '숙제', '숙제 검사', '숙제를 안 해와요', '과제', '과제 안 해오는 학생', '과제 안 해와요', '깜지'], terms: [3056, 150, 106], situations: [], courses: [] },
            { words: ['반성문', '반성문 써도 되나요'], terms: [150, 3056], situations: [], courses: [] },
            { words: ['학급 규칙', '칭찬 스티커', '학급 온도계', '학급 온도계 보상', '학급 보상', '칭찬 방법', '상점', '벌점', '학급 화폐', '학급생활규정'], terms: [3057, 149, 150], situations: [], courses: [], docs: ['t22'], views: ['tools-class'] },
            { words: ['교과전담', '교과 전담', '전담 교사', '전담교사', '전담 시간', '전담 과목'], terms: [3058, 3039], situations: [], courses: [], views: ['timetable'] },
            { words: ['탈북', '탈북 학생', '탈북학생', '북한이탈', '북한이탈주민', '북한배경학생'], terms: [3059, 3021, 84], situations: [], courses: [11] },
            { words: ['교원단체', '교원노조', '노조', '교총', '전교조', '교사노조', '노조 가입'], terms: [3060, 99, 3048], situations: [], courses: [] },
            { words: ['공무원증', '신분증', '공무원증 분실', '모바일 공무원증'], terms: [3061, 3046, 3034], situations: [], courses: [] },
            { words: ['긴급복지', '긴급 복지', '위기 가정', '집안 형편', '집에 불이 났어요', '갑자기 어려워졌어요'], terms: [3062, 3047, 3019], situations: [], courses: [] },
            { words: ['장학', '임상장학', '장학지도', '담임장학', '컨설팅장학', '학교평가', '학교 평가', '학교자체평가'], terms: [3063, 102], situations: [], courses: [] },
            { words: ['성 관련 질문', '성교육 질문', '보건 수업'], terms: [125, 3043, 3020], situations: [], courses: [] },
            { words: ['컨설팅'], terms: [102, 3063, 115], situations: [], courses: [] },
            { words: ['사회정서', '사회정서교육', '마음챙김', '감정 교육', '감정 수업'], terms: [3064, 51], situations: [], courses: [] },
            { words: ['개교기념일', '재량휴업', '재량휴업일', '학교 쉬는 날'], terms: [3036, 3039], situations: [], courses: [] },
            { words: ['관용차', '학교 차', '공용차', '자가용 출장'], terms: [3003], situations: [], courses: [] },
            { words: ['과외', '과외 해도 되나요', '부업', '아르바이트'], terms: [3015, 3016], situations: [], courses: [] },
            { words: ['운동장 사고', '체육 시간 사고', '체육 시간에 다쳤어요', '놀이터 사고'], terms: [10, 1002, 47], situations: [1], courses: [13], docs: ['t3'] },
            { words: ['치료비 청구', '공제급여', '안전공제회', '안전공제회 신청', '공제회 신청', '치료비'], terms: [10, 98], situations: [1], courses: [13] },
            { words: ['특수교육 실무사', '통합반 실무사', '특수 실무사', '실무사', '보조 인력', '지원인력'], terms: [109, 52, 110], situations: [13], courses: [] },
            { primary: 'workflow', words: ['전입', '전출', '전입생', '전출생', '전학생', '전학 왔어요', '전학 가요', '전학 서류', '학생 전출 서류'], terms: [85, 5], situations: [], courses: [11] },
            { primary: 'workflow', words: ['학년말 정리', '학년말 마무리', '교실 정리', '종업식 준비', '학급 마무리'], terms: [89, 2001, 151], situations: [15], courses: [12], views: ['year'] }
        ];
        // 용어 창의 '관련 도구와 양식'. 용어마다 직접 고른 것만 보이고, NO_TOOLS에 있는 용어는 칸을 숨김
        //   s01 상황 가이드 · w04 업무 순서 · t1 양식 · calc-att 계산기 · 그 밖은 화면 이름(MENU_PAGES)
        const TERM_TOOLS = {
            1: 'w04', 3: 's04 w06 t12', 4: 's03 w05 t1', 5: 's15', 6: 'w06 t12', 10: 's01 w13 t3', 11: 'w04', 12: 'w04',
            13: 'w04', 16: 's12 t16', 20: 'w04', 22: 'year', 23: 'year', 30: 'year', 
            49: 's11 t10', 50: 's01 s10 t3', 51: 'counsel s16', 52: 's13 t14', 56: 'w06 s04', 59: 's14 t13', 60: 'tools-doc', 65: 'tools-doc',
            68: 'tools-record', 69: 'tools-record', 70: 'tools-record', 71: 'tools-record', 72: 'tools-record', 73: 'tools-record', 74: 'tools-record',
            77: 'tools-record', 78: 'attendance t9 s10 calc-att', 79: 's06 t9 attendance calc-att', 80: 'attendance t7 t8 calc-trip', 81: 'attendance',
            82: 'attendance', 83: 'attendance t17 calc-att', 88: 'calc-att', 89: 'w12 calc-att', 90: 'w12 calc-att', 92: 's03 w05', 93: 'w05', 94: 'w05', 95: 'w05',
            96: 'w05', 97: 's08 s02 w09', 99: 'w09 s19', 100: 'w07 t6 counsel', 101: 's02 t11 counsel', 102: 'tools-board t18', 103: 'w08 t19', 104: 'w08 t19',
            105: 'w08 t19', 106: 'w08 t19', 107: 'w08', 108: 's13', 109: 's13 t14', 110: 's13 t14', 113: 'w10', 118: 'tools-board t12',
            119: 's09 w01 t2 tools-board', 120: 's09 w01 t2 tools-board', 121: 's09 w01 t2', 123: 'w02 t4', 124: 'w02 t4', 126: 's01', 127: 's01', 131: 's10 t8',
            134: 's11 t10', 135: 's11 t10', 140: 'w03 tools-edutech', 141: 'tools-edutech', 142: 'tools-edutech', 143: 'w03 tools-edutech',
            144: 'w03 tools-edutech', 145: 'tools-edutech', 147: 'start year tools-board', 149: 'tools-class timetable', 150: 's07 t20',
            151: 'tools-board year start',
            1001: 's05 t15 calc-sick calc-duty', 1002: 's01 t3', 1004: 'w03 tools-edutech t13', 2001: 'tools-record s15 t17', 2002: 'w05',
            2003: 'w09', 2004: 's03 w05', 2005: 's03 w05', 3001: 't15 calc-duty', 3002: 's12 t16', 3003: 't15 calc-duty', 3007: 's17', 3008: 's05 t15',
            3009: 't15', 3010: 't15', 3017: 'year', 3018: 's16 counsel', 3019: 'counsel', 3020: 's18', 3022: 's16 counsel', 3023: 's07', 3024: 's14 t13',
            3026: 's04 w06 t12', 3027: 's19', 3030: 's12', 3034: 'start', 3035: 's20 counsel', 3037: 's21', 3038: 's15', 3039: 'timetable',
            3042: 'tools-record timetable', 3047: 'counsel',
            85: 'w11', 146: 't23', 3050: 's23 w05', 3051: 's24 t20', 3052: 's25', 3053: 's26 s01', 3054: 's27 t21', 3055: 'attendance', 3056: 't20',
            3057: 't22 tools-class', 3058: 'timetable tools-record', 3059: 'w11', 3061: 'start'
        };
        const NO_TOOLS = [2, 7, 8, 9, 14, 15, 17, 18, 19, 21, 24, 25, 26, 27, 28, 29, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 53, 54, 55, 57, 58, 61, 62, 63, 64, 66, 67, 75, 76, 84, 86, 87, 91, 98, 111, 112, 114, 115, 116, 117, 122, 125, 128, 129, 130, 132, 133, 136, 137, 138, 139, 148, 152, 1003, 3004, 3005, 3006, 3011, 3012, 3013, 3014, 3015, 3016, 3021, 3025, 3028, 3029, 3031, 3032, 3033, 3036, 3040, 3041, 3043, 3044, 3045, 3046, 3048, 3049, 3060, 3062, 3063, 3064];
        // 우리 반 정보 창을 여는 버튼 이름은 여기 한 곳에서
        function classInfoLabel() { const s = getSettings(); return s.schoolName || s.className || s.teacherName || getClassNames().length ? '우리 반 정보 고치기' : '우리 반 정보 넣기'; }
        const CALC_NAMES = { att: '출석일수 계산기', sick: '병가 일수 계산기', trip: '체험학습 일수 계산기', duty: '복무 신청 도우미' };
        function toolLink(key) {
            const [, kind, no] = /^([swt])(\d+)$/.exec(key) || [];
            if (kind === 's') { const s = SITUATIONS.find(x => x.publicId === `situation:${no}`); return s && { label: `상황 가이드: ${s.title}`, view: 'situations', param: s.publicId }; }
            if (kind === 'w') { const c = NAVIGATOR_COURSES.find(x => x.publicId === `workflow:${no}`); return c && { label: `업무 순서: ${c.title}`, view: 'navigator', param: c.publicId }; }
            if (kind === 't') { const t = DOC_TEMPLATES.find(x => x.id === key); return t && { label: `양식: ${t.title}`, view: 'tools-doc', param: t.id }; }
            if (key.startsWith('calc-')) return CALC_NAMES[key.slice(5)] && { label: CALC_NAMES[key.slice(5)], calc: key.slice(5) };
            const page = MENU_PAGES.find(p => p[0] === key); return page && { label: page[1], view: key, param: '' };
        }
        const termTools = id => (TERM_TOOLS[canonicalTermId(id)] || '').split(' ').filter(Boolean).map(toolLink).filter(Boolean);
        const viewLinkHTML = t => `<button type="button" class="term-link" data-view="${escapeHTML(t.view)}" data-param="${escapeHTML(t.param)}" data-on-click="goView(this.dataset.view, this.dataset.param)">${escapeHTML(t.label)}</button>`;
        // 상황 가이드·업무 순서가 함께 쓰는 본문. 제목·목록 모양은 용어 창과 같음 (css .guide)
        const guideListHTML = (title, items, tag = 'ul', cls = '') => items.length ? `<section${cls ? ` class="${cls}"` : ''}><h4>${title}</h4><${tag}>${items.map(x => `<li>${escapeHTML(x)}</li>`).join('')}</${tag}></section>` : '';
        const guideLinksHTML = (keys, keyword) => `<div class="term-links">${keys.map(toolLink).filter(Boolean).map(viewLinkHTML).join('')}${keyword ? `<button type="button" class="term-link" data-kw="${escapeHTML(keyword)}" data-act="openDetailByKeyword" data-arg-key="kw">용어: ${escapeHTML(keyword)}</button>` : ''}</div>`;
        const guideTabsHTML = now => `<nav class="page-tabs" aria-label="가이드 종류">${[['situations', '상황 가이드'], ['navigator', '업무 순서']].map(([v, t]) => `<button type="button" data-view="${v}" data-on-click="router.navigate(this.dataset.view)"${v === now ? ' aria-current="page"' : ''}>${t}</button>`).join('')}</nav>`;
        // 용어 창의 '누구에게 물어볼까요?'. [교내, 교육청·외부, 용어 번호들]. 빈칸이면 그 줄을 숨김
        //   부서 이름은 지역마다 달라 '○○ 담당'으로 적음. 전화번호는 공식 페이지에서 확인한 전국 번호만 넣음 (지역 번호 금지)
        const TERM_ASK = [
            ['교감 · 인사 담당 교사', '소속 교육지원청 교원인사 담당', [1, 11, 12, 13, 20]],
            ['교감', '소속 교육청과 옮기려는 교육청의 교원인사 담당', [14]],
            ['교감', '소속 교육청 교원인사 담당', [7, 8, 15, 21, 22, 23, 28, 3031]],
            ['교감', '소속 교육청 교육전문직원 선발 담당', [2, 26, 27]],
            ['교감 · 행정실(급여·보험료)', '소속 교육청 교원인사 담당', [16, 3002, 3030]],
            ['교감 · 행정실', '소속 교육청 교원인사 담당 · 공무원연금공단 1588-4321', [17, 18, 19]],
            ['교감', '소속 교육청 포상 담당', [24]],
            ['교감 · 학교운영위원회 담당', '교육지원청 교원인사 담당', [25]],
            ['교감 · 교무부장', '', [1003]],
            ['', '합격한 시·도교육청의 교원인사 담당', [3034]],
            ['교감 · 행정실', '교원소청심사위원회 · 교원단체 법률 상담', [3041]],
            ['교감', '소속 교육청 교원인사 담당 · 재외교육기관포털 공고의 문의처', [3049]],
            ['행정실 지출 담당', '교육지원청 학교회계 담당', [3, 3026]],
            ['행정실', '소속 교육청 K-에듀파인 담당', [6]],
            ['행정실장 · 예산 담당', '교육지원청 학교회계 담당', [53, 54]],
            ['행정실 계약 담당', '교육지원청 계약 담당', [55, 56]],
            ['행정실 시설 담당', '교육지원청 시설 담당', [57]],
            ['행정실 물품 담당자 · 정보 담당 교사(컴퓨터)', '교육지원청 재산·물품 담당', [3045]],
            ['학교폭력 책임교사 · 생활부장 · 교감', '교육지원청 학교폭력 담당 · 학교폭력 신고 117', [4, 2005]],
            ['학교폭력 책임교사 · 교감', '교육지원청 학교폭력 담당', [2004]],
            ['학교폭력 책임교사 · 전문상담교사 · 보건교사', '교육지원청 학교폭력 담당', [92]],
            ['학교폭력 책임교사 · 교감', '교육지원청 학교폭력대책심의위원회 담당', [93, 94, 95, 96, 2002]],
            ['나이스 담당 교사 · 정보 담당 교사', '나이스 통합콜센터 1600-7440', [5]],
            ['교감 · 행정실 계약 담당', '교육지원청 교원인사 담당', [29]],
            ['학교운영위원회 담당(교무부나 행정실)', '교육지원청 학교운영위원회 담당', [39]],
            ['행정실장', '', [41, 42, 43]],
            ['영어 담당 교사 · 교감', '소속 교육청 영어교육 담당', [46]],
            ['사서교사 · 학교도서관 담당 교사', '소속 교육청 학교도서관 담당', [48]],
            ['행정실 정보공개 담당', '소속 교육청 정보공개 담당', [58]],
            ['개인정보 보호 담당자 · 정보 담당 교사', '교육지원청 개인정보 보호 담당', [59, 3024]],
            ['같은 업무를 해 본 선생님 · 결재선에 있는 부장과 교감', '', [60, 61, 63, 64]],
            ['교무부장 · 행정실 문서 담당', '공문을 보낸 기관의 담당자(공문 끝에 적힌 번호)', [62, 65]],
            ['사업 담당 부장 · 교감', '사업을 맡긴 기관의 담당자(공문 끝에 적힌 번호)', [66]],
            ['교감 · 보결 담당 교사', '', [3008]],
            ['교감 · 교무부장', '교육지원청 학사 담당', [3036]],
            ['정보 담당 교사 · 행정실', '소속 교육지원청 인증 담당자 · 나이스 통합콜센터 1600-7440', [3046]],
            ['연구부장', '대회를 여는 기관의 담당자 · 소속 교육청 연구대회 담당', [9, 116]],
            ['보건교사 · 안전 담당 교사 · 교감', '시·도 학교안전공제회 · 위급하면 119', [10]],
            ['보건교사', '위급하면 119', [1002, 126, 127]],
            ['보건교사', '교육지원청 보건 담당', [50, 125]],
            ['안전 담당 교사 · 행정실 시설 담당', '관할 소방서', [128]],
            ['안전 담당 교사 · 보건교사 · 교감', '교육지원청 학교안전 담당', [129, 130]],
            ['보건교사 · 교감', '관할 보건소 · 교육지원청 보건 담당', [131]],
            ['전문상담교사(Wee클래스) · 보건교사', '교육지원청 위(Wee)센터 · 정신건강복지센터', [3022]],
            ['안전 담당 교사 · 교감', '교육지원청 학교안전 담당 · 위급하면 119', [3037]],
            ['행정실 급여 담당', '소속 교육청 보수 담당', [30, 32, 33, 34, 35]],
            ['교감(담임·보직 확인) · 행정실 급여 담당', '소속 교육청 보수 담당', [3005]],
            ['교감(근무명령) · 행정실 급여 담당', '소속 교육청 보수 담당', [3004]],
            ['교감 · 행정실 급여 담당', '소속 교육청 성과상여금 담당', [3006]],
            ['행정실 맞춤형복지 담당', '소속 교육청 맞춤형복지 담당', [31]],
            ['행정실 연금 담당', '공무원연금공단 1588-4321', [36, 37]],
            ['교감 · 행정실', '공무원연금공단 1588-4321', [38]],
            ['행정실 급여 담당', '국세상담센터 126', [3017]],
            ['학부모회 담당 교사 · 교무부장', '교육지원청 학부모 지원 담당', [40]],
            ['학년부장 · 전문상담교사 · 교감', '교육지원청 위(Wee)센터', [100]],
            ['학년부장 · 교감(민원 대응)', '', [101]],
            ['학적 담당 교사 · 전문상담교사 · 교감', '교육지원청 학적 담당', [3035]],
            ['영양교사', '교육지원청 급식 담당', [44, 49, 133, 134]],
            ['영양교사 · 보건교사', '교육지원청 급식 담당 · 관할 보건소', [132]],
            ['영양교사 · 보건교사', '교육지원청 급식 담당', [135]],
            ['영양교사 · 행정실', '소속 교육청 급식 담당', [136]],
            ['늘봄·돌봄 담당자', '교육지원청 늘봄학교 담당', [45, 137, 139]],
            ['방과후학교 담당자', '교육지원청 방과후학교 담당', [138]],
            ['체육 담당 교사', '교육지원청 체육 담당', [47, 118, 122]],
            ['학교 운동부 담당 교사 · 체육부장', '교육지원청 체육 담당', [123, 124]],
            ['전문상담교사 · 생활부장', '교육지원청 위(Wee)센터', [51]],
            ['전문상담교사(Wee클래스) · 교감 · 보건교사', '교육지원청 위(Wee)센터 · 자살예방 상담전화 109 · 청소년상담 1388', [3018]],
            ['특수교사 · 교감', '교육지원청 특수교육지원센터', [52, 108, 109, 110, 111]],
            ['교육과정부장 · 학년부장', '교육지원청 교육과정 담당', [67, 68, 69, 3039, 3042, 3043]],
            ['동아리 담당 교사 · 학년부장', '교육지원청 교육과정 담당', [70]],
            ['봉사활동 담당 교사 · 학년부장', '교육지원청 교육과정 담당', [71]],
            ['진로 담당 교사 · 학년부장', '교육지원청 진로교육 담당', [72]],
            ['학생자치 담당 교사', '교육지원청 학생자치 담당', [3040]],
            ['영재교육 담당 교사 · 교감', '교육지원청 영재교육 담당 · 지원하는 영재교육기관', [3044]],
            ['평가 담당 교사 · 학년부장', '교육지원청 학생평가 담당', [73, 74, 75, 76, 77, 91]],
            ['교감 · 연구부장', '소속 교육청 교원평가 담당', [3012]],
            ['학교생활기록부 담당 교사 · 교무부장', '교육지원청 학교생활기록부 담당', [2001, 3038]],
            ['학적·출결 담당 교사 · 보건교사', '교육지원청 학적 담당', [78]],
            ['학적·출결 담당 교사 · 전문상담교사 · 교감', '교육지원청 학적 담당 · 읍·면·동 주민센터 · 안전이 걱정되면 경찰 112', [79]],
            ['학적·출결 담당 교사', '교육지원청 학적 담당', [80, 81, 82, 83, 88, 89, 90]],
            ['학적 담당 교사 · 교감', '교육지원청 학적 담당 · 읍·면·동 주민센터', [84, 85]],
            ['학적 담당 교사 · 교감', '소속 교육청 학적 담당', [86, 87]],
            ['교무기획부(학적 담당) · 다문화교육 담당', '시·도교육청 다문화교육지원센터', [3021]],
            ['교감 · 교육활동보호 담당 교사', '교권침해 직통번호 1395 · 교육지원청 지역교권보호위원회', [97, 2003]],
            ['교감 · 교육활동보호 담당 교사', '교권침해 직통번호 1395 · 소속 교육청 교육활동보호센터', [98, 99]],
            ['교감 · 교장', '교권침해 직통번호 1395 · 교육지원청 교육활동보호 담당', [3027]],
            ['연구부장 · 학년부장', '교육지원청 수업 컨설팅 담당', [102]],
            ['정보 담당 교사 · 사서교사', '소속 교육청 저작권 담당', [3025]],
            ['기초학력 담당 교사 · 학년부장', '교육지원청 기초학력 담당', [103, 104, 105, 106, 107]],
            ['연수 담당 교사 · 연구부장', '소속 교육청 교육연수원', [112, 114]],
            ['교감 · 연수 담당 교사', '소속 교육청 자격연수 담당', [113]],
            ['연구부장', '교육지원청 학습공동체 담당', [115]],
            ['연구부장 · 교감', '소속 교육청 연구학교 담당', [117]],
            ['교감 · 교무부장', '소속 교육청 교원복무 담당', [3013]],
            ['학년부장 · 교감 · 행정실 계약 담당', '교육지원청 현장체험학습 담당', [119, 120, 121]],
            ['정보 담당 교사', '교육지원청 정보교육 담당', [140, 141, 142, 143, 144, 145, 146, 1004]],
            ['학년부장 · 교감', '소속 교육청 신규교사 연수 담당', [147, 148]],
            ['학년부장 · 같은 학년 선생님', '', [149, 152]],
            ['학년부장 · 교무부장', '', [151]],
            ['교감 · 청탁금지 담당관(학교별 지정)', '교육지원청 감사 담당 부서', [3014]],
            ['교감 · 고충 담당자 · 믿을 만한 동료', '교육청 갑질 신고 창구 · 행동강령책임관 · 국민권익위원회', [3028]],
            ['교감 · 믿을 만한 동료', '소속 교육청 교육활동보호센터 · 자살예방 상담전화 109', [3029]],
            ['교감', '선거관리위원회 · 소속 교육청 감사·복무 담당', [3048]],
            ['생활부장 · 전문상담교사 · 교감', '교육지원청 위(Wee)센터', [150]],
            ['교감 · 교장', '신고는 바로 112 · 시·군·구 아동학대 담당', [3007]],
            ['학생맞춤통합지원 담당 교사 · 교육복지사 · 교감', '교육지원청 학생맞춤통합지원 담당', [3019]],
            ['교감 · 성희롱 고충담당자 · 생활부장', '신고는 바로 112 · 교육지원청 위(Wee)센터', [3020]],
            ['생활부장 · 교감', '', [3023]],
            ['교육비 지원 담당자 · 행정실 · 교육복지사', '읍·면·동 주민센터 · 복지로', [3047]],
            ['교감', '소속 교육청 교원복무 담당', [1001, 3001, 3009, 3010, 3011, 3015, 3032]],
            ['교감 · 행정실 여비 담당', '소속 교육청 교원복무 담당', [3003]],
            ['학교폭력 책임교사 · 교감', '성범죄 신고는 바로 112 · 삭제 지원 상담 1366', [3050]],
            ['보건교사 · 생활부장', '교육지원청 보건 담당', [3051]],
            ['생활부장 · 전문상담교사', '도박 상담 1336', [3052]],
            ['보건교사 · 교감', '신고는 바로 112 · 마약류 상담 1342', [3053]],
            ['보건교사', '위급하면 119', [3054]],
            ['학적·출결 담당 교사 · 보건교사', '교육지원청 학적 담당', [3055]],
            ['학년부장 · 생활부장', '', [3056, 3057]],
            ['교무부장 · 교감', '', [3058]],
            ['학적 담당 교사 · 교감', '소속 교육청 탈북학생 교육 담당', [3059]],
            ['', '각 단체의 가입 안내 창구', [3060]],
            ['교감 · 행정실', '소속 교육청 공무원증 담당', [3061]],
            ['교육복지사 · 전문상담교사 · 교감', '시·군·구 복지 담당 · 읍·면·동 주민센터', [3062]],
            ['교감 · 연구부장', '교육지원청 장학 담당', [3063]],
            ['교육과정부장 · 전문상담교사', '교육지원청 인성교육 담당', [3064]],
            ['교감', '소속 교육청 감사·행동강령 담당', [3016]],
            ['교감 · 행정실', '소속 교육청 교원복무 담당', [3033]]
        ];
        function termAsk(id) { const row = TERM_ASK.find(r => r[2].includes(id)); return row ? { school: row[0], external: row[1] } : null; }
        const QUICK_CONVERSATIONAL_CHIPS = [
            { label: '학생이 다쳤어요', query: '학생이 다쳤어요' },
            { label: '물건 살 때(품의)', query: '물건 살 때' },
            { label: '아파서 못가요(병가)', query: '아파서 못가요' },
            { label: '학부모 강한 항의', query: '학부모 항의' },
            { label: '아이들이 싸웠어요(학폭)', query: '학폭' },
            { label: '애가 안 왔어요(미등교)', query: '애가 안 왔어요' },
            { label: '현장체험학습 준비', query: '현장체험학습 준비' },
            { label: '생기부 뭐 써요', query: '생기부 뭐 써요' },
            { label: '공문 어떻게 써요', query: '공문 어떻게 써요' }
        ];
        const ROLE_PRESETS = {
            'role:newbie': {
                label: '신규·저경력 필수',
                ids: [1, 3, 4, 5, 6, 10, 20, 31, 32, 33, 50, 56, 59, 60, 61, 62, 63, 65, 68, 74, 80, 120, 226, 260, 1002],
                categories: ['교직생활', '복무·휴가']
            },
            'role:homeroom': {
                label: '학급담임 핵심',
                ids: [4, 5, 10, 50, 51, 52, 68, 73, 74, 80, 120, 260],
                categories: ['학적·출결', '학생생활', '학교폭력', '학부모', '상담', '수업', '평가', '현장체험학습', '기초학력']
            },
            'role:admin': {
                label: '부장·업무담당',
                ids: [1, 3, 6, 9, 11, 20, 21, 22, 23, 28, 29, 39, 53, 54, 55, 56, 58, 59, 60, 61, 65, 66, 67],
                categories: ['학교조직·행정', '학교회계·예산', '교육과정', '인사·발령', '승진·전직', '시설·물품', '연구·연수', '연구대회']
            },
            'role:specialist': {
                label: '비교과·특수·전담',
                ids: [10, 44, 45, 46, 47, 48, 49, 50, 51, 52],
                categories: ['보건·안전', '급식', '상담', '특수교육', '체육', '늘봄·방과후', 'AI·에듀테크']
            }
        };
        function normalizeSearch(value) { return String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('ko'); }
        function compactSearch(value) { return normalizeSearch(value).replace(/\s/g, ''); }
        function canonicalTermId(id) { const mapped = LEGACY_TERM_MAP[String(id)]; return mapped ? Number(mapped.split(':')[1]) : Number(id); }
        function canonicalTerm(item) { return DB.find(term => term.id === canonicalTermId(item.id)) || item; }
        // 검색어에 이 말이 들어 있는지. 짧은 말이 다른 낱말 속에 우연히 낀 것은 빼기: 앞에 한 글자만 붙은 경우 (과'학대'회 → 학대, 인'성교육' → 성교육)
        function holdsWord(query, w) {
            const q = compactSearch(query), starts = new Set(); let at = 0;
            for (const token of normalizeSearch(query).split(' ')) { starts.add(at); at += token.length; }
            for (let i = q.indexOf(w); i >= 0; i = q.indexOf(w, i + 1)) if (w.length > 3 || !starts.has(i - 1)) return true;
            return false;
        }
        function searchLinks(query) {
            const q = compactSearch(query);
            if (!q) return undefined;
            const exacts = SEARCH_LINKS.filter(link => link.words.some(word => compactSearch(word) === q));
            if (exacts.length) return mergeSearchLinks(exacts);
            if (q.length < 2) return undefined;
            // 겹친 글자가 긴 연결부터 (예: '아동학대로 신고당했어요' → '아동학대'보다 '신고당했어요')
            const overlap = word => { const w = compactSearch(word); return w.length >= 2 && (holdsWord(query, w) || (q.length >= 3 && w.includes(q))) ? Math.min(w.length, q.length) : 0; };
            const partial = SEARCH_LINKS.map(link => ({ link, n: Math.max(...link.words.map(overlap)) })).filter(x => x.n).sort((a, b) => b.n - a.n).map(x => x.link);
            return partial.length ? mergeSearchLinks(partial) : undefined;
        }
        // 연결표에서 이 용어와 자주 함께 나오는 용어 (자주·앞에 나올수록 먼저)
        function linkedTermIds(id) {
            const score = new Map();
            for (const { terms } of SEARCH_LINKS) if (terms.includes(id)) terms.forEach((t, i) => { if (t !== id) score.set(t, (score.get(t) || 0) + 1 / (1 + i + terms.indexOf(id))); });
            return [...score].sort((a, b) => b[1] - a[1]).map(([t]) => t);
        }
        function mergeSearchLinks(links) {
            if (links.length === 1) return links[0];
            const all = key => [...new Set(links.flatMap(p => p[key] || []))];
            return { words: all('words'), terms: all('terms'), situations: all('situations'), courses: all('courses'), docs: all('docs'), views: all('views'), except: all('except').filter(id => !all('terms').includes(id)), ...(links[0].primary ? { primary: links[0].primary } : {}) };
        }
        // ---- 비슷한 말 찾기: 맞춤법이 조금 다르거나 어미가 다른 말 ('애가 안 와요' ↔ '애가 안 왔어요', '학교푹력' ↔ '학교폭력') ----
        // 글자를 자모로 풀어 두 자모씩 겹치는 비율(0~1)을 잼
        const JAMO = [['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'], ['ㅏ','ㅐ','ㅑ','ㅒ','ㅓ','ㅔ','ㅕ','ㅖ','ㅗ','ㅘ','ㅙ','ㅚ','ㅛ','ㅜ','ㅝ','ㅞ','ㅟ','ㅠ','ㅡ','ㅢ','ㅣ'], ['','ㄱ','ㄲ','ㄳ','ㄴ','ㄵ','ㄶ','ㄷ','ㄹ','ㄺ','ㄻ','ㄼ','ㄽ','ㄾ','ㄿ','ㅀ','ㅁ','ㅂ','ㅄ','ㅅ','ㅆ','ㅇ','ㅈ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ']];
        const jamoPairs = new Map();
        function toJamo(text) { return [...text].map(ch => { const c = ch.charCodeAt(0) - 0xAC00; return c < 0 || c > 11171 ? ch : JAMO[0][Math.floor(c / 588)] + JAMO[1][Math.floor(c % 588 / 28)] + JAMO[2][c % 28]; }).join(''); }
        function similarity(a, b) {
            const pairs = t => { let p = jamoPairs.get(t); if (!p) { const j = toJamo(t); p = []; for (let i = 0; i < j.length - 1; i++) p.push(j.slice(i, i + 2)); if (jamoPairs.size > 6000) jamoPairs.clear(); jamoPairs.set(t, p); } return p; };
            const x = pairs(a), rest = [...pairs(b)]; if (!x.length || !rest.length) return 0;
            const total = x.length + rest.length; let same = 0;
            for (const p of x) { const i = rest.indexOf(p); if (i >= 0) { same++; rest.splice(i, 1); } }
            return 2 * same / total;
        }
        const POLITE_END = /(?:이?에요|예요|해요|하나요|할까요|되나요|인가요|나요|까요|어요|아요|워요|네요|는데요?|습니다|합니다|주세요|싶어요|요|\?)+$/;
        // 가장 비슷한 연결표 말과 용어 이름을 찾아 줌 (정확히 맞는 결과가 없을 때만 씀)
        function fuzzySearch(query) {
            const q = compactSearch(query); if (q.length < 3) return null;
            const stem = q.replace(POLITE_END, '');
            const near = word => { const w = compactSearch(word); return w.length < 2 || (q.includes(w) && !holdsWord(query, w)) ? 0 : Math.max(similarity(q, w), stem.length >= 3 && stem !== q ? similarity(stem, w.replace(POLITE_END, '')) : 0); };
            const links = SEARCH_LINKS.map(link => ({ link, s: Math.max(...link.words.map(near)) })).filter(x => x.s >= 0.68).sort((a, b) => b.s - a.s);
            const terms = DB.filter(d => !d._baseId).map(d => ({ id: d.id, s: Math.max(...[d.keyword, ...(d.aliases || [])].map(near)) })).filter(x => x.s >= 0.68).sort((a, b) => b.s - a.s);
            const best = Math.max(links[0]?.s || 0, terms[0]?.s || 0); if (!best) return null;
            const linked = mergeSearchLinks([{ words: [], terms: terms.filter(x => x.s >= best - 0.08).slice(0, 4).map(x => x.id), situations: [], courses: [] }, ...links.filter(x => x.s >= best - 0.08).slice(0, 2).map(x => x.link)]);
            return linked;
        }
        function matchesCategoryOrRole(item, category) {
            if (!category || category === '전체') return true;
            const preset = ROLE_PRESETS[category];
            if (preset) {
                const cid = canonicalTermId(item.id);
                return (preset.ids && preset.ids.some(id => canonicalTermId(id) === cid)) || (preset.categories && preset.categories.includes(item.category));
            }
            return item.category === category;
        }
        let FILTER_CATEGORIES = [];
        let SITUATIONS = [];
        let NAVIGATOR_COURSES = [];
        let YEAR_TASKS = {};
        const DATA_META = { source: '내장 데이터', updatedAt: DEFAULT_DATA.updatedAt, curated: 0 };

        // 자동 생성 항목(주제어 × 접두어)은 id 11~1000을 고정으로 사용 → 기존 즐겨찾기 번호 유지
        const GEN_START_ID = 11, GEN_COUNT = 990;
        const GEN_PREFIXES = ["", "초등 ", "학교 ", "실무 ", "교육 ", "기본 ", "현장 ", "행정 ", "운영 ", "지원 "];

        // ---------- 10대 교직어 상세 보강 데이터 (실무 팁 100% · 시스템 경로 · 3단계 절차 · VS 비교 · 핵심 수치 · Q&A · 법령 · 도구 직결 · 협의 파트너 · 학교별 메모) ----------

        // 휴대폰 폭(640px 미만)에서는 잘리지 않게 짧은 안내 문구를 씀
        function narrowScreen() { return !!window.matchMedia?.('(max-width: 639.98px)').matches; }

        function applyTermEnrichment(item) {
            if (!item) return item;
            const cid = item._baseId || canonicalTermId(item.id);
            const enrich = TERM_ENRICH_MAP[cid] || {};
            const playbook = CATEGORY_PLAYBOOKS[item.category] || CATEGORY_PLAYBOOKS["학교조직·행정"];
            const vsGroup = TERM_VS_GROUPS.find(g => g.ids.includes(cid)) || null;
            if (!item._shortDesc) item._shortDesc = item.description;
            if (enrich.descAdd) {
                // descMode 'replace': 보강 설명이 기본 설명을 다시 풀어 쓴 경우 → 상세 설명은 보강본만 (목록 카드는 _shortDesc)
                item.description = enrich.descMode === 'replace' ? enrich.descAdd : `${item._shortDesc} ${enrich.descAdd}`;
            }
            if (item._origTip === undefined) item._origTip = item.tip || '';
            if (enrich.tip) {
                if (item._origTip && !enrich.tip.includes(item._origTip.slice(0, 12))) item.tip = `${item._origTip} ${enrich.tip}`;
                else item.tip = enrich.tip;
            } else if (!item.tip && playbook.tip) {
                item.tip = playbook.tip;
            }
            item.metrics = enrich.metrics || playbook.metrics || [];
            item.systemPath = enrich.systemPath ?? playbook.systemPath ?? '';
            item.steps = enrich.steps || playbook.steps || [];
            item.docs = enrich.docs || playbook.docs || [];
            item.vsGroup = vsGroup;
            item.faq = enrich.faq || playbook.faq || [];
            item.legalBasis = enrich.legalBasis || playbook.legalBasis || { law: '초·중등교육법', guide: '시도교육청 지침', query: '초중등교육법' };
            item.partner = termAsk(cid);
            return item;
        }

        function getTermNote(id) {
            const cid = canonicalTermId(id);
            const val = getSettings()[`termNote_${cid}`];
            return typeof val === 'string' ? val : '';
        }
        function saveTermNote(id, rawValue) {
            const cid = canonicalTermId(id);
            const s = getSettings();
            const val = String(rawValue ?? '').trim().slice(0, 1000);
            if (val) s[`termNote_${cid}`] = val;
            else delete s[`termNote_${cid}`];
            const ok = Storage.set('settings', s);
            if (ok) {
                showToast(val ? '우리 학교 기준 메모를 저장했습니다.' : '메모를 지웠습니다.', val ? 'success' : 'info');
                if (isModalOpen() && currentDetailId === cid) openDetail(cid, false);
                if (router.current === 'search') handleSearch();
                else if (router.current === 'mybox') router.render();
            }
            return ok;
        }
        function getAllTermNotes() {
            const s = getSettings();
            const out = [];
            for (const [k, v] of Object.entries(s)) {
                if (k.startsWith('termNote_') && typeof v === 'string' && v.trim()) {
                    const id = canonicalTermId(Number(k.slice(9)));
                    const item = DB.find(d => d.id === id);
                    if (item) out.push({ id: item.id, item, note: v.trim() });
                }
            }
            return out;
        }

        // ---------- 직관적 온보딩 & 빠른 접근 도우미 (핀 고정 · SOS 모달 · 미니 계산기 · 이달의 브리핑 · TTS/음성검색 · 요약 인쇄) ----------
        const DEFAULT_PINNED_TERMS = [3, 4, 10, 80, 120];
        function getPinnedTermIds() {
            const raw = getSettings().pinnedTerms;
            if (typeof raw !== 'string') return [...DEFAULT_PINNED_TERMS];
            if (raw === 'none') return [];
            const ids = raw.split(',').map(x => canonicalTermId(Number(x.trim()))).filter(n => Number.isFinite(n) && n > 0);
            return [...new Set(ids)];
        }
        function isTermPinned(id) {
            return getPinnedTermIds().includes(canonicalTermId(id));
        }
        function togglePinTerm(id) {
            const cid = canonicalTermId(id);
            const current = getPinnedTermIds();
            let next;
            let added = false;
            if (current.includes(cid)) {
                next = current.filter(x => x !== cid);
            } else {
                if (current.length >= 10) {
                    showToast('홈 고정핀은 최대 10개까지 등록할 수 있어요.', 'info');
                    return false;
                }
                next = [...current, cid];
                added = true;
            }
            const serialized = next.length ? next.join(',') : 'none';
            const ok = saveSetting('pinnedTerms', serialized);
            if (ok) {
                const item = DB.find(d => d.id === cid);
                showToast(added ? `'${item?.keyword || '용어'}' 항목을 홈 화면 고정핀에 추가했습니다.` : '고정핀에서 해제했습니다.', added ? 'success' : 'info');
                if (isModalOpen() && currentDetailId === cid) openDetail(cid, false);
                if (router.current === 'home') renderHome(document.getElementById('app-view'));
            }
            return ok;
        }

        function copyTermSummary(id) {
            const item = DB.find(d => d.id === canonicalTermId(id));
            if (!item) return;
            applyTermEnrichment(item);
            const lines = [
                `[교직백서 핵심요약] ${item.keyword} (${item.category})`,
                `쉽게 말하면: ${item.simple}`
            ];
            if (item.metrics && item.metrics.length) lines.push(`핵심 기준: ${item.metrics.join(' · ')}`);
            if (item.systemPath) lines.push(`시스템 경로: ${item.systemPath}`);
            if (item.steps && item.steps.length) {
                lines.push('처리 순서:');
                item.steps.forEach((st, idx) => lines.push(`  ${idx + 1}) ${st}`));
            }
            if (item.docs && item.docs.length) lines.push(`필수 서류: ${item.docs.join(', ')}`);
            if (item.tip) lines.push(`실무 팁: ${item.tip}`);
            const note = getTermNote(item.id);
            if (note) lines.push(`우리 학교 메모: ${note}`);
            copyText(lines.join('\n'), `'${item.keyword}' 1장 요약 카드를 복사했습니다! 메신저에 바로 붙여넣으세요.`);
        }

        let ttsSpeakingId = null;
        function speakTermDetail(id) {
            const item = DB.find(d => d.id === canonicalTermId(id));
            if (!item) return;
            applyTermEnrichment(item);
            if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
                showToast('현재 브라우저에서는 음성 읽어주기(TTS)를 지원하지 않습니다.', 'info');
                return false;
            }
            try {
                if (window.speechSynthesis.speaking && ttsSpeakingId === item.id) {
                    window.speechSynthesis.cancel();
                    ttsSpeakingId = null;
                    showToast('음성 듣기를 중지했습니다.', 'info');
                    const btn = document.getElementById('tts-detail-btn');
                    if (btn) btn.innerHTML = '<i class="fa-solid fa-volume-high text-sm"></i><span class="text-xs font-bold ml-1 hidden sm:inline">듣기</span>';
                    return true;
                }
                window.speechSynthesis.cancel();
                const text = `${item.keyword}. 쉽게 말하면, ${item.simple}. ${item.description}. ${item.tip ? '실무 팁. ' + item.tip : ''}`;
                const utter = new SpeechSynthesisUtterance(text);
                utter.lang = 'ko-KR';
                utter.rate = 1.02;
                ttsSpeakingId = item.id;
                utter.onend = () => {
                    ttsSpeakingId = null;
                    const btn = document.getElementById('tts-detail-btn');
                    if (btn) btn.innerHTML = '<i class="fa-solid fa-volume-high text-sm"></i><span class="text-xs font-bold ml-1 hidden sm:inline">듣기</span>';
                };
                window.speechSynthesis.speak(utter);
                const btn = document.getElementById('tts-detail-btn');
                if (btn) btn.innerHTML = '<i class="fa-solid fa-stop text-rose-500 text-sm"></i><span class="text-xs font-bold ml-1 hidden sm:inline text-rose-500">중지</span>';
                showToast(`'${item.keyword}' 설명을 음성으로 읽어 드립니다.`, 'info');
                return true;
            } catch (_) {
                showToast('음성 재생 중 오류가 발생했습니다.', 'error');
                return false;
            }
        }

        function startVoiceSearch(targetInputId = 'main-search-input') {
            const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
            if (!SR) {
                showToast('이 브라우저는 음성 인식을 지원하지 않습니다. 검색창에 일상어로 바로 입력해 보세요!', 'info');
                const el = document.getElementById(targetInputId);
                if (el) el.focus();
                return false;
            }
            try {
                const rec = new SR();
                rec.lang = 'ko-KR';
                rec.interimResults = false;
                rec.maxAlternatives = 1;
                showToast('말씀해 주세요 (예: "학생이 다쳤어요", "물건 살 때")...', 'info');
                rec.onresult = (event) => {
                    const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
                    if (!transcript) return;
                    if (router.current !== 'search') {
                        router.navigate('search', transcript);
                    } else {
                        const input = document.getElementById('main-search-input');
                        if (input) {
                            input.value = transcript;
                            searchDisplayLimit = 60;
                            handleSearch();
                        }
                    }
                    showToast(`"${transcript}" 검색 결과입니다.`);
                };
                rec.onerror = () => showToast('음성을 인식하지 못했습니다. 다시 시도하거나 텍스트로 입력해 주세요.', 'info');
                rec.start();
                return true;
            } catch (_) {
                showToast('음성 인식을 시작할 수 없습니다.', 'info');
                return false;
            }
        }

        // 교무실 미니 계산기 3종 순수 계산 함수
        function calcAttendance23(totalDays = 190, currentAbsent = 0) {
            const total = Math.max(1, Math.min(365, Number(totalDays) || 190));
            const absent = Math.max(0, Number(currentAbsent) || 0);
            const requiredDays = Math.ceil((total * 2) / 3);
            const maxAbsentDays = Math.max(0, total - requiredDays);
            const remainAllowance = maxAbsentDays - absent;
            return { totalDays: total, requiredDays, maxAbsentDays, currentAbsent: absent, remainAllowance };
        }
        function calcSickLeave6(usedDays = 0, usedHours = 0, usedMins = 0) {
            const d = Math.max(0, Number(usedDays) || 0);
            const h = Math.max(0, Number(usedHours) || 0);
            const m = Math.max(0, Number(usedMins) || 0);
            const totalMins = d * 480 + h * 60 + m;
            const limitMins = 6 * 480; // 6일 = 48시간 = 2,880분
            const remainMins = Math.max(0, limitMins - totalMins);
            const eqDays = Math.floor(totalMins / 480);
            const eqHours = Math.floor((totalMins % 480) / 60);
            const eqMins = totalMins % 60;
            const remDays = Math.floor(remainMins / 480);
            const remHours = Math.floor((remainMins % 480) / 60);
            const remMins = remainMins % 60;
            return {
                totalMins,
                limitMins,
                needsDoctorNote: totalMins > limitMins,
                usedLabel: `${eqDays}일 ${eqHours}시간 ${eqMins}분 (총 ${(totalMins / 60).toFixed(1)}시간)`,
                remainLabel: totalMins > limitMins ? '진단서 면제 한도(6일·48시간) 초과 — 추가 병가 시 진단서 첨부 필수' : `진단서 없이 사용 가능한 잔여 병가: ${remDays}일 ${remHours}시간 ${remMins}분`
            };
        }
        function calcWeekdaysBetween(startYmd, endYmd) {
            const s = parseYMD(startYmd);
            const e = parseYMD(endYmd);
            if (!s || !e || isNaN(s) || isNaN(e) || e < s) return { weekdays: 0, totalDays: 0, weekendDays: 0 };
            let weekdays = 0, totalDays = 0, weekendDays = 0;
            const cur = new Date(s.getTime());
            while (cur <= e && totalDays < 3700) {
                totalDays++;
                const dow = cur.getDay();
                if (dow === 0 || dow === 6) weekendDays++;
                else weekdays++;
                cur.setDate(cur.getDate() + 1);
            }
            return { weekdays, totalDays, weekendDays };
        }
        function parseSmartCalcQuery(rawQuery) {
            const q = String(rawQuery || '').trim();
            if (q.length < 2) return null;
            // 1. 병가 6일(48시간) 누계 계산
            if (/병가|진단서\s*기준|48\s*시간/.test(q) && (/\d/.test(q) || /병가\s*계산|진단서\s*기준/.test(q))) {
                const dm = q.match(/(\d+)\s*일/);
                const hm = q.match(/(\d+)\s*시간/);
                const mm = q.match(/(\d+)\s*분/);
                const hasExplicitTime = !!(dm || hm || mm);
                const d = dm ? Number(dm[1]) : (hasExplicitTime ? 0 : 4);
                const h = hm ? Number(hm[1]) : (hasExplicitTime ? 0 : 5);
                const m = mm ? Number(mm[1]) : (hasExplicitTime ? 0 : 30);
                const r = calcSickLeave6(d, h, m);
                return {
                    tab: 'sick',
                    title: `${hasExplicitTime ? '' : '(예시) '}병가 누계 ${r.usedLabel}`,
                    sub: r.remainLabel,
                    warn: r.needsDoctorNote
                };
            }
            // 2. 수업일수 2/3 출석·결석 계산
            if (/수업\s*일수|출석\s*일수|결석\s*\d+|\d+\s*일?\s*결석|2\/3|유급\s*기준|수료\s*기준/.test(q)) {
                const nums = [...q.matchAll(/\d+/g)].map(m => Number(m[0])).filter(n => n !== 2 && n !== 3);
                const total = nums.find(n => n >= 150 && n <= 240) || 190;
                const absMatch = q.match(/결석\s*(\d+)|(\d+)\s*일?\s*결석/);
                const absent = absMatch ? Number(absMatch[1] || absMatch[2]) : (nums.find(n => n > 0 && n < 150) || 0);
                const r = calcAttendance23(total, absent);
                return {
                    tab: 'att',
                    title: `연간 ${r.totalDays}일 기준 수료 최소 출석 ${r.requiredDays}일 (최대 결석 허용 ${r.maxAbsentDays}일)`,
                    sub: r.currentAbsent > 0 ? (r.remainAllowance >= 0 ? `현재 결석 ${r.currentAbsent}일 반영 시 수료 마지노선까지 ${r.remainAllowance}일 여유` : `수료 기준보다 ${Math.abs(r.remainAllowance)}일 부족 (유급·미수료 주의)`) : '초·중등교육법 시행령 기준 수업일수의 2/3 이상 출석 시 수료 인정',
                    warn: r.remainAllowance < 0
                };
            }
            // 3. 날짜 기간 평일 일수 계산 (YYYY-MM-DD~YYYY-MM-DD 또는 M/D~M/D)
            const ymdRange = q.match(/(\d{4}-\d{2}-\d{2})\s*(?:~|∼|-|부터)\s*(\d{4}-\d{2}-\d{2})/);
            const mdRange = !ymdRange && q.match(/(\d{1,2})\s*[./월]\s*(\d{1,2})\s*일?\s*(?:~|∼|-|부터)\s*(\d{1,2})\s*[./월]\s*(\d{1,2})\s*일?/);
            if (ymdRange || mdRange) {
                const yr = new Date().getFullYear();
                const sYmd = ymdRange ? ymdRange[1] : `${yr}-${pad2(mdRange[1])}-${pad2(mdRange[2])}`;
                const eYmd = ymdRange ? ymdRange[2] : `${yr}-${pad2(mdRange[3])}-${pad2(mdRange[4])}`;
                const r = calcWeekdaysBetween(sYmd, eYmd);
                if (r.totalDays > 0) {
                    return {
                        tab: 'trip',
                        title: `${sYmd} ~ ${eYmd} 주말 제외 평일 ${r.weekdays}일`,
                        sub: `전체 ${r.totalDays}일 중 주말(토·일) ${r.weekendDays}일 제외 (공휴일·재량휴업일은 별도 제외)`,
                        warn: false
                    };
                }
            }
            return null;
        }
        function buildSmartSearchAnswerHTML(rawQuery) {
            const res = parseSmartCalcQuery(rawQuery);
            if (!res) return '';
            return `<div class="p-3.5 rounded-2xl bg-blue-50/90 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div class="flex flex-wrap items-center gap-2 min-w-0">
                    <span class="px-2 py-0.5 rounded-md bg-blue-600 text-white font-extrabold shrink-0">즉시 계산</span>
                    <span class="font-extrabold text-slate-900 dark:text-white">${escapeHTML(res.title)}</span>
                    <span class="${res.warn ? 'text-rose-600 dark:text-rose-400 font-extrabold' : 'text-blue-700 dark:text-blue-300 font-semibold'}">· ${escapeHTML(res.sub)}</span>
                </div>
                <button type="button" data-on-click="openCalcModal('${res.tab}')" class="ui-btn shrink-0">계산기 열기 →</button>
            </div>`;
        }

        const SOS_CASES = [
            {
                id: 'injury',
                badge: '응급·안전',
                title: '학생 부상 · 응급상황 발생',
                first: '즉시 보건실·119 호출 → 관리자 보고 → 보호자 연락',
                steps: [
                    '학생을 임의로 이동시키지 말고 보건교사 호출 (의식·호흡 이상·골절 의심 시 즉시 119 신고)',
                    '교감 선생님께 발생 시각·장소·현재 상태 구두 보고 및 주변 학생 안정 조치',
                    '보호자에게 현재 상태·응급처치 결과·병원 이송 및 학교안전공제회 보상 절차 안내'
                ],
                script: '학부모님, 놀라게 해드려 죄송합니다. 오늘 [시각]경 [장소]에서 학생이 활동 중 다쳐 즉시 보건실에서 응급처치를 받았습니다. 현재 의식과 상태는 안정적이나 정확한 확인을 위해 병원 진료가 필요해 연락드렸습니다. 치료비는 학교안전공제회로 청구하실 수 있도록 안내해 드리겠습니다.',
                calls: [['119', '구급 119']],
                termId: 10,
                situationId: 'situation:01',
                docId: 't3'
            },
            {
                id: 'crisis',
                badge: '자해·자살',
                title: '죽고 싶다는 말 · 자해 흔적',
                first: '혼자 두지 않기 → 위급하면 119·112 → 상담교사·관리자 → 보호자',
                steps: [
                    '위급하면 119나 112에 신고하고, 학생 곁에 반드시 어른이 함께 있기',
                    '상담교사·교감·교장에게 바로 알리고, 자살 생각과 계획이 있는지 차분히 직접 묻기',
                    '명확한 시도나 계획이 있으면 즉시 보호자에게 연락하고 위(Wee)센터나 병·의원에 연계'
                ],
                script: '학부모님, 담임입니다. 오늘 학생과 이야기하다가 안전이 걱정되는 말을 들어 바로 연락드렸습니다. 지금 학생은 학교에서 선생님과 함께 있습니다. 오늘 학교로 와 주시면 학생을 도울 방법을 함께 의논하고 싶습니다. 오실 때까지 학생 곁에 있겠습니다.',
                calls: [['119', '구급 119'], ['112', '경찰 112'], ['109', '자살예방 상담 109']],
                termId: 3018,
                situationId: 'situation:16'
            },
            {
                id: 'abuse',
                badge: '학대 의심',
                title: '아동학대가 의심될 때',
                first: '확인을 기다리지 말고 바로 신고 → 학교장 보고 → 학생 보호',
                steps: [
                    '의심되면 바로 112나 시·군·구 아동학대 담당에 신고 (교직원은 법정 신고의무자)',
                    '신고한 뒤 학교장에게 보고하고, 경찰과 담당 공무원이 올 때까지 학생을 안전하게 보호',
                    '학대가 의심되는 보호자에게 신고 사실을 미리 알리지 않고, 본 것과 들은 말을 구분해 기록'
                ],
                script: '아동학대가 의심되어 신고합니다. 저는 [학교] 교사입니다. 학생은 [학년]이고 지금 학교에 있습니다. [언제] [어떤 상처나 말]을 보고 들었습니다. 학생이 오늘 집에 돌아가면 위험할 수 있어 도착하실 때까지 학교에서 보호하겠습니다.',
                scriptLabel: '112 신고할 때 말할 내용',
                calls: [['112', '경찰 112']],
                termId: 3007,
                situationId: 'situation:17'
            },
            {
                id: 'sexual',
                badge: '성폭력',
                title: '학생이 성폭력 피해를 말할 때',
                first: '즉시 수사기관 신고 → 비밀 보호 → 병원·해바라기센터',
                steps: [
                    '학생을 안심시키고 한 말을 그대로 적은 뒤, 즉시 112(또는 117)에 신고 (원하지 않아도 신고해야 함)',
                    '교장·교감에게 알리고, 꼭 필요한 사람 말고는 알지 못하게 하기',
                    '씻거나 옷을 갈아입지 않은 채로 병원이나 해바라기센터에 가도록 안내'
                ],
                script: '학교에서 학생의 성폭력 피해 사실을 알게 되어 신고합니다. 저는 [학교] 교사입니다. 학생은 지금 [장소]에서 안전하게 있습니다. 학생이 한 말은 그대로 적어 두었습니다. 학생과 보호자의 뜻도 함께 전하고 싶으니 조사 방법과 시간을 의논해 주세요.',
                scriptLabel: '112 신고할 때 말할 내용',
                calls: [['112', '경찰 112'], ['117', '학교폭력 신고 117']],
                termId: 3020,
                situationId: 'situation:18'
            },
            {
                id: 'bullying',
                badge: '학폭 초기',
                title: '학교폭력 신고 · 학생 간 다툼 인지',
                first: '즉시 분리 의사 확인(최대 7일) → 48시간 내 교육지원청 보고',
                steps: [
                    '가해·피해 관련 학생 분리 및 즉시분리(최대 7일, 주말 포함) 의사 확인 후 학폭책임교사·학교장 보고',
                    '초기 사실관계 확인서(누가·언제·어디서·무엇을) 확보 — 단정적 발언이나 성급한 화해·합의 종용 절대 금지',
                    '양측 보호자에게 사안 접수 사실과 교육지원청 전담조사관 조사 절차를 객관적으로 안내'
                ],
                script: '학부모님, 오늘 교내에서 학생 간 다툼(학교폭력 관련) 사안이 접수되어 연락드립니다. 현재 관련 학생들의 심리적 안정과 보호 조치를 우선 시행 중이며, 관련 법령과 절차에 따라 공정하게 사실관계를 확인하고 있습니다. 진행 절차를 자세히 안내해 드리겠습니다.',
                calls: [['117', '학교폭력 신고 117'], ['112', '경찰 112']],
                termId: 4,
                situationId: 'situation:03',
                docId: 't1'
            },
            {
                id: 'complaint',
                badge: '특이민원',
                title: '학부모 강한 항의 · 폭언 민원',
                first: '감정 대립 중단 → 녹음·증거 확보 → 사전예약·민원대응팀 이관',
                steps: [
                    '폭언·고성·반복 항의 시 "원활한 상담을 위해 통화가 녹음될 수 있으며, 지금 상태로는 상담이 어렵습니다" 고지 후 종료',
                    '통화 일시·발언 요지·문자 캡처 등 객관적 기록을 남기고 즉시 교감·교장(학교 민원대응팀)에 공유',
                    '개별 재연락 대신 공식 사전예약 면담 또는 관리자 동석 상담으로 전환'
                ],
                script: '학부모님, 말씀하신 우려 사항은 잘 메모하였습니다. 다만 현재 수업 및 학생 지도 중이거나 감정적인 표현이 이어져 정확한 안내가 어렵습니다. 관련 사실을 면밀히 확인한 뒤 공식 상담 가능 시간에 교무실을 통해 다시 연락드리겠습니다.',
                termId: 260,
                situationId: 'situation:02',
                docId: 't11'
            },
            {
                id: 'absent',
                badge: '미등교 확인',
                title: '연락 없는 미등교 · 소재 미확인',
                first: '1교시 시작 직후 보호자 연락 → 학생 직접 통화·안전 확인',
                steps: [
                    '등교 시각까지 연락 없이 결석한 경우 1교시 직후 보호자에게 전화·문자로 학생 소재와 건강 상태 확인',
                    '보호자와도 연락이 닿지 않거나 학대·안전 우려가 있으면 즉시 교감·학적담당에게 보고',
                    '질병 결석은 결석한 날부터 5일 이내에 신고서와 해당 증빙을 제출하도록 안내하고, 경조사 등은 사유별 기준 확인'
                ],
                script: '학부모님 안녕하십니까. 오늘 등교 시각까지 학생이 등교하지 않아 안전 확인차 연락드립니다. 현재 학생의 소재와 건강 상태를 회신해 주시기 바랍니다. 질병으로 결석한 경우 결석한 날부터 5일 이내에 결석 신고서와 해당 증빙을 제출해 주세요.',
                calls: [['112', '경찰 112']],
                termId: 80,
                situationId: 'situation:06',
                docId: 't9'
            },
            {
                id: 'sickleave',
                badge: '긴급 복무',
                title: '교사 당일 긴급 병가 · 조퇴',
                first: '교감·학년부장 유선 보고 우선 → 보결 배정 → 나이스 복무 상신',
                steps: [
                    '출근 전 급병 발생 시 나이스보다 먼저 교감 선생님과 동학년 부장님께 전화로 상황을 보고',
                    '오늘 시간표와 자습·보결 학습지 위치를 동학년 선생님께 공유해 수업 공백 최소화',
                    '출근 후(또는 대리 신청으로) 4세대 나이스 [개인근무상황신청] 상신 (연 누계 6일 초과 시 진단서 첨부)'
                ],
                script: '교감 선생님(부장님), 죄송합니다. 제가 오늘 아침 갑작스러운 고열(급병)로 출근이 어려운 상태입니다. 오늘 저희 반 시간표와 차시별 활동 자료는 동학년 메신저에 공유해 두겠습니다. 병원 진료 후 나이스 병가 상신하겠습니다.',
                termId: 226,
                situationId: 'situation:05',
                docId: 't15'
            }
        ];

        const MONTHLY_BRIEFING = {
            1: [
                { title: '1월 정근수당 · 연말정산 확인', sub: '나이스 급여명세서 & 연말정산 간소화 서류 제출', action: "openDetail(30)" },
                { title: '1월 학사 마무리 체크리스트', sub: '겨울방학 중 연수 · 새 학년 교육과정 구상', action: "router.navigate('year')" }
            ],
            2: [
                { title: '전입·복직 · 업무분장 인수인계', sub: '새 학교 부임 인사 · 학년 및 부서 업무 파악', action: "openDetail(1)" },
                { title: '신학기 우리 반 정보 넣기', sub: '학교·학년반·학생 명단 미리 넣기', action: "openSetupWizard()" }
            ],
            3: [
                { title: '3월 신학기 첫 주 체크리스트', sub: '응급연락망·알레르기 조사 · 시간표 넣기', action: "router.navigate('tools-board')" },
                { title: '1학기 학부모 상담주간 준비', sub: '상담 신청 안내장 발송 & 시간표 자동 배정', action: "router.navigate('counsel')" }
            ],
            4: [
                { title: '봄 현장체험학습 사전답사·품의', sub: '안전계획 내부결재 · 차량 계약 · 동의서', action: "openDetail(120)" },
                { title: '학부모 공개수업 안내장 발송', sub: '무단 촬영·녹음 금지 안내 포함 양식', action: "router.navigate('tools-doc', 't18')" }
            ],
            5: [
                { title: '학생건강체력평가(PAPS) · 체육행사', sub: '측정 결과 통지표 양식 & 야외 안전점검', action: "router.navigate('tools-doc', 't5')" },
                { title: '교외체험학습 신청·보고서 안내', sub: '신청서·보고서 양식과 안내 문구', action: "router.navigate('tools-doc', 't7')" }
            ],
            6: [
                { title: '1학기 교과 세특·행특 사전 작성', sub: '나이스 바이트 계산 & 기재금지어 자동 점검', action: "router.navigate('tools-record')" },
                { title: '1학기 출결 증빙서류 중간 점검', sub: '결석계·체험학습 보고서 누락 확인', action: "openDetail(80)" }
            ],
            7: [
                { title: '1학기말 생기부·출결 마감 체크리스트', sub: '동학년과 나눠 점검하기', action: "router.navigate('tools-board')" },
                { title: '여름방학 직무연수 · 정근수당 확인', sub: '교육연수원 학점 등재 & 7월 급여 확인', action: "openDetail(30)" }
            ],
            8: [
                { title: '2학기 개학 준비 · 전입생 학적 처리', sub: '교실 시설 점검 · 교과서 배부 · 시간표', action: "router.navigate('timetable')" },
                { title: '2학기 새 자리 배치표 생성', sub: '앞자리·분리 조건 반영해 배치', action: "router.navigate('tools-class')" }
            ],
            9: [
                { title: '2학기 학부모 상담주간 운영', sub: '상담 안내문 양식 & 암호화 상담 기록장', action: "router.navigate('counsel')" },
                { title: '학교폭력 예방 · 학급 분위기 다지기', sub: '사안 처리 절차 및 생활지도 기준 확인', action: "openDetail(4)" }
            ],
            10: [
                { title: '가을 체육대회 · 현장체험학습 운영', sub: '물품 품의서 & 현장 안전사고 예방 점검', action: "openDetail(3)" },
                { title: '교무실 미니 계산기 (출석·병가·평일수)', sub: '수업일수 2/3 및 체험학습 일수 즉시 계산', action: "openCalcModal()" }
            ],
            11: [
                { title: '차년도 예산 요구 · 복지포인트 소진', sub: '산출기초 작성법 & 맞춤형 복지 마감 확인', action: "openDetail(53)" },
                { title: '전보 인사내신 · 다면평가 사전 준비', sub: '시도교육청 전보관리원칙 및 제출 기한 점검', action: "openDetail(20)" }
            ],
            12: [
                { title: '다면평가 · 근무성적평정(근평) 제출', sub: '자기실적평가서 정량·정성 항목 누락 점검', action: "openDetail(22)" },
                { title: '학년말 생기부 종합의견 · 통합 백업', sub: '생기부 마감 점검 및 내 교직함 암호화 백업', action: "router.navigate('tools-record')" }
            ]
        };

        function buildData(src) {
            const data = src || DEFAULT_DATA;
            const pick = (k, fallback) => (Array.isArray(data[k]) && data[k].length ? data[k] : fallback);

            const terms = pick('terms', DEFAULT_DATA.terms)
                .filter(t => t && t.id != null && t.keyword && t.description && t.simple)
                .map(t => ({ aliases: [], tags: [], situations: [], difficulty: 1, ...t, related: Array.isArray(t.related) ? t.related : [], category: t.category || assignCategory(t.keyword) }));
            const usedIds = new Set(terms.map(t => t.id));
            const db = [...terms];

            const topics = pick('topics', DEFAULT_DATA.topics).map(s => String(s).trim()).filter(Boolean);
            const byKeyword = new Map(terms.map(t => [t.keyword, t]));
            const useVariants = data.variants !== false;
            for (let tIdx = 0; tIdx < GEN_COUNT && topics.length; tIdx++) {
                const id = GEN_START_ID + tIdx;
                if (usedIds.has(id)) continue;
                const baseTopic = topics[tIdx % topics.length];
                const cycle = Math.floor(tIdx / topics.length);
                if (cycle > 0 && !useVariants) continue;
                let finalKw = (cycle === 0) ? baseTopic : `${GEN_PREFIXES[cycle % GEN_PREFIXES.length]}${baseTopic}`;
                if (db.some(d => d.keyword === finalKw)) finalKw += " 관련 지침";
                const base = byKeyword.get(baseTopic);
                if (base) {
                    // 직접 작성한 주제어가 있으면 변형 항목("초등 ○○" 등)은 그 설명을 그대로 이어받음
                    db.push({
                        id, keyword: finalKw, aliases: [baseTopic], category: base.category, _generated: true, _baseId: base.id,
                        description: base.description, simple: base.simple, tags: base.tags || [], tip: base.tip,
                        related: [base.keyword], situations: base.situations || [], difficulty: base.difficulty || 1
                    });
                    continue;
                }
                // 접두어("교육 ", "행정 " 등)에 분류가 끌려가지 않도록 원래 주제어로 분류
                const cat = assignCategory(baseTopic);
                db.push({
                    id, keyword: finalKw, aliases: [baseTopic], category: cat, _generated: true,
                    description: `실무에서 다루어지는 [${finalKw}] 관련 세부 개념입니다.`,
                    simple: `${cat} 업무 처리에 참고할 핵심 사항`, tags: [cat, "실무"],
                    related: [], situations: [`${finalKw} 처리 시`], difficulty: (id % 3) + 1
                });
            }
            db.sort((a, b) => a.id - b.id);

            db.forEach(item => {
                if (item.related.length > 0 && !item._baseId) return;
                // 자동 생성 변형 항목('실무 ○○' 등)은 실제 용어가 아니므로 관련어로 추천하지 않음
                if (item._baseId) { const more = shuffle(db.filter(d => d.category === item.category && !d._generated && d.id !== item._baseId && d.id !== item.id)).slice(0, 2).map(d => d.keyword); item.related = [...item.related, ...more]; return; }
                const sameCat = db.filter(d => d.category === item.category && d.id !== item.id && !d._generated);
                // 검색 연결표에서 함께 묶인 용어를 씀. 묶인 것이 없을 때만 같은 분류에서 고름
                const linked = linkedTermIds(item.id).map(id => db.find(d => d.id === id && !d._generated)).filter(Boolean);
                item.related = (linked.length ? linked.slice(0, 4) : shuffle(sameCat).slice(0, 3)).map(d => d.keyword);
                if (!item.related.length) item.related = [db[0].keyword];
            });

            db.forEach(item => applyTermEnrichment(item));
            DB = db.map(item => ({ ...item, _keywordLower: item.keyword.toLowerCase(), _searchText: `${item.keyword} ${(item.aliases||[]).join(' ')} ${item.category} ${item.description} ${item.simple} ${(item.tags||[]).join(' ')} ${item.tip || ''} ${item.systemPath || ''} ${item.legalBasis?.law || ''}`.toLowerCase(), _chosung: getChosung(item.keyword) }));

            // 필터에는 실제 항목이 있는 분류만 노출 (terms.json에서 새 분류를 써도 자동 추가)
            const allCats = [...new Set([...CATEGORIES, ...DB.map(d => d.category)])];
            FILTER_CATEGORIES = allCats.filter(c => DB.some(d => d.category === c));

            SITUATIONS = pick('situations', DEFAULT_DATA.situations).filter(s => s && s.title).map((s, i) => ({ id: i + 1, publicId: PUBLIC_LINKS.situations.find(link => link.title === s.title)?.id || `situation:${String(i + 1).padStart(2, '0')}`, category: '기타', summary: '', firstCheck: [], steps: [], caution: [], relatedKeywords: [], ...s }));
            NAVIGATOR_COURSES = pick('courses', DEFAULT_DATA.courses).filter(c => c && c.title).map((c, i) => ({ id: i + 1, publicId: PUBLIC_LINKS.courses.find(link => link.title === c.title)?.id || `workflow:${String(i + 1).padStart(2, '0')}`, category: '기타', steps: [], targetKeyword: '', ...c }));

            const yt = (data.yearTasks && typeof data.yearTasks === 'object') ? data.yearTasks : DEFAULT_DATA.yearTasks;
            YEAR_TASKS = {};
            for (let m = 1; m <= 12; m++) YEAR_TASKS[m] = Array.isArray(yt[m]) ? yt[m].filter(t => t && t.title).map(t => ({ role: 'all', ...t })) : [];

            DATA_META.updatedAt = data.updatedAt || '';
            DATA_META.version = data.version;
            DATA_META.curated = terms.length; DATA_META.variants = useVariants;
        }

        let EXTRA_TERMS_UPDATED = '';
        let EXTRA_TERMS_VERSION = null;
        let LAW_STATUS = { checkedAt: '', articles: 0, upcoming: [] };
        async function loadData() {
            // 시작 자료 7개를 한꺼번에 요청하고(느린 망에서 순서대로 기다리지 않도록), 처리는 기존 순서대로
            const getJSON = url => fetch(url, { cache: 'no-cache' }).then(r => {
                if (!r.ok) throw new Error(`HTTP ${r.status}`);
                return r.json();
            });
            const settle = promise => promise.then(value => ({ value }), error => ({ error }));
            const [mapR, linkR, extraR, termsR, metaR, tasksR, lawR] = await Promise.all([
                'data/legacy-map.json', 'data/public-links.json', 'data/terms-extra.json',
                'terms.json', 'data/content-meta.json', 'data/year-tasks-extra.json', 'data/law-status.json'
            ].map(url => settle(window.earlyData?.[url] || getJSON(url)))); // 먼저 요청해 둔 것(js/font-load.js)이 있으면 이어받음
            window.earlyData = null;
            if (Array.isArray(lawR.value?.upcoming)) LAW_STATUS = lawR.value; // 홈의 '곧 바뀌는 법령'. 없으면 그 칸을 숨김
            if (mapR.value) LEGACY_TERM_MAP = mapR.value.termIdMap || {}; // 예전 캐시는 묶지 않은 검색을 그대로 표시
            if (linkR.value) PUBLIC_LINKS = linkR.value; // 없으면 숫자 링크만 사용
            // 덧붙이는 용어(data/terms-extra.json, 번호 3001~): 기준 용어(terms.json)는 즐겨찾기 번호 보존을 위해 고정
            let extraTerms = [], extraSituations = [], extraCourses = [];
            try {
                if (extraR.error) throw extraR.error;
                const extra = extraR.value;
                if (typeof extra?.updatedAt === 'string') EXTRA_TERMS_UPDATED = extra.updatedAt;
                if (Number.isInteger(extra?.version)) EXTRA_TERMS_VERSION = extra.version;
                extraTerms = (Array.isArray(extra?.terms) ? extra.terms : []).filter(t => t && Number.isInteger(t.id) && t.id >= 3001 && t.keyword && t.description && t.simple);
                extraTerms.forEach(t => { if (t.enrich && typeof t.enrich === 'object' && !TERM_ENRICH_MAP[t.id]) TERM_ENRICH_MAP[t.id] = t.enrich; });
                extraTerms = extraTerms.map(({ enrich, ...t }) => t);
                extraSituations = (Array.isArray(extra?.situations) ? extra.situations : []).filter(s => s && Number.isInteger(s.id) && s.id >= 16 && /^situation:\d+$/.test(s.publicId) && s.title && Array.isArray(s.steps));
                extraCourses = (Array.isArray(extra?.courses) ? extra.courses : []).filter(c => c && Number.isInteger(c.id) && c.id >= 11 && /^workflow:\d+$/.test(c.publicId) && c.title && Array.isArray(c.steps));
            } catch (_) { /* 기준 용어만 표시 */ }
            const withExtra = data => {
                const ids = new Set(data.terms.map(t => t.id)), kws = new Set(data.terms.map(t => t.keyword));
                return { ...data, terms: [...data.terms, ...extraTerms.filter(t => !ids.has(t.id) && !kws.has(t.keyword))], situations: [...(Array.isArray(data.situations) ? data.situations : DEFAULT_DATA.situations), ...extraSituations], courses: [...(Array.isArray(data.courses) ? data.courses : DEFAULT_DATA.courses), ...extraCourses] };
            };
            try {
                if (termsR.error) throw termsR.error;
                const json = termsR.value;
                if (!json || !Array.isArray(json.terms) || json.terms.length === 0) throw new Error('terms 항목이 없습니다');
                buildData(withExtra(json));
                DATA_META.source = 'terms.json';
            } catch (e) {
                console.warn('[교직백서] terms.json을 불러오지 못해 내장 데이터를 사용합니다:', e && e.message);
                buildData(withExtra(DEFAULT_DATA));
                DATA_META.source = '내장 데이터';
            }
            const metadata = metaR.value;
            const expected = `${DATA_META.version}-${DATA_META.updatedAt}`;
            CONTENT_META = metadata && metadata.metadataSchemaVersion === 1 && metadata.contentVersion === expected ? metadata : null;
            // 일반 학교 업무 예시: 기준 연간 업무 뒤에만 이어 붙여 기존 체크 위치(checklist_월의 순번)를 유지
            try {
                if (tasksR.error) throw tasksR.error;
                const extra = tasksR.value;
                for (let m = 1; m <= 12; m++) {
                    const list = Array.isArray(extra?.tasks?.[m]) ? extra.tasks[m] : [];
                    const seen = new Set((YEAR_TASKS[m] || []).map(t => t.title));
                    list.filter(t => t && typeof t.title === 'string' && !seen.has(t.title)).forEach(t => YEAR_TASKS[m].push({ role: ['homeroom', 'manager'].includes(t.role) ? t.role : 'all', title: t.title, common: true }));
                }
            } catch (_) { /* 예시 업무 없이 기준 업무만 표시 */ }
        }

        function curatedTerms() {
            const list = DB.filter(item => !item._generated);
            return list.length ? list : DB;
        }
        function currentOffice() {
            const code = (typeof getSettings === 'function' ? getSettings().office : '') || '';
            return EDUCATION_OFFICES.find(o => o.code === code || o.name === code) || null;
        }
        // 우리 교육청 지침 찾기: 문서 주소가 교육청마다 달라 홈페이지 + 그 사이트 안 검색 링크로 안내
        const OFFICE_GUIDE_QUERIES = {
            '복무·휴가': '교원 복무 지침', '인사·발령': '교원 인사관리 기준', '승진·전직': '승진 평정 가산점', '급여·수당·연금': '보수 업무 지침 수당',
            '학교폭력': '학교폭력 사안처리 가이드북', '교육활동보호': '교육활동 보호 매뉴얼', '학적·출결': '학업성적관리 출결', '평가': '학업성적관리 시행지침',
            '현장체험학습': '현장체험학습 운영 매뉴얼', '보건·안전': '학교 안전 매뉴얼', '급식': '학교급식 위생 관리', '늘봄·방과후': '늘봄학교 운영 계획',
            '특수교육': '특수교육 운영 계획', '기초학력': '기초학력 지원 계획', '학교회계·예산': '학교회계 예산 편성 지침', '교육과정': '교육과정 편성 운영 지침',
            '학생생활': '학생생활지도 매뉴얼', '학부모': '학부모 상담 민원 대응', '상담': '학생 상담 Wee', '연구·연수': '교원 연수 계획', '체육': '학교체육 운영 계획',
            'AI·에듀테크': '디지털 교육 운영', '시설·물품': '학교 시설 관리', '학교조직·행정': '학교 업무 매뉴얼'
        };
        function officeGuideHTML(query, withHome = true) {
            const office = currentOffice();
            if (!office) return `<p class="office-guide">교육청마다 세부 기준이 달라요. <button type="button" data-on-click="closeModalIfOpen(); router.navigate('mybox')">나의 교직함에서 소속 교육청</button>을 고르면 우리 교육청 자료를 바로 찾아 드려요.</p>`;
            const host = new URL(office.url).hostname.replace(/^www\./, '');
            const search = `https://www.google.com/search?q=${encodeURIComponent(`site:${host} ${query}`)}`;
            return `<p class="office-guide">${escapeHTML(office.name)} <a href="${escapeHTML(search)}" target="_blank" rel="noopener noreferrer">'${escapeHTML(query)}' 찾기 ↗</a>${withHome ? ` <a href="${escapeHTML(office.url)}" target="_blank" rel="noopener noreferrer">홈페이지 ↗</a>` : ''}</p>`;
        }
        function encodeSharePayload(obj) {
            try { return btoa( Array.from(new TextEncoder().encode(JSON.stringify(obj)), b => String.fromCharCode(b)).join('') ); }
            catch (_) { return ''; }
        }
        function decodeSharePayload(str) {
            try {
                let raw = String(str || '').trim();
                if (raw.includes('#')) {
                    const hashPart = raw.slice(raw.indexOf('#') + 1);
                    const p = new URLSearchParams(hashPart).get('param');
                    if (p) raw = p;
                }
                try { if (raw.includes('%')) raw = decodeURIComponent(raw); } catch (_) {}
                const clean = raw.replace(/^.*#view=[^&]+&param=(share|bundle):/, '').replace(/^(share|bundle):/, '').trim();
                const bin = atob(clean);
                const bytes = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                return JSON.parse(new TextDecoder().decode(bytes));
            } catch (_) { return null; }
        }

        const REVIEW_STATUS = {
            reviewed: { label: '공식 근거와 대조 완료', tone: 'is-ok' },
            stale: { label: '공식 근거와 대조 완료 · 다시 확인할 때가 됨', tone: 'is-warn' },
            'old-guide': { label: '지난 학년도 지침 기준 · 새 지침 확인 필요', tone: 'is-warn' },
            'needs-update': { label: '지침 변경 확인 중', tone: 'is-late' },
            'needs-review': { label: '검수 전 · 실무 경험 기반 정리', tone: 'is-warn' }
        };
        // 검수 기록: data/content-meta.json (콘텐츠 버전이 맞을 때만 사용). 'reviewed'는 근거와 확인일이 모두 있어야 인정
        const REVIEW_STALE_DAYS = 183;
        const REVIEW_DONE = ['reviewed', 'stale', 'old-guide']; // 근거와 대조를 마친 상태
        function schoolYearNow(d = new Date()) { return d.getFullYear() - (d.getMonth() < 2 ? 1 : 0); } // 3월에 새 학년도 시작
        function reviewStatusText(info) { return info.oldYear ? `${info.oldYear}학년도 지침 기준 · 새 지침 확인 필요` : REVIEW_STATUS[info.status].label; }
        function reviewInfo(publicId) {
            const record = CONTENT_META?.items?.[publicId] || null;
            const sources = (record?.sourceIds || []).map(id => (CONTENT_META.sources || []).find(src => src.id === id)).filter(Boolean);
            let status = record?.reviewStatus || 'needs-review';
            const extraTerm = /^(?:term:3\d{3}|situation:(?:1[6-9]|[2-9]\d))$/.test(String(publicId));
            const matchingExtraData = !extraTerm || (EXTRA_TERMS_UPDATED === CONTENT_META?.extraTermsUpdatedAt &&
                EXTRA_TERMS_VERSION === (CONTENT_META?.extraTermsVersion ?? 1));
            if (!REVIEW_STATUS[status] || (status === 'reviewed' && !(record.checkedAt && sources.length && matchingExtraData))) status = 'needs-review';
            // 다시 확인할 날(recheckBy, scripts/review-plan.mjs가 항목마다 나눠 정함)이 지나면 표시. 날짜가 없으면 확인일부터 183일
            const due = record?.recheckBy ? Date.parse(`${record.recheckBy}T23:59:59+09:00`) : Date.parse(record?.checkedAt) + REVIEW_STALE_DAYS * 86400000;
            if (status === 'reviewed' && Date.now() > due) status = 'stale';
            // 해마다 새로 나오는 지침(schoolYear)이 지난 학년도 것이면 그 학년도를 알림
            const oldYears = sources.map(src => src.schoolYear).filter(y => y && y < schoolYearNow());
            const oldYear = REVIEW_DONE.includes(status) && oldYears.length ? Math.max(...oldYears) : null;
            if (oldYear) status = 'old-guide';
            // 곧 바뀔 내용 안내: 정해 둔 날(until)까지만 보임
            const notice = record?.notice?.text && ymd(new Date()) <= record.notice.until ? record.notice.text : null;
            return { status, oldYear, notice, checkedAt: status === 'needs-review' ? null : (record?.checkedAt || null), scope: record?.scope || null, sources, dataDate: (extraTerm && EXTRA_TERMS_UPDATED) || DATA_META.updatedAt || '' };
        }
        function reviewNoticeHTML(publicId) {
            const { notice } = reviewInfo(publicId); if (!notice) return '';
            return `<p role="note" class="notice-soon"><b>곧 바뀌어요</b> ${escapeHTML(notice)}</p>`;
        }
        function reviewLabel(publicId) {
            const info = reviewInfo(publicId); const st = REVIEW_STATUS[info.status];
            const office = currentOffice();
            const when = info.checkedAt ? `최종 확인 ${info.checkedAt}` : (info.dataDate ? `내용 기준일 ${info.dataDate}` : '확인일 없음');
            return `${reviewStatusText(info)} · ${when} · ${office ? `${office.name} 지침 대조 권장` : '시도교육청별 지침 확인 권장'}`;
        }
        function reviewDetailsHTML(publicId, title = reviewLabel(publicId)) {
            return `<details class="guide-more">
                <summary>${escapeHTML(title)}</summary>
                ${reviewPanelHTML(publicId)}
            </details>`;
        }
        // 용어 창: 설명을 먼저 읽도록 근거·검수 정보는 설명 뒤에, 대조 완료 항목은 한 줄로 접어 둠 (누르면 근거 링크)
        function termReviewBlockHTML(item) {
            const id = `term:${item.id}`; const info = reviewInfo(id);
            if (info.status === 'needs-review') return reviewPanelHTML(id);
            const st = REVIEW_STATUS[info.status];
            return `<details class="term-review">
                        <summary class="${st.tone}"><span>${reviewStatusText(info)}</span>${info.checkedAt ? `<small>${escapeHTML(info.checkedAt)} 확인</small>` : ''}<em>근거 보기</em></summary>
                        <div>${reviewPanelHTML(id)}</div>
                    </details>`;
        }
        function reviewPanelHTML(publicId) {
            const info = reviewInfo(publicId); const st = REVIEW_STATUS[info.status];
            const office = currentOffice();
            // 검수 전 항목은 한 줄 안내만 (모든 용어에 큰 경고 상자가 뜨지 않게)
            if (info.status === 'needs-review') return `
                    <p role="note" aria-label="내용 확인 정보" class="text-xs leading-relaxed text-slate-500 dark:text-slate-400"><span class="font-bold text-amber-700 dark:text-amber-300">${st.label}</span>${info.dataDate ? ` · 내용 기준일 ${escapeHTML(info.dataDate)}` : ''} · 실제 처리 전 아래 근거 법령과 ${office ? `${escapeHTML(office.name)} 지침` : '소속 교육청 지침'}을 확인하세요.</p>`;
            return `
                    <section aria-label="내용 확인 정보" class="review-panel ${st.tone}">
                        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span class="font-extrabold">${reviewStatusText(info)}</span>
                            <span class="whitespace-nowrap">최종 확인일 <b>${escapeHTML(info.checkedAt || '아직 없음')}</b></span>
                            ${info.dataDate ? `<span class="whitespace-nowrap">내용 기준일 <b>${escapeHTML(info.dataDate)}</b></span>` : ''}
                            ${info.scope ? `<span class="break-keep">적용 범위 <b>${escapeHTML(info.scope)}</b></span>` : ''}
                        </div>
                        ${info.sources.length ? `<div class="review-sources"><b>대조한 근거</b>${info.sources.map(src => `<a href="${escapeHTML(src.url)}" target="_blank" rel="noopener noreferrer" >${escapeHTML(src.title)} ↗</a>`).join('')}</div>` : ''}
                        <p>${info.oldYear ? `${info.oldYear}학년도 지침으로 정리한 내용이에요. 새 지침에서 날짜·금액·서식이 바뀌었을 수 있으니 소속 교육청 공지를 먼저 확인하세요.` : REVIEW_DONE.includes(info.status) ? '위 근거와 대조한 날짜 기준입니다. 이후 개정 여부는 근거 링크에서 확인하세요.' : '아직 공식 근거와 한 줄씩 대조하지 않은 내용입니다. 실제 처리 전 아래 근거 법령과 소속 교육청 지침을 확인하세요.'} ${office ? `${escapeHTML(office.name)} 기준 확인 권장.` : '시도교육청별로 다를 수 있습니다.'}</p>
                    </section>`;
        }
        // 검수 우선 목록(data/content-meta.json reviewPriority): 많이 찾고 틀리면 곤란한 용어부터 공식 근거와 대조
        function reviewQueue() {
            return (CONTENT_META?.reviewPriority || []).map(entry => {
                const id = Number(String(entry.id).split(':')[1]);
                const item = DB.find(d => d.id === id && !d._generated); if (!item) return null;
                applyTermEnrichment(item);
                const info = reviewInfo(entry.id);
                const sources = REVIEW_DONE.includes(info.status) ? info.sources : (entry.suggestedSourceIds || []).map(sid => (CONTENT_META.sources || []).find(src => src.id === sid)).filter(Boolean);
                return { publicId: entry.id, item, info, sources };
            }).filter(Boolean).sort((a, b) => (b.info.status !== 'reviewed') - (a.info.status !== 'reviewed'));
        }
        function reviewQueueHTML() {
            const q = reviewQueue(); if (!q.length) return '';
            const done = q.filter(x => x.info.status === 'reviewed').length;
            return `
                        <details class="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                            <summary class="text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">검수 우선 ${q.length}개 (${done}개 완료) · 대조표 받기</summary>
                            <p class="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">용어를 열어 확인일, 적용 범위와 대조한 근거를 볼 수 있어요. 수정이 필요한 내용은 &lsquo;틀린 내용 신고&rsquo;로 알려 주세요.</p>
                            <ul class="mt-2 space-y-1">${q.map(x => `<li class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs"><button type="button" data-id="${x.item.id}" data-on-click="openDetail(Number(this.dataset.id))" class="font-semibold text-slate-800 dark:text-slate-100 hover:underline">${escapeHTML(x.item.keyword)}</button><span class="text-slate-500 dark:text-slate-400">${x.sources.map(src => `<a href="${escapeHTML(src.url)}" target="_blank" rel="noopener noreferrer" class="hover:underline">${escapeHTML(src.title)} ↗</a>`).join(' · ')}</span></li>`).join('')}</ul>
                            <div class="mt-3 flex flex-wrap gap-2"><button type="button" data-act="exportReviewSheet" class="ui-btn-primary"><i class="fa-solid fa-file-csv"></i> 대조표 엑셀(CSV)</button><button type="button" data-act="printReviewSheet" class="ui-btn"><i class="fa-solid fa-print"></i> 대조표 인쇄</button></div>
                        </details>`;
        }
        function reviewSheetRows() {
            return reviewQueue().map((x, n) => ({ n: n + 1, keyword: x.item.keyword, category: x.item.category, desc: x.item.description, metrics: (x.item.metrics || []).join(' / '), sources: x.sources.map(src => src.title).join(', '), links: x.sources.map(src => src.url).join(' '), status: REVIEW_DONE.includes(x.info.status) ? `${x.info.status === 'reviewed' ? '대조 완료' : reviewStatusText(x.info)} ${x.info.checkedAt}` : REVIEW_STATUS[x.info.status].label }));
        }
        function exportReviewSheet() {
            const csvCell = v => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
            const head = ['번호', '용어', '분류', '지금 설명', '핵심 수치', '대조할 근거', '근거 링크', '현재 상태', '맞음/틀림', '고칠 내용', '확인일'];
            const body = reviewSheetRows().map(r => [r.n, r.keyword, r.category, r.desc, r.metrics, r.sources, r.links, r.status, '', '', ''].map(csvCell).join(','));
            downloadFile(`교직백서_검수대조표_${ymd(new Date())}.csv`, '\ufeff' + [head.map(csvCell).join(','), ...body].join('\r\n'), 'text/csv;charset=utf-8');
            showToast('검수 대조표를 내려받았어요.');
        }
        function printReviewSheet() {
            const rows = reviewSheetRows();
            printHTML(`<h1>교직백서 1000 · 검수 대조표</h1><p style="font-size:10pt;margin:0 0 4mm">각 설명을 근거 법령·지침과 대조해 맞으면 ○, 틀리면 고칠 내용을 적어 주세요. (${ymd(new Date())})</p>
                <table style="width:100%;border-collapse:collapse;font-size:9pt" border="1" cellpadding="4"><thead><tr><th>번호</th><th>용어</th><th>지금 설명</th><th>대조할 근거</th><th>맞음</th><th>고칠 내용</th></tr></thead>
                <tbody>${rows.map(r => `<tr><td>${r.n}</td><td><b>${escapeHTML(r.keyword)}</b><br>${escapeHTML(r.category)}</td><td>${escapeHTML(r.desc)}${r.metrics ? `<br><i>${escapeHTML(r.metrics)}</i>` : ''}</td><td>${escapeHTML(r.sources)}</td><td style="width:12mm"></td><td style="width:45mm"></td></tr>`).join('')}</tbody></table>`);
        }
        function reviewSummary() {
            const items = Object.keys(CONTENT_META?.items || {});
            const counts = { reviewed: 0, stale: 0, 'old-guide': 0, 'needs-update': 0, 'needs-review': 0 };
            items.forEach(id => { counts[reviewInfo(id).status]++; });
            return { total: items.length, ...counts };
        }

        function findItemByKeyword(kw) {
            if (!kw) return null;
            const q = String(kw).toLowerCase();
            return DB.find(d => d._keywordLower === q)
                || DB.find(d => (d.aliases || []).some(a => a.toLowerCase() === q))
                || DB.find(d => d._keywordLower.includes(q))
                || null;
        }


        // 3. 라우터
