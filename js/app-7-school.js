        // 교직백서 1000 — 앱 동작 코드 7/8: 우리 학교 팩 · 학사일정(.ics) 가져오기 · 오늘 우리 반 · 물어볼 것 노트 · 최근 바뀐 내용
        // 앞 파일(1~6)의 함수(Storage, escapeHTML, parseYMD, ymd 등)를 그대로 씀. 파일 맨 위에서 바로 실행하는 코드는 두지 않음

        // ====================================================
        // 1. 우리 학교 팩: 업무 담당(누구에게 묻나)과 학교 일정을 한 묶음으로 저장·공유
        //    저장 키 school_pack = { name, updatedAt, contacts: [{ duty, who }], events: [{ date, end?, title, src }] }
        // ====================================================
        const PACK_LIMITS = { contacts: 40, events: 400, duty: 40, who: 40, title: 60, name: 60 };
        function sanitizeSchoolPack(p) {
            if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
            const str = (v, n) => typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : '';
            const contacts = (Array.isArray(p.contacts) ? p.contacts : [])
                .map(c => ({ duty: str(c && c.duty, PACK_LIMITS.duty), who: str(c && c.who, PACK_LIMITS.who) }))
                .filter(c => c.duty && c.who).slice(0, PACK_LIMITS.contacts);
            const seen = new Set();
            const events = (Array.isArray(p.events) ? p.events : [])
                .map(e => {
                    const out = { date: e && validBackupDate(e.date) ? e.date : '', title: str(e && e.title, PACK_LIMITS.title), src: e && e.src === 'ics' ? 'ics' : 'pack' };
                    if (out.date && validBackupDate(e.end) && e.end > out.date) out.end = e.end; // 여러 날 이어지는 일정의 마지막 날
                    return out;
                })
                .filter(e => e.date && e.title && !seen.has(`${e.date}|${e.title}`) && seen.add(`${e.date}|${e.title}`))
                .sort((a, b) => a.date.localeCompare(b.date));
            // 넘치면 지난 일정부터 빼고, 그래도 넘치면 먼 일정을 뺌 (가까운 일정이 사라지지 않게)
            const today = ymd(new Date());
            const coming = events.filter(e => (e.end || e.date) >= today).slice(0, PACK_LIMITS.events);
            const past = events.filter(e => (e.end || e.date) < today);
            const kept = [...past.slice(Math.max(0, past.length - (PACK_LIMITS.events - coming.length))), ...coming];
            return { name: str(p.name, PACK_LIMITS.name), updatedAt: validBackupDate(p.updatedAt) ? p.updatedAt : '', contacts, events: kept };
        }
        function getSchoolPack() { return sanitizeSchoolPack(Storage.get('school_pack', null)) || { name: '', updatedAt: '', contacts: [], events: [] }; }
        function saveSchoolPack(pack) {
            const clean = sanitizeSchoolPack({ ...pack, updatedAt: ymd(new Date()) });
            return !!clean && Storage.set('school_pack', clean);
        }
        function eventRange(e) { return e.end ? `${e.date}~${e.end}` : e.date; }
        function eventShort(e) { const f = d => d.slice(5).replace('-', '/'); return e.end ? `${f(e.date)}~${f(e.end)}` : f(e.date); }
        function schoolPackEmpty(p = getSchoolPack()) { return !p.contacts.length && !p.events.length; }

        // 업무 이름의 낱말이 글 안에 있으면 그 담당자를 보여 줌. 예: '학적·전입' → '학적', '전입'
        // '학교·학생·업무'처럼 어디에나 나오는 낱말은 비교에서 뺌 ('학교 행사' 담당이 '학교운영위원회'에 붙지 않게)
        const DUTY_STOPWORDS = ['학교', '학생', '교사', '교원', '교육', '업무', '담당', '관리', '운영', '지도', '활동', '계획', '전체', '기타', '선생님', '학년', '학급', '초등', '초등학교'];
        function schoolContactsFor(text, limit = 2) {
            const hay = String(text || '').replace(/\s+/g, '');
            if (!hay) return [];
            const useful = w => w.length >= 2 && !DUTY_STOPWORDS.includes(w);
            // 반대 방향도 봄: 글의 3글자 이상 낱말이 업무 이름 안에 있으면 맞음 (예: '체험학습 실시' ↔ '현장체험학습')
            const tokens = String(text).split(/[^0-9A-Za-z가-힣]+/).filter(t => t.length >= 3 && useful(t));
            const score = duty => Math.max(0, ...duty.split(/[\s,·/()]+/).filter(useful).map(w => hay.includes(w) ? w.length : Math.max(0, ...tokens.filter(t => w.includes(t)).map(t => t.length))));
            return getSchoolPack().contacts.map(c => ({ c, s: score(c.duty) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, limit).map(x => x.c); // 더 길게 겹치는 담당 먼저
        }
        function schoolContactHTML(text) {
            const list = schoolContactsFor(text);
            if (!list.length) return '';
            return `<p class="mt-1 text-sm text-emerald-900 dark:text-emerald-100"><b><i class="fa-solid fa-school mr-1" aria-hidden="true"></i>우리 학교</b> ${list.map(c => `${escapeHTML(c.duty)} → <b>${escapeHTML(c.who)}</b>`).join(' · ')}</p>`;
        }
        // '물어볼 것에 담기' 버튼: 글과 (찾은) 담당자를 데이터 속성에 실어 보냄
        function askNoteButtonHTML(text, whoHint = '') {
            const who = (schoolContactsFor(`${text} ${whoHint}`)[0] || {}).who || whoHint;
            return `<button type="button" data-act="openAskNoteInput" data-text="${escapeHTML(String(text).slice(0, 200))}" data-who="${escapeHTML(String(who).slice(0, 40))}" class="mt-2 min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-xs font-bold text-emerald-800 dark:text-emerald-200"><i class="fa-regular fa-circle-question mr-1" aria-hidden="true"></i>물어볼 것에 담기</button>`;
        }

        // 홈 '이번 주 할 일'에 들어갈 학교 일정 (오늘부터 13일 안)
        function schoolPackAgendaItems(today) {
            return getSchoolPack().events.map(ev => {
                const until = d => Math.round((parseYMD(d) - today) / 86400000);
                const start = until(ev.date), last = ev.end ? until(ev.end) : start;
                if (last < 0 || start > 13) return null;
                const days = Math.max(0, start); // 이미 시작해 이어지는 일정은 '진행 중'
                return { type: 'event', pack: true, title: ev.title, days, when: start < 0 ? (last === 0 ? '오늘까지' : `진행 중 · ${eventShort({ date: ev.end })}까지`) : days === 0 ? '오늘' : `D-${days}` };
            }).filter(Boolean).sort((a, b) => a.days - b.days);
        }

        // 공유 링크: #view=mybox&param=pack:<base64>
        function schoolPackLink(pack = getSchoolPack()) {
            const code = encodeSharePayload({ type: 'pack', v: 1, name: pack.name, contacts: pack.contacts, events: pack.events });
            return code ? `${location.href.split('#')[0]}#view=mybox&param=${encodeURIComponent('pack:' + code)}` : '';
        }
        function copySchoolPackLink() {
            const pack = getSchoolPack();
            if (schoolPackEmpty(pack)) { showToast('먼저 업무 담당이나 학교 일정을 넣어 주세요.', 'error'); return; }
            const url = schoolPackLink(pack);
            if (!url) { showToast('링크를 만들지 못했어요.', 'error'); return; }
            if (url.length > 15000) { showToast('일정이 많아 링크가 너무 길어요. [파일로 저장]으로 보내 주세요.', 'error'); return; }
            copyText(url, `우리 학교 팩 링크를 복사했어요. 업무 담당 ${pack.contacts.length}개 · 일정 ${pack.events.length}개`);
        }
        function exportSchoolPackFile() {
            const pack = getSchoolPack();
            if (schoolPackEmpty(pack)) { showToast('먼저 업무 담당이나 학교 일정을 넣어 주세요.', 'error'); return; }
            downloadFile(`우리학교팩_${(pack.name || '학교').replace(/[\\/:*?"<>|]/g, '')}_${ymd(new Date())}.json`, JSON.stringify({ type: 'pack', v: 1, ...pack }, null, 2), 'application/json');
            showToast('우리 학교 팩 파일을 내려받았어요.');
        }
        function importSchoolPackFile(input) {
            const file = input && input.files && input.files[0]; if (!file) return;
            if (file.size > 2 * 1024 * 1024) { showToast('파일이 너무 커요 (2MB 이하).', 'error'); input.value = ''; return; }
            const reader = new FileReader();
            reader.onload = () => {
                input.value = '';
                let data = null; try { data = JSON.parse(String(reader.result || '')); } catch (_) {}
                const pack = data && data.type === 'pack' ? sanitizeSchoolPack(data) : null;
                if (!pack || schoolPackEmpty(pack)) { showToast('우리 학교 팩 파일이 아니거나 내용이 비어 있어요.', 'error'); return; }
                openSchoolPackPreview(pack);
            };
            reader.readAsText(file);
        }
        // 받은 팩 미리 보기 → 합치기 또는 바꾸기
        let pendingSchoolPack = null;
        function openSchoolPackPreview(pack) {
            const m = document.getElementById('setup-wizard-modal'); const c = document.getElementById('setup-wizard-content'); if (!m || !c) return;
            pendingSchoolPack = pack;
            const mine = getSchoolPack();
            const upcoming = pack.events.filter(e => (e.end || e.date) >= ymd(new Date())).slice(0, 6);
            c.innerHTML = `
                <div class="space-y-4">
                    <div class="flex items-start justify-between gap-3">
                        <div><span class="ui-chip bg-emerald-50 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200">받은 우리 학교 팩</span>
                        <h3 id="setup-wizard-title" class="mt-2 text-xl font-black text-slate-900 dark:text-white">${escapeHTML(pack.name || '이름 없는 팩')}</h3>
                        <p class="text-xs text-slate-600 dark:text-slate-300 mt-1">업무 담당 ${pack.contacts.length}개 · 학교 일정 ${pack.events.length}개${pack.updatedAt ? ` · ${escapeHTML(pack.updatedAt)} 기준` : ''}</p></div>
                        <button type="button" data-act="closeSetupWizard" aria-label="닫기" class="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    ${pack.contacts.length ? `<div class="p-3 rounded-xl border border-slate-200 dark:border-slate-700"><p class="text-sm font-bold text-slate-900 dark:text-white mb-1">누구에게 묻나</p><ul class="text-xs text-slate-700 dark:text-slate-200 space-y-0.5 max-h-40 overflow-y-auto">${pack.contacts.map(ct => `<li>${escapeHTML(ct.duty)} → <b>${escapeHTML(ct.who)}</b></li>`).join('')}</ul></div>` : ''}
                    ${upcoming.length ? `<div class="p-3 rounded-xl border border-slate-200 dark:border-slate-700"><p class="text-sm font-bold text-slate-900 dark:text-white mb-1">다가오는 일정</p><ul class="text-xs text-slate-700 dark:text-slate-200 space-y-0.5">${upcoming.map(e => `<li>${escapeHTML(eventRange(e))} ${escapeHTML(e.title)}</li>`).join('')}</ul></div>` : ''}
                    <p class="text-xs text-slate-600 dark:text-slate-300">믿을 수 있는 사람(같은 학교 선생님)에게서 받은 팩만 가져오세요. 이 기기에만 저장돼요.</p>
                    <div class="flex flex-wrap justify-end gap-2">
                        <button type="button" data-act="closeSetupWizard" class="ui-btn">닫기</button>
                        ${schoolPackEmpty(mine) ? '' : `<button type="button" data-act="applyPendingSchoolPack" data-arg="replace" class="ui-btn">내 팩을 이걸로 바꾸기</button>`}
                        <button type="button" data-act="applyPendingSchoolPack" data-arg="merge" class="ui-btn-primary">${schoolPackEmpty(mine) ? '가져오기' : '내 팩에 합치기'}</button>
                    </div>
                </div>`;
            m.classList.remove('hidden');
        }
        function applyPendingSchoolPack(mode) {
            const pack = pendingSchoolPack; if (!pack) return;
            const mine = getSchoolPack();
            const next = mode === 'replace' || schoolPackEmpty(mine) ? pack : {
                name: mine.name || pack.name,
                contacts: [...mine.contacts, ...pack.contacts.filter(c => !mine.contacts.some(x => x.duty === c.duty))],
                events: [...mine.events, ...pack.events]
            };
            if (!saveSchoolPack(next)) return;
            pendingSchoolPack = null;
            closeSetupWizard();
            showToast('우리 학교 팩을 저장했어요. 홈의 이번 주 할 일과 업무 풀이에 나타나요.', 'success');
            if (router.current === 'mybox' || router.current === 'home') router.render();
        }
        // 링크로 들어왔을 때 (renderMyBox 앞에서 호출)
        function handleSchoolPackParam() {
            if (!router.param || !String(router.param).startsWith('pack:')) return;
            const raw = String(router.param);
            router.param = null;
            try { history.replaceState(null, '', buildHash('mybox', null)); } catch (_) {}
            let data = null;
            try {
                const bin = atob(raw.slice(5).trim());
                const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                data = JSON.parse(new TextDecoder().decode(bytes));
            } catch (_) {}
            const pack = data && data.type === 'pack' ? sanitizeSchoolPack(data) : null;
            if (pack && !schoolPackEmpty(pack)) setTimeout(() => openSchoolPackPreview(pack), 0);
            else showToast('우리 학교 팩 링크를 읽지 못했어요. 링크가 잘리지 않았는지 확인해 주세요.', 'error');
        }

        // 팩 편집: 한 줄에 하나씩 적는 방식 ('업무 = 담당', 'YYYY-MM-DD 일정')
        function openSchoolPackEditor() {
            const m = document.getElementById('setup-wizard-modal'); const c = document.getElementById('setup-wizard-content'); if (!m || !c) return;
            const p = getSchoolPack();
            const f = 'mt-1 w-full p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100';
            c.innerHTML = `
                <div class="space-y-4">
                    <div class="flex items-start justify-between gap-3">
                        <div><h3 id="setup-wizard-title" class="text-xl font-black text-slate-900 dark:text-white">우리 학교 팩 고치기</h3>
                        <p class="text-xs text-slate-600 dark:text-slate-300 mt-1">한 줄에 하나씩 적어요. 같은 학교 선생님과 링크로 나눠 쓸 수 있어요.</p></div>
                        <button type="button" data-act="closeSetupWizard" aria-label="닫기" class="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <label class="block text-xs font-bold text-slate-700 dark:text-slate-200">팩 이름<input id="sp-name" maxlength="60" value="${escapeHTML(p.name || getSettings().schoolName || '')}" placeholder="예: 햇살초 2027학년도" class="${f}"></label>
                    <label class="block text-xs font-bold text-slate-700 dark:text-slate-200">누구에게 묻나 (업무 = 담당)
                        <textarea id="sp-contacts" rows="6" class="${f} font-mono" placeholder="학적·전입·전출 = 교무부 김OO 선생님&#10;방과후·돌봄 = 방과후 담당 이OO&#10;급식·알레르기 = 영양교사&#10;학교폭력 = 생활교육부장">${escapeHTML(p.contacts.map(ct => `${ct.duty} = ${ct.who}`).join('\n'))}</textarea></label>
                    <p class="text-[11px] text-amber-800 dark:text-amber-300"><i class="fa-solid fa-triangle-exclamation mr-1" aria-hidden="true"></i>이름·부서 정도만 적고 전화번호 같은 개인 연락처는 넣지 마세요. 링크를 받은 사람은 그대로 볼 수 있어요.</p>
                    <label class="block text-xs font-bold text-slate-700 dark:text-slate-200">학교 일정 (날짜 일정 · 여러 날이면 시작~끝)
                        <textarea id="sp-events" rows="6" class="${f} font-mono" placeholder="2027-03-02 입학식·시업식&#10;2027-04-12~2027-04-16 학부모 상담주간&#10;2027-05-20 현장체험학습">${escapeHTML(p.events.map(e => `${eventRange(e)} ${e.title}`).join('\n'))}</textarea></label>
                    <p class="text-[11px] text-slate-500 dark:text-slate-400">학교 달력(.ics) 파일이 있으면 교직함의 [학사일정 파일 가져오기]로 한 번에 넣을 수 있어요.</p>
                    <div class="flex justify-end gap-2"><button type="button" data-act="closeSetupWizard" class="ui-btn">취소</button><button type="button" data-act="saveSchoolPackEditor" class="ui-btn-primary">저장</button></div>
                </div>`;
            m.classList.remove('hidden');
            document.getElementById('sp-contacts')?.focus();
        }
        function parsePackContacts(text) {
            return String(text || '').split('\n').map(line => {
                const i = line.search(/=|→|:/); if (i < 0) return null;
                return { duty: line.slice(0, i).trim(), who: line.slice(i + 1).replace(/^>/, '').trim() };
            }).filter(c => c && c.duty && c.who);
        }
        function parsePackEvents(text) {
            const bad = [];
            const list = String(text || '').split('\n').map(line => line.trim()).filter(Boolean).map(line => {
                const m = line.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?(?:\s*[~∼～]\s*(?:(\d{4})[-./])?(\d{1,2})[-./](\d{1,2})\.?)?\s+(.+)$/);
                const date = m ? `${m[1]}-${pad2(m[2])}-${pad2(m[3])}` : '';
                const end = m && m[5] ? `${m[4] || m[1]}-${pad2(m[5])}-${pad2(m[6])}` : '';
                if (!m || isNaN(parseYMD(date)) || (end && (isNaN(parseYMD(end)) || end < date))) { bad.push(line); return null; }
                return { date, title: m[7].trim(), src: 'pack', ...(end > date ? { end } : {}) };
            }).filter(Boolean);
            return { list, bad };
        }
        function saveSchoolPackEditor() {
            const contacts = parsePackContacts(document.getElementById('sp-contacts')?.value);
            const { list, bad } = parsePackEvents(document.getElementById('sp-events')?.value);
            if (bad.length) { showToast(`날짜를 읽지 못한 줄이 있어요: '${bad[0].slice(0, 30)}' (예: 2027-03-02 입학식)`, 'error'); return; }
            // 편집 칸에는 .ics에서 가져온 일정도 함께 보이므로 칸에 남은 줄이 곧 전체 일정 (지운 줄은 삭제)
            const old = getSchoolPack();
            const events = list.map(e => old.events.some(o => o.src === 'ics' && o.date === e.date && o.title === e.title) ? { ...e, src: 'ics' } : e);
            if (!saveSchoolPack({ name: document.getElementById('sp-name')?.value || '', contacts, events })) return;
            closeSetupWizard();
            const kept = getSchoolPack(); // 개수 제한으로 빠진 것이 있으면 실제 저장된 수를 알려 줌
            showToast(`저장했어요. 업무 담당 ${kept.contacts.length}개 · 일정 ${kept.events.length}개${kept.events.length < events.length || kept.contacts.length < contacts.length ? ' (겹치거나 한도를 넘은 것은 빠졌어요)' : ''}`, 'success');
            if (router.current === 'mybox' || router.current === 'home') router.render();
        }
        function clearSchoolPack() {
            if (schoolPackEmpty() || !confirm('우리 학교 팩(업무 담당·학교 일정)을 이 기기에서 지울까요?')) return;
            if (Storage.set('school_pack', { name: '', updatedAt: '', contacts: [], events: [] })) { showToast('우리 학교 팩을 지웠어요.'); router.render(); }
        }

        // ====================================================
        // 2. 학사일정 .ics 가져오기 (나이스·구글·네이버 캘린더 내보내기 파일)
        // ====================================================
        function icsDate(val) {
            const m = String(val).match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/); if (!m) return null;
            const d = m[7] ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : parseYMD(`${m[1]}-${m[2]}-${m[3]}`); // UTC 시각은 이 기기 시간대 날짜로
            if (isNaN(d)) return null;
            return { ymd: ymd(d), allDay: !m[4], midnight: m[7] ? d.getHours() + d.getMinutes() === 0 : m[4] === '00' && m[5] === '00' };
        }
        function addDays(s, n) { const d = parseYMD(s); d.setDate(d.getDate() + n); return ymd(d); }
        // 반복 규칙(매일·매주·매월·매년)을 날짜 목록으로. 다 풀 수 없는 규칙이면 null
        const ICS_WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
        function expandRRule(start, rule) {
            const r = Object.fromEntries(rule.split(';').map(x => x.split('=')).filter(x => x.length === 2).map(([k, v]) => [k.toUpperCase(), v.toUpperCase()]));
            if (Object.keys(r).some(k => !['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH', 'WKST'].includes(k))) return null;
            const every = Math.max(1, Number(r.INTERVAL) || 1), count = Number(r.COUNT) || Infinity;
            const s = parseYMD(start), cap = new Date(new Date().getFullYear() + 2, 1, 28); // 다음 학년도 말까지만
            const until = r.UNTIL ? parseYMD((icsDate(r.UNTIL) || {}).ymd || '') : cap;
            const last = isNaN(until) || until > cap ? cap : until;
            const byday = r.BYDAY ? r.BYDAY.split(',').map(x => x.match(/^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/)) : [];
            if (byday.some(x => !x)) return null;
            const days = byday.map(x => ICS_WEEKDAYS.indexOf(x[2]));
            const monthDay = r.BYMONTHDAY ? Number(r.BYMONTHDAY) : s.getDate();
            if (r.FREQ === 'MONTHLY' ? (r.BYMONTH || !Number.isInteger(monthDay) || monthDay < 1 || byday.length > 1 || (byday.length && (!byday[0][1] || r.BYMONTHDAY))) : byday.some(x => x[1])) return null;
            if (r.FREQ === 'YEARLY' && (byday.length || (r.BYMONTH && Number(r.BYMONTH) !== s.getMonth() + 1) || monthDay !== s.getDate())) return null;
            if (['DAILY', 'WEEKLY'].includes(r.FREQ) && (r.BYMONTH || r.BYMONTHDAY)) return null;
            const out = [start]; // 첫 날짜는 규칙과 상관없이 항상 들어감 (횟수에도 포함)
            const push = d => { if (d > s && d <= last && out.length < count) out.push(ymd(d)); };
            for (let i = 0; i < 1000 && out.length < Math.min(count, 800); i++) {
                let edge;
                if (r.FREQ === 'DAILY') { edge = new Date(s.getFullYear(), s.getMonth(), s.getDate() + i * every); if (!days.length || days.includes(edge.getDay())) push(edge); }
                else if (r.FREQ === 'WEEKLY') {
                    const wk = r.WKST === 'SU' ? 0 : 1, back = (s.getDay() - wk + 7) % 7;
                    edge = new Date(s.getFullYear(), s.getMonth(), s.getDate() - back + i * every * 7);
                    (days.length ? days : [s.getDay()]).map(d => (d - wk + 7) % 7).sort((a, b) => a - b).forEach(o => push(new Date(edge.getFullYear(), edge.getMonth(), edge.getDate() + o)));
                } else if (r.FREQ === 'MONTHLY') {
                    edge = new Date(s.getFullYear(), s.getMonth() + i * every, 1);
                    if (byday.length) {
                        const nth = Number(byday[0][1]); let d;
                        if (nth > 0) d = new Date(edge.getFullYear(), edge.getMonth(), 1 + (days[0] - edge.getDay() + 7) % 7 + (nth - 1) * 7);
                        else { const e = new Date(edge.getFullYear(), edge.getMonth() + 1, 0); d = new Date(e.getFullYear(), e.getMonth(), e.getDate() - (e.getDay() - days[0] + 7) % 7 + (nth + 1) * 7); }
                        if (d.getMonth() === edge.getMonth()) push(d);
                    } else { const d = new Date(edge.getFullYear(), edge.getMonth(), monthDay); if (d.getMonth() === edge.getMonth()) push(d); }
                } else if (r.FREQ === 'YEARLY') { edge = new Date(s.getFullYear() + i * every, 0, 1); const d = new Date(edge.getFullYear(), s.getMonth(), s.getDate()); if (d.getMonth() === s.getMonth()) push(d); }
                else return null;
                if (edge > last) break;
            }
            return out;
        }
        // 여러 날 일정(DTEND·DURATION), 반복(RRULE), 빠지는 날(EXDATE), 따로 옮긴 회차(RECURRENCE-ID), 취소된 일정을 처리
        function parseICS(text) {
            const lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
            const items = []; let cur = null, depth = 0, skipped = 0;
            const unescape = v => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
            for (const line of lines) {
                if (line === 'BEGIN:VEVENT') { cur = { ex: [] }; depth = 0; continue; }
                if (line === 'END:VEVENT') { if (cur && cur.start && (cur.title || cur.cancelled)) items.push(cur); cur = null; continue; }
                if (!cur) continue;
                if (line.startsWith('BEGIN:')) { depth++; continue; } // 알림(VALARM) 등 안쪽 묶음은 건너뜀
                if (line.startsWith('END:')) { depth--; continue; }
                if (depth) continue;
                const i = line.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/); if (i < 0) continue;
                const name = line.slice(0, i).split(';')[0].toUpperCase(), val = line.slice(i + 1).trim();
                if (name === 'DTSTART') cur.start = icsDate(val);
                else if (name === 'DTEND') cur.dtend = icsDate(val);
                else if (name === 'DURATION') cur.days = val.match(/^P(?:(\d+)W)?(?:(\d+)D)?/);
                else if (name === 'SUMMARY') cur.title = unescape(val);
                else if (name === 'RRULE') cur.rule = val;
                else if (name === 'EXDATE') cur.ex.push(...val.split(',').map(v => (icsDate(v) || {}).ymd));
                else if (name === 'UID') cur.uid = val;
                else if (name === 'RECURRENCE-ID') cur.moved = (icsDate(val) || {}).ymd;
                else if (name === 'STATUS') cur.cancelled = val.toUpperCase() === 'CANCELLED';
            }
            const events = [];
            for (const it of items) {
                if (it.cancelled || !it.title) continue;
                let span = 0; // 첫날 뒤로 더 이어지는 날 수
                if (it.dtend) { span = Math.round((parseYMD(it.dtend.ymd) - parseYMD(it.start.ymd)) / 86400000); if (it.dtend.allDay || it.dtend.midnight) span -= 1; } // 종일 일정의 끝 날짜는 '다음 날'로 적힘
                else if (it.days) span = (Number(it.days[1]) || 0) * 7 + (Number(it.days[2]) || 0) - 1;
                let dates = [it.start.ymd];
                if (it.rule) { const all = expandRRule(it.start.ymd, it.rule); if (all) dates = all; else skipped++; }
                const moved = it.uid && !it.moved ? items.filter(x => x.uid === it.uid && x.moved).map(x => x.moved) : [];
                dates.filter(d => !it.ex.includes(d) && !moved.includes(d)).forEach(d => events.push({ date: d, title: it.title.slice(0, PACK_LIMITS.title), src: 'ics', ...(span > 0 ? { end: addDays(d, span) } : {}) }));
            }
            return { events, skipped };
        }
        function importSchoolICS(input) {
            const file = input && input.files && input.files[0]; if (!file) return;
            if (file.size > 3 * 1024 * 1024) { showToast('파일이 너무 커요 (3MB 이하).', 'error'); input.value = ''; return; }
            const reader = new FileReader();
            reader.onload = () => {
                input.value = '';
                const { events: found, skipped } = parseICS(String(reader.result || ''));
                if (!found.length) { showToast('일정을 찾지 못했어요. 달력 앱에서 내보낸 .ics 파일인지 확인해 주세요.', 'error'); return; }
                const p = getSchoolPack();
                const merged = sanitizeSchoolPack({ ...p, events: [...p.events, ...found] });
                if (!merged || !saveSchoolPack(merged)) return;
                const had = new Set(p.events.map(e => `${e.date}|${e.title}`));
                const added = merged.events.filter(e => !had.has(`${e.date}|${e.title}`)).length;
                const note = skipped ? ` 반복 규칙이 복잡한 일정 ${skipped}개는 첫 날짜만 넣었어요.` : '';
                showToast((added > 0 ? `학교 일정 ${added}개를 넣었어요. 2주 안 일정은 홈 '이번 주 할 일'에 보여요.` : '새로 넣을 일정이 없어요 (이미 있는 일정).') + note, added > 0 ? 'success' : 'info');
                if (router.current === 'mybox') router.render();
            };
            reader.readAsText(file);
        }

        function schoolPackCardHTML(card) {
            const p = getSchoolPack();
            const today = ymd(new Date());
            const coming = p.events.filter(e => (e.end || e.date) >= today), upcoming = coming.slice(0, 5), later = coming.slice(5);
            const row = e => `<li class="flex gap-2"><span class="shrink-0 font-bold tabular-nums text-indigo-700 dark:text-indigo-300">${escapeHTML(eventShort(e))}</span><span class="text-slate-700 dark:text-slate-200">${escapeHTML(e.title)}</span></li>`;
            const btn = 'min-h-[40px] px-3 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 inline-flex items-center gap-1 cursor-pointer';
            return `
                    <div id="school-pack-card" class="${card}">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-solid fa-people-roof text-emerald-600"></i> 우리 학교 팩 <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">누구에게 묻나 · 학교 일정</span></h3>
                            ${schoolPackEmpty(p) ? '' : `<span class="text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-200">${escapeHTML(p.name || '우리 학교')} · 담당 ${p.contacts.length} · 일정 ${p.events.length}</span>`}
                        </div>
                        <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">학교 업무분장(누가 무엇을 맡는지)과 학사일정을 넣어 두면, 업무 풀이·용어 창의 <b>누구에게 물어볼까요?</b>에 우리 학교 담당자가 함께 보이고, 2주 안 일정은 홈 <b>이번 주 할 일</b>에 들어가요. 한 분이 만들어 링크로 나누면 모두 같은 내용을 씁니다.</p>
                        ${p.contacts.length ? `<details class="rounded-xl border border-slate-200 dark:border-slate-700 p-3"><summary class="text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">누구에게 묻나 ${p.contacts.length}개</summary><ul class="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-700 dark:text-slate-200">${p.contacts.map(ct => `<li>${escapeHTML(ct.duty)} → <b>${escapeHTML(ct.who)}</b></li>`).join('')}</ul></details>` : ''}
                        ${upcoming.length ? `<ul class="space-y-1 text-xs">${upcoming.map(row).join('')}</ul>` : ''}
                        ${later.length ? `<details class="rounded-xl border border-slate-200 dark:border-slate-700 p-3"><summary class="text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">다음 일정 ${later.length}개 더 보기</summary><ul class="mt-2 space-y-1 text-xs max-h-72 overflow-y-auto" tabindex="0" aria-label="다음 학교 일정">${later.map(row).join('')}</ul></details>` : ''}
                        <div class="flex flex-wrap gap-2">
                            <button type="button" data-act="openSchoolPackEditor" class="${btn} !bg-emerald-700 !text-white hover:!bg-emerald-800"><i class="fa-solid fa-pen" aria-hidden="true"></i>${schoolPackEmpty(p) ? '만들기' : '고치기'}</button>
                            <label class="${btn}"><i class="fa-regular fa-calendar-plus" aria-hidden="true"></i>학사일정 파일(.ics) 가져오기<input type="file" accept=".ics,text/calendar" class="sr-only" data-on-change="importSchoolICS(this)"></label>
                            <button type="button" data-act="copySchoolPackLink" class="${btn}"><i class="fa-solid fa-link" aria-hidden="true"></i>링크 복사</button>
                            <button type="button" data-act="exportSchoolPackFile" class="${btn}"><i class="fa-solid fa-download" aria-hidden="true"></i>파일로 저장</button>
                            <label class="${btn}"><i class="fa-solid fa-upload" aria-hidden="true"></i>받은 파일 열기<input type="file" accept=".json,application/json" class="sr-only" data-on-change="importSchoolPackFile(this)"></label>
                            ${schoolPackEmpty(p) ? '' : `<button type="button" data-act="clearSchoolPack" class="${btn} !text-rose-700 dark:!text-rose-300">지우기</button>`}
                        </div>
                    </div>`;
        }

        // ====================================================
        // 3. 물어볼 것 노트: 처음 하는 업무에서 생긴 질문을 모아 두고, 담당자에게 한 번에 묻기
        //    저장 키 ask_notes = [{ id, text, who, done, at }]
        // ====================================================
        function getAskNotes() {
            const list = Storage.get('ask_notes', []);
            return (Array.isArray(list) ? list : []).filter(n => n && typeof n.text === 'string' && n.text.trim()).slice(0, 100);
        }
        // 이 노트는 기본 잠금 대상이 아니므로(넓게 잠그기를 켜야 잠김) 명단에 있는 학생 이름(3글자 이상)은 가려서 저장. 2글자 이름은 다른 낱말과 겹칠 수 있어 가리지 않음
        function maskStudentNames(text) {
            return getClassNames().filter(n => n.length >= 3).sort((a, b) => b.length - a.length).reduce((t, n) => t.split(n).join('○○'), text);
        }
        function addAskNote(text, who = '') {
            text = String(text || '').trim().slice(0, 200); who = String(who || '').trim().slice(0, 40);
            if (!text) { showToast('물어볼 내용을 적어 주세요.', 'error'); return false; }
            const masked = maskStudentNames(text), named = masked !== text; text = masked;
            const list = getAskNotes();
            if (list.some(n => !n.done && n.text === text)) { showToast('이미 담아 둔 질문이에요.', 'info'); return false; }
            if (list.length >= 100) { showToast('질문은 100개까지 담을 수 있어요. 다 물어본 것을 지워 주세요.', 'error'); return false; }
            list.unshift({ id: 'q' + Date.now().toString(36), text, who, done: false, at: ymd(new Date()) });
            if (!Storage.set('ask_notes', list)) return false;
            showToast(named ? '학생 이름은 ○○으로 바꿔서 담았어요.' : '물어볼 것에 담았어요. 나의 교직함에서 모아 볼 수 있어요.', 'success');
            return true;
        }
        // 누르면 질문 칸이 열림: 용어 이름만 남지 않도록 궁금한 점을 한 줄 적게 함 (비워 두면 이름만 저장)
        function openAskNoteInput() {
            const topic = this.dataset.text, who = this.dataset.who;
            const form = document.createElement('form');
            form.className = 'mt-2 flex flex-wrap gap-2';
            form.dataset.onSubmit = 'event.preventDefault(); saveAskNoteInput(this)';
            form.dataset.text = topic; form.dataset.who = who;
            form.innerHTML = `<label class="w-full text-xs font-bold text-emerald-900 dark:text-emerald-100">${escapeHTML(topic)}에서 무엇이 궁금한가요?<input maxlength="120" enterkeyhint="done" placeholder="예: 신청은 언제까지 하나요?" class="mt-1 w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-sm font-normal text-slate-800 dark:text-slate-100"></label><button type="submit" class="ui-btn-primary min-h-[44px]">담기</button>`;
            this.replaceWith(form);
            form.querySelector('input').focus();
        }
        function saveAskNoteInput(form) {
            const q = form.querySelector('input').value.trim();
            if (!addAskNote(q ? `${form.dataset.text}: ${q}` : form.dataset.text, form.dataset.who)) return;
            const done = document.createElement('p');
            done.className = 'mt-2 text-xs font-bold text-emerald-800 dark:text-emerald-200'; done.tabIndex = -1;
            done.innerHTML = '<i class="fa-solid fa-check mr-1" aria-hidden="true"></i>물어볼 것에 담았어요';
            form.replaceWith(done); done.focus();
        }
        function addAskNoteFromForm() {
            const t = document.getElementById('ask-note-text'), w = document.getElementById('ask-note-who');
            if (addAskNote(t?.value, w?.value)) router.render();
        }
        function toggleAskNote(id) {
            const list = getAskNotes(); const n = list.find(x => x.id === id); if (!n) return;
            n.done = !n.done;
            if (Storage.set('ask_notes', list)) router.render();
        }
        function removeAskNote(id) {
            const list = getAskNotes().filter(x => x.id !== id);
            if (Storage.set('ask_notes', list)) router.render();
        }
        function clearDoneAskNotes() {
            const list = getAskNotes(); const left = list.filter(x => !x.done);
            if (left.length === list.length) { showToast('다 물어본 질문이 없어요.'); return; }
            if (Storage.set('ask_notes', left)) { showToast(`${list.length - left.length}개를 지웠어요.`); router.render(); }
        }
        // 담당자별로 묶어 메신저에 붙여 넣기 좋은 글로 복사
        function copyAskNotes() {
            const open = getAskNotes().filter(n => !n.done);
            if (!open.length) { showToast('아직 물어볼 것이 없어요.'); return; }
            const groups = {};
            open.forEach(n => { (groups[n.who || '담당자 미정'] = groups[n.who || '담당자 미정'] || []).push(n.text); });
            const text = Object.entries(groups).map(([who, items]) => `[${who}]\n${items.map((t, i) => `${i + 1}. ${t}`).join('\n')}`).join('\n\n');
            copyText(text, `물어볼 것 ${open.length}개를 담당자별로 묶어 복사했어요.`);
        }
        function askNotesCardHTML(card) {
            const list = getAskNotes(); const open = list.filter(n => !n.done);
            const f = 'min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100';
            const whoOptions = [...new Set(getSchoolPack().contacts.map(c => c.who))];
            return `
                    <div id="ask-notes-card" class="${card}">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-regular fa-circle-question text-blue-600"></i> 물어볼 것 노트 <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">남은 질문 ${open.length}개</span></h3>
                            <div class="flex flex-wrap gap-2">
                                <button type="button" data-act="copyAskNotes" class="min-h-[40px] px-3 rounded-xl text-xs font-bold bg-blue-50 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200"><i class="fa-regular fa-copy mr-1" aria-hidden="true"></i>담당자별로 복사</button>
                                ${list.length > open.length ? `<button type="button" data-act="clearDoneAskNotes" class="min-h-[40px] px-3 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">다 물어본 것 지우기</button>` : ''}
                            </div>
                        </div>
                        <p class="text-xs text-slate-600 dark:text-slate-300">처음 하는 일에서 생긴 질문을 모아 두었다가 한 번에 물어보세요. 업무 풀이·용어 창의 <b>물어볼 것에 담기</b>로도 넣을 수 있어요. <b>학생 이름이나 개인정보는 적지 마세요.</b> ${Vault.wide ? '이 노트는 개인 기록 잠금으로 보호돼요.' : '이 노트는 잠기지 않아요. 백업·보안의 개인 기록 잠금에서 함께 잠글 수 있어요.'}</p>
                        ${Vault.namesLocked() ? namesLockHTML('물어볼 것 노트가') : ''}
                        <form class="${Vault.namesLocked() ? 'hidden' : 'grid'} grid-cols-1 sm:grid-cols-[1fr_12rem_auto] gap-2" data-on-submit="event.preventDefault(); addAskNoteFromForm()">
                            <label class="sr-only" for="ask-note-text">물어볼 내용</label><input id="ask-note-text" maxlength="200" placeholder="예: 현장체험학습 보고서는 언제까지 내나요?" class="${f}">
                            <label class="sr-only" for="ask-note-who">누구에게</label><input id="ask-note-who" maxlength="40" list="ask-note-who-list" placeholder="누구에게 (선택)" class="${f}">
                            <datalist id="ask-note-who-list">${whoOptions.map(w => `<option value="${escapeHTML(w)}"></option>`).join('')}</datalist>
                            <button type="submit" class="ui-btn-primary min-h-[44px]">담기</button>
                        </form>
                        ${list.length ? `<ul class="space-y-1.5">${list.map(n => `
                            <li class="flex items-center gap-3 min-h-[44px] px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700 ${n.done ? 'bg-slate-50 dark:bg-slate-900/50' : 'bg-white dark:bg-slate-800'}">
                                <input type="checkbox" id="an-${escapeHTML(n.id)}" ${n.done ? 'checked' : ''} data-act="toggleAskNote" data-arg="${escapeHTML(n.id)}" class="w-5 h-5 shrink-0 accent-blue-600 cursor-pointer">
                                <label for="an-${escapeHTML(n.id)}" class="flex-1 min-w-0 text-sm cursor-pointer ${n.done ? 'line-through text-slate-400 dark:text-slate-500' : 'text-slate-800 dark:text-slate-100 font-semibold'}">${escapeHTML(n.text)}${n.who ? ` <span class="text-xs font-bold text-blue-700 dark:text-blue-300">→ ${escapeHTML(n.who)}</span>` : ''}</label>
                                <button type="button" data-act="removeAskNote" data-arg="${escapeHTML(n.id)}" aria-label="질문 지우기: ${escapeHTML(n.text.slice(0, 30))}" class="shrink-0 w-10 h-10 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
                            </li>`).join('')}</ul>` : ''}
                    </div>`;
        }

        // ====================================================
        // 4. 오늘 우리 반: 전자칠판 한 화면 (날짜·지금 교시·오늘 시간표·타이머·칠판 메모)
        // ====================================================
        function presentTodayHTML() {
            const d = new Date(); const dow = d.getDay();
            const tt = getTimetable();
            const off = schoolDayOff(d);
            const row = dow >= 1 && dow <= 5 ? (tt.grid[dow - 1] || []) : [];
            const periods = tt.periods.map((p, i) => ({ i, start: p.start, end: p.end, subj: row[i] || '' })).filter(p => p.start && p.end && toMin(p.end) > toMin(p.start));
            const note = getSettings().presentNote || '1. 교과서와 필기도구 준비하기\n2. 오늘의 활동 확인하기';
            const s = getSettings();
            return `<div class="w-[min(96vw,1280px)] grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-4 sm:gap-6 text-left mt-14 sm:mt-10 max-h-[calc(100vh-6rem)] overflow-y-auto">
                    <div class="space-y-4">
                        <div class="p-5 rounded-3xl bg-white/10">
                            <p class="text-lg sm:text-2xl font-bold text-slate-300">${escapeHTML(s.className || '우리 반')} · ${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAYS[dow]}요일</p>
                            <div class="now-clock font-black tabular-nums leading-none mt-2" style="font-size:min(16vw,18vh)">--:--</div>
                            <p class="now-status-title font-extrabold mt-3 text-amber-300" style="font-size:min(7vw,6vh)">-</p>
                            <p class="now-status-sub text-slate-300 text-lg sm:text-xl mt-1">-</p>
                            <div class="bg-white/15 h-2.5 rounded-full overflow-hidden mt-4"><div class="now-status-bar bg-blue-400 h-full transition-all" style="width:0%"></div></div>
                        </div>
                        <div class="p-5 rounded-3xl bg-white/10">
                            <p class="text-sm font-bold text-slate-300 mb-2">오늘 시간표</p>
                            ${off ? `<p class="text-slate-200 text-lg">${escapeHTML(off.title)} · 수업이 없는 날이에요.</p>` : periods.length ? `<ol class="grid grid-cols-2 sm:grid-cols-3 gap-2">${periods.map(p => `<li class="today-period px-3 py-2 rounded-xl bg-white/5 border-2 border-transparent" data-start="${toMin(p.start)}" data-end="${toMin(p.end)}"><span class="block text-xs text-slate-200 tabular-nums">${p.i + 1}교시 · ${escapeHTML(p.start)}</span><b class="block text-lg sm:text-xl truncate">${escapeHTML(p.subj || '—')}</b></li>`).join('')}</ol>`
                                : `<p class="text-slate-300">시간표를 넣으면 오늘 수업이 여기에 보여요.</p><button type="button" data-nav="timetable" class="mt-3 min-h-[40px] px-4 rounded-xl bg-white/15 hover:bg-white/25 font-bold">시간표 넣기</button>`}
                        </div>
                    </div>
                    <div class="space-y-4">
                        <div class="p-5 rounded-3xl bg-white/10 flex flex-wrap items-center gap-3">
                            <span class="timer-display-text font-black tabular-nums leading-none text-5xl sm:text-6xl">00:00</span>
                            <div class="flex flex-wrap gap-2">
                                ${[[60, '1분'], [180, '3분'], [300, '5분'], [600, '10분']].map(([sec, lbl]) => `<button type="button" data-act="setTimerPreset" data-arg-num="${sec}" class="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 font-bold">${lbl}</button>`).join('')}
                                <button type="button" data-act="toggleTimer" class="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 font-bold"><span class="timer-toggle-label">시작</span></button>
                                <button type="button" data-act="resetTimer" class="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/20 font-bold">리셋</button>
                            </div>
                        </div>
                        <div class="p-5 rounded-3xl bg-white/10">
                            <label for="present-memo-input" class="block text-sm font-bold text-amber-300 mb-2"><i class="fa-solid fa-chalkboard mr-1" aria-hidden="true"></i>오늘의 안내 (눌러서 고치기)</label>
                            <textarea id="present-memo-input" data-on-input="saveSetting('presentNote', this.value)" rows="7" class="w-full p-4 rounded-2xl bg-white/10 border-2 border-white/20 text-white font-extrabold leading-relaxed outline-none focus:border-amber-300 resize-none" style="font-size:min(4.4vw,3.6vh)">${escapeHTML(note)}</textarea>
                        </div>
                    </div>
                </div>`;
        }
        // 지금 수업 중인 교시 칸 강조 (refreshNowStatus에서 부름)
        function refreshTodayPeriods(date = new Date()) {
            const cells = document.querySelectorAll('.today-period'); if (!cells.length) return;
            const now = date.getHours() * 60 + date.getMinutes();
            cells.forEach(el => {
                const on = now >= Number(el.dataset.start) && now < Number(el.dataset.end);
                el.classList.toggle('border-amber-300', on); el.classList.toggle('bg-white/20', on);
                el.classList.toggle('border-transparent', !on);
                if (on) el.setAttribute('aria-current', 'time'); else el.removeAttribute('aria-current');
            });
        }

        // ====================================================
        // 5. 최근 바뀐 내용: content-meta에 changedAt(바뀐 날)·changeType(fix 고침 / add 보탬)·change(무엇이 바뀌었는지)를 적은 항목만
        //    단순 재확인(checkedAt)은 넣지 않음. 기록: node scripts/content-review.mjs change term:4 --type fix --note "무엇을 고쳤는지"
        // ====================================================
        function recentChangedItems(days = 30, now = new Date()) {
            const items = CONTENT_META && CONTENT_META.items ? CONTENT_META.items : {};
            const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
            return Object.entries(items).map(([id, rec]) => {
                if (!rec || !validBackupDate(rec.changedAt) || !rec.change) return null;
                const d = parseYMD(rec.changedAt); if (d < cutoff || d > now) return null;
                const base = { id, date: rec.changedAt, fix: rec.changeType === 'fix', note: rec.change };
                const [kind, key] = id.split(':');
                if (kind === 'term') { const t = DB.find(x => x.id === Number(key)); return t ? { ...base, title: t.keyword, termId: t.id } : null; }
                const list = kind === 'situation' ? SITUATIONS : NAVIGATOR_COURSES, hit = list.find(x => x.publicId === id);
                return hit ? { ...base, title: hit.title, nav: kind === 'situation' ? 'situations' : 'navigator' } : null;
            }).filter(Boolean).sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title, 'ko'));
        }
        function recentChangesCardHTML(card) {
            const list = recentChangedItems();
            if (!list.length) return '';
            const fixes = list.filter(x => x.fix), adds = list.filter(x => !x.fix);
            const target = x => x.termId ? `data-act="openDetail" data-arg-num="${x.termId}"` : `data-nav="${x.nav}" data-nav-param="${escapeHTML(x.id)}"`;
            const fixRow = x => `<li><button type="button" ${target(x)} class="w-full min-h-[44px] px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/60 text-left text-sm"><b class="text-slate-900 dark:text-white">${escapeHTML(x.title)}</b> <span class="text-slate-700 dark:text-slate-200">${escapeHTML(x.note)}</span> <span class="text-xs text-slate-600 dark:text-slate-300 tabular-nums">${escapeHTML(x.date)}</span></button></li>`;
            const chip = x => `<button type="button" ${target(x)} class="min-h-[40px] px-3 rounded-lg bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-emerald-50 dark:hover:bg-emerald-900/30">${escapeHTML(x.title)}</button>`;
            const groups = {};
            adds.forEach(x => (groups[x.note] = groups[x.note] || []).push(x));
            return `
                    <div id="recent-changes-card" class="${card}">
                        <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-solid fa-clipboard-check text-emerald-600"></i> 최근 바뀐 내용 <span class="text-xs font-semibold text-slate-500 dark:text-slate-400">30일 동안 ${list.length}개</span></h3>
                        ${fixes.length ? `<p class="text-xs font-bold text-slate-700 dark:text-slate-200">고친 내용 — 예전에 본 적이 있다면 다시 확인해 주세요</p><ul class="space-y-1.5">${fixes.map(fixRow).join('')}</ul>` : ''}
                        ${Object.entries(groups).map(([note, xs]) => `<details class="rounded-xl border border-slate-200 dark:border-slate-700 p-3"><summary class="text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">${escapeHTML(note)} ${xs.length}개</summary><div class="mt-2 flex flex-wrap gap-1.5">${xs.map(chip).join('')}</div></details>`).join('')}
                    </div>`;
        }
        function recentChangesHomeHTML() {
            const list = recentChangedItems(); if (!list.length) return '';
            const fixes = list.filter(x => x.fix).length;
            return `<button type="button" data-nav="mybox" data-nav-param="changes" class="editorial-recent-changes"><i class="fa-solid fa-clipboard-check" aria-hidden="true"></i><span>최근 바뀐 내용 <b>${list.length}개</b>${fixes ? ` · 고친 내용 ${fixes}개` : ''}</span><span aria-hidden="true">→</span></button>`;
        }
