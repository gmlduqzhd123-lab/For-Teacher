// 교직백서 1000 — 앱 동작 코드 3/8: 문서 양식·학급 도구·업무 체크리스트·검색·상황 가이드·교사의 1년
// 고전 스크립트 8개를 index.html에서 순서대로 불러옵니다 (전역 함수·변수를 함께 씀). 빌드 과정 없음.
        // ---------- 6. 문서/알림장 생성기 (내 양식 · 자동 입력 · 동료 공유 · 글자 수 · 인쇄) ----------
        function getCustomTemplates() { const t = Storage.get('custom_templates', []); return Array.isArray(t) ? t : []; }
        function getAllTemplates() { return [...DOC_TEMPLATES, ...getCustomTemplates().map(t => ({ ...t, custom: true }))]; }
        // 이름이 이렇게 된 빈칸은 자동으로 채워 둠 (직접 수정 가능)
        function todayTimetableSummary() {
            const tt = getTimetable();
            const dow = new Date().getDay();
            const di = (dow >= 1 && dow <= 5) ? dow - 1 : 0;
            const daySubjs = (tt.grid[di] || []).map((subj, idx) => subj ? `${idx + 1}교시(${subj})` : '').filter(Boolean);
            return daySubjs.length ? daySubjs.join(', ') : '';
        }
        function todayFirstSubject() {
            const tt = getTimetable();
            const dow = new Date().getDay();
            const di = (dow >= 1 && dow <= 5) ? dow - 1 : 0;
            return (tt.grid[di] || []).find(Boolean) || '';
        }
        const AUTO_VARS = {
            '오늘': () => koreanDate(), '오늘날짜': () => koreanDate(), '날짜': () => koreanDate(), '작성일': () => koreanDate(),
            '학교명': () => getSettings().schoolName, '학교': () => getSettings().schoolName,
            '담임': () => getSettings().teacherName, '담임교사': () => getSettings().teacherName, '교사명': () => getSettings().teacherName,
            '학년반': () => getSettings().className, '학년/반': () => getSettings().className,
            '대상교시': () => todayTimetableSummary(),
            '과목명': () => todayFirstSubject(),
            '상담기간': () => { const o = counselScheduleOpts(); return o && o.from && o.to && !isNaN(parseYMD(o.from)) && !isNaN(parseYMD(o.to)) ? `${koreanDate(parseYMD(o.from))} ~ ${koreanDate(parseYMD(o.to))}` : ''; },
            '상담시간': () => { const o = counselScheduleOpts(); return o && o.start && o.end ? `${o.start} ~ ${o.end}` : ''; }
        };
        let tplEditorMode = null;
        let docOutputStyle = 'full';

        // 화면 버튼이 부르는 작은 함수들 (data-on-* 에서는 함수 이름만 적음)
        function limitBundleTemplates(box) { if (document.querySelectorAll('.bd-tpl:checked').length > 3) { box.checked = false; showToast('양식은 3개까지 담을 수 있어요.', 'info'); } }
        function copyEdutechPrompt(i) { copyText(EDUTECH_TOOLS[i].prompt, '복사되었습니다.'); }
        function randomTermId() { const c = curatedTerms(); return c[Math.floor(Math.random() * c.length)].id; }
        function openRandomTerm() { openDetail(randomTermId()); }
        function randomMapCenter() { setMapCenter(randomTermId()); }
        function resetMapCenter() { mapCenterKeyword = '장학사'; renderMap(document.getElementById('app-view')); }
        function showMoreResults() { searchDisplayLimit += 60; handleSearch(); }
        function requestSearchedTerm() { openFeedback('request', document.getElementById('main-search-input')?.value || ''); }
        function saveTermNoteFromForm(id) { saveTermNote(id, document.getElementById('term-custom-note')?.value); }
        function termKeyword(id) { return DB.find(d => d.id === id)?.keyword || ''; }
        function reportTermError(id) { openFeedback('error', termKeyword(id), `term:${id}`); }
        function searchTermKeyword(id) { router.navigate('search', termKeyword(id)); }
        function closeSituationRun() { closeSetupWizard(); if (router.current === 'situations') updateSituationsGrid(document.getElementById('situation-search-input')?.value.trim() || ''); }
        function clearAppointDate() { document.getElementById('newbie-date').value = ''; setAppointDate(); }
        function copyStartCourseLink(id) { copyText(`${location.origin}${location.pathname}#view=start&param=${id}`, '코스 주소를 복사했습니다. 동료에게 보내 보세요.'); }
        function selectAiMode(btn, mode) {
            aiCtx.mode = mode;
            btn.parentNode.querySelectorAll('button').forEach(b => { b.setAttribute('aria-checked', b === btn); b.className = b === btn ? AI_BTN_ON : AI_BTN_OFF; });
        }
        function clearUsageStats() { if (confirm('사용 통계를 지울까요?')) { Usage.clear(); router.render(); } }
        function setYearFilter(role) { yearFilterRole = role; rerenderKeepScroll(); }
        function setYearIcsOpen(open) { yearIcsOpen = open; }
        function toggleIcsPanel() { icsPanelOpen = !icsPanelOpen; rerenderKeepScroll(); }
        function updateInlineSick() {
            const v = id => document.getElementById(id).value, r = calcSickLeave6(v('inl-sick-d'), v('inl-sick-h'), v('inl-sick-m'));
            document.getElementById('inl-calc-out').textContent = `${r.usedLabel} · ${r.remainLabel}`;
        }
        function updateInlineAttendance() {
            const v = id => document.getElementById(id).value, r = calcAttendance23(v('inl-att-t'), v('inl-att-a'));
            document.getElementById('inl-calc-out').textContent = `수료 기준 출석 ${r.requiredDays}일 이상 (결석 허용 최대 ${r.maxAbsentDays}일 · 잔여 여유 ${r.remainAllowance}일)`;
        }
        function renderToolsDoc(container, initialTemplateId = null) {
            let sharedNotice = '';
            if (initialTemplateId && String(initialTemplateId).startsWith('share:')) {
                const decoded = decodeSharePayload(initialTemplateId);
                if (decoded && decoded.title && decoded.content) {
                    const list = getCustomTemplates();
                    const existing = list.find(t => t.title === decoded.title && t.content === decoded.content);
                    if (existing) {
                        initialTemplateId = existing.id;
                        sharedNotice = `<div class="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300"><i class="fa-solid fa-circle-check mr-1"></i>이미 내 양식함에 있는 '${escapeHTML(decoded.title)}' 양식을 열었습니다!</div>`;
                    } else if (list.length >= 50) {
                        sharedNotice = '<div class="p-3 rounded-2xl bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300">내 양식이 50개로 가득 차서 공유받은 양식을 추가하지 못했어요. 쓰지 않는 양식을 지운 뒤 링크를 다시 열어 주세요.</div>';
                    } else {
                        const newId = 'c_' + Date.now();
                        list.push({ id: newId, title: String(decoded.title).slice(0, 40), content: String(decoded.content).slice(0, 5000) });
                        if (Storage.set('custom_templates', list)) {
                            initialTemplateId = newId;
                            sharedNotice = `<div class="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300"><i class="fa-solid fa-circle-check mr-1"></i>동료 선생님이 공유한 '${escapeHTML(decoded.title)}' 양식을 내 양식함에 추가하고 열었습니다!</div>`;
                        }
                    }
                    router.param = initialTemplateId;
                    try { history.replaceState(null, '', buildHash('tools-doc', router.param)); } catch (_) {}
                }
            }
            const custom = getCustomTemplates();
            container.innerHTML = `
                <div class="space-y-6 animate-fade-in">
                    <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div><h2 class="text-2xl font-bold tracking-tight mb-1 text-slate-900 dark:text-white">문서 양식</h2><p class="text-sm text-slate-500 dark:text-slate-400">실전 양식 20종과 내 양식을 빈칸만 채워 완성하고 동료 선생님과 링크로 공유하세요.</p></div>
                        <div class="flex flex-wrap gap-2">
                            <button type="button" data-act="promptImportSharedTemplate" class="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-200 transition"><i class="fa-solid fa-file-import mr-1"></i>공유받은 양식 코드 붙여넣기</button>
                            <button type="button" data-act="openSetupWizard" class="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold"><i class="fa-solid fa-school mr-1"></i>학교·담임 자동입력 설정</button>
                        </div>
                    </div>
                    ${sharedNotice}
                    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        <div class="lg:col-span-1 bg-white dark:bg-slate-800 p-6 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm space-y-4">
                            <p class="text-sm font-bold text-slate-900 dark:text-white">양식 고르기 (${DOC_TEMPLATES.length + custom.length}종)</p>
                            <div id="doc-pick">${docPickHTML()}</div>
                            <label for="doc-template-select" class="block text-xs font-bold text-slate-500 dark:text-slate-400">전체 목록에서 고르기</label>
                            <select id="doc-template-select" data-on-change="loadDocTemplate()" class="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 outline-none">
                                <option value="">템플릿을 선택하세요</option>
                                <optgroup label="기본 실전 양식 (${DOC_TEMPLATES.length}종)">${DOC_TEMPLATES.map(t => `<option value="${t.id}">${escapeHTML(t.title)}</option>`).join('')}</optgroup>
                                ${custom.length ? `<optgroup label="내 양식 (${custom.length}종)">${custom.map(t => `<option value="${escapeHTML(t.id)}">${escapeHTML(t.title)}</option>`).join('')}</optgroup>` : ''}
                            </select>
                            <div class="flex flex-wrap gap-2">
                                <button data-act="openTplEditor" data-arg="new" class="min-h-[40px] px-3 py-1.5 bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 text-xs font-bold rounded-lg"><i class="fa-solid fa-plus"></i> 새 양식</button>
                                <button id="tpl-copy-btn" data-act="openTplEditor" data-arg="copy" class="min-h-[40px] hidden px-3 py-1.5 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-lg"><i class="fa-regular fa-clone"></i> 내 양식으로 복제</button>
                                <button id="tpl-edit-btn" data-act="openTplEditor" data-arg="edit" class="min-h-[40px] hidden px-3 py-1.5 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-lg"><i class="fa-solid fa-pen"></i> 수정</button>
                                <button id="tpl-share-btn" data-act="shareCurrentDocTemplate" class="min-h-[40px] hidden px-3 py-1.5 bg-emerald-50 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold rounded-lg"><i class="fa-solid fa-share-nodes"></i> 동료 공유</button>
                                <button id="tpl-del-btn" data-act="deleteTpl" class="min-h-[40px] hidden px-3 py-1.5 bg-rose-50 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400 text-xs font-bold rounded-lg"><i class="fa-solid fa-trash"></i> 삭제</button>
                            </div>
                            <div id="tpl-editor" class="hidden space-y-2 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                                <p id="tpl-editor-title" class="text-xs font-bold text-slate-700 dark:text-slate-200">새 양식 만들기</p>
                                <input id="tpl-title" type="text" maxlength="40" placeholder="양식 이름 (예: 우유 급식 신청 안내)" class="w-full p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 outline-none">
                                <textarea id="tpl-content" rows="8" placeholder="내용을 입력하세요. 바꿔 넣을 부분은 [학생이름] 처럼 대괄호로 감싸세요." class="w-full p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 outline-none resize-y"></textarea>
                                <p class="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">자동 입력되는 빈칸: <b>[오늘]</b> [학교명] [담임] [학년반] — 학교명·담임·학년반은 '학급 세팅'에서 설정해요.</p>
                                <div class="flex gap-2"><button data-act="saveTpl" class="min-h-[40px] flex-1 py-2 bg-blue-600 text-white text-xs font-bold rounded-lg">저장</button><button data-act="closeTplEditor" class="min-h-[40px] px-4 py-2 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-lg">취소</button></div>
                            </div>
                            <div id="doc-inputs-container" class="space-y-3"></div>
                        </div>
                        <div class="lg:col-span-2 bg-white dark:bg-slate-800 p-6 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm flex flex-col">
                            <div class="flex flex-wrap justify-between items-center gap-2 mb-4">
                                <div class="flex flex-wrap items-center gap-2">
                                    <span class="text-sm font-bold text-slate-900 dark:text-white">완성된 텍스트</span>
                                    <div class="inline-flex rounded-lg bg-slate-100 dark:bg-slate-700 p-0.5 text-[11px] font-bold">
                                        <button type="button" id="doc-style-full" data-act="setDocOutputStyle" data-arg="full" class="min-h-[40px] px-2.5 py-1 rounded-md ${docOutputStyle === 'full' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-300'}">문서 원문</button>
                                        <button type="button" id="doc-style-short" data-act="setDocOutputStyle" data-arg="short" class="min-h-[40px] px-2.5 py-1 rounded-md ${docOutputStyle === 'short' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-300'}">📱 하이톡·문자 요약</button>
                                    </div>
                                </div>
                                <div class="flex gap-2">
                                    ${aiButtonHTML('doc-output', 'letter')}
                                    <button data-act="printDoc" class="min-h-[40px] px-4 py-2 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl transition"><i class="fa-solid fa-print"></i> 가정통신문 인쇄</button>
                                    <button data-act="copyDocText" class="min-h-[40px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow transition"><i class="fa-regular fa-copy"></i> 복사하기</button>
                                </div>
                            </div>
                            <textarea id="doc-output" data-on-input="updateDocCounter()" class="w-full h-72 p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 focus:outline-none resize-y" placeholder="템플릿을 선택하고 빈칸을 채우세요."></textarea>
                            <p id="doc-counter" class="mt-2 text-xs text-slate-500 dark:text-slate-400 text-right">0자</p>
                            <p id="doc-sms-info" class="hidden mt-1 text-xs text-slate-600 dark:text-slate-300 text-right"></p>
                            <div class="mt-3 flex flex-wrap items-center justify-end gap-2 text-xs">
                                <label for="doc-reply-date" class="font-bold text-slate-600 dark:text-slate-300">📌 회신·제출 마감</label>
                                <input id="doc-reply-date" type="date" class="px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100">
                                <button type="button" data-act="addReplyDeadline" class="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold">이번 주 할 일에 넣기</button>
                            </div>
                        </div>
                    </div>
                </div>
            ` + FOOTER_HTML;
            currentDocTemplate = null;
            if (initialTemplateId) { const select = document.getElementById('doc-template-select'); if (select) { select.value = initialTemplateId; loadDocTemplate(); } }
        }

        function shareCurrentDocTemplate() {
            if (!currentDocTemplate) return;
            const code = encodeSharePayload({ type: 'tpl', title: currentDocTemplate.title, content: currentDocTemplate.content });
            if (!code) { showToast('공유 링크를 만들지 못했습니다.', 'error'); return; }
            const shareUrl = `${location.href.split('#')[0]}#view=tools-doc&param=${encodeURIComponent('share:' + code)}`;
            copyText(shareUrl, `'${currentDocTemplate.title}' 양식 공유 링크를 복사했습니다! 동학년 메신저에 붙여넣으세요.`);
        }
        function promptImportSharedTemplate() {
            const raw = prompt('동료 선생님께 받은 양식 공유 링크나 코드를 붙여넣어 주세요:');
            if (!raw || !raw.trim()) return;
            const decoded = decodeSharePayload(raw.trim());
            if (!decoded || !decoded.title || !decoded.content) { showToast('유효한 양식 공유 코드가 아닙니다.', 'error'); return; }
            router.navigate('tools-doc', 'share:' + encodeSharePayload({ type: 'tpl', title: decoded.title, content: decoded.content }));
        }

        // 양식 고르기: 분류 버튼과 최근 쓴 양식 (드롭다운은 그대로)
        const DOC_GROUPS = [
            { id: 'parent', label: '학부모 안내', ids: ['t5', 't6', 't7', 't9', 't11', 't13', 't14', 't16', 't18', 't19', 't20'] },
            { id: 'safety', label: '건강·안전·학폭', ids: ['t1', 't3', 't8', 't10'] },
            { id: 'admin', label: '품의·복무·기록', ids: ['t2', 't4', 't12', 't15', 't17'] }
        ];
        function recentDocs() { try { const v = JSON.parse(localStorage.getItem('gb1000_doc_recent') || '[]'); return Array.isArray(v) ? v.filter(id => typeof id === 'string') : []; } catch (_) { return []; } }
        function noteRecentDoc(id) { try { localStorage.setItem('gb1000_doc_recent', JSON.stringify([id, ...recentDocs().filter(x => x !== id)].slice(0, 3))); } catch (_) {} }
        let docPickGroup = null;
        function docPickHTML() {
            const all = getAllTemplates();
            const recent = recentDocs().map(id => all.find(t => t.id === id)).filter(Boolean);
            const custom = all.filter(t => t.custom);
            if (!docPickGroup) docPickGroup = recent.length ? 'recent' : 'parent';
            const groups = [...(recent.length ? [{ id: 'recent', label: '최근 쓴 양식', list: recent }] : []), ...DOC_GROUPS.map(g => ({ ...g, list: g.ids.map(id => all.find(t => t.id === id)).filter(Boolean) })), ...(custom.length ? [{ id: 'custom', label: '내 양식', list: custom }] : [])];
            const cur = groups.find(g => g.id === docPickGroup) || groups[0];
            return `<div class="flex flex-nowrap gap-2 overflow-x-auto hide-scrollbar scroll-fade" role="group" aria-label="양식 분류">${groups.map(g => `<button type="button" data-group="${g.id}" data-act="setDocPickGroup" data-arg-key="group" aria-pressed="${g.id === cur.id}" class="shrink-0 min-h-[40px] px-3 rounded-full text-sm font-bold border ${g.id === cur.id ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white' : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'}">${escapeHTML(g.label)} <span class="opacity-70">${g.list.length}</span></button>`).join('')}</div>
                <div class="mt-2 grid grid-cols-1 gap-1.5" id="doc-pick-list">${cur.list.map(t => `<button type="button" data-tpl="${escapeHTML(t.id)}" data-act="pickDocTemplate" data-arg-key="tpl" class="doc-pick-item min-h-[44px] text-left px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-blue-500">${escapeHTML(t.title)}</button>`).join('')}</div>`;
        }
        function setDocPickGroup(id) { docPickGroup = id; const box = document.getElementById('doc-pick'); if (box) { box.innerHTML = docPickHTML(); markDocPick(currentDocTemplate?.id); } }
        function pickDocTemplate(id) {
            const sel = document.getElementById('doc-template-select'); if (!sel) return;
            sel.value = id; loadDocTemplate();
            document.getElementById('doc-inputs-container')?.scrollIntoView({ block: 'start', behavior: 'instant' });
        }
        function markDocPick(id) { document.querySelectorAll('.doc-pick-item').forEach(b => { const on = b.dataset.tpl === id; b.setAttribute('aria-current', on ? 'true' : 'false'); b.classList.toggle('!border-blue-600', on); b.classList.toggle('!bg-blue-50', on); b.classList.toggle('dark:!bg-blue-900/30', on); }); }
        function loadDocTemplate() {
            const id = document.getElementById('doc-template-select').value;
            currentDocTemplate = getAllTemplates().find(t => t.id === id) || null;
            if (currentDocTemplate) {
                noteRecentDoc(currentDocTemplate.id);
                if (!document.querySelector(`.doc-pick-item[data-tpl="${CSS.escape(currentDocTemplate.id)}"]`)) { const g = DOC_GROUPS.find(x => x.ids.includes(currentDocTemplate.id)); if (g) setDocPickGroup(g.id); }
                markDocPick(currentDocTemplate.id);
            }
            const container = document.getElementById('doc-inputs-container'); const output = document.getElementById('doc-output');
            document.getElementById('tpl-copy-btn')?.classList.toggle('hidden', !currentDocTemplate || !!currentDocTemplate.custom);
            document.getElementById('tpl-edit-btn')?.classList.toggle('hidden', !currentDocTemplate || !currentDocTemplate.custom);
            document.getElementById('tpl-share-btn')?.classList.toggle('hidden', !currentDocTemplate);
            document.getElementById('tpl-del-btn')?.classList.toggle('hidden', !currentDocTemplate || !currentDocTemplate.custom);
            if (!currentDocTemplate) { container.innerHTML = ''; output.value = ''; updateDocCounter(); return; }

            const regex = /\[(.*?)\]/g; let match; const vars = new Set();
            while ((match = regex.exec(currentDocTemplate.content)) !== null) if (match[1].trim()) vars.add(match[1]);

            if (vars.size === 0) {
                container.innerHTML = '<p class="text-xs text-slate-400 dark:text-slate-500">빈칸이 없는 템플릿입니다.</p>'; output.value = currentDocTemplate.content; updateDocCounter();
            } else {
                container.innerHTML = Array.from(vars).map(v => {
                    const auto = AUTO_VARS[v.replace(/\s/g, '')]; const val = auto ? (auto() || '') : '';
                    return `<div><label class="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">${escapeHTML(v)}${auto ? ' <span class="text-[10px] text-blue-500">자동</span>' : ''}</label><input type="text" data-var="${escapeHTML(v)}" value="${escapeHTML(val)}" data-on-input="updateDocOutput()" class="doc-var-input w-full p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-sm outline-none" placeholder="${escapeHTML(v)} 입력"></div>`;
                }).join('');
                updateDocOutput();
            }
        }

        function setDocOutputStyle(style) {
            docOutputStyle = style === 'short' ? 'short' : 'full';
            const fullBtn = document.getElementById('doc-style-full');
            const shortBtn = document.getElementById('doc-style-short');
            if (fullBtn && shortBtn) {
                fullBtn.className = `px-2.5 py-1 rounded-md ${docOutputStyle === 'full' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-300'}`;
                shortBtn.className = `px-2.5 py-1 rounded-md ${docOutputStyle === 'short' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-300'}`;
            }
            if (currentDocTemplate) updateDocOutput();
        }
        function buildShortDocSummary(tpl, fullText, values) {
            const s = getSettings();
            const cls = values['학년반'] || values['학년/반'] || s.className || '';
            const tch = values['담임'] || values['담임교사'] || s.teacherName || '';
            const head = `[${cls ? cls + ' ' : ''}알림] ${tpl.title}`;
            const entries = Object.entries(values).filter(([k, v]) => v && !['학교명', '학교', '학년반', '학년/반', '담임', '담임교사', '교사명', '오늘', '오늘날짜', '날짜', '작성일'].includes(k.replace(/\s/g, '')));
            const lines = fullText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
            const coreLines = entries.length
                ? entries.map(([k, v]) => `• ${k}: ${v}`)
                : lines.slice(0, 3).map(l => l.startsWith('-') || l.startsWith('•') ? l : `• ${l}`);
            const firstSentence = lines[0] ? lines[0].replace(/^학부모님\s*안녕하십니까\.?\s*/, '').trim() : '';
            return [
                head,
                ...(firstSentence && !entries.length ? [firstSentence] : []),
                ...coreLines.slice(0, 5),
                `감사합니다.${tch ? ` (${cls ? cls + ' ' : ''}담임 ${tch} 드림)` : ''}`
            ].filter(Boolean).join('\n');
        }
        function updateDocOutput() {
            if (!currentDocTemplate) return;
            // 원본 템플릿 기준으로 한 번에 치환 (입력값 안의 [..]가 다시 치환되지 않도록)
            const values = {};
            document.querySelectorAll('.doc-var-input').forEach(input => { values[input.getAttribute('data-var')] = input.value; });
            const fullText = currentDocTemplate.content.replace(/\[(.*?)\]/g, (m, v) => (values[v] ? values[v] : m));
            document.getElementById('doc-output').value = docOutputStyle === 'short' ? buildShortDocSummary(currentDocTemplate, fullText, values) : fullText;
            updateDocCounter();
        }
        // 문자 길이: 한글 등 2바이트, 영문·숫자·기호 1바이트 (단문 SMS 90바이트, 장문 LMS 2,000바이트)
        function smsBytes(text) { let n = 0; for (const ch of String(text || '')) n += ch.charCodeAt(0) > 127 ? 2 : 1; return n; }
        function smsLengthLabel(bytes) { return bytes <= 90 ? '단문(90바이트) 안 ✓' : bytes <= 2000 ? '장문(LMS 2,000바이트) 안 ✓ · 단문보다 길어요' : '2,000바이트 초과 — 나눠 보내기'; }
        function fitSmsBytes(text, limit = 90) {
            let out = ''; for (const ch of String(text || '')) { if (smsBytes(out + ch) > limit) break; out += ch; }
            return out;
        }
        function makeDocSmsShort() {
            const el = document.getElementById('doc-output'); if (!el || !el.value.trim()) return;
            const lines = el.value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
            const head = lines[0] || ''; const key = lines.find((l, i) => i > 0 && /^•/.test(l)) || lines[1] || '';
            let text = `${head} ${key.replace(/^•\s*/, '')}`.trim();
            if (smsBytes(text) > 90) text = fitSmsBytes(text, 86).trim() + '…';
            el.value = text; updateDocCounter();
            showToast('단문(90바이트)에 맞게 줄였어요. 자세한 내용은 하이클래스·가정통신문으로 안내하세요.');
        }
        function replyDeadlines() { const v = Storage.get('reply_deadlines', []); return Array.isArray(v) ? v.filter(r => r && typeof r.title === 'string' && parseYMD(r.date) && !isNaN(parseYMD(r.date))) : []; }
        function addReplyDeadline() {
            const date = document.getElementById('doc-reply-date')?.value || '';
            if (isNaN(parseYMD(date))) { showToast('회신·제출 마감 날짜를 골라 주세요.', 'error'); return; }
            const title = String(currentDocTemplate?.title || '가정통신문 회신').slice(0, 52) + ' 회신';
            const today = ymd(new Date());
            // 끝난 지 30일 넘은 항목은 정리, 최대 30개
            const list = replyDeadlines().filter(r => !(r.done && r.date < today) && Math.round((new Date() - parseYMD(r.date)) / 86400000) <= 30);
            if (list.some(r => r.title === title && r.date === date)) { showToast('이미 넣어 둔 마감이에요.', 'info'); return; }
            list.push({ title, date, done: false });
            if (Storage.set('reply_deadlines', list.slice(-30))) showToast("'이번 주 할 일'에 회신 마감을 넣었어요.");
        }
        function toggleReplyDeadline(idx) {
            const list = replyDeadlines(); if (!list[idx]) return;
            list[idx].done = true;
            if (Storage.set('reply_deadlines', list)) showToast('회신 마감을 완료로 표시했어요.', 'success');
            if (router.current === 'home') router.render();
        }
        function updateDocCounter() {
            const el = document.getElementById('doc-output'); const out = document.getElementById('doc-counter'); if (!el || !out) return;
            const t = el.value; const noSpace = t.replace(/\s/g, '').length;
            const left = (t.match(/\[[^\]]+\]/g) || []).length;
            const sms = document.getElementById('doc-sms-info');
            if (sms) {
                const bytes = smsBytes(t);
                sms.classList.toggle('hidden', docOutputStyle !== 'short' || !t.trim());
                sms.innerHTML = `📱 문자 기준 ${bytes.toLocaleString()}바이트 · ${smsLengthLabel(bytes)}${bytes > 90 ? ' <button type="button" data-act="makeDocSmsShort" class="min-h-[40px] ml-1 font-bold text-blue-700 dark:text-blue-300 hover:underline">단문으로 줄이기</button>' : ''}`;
            }
            out.innerHTML = `${t.length.toLocaleString()}자 (공백 제외 ${noSpace.toLocaleString()}자) · 나이스 기준 ${neisBytes(t).toLocaleString()}바이트${left ? ` · <span class="text-rose-500 font-bold whitespace-nowrap inline-block">채우지 않은 빈칸 ${left}개</span>` : ''}`;
        }
        function copyDocText() { const el = document.getElementById('doc-output'); if (el && el.value) copyText(el.value); else showToast('먼저 템플릿을 선택해 주세요.', 'error'); }

        function printDoc() {
            const el = document.getElementById('doc-output'); if (!el || !el.value.trim()) { showToast('인쇄할 내용이 없습니다.', 'error'); return; }
            const s = getSettings(); const title = currentDocTemplate ? currentDocTemplate.title : '가정통신문';
            printHTML(`<div class="pl-letter"><div class="pl-top"><span>가정통신문</span><span>${escapeHTML(s.schoolName || '')}</span></div><h1>${escapeHTML(title)}</h1><div class="pl-body">${escapeHTML(el.value)}</div><div class="pl-date">${escapeHTML(koreanDate())}</div><div class="pl-sign">${escapeHTML(s.schoolName ? `${s.schoolName}장` : '학교장')}</div></div>`);
        }

        function openTplEditor(mode) {
            tplEditorMode = mode;
            const ed = document.getElementById('tpl-editor'); if (!ed) return;
            const title = document.getElementById('tpl-title'); const content = document.getElementById('tpl-content');
            const head = document.getElementById('tpl-editor-title');
            if (mode === 'new') { title.value = ''; content.value = ''; head.textContent = '새 양식 만들기'; }
            else if (currentDocTemplate) {
                title.value = mode === 'copy' ? `${currentDocTemplate.title} (내 양식)` : currentDocTemplate.title;
                content.value = currentDocTemplate.content;
                head.textContent = mode === 'copy' ? '기본 양식을 복제해 내 양식 만들기' : '내 양식 수정';
            }
            ed.classList.remove('hidden'); title.focus();
        }
        function closeTplEditor() { document.getElementById('tpl-editor')?.classList.add('hidden'); tplEditorMode = null; }
        function saveTpl() {
            const title = document.getElementById('tpl-title').value.trim(); const content = document.getElementById('tpl-content').value;
            if (!title || !content.trim()) { showToast('양식 이름과 내용을 입력해 주세요.', 'error'); return; }
            const list = getCustomTemplates(); let id;
            if (tplEditorMode === 'edit' && currentDocTemplate && currentDocTemplate.custom) {
                id = currentDocTemplate.id; const t = list.find(x => x.id === id); if (t) { t.title = title; t.content = content; }
            } else {
                if (list.length >= 50) { showToast('내 양식은 50개까지 저장할 수 있어요.', 'error'); return; }
                id = 'c_' + Date.now(); list.push({ id, title, content });
            }
            if (!Storage.set('custom_templates', list)) return;
            showToast('내 양식을 저장했습니다.');
            renderToolsDoc(document.getElementById('app-view'), id);
        }
        function deleteTpl() {
            if (!currentDocTemplate || !currentDocTemplate.custom) return;
            const before = getCustomTemplates(), title = currentDocTemplate.title;
            if (!Storage.set('custom_templates', before.filter(t => t.id !== currentDocTemplate.id))) return;
            renderToolsDoc(document.getElementById('app-view'));
            deleteWithUndo(`'${title}' 양식을 지웠어요.`, () => { if (!Storage.set('custom_templates', before)) return false; if (router.current === 'tools-doc') renderToolsDoc(document.getElementById('app-view')); });
        }


        // ---------- 4·5. 학급 도구 (전체 화면 모드 · 중복 없는 뽑기 · 자리 배치 고급) ----------
        const pickedNames = new Set();

        function renderToolsClass(container) {
            const savedNames = Storage.get('class_names', '');
            const o = getSeatOpts(); const noRepeat = !!Storage.get('pick_norepeat', false);
            const btn2 = 'px-3 py-1.5 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-600 transition';
            const field = 'w-full p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-sm outline-none';
            container.innerHTML = `
                <div class="space-y-6 animate-fade-in">
                    <div><h2 class="text-2xl font-bold tracking-tight mb-1 text-slate-900 dark:text-white">학급 도구</h2><p class="text-sm text-slate-500 dark:text-slate-400">타이머·랜덤 뽑기·자리 배치를 TV나 전자칠판에 <b>전체 화면</b>으로 띄울 수 있어요.</p></div>
                    ${Vault.namesLocked() ? namesLockHTML('학급 명단과 자리 배치가') : ''}
                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div class="bg-white dark:bg-slate-800 p-8 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm text-center flex flex-col items-center justify-center relative">
                            <button data-act="openPresent" data-arg="timer" class="min-h-[40px] absolute top-4 right-4 ${btn2}" aria-label="타이머 전체 화면"><i class="fa-solid fa-expand"></i> 크게 보기</button>
                            <h3 class="text-sm font-bold text-slate-500 dark:text-slate-400 mb-4">스마트 타이머</h3>
                            <div id="timer-display" class="timer-display-text text-7xl md:text-8xl font-black text-slate-800 dark:text-white tracking-tighter tabular-nums mb-8">05:00</div>
                            <div class="flex flex-col items-center gap-3">
                                <button type="button" data-act="toggleTimer" class="min-h-[52px] min-w-[180px] px-8 bg-blue-700 hover:bg-blue-800 text-white rounded-2xl text-base font-bold shadow"><i class="timer-toggle-icon fa-solid ${globalTimerInterval ? 'fa-pause' : 'fa-play'} mr-1.5" aria-hidden="true"></i><span class="timer-toggle-label">${globalTimerInterval ? '일시정지' : '시작'}</span></button>
                                <div class="flex justify-center gap-2">
                                    <button type="button" data-on-click="addTimer(-60)" class="min-h-[44px] px-4 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-bold">-1분</button>
                                    <button type="button" data-act="addTimer" data-arg-num="60" class="min-h-[44px] px-4 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-bold">+1분</button>
                                    <button type="button" data-act="resetTimer" class="min-h-[44px] px-4 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-bold"><i class="fa-solid fa-rotate-right mr-1" aria-hidden="true"></i>리셋</button>
                                </div>
                            </div>
                            <p class="text-[11px] text-slate-400 mt-4">끝나면 알림음이 울려요 (기기 소리를 켜 두세요)</p>
                        </div>
                        <div class="bg-white dark:bg-slate-800 p-6 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm flex flex-col">
                            <div class="flex flex-wrap justify-between items-center gap-2 mb-2">
                                <h3 class="text-sm font-bold text-slate-500 dark:text-slate-400">우리 반 명단 · 랜덤 뽑기</h3>
                                <div class="flex gap-2">
                                    <button data-act="openPresent" data-arg="pick" class="min-h-[40px] ${btn2}"><i class="fa-solid fa-expand"></i> 크게</button>
                                    <button data-act="pickRandom" class="min-h-[40px] px-4 py-1.5 bg-rose-600 text-white text-xs font-bold rounded-lg shadow"><i class="fa-solid fa-wand-magic-sparkles"></i> 1명 뽑기</button>
                                </div>
                            </div>
                            ${!parseNameList(savedNames).length && !Vault.namesLocked() ? `<button type="button" data-act="openSetupWizard" class="min-h-[40px] ${btn2} self-start mb-2">학급 명단 등록하기</button>` : ''}
                            <textarea id="class-names-input" ${Vault.namesLocked() ? 'disabled ' : ''}data-on-input="Storage.set('class_names', this.value); pickedNames.clear(); updatePickRemain();" class="w-full h-24 p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-sm mb-3 resize-none" placeholder="예: 김하늘, 이바다, 박구름 (쉼표나 줄바꿈으로 구분)">${escapeHTML(savedNames)}</textarea>
                            <div class="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
                                <label class="flex items-center gap-2 font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"><input type="checkbox" ${noRepeat ? 'checked' : ''} data-on-change="Storage.set('pick_norepeat', this.checked); pickedNames.clear(); updatePickRemain();" class="w-4 h-4 rounded"> 한 번 뽑힌 학생은 제외</label>
                                <span class="flex items-center gap-2"><span class="pick-remain text-slate-400"></span><button data-act="resetPicked" class="min-h-[40px] text-blue-600 dark:text-blue-400 font-bold hover:underline">뽑기 기록 초기화</button></span>
                            </div>
                            <div class="flex-1 bg-rose-50 dark:bg-rose-900/20 border border-rose-100 dark:border-rose-900/50 rounded-2xl flex flex-col items-center justify-center p-4 min-h-[110px]">
                                <p class="text-xs text-rose-700 dark:text-rose-300 font-bold mb-1">발표자는?</p>
                                <p id="random-name" class="text-3xl font-extrabold text-rose-600 dark:text-rose-400 text-center break-all">?</p>
                            </div>
                        </div>
                    </div>
                    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        <div class="lg:col-span-2 bg-white dark:bg-slate-800 p-6 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm space-y-4">
                            <div class="flex flex-wrap justify-between items-center gap-2">
                                <h3 class="text-sm font-bold text-slate-900 dark:text-white">랜덤 자리 배치기</h3>
                                <div class="flex flex-wrap gap-2">
                                    <button data-act="openPresent" data-arg="seats" class="min-h-[40px] ${btn2}"><i class="fa-solid fa-expand"></i> 크게</button>
                                    <button data-act="exportSeatsImage" class="min-h-[40px] ${btn2}"><i class="fa-regular fa-image"></i> 이미지 저장</button>
                                    <button data-act="printSeats" class="min-h-[40px] ${btn2}"><i class="fa-solid fa-print"></i> 인쇄</button>
                                    <button data-act="generateSeats" class="min-h-[40px] px-5 py-2 bg-emerald-600 text-white font-bold text-sm rounded-xl shadow"><i class="fa-solid fa-border-all"></i> 배치 생성</button>
                                </div>
                            </div>
                            <details class="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 bg-slate-50/60 dark:bg-slate-900/40" ${o.separate || o.front ? 'open' : ''}>
                                <summary class="min-h-[40px] flex items-center gap-1.5 text-sm font-bold text-slate-600 dark:text-slate-300 cursor-pointer select-none"><i class="fa-solid fa-sliders"></i> 배치 옵션 (분단·짝·분리·앞자리 고정)</summary>
                                <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                                    <div class="space-y-3">
                                        <label class="block text-xs font-semibold text-slate-500 dark:text-slate-400">한 줄에 앉는 인원
                                            <select data-on-change="setSeatOpt('cols', Number(this.value))" class="${field} mt-1">${[2,3,4,5,6,7,8,9,10].map(n => `<option value="${n}" ${Number(o.cols) === n ? 'selected' : ''}>${n}명</option>`).join('')}</select>
                                        </label>
                                        <label class="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"><input type="checkbox" ${o.pairMode ? 'checked' : ''} data-on-change="setSeatOpt('pairMode', this.checked)" class="w-4 h-4 rounded"> 짝 배치 (2명씩 붙이고 사이에 통로)</label>
                                        <label class="block text-xs font-semibold text-slate-500 dark:text-slate-400">앞자리 고정 학생 <span class="font-normal whitespace-nowrap">(시력·집중 등, 쉼표로 구분)</span>
                                            <input type="text" value="${escapeHTML(o.front)}" data-on-change="setSeatOpt('front', this.value)" placeholder="예: 김학생, 박학생" class="${field} mt-1">
                                        </label>
                                    </div>
                                    <label class="block text-xs font-semibold text-slate-500 dark:text-slate-400">떨어뜨려 앉힐 학생 <span class="font-normal whitespace-nowrap">(한 줄에 한 묶음, '-'로 연결)</span>
                                        <textarea rows="5" data-on-change="setSeatOpt('separate', this.value)" placeholder="김학생-이학생&#10;박학생-최학생-정학생" class="${field} mt-1 resize-none">${escapeHTML(o.separate)}</textarea>
                                        <span class="block mt-1 font-normal text-[11px] text-slate-400">앞뒤·옆·대각선으로 붙지 않게 배치해요.</span>
                                    </label>
                                </div>
                            </details>
                            <div class="bg-slate-50 dark:bg-slate-900 p-4 sm:p-6 rounded-2xl overflow-x-auto">
                                <div class="text-center mb-6"><span class="px-12 py-2 bg-slate-300 dark:bg-slate-700 rounded text-sm font-bold text-slate-700 dark:text-slate-200">교 탁</span></div>
                                <div id="seats-grid" class="min-h-[100px] flex items-center"></div>
                            </div>
                        </div>
                        <!-- 재미용 기능: 업무 도구 사이에서 눈에 덜 띄도록 접어 둠 -->
                        <details class="self-start bg-white dark:bg-slate-800 rounded-2xl border border-dashed border-slate-300 dark:border-slate-600 text-sm">
                            <summary class="cursor-pointer select-none px-4 py-3 text-xs font-bold text-slate-500 dark:text-slate-400">🤫 쉬어 가기 · 엽쌤의 조퇴 사유 뽑기</summary>
                            <div class="px-4 pb-4 text-center">
                                <p class="text-xs text-slate-500 dark:text-slate-400 mb-3">"금요일 오후, 완벽한 변명거리" (농담용)</p>
                                <div id="leave-reason-display" class="w-full bg-slate-50 dark:bg-slate-900 p-3 rounded-xl mb-3 font-bold text-base h-14 flex items-center justify-center overflow-hidden text-slate-700 dark:text-slate-200"><span>?</span></div>
                                <button data-act="pickLeaveReason" class="min-h-[40px] w-full py-2.5 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold rounded-xl hover:bg-slate-200 transition">사유 뽑기</button>
                            </div>
                        </details>
                    </div>
                </div>
            ` + FOOTER_HTML;
            updateTimerDisplay(); updatePickRemain();
            document.getElementById('seats-grid').innerHTML = seatsHTML(Storage.get('seat_result', null));
        }

        function getClassNames() {
            const el = document.getElementById('class-names-input');
            return parseNameList(el ? el.value : Storage.get('class_names', ''));
        }

        // ---- 타이머 ----
        function updateTimerDisplay() {
            const m = String(Math.floor(timerSeconds / 60)).padStart(2, '0'); const s = String(timerSeconds % 60).padStart(2, '0');
            document.querySelectorAll('.timer-display-text').forEach(el => { el.textContent = `${m}:${s}`; el.classList.toggle('timer-blink', timerSeconds === 0); });
            document.querySelectorAll('.timer-toggle-label').forEach(el => { el.textContent = globalTimerInterval ? '일시정지' : '시작'; });
            document.querySelectorAll('.timer-toggle-icon').forEach(el => { el.classList.toggle('fa-pause', !!globalTimerInterval); el.classList.toggle('fa-play', !globalTimerInterval); });
        }
        function startTimer() {
            unlockAudio();
            if (globalTimerInterval || timerSeconds === 0) return;
            globalTimerInterval = setInterval(() => {
                if (timerSeconds > 0) { timerSeconds--; updateTimerDisplay(); }
                if (timerSeconds === 0) { clearInterval(globalTimerInterval); globalTimerInterval = null; updateTimerDisplay(); beep(3); showToast('타이머가 종료되었습니다.', 'error'); }
            }, 1000);
            updateTimerDisplay();
        }
        function pauseTimer() { clearInterval(globalTimerInterval); globalTimerInterval = null; updateTimerDisplay(); }
        function toggleTimer() { if (globalTimerInterval) pauseTimer(); else startTimer(); }
        function resetTimer() { pauseTimer(); timerSeconds = 300; updateTimerDisplay(); }
        function addTimer(sec) { timerSeconds = Math.max(0, Math.min(timerSeconds + sec, 99 * 60 + 59)); updateTimerDisplay(); }

        // ---- 랜덤 뽑기 ----
        function updatePickRemain() {
            const all = getClassNames(); const on = !!Storage.get('pick_norepeat', false);
            const left = all.filter(n => !pickedNames.has(n)).length;
            document.querySelectorAll('.pick-remain').forEach(el => { el.textContent = on ? `남은 인원 ${left} / ${all.length}` : ''; });
        }
        function resetPicked() { pickedNames.clear(); updatePickRemain(); document.querySelectorAll('#random-name, #present-pick').forEach(el => el.textContent = '?'); showToast('뽑기 기록을 초기화했습니다.', 'info'); }
        function pickRandom() {
            if (pickRandomInterval) return; // 연타 시 애니메이션 중복 방지
            const all = getClassNames();
            if (all.length === 0) { showToast('이름을 입력해주세요.', 'error'); return; }
            const noRepeat = !!Storage.get('pick_norepeat', false);
            let pool = noRepeat ? all.filter(n => !pickedNames.has(n)) : all;
            if (pool.length === 0) { pickedNames.clear(); pool = all; showToast('모두 한 번씩 뽑혔어요. 처음부터 다시 뽑습니다.', 'info'); }
            const winner = pool[Math.floor(Math.random() * pool.length)];
            const targets = () => ['random-name', 'present-pick'].map(id => document.getElementById(id)).filter(Boolean);
            unlockAudio(); let count = 0;
            pickRandomInterval = setInterval(() => {
                const ts = targets();
                if (!ts.length) { clearInterval(pickRandomInterval); pickRandomInterval = null; return; }
                ts.forEach(t => t.textContent = all[Math.floor(Math.random() * all.length)]);
                if (count++ > 15) {
                    clearInterval(pickRandomInterval); pickRandomInterval = null;
                    if (noRepeat) pickedNames.add(winner);
                    ts.forEach(t => t.textContent = `🎉 ${winner} 🎉`);
                    updatePickRemain(); beep(1, 990);
                }
            }, 50);
        }

        // ---- 자리 배치 ----
        let selectedSeatIdx = null;
        function getSeatOpts() { return { cols: 6, pairMode: true, separate: '', front: '', ...Storage.get('seat_opts', {}) }; }
        function setSeatOpt(k, v) { const o = getSeatOpts(); o[k] = v; Storage.set('seat_opts', o); }
        function parseNameList(s) { return String(s || '').split(/[,\n]/).map(x => x.trim()).filter(Boolean); }
        function parseSeparateGroups(s) { return String(s || '').split(/\n/).map(line => line.split(/[-–~,\/]/).map(x => x.trim()).filter(Boolean)).filter(g => g.length >= 2); }

        function generateSeats() {
            const names = getClassNames();
            if (names.length === 0) { showToast('이름을 입력해주세요.', 'error'); return; }
            selectedSeatIdx = null;
            const o = getSeatOpts(); const C = Math.max(2, Math.min(10, parseInt(o.cols) || 6));
            const stripNum = s => String(s || '').replace(/^\d+[\s.)번-]*/, '').trim();
            const resolveSeatName = q => {
                const raw = String(q || '').trim();
                if (!raw) return null;
                if (names.includes(raw)) return raw;
                const clean = stripNum(raw);
                return names.find(n => stripNum(n) === clean) || null;
            };
            const frontRaw = parseNameList(o.front), groupsRaw = parseSeparateGroups(o.separate);
            const front = [...new Set(frontRaw.map(resolveSeatName).filter(Boolean))];
            const groups = groupsRaw.map(g => [...new Set(g.map(resolveSeatName).filter(Boolean))]).filter(g => g.length >= 2);
            const unknown = [...new Set([...frontRaw, ...groupsRaw.flat()].filter(n => !resolveSeatName(n)))];

            // 직전 배치의 짝꿍 조합 기억 (짝 중복 최소화)
            const prevPairs = new Set();
            const prevRes = Storage.get('seat_result', null);
            if (prevRes && Array.isArray(prevRes.names) && prevRes.cols) {
                for (let i = 0; i < prevRes.names.length; i++) {
                    const ci = i % prevRes.cols;
                    if (ci % 2 === 0 && ci + 1 < prevRes.cols && i + 1 < prevRes.names.length) {
                        const a = stripNum(prevRes.names[i]), b = stripNum(prevRes.names[i + 1]);
                        if (a && b) prevPairs.add([a, b].sort().join('||'));
                    }
                }
            }

            const near = (a, b) => Math.abs(Math.floor(a / C) - Math.floor(b / C)) <= 1 && Math.abs(a % C - b % C) <= 1;
            const frontSlots = Math.min(names.length, Math.ceil(front.length / C) * C);
            const others = names.filter(n => !front.includes(n));
            let best = null, bestV = Infinity, bestScore = Infinity;
            for (let attempt = 0; attempt < 3000 && bestScore > 0; attempt++) {
                const slots = Array(names.length).fill(null);
                const fPos = shuffle([...Array(frontSlots).keys()]).slice(0, front.length);
                shuffle(front).forEach((n, i) => { slots[fPos[i]] = n; });
                const rest = shuffle(others); let k = 0;
                for (let i = 0; i < slots.length; i++) if (slots[i] === null) slots[i] = rest[k++];
                const pos = new Map(); slots.forEach((n, i) => { if (!pos.has(n)) pos.set(n, i); });
                let v = 0;
                groups.forEach(g => { for (let a = 0; a < g.length; a++) for (let b = a + 1; b < g.length; b++) if (near(pos.get(g[a]), pos.get(g[b]))) v++; });
                let pairRepeats = 0;
                if (o.pairMode && prevPairs.size > 0) {
                    for (let i = 0; i < slots.length; i++) {
                        const ci = i % C;
                        if (ci % 2 === 0 && ci + 1 < C && i + 1 < slots.length) {
                            const key = [stripNum(slots[i]), stripNum(slots[i + 1])].sort().join('||');
                            if (prevPairs.has(key)) pairRepeats++;
                        }
                    }
                }
                const score = v * 100 + pairRepeats;
                if (score < bestScore) { bestScore = score; bestV = v; best = slots; }
            }
            Storage.set('seat_result', { names: best, cols: C, pairMode: !!o.pairMode, date: ymd(new Date()) });
            const grid = document.getElementById('seats-grid'); if (grid) grid.innerHTML = seatsHTML(Storage.get('seat_result', null));
            if (unknown.length) showToast(`명단에 없는 이름은 제외했어요: ${unknown.slice(0, 3).join(', ')}${unknown.length > 3 ? ' 외' : ''}`, 'info');
            else if (bestV > 0) showToast(`떨어뜨리기 조건을 모두 만족하는 배치를 찾지 못했어요 (붙은 곳 ${bestV}군데). 한 줄 인원을 늘려 보세요.`, 'error');
            else showToast('자리 배치 완료! (직전 짝 중복 방지 적용)');
        }

        function swapSeatSelect(idx) {
            const res = Storage.get('seat_result', null);
            if (!res || !Array.isArray(res.names) || idx < 0 || idx >= res.names.length) return;
            if (selectedSeatIdx === null) {
                selectedSeatIdx = idx;
            } else if (selectedSeatIdx === idx) {
                selectedSeatIdx = null;
            } else {
                const a = res.names[selectedSeatIdx], b = res.names[idx];
                res.names[selectedSeatIdx] = b;
                res.names[idx] = a;
                selectedSeatIdx = null;
                Storage.set('seat_result', res);
                showToast(`'${a}' ↔ '${b}' 자리를 맞바꾸었습니다.`);
            }
            const updated = Storage.get('seat_result', null);
            const grid = document.getElementById('seats-grid'); if (grid) grid.innerHTML = seatsHTML(updated, false);
            const pGrid = document.getElementById('present-seats-grid'); if (pGrid) pGrid.innerHTML = seatsHTML(updated, true);
        }

        function seatRows(res) { const rows = []; for (let i = 0; i < res.names.length; i += res.cols) rows.push(res.names.slice(i, i + res.cols)); return rows; }
        function seatsHTML(res, big = false) {
            if (!res || !Array.isArray(res.names) || !res.names.length) {
                if (big) return '<p class="text-white/70 text-lg font-medium mx-auto">배치 생성 버튼을 눌러주세요.</p>';
                const n = getClassNames().length; // 빈 상태에서 바로 만들 수 있게 버튼을 안에 둠
                return `<div class="mx-auto text-center space-y-3"><p class="text-sm text-slate-600 dark:text-slate-300">${n ? `학급 명단 ${n}명으로 자리를 만들 수 있어요.` : '학급 명단을 넣으면 자리를 무작위로 배치해요.'}</p>${n ? `<button type="button" data-act="generateSeats" class="min-h-[44px] px-5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-sm rounded-xl shadow"><i class="fa-solid fa-border-all mr-1" aria-hidden="true"></i>${n}명으로 바로 배치하기</button>` : `<button type="button" data-on-click="focusEl('#app-view textarea')" class="min-h-[44px] px-5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 font-bold text-sm rounded-xl">명단 입력하러 가기</button>`}</div>`;
            }
            const boxStyle = big ? `width:min(${Math.floor(80 / res.cols)}vw,150px);height:min(9vh,90px);font-size:clamp(11px,2.6vw,26px)` : '';
            const baseBoxCls = big ? 'bg-white/10 border border-white/25 text-white hover:bg-white/20' : 'w-16 h-14 sm:w-20 sm:h-16 text-xs sm:text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 shadow-sm hover:border-emerald-400';
            return `<div class="w-max mx-auto flex flex-col gap-2 items-center">${seatRows(res).map((r, ri) => `<div class="flex gap-1.5">${r.map((n, ci) => {
                const flatIdx = ri * res.cols + ci;
                const isSel = selectedSeatIdx === flatIdx;
                const selCls = isSel ? (big ? 'ring-4 ring-amber-300 bg-amber-500/30 border-amber-300 scale-105' : 'ring-2 ring-amber-400 bg-amber-50 dark:bg-amber-900/40 border-amber-400 scale-105') : '';
                return `<button type="button" data-on-click="swapSeatSelect(${flatIdx})" title="클릭하여 다른 자리와 1:1 맞바꾸기" aria-pressed="${isSel}" class="min-h-[40px] ${baseBoxCls} ${selCls} cursor-pointer select-none transition rounded-xl flex items-center justify-center font-bold text-center break-all p-1 ${res.pairMode && ci % 2 === 1 && ci < res.cols - 1 ? (big ? 'mr-3 sm:mr-8' : 'mr-4') : ''}" style="${boxStyle}">${escapeHTML(n)}</button>`;
            }).join('')}</div>`).join('')}<p class="text-[11px] ${big ? 'text-slate-400' : 'text-slate-400 dark:text-slate-500'} mt-1">💡 두 자리를 차례로 클릭하면 1:1로 자리를 맞바꿀 수 있어요.</p></div>`;
        }

        function exportSeatsImage() {
            const res = Storage.get('seat_result', null); if (!res || !res.names?.length) { showToast('먼저 배치를 생성해 주세요.', 'error'); return; }
            const C = res.cols, R = Math.ceil(res.names.length / C), W = 120, H = 70, G = 10, AISLE = res.pairMode ? 28 : 0, PAD = 40;
            const aisles = res.pairMode ? Math.floor((C - 1) / 2) : 0;
            const width = PAD * 2 + C * W + (C - 1) * G + aisles * AISLE, height = PAD * 2 + 110 + R * H + (R - 1) * G;
            const cv = document.createElement('canvas'), scale = 2; cv.width = width * scale; cv.height = height * scale;
            const ctx = cv.getContext('2d'); ctx.scale(scale, scale);
            const rr = (x, y, w, h, r) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); };
            const font = (px, bold) => `${bold ? 'bold ' : ''}${px}px 'Maru Buri', 'Apple SD Gothic Neo', 'Malgun Gothic', serif`;
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height);
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            const s = getSettings();
            ctx.fillStyle = '#0f172a'; ctx.font = font(22, true); ctx.fillText(`${s.className ? s.className + ' ' : ''}자리 배치표`, width / 2, PAD + 6);
            ctx.fillStyle = '#64748b'; ctx.font = font(13); ctx.fillText(koreanDate(parseYMD(res.date || ymd(new Date()))), width / 2, PAD + 32);
            ctx.fillStyle = '#cbd5e1'; rr(width / 2 - 80, PAD + 52, 160, 34, 6); ctx.fill();
            ctx.fillStyle = '#334155'; ctx.font = font(15, true); ctx.fillText('교  탁', width / 2, PAD + 69);
            res.names.forEach((n, i) => {
                const r = Math.floor(i / C), c = i % C;
                const x = PAD + c * (W + G) + (res.pairMode ? Math.floor(c / 2) * AISLE : 0), y = PAD + 110 + r * (H + G);
                ctx.fillStyle = '#f8fafc'; ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.5; rr(x, y, W, H, 10); ctx.fill(); ctx.stroke();
                ctx.fillStyle = '#0f172a'; ctx.font = font(n.length > 5 ? 13 : 18, true); ctx.fillText(n, x + W / 2, y + H / 2, W - 10);
            });
            cv.toBlob(b => { if (b) { downloadFile(`자리배치_${res.date || ymd(new Date())}.png`, b); showToast('이미지를 저장했습니다.'); } }, 'image/png');
        }

        function printSeats() {
            const res = Storage.get('seat_result', null); if (!res || !res.names?.length) { showToast('먼저 배치를 생성해 주세요.', 'error'); return; }
            const s = getSettings();
            printHTML(`<div class="pl-seats"><h1>${escapeHTML(s.className ? s.className + ' ' : '')}자리 배치표</h1><p class="pl-sub">${escapeHTML(koreanDate(parseYMD(res.date || ymd(new Date()))))}</p><div class="pl-desk">교 탁</div>${seatRows(res).map(r => `<div class="pl-row">${r.map((n, ci) => `<div class="pl-seat${res.pairMode && ci % 2 === 1 && ci < res.cols - 1 ? ' pl-aisle' : ''}">${escapeHTML(n)}</div>`).join('')}</div>`).join('')}</div>`);
        }


        function pickLeaveReason() {
            if(randomLeaveInterval) return;
            const reasons = ["은행 업무(대출 연장)", "치과 신경치료", "갑작스러운 자녀 돌봄", "이사 견적 확인", "부모님 병원 동행", "차량 긴급 정비", "집 수도관 파열", "건강검진 재검사"];
            const display = document.getElementById('leave-reason-display'); let count = 0; display.innerHTML = `<span class="slot-machine-spin">돌아가는 중...</span>`;
            randomLeaveInterval = setInterval(() => {
                display.innerHTML = `<span class="slot-machine-spin">${reasons[Math.floor(Math.random() * reasons.length)]}</span>`;
                if(count++ > 15) { clearInterval(randomLeaveInterval); randomLeaveInterval = null; display.innerHTML = `<span class="text-indigo-600 dark:text-indigo-300 font-extrabold text-lg animate-fade-in">${reasons[Math.floor(Math.random() * reasons.length)]}</span>`; showToast('사유가 결정되었습니다! 결재를 올려볼까요? 😉'); }
            }, 50);
        }

        // 저장된 값이 없을 때 기본 할 일로 시작 (이전엔 기본 항목 체크/삭제 시 목록이 통째로 사라지던 버그)
        function getBoardTasks() { const t = Storage.get('board_tasks', null); return t && typeof t === 'object' && !Array.isArray(t) ? t : {}; }

        function renderToolsBoard(container, initialParam = null) {
            let sharedNotice = '';
            if (initialParam && String(initialParam).startsWith('bundle:')) {
                const bundle = sanitizeBundle(decodeSharePayload(initialParam));
                router.param = null;
                try { history.replaceState(null, '', buildHash('tools-board', null)); } catch (_) {}
                if (bundle) setTimeout(() => openBundlePreview(bundle), 0);
                else showToast('공유 묶음을 읽지 못했어요. 링크가 잘리지 않았는지 확인해 주세요.', 'error');
            }
            if (initialParam && String(initialParam).startsWith('share:')) {
                const decoded = decodeSharePayload(initialParam);
                const ownTasks = Storage.get('board_tasks', null);
                const hasOwn = ownTasks && typeof ownTasks === 'object' && !Array.isArray(ownTasks) && Object.values(ownTasks).some(t => t && String(t.title || '').trim());
                const keepOwn = decoded && hasOwn && !confirm(`공유받은 보드 '${String(decoded.title || '').slice(0, 60)}'(${(decoded.items || []).length}개)를 불러오면 지금 저장된 내 보드(${Object.keys(ownTasks).length}개)가 바뀝니다. 불러올까요?\n(취소하면 내 보드를 그대로 둡니다. 먼저 '메신저용 복사'로 내 보드를 보관해 둘 수 있어요.)`);
                if (keepOwn) {
                    router.param = null;
                    try { history.replaceState(null, '', buildHash('tools-board', null)); } catch (_) {}
                    sharedNotice = '<div class="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300">공유받은 보드를 불러오지 않고 내 보드를 그대로 두었습니다.</div>';
                } else if (decoded && decoded.title && Array.isArray(decoded.items) && decoded.items.length) {
                    const importedTasks = {};
                    decoded.items.slice(0, 50).forEach((it, idx) => {
                        if (it && typeof it.title === 'string') importedTasks['s_' + idx] = { title: it.title.slice(0, 120), done: !!it.done };
                    });
                    if (Storage.set('board_title', String(decoded.title).slice(0, 60)) && Storage.set('board_tasks', importedTasks)) {
                        sharedNotice = `<div class="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300"><i class="fa-solid fa-circle-check mr-1"></i>동료 선생님이 공유한 '${escapeHTML(decoded.title)}' 태스크 보드를 불러왔습니다!</div>`;
                        router.param = null;
                        try { history.replaceState(null, '', buildHash('tools-board', null)); } catch (_) {}
                    }
                }
            }
            const tasks = getBoardTasks();
            container.innerHTML = `
                <div class="space-y-6 animate-fade-in">
                    <div class="flex flex-col md:flex-row md:justify-between md:items-center gap-4">
                        <div><h2 class="text-2xl font-bold mb-1 text-slate-900 dark:text-white">업무 체크리스트</h2><p class="text-sm text-slate-500 dark:text-slate-400">굵직한 행사의 세부 업무를 관리하고 동학년 선생님들과 링크·텍스트로 공유하세요.</p></div>
                        <div class="flex gap-2 shrink-0 items-center">
                            <button type="button" data-act="addBoardTask" class="min-h-[44px] px-4 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold rounded-xl shadow transition">+ 새 할 일 추가</button>
                            <details class="search-tools-menu relative"><summary class="min-h-[44px] px-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-sm font-bold text-slate-700 dark:text-slate-200 cursor-pointer list-none"><i class="fa-solid fa-share-nodes" aria-hidden="true"></i>공유 ▾</summary>
                                <div class="search-tools-pop absolute right-0 z-20 mt-1 p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg flex flex-col gap-1 min-w-[190px]">
                                    <button type="button" data-act="copyBoardAsText" class="min-h-[44px] w-full text-left px-3 rounded-lg text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"><i class="fa-regular fa-copy mr-1.5" aria-hidden="true"></i>메신저용 복사</button>
                                    <button type="button" data-act="shareBoardTasks" class="min-h-[44px] w-full text-left px-3 rounded-lg text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"><i class="fa-solid fa-link mr-1.5" aria-hidden="true"></i>동학년 링크 공유</button>
                                    <button type="button" data-act="openBundleBuilder" class="min-h-[44px] w-full text-left px-3 rounded-lg text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"><i class="fa-solid fa-box-open mr-1.5" aria-hidden="true"></i>묶음 공유</button>
                                    <button type="button" data-act="promptImportSharedBoard" class="min-h-[44px] w-full text-left px-3 rounded-lg text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"><i class="fa-solid fa-file-import mr-1.5" aria-hidden="true"></i>공유 코드 입력</button>
                                </div>
                            </details>
                        </div>
                    </div>
                    ${sharedNotice}

                    <div class="bg-slate-100 dark:bg-slate-800/50 p-4 rounded-2xl flex flex-col md:flex-row items-center gap-3 w-full">
                        <span class="text-xs font-bold text-slate-500 dark:text-slate-400 shrink-0"><i class="fa-solid fa-download"></i> 템플릿 불러오기</span>
                        <div class="flex flex-nowrap gap-2 overflow-x-auto w-full hide-scrollbar pr-4">
                            <button data-act="loadBoardPreset" data-arg="newSemester" class="shrink-0 whitespace-nowrap min-h-[44px] px-3.5 bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-sm font-bold rounded-lg shadow-sm border border-slate-200 dark:border-slate-600 hover:text-emerald-600 dark:hover:text-emerald-400 transition">3월 신학기 첫 주</button>
                            <button data-act="loadBoardPreset" data-arg="openClass" class="shrink-0 whitespace-nowrap min-h-[44px] px-3.5 bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-sm font-bold rounded-lg shadow-sm border border-slate-200 dark:border-slate-600 hover:text-emerald-600 dark:hover:text-emerald-400 transition">공개 수업 세팅</button>
                            <button data-act="loadBoardPreset" data-arg="fieldTrip" class="shrink-0 whitespace-nowrap min-h-[44px] px-3.5 bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-sm font-bold rounded-lg shadow-sm border border-slate-200 dark:border-slate-600 hover:text-emerald-600 dark:hover:text-emerald-400 transition">현장체험학습 인솔</button>
                            <button data-act="loadBoardPreset" data-arg="sportsDay" class="shrink-0 whitespace-nowrap min-h-[44px] px-3.5 bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-sm font-bold rounded-lg shadow-sm border border-slate-200 dark:border-slate-600 hover:text-emerald-600 dark:hover:text-emerald-400 transition">가을 체육대회</button>
                            <button data-act="loadBoardPreset" data-arg="recordsEnd" class="shrink-0 whitespace-nowrap min-h-[44px] px-3.5 bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-sm font-bold rounded-lg shadow-sm border border-slate-200 dark:border-slate-600 hover:text-emerald-600 dark:hover:text-emerald-400 transition">학기말 생기부 마감</button>
                            <div class="shrink-0 w-2"></div>
                        </div>
                    </div>

                    <div class="bg-white dark:bg-slate-800 rounded-3xl p-6 border border-slate-200/80 dark:border-slate-700 shadow-sm">
                        <div class="flex items-center gap-2 mb-6 pb-4 border-b border-slate-100 dark:border-slate-700">
                            <i class="fa-solid fa-thumbtack text-emerald-500"></i>
                            <input type="text" id="board-title" value="${escapeHTML(Storage.get('board_title', ''))}" data-on-change="Storage.set('board_title', this.value)" placeholder="보드 이름 (예: 운동부 대회 출전 준비)" aria-label="보드 이름" class="text-lg font-bold bg-transparent border-none outline-none w-full text-slate-900 dark:text-white" placeholder="프로젝트 이름">
                        </div>
                        <div id="board-list" class="space-y-3"></div>
                    </div>
                </div>
            ` + FOOTER_HTML;
            renderBoardTasks(tasks);
        }

        function shareBoardTasks() {
            const title = String(Storage.get('board_title', '') || '').trim() || '태스크 보드';
            const tasks = getBoardTasks();
            const items = Object.values(tasks).map(t => ({ title: t.title || '', done: !!t.done }));
            if (!items.some(t => t.title.trim())) { showToast('공유할 할 일을 먼저 적어 주세요.', 'error'); return; }
            const code = encodeSharePayload({ type: 'board', title, items });
            if (!code) { showToast('공유 링크를 만들지 못했습니다.', 'error'); return; }
            const shareUrl = `${location.href.split('#')[0]}#view=tools-board&param=${encodeURIComponent('share:' + code)}`;
            copyText(shareUrl, `'${title}' 태스크 보드 공유 링크를 복사했습니다! 동학년 메신저에 공유하세요.`);
        }
        // ---- 동학년 공유 묶음: 보드 + 양식 + 일정을 한 링크로 (서버 없이 링크 안에 담음) ----
        function sanitizeBundle(b) {
            if (!b || typeof b !== 'object' || b.type !== 'bundle') return null;
            const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
            const out = { name: str(b.name, 60) || '공유 묶음', board: null, tpls: [], builtin: [], dates: [] };
            if (b.board && typeof b.board === 'object' && Array.isArray(b.board.items)) {
                const items = b.board.items.filter(it => it && typeof it.title === 'string' && it.title.trim()).slice(0, 50).map(it => ({ title: it.title.slice(0, 120), done: !!it.done }));
                if (items.length) out.board = { title: str(b.board.title, 60) || out.name, items };
            }
            if (Array.isArray(b.tpls)) out.tpls = b.tpls.filter(t => t && typeof t.title === 'string' && typeof t.content === 'string' && t.title.trim()).slice(0, 3).map(t => ({ title: t.title.slice(0, 60), content: t.content.slice(0, 5000) }));
            if (Array.isArray(b.builtin)) out.builtin = [...new Set(b.builtin.filter(id => typeof id === 'string' && DOC_TEMPLATES.some(t => t.id === id)))].slice(0, 5);
            if (Array.isArray(b.dates)) out.dates = b.dates.filter(d => d && typeof d.title === 'string' && d.title.trim() && validBackupDate(d.date)).slice(0, 5).map(d => ({ title: d.title.slice(0, 60), date: d.date }));
            return out.board || out.tpls.length || out.builtin.length || out.dates.length ? out : null;
        }
        function openBundleBuilder() {
            const m = document.getElementById('setup-wizard-modal'); const c = document.getElementById('setup-wizard-content'); if (!m || !c) return;
            const tasks = Object.values(getBoardTasks()).filter(t => t && String(t.title || '').trim());
            const boardTitle = String(Storage.get('board_title', '') || '').trim();
            const customs = getCustomTemplates();
            const f = 'mt-1 w-full p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100';
            c.innerHTML = `
                <div class="space-y-4">
                    <div class="flex items-start justify-between gap-3">
                        <div><h3 id="setup-wizard-title" class="text-xl font-black text-slate-900 dark:text-white">동학년 공유 묶음 만들기</h3><p class="text-xs text-slate-600 dark:text-slate-300 mt-1">행사 하나에 필요한 보드·양식·일정을 링크 하나로 보내요. 내용은 링크 안에만 담기고 서버로 보내지 않아요. 학생 이름 같은 개인정보는 넣지 마세요.</p></div>
                        <button type="button" data-act="closeSetupWizard" aria-label="닫기" class="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <label class="block text-xs font-bold text-slate-700 dark:text-slate-200">묶음 이름<input id="bd-name" maxlength="60" value="${escapeHTML(boardTitle || '')}" placeholder="예: 가을 체육대회 준비 세트" class="${f}"></label>
                    <label class="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100 ${tasks.length ? '' : 'opacity-50'}"><input id="bd-board" type="checkbox" ${tasks.length ? 'checked' : 'disabled'} class="w-4 h-4"> 지금 태스크 보드${tasks.length ? ` (${escapeHTML(boardTitle || '태스크 보드')} · ${tasks.length}개)` : ' (할 일이 없어요)'}</label>
                    <fieldset class="space-y-1.5"><legend class="text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">양식 (최대 3개, 내 양식은 내용까지 담김)</legend>
                        <div class="max-h-40 overflow-y-auto space-y-1 p-2 rounded-xl border border-slate-200 dark:border-slate-700">${[...customs.map(t => ({ id: t.id, title: t.title, mine: true })), ...DOC_TEMPLATES.map(t => ({ id: t.id, title: t.title }))].map(t => `<label class="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200"><input type="checkbox" class="bd-tpl w-4 h-4" value="${escapeHTML(t.id)}" data-mine="${t.mine ? 1 : 0}" data-on-change="limitBundleTemplates(this)"> ${t.mine ? '<b>[내 양식]</b> ' : ''}${escapeHTML(t.title)}</label>`).join('')}</div>
                    </fieldset>
                    <fieldset class="space-y-2"><legend class="text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">일정 (선택, 최대 3개 — 받는 사람의 '이번 주 할 일'에 들어가요)</legend>
                        ${[0, 1, 2].map(i => `<div class="grid grid-cols-[1fr_auto] gap-2"><input class="bd-date-title ${f} !mt-0" maxlength="60" placeholder="예: 체육대회 물품 신청 마감" aria-label="일정 ${i + 1} 이름"><input type="date" class="bd-date ${f} !mt-0" aria-label="일정 ${i + 1} 날짜"></div>`).join('')}
                    </fieldset>
                    <div class="flex justify-end"><button type="button" data-act="copyBundleLink" class="px-4 py-2 rounded-xl bg-violet-700 text-white text-sm font-bold"><i class="fa-solid fa-link mr-1"></i>묶음 링크 복사</button></div>
                </div>`;
            m.classList.remove('hidden');
        }
        function copyBundleLink() {
            const name = (document.getElementById('bd-name')?.value || '').trim();
            const bundle = { type: 'bundle', v: 1, name: name || '동학년 공유 묶음' };
            if (document.getElementById('bd-board')?.checked) bundle.board = { title: String(Storage.get('board_title', '') || '').trim() || bundle.name, items: Object.values(getBoardTasks()).filter(t => t && String(t.title || '').trim()).map(t => ({ title: t.title, done: !!t.done })) };
            const picked = [...document.querySelectorAll('.bd-tpl:checked')];
            const customs = getCustomTemplates();
            bundle.tpls = picked.filter(x => x.dataset.mine === '1').map(x => customs.find(t => t.id === x.value)).filter(Boolean).map(t => ({ title: t.title, content: t.content }));
            bundle.builtin = picked.filter(x => x.dataset.mine !== '1').map(x => x.value);
            const titles = [...document.querySelectorAll('.bd-date-title')], dates = [...document.querySelectorAll('.bd-date')];
            bundle.dates = titles.map((el, i) => ({ title: el.value.trim(), date: dates[i]?.value || '' })).filter(d => d.title && validBackupDate(d.date));
            if (titles.some((el, i) => el.value.trim() && !validBackupDate(dates[i]?.value || ''))) { showToast('이름을 적은 일정은 날짜도 골라 주세요.', 'error'); return; }
            if (!sanitizeBundle(bundle)) { showToast('담을 보드·양식·일정을 하나 이상 골라 주세요.', 'error'); return; }
            const code = encodeSharePayload(bundle);
            if (!code) { showToast('링크를 만들지 못했어요.', 'error'); return; }
            const url = `${location.href.split('#')[0]}#view=tools-board&param=${encodeURIComponent('bundle:' + code)}`;
            if (url.length > 12000) { showToast('묶음이 너무 커요. 내 양식을 줄이거나 빼 주세요.', 'error'); return; }
            copyText(url, `'${bundle.name}' 묶음 링크를 복사했어요. 동학년 메신저에 붙여 넣으세요.`);
            closeSetupWizard();
        }
        function openBundlePreview(bundle) {
            const m = document.getElementById('setup-wizard-modal'); const c = document.getElementById('setup-wizard-content'); if (!m || !c) return;
            const fmt = s => { const d = parseYMD(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
            c.innerHTML = `
                <div class="space-y-4">
                    <div class="flex items-start justify-between gap-3">
                        <div><span class="text-xs font-bold px-2.5 py-1 rounded-full bg-violet-50 dark:bg-violet-900/40 text-violet-800 dark:text-violet-200">공유받은 묶음</span><h3 id="setup-wizard-title" class="text-xl font-black text-slate-900 dark:text-white mt-1.5">${escapeHTML(bundle.name)}</h3><p class="text-xs text-slate-600 dark:text-slate-300 mt-1">가져올 것만 골라 주세요. 미리 보기만 하고 닫아도 아무것도 바뀌지 않아요.</p></div>
                        <button type="button" data-act="closeSetupWizard" aria-label="닫기" class="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    ${bundle.board ? `<label class="block p-3 rounded-xl border border-slate-200 dark:border-slate-700"><span class="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white"><input id="bp-board" type="checkbox" checked class="w-4 h-4"> 태스크 보드 · ${escapeHTML(bundle.board.title)} (${bundle.board.items.length}개)</span><ul class="mt-1.5 pl-6 list-disc text-xs text-slate-600 dark:text-slate-300 max-h-28 overflow-y-auto">${bundle.board.items.map(it => `<li>${escapeHTML(it.title)}</li>`).join('')}</ul><span class="block mt-1 text-[11px] text-rose-700 dark:text-rose-300">가져오면 지금 내 보드를 바꿔요.</span></label>` : ''}
                    ${bundle.tpls.length || bundle.builtin.length ? `<div class="p-3 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1"><p class="text-sm font-bold text-slate-900 dark:text-white">양식</p>${bundle.tpls.map((t, i) => `<label class="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200"><input type="checkbox" class="bp-tpl w-4 h-4" value="${i}" checked> [내 양식으로 추가] ${escapeHTML(t.title)}</label>`).join('')}${bundle.builtin.map(id => `<p class="text-xs text-slate-700 dark:text-slate-200">· [기본 양식] ${escapeHTML(DOC_TEMPLATES.find(t => t.id === id)?.title || id)} — <button type="button" data-id="${escapeHTML(id)}" data-on-click="closeSetupWizard(); router.navigate('tools-doc', this.dataset.id)" class="font-bold text-blue-700 dark:text-blue-300 hover:underline">열기</button></p>`).join('')}</div>` : ''}
                    ${bundle.dates.length ? `<div class="p-3 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1"><p class="text-sm font-bold text-slate-900 dark:text-white">일정 → 이번 주 할 일</p>${bundle.dates.map((d, i) => `<label class="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200"><input type="checkbox" class="bp-date w-4 h-4" value="${i}" checked> ${escapeHTML(d.title)} · ${fmt(d.date)}</label>`).join('')}</div>` : ''}
                    <div class="flex justify-end gap-2"><button type="button" data-act="closeSetupWizard" class="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-bold">닫기</button><button type="button" id="bp-import" class="px-4 py-2 rounded-xl bg-violet-700 text-white text-sm font-bold">고른 것 가져오기</button></div>
                </div>`;
            document.getElementById('bp-import').onclick = () => importBundle(bundle);
            m.classList.remove('hidden');
        }
        function importBundle(bundle) {
            const done = [];
            if (bundle.board && document.getElementById('bp-board')?.checked) {
                const t = {}; bundle.board.items.forEach((it, i) => { t['s_' + i] = it; });
                if (Storage.set('board_title', bundle.board.title) && Storage.set('board_tasks', t)) done.push(`보드 ${bundle.board.items.length}개`);
            }
            const tplIdx = [...document.querySelectorAll('.bp-tpl:checked')].map(x => Number(x.value));
            if (tplIdx.length) {
                const list = getCustomTemplates(); let added = 0;
                for (const i of tplIdx) { const t = bundle.tpls[i]; if (!t || list.length >= 50) continue; if (list.some(x => x.title === t.title && x.content === t.content)) continue; list.push({ id: 'c' + Date.now().toString(36) + i, title: t.title, content: t.content }); added++; }
                if (added && Storage.set('custom_templates', list)) done.push(`내 양식 ${added}개`);
            }
            const dateIdx = [...document.querySelectorAll('.bp-date:checked')].map(x => Number(x.value));
            if (dateIdx.length) {
                const list = replyDeadlines(); let added = 0;
                for (const i of dateIdx) { const d = bundle.dates[i]; if (!d || list.some(x => x.title === d.title && x.date === d.date)) continue; list.push({ title: d.title, date: d.date, done: false }); added++; }
                if (added && Storage.set('reply_deadlines', list.slice(-30))) done.push(`일정 ${added}개`);
            }
            closeSetupWizard();
            showToast(done.length ? `가져왔어요: ${done.join(', ')}` : '가져온 것이 없어요.', done.length ? 'success' : 'info');
            router.render();
        }
        function promptImportSharedBoard() {
            const raw = prompt('동료 선생님께 받은 태스크 보드 공유 링크나 코드를 붙여넣어 주세요:');
            if (!raw || !raw.trim()) return;
            const decoded = decodeSharePayload(raw.trim());
            if (decoded && decoded.type === 'bundle') { router.navigate('tools-board', 'bundle:' + encodeSharePayload(decoded)); return; }
            if (!decoded || !decoded.title || !Array.isArray(decoded.items)) { showToast('유효한 태스크 보드 공유 코드가 아닙니다.', 'error'); return; }
            router.navigate('tools-board', 'share:' + encodeSharePayload({ type: 'board', title: decoded.title, items: decoded.items }));
        }
        function copyBoardAsText() {
            const title = String(Storage.get('board_title', '') || '').trim() || '태스크 보드';
            const tasks = getBoardTasks();
            const items = Object.values(tasks);
            const lines = items.map(t => `${t.done ? '☑' : '☐'} ${t.title || '(내용 없음)'}`);
            const htmlTable = `<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-family:'Malgun Gothic',sans-serif;font-size:11pt"><thead><tr style="background:#f1f5f9"><th>완료</th><th>[${escapeHTML(title)}] 할 일 항목</th></tr></thead><tbody>${items.map(t => `<tr><td align="center">${t.done ? '☑' : '☐'}</td><td>${escapeHTML(t.title || '(내용 없음)')}</td></tr>`).join('')}</tbody></table>`;
            copyRichTable(`[${title}]\n${lines.join('\n')}`, htmlTable, '메신저·문서 붙여넣기용 체크리스트(표 서식 포함)를 복사했습니다.');
        }

        function loadBoardPreset(type) {
            if(!confirm('현재 작성된 목록이 지워지고 템플릿이 불러와집니다. 진행할까요?')) return;
            let presetTitle = ''; let presetTasks = {};
            if(type === 'newSemester') { presetTitle = '3월 신학기 첫 주 체크리스트'; presetTasks = { 'p1': {title:'나이스 학급 편성 및 출석부 명렬표 출력', done:false}, 'p2': {title:'학생 응급연락망·알레르기·특이사항 조사서 배부', done:false}, 'p3': {title:'학급 규칙·1인 1역 정하기 및 사물함 번호표 부착', done:false}, 'p4': {title:'주간 시간표 입력 및 전담 시간표 확인', done:false}, 'p5': {title:'교과서 배부 및 학부모 총회 안내장 발송', done:false} }; }
            else if(type === 'openClass') { presetTitle = '동료장학 및 학부모 공개수업 준비'; presetTasks = { 'p1': {title:'수업 지도안 작성 및 내부 결재', done:false}, 'p2': {title:'학부모 안내장(참관 희망서) 발송', done:false}, 'p3': {title:'교실 환경 미화 및 게시물 정비', done:false}, 'p4': {title:'당일 다과 및 참관록 준비', done:false} }; }
            else if(type === 'fieldTrip') { presetTitle = '현장체험학습 인솔 사전·사후 점검'; presetTasks = { 'p1': {title:'사전답사 실시 및 내부결재(안전대책 포함)', done:false}, 'p2': {title:'차량·장소 계약 의뢰 및 학부모 동의서 취합', done:false}, 'p3': {title:'사전 안전교육 실시 및 구급낭·비상연락망 점검', done:false}, 'p4': {title:'다녀온 후 결과보고 및 정산 서류 제출', done:false} }; }
            else if(type === 'sportsDay') { presetTitle = '가을 체육대회(운동회) 세팅'; presetTasks = { 'p1': {title:'학년군별 경기 종목 확정', done:false}, 'p2': {title:'필요 체육 물품 에듀파인 품의', done:false}, 'p3': {title:'학부모회 도우미 협조 요청 공문', done:false}, 'p4': {title:'당일 우천 시 플랜B 및 동선 계획', done:false} }; }
            else if(type === 'recordsEnd') { presetTitle = '학기말 생활기록부 마감 점검'; presetTasks = { 'p1': {title:'출결 마감 및 증빙 서류 확인', done:false}, 'p2': {title:'교과 세특 및 창체 특기사항 입력', done:false}, 'p3': {title:'행동특성 및 종합의견 기재', done:false}, 'p4': {title:'동학년 선생님들과 상호 크로스체크', done:false} }; }
            if (!Storage.set('board_title', presetTitle) || !Storage.set('board_tasks', presetTasks)) return;
            showToast('템플릿을 성공적으로 불러왔습니다.'); router.render();
        }

        function renderBoardTasks(tasks) {
            const list = document.getElementById('board-list'); if(!list) return;
            const keys = Object.keys(tasks);
            if(keys.length === 0) { list.innerHTML = `<p class="text-sm text-slate-400 dark:text-slate-500 text-center py-6 leading-relaxed">아직 할 일이 없어요.<br>위에서 템플릿을 고르거나 <b>+ 새 할 일 추가</b>를 눌러 시작하세요.</p>`; return; }
            list.innerHTML = keys.map(k => `
                <div class="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 group transition hover:border-emerald-300 dark:hover:border-emerald-500">
                    <div class="flex items-center gap-3 w-full">
                        <input type="checkbox" data-id="${escapeHTML(k)}" ${tasks[k].done ? 'checked' : ''} data-on-change="toggleBoardTask(this.dataset.id)" class="w-5 h-5 rounded text-emerald-600 border-slate-300 dark:border-slate-600 cursor-pointer">
                        <input type="text" data-id="${escapeHTML(k)}" value="${escapeHTML(tasks[k].title)}" data-on-change="updateBoardTaskTitle(this.dataset.id, this.value)" placeholder="할 일을 입력하세요" class="bg-transparent border-none outline-none w-full text-sm font-medium ${tasks[k].done ? 'text-slate-400 dark:text-slate-500 line-through' : 'text-slate-800 dark:text-slate-200'}">
                    </div>
                    <button data-id="${escapeHTML(k)}" data-act="deleteBoardTask" data-arg-key="id" class="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 transition" aria-label="삭제"><i class="fa-solid fa-trash"></i></button>
                </div>
            `).join('');
        }

        function toggleBoardTask(id) { const tasks = getBoardTasks(); if(tasks[id]) tasks[id].done = !tasks[id].done; Storage.set('board_tasks', tasks); renderBoardTasks(tasks); }
        function updateBoardTaskTitle(id, title) { const tasks = getBoardTasks(); if(tasks[id]) tasks[id].title = title; Storage.set('board_tasks', tasks); }
        function deleteBoardTask(id) {
            const before = getBoardTasks(); const tasks = { ...before }; const title = String(tasks[id]?.title || '').trim();
            delete tasks[id]; if (!Storage.set('board_tasks', tasks)) return; renderBoardTasks(tasks);
            deleteWithUndo(title ? `'${title.slice(0, 20)}'을(를) 지웠어요.` : '할 일을 지웠어요.', () => { if (!Storage.set('board_tasks', before)) return false; renderBoardTasks(before); });
        }
        function addBoardTask() {
            const tasks = getBoardTasks();
            tasks['t_' + Date.now()] = { title: '', done: false };
            Storage.set('board_tasks', tasks);
            renderBoardTasks(tasks);
            setTimeout(() => {
                const inputs = document.querySelectorAll('#board-list input[type="text"]');
                if(inputs.length > 0) inputs[inputs.length - 1].focus();
            }, 50);
        }

        function renderToolsEdutech(container) {
            container.innerHTML = `
                <div class="space-y-6 animate-fade-in">
                    <div><h2 class="text-2xl font-bold mb-1 text-slate-900 dark:text-white">에듀테크 큐레이션</h2><p class="text-sm text-slate-500 dark:text-slate-400">수업 적용 AI 및 프롬프트 추천</p></div>
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                        ${EDUTECH_TOOLS.map((tool, i) => `
                            <div class="bg-white dark:bg-slate-800 p-6 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm flex flex-col justify-between">
                                <div class="mb-4">
                                    <div class="flex justify-between items-start mb-2"><h3 class="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-solid fa-cube text-blue-500"></i> ${tool.name}</h3><a href="${tool.url}" target="_blank" rel="noopener noreferrer" class="min-h-[40px] inline-flex items-center text-xs bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 px-2 py-1 rounded font-bold">바로가기</a></div>
                                    <p class="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-4">${tool.desc}</p>
                                    <div class="bg-slate-50 dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-700 relative group">
                                        <span class="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block mb-1">추천 프롬프트 예시</span>
                                        <p class="text-sm italic pr-8 text-slate-700 dark:text-slate-300">"${tool.prompt}"</p>
                                        <button data-on-click="copyEdutechPrompt(${i})" class="min-h-[40px] min-w-[40px] absolute top-2 right-2 p-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-500 hover:text-blue-500 shadow-sm transition" aria-label="프롬프트 복사"><i class="fa-solid fa-copy"></i></button>
                                    </div>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            ` + FOOTER_HTML;
        }

        let searchDisplayLimit = 60; let currentCategoryFilter = '전체'; let selectedAutocompleteIdx = -1;

        function rememberSearchResults() {
            if (router.current !== 'search' || parseHash().view !== 'search' || isModalOpen()) return;
            const input = document.getElementById('main-search-input');
            if (!input) return;
            const searchResults = {
                query: input.value,
                category: currentCategoryFilter,
                limit: searchDisplayLimit,
                sort: document.getElementById('sort-select').value,
                top: document.getElementById('app-view').scrollTop,
                filtersLeft: document.getElementById('search-filters').scrollLeft,
            };
            try {
                history.replaceState({ ...history.state, searchResults }, '');
            } catch (_) { /* The current search remains usable if browser history is unavailable. */ }
        }
        const rememberSearchAfterIdle = debounce(rememberSearchResults, 400);

        function renderSearch(container, initialQuery = '', savedResults = null) {
            const queryStr = savedResults?.query ?? (initialQuery === 'null' ? '' : initialQuery ?? '');
            currentCategoryFilter = savedResults?.category ?? '전체';
            searchDisplayLimit = savedResults?.limit ?? 60;
            if (queryStr && !savedResults) saveRecentSearch(queryStr);

            container.innerHTML = `
                <div class="search-page${savedResults ? '' : ' animate-fade-in'}">
                    <div><h2 class="text-2xl font-bold mb-1 text-slate-900 dark:text-white">검색</h2><p class="editorial-help">교직 용어, 초성, 일상 문장으로 검색할 수 있어요.</p></div>
                    <div class="editorial-search-panel p-4 rounded-2xl shadow-sm space-y-3 relative w-full">
                        <div class="relative">
                            <input type="text" id="main-search-input" aria-label="교직어·상황 검색" enterkeyhint="search" value="${escapeHTML(queryStr)}" placeholder="${narrowScreen() ? '용어·초성·일상어 검색' : "용어, 초성, 일상어('학생이 다쳤어요', '물건 살 때') 검색..."}" class="editorial-field w-full py-3.5 rounded-xl" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="autocomplete-box">
                            <i class="fa-solid fa-magnifying-glass absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"></i>
                            <div class="search-input-actions">
                                <button type="button" data-act="clearSearch" id="clear-search-btn" class="editorial-field-action hidden" aria-label="검색어 지우기"><i class="fa-solid fa-circle-xmark"></i></button>
                                <button type="button" data-act="startVoiceSearch" data-arg="main-search-input" class="editorial-field-action" title="음성으로 검색" aria-label="음성으로 검색"><i class="fa-solid fa-microphone"></i></button>
                            </div>
                            <div id="autocomplete-box" class="absolute left-0 right-0 top-full mt-2 bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 hidden z-30 overflow-y-auto max-h-60 hide-scrollbar"></div>
                        </div>

                        <!-- 일상 대화형 검색어 예시 칩 (1줄 스크롤) -->
                        <div id="quick-search-examples" class="scroll-fade flex flex-nowrap items-center gap-1.5 overflow-x-auto hide-scrollbar text-xs">
                            <span class="shrink-0 font-extrabold text-slate-400 dark:text-slate-500 mr-1"><i class="fa-solid fa-comment-dots mr-1" aria-hidden="true"></i>일상어 바로찾기:</span>
                            ${QUICK_CONVERSATIONAL_CHIPS.map(chip => `<button type="button" data-q="${escapeHTML(chip.query)}" data-act="applyQuickSearchChip" data-arg-key="q" class="shrink-0 min-h-[40px] px-3 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold transition">${escapeHTML(chip.label)}</button>`).join('')}
                        </div>
                        <div id="abbr-examples" class="flex flex-nowrap items-center gap-1.5 overflow-x-auto hide-scrollbar scroll-fade text-xs mt-2"><span class="shrink-0 font-extrabold text-slate-500 dark:text-slate-400 mr-1"><i class="fa-solid fa-font mr-1" aria-hidden="true"></i>자주 듣는 줄임말:</span>${ABBR_CHIPS.map(w => `<button type="button" data-w="${escapeHTML(w)}" data-act="openAbbr" data-arg-key="w" class="shrink-0 min-h-[40px] px-3 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold">${escapeHTML(w)}</button>`).join('')}</div>

                    </div>
                    <div id="search-smart-answer" class="hidden"></div>
                    <p id="search-guess" class="hidden px-1 text-sm font-semibold text-slate-700 dark:text-slate-200" role="status"></p>
                    <div id="search-featured-result" class="hidden"></div>
                    <div id="search-related-results" class="space-y-4 hidden"></div>
                    <div id="search-filters" class="search-filters scroll-fade" role="group" aria-label="검색 필터">
                        <button type="button" data-act="filterCategory" data-arg-key="cat" class="cat-btn" data-cat="전체" data-label="전체">전체 (${new Set(DB.map(item => canonicalTermId(item.id))).size})</button>
                        ${Object.entries(ROLE_PRESETS).map(([key, preset]) => `<button type="button" data-act="filterCategory" data-arg-key="cat" class="cat-btn" data-cat="${escapeHTML(key)}" data-label="${escapeHTML(preset.label)}">${escapeHTML(preset.label)}</button>`).join('')}
                        ${FILTER_CATEGORIES.map(cat => `<button type="button" data-act="filterCategory" data-arg-key="cat" class="cat-btn" data-cat="${escapeHTML(cat)}" data-label="${escapeHTML(cat)}">${escapeHTML(cat)}</button>`).join('')}
                    </div>
                    <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 px-1">
                        <span id="result-count" aria-live="polite">교직어 ${new Set(DB.map(item => canonicalTermId(item.id))).size}개</span>
                        <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
                            <details class="search-tools-menu relative"><summary class="search-tool cursor-pointer list-none">도구 ▾</summary><div class="search-tools-pop absolute right-0 z-20 mt-1 p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg flex flex-col items-stretch gap-1.5 min-w-[160px]">
                            <button type="button" data-act="openCalcModal" class="search-tool">출석·병가 계산기</button>
                            <button type="button" data-act="printTermCheatSheet" data-arg="search" class="whitespace-nowrap shrink-0 px-2.5 sm:px-3 py-1 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg font-bold hover:bg-slate-200 transition" title="현재 목록을 A4 1장 요약표로 인쇄"><i class="fa-solid fa-print mr-1"></i>요약표 인쇄</button>
                            <button data-on-click="openRandomTerm()" class="whitespace-nowrap shrink-0 px-2.5 sm:px-3 py-1 bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 rounded-lg font-bold transition"><i class="fa-solid fa-dice"></i> 랜덤</button>
                            </div></details>
                            <select id="sort-select" aria-label="검색 결과 정렬" data-on-change="handleSearch()" class="whitespace-nowrap shrink-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg px-2 sm:px-2.5 py-1 focus:outline-none"><option value="accuracy">관련도순</option><option value="name">가나다순</option></select>
                        </div>
                    </div>
                    <h3 id="search-term-heading" class="text-sm font-bold text-slate-800 dark:text-slate-100 hidden">교직어</h3>
                    <div id="search-results-grid" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"></div>
                    <div id="load-more-container" class="text-center pt-4 hidden"><button data-on-click="showMoreResults()" class="px-6 py-2.5 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs rounded-xl">더 보기</button></div>
                </div>
            ` + FOOTER_HTML;
            const input = document.getElementById('main-search-input');
            if(input) {
                input.value = queryStr;
                input.addEventListener('input', debounce(() => { if (!input.isConnected) return; searchDisplayLimit = 60; handleSearch(); updateAutocomplete(input.value.trim()); }, 100));
                input.addEventListener('keydown', handleAcKeydown);
                input.addEventListener('blur', () => setTimeout(() => document.getElementById('autocomplete-box')?.classList.add('hidden'), 150));
            }
            document.getElementById('sort-select').value = savedResults?.sort ?? 'accuracy';
            syncSearchFilters();
            handleSearch();
            document.getElementById('search-filters').scrollLeft = savedResults?.filtersLeft ?? 0;
            container.scrollTo({ top: savedResults?.top ?? 0, behavior: 'instant' });
            if (savedResults) requestAnimationFrame(() => {
                if (input?.isConnected) container.scrollTo({ top: savedResults.top, behavior: 'instant' });
            });
            container.addEventListener('scroll', rememberSearchAfterIdle, { passive: true });
            // 휴대폰: 내려도 검색창이 위에 붙어 있고, 내려가면 예시 칩을 접어 공간 확보 (경계에서 깜빡이지 않게 여유를 둠)
            const panel = container.querySelector('.editorial-search-panel');
            if (panel) container.addEventListener('scroll', () => {
                if (!panel.isConnected) return;
                const y = container.scrollTop;
                if (y > 160) panel.classList.add('search-stuck'); else if (y < 40) panel.classList.remove('search-stuck');
            }, { passive: true });
        }

        // 검색어가 있으면 분류 버튼 숫자를 '이 검색어의 결과 수'로 (0개 분류는 흐리게), 없으면 전체 용어 수만
        function updateFilterCounts(query, allResults = null) {
            const buttons = document.querySelectorAll('#search-filters button[data-label]'); if (!buttons.length) return;
            const total = new Set(DB.map(item => canonicalTermId(item.id))).size;
            const all = query ? (allResults || rankTerms(query, '전체')) : null;
            buttons.forEach(button => {
                const cat = button.dataset.cat, label = button.dataset.label;
                if (!all) { button.textContent = cat === '전체' ? `${label} (${total})` : label; button.classList.remove('is-empty'); return; }
                const n = cat === '전체' ? all.length : all.filter(item => matchesCategoryOrRole(item, cat)).length;
                button.textContent = `${label} ${n}`;
                button.classList.toggle('is-empty', n === 0 && cat !== currentCategoryFilter);
            });
            // 결과가 있는 분류를 앞으로, 0개 분류는 뒤로 (검색어가 없으면 원래 순서)
            const bar = document.getElementById('search-filters');
            const list = [...bar.querySelectorAll('button[data-label]')];
            list.forEach((b, i) => { if (b.dataset.order === undefined) b.dataset.order = i; });
            const sorted = [...list].sort((x, y) => all ? (x.classList.contains('is-empty') - y.classList.contains('is-empty')) || (x.dataset.order - y.dataset.order) : x.dataset.order - y.dataset.order);
            if (sorted.some((b, i) => b !== list[i])) sorted.forEach(b => bar.appendChild(b));
        }
        function syncSearchFilters() {
            document.querySelectorAll('#search-filters button').forEach(button => {
                button.setAttribute('aria-pressed', String(button.dataset.cat === currentCategoryFilter));
            });
        }

        function filterCategory(cat) {
            currentCategoryFilter = cat;
            searchDisplayLimit = 60;
            syncSearchFilters();
            handleSearch();
        }

        function clearSearch() { const input = document.getElementById('main-search-input'); if(input) { input.value = ''; searchDisplayLimit = 60; handleSearch(); document.getElementById('autocomplete-box')?.classList.add('hidden'); input.focus(); } }
        function applyQuickSearchChip(q) {
            const input = document.getElementById('main-search-input');
            if (input) {
                input.value = q;
                searchDisplayLimit = 60;
                handleSearch();
                document.getElementById('autocomplete-box')?.classList.add('hidden');
            }
        }

        function updateAutocomplete(query) {
            const acBox = document.getElementById('autocomplete-box');
            if(!acBox) return;
            if (!query || document.querySelector('#search-featured-result article')) { acBox.classList.add('hidden'); return; }
            const qLower = normalizeSearch(query), qCompact = compactSearch(query);
            const seen = new Set();
            const matches = DB.filter(item => {
                const id = canonicalTermId(item.id);
                if (seen.has(id) || !(normalizeSearch(item._searchText).includes(qLower) || compactSearch(item._searchText).includes(qCompact) || compactSearch(item._chosung).includes(qCompact))) return false;
                seen.add(id); return true;
            }).map(canonicalTerm).slice(0, 8);
            selectedAutocompleteIdx = -1;
            if (matches.length === 0) { acBox.classList.add('hidden'); return; }
            acBox.innerHTML = matches.map((item, idx) => `<div data-on-mousedown="selectAutocomplete(${item.id})" data-on-click="selectAutocomplete(${item.id})" class="ac-item px-4 py-2.5 hover:bg-blue-50 dark:hover:bg-slate-700 text-xs font-medium cursor-pointer flex justify-between text-slate-800 dark:text-slate-200" data-index="${idx}"><span>${highlightText(item.keyword, query)}</span><span class="text-slate-400">${item.category}</span></div>`).join('');
            acBox.classList.remove('hidden');
        }

        function handleAcKeydown(e) {
            if (e.isComposing) return; // 한글 조합 중 Enter 중복 처리 방지
            const acBox = document.getElementById('autocomplete-box');
            const isOpen = acBox && !acBox.classList.contains('hidden');
            const items = isOpen ? acBox.querySelectorAll('.ac-item') : [];
            if(e.key === 'ArrowDown' && items.length) { e.preventDefault(); selectedAutocompleteIdx = Math.min(selectedAutocompleteIdx + 1, items.length - 1); updateAcHighlight(items); }
            else if(e.key === 'ArrowUp' && items.length) { e.preventDefault(); selectedAutocompleteIdx = Math.max(selectedAutocompleteIdx - 1, 0); updateAcHighlight(items); }
            else if(e.key === 'Enter') {
                if(items.length > 0 && selectedAutocompleteIdx >= 0 && selectedAutocompleteIdx < items.length) { e.preventDefault(); items[selectedAutocompleteIdx].dispatchEvent(new Event('mousedown')); }
                else { if(acBox) acBox.classList.add('hidden'); saveRecentSearch(e.target.value); }
            }
            else if(e.key === 'Escape') { if(acBox) acBox.classList.add('hidden'); }
        }

        function updateAcHighlight(items) { items.forEach((item, idx) => { if(idx === selectedAutocompleteIdx) { item.classList.add('bg-blue-50', 'dark:bg-slate-700'); item.scrollIntoView({ block: 'nearest' }); } else item.classList.remove('bg-blue-50', 'dark:bg-slate-700'); }); }
        function selectAutocomplete(id) {
            const item = DB.find(d => d.id === id); if (!item) return;
            const input = document.getElementById('main-search-input'); if(input) input.value = item.keyword;
            document.getElementById('autocomplete-box')?.classList.add('hidden');
            saveRecentSearch(item.keyword); searchDisplayLimit = 60; handleSearch();
        }

        function rankTerms(query, category = '전체', sort = 'accuracy', links) {
            query = normalizeSearch(query);
            links = links || (query ? searchLinks(query) : undefined);
            // 낱말 첫머리에 있고 뒤에 조사·접미사·띄어쓰기가 오는 경우만 '그 낱말'로 봄
            const shortQuery = /^[가-힣]{2}$/.test(query) ? new RegExp(`(?:^|[^가-힣])${query}(?=$|[^가-힣]|[은는이가을를의에와과도만로나]|으로|부터|까지|에서|하|한|해|했|할|비|일|별|용|상|중|실|자|시|표|서|장|금|액|율|법|권)`) : null;
            let scoredResults = DB.map(item => {
                if (!matchesCategoryOrRole(item, category)) return { item, score: -1 };
                if (!query) return { item, score: 0 };
                if (links?.except?.includes(canonicalTermId(item.id))) return { item, score: -1 }; // 글자만 겹치는 엉뚱한 용어 (예: 버스 → 메타버스)
                let score = 0; const qLower = query; const kwLower = normalizeSearch(item.keyword);
                if (kwLower === qLower) score += 200; if (kwLower.startsWith(qLower)) score += 100; if (kwLower.includes(qLower)) score += 70;
                if (compactSearch(item.keyword) === compactSearch(query)) score += 180;
                if (compactSearch(item._chosung).includes(compactSearch(query))) score += 60; if ((item.aliases||[]).some(a => a.toLowerCase().includes(qLower))) score += 50;
                if ((item.aliases||[]).some(a => compactSearch(a) === compactSearch(query))) score += 150; // 별칭과 정확히 같으면 (예: 생기부 → 학교생활기록부)
                if ((item.tags||[]).some(t => t.toLowerCase().includes(qLower))) score += 40; if (item.simple.toLowerCase().includes(qLower)) score += 30;
                if (item.description.toLowerCase().includes(qLower)) score += 15; if ((item.situations||[]).some(s => s.toLowerCase().includes(qLower))) score += 10;
                if (compactSearch(item._searchText).includes(compactSearch(query))) score += 25;
                // 두 글자 이하 검색어가 설명 글 속 다른 낱말의 일부일 뿐이면 제외 (예: 청소 → '청소년')
                if (score > 0 && score <= 80 && shortQuery && !shortQuery.test(`${item.keyword} ${(item.aliases || []).join(' ')} ${(item.tags || []).join(' ')} ${item.simple} ${item.description} ${(item.situations || []).join(' ')} ${item.tip || ''}`.toLowerCase()) && !kwLower.includes(qLower)) score = 0;
                // 여러 단어 검색(예: 학부모 민원): 붙여서 맞는 곳이 없어도 단어가 모두 들어 있으면 결과에 포함
                if (!score && query.includes(' ')) {
                    const words = query.split(' ').filter(w => w.length >= 2);
                    const text = compactSearch(item._searchText), kw = compactSearch(item.keyword);
                    if (words.length >= 2 && words.every(w => text.includes(compactSearch(w)))) score += 12 + words.filter(w => kw.includes(compactSearch(w))).length * 20;
                }
                const linkIdx = (links?.terms || []).findIndex(tid => canonicalTermId(tid) === canonicalTermId(item.id));
                if (linkIdx >= 0) score += 400 - Math.min(linkIdx, 8) * 30; // 일상어 연결은 앞에 적은 용어일수록 위로
                if (score > 0 && item._baseId) score -= 40; // 변형 항목은 기본 용어보다 뒤에
                return { item, score: score > 0 ? score : -1 };
            }).filter(res => res.score >= 0);
            const uniqueResults = new Map();
            for (const result of scoredResults) {
                const canonical = canonicalTerm(result.item);
                const previous = uniqueResults.get(canonical.id);
                if (!previous || result.score > previous.score) uniqueResults.set(canonical.id, { item: canonical, score: result.score });
            }
            scoredResults = [...uniqueResults.values()];

            if(sort === 'accuracy') scoredResults.sort((a, b) => b.score - a.score);
            else scoredResults.sort((a, b) => a.item.keyword.localeCompare(b.item.keyword, 'ko'));
            return scoredResults.map(result => result.item);
        }

        // 결과가 없을 때: 검색어의 단어 중 일부라도 맞는 용어 (단어가 많이 맞을수록, 용어 이름에 있을수록 위로)
        function searchWords(query) { return [...new Set(normalizeSearch(query).split(' ').filter(w => w.length >= 2))]; }
        function similarTerms(query, category = '전체', limit = 8) {
            const words = searchWords(query).map(compactSearch);
            if (!words.length) return [];
            const best = new Map();
            const texts = DB.map(item => compactSearch(item._searchText));
            // 드문 단어일수록 무게를 크게 (예: '담임 업무'에서 흔한 '업무'보다 '담임')
            const weight = Object.fromEntries(words.map(w => [w, Math.log(1 + DB.length / (1 + texts.filter(t => t.includes(w)).length))]));
            DB.forEach((item, i) => {
                if (!matchesCategoryOrRole(item, category)) return;
                const text = texts[i], kw = compactSearch(item.keyword);
                const hit = words.filter(w => text.includes(w));
                if (!hit.length) return;
                const score = hit.reduce((sum, w) => sum + weight[w] * (kw.includes(w) ? 1.5 : 1), 0) - (item._baseId ? 0.5 : 0);
                const canonical = canonicalTerm(item), prev = best.get(canonical.id);
                if (!prev || score > prev.score) best.set(canonical.id, { item: canonical, score });
            });
            return [...best.values()].sort((a, b) => b.score - a.score || a.item.keyword.length - b.item.keyword.length).slice(0, limit).map(r => r.item);
        }

        function matchingSituations(query, linked = searchLinks(query)) {
            const key = compactSearch(query);
            if (!key) return SITUATIONS;
            const linkedIds = linked?.situations || [];
            const results = linkedIds.map(id => SITUATIONS.find(item => item.id === id)).filter(Boolean);
            for (const item of SITUATIONS) {
                if (linkedIds.includes(item.id)) continue;
                const fields = [item.title, item.category, item.summary, ...item.relatedKeywords, ...item.firstCheck, ...item.steps, ...item.caution];
                if (fields.some(value => compactSearch(value).includes(key))) results.push(item);
            }
            return results;
        }

        // 검색어와 맞는 문서 양식과 화면(도구). 이름에 들어 있거나 연결표에 적힌 것
        function relatedTools(query, linked) {
            const key = compactSearch(query); if (key.length < 2) return [];
            const hit = text => compactSearch(text).includes(key);
            const views = MENU_PAGES.filter(([id, title]) => !['home', 'search', 'mybox'].includes(id) && (linked?.views?.includes(id) || hit(title))).map(([id, title, sub]) => ({ title, sub, nav: id }));
            const docs = DOC_TEMPLATES.filter(t => linked?.docs?.includes(t.id) || hit(t.title)).map(t => ({ title: t.title, sub: '문서 양식 · 빈칸을 채워 복사·인쇄', nav: 'tools-doc', param: t.id }));
            return [...views, ...docs].slice(0, 6);
        }
        function relatedToolsHTML(query, linked) {
            const list = relatedTools(query, linked); if (!list.length) return '';
            return `<section><h3 class="text-sm font-bold text-slate-800 dark:text-slate-100 mb-2">도구와 양식 ${list.length}개</h3>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-2">${list.map(x => `<button type="button" data-nav="${x.nav}"${x.param ? ` data-nav-param="${x.param}"` : ''} class="text-left p-4 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <span class="block font-bold text-sm text-slate-900 dark:text-white">${escapeHTML(x.title)}</span>
                    <span class="block text-xs mt-1 text-slate-500 dark:text-slate-400">${escapeHTML(x.sub)}</span>
                </button>`).join('')}</div></section>`;
        }

        function findFeaturedSearchResult(query, linked, terms, situations, courses) {
            if (!query || currentCategoryFilter !== '전체') return null;
            const key = compactSearch(query);
            const exactTerm = terms.find(term => compactSearch(term.keyword) === key);
            if (exactTerm) return { kind: 'term', item: exactTerm };
            if (linked?.primary === 'workflow') {
                const course = courses.find(item => item.id === linked.courses[0]);
                if (course) return { kind: 'workflow', item: course, action: SITUATION_ACTION_MAP[linked.situations[0]] };
            }
            if (linked?.primary === 'situation') {
                const situation = situations.find(item => item.id === linked.situations[0]);
                if (situation) return { kind: 'situation', item: situation };
            }
            const exactSituation = situations.find(item => compactSearch(item.title) === key);
            if (exactSituation) return { kind: 'situation', item: exactSituation };
            const exactCourse = courses.find(item => compactSearch(item.title) === key);
            if (exactCourse) return { kind: 'workflow', item: exactCourse };
            const alias = terms.find(term => term.aliases?.some(word => compactSearch(word) === key));
            return alias ? { kind: 'term', item: alias } : null;
        }

        function featuredSearchResultHTML(result) {
            if (!result) return '';
            const { kind, item, action } = result;
            const isTerm = kind === 'term';
            const isWorkflow = kind === 'workflow';
            const label = isTerm ? '교직어' : isWorkflow ? '업무 순서' : '상황 가이드';
            const title = isTerm ? item.keyword : item.title;
            const summary = isTerm ? item.simple : isWorkflow ? item.steps[0] : item.summary;
            const open = isTerm ? `openDetail(${item.id})` :
                `router.navigate('${isWorkflow ? 'navigator' : 'situations'}', this.dataset.publicId)`;
            return `<article class="featured-search" data-result-kind="${kind}">
                <span class="featured-search-type">${label}</span>
                <h3>${escapeHTML(title)}</h3>
                <p>${escapeHTML(summary)}</p>
                <div class="featured-search-actions">
                    <button type="button" class="editorial-action editorial-action-primary" data-public-id="${escapeHTML(item.publicId || '')}" data-on-click="${open}">${label} 열기</button>
                    ${action?.doc ? `<button type="button" class="editorial-action" data-on-click="router.navigate('tools-doc', '${action.doc}')">${escapeHTML(action.docLabel)}</button>` : ''}
                </div>
            </article>`;
        }

        function handleSearch() {
            const input = document.getElementById('main-search-input');
            if (!input) return;
            rememberSearchAfterIdle();
            const rawQuery = input.value;
            const query = normalizeSearch(rawQuery);
            const smartHTML = buildSmartSearchAnswerHTML(rawQuery);
            const smartBox = document.getElementById('search-smart-answer');
            smartBox.innerHTML = smartHTML;
            smartBox.classList.toggle('hidden', !smartHTML);
            document.getElementById('quick-search-examples').classList.toggle('hidden', !!query);
            document.getElementById('abbr-examples')?.classList.toggle('hidden', !!query);
            document.getElementById('clear-search-btn').classList.toggle('hidden', !query);

            const sort = document.getElementById('sort-select').value;
            let linked = searchLinks(query);
            let results = rankTerms(query, currentCategoryFilter, sort, linked);
            // 딱 맞는 말이 하나도 없으면 비슷한 말로 한 번 더 찾음
            let guessed = false;
            if (query && !linked && !results.length && currentCategoryFilter === '전체' && !matchingSituations(query, null).length) {
                const near = fuzzySearch(query);
                if (near) { linked = near; results = rankTerms(query, currentCategoryFilter, sort, linked); guessed = true; }
            }
            updateFilterCounts(query, currentCategoryFilter === '전체' ? results : null);
            const guessBox = document.getElementById('search-guess');
            guessBox.textContent = guessed ? `'${rawQuery.trim()}'와 딱 맞는 말이 없어 비슷한 내용을 찾았어요.` : '';
            guessBox.classList.toggle('hidden', !guessed);
            const compactQuery = compactSearch(query);
            const matches = fields => fields.some(value => compactSearch(value).includes(compactQuery));
            const situations = query ? matchingSituations(query, linked) : [];
            const courses = query ? NAVIGATOR_COURSES.filter(item => linked?.courses.includes(item.id) || matches([item.title, item.targetKeyword, ...item.steps])) : [];
            const featured = smartHTML ? null : findFeaturedSearchResult(query, linked, results, situations, courses);
            const featuredBox = document.getElementById('search-featured-result');
            featuredBox.innerHTML = featuredSearchResultHTML(featured);
            featuredBox.classList.toggle('hidden', !featured);

            const relatedSection = (title, items, view) => items.length ? `<section>
                <h3 class="text-sm font-bold text-slate-800 dark:text-slate-100 mb-2">${title} ${items.length}개</h3>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-2">${items.map(item => `<button type="button" data-public-id="${escapeHTML(item.publicId)}" data-on-click="router.navigate('${view}', this.dataset.publicId)" class="text-left p-4 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <span class="block font-bold text-sm text-slate-900 dark:text-white">${escapeHTML(item.title)}</span>
                    <span class="block text-xs mt-1 text-slate-500 dark:text-slate-400">${escapeHTML(item.summary || item.targetKeyword || '')}</span>
                </button>`).join('')}</div>
            </section>` : '';
            const relatedHTML =
                relatedSection('상황 가이드', situations.filter(item => item !== featured?.item), 'situations') +
                relatedSection('업무 순서', courses.filter(item => item !== featured?.item), 'navigator') + relatedToolsHTML(query, linked);
            const relatedBox = document.getElementById('search-related-results');
            relatedBox.innerHTML = relatedHTML;
            relatedBox.classList.toggle('hidden', !relatedHTML);

            const otherTerms = results.filter(item => item !== featured?.item);
            document.getElementById('result-count').textContent = [
                `교직어 ${results.length}개`,
                situations.length && `상황 ${situations.length}개`,
                courses.length && `업무 순서 ${courses.length}개`
            ].filter(Boolean).join(' · ');
            document.getElementById('search-term-heading').classList.toggle('hidden', !query || !otherTerms.length);
            const grid = document.getElementById('search-results-grid');
            const loadMoreBtn = document.getElementById('load-more-container');
            if (!otherTerms.length) {
                const hasAnswer = featured || relatedHTML || smartHTML;
                if (query && !hasAnswer) Usage.noteZero(query);
                const similar = hasAnswer ? [] : similarTerms(query, currentCategoryFilter);
                const words = searchWords(query);
                const similarHTML = similar.length ? `<div class="mt-5 text-left"><p class="text-sm font-bold text-slate-700 dark:text-slate-200">단어 일부가 맞는 용어</p><div class="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">${similar.map(item => `<button type="button" data-on-click="openDetail(${item.id})" class="min-h-[44px] text-left px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-blue-500"><span class="block text-sm font-bold text-slate-900 dark:text-white">${escapeHTML(item.keyword)}</span><span class="block text-xs text-slate-600 dark:text-slate-300 line-clamp-1">${escapeHTML(item.simple || '')}</span></button>`).join('')}</div>${words.length >= 2 ? `<p class="mt-4 text-sm font-bold text-slate-700 dark:text-slate-200">한 단어로 다시 찾기</p><div class="mt-2 flex flex-wrap gap-2">${words.map(w => `<button type="button" data-q="${escapeHTML(w)}" data-on-click="router.navigate('search', this.dataset.q)" class="min-h-[44px] px-3 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-sm font-bold text-blue-800 dark:text-blue-200">${escapeHTML(w)}</button>`).join('')}</div>` : ''}</div>` : '';
                grid.innerHTML = hasAnswer ? '' : `<div class="col-span-full py-8 px-4 text-center bg-white dark:bg-slate-800 rounded-3xl border border-slate-200/80 dark:border-slate-700"><h3 class="text-base font-bold text-slate-800 dark:text-slate-200">${similar.length ? '정확히 맞는 결과는 없어요' : '일치하는 검색 결과가 없어요'}</h3>${similarHTML}<div class="mt-4 flex justify-center gap-3"><button type="button" data-act="clearSearch" class="px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-700">검색어 지우기</button><button type="button" data-nav="situations" class="px-3 py-2 rounded-lg bg-blue-600 text-white">상황 안내 보기</button></div><div class="mt-6 pt-5 border-t border-slate-200 dark:border-slate-700 text-left max-w-xl mx-auto space-y-2"><p class="text-sm font-bold text-slate-700 dark:text-slate-200">아직 없는 내용이라면</p>${askNoteButtonHTML(rawQuery.trim())}${officeGuideHTML(rawQuery.trim(), false)}<button type="button" data-on-click="requestSearchedTerm()" class="min-h-[40px] text-sm font-bold text-blue-700 dark:text-blue-300 underline">이 용어 추가 요청하기</button></div></div>`;
                grid.classList.toggle('hidden', !!hasAnswer);
                loadMoreBtn.classList.add('hidden');
                return;
            }

            grid.classList.remove('hidden');
            const bookmarks = (Storage.get('bookmarks', []) || []).map(canonicalTermId);
            grid.innerHTML = otherTerms.slice(0, searchDisplayLimit).map(item => {
                const hasNote = !!getTermNote(item.id);
                const topMetric = (item.metrics && item.metrics[0]) || '';
                return `
                <div data-on-click="openDetail(${item.id})" class="search-term-card bg-white dark:bg-slate-800 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-700 shadow-sm hover:border-blue-500 dark:hover:border-blue-500 transition cursor-pointer flex flex-col justify-between group">
                    <div>
                        <div class="flex items-center justify-between gap-1.5 mb-2">
                            <div class="flex flex-wrap items-center gap-1.5">
                                <span class="text-xs font-semibold px-2 py-1 bg-slate-100 dark:bg-slate-700 rounded-lg text-slate-600 dark:text-slate-300">${escapeHTML(item.category)}</span>
                                ${hasNote ? '<span class="text-[10px] font-bold px-2 py-0.5 bg-emerald-50 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 rounded-md"><i class="fa-regular fa-note-sticky mr-1" aria-hidden="true"></i>내 메모</span>' : ''}
                            </div>
                            <button data-on-click="event.stopPropagation(); toggleBookmark(${item.id})" class="min-w-[40px] min-h-[40px] -mr-2.5 -mt-2.5 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-amber-500 dark:hover:text-amber-400 shrink-0" aria-label="즐겨찾기"><i class="fa-${bookmarks.includes(item.id) ? 'solid text-amber-500 dark:text-amber-400' : 'regular'} fa-bookmark"></i></button>
                        </div>
                        <h3 class="font-bold group-hover:text-blue-600 dark:group-hover:text-blue-400 mb-1 text-slate-800 dark:text-white">${highlightText(item.keyword, query)}</h3>
                        <p class="text-sm text-slate-700 dark:text-slate-200 mb-2">${highlightText(item.simple, query)}</p>
                        <p class="st-desc text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mb-2.5">${highlightText(item._shortDesc || item.description, query)}</p>
                    </div>
                    ${topMetric ? `<div class="st-foot pt-2 border-t border-slate-100 dark:border-slate-700/70 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400"><span class="truncate font-semibold">${escapeHTML(topMetric)}</span><span class="shrink-0 text-blue-600 dark:text-blue-400 font-bold">상세 →</span></div>` : ''}
                </div>`;
            }).join('');
            loadMoreBtn.classList.toggle('hidden', otherTerms.length <= searchDisplayLimit);
        }

        let lastFocusedElement = null;

        // 정확히 일치하는 항목이 없으면 별칭/부분 일치로 찾고, 그래도 없으면 검색 화면으로 이동
        function openDetailByKeyword(kw) {
            const found = findItemByKeyword(kw);
            if(found) openDetail(found.id);
            else { showToast('정확한 항목이 없어 검색 결과로 이동합니다.', 'info'); router.navigate('search', kw); }
        }

        function openCareerInfo(type) {
            const modal = document.getElementById('detail-modal'); const content = document.getElementById('modal-content');
            if (!isModalOpen()) lastFocusedElement = document.activeElement;
            currentDetailId = null;
            let html = '';
            if (type === '수석교사') {
                html = `<div class="flex justify-between gap-2 mb-4 pb-4 border-b border-slate-100 dark:border-slate-700"><div><span class="text-xs font-bold px-3 py-1 bg-blue-50 text-blue-600 dark:bg-blue-900/40 dark:text-blue-400 rounded-lg mb-2 inline-block whitespace-nowrap">수업 전문성 경로</span><h2 id="modal-title" class="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">수업전문가 및 수석교사 제도</h2></div><button data-on-click="closeModal(false)" class="p-2.5 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-600 transition shrink-0 self-start" aria-label="닫기"><i class="fa-solid fa-xmark text-lg"></i></button></div><div class="space-y-6 text-sm text-slate-700 dark:text-slate-300"><p class="leading-relaxed">관리직(교감·교장)으로 진출하지 않고, 학생 가르치는 업무를 계속하면서 수업 전문성을 인정받는 경로입니다.</p><div class="bg-blue-50/50 dark:bg-slate-900/50 p-4 rounded-xl border border-blue-100 dark:border-slate-800"><h3 class="font-bold text-blue-700 dark:text-blue-400 mb-2"><i class="fa-solid fa-check"></i> 자격 요건 및 선발</h3><ul class="list-disc pl-5 space-y-1"><li><strong>지원 자격:</strong> 교육경력 15년 이상인 1급 정교사</li><li><strong>선발 절차:</strong> 서류 평가, 역량 평가, 동료 다면평가 등을 종합하여 교육청에서 선발</li></ul></div><div class="bg-slate-50 dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-700"><h3 class="font-bold text-slate-800 dark:text-white mb-2"><i class="fa-solid fa-chalkboard-user"></i> 주요 역할 및 혜택</h3><ul class="list-disc pl-5 space-y-1"><li>수업 시수 50% 경감</li><li>동료 교사 수업 컨설팅 지원</li><li>연구 활동비 매월 지급</li></ul></div><button data-act="openDetailByKeyword" data-arg="수석교사" class="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition shadow">관련 교직어 '수석교사' 상세보기 →</button></div>`;
            } else if (type === '장학사') {
                html = `<div class="flex justify-between gap-2 mb-4 pb-4 border-b border-slate-100 dark:border-slate-700"><div><span class="text-xs font-bold px-3 py-1 bg-indigo-50 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-400 rounded-lg mb-2 inline-block whitespace-nowrap">교육행정 경로</span><h2 id="modal-title" class="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">교육전문직원 (장학사)</h2></div><button data-on-click="closeModal(false)" class="p-2.5 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-600 transition shrink-0 self-start" aria-label="닫기"><i class="fa-solid fa-xmark text-lg"></i></button></div><div class="space-y-6 text-sm text-slate-700 dark:text-slate-300"><p class="leading-relaxed">학교 현장이 아닌 시·도교육청 등에서 교육 정책을 기획하고 장학 업무를 수행하는 행정 전문가 경로입니다.</p><div class="bg-indigo-50/50 dark:bg-slate-900/50 p-4 rounded-xl border border-indigo-100 dark:border-slate-800"><h3 class="font-bold text-indigo-700 dark:text-indigo-400 mb-2"><i class="fa-solid fa-check"></i> 자격 요건 및 선발</h3><ul class="list-disc pl-5 space-y-1"><li><strong>지원 자격:</strong> 교육경력 10~15년 이상 충족</li><li><strong>선발 과정:</strong> 서류/기획안/논술 평가, 면접/토의 평가 등 엄격한 전형 진행</li></ul></div><div class="bg-slate-50 dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-700"><h3 class="font-bold text-slate-800 dark:text-white mb-2"><i class="fa-solid fa-building-columns"></i> 직무 특성</h3><ul class="list-disc pl-5 space-y-1"><li>관할 구역 단위의 거시적 업무 수행</li><li>방학 없이 일반 공무원과 동일한 복무 적용</li></ul></div><button data-act="openDetailByKeyword" data-arg="장학사" class="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition shadow">관련 교직어 '장학사' 상세보기 →</button></div>`;
            } else if (type === '교감') {
                html = `<div class="flex justify-between gap-2 mb-4 pb-4 border-b border-slate-100 dark:border-slate-700"><div><span class="text-xs font-bold px-3 py-1 bg-purple-50 text-purple-600 dark:bg-purple-900/40 dark:text-purple-400 rounded-lg mb-2 inline-block whitespace-nowrap">학교 경영 경로</span><h2 id="modal-title" class="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">교감 및 교장 승진</h2></div><button data-on-click="closeModal(false)" class="p-2.5 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-600 transition shrink-0 self-start" aria-label="닫기"><i class="fa-solid fa-xmark text-lg"></i></button></div><div class="space-y-6 text-sm text-slate-700 dark:text-slate-300"><p class="leading-relaxed">학교 조직의 교무를 통할하고 단위 학교의 최고 책임자로 나아가는 정통 관리자 경로입니다.</p><div class="bg-purple-50/50 dark:bg-slate-900/50 p-4 rounded-xl border border-purple-100 dark:border-slate-800"><h3 class="font-bold text-purple-700 dark:text-purple-400 mb-2"><i class="fa-solid fa-check"></i> 자격 연수 대상자 지명 (승진 점수)</h3><ul class="list-disc pl-5 space-y-1"><li><strong>경력평정:</strong> 교육경력 점수화</li><li><strong>근무성적평정(근평):</strong> 다면평가 및 관리자 평가 합산</li><li><strong>가산점:</strong> 도서벽지 근무, 보직교사(부장) 경력, 연구대회 입상 실적 등</li></ul></div><div class="bg-slate-50 dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-700"><h3 class="font-bold text-slate-800 dark:text-white mb-2"><i class="fa-solid fa-crown"></i> 임용 단계</h3><ul class="list-disc pl-5 space-y-1"><li>명부 순위에 따라 교감 자격 연수 대상자로 지명 후 승진</li><li>이후 교장 자격 연수 이수 혹은 공모제를 통해 학교장 취임</li></ul></div><div class="flex gap-2"><button data-act="openDetailByKeyword" data-arg="교감" class="flex-1 py-3 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl transition shadow">교감 상세보기</button><button data-act="openDetailByKeyword" data-arg="교장" class="flex-1 py-3 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl transition shadow">교장 상세보기</button></div></div>`;
            }
            content.innerHTML = html; modal.classList.remove('hidden'); document.body.style.overflow = 'hidden'; window.addEventListener('keydown', handleModalKeyDown); focusModalStart(content);
        }

        // 창을 열면 제목에 먼저 초점: 첫 버튼에 테두리가 생겨 눌린 것처럼 보이지 않게 하고, 화면 읽기 프로그램은 제목부터 읽음
        function focusModalStart(content) {
            const title = content.querySelector('#modal-title, h2, h3');
            if (title) { title.tabIndex = -1; title.classList.add('outline-none'); title.focus({ preventScroll: true }); }
            else content.querySelector('button')?.focus({ preventScroll: true });
        }

        function openDetail(id, pushHash = true) {
            const item = DB.find(d => d.id === canonicalTermId(id)); if(!item) return;
            if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking && ttsSpeakingId !== item.id) {
                try { window.speechSynthesis.cancel(); ttsSpeakingId = null; } catch (_) {}
            }
            if (pushHash) rememberSearchResults();
            applyTermEnrichment(item);
            if (currentDetailId !== item.id) Usage.event('detail_open');
            if (!isModalOpen()) lastFocusedElement = document.activeElement; // 연관어로 연쇄 이동해도 처음 위치로 포커스 복귀
            const modal = document.getElementById('detail-modal'); const content = document.getElementById('modal-content');
            const isBookmarked = Storage.get('bookmarks', []).some(saved => canonicalTermId(saved) === item.id);
            const recents = Storage.get('recent_views', []); Storage.set('recent_views', [item.id, ...recents.filter(i => i !== item.id)].slice(0, 15));
            currentDetailId = item.id;
            document.title = `${item.keyword} | 교직백서 1000`;

            if(pushHash) { const h = `#term=${encodeURIComponent(`term:${item.id}`)}`; if (window.location.hash !== h) window.location.hash = h; }
            const office = currentOffice();
            const customNote = getTermNote(item.id);
            const stars = '★'.repeat(Math.max(1, Math.min(3, item.difficulty || 1))) + '☆'.repeat(3 - Math.max(1, Math.min(3, item.difficulty || 1)));
            const lawUrl = `https://www.law.go.kr/lsSc.do?menuId=1&query=${encodeURIComponent(item.legalBasis?.query || item.keyword)}`;

            content.innerHTML = `
                <div class="mb-4 pb-4 border-b border-slate-100 dark:border-slate-700">
                    <div class="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                        <div class="flex flex-wrap items-center gap-1.5">
                            <span class="whitespace-nowrap text-xs font-bold px-3 py-1 bg-blue-50 text-blue-600 dark:bg-blue-900/40 dark:text-blue-400 rounded-lg">${escapeHTML(item.category)}</span>
                            <span class="whitespace-nowrap text-[11px] font-bold px-2.5 py-1 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-lg" title="실무 난이도">난이도 ${stars}</span>
                            ${customNote ? '<span class="whitespace-nowrap text-[11px] font-bold px-2.5 py-1 bg-emerald-50 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 rounded-lg"><i class="fa-regular fa-note-sticky mr-1" aria-hidden="true"></i>내 메모</span>' : ''}
                        </div>
                        <div class="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 shrink-0">
                            <button type="button" id="tts-detail-btn" data-on-click="speakTermDetail(${item.id})" class="whitespace-nowrap shrink-0 px-2.5 py-2 bg-slate-100 dark:bg-slate-700 rounded-xl hover:text-blue-600 dark:hover:text-blue-400 transition flex items-center" title="설명 음성으로 듣기" aria-label="설명 음성으로 듣기"><i class="fa-solid fa-volume-high text-sm"></i><span class="text-xs font-bold ml-1 hidden sm:inline">듣기</span></button>
                            <button type="button" data-on-click="copyTermSummary(${item.id})" class="whitespace-nowrap shrink-0 px-2.5 py-2 bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 rounded-xl hover:bg-blue-100 transition flex items-center" title="카톡·메신저 전달용 1장 요약 복사" aria-label="메신저용 요약 복사"><i class="fa-regular fa-copy text-sm"></i><span class="text-xs font-bold ml-1">요약복사</span></button>
                            <button data-on-click="toggleBookmark(${item.id})" class="shrink-0 p-2.5 bg-slate-100 dark:bg-slate-700 rounded-xl hover:text-amber-500 dark:hover:text-amber-400 transition" aria-label="즐겨찾기"><i class="fa-${isBookmarked ? 'solid text-amber-500 dark:text-amber-400' : 'regular'} fa-bookmark text-base"></i></button>
                            <details class="search-tools-menu relative"><summary class="shrink-0 p-2.5 bg-slate-100 dark:bg-slate-700 rounded-xl cursor-pointer list-none flex items-center" aria-label="더보기: 홈 고정·공유" title="더보기"><i class="fa-solid fa-ellipsis text-base" aria-hidden="true"></i></summary>
                                <div class="search-tools-pop absolute right-0 z-20 mt-1 p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg flex flex-col gap-1 min-w-[180px]">
                                    <button type="button" data-on-click="togglePinTerm(${item.id})" class="min-h-[44px] w-full text-left px-3 rounded-lg text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"><i class="fa-solid fa-thumbtack mr-1.5 ${isTermPinned(item.id) ? 'text-amber-500' : 'opacity-60'}" aria-hidden="true"></i>${isTermPinned(item.id) ? '홈 고정 해제' : '홈 화면에 고정'}</button>
                                    <button type="button" data-on-click="shareKeyword(${item.id})" class="min-h-[44px] w-full text-left px-3 rounded-lg text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"><i class="fa-solid fa-share-nodes mr-1.5" aria-hidden="true"></i>공유하기</button>
                                </div>
                            </details>
                            <button data-on-click="closeModal(true)" class="shrink-0 p-2.5 bg-slate-100 dark:bg-slate-700 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-600 transition" aria-label="닫기"><i class="fa-solid fa-xmark text-base"></i></button>
                        </div>
                    </div>
                    <h2 id="modal-title" class="text-2xl font-extrabold text-slate-900 dark:text-white">${escapeHTML(item.keyword)}</h2>
                    ${item.aliases && item.aliases.length ? `<p class="text-xs text-slate-400 dark:text-slate-500 mt-1">별칭·유의어: ${item.aliases.map(escapeHTML).join(', ')}</p>` : ''}
                </div>
                <div class="space-y-5 text-sm text-slate-700 dark:text-slate-300">
                    ${item._baseId ? `<button data-on-click="openDetail(${item._baseId})" class="w-full text-left p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition"><i class="fa-solid fa-link"></i> '${escapeHTML((DB.find(d => d.id === item._baseId) || {}).keyword || '')}' 항목과 같은 내용이에요. 기본 항목 보기 →</button>` : ''}

                    ${item.metrics && item.metrics.length ? `
                    <div class="flex flex-wrap gap-2" aria-label="핵심 기준 요약">
                        ${item.metrics.map(m => `<span class="px-3 py-1.5 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-800/60 text-indigo-800 dark:text-indigo-200 text-xs font-extrabold">${escapeHTML(m)}</span>`).join('')}
                    </div>` : ''}

                    <div class="p-4 bg-blue-50/60 dark:bg-slate-900/60 rounded-2xl border border-blue-100 dark:border-slate-800">
                        <span class="ui-label text-blue-700 dark:text-blue-300 mb-1"><i class="fa-solid fa-lightbulb" aria-hidden="true"></i>쉽게 말하면</span>
                        <p class="font-semibold text-slate-900 dark:text-slate-100">${escapeHTML(item.simple)}</p>
                    </div>
                    ${item.partner ? `
                    <div class="px-4 py-3 rounded-2xl bg-emerald-50/70 dark:bg-slate-900/60 border border-emerald-100 dark:border-slate-700 text-sm">
                        <span class="ui-label text-emerald-800 dark:text-emerald-300 mb-1"><i class="fa-solid fa-comments" aria-hidden="true"></i>누구에게 물어볼까요? <span class="font-normal text-slate-600 dark:text-slate-400">(보통 이렇게 나뉘어요 · 학교마다 업무분장이 달라요)</span></span>
                        <p class="text-slate-800 dark:text-slate-100"><b>교내</b> ${escapeHTML(item.partner.school)}</p>
                        <p class="text-slate-700 dark:text-slate-300"><b>교육청·외부</b> ${escapeHTML(item.partner.external)}</p>
                        ${schoolContactHTML(`${item.keyword} ${item.category} ${item.partner.school}`)}
                        ${askNoteButtonHTML(item.keyword, item.partner.school)}
                    </div>` : ''}

                    ${reviewNoticeHTML(`term:${canonicalTermId(item.id)}`)}
                    <div>
                        <span class="ui-label text-slate-600 dark:text-slate-300 mb-1.5"><i class="fa-solid fa-book-open" aria-hidden="true"></i>상세 실무 설명</span>
                        <p class="leading-relaxed text-slate-800 dark:text-slate-200">${escapeHTML(item.description)}</p>
                    </div>

                    ${item.tip ? `
                    <div class="p-4 rounded-2xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/40 text-amber-900 dark:text-amber-200">
                        <h3 class="font-extrabold text-xs mb-1.5 flex items-center gap-1.5 text-amber-800 dark:text-amber-300"><i class="fa-solid fa-lightbulb"></i> 엽쌤의 실무 팁</h3>
                        <p class="font-medium leading-relaxed text-xs sm:text-sm">${escapeHTML(item.tip)}</p>
                    </div>` : ''}

                    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                        ${item.systemPath ? `
                        <div class="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 flex flex-col justify-between gap-2">
                            <div>
                                <div class="flex items-center justify-between gap-2 mb-1">
                                    <span class="text-[11px] font-extrabold text-blue-600 dark:text-blue-400"><i class="fa-solid fa-desktop mr-1"></i>나이스 · K-에듀파인 경로</span>
                                    <button type="button" data-sys-path="${escapeHTML(item.systemPath)}" data-on-click="copyText(this.dataset.sysPath, '시스템 경로를 복사했습니다.')" class="text-[11px] font-bold text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 underline">복사</button>
                                </div>
                                <p class="text-xs font-semibold text-slate-800 dark:text-slate-200 leading-snug break-keep">${escapeHTML(item.systemPath)}</p>
                            </div>
                        </div>` : ''}

                    </div>

                    ${(item.steps && item.steps.length) ? `
                    <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 space-y-3">
                        <span class="text-xs font-extrabold text-slate-800 dark:text-slate-100 block"><i class="fa-solid fa-list-ol text-blue-500 mr-1.5"></i>처리 순서</span>
                        <div class="space-y-2.5">
                            ${item.steps.map((st, idx) => `
                                <div class="flex items-start gap-2.5 text-xs">
                                    <span class="w-5 h-5 rounded-full bg-blue-600 text-white font-extrabold flex items-center justify-center shrink-0 mt-0.5">${idx + 1}</span>
                                    <span class="text-slate-700 dark:text-slate-200 leading-relaxed">${escapeHTML(st)}</span>
                                </div>
                            `).join('')}
                        </div>
                        ${(item.docs && item.docs.length) ? `
                        <div class="pt-2.5 border-t border-slate-200/70 dark:border-slate-700/70">
                            <span class="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1.5"><i class="fa-regular fa-folder-open mr-1"></i>필수 구비 · 증빙 서류</span>
                            <div class="flex flex-wrap gap-1.5">
                                ${item.docs.map(doc => `<span class="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-300">${escapeHTML(doc)}</span>`).join('')}
                            </div>
                        </div>` : ''}
                    </div>` : ''}

                    ${termReviewBlockHTML(item)}

                    ${(item.toolLinks && item.toolLinks.length) ? `
                    <div>
                        <span class="ui-label text-slate-600 dark:text-slate-300 mb-2"><i class="fa-solid fa-link" aria-hidden="true"></i>관련 실무 도구 · 양식 바로가기</span>
                        <div class="flex flex-wrap gap-2">
                            ${item.toolLinks.map(tl => `
                                <button type="button" data-view="${escapeHTML(tl.view)}" data-param="${escapeHTML(tl.param || '')}" data-on-click="closeModal(false); router.navigate(this.dataset.view, this.dataset.param)" class="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition flex items-center gap-1.5">
                                    <i class="fa-solid ${escapeHTML(tl.icon || 'fa-arrow-up-right-from-square')}"></i>
                                    <span>${escapeHTML(tl.label)} →</span>
                                </button>
                            `).join('')}
                            ${['학적·출결', '복무·휴가', '현장체험학습'].includes(item.category) ? `<button type="button" data-on-click="closeModal(true); openCalcModal('${item.category === '복무·휴가' ? 'duty' : item.category === '현장체험학습' ? 'trip' : 'att'}')" class="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition flex items-center gap-1.5"><i class="fa-solid fa-calculator"></i><span>${item.category === '복무·휴가' ? '복무 신청 도우미 열기' : '실무 일수 계산기 열기'} →</span></button>` : ''}
                        </div>
                    </div>` : ''}

                    ${['학적·출결', '복무·휴가', '현장체험학습'].includes(item.category) ? `
                    <details class="p-3.5 rounded-2xl bg-indigo-50/40 dark:bg-slate-900 border border-indigo-200/70 dark:border-slate-700 text-xs">
                        <summary class="font-extrabold text-indigo-800 dark:text-indigo-300 cursor-pointer select-none whitespace-nowrap"><i class="fa-solid fa-calculator mr-1.5"></i>이 창에서 바로 일수·시간 계산하기</summary>
                        <div class="pt-3 mt-2.5 border-t border-indigo-200/60 dark:border-slate-700 space-y-2.5">
                            ${item.category === '복무·휴가' ? `
                                <div class="grid grid-cols-3 gap-2">
                                    <label class="font-bold text-slate-600 dark:text-slate-300">병가 일수<input id="inl-sick-d" type="number" min="0" value="4" data-on-input="updateInlineSick()" class="mt-1 w-full p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold"></label>
                                    <label class="font-bold text-slate-600 dark:text-slate-300">시간<input id="inl-sick-h" type="number" min="0" value="5" data-on-input="updateInlineSick()" class="mt-1 w-full p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold"></label>
                                    <label class="font-bold text-slate-600 dark:text-slate-300">분<input id="inl-sick-m" type="number" min="0" value="30" data-on-input="updateInlineSick()" class="mt-1 w-full p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold"></label>
                                </div>
                                <p id="inl-calc-out" class="font-extrabold text-indigo-700 dark:text-indigo-300">${escapeHTML(calcSickLeave6(4,5,30).usedLabel + ' · ' + calcSickLeave6(4,5,30).remainLabel)}</p>
                            ` : `
                                <div class="grid grid-cols-2 gap-2">
                                    <label class="font-bold text-slate-600 dark:text-slate-300">연간 수업일수<input id="inl-att-t" type="number" min="1" value="190" data-on-input="updateInlineAttendance()" class="mt-1 w-full p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold"></label>
                                    <label class="font-bold text-slate-600 dark:text-slate-300">현재 결석일수<input id="inl-att-a" type="number" min="0" value="0" data-on-input="updateInlineAttendance()" class="mt-1 w-full p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold"></label>
                                </div>
                                <p id="inl-calc-out" class="font-extrabold text-indigo-700 dark:text-indigo-300">수료 기준 출석 127일 이상 (결석 허용 최대 63일 · 잔여 여유 63일)</p>
                            `}
                        </div>
                    </details>` : ''}

                    ${item.vsGroup ? `
                    <div class="p-4 rounded-2xl bg-purple-50/50 dark:bg-slate-900 border border-purple-200/70 dark:border-slate-700 space-y-2.5">
                        <div class="flex items-center justify-between gap-2">
                            <span class="text-xs font-extrabold text-purple-800 dark:text-purple-300"><i class="fa-solid fa-scale-balanced mr-1.5"></i>${escapeHTML(item.vsGroup.title)}</span>
                            <span class="text-[10px] font-bold text-purple-600 dark:text-purple-400 shrink-0 whitespace-nowrap">클릭 시 이동</span>
                        </div>
                        <div class="space-y-2">
                            ${item.vsGroup.rows.map(row => {
                                const isCurrent = row.id === item.id;
                                return `
                                <div data-on-click="${isCurrent ? '' : `openDetail(${row.id})`}" class="p-3 rounded-xl border ${isCurrent ? 'bg-white dark:bg-slate-800 border-purple-400 dark:border-purple-500 ring-1 ring-purple-400/30' : 'bg-white/70 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-purple-400 cursor-pointer'} transition">
                                    <div class="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                                        <span class="text-xs font-extrabold whitespace-nowrap ${isCurrent ? 'text-purple-700 dark:text-purple-300' : 'text-slate-800 dark:text-slate-100'}">${escapeHTML(row.kw)} ${isCurrent ? '<span class="ml-1 px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-900/50 text-[10px] text-purple-700 dark:text-purple-300 whitespace-nowrap">현재 용어</span>' : ''}</span>
                                        <span class="text-[10px] font-semibold text-slate-400 dark:text-slate-500 whitespace-nowrap">${escapeHTML(row.timing)}</span>
                                    </div>
                                    <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">${escapeHTML(row.point)}</p>
                                </div>`;
                            }).join('')}
                        </div>
                    </div>` : ''}

                    ${(item.faq && item.faq.length) ? `
                    <div class="space-y-2">
                        <span class="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase block">❓ 선생님 단골 질문 Q&amp;A</span>
                        ${item.faq.map(f => `
                            <div class="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 space-y-1.5">
                                <p class="text-xs font-extrabold text-slate-800 dark:text-slate-100"><span class="text-rose-500 mr-1">Q.</span>${escapeHTML(f.q)}</p>
                                <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed"><span class="font-extrabold text-blue-600 dark:text-blue-400 mr-1">A.</span>${escapeHTML(f.a)}</p>
                            </div>
                        `).join('')}
                    </div>` : ''}

                    ${item.legalBasis ? `
                    <div class="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div class="space-y-0.5">
                            <span class="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 block"><i class="fa-solid fa-gavel mr-1"></i>근거 법령 및 공식 지침</span>
                            <p class="text-xs font-bold text-slate-800 dark:text-slate-200">${escapeHTML(item.legalBasis.law)}</p>
                            <p class="text-[11px] text-slate-500 dark:text-slate-400">${escapeHTML(item.legalBasis.guide)}</p>
                        </div>
                        <a href="${escapeHTML(lawUrl)}" target="_blank" rel="noopener noreferrer" class="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline shrink-0 text-center">국가법령정보센터 원문 ↗</a>
                    </div>` : ''}
                    <div class="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 space-y-1.5">
                        <span class="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 block">우리 교육청 기준 확인</span>
                        ${officeGuideHTML(OFFICE_GUIDE_QUERIES[item.category] || `${item.keyword} 지침`, false)}
                    </div>

                    ${item.situations && item.situations.length > 0 ? `<div><span class="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase block mb-2">🏫 언제 쓰나요?</span><div class="space-y-2">${item.situations.map(sit => `<div class="bg-slate-50 dark:bg-slate-900 p-3 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center gap-2"><i class="fa-solid fa-circle-check text-blue-500 dark:text-blue-400 text-xs"></i> <span class="font-medium text-slate-800 dark:text-slate-200">${escapeHTML(sit)}</span></div>`).join('')}</div></div>` : ''}
                    ${item.related && item.related.length > 0 ? `<div><span class="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase block mb-2">🔗 관련 교직어</span><div class="flex flex-wrap gap-2">${item.related.map(rel => { const found = DB.find(d => d.keyword === rel); return found ? `<button data-on-click="openDetail(${found.id})" class="px-3 py-1.5 bg-slate-100 dark:bg-slate-700 rounded-xl text-xs font-semibold hover:text-blue-600 dark:hover:text-blue-400 text-slate-800 dark:text-slate-200 transition">${escapeHTML(rel)}</button>` : ''; }).join('')}</div></div>` : ''}
                    ${item.tags && item.tags.length > 0 ? `<div><span class="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase block mb-2">🏷 관련 태그</span><div class="flex flex-wrap gap-1.5">${item.tags.map(t => `<span class="px-2.5 py-1 bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 text-[10px] font-bold rounded-lg border border-slate-200 dark:border-slate-600">#${escapeHTML(t)}</span>`).join('')}</div></div>` : ''}

                    <div class="p-4 rounded-2xl bg-emerald-50/50 dark:bg-slate-900 border border-emerald-200/80 dark:border-slate-700 space-y-2.5">
                        <div class="flex flex-wrap items-center justify-between gap-1.5">
                            <label for="term-custom-note" class="text-xs font-extrabold text-emerald-800 dark:text-emerald-300 whitespace-nowrap"><i class="fa-solid fa-pen-to-square mr-1"></i>우리 학교 기준 메모장</label>
                            <span class="text-[10px] font-semibold text-slate-400 whitespace-nowrap">이 기기에 저장 · 백업 포함</span>
                        </div>
                        <textarea id="term-custom-note" rows="2" maxlength="1000" placeholder="예: 우리 학교 교외체험학습은 연 20일 한도(3일 전 신청) / 행정실 품의는 매월 20일 마감 등 학교별 특이사항을 적어 두세요." class="w-full p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-emerald-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-emerald-500 resize-y">${escapeHTML(customNote)}</textarea>
                        <div class="flex justify-end gap-2">
                            ${customNote ? `<button type="button" data-on-click="saveTermNote(${item.id}, '')" class="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold">메모 지우기</button>` : ''}
                            <button type="button" data-on-click="saveTermNoteFromForm(${item.id})" class="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition">메모 저장</button>
                        </div>
                    </div>

                    <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
                        <div><i class="fa-solid fa-triangle-exclamation mr-1"></i> 지침은 시도교육청별로 다를 수 있습니다. <button type="button" data-on-click="reportTermError(${item.id})" class="ml-1 font-bold text-rose-600 dark:text-rose-400 underline">내용이 틀렸나요?</button></div>
                        <div class="flex items-center gap-3 shrink-0">
                            ${office ? `<a href="${escapeHTML(office.url)}" target="_blank" rel="noopener noreferrer" class="font-bold text-amber-700 dark:text-amber-300 hover:underline">${escapeHTML(office.name)} 바로가기 ↗</a>` : `<button type="button" data-on-click="closeModal(true); openSetupWizard()" class="font-bold text-emerald-600 dark:text-emerald-400 hover:underline">소속 교육청 설정</button>`}
                            <button data-on-click="searchTermKeyword(${item.id})" class="font-bold underline hover:text-blue-600 transition">탐험 시작</button>
                        </div>
                    </div>
                </div>
            `;
            modal.classList.remove('hidden'); document.body.style.overflow = 'hidden';
            content.scrollTop = 0;
            window.addEventListener('keydown', handleModalKeyDown);
            focusModalStart(content);
        }

        function handleModalKeyDown(e) {
            const cp = document.getElementById('command-palette-modal');
            const sw = document.getElementById('setup-wizard-modal');
            const mm = document.getElementById('mobile-menu-modal');
            if ((cp && !cp.classList.contains('hidden')) || (sw && !sw.classList.contains('hidden')) || (mm && !mm.classList.contains('hidden')) || document.querySelector('.yq-back, .ysi-back')) return;
            if (e.key === 'Escape') {
                const menu = document.querySelector('#detail-modal details.search-tools-menu[open]');
                if (menu) { menu.open = false; menu.querySelector('summary')?.focus(); return; } // 열린 더보기 메뉴만 닫기
                closeModal(true); return;
            }
            if (e.key !== 'Tab') return;
            const modal = document.getElementById('detail-modal');
            const controls = [...modal.querySelectorAll('button, summary, a[href], input, textarea, select, [tabindex]:not([tabindex="-1"])')].filter(el => el.getClientRects().length);
            if (!controls.length) return;
            if (e.shiftKey && document.activeElement === controls[0]) { e.preventDefault(); controls.at(-1).focus(); }
            else if (!e.shiftKey && document.activeElement === controls.at(-1)) { e.preventDefault(); controls[0].focus(); }
        }
        function closeModal(popHash = true) {
            if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
                try { window.speechSynthesis.cancel(); ttsSpeakingId = null; } catch (_) {}
            }
            const modal = document.getElementById('detail-modal'); if(modal) modal.classList.add('hidden');
            currentDetailId = null;
            // body는 원래 overflow-hidden 클래스이므로 'auto'로 덮어쓰지 않고 인라인 스타일만 제거
            document.body.style.overflow = ''; window.removeEventListener('keydown', handleModalKeyDown);
            document.title = `${viewTitle(router.current)} | 교직백서 1000`;
            if(lastFocusedElement && document.body.contains(lastFocusedElement)) { try { lastFocusedElement.focus({ preventScroll: true }); } catch(e) {} }
            lastFocusedElement = null;
            if (popHash && (window.location.hash.startsWith('#keyword=') || window.location.hash.startsWith('#term='))) {
                history.replaceState(null, '', buildHash(router.current, router.param));
                rememberSearchResults();
            }
        }

        function shareKeyword(id) {
            const item = DB.find(d => d.id === id); if (!item) return;
            const shareUrl = window.location.href.split('#')[0] + `#term=${encodeURIComponent(`term:${canonicalTermId(item.id)}`)}`;
            if(navigator.share) navigator.share({ title: `교직백서 - ${item.keyword}`, url: shareUrl }).catch(()=>{});
            else copyText(shareUrl, '링크 복사 완료');
        }

        function toggleBookmark(id) {
            let b = Storage.get('bookmarks', []);
            const canonical = canonicalTermId(id);
            const exists = b.some(saved => canonicalTermId(saved) === canonical);
            if(exists) b = b.filter(saved => canonicalTermId(saved) !== canonical);
            else b.push(canonical);
            if (!Storage.set('bookmarks', b)) return;
            showToast(exists ? '즐겨찾기 해제' : '즐겨찾기 저장', exists ? 'info' : 'success');
            updateBookmarkBadge();
            if (isModalOpen() && currentDetailId === canonical) openDetail(canonical, false);
            // 검색 화면은 전체 재렌더링 대신 결과만 갱신 (입력한 검색어·필터 유지)
            if (router.current === 'search') handleSearch();
            else if (router.current === 'mybox') router.render();
        }

        function renderSituations(container) {
            situationCat = ''; // 화면에 새로 들어오면 전체 목록부터 (링크로 연 상황이 분류에 가려지지 않게)
            container.innerHTML = `
                <div class="space-y-6 animate-fade-in">
                    <div><h2 class="text-2xl font-bold tracking-tight mb-1 text-slate-900 dark:text-white">상황 가이드</h2><p class="editorial-help">상황을 검색해 먼저 확인할 사항과 처리 순서를 보세요.</p></div>
                    <div class="flex items-center gap-2 max-w-xl">
                        <div class="relative flex-1 min-w-0"><input type="text" id="situation-search-input" aria-label="상황 가이드 검색" enterkeyhint="search" placeholder="다침, 학폭, 예산 검색" class="editorial-field w-full pl-10 pr-4 py-2.5 rounded-xl"><i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"></i></div>
                        <button type="button" data-act="toggleAllSituations" id="situation-toggle-all" class="shrink-0 min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-600 text-sm font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800">모두 펼치기</button>
                    </div>
                    <div id="situation-cats" class="scroll-fade flex flex-nowrap gap-2 overflow-x-auto hide-scrollbar min-w-0" role="group" aria-label="상황 분류"></div>
                    <div id="situations-grid" class="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start"></div>
                </div>
            ` + FOOTER_HTML;
            const sitInput = document.getElementById('situation-search-input');
            if (sitInput) sitInput.addEventListener('input', debounce(() => updateSituationsGrid(sitInput.value.trim()), 150));
            updateSituationsGrid('');
        }

        // 상황 가이드는 제목 목록 + 펼치기. 펼친 상황은 이 탭이 열려 있는 동안 기억 (링크·검색으로 들어온 상황은 자동으로 펼침)
        let situationCat = '';
        const situationOpen = new Set((() => { try { return JSON.parse(sessionStorage.getItem('gb1000_sit_open') || '[]'); } catch (_) { return []; } })());
        function saveSituationOpen() { try { sessionStorage.setItem('gb1000_sit_open', JSON.stringify([...situationOpen])); } catch (_) {} }
        function setSituationCardOpen(card, open) {
            const btn = card.querySelector('.situation-toggle'), body = card.querySelector('.situation-body'); if (!btn || !body) return;
            btn.setAttribute('aria-expanded', String(open)); body.hidden = !open; card.classList.toggle('is-open', open);
        }
        function toggleSituationCard(publicId) {
            const card = document.getElementById(`situation-${publicId}`); if (!card) return;
            const open = card.querySelector('.situation-toggle').getAttribute('aria-expanded') !== 'true';
            if (open) situationOpen.add(publicId); else situationOpen.delete(publicId);
            saveSituationOpen(); setSituationCardOpen(card, open); updateSituationToggleAll();
        }
        function updateSituationToggleAll() {
            const btn = document.getElementById('situation-toggle-all'); if (!btn) return;
            const cards = [...document.querySelectorAll('#situations-grid .situation-card')];
            btn.textContent = cards.length && cards.every(c => c.classList.contains('is-open')) ? '모두 접기' : '모두 펼치기';
        }
        function toggleAllSituations() {
            const cards = [...document.querySelectorAll('#situations-grid .situation-card')];
            const open = !cards.every(c => c.classList.contains('is-open'));
            cards.forEach(c => { const id = c.id.replace(/^situation-/, ''); if (open) situationOpen.add(id); else situationOpen.delete(id); setSituationCardOpen(c, open); });
            saveSituationOpen(); updateSituationToggleAll();
        }
        function setSituationCat(cat) {
            situationCat = cat;
            updateSituationsGrid(document.getElementById('situation-search-input')?.value.trim() || '');
        }
        function updateSituationsGrid(filterQuery) {
            const grid = document.getElementById('situations-grid'); if(!grid) return;
            const cats = [...new Set(SITUATIONS.map(x => x.category))];
            const catBox = document.getElementById('situation-cats');
            if (catBox) catBox.innerHTML = ['', ...cats].map(c => `<button type="button" data-cat="${escapeHTML(c)}" data-act="setSituationCat" data-arg-key="cat" aria-pressed="${situationCat === c}" class="shrink-0 min-h-[40px] px-3 rounded-full border text-xs font-bold ${situationCat === c ? 'bg-slate-800 text-white border-slate-800 dark:bg-slate-100 dark:text-slate-900' : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'}">${c ? escapeHTML(c) : '전체'} ${c ? SITUATIONS.filter(x => x.category === c).length : SITUATIONS.length}</button>`).join('');
            const filtered = matchingSituations(filterQuery).filter(sit => !situationCat || sit.category === situationCat);
            if(filtered.length === 0) { grid.innerHTML = `<div class="col-span-full text-center py-12 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700"><p class="text-slate-400 text-sm">검색 결과가 없습니다.</p></div>`; return; }
            grid.innerHTML = filtered.map(sit => {
                const keyword = sit.relatedKeywords[0];
                const action = SITUATION_ACTION_MAP[sit.id] || {};
                const workflow = NAVIGATOR_COURSES.find(course => course.id === action.course);
                const progress = situationProgress(sit);
                const selected = sit.publicId === router.param || String(sit.id) === router.param;
                const open = selected || situationOpen.has(sit.publicId) || (filterQuery && filtered.indexOf(sit) < 2);
                const bodyId = `situation-body-${sit.id}`;
                return `
                    <article id="situation-${escapeHTML(sit.publicId)}" data-open="${open}" class="${open ? 'is-open ' : ''}situation-card bg-white dark:bg-slate-800 p-5 sm:p-6 rounded-2xl border ${selected ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-200/80 dark:border-slate-700'} shadow-sm">
                        <header>
                            <h3 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white"><button type="button" class="situation-toggle" aria-expanded="${open}" aria-controls="${bodyId}" data-public-id="${escapeHTML(sit.publicId)}" data-act="toggleSituationCard" data-arg-key="publicId">
                                <span class="min-w-0"><span class="featured-search-type block">${escapeHTML(sit.category)}${progress ? ` · 처리 중 ${progress.done}/${progress.total}` : ''}</span><span class="block">${escapeHTML(sit.title)}</span></span>
                                <i class="fa-solid fa-chevron-down situation-chevron" aria-hidden="true"></i>
                            </button></h3>
                            ${sit.summary ? `<p class="editorial-help">${escapeHTML(sit.summary)}</p>` : ''}
                        </header>
                        <div id="${bodyId}" class="situation-body"${open ? '' : ' hidden'}>
                        ${sit.firstCheck.length ? `<div class="situation-first">
                            <h4 class="text-sm font-bold text-emerald-700 dark:text-emerald-300">먼저 확인할 것</h4>
                            <ul class="space-y-1 text-sm text-slate-700 dark:text-slate-200">${sit.firstCheck.map(text => `<li>${escapeHTML(text)}</li>`).join('')}</ul>
                        </div>` : ''}
                        <button type="button" data-situation-start data-public-id="${escapeHTML(sit.publicId)}" data-act="openSituationRun" data-arg-key="publicId" class="editorial-action editorial-action-primary situation-start">
                            <span>${progress ? '이어서 처리하기' : '단계별로 처리하기'}</span>
                            ${progress ? `<span>${progress.done}/${progress.total}</span>` : ''}
                        </button>
                        ${sit.steps.length ? `<div class="space-y-2">
                            <h4 class="text-sm font-bold text-slate-900 dark:text-white">처리 순서</h4>
                            <ol class="list-decimal pl-5 space-y-2 text-sm text-slate-700 dark:text-slate-200">${sit.steps.map(text => `<li>${escapeHTML(text)}</li>`).join('')}</ol>
                        </div>` : ''}
                        ${sit.caution.length ? `<div class="space-y-1 text-xs">
                            <h4 class="font-bold text-rose-600 dark:text-rose-300">주의할 점</h4>
                            <ul class="list-disc pl-5 space-y-1 text-slate-700 dark:text-slate-200">${sit.caution.map(text => `<li>${escapeHTML(text)}</li>`).join('')}</ul>
                        </div>` : ''}
                        <div class="situation-support">
                            ${reviewDetailsHTML(sit.publicId, '공식 근거와 확인일')}
                            ${sit.script ? `<details>
                                <summary>보호자 통화 문구</summary>
                                <blockquote class="editorial-help">${escapeHTML(sit.script)}</blockquote>
                                <button type="button" data-script="${escapeHTML(sit.script)}" data-on-click="copyText(this.dataset.script, '통화 문구를 복사했습니다.')" class="editorial-action">통화 문구 복사</button>
                            </details>` : ''}
                            <details>
                                <summary>관련 양식과 자료</summary>
                                <div class="featured-search-actions">
                                    ${action.doc ? `<button type="button" data-on-click="router.navigate('tools-doc', '${action.doc}')" class="editorial-action">${escapeHTML(action.docLabel)}</button>` : ''}
                                    ${workflow ? `<button type="button" data-public-id="${escapeHTML(workflow.publicId)}" data-on-click="router.navigate('navigator', this.dataset.publicId)" class="editorial-action">업무 순서 보기</button>` : ''}
                                    ${keyword ? `<button type="button" data-kw="${escapeHTML(keyword)}" data-act="openDetailByKeyword" data-arg-key="kw" class="editorial-action">${escapeHTML(keyword)} 용어 보기</button>` : ''}
                                </div>
                                <div class="mt-2">${officeGuideHTML(OFFICE_GUIDE_QUERIES[sit.category] || sit.title.replace(/요$/, ''))}</div>
                            </details>
                        </div>
                        </div>
                    </article>`;
            }).join('');
            updateSituationToggleAll();
            if (router.param) requestAnimationFrame(() => document.getElementById(`situation-${SITUATIONS.find(item => item.publicId === router.param || String(item.id) === router.param)?.publicId}`)?.scrollIntoView({ block: 'start', behavior: 'instant' }));
        }

        // 상황 가이드 단계별 처리: 체크한 시각만 이 기기에 저장 (메모·이름 등 자유 입력 없음)
        function situationRuns() { const r = Storage.get('situation_runs', {}); return r && typeof r === 'object' && !Array.isArray(r) ? r : {}; }
        function situationRunItems(sit) {
            return [
                ...sit.firstCheck.map(text => ({ key: `f:${text}`, group: '먼저 확인', text })),
                ...sit.steps.map((text, i) => ({ key: `s:${text}`, group: '처리 단계', text, n: i + 1 }))
            ];
        }
        function situationProgress(sit) {
            const run = situationRuns()[sit.publicId]; if (!run) return null;
            const items = situationRunItems(sit);
            const done = items.filter(it => run.checks?.[it.key]).length;
            return { run, done, total: items.length };
        }
        function hhmm(iso) { const d = new Date(iso); return isNaN(d) ? '' : `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }
        function openSituationRun(publicId) {
            const sit = SITUATIONS.find(item => item.publicId === publicId); if (!sit) return;
            const m = document.getElementById('setup-wizard-modal'); const c = document.getElementById('setup-wizard-content'); if (!m || !c) return;
            const runs = situationRuns();
            if (!runs[publicId]) { runs[publicId] = { startedAt: new Date().toISOString(), checks: {} }; Storage.set('situation_runs', runs); Usage.event('situation_run'); }
            const run = runs[publicId];
            const items = situationRunItems(sit);
            const done = items.filter(it => run.checks[it.key]).length;
            const legacyChecks = Object.keys(run.checks).some(key => /^[fs]\d+$/.test(key));
            const pct = Math.round(done / items.length * 100);
            const act = SITUATION_ACTION_MAP[sit.id] || {};
            const row = it => `
                        <label class="flex items-start gap-3 min-h-[48px] p-3 rounded-xl border cursor-pointer ${run.checks[it.key] ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800/50' : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'}">
                            <input type="checkbox" ${run.checks[it.key] ? 'checked' : ''} data-step-key="${escapeHTML(it.key)}" data-on-change="toggleSituationStep('${escapeHTML(publicId)}', this.dataset.stepKey)" class="w-5 h-5 mt-0.5 shrink-0 accent-emerald-600">
                            <span class="flex-1 text-sm ${run.checks[it.key] ? 'text-slate-500 dark:text-slate-400 line-through' : 'text-slate-800 dark:text-slate-100 font-semibold'}">${it.n ? `<b class="mr-1">${it.n}.</b>` : ''}${escapeHTML(it.text)}</span>
                            ${run.checks[it.key] ? `<span class="shrink-0 text-xs font-bold text-emerald-700 dark:text-emerald-300">${hhmm(run.checks[it.key])}</span>` : ''}
                        </label>`;
            c.innerHTML = `
                <div class="space-y-4">
                    <div class="flex items-start justify-between gap-3">
                        <div>
                            <span class="text-xs font-bold px-2.5 py-1 bg-amber-50 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 rounded-lg">${escapeHTML(sit.category)}</span>
                            <h3 id="setup-wizard-title" class="text-xl font-black text-slate-900 dark:text-white mt-2">${escapeHTML(sit.title)}</h3>
                            <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">시작 ${hhmm(run.startedAt)} · 체크하면 시각이 기록돼요</p>
                        </div>
                        <button type="button" data-on-click="closeSituationRun()" class="shrink-0 p-2.5 rounded-xl bg-slate-100 dark:bg-slate-700" aria-label="닫기"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    ${legacyChecks ? `<p class="text-xs text-slate-600 dark:text-slate-300">가이드 절차가 개정되었습니다. 새 체크 항목을 확인해 주세요.</p>` : ''}
                    <div class="flex items-center gap-3"><div class="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden" aria-hidden="true"><div class="h-full bg-emerald-500" style="width:${pct}%"></div></div><span class="text-sm font-extrabold text-emerald-700 dark:text-emerald-300">${done}/${items.length}</span></div>
                    ${sit.firstCheck.length ? `<div class="space-y-2"><h4 class="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">먼저 확인</h4>${items.filter(it => it.group === '먼저 확인').map(row).join('')}</div>` : ''}
                    <div class="space-y-2"><h4 class="text-xs font-extrabold text-blue-700 dark:text-blue-300">처리 단계</h4>${items.filter(it => it.group === '처리 단계').map(row).join('')}</div>
                    ${sit.caution.length ? `<div class="p-3 rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800/50 text-xs text-rose-800 dark:text-rose-200"><b>주의</b> · ${sit.caution.map(escapeHTML).join(' · ')}</div>` : ''}
                    <div class="flex flex-wrap gap-2">
                        ${sit.script ? `<button type="button" data-script="${escapeHTML(sit.script)}" data-on-click="copyText(this.dataset.script, '통화 스크립트를 복사했습니다.')" class="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200">통화 스크립트 복사</button>` : ''}
                        ${act.doc ? `<button type="button" data-on-click="closeSetupWizard(); router.navigate('tools-doc', '${escapeHTML(act.doc)}')" class="px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-xs font-bold text-blue-700 dark:text-blue-300">관련 서식 열기</button>` : ''}
                        ${sit.relatedKeywords[0] ? `<button type="button" data-kw="${escapeHTML(sit.relatedKeywords[0])}" data-on-click="closeSetupWizard(); openDetailByKeyword(this.dataset.kw)" class="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200">'${escapeHTML(sit.relatedKeywords[0])}' 설명</button>` : ''}
                    </div>
                    <div class="flex flex-wrap justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-700">
                        <button type="button" data-on-click="resetSituationRun('${escapeHTML(publicId)}')" class="px-3 py-2 rounded-xl text-xs font-bold text-slate-500 hover:text-rose-600">처음부터 다시</button>
                        <button type="button" data-on-click="copySituationLog('${escapeHTML(publicId)}')" class="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold">처리 경과 복사</button>
                    </div>
                    <p class="text-[11px] text-slate-400 dark:text-slate-500">체크한 시각만 이 기기에 저장됩니다. 경과를 복사해 보고서·기록에 붙여 넣을 때 학생 이름은 직접 채워 주세요.</p>
                </div>`;
            m.classList.remove('hidden');
        }
        function toggleSituationStep(publicId, key) {
            const runs = situationRuns(); const run = runs[publicId]; if (!run) return;
            if (run.checks[key]) delete run.checks[key]; else run.checks[key] = new Date().toISOString();
            run.updatedAt = new Date().toISOString();
            if (Storage.set('situation_runs', runs)) updateHomeSituationResume();
            openSituationRun(publicId);
        }
        function resetSituationRun(publicId) {
            if (!confirm('체크한 기록을 지우고 처음부터 다시 할까요?')) return;
            const runs = situationRuns();
            delete runs[publicId];
            if (!Storage.set('situation_runs', runs)) return;
            updateHomeSituationResume();
            closeSetupWizard();
            if (router.current === 'situations') updateSituationsGrid(document.getElementById('situation-search-input')?.value.trim() || '');
            showToast('기록을 지웠습니다.');
        }
        function copySituationLog(publicId) {
            const sit = SITUATIONS.find(item => item.publicId === publicId); const run = situationRuns()[publicId]; if (!sit || !run) return;
            const day = new Date(run.startedAt);
            const items = situationRunItems(sit);
            const lines = [`[${sit.title}] 처리 경과`, `시작: ${koreanDate(day)} ${hhmm(run.startedAt)}`, ''];
            items.forEach(it => lines.push(`${run.checks[it.key] ? `✔ ${hhmm(run.checks[it.key])}` : '☐ --:--'}  ${it.group === '먼저 확인' ? '(확인) ' : `${it.n}. `}${it.text}`));
            const htmlTable = `<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-family:'Malgun Gothic',sans-serif;font-size:11pt"><thead><tr style="background:#f1f5f9"><th>완료 시각</th><th>단계 구분</th><th>[${escapeHTML(sit.title)}] 조치 항목</th></tr></thead><tbody>${items.map(it => `<tr><td align="center">${run.checks[it.key] ? `✔ ${escapeHTML(hhmm(run.checks[it.key]))}` : '☐ --:--'}</td><td align="center">${escapeHTML(it.group)}</td><td>${escapeHTML(it.text)}</td></tr>`).join('')}</tbody></table>`;
            copyRichTable(lines.join('\n'), htmlTable, '처리 경과(한글·엑셀 표 서식 포함)를 복사했습니다.');
        }

        // 역할별 시작 코스: 앱에 있는 용어·상황 가이드·업무 순서·도구를 역할에 맞는 순서로 묶음
        const START_COURSES = [
            { id: 'newbie', label: '신규 교사 첫 달', icon: 'fa-seedling', who: '첫 발령 · 저경력', items: [
                { t: 'term', id: 147, why: '신규 교사가 처음 마주치는 일의 큰 그림' },
                { t: 'term', id: 152, why: '교무실에서 서로 기대하는 기본 예절' },
                { t: 'view', view: 'mybox', param: null, label: '내 학교·학급 기본 정보 입력', why: '서식 자동 입력과 교육청 지침 바로가기의 출발점' },
                { t: 'term', id: 5, why: '출결·성적·복무를 처리하는 시스템' },
                { t: 'term', id: 6, why: '공문과 예산을 처리하는 시스템' },
                { t: 'term', id: 60, why: '모든 업무 처리의 기본 단위' },
                { t: 'term', id: 65, why: '공문 문장의 기본 형식' },
                { t: 'term', id: 3, why: '돈을 쓰기 전에 먼저 받는 결재' },
                { t: 'situation', id: 'situation:05', why: '아파서 출근이 어려울 때 처리 순서' },
                { t: 'term', id: 31, why: '해마다 챙기는 복지 제도' },
                { t: 'term', id: 148, why: '물어볼 선배를 정식으로 두는 방법' }
            ] },
            { id: 'homeroom', label: '담임 한 학기', icon: 'fa-people-roof', who: '처음 담임 · 학년 변경', items: [
                { t: 'term', id: 151, why: '새 학기 첫 주에 몰리는 일' },
                { t: 'term', id: 149, why: '1년 학급 운영의 뼈대' },
                { t: 'view', view: 'tools-class', param: null, label: '학급 도구 둘러보기', why: '자리 배치·발표자 뽑기·타이머' },
                { t: 'view', view: 'timetable', param: null, label: '우리 반 시간표 입력', why: '홈에 지금 몇 교시인지와 종 알림 표시' },
                { t: 'term', id: 83, why: '매일 하는 출결 처리' },
                { t: 'situation', id: 'situation:06', why: '학생이 연락 없이 안 왔을 때' },
                { t: 'situation', id: 'situation:01', why: '수업 중 다쳤을 때 처리 순서' },
                { t: 'situation', id: 'situation:03', why: '학교폭력 신고를 받았을 때' },
                { t: 'situation', id: 'situation:02', why: '학부모 항의가 들어왔을 때' },
                { t: 'workflow', id: 'workflow:07', why: '상담주간 준비부터 마무리까지' },
                { t: 'situation', id: 'situation:15', why: '학기말 생활기록부 마감' }
            ] },
            { id: 'transfer', label: '새 학교 전입', icon: 'fa-school-flag', who: '전보 · 복직 후 새 학교', items: [
                { t: 'view', view: 'mybox', param: 'calendar', label: '새 학교 학사일정 입력', why: '방학·개학 D-day와 이번 주 할 일의 기준' },
                { t: 'view', view: 'timetable', param: null, label: '새 시간표 입력', why: '학교마다 다른 교시 시각 반영' },
                { t: 'term', id: 42, why: '예산·물품·시설을 함께 처리할 부서' },
                { t: 'term', id: 50, why: '안전사고·감염병 때 먼저 찾을 사람' },
                { t: 'term', id: 51, why: '학생 상담을 함께 할 사람' },
                { t: 'term', id: 39, why: '학교 주요 결정이 이뤄지는 곳' },
                { t: 'term', id: 62, why: '새 학교 공문 흐름 익히기' },
                { t: 'situation', id: 'situation:11', why: '알레르기 학생 확인' },
                { t: 'situation', id: 'situation:14', why: '학생 정보를 보낼 때 주의할 점' },
                { t: 'situation', id: 'situation:12', why: '복직 후 전입이라면' }
            ] },
            { id: 'manager', label: '처음 맡은 부장·업무담당', icon: 'fa-briefcase', who: '부장 · 업무담당자', items: [
                { t: 'term', id: 53, why: '내년 예산을 미리 요구하는 절차' },
                { t: 'workflow', id: 'workflow:06', why: '물품 구입 전 과정 한 번에' },
                { t: 'term', id: 56, why: '물건이 도착했을 때 할 일' },
                { t: 'term', id: 55, why: '업체에 일을 맡길 때' },
                { t: 'term', id: 54, why: '한 해 예산 마무리' },
                { t: 'term', id: 66, why: '행사·사업이 끝나면 쓰는 문서' },
                { t: 'workflow', id: 'workflow:01', why: '체험학습 기획부터 정산까지' },
                { t: 'view', view: 'tools-board', param: null, label: '업무 체크리스트 보드 만들기', why: '행사 준비를 동학년과 나눠 관리' },
                { t: 'term', id: 58, why: '외부 정보 요청에 답할 때' },
                { t: 'term', id: 59, why: '명단·자료를 다룰 때 지킬 것' }
            ] }
        ];
        function startCourseItemKey(it) { return it.t === 'view' ? `view:${it.view}:${it.param || ''}` : it.t === 'term' ? `term:${it.id}` : it.id; }
        function startCourseItemInfo(it) {
            if (it.t === 'term') { const term = DB.find(d => d.id === it.id); return term ? { title: term.keyword, kind: '용어', icon: 'fa-book-open' } : null; }
            if (it.t === 'situation') { const sit = SITUATIONS.find(x => x.publicId === it.id); return sit ? { title: sit.title, kind: '상황 가이드', icon: 'fa-triangle-exclamation' } : null; }
            if (it.t === 'workflow') { const course = NAVIGATOR_COURSES.find(x => x.publicId === it.id); return course ? { title: course.title, kind: '업무 순서', icon: 'fa-route' } : null; }
            return { title: it.label, kind: '도구', icon: 'fa-screwdriver-wrench' };
        }
        function startCourseState() {
            const st = Storage.get('start_courses', {});
            return st && typeof st === 'object' && !Array.isArray(st) ? { active: typeof st.active === 'string' ? st.active : '', done: st.done && typeof st.done === 'object' ? st.done : {} } : { active: '', done: {} };
        }
        function startCourseProgress(course) {
            const done = startCourseState().done[course.id] || {};
            const items = course.items.filter(startCourseItemInfo);
            return { done: items.filter(it => done[startCourseItemKey(it)]).length, total: items.length };
        }
        function setStartCourseDone(courseId, key, value) {
            const st = startCourseState(); st.done[courseId] = st.done[courseId] || {};
            if (value) st.done[courseId][key] = true; else delete st.done[courseId][key];
            Storage.set('start_courses', st);
        }
        function chooseStartCourse(courseId) {
            const st = startCourseState(); st.active = START_COURSES.some(c => c.id === courseId) ? courseId : '';
            Storage.set('start_courses', st);
            router.navigate('start', st.active || null);
        }
        function openStartCourseItem(courseId, index) {
            const course = START_COURSES.find(c => c.id === courseId); const it = course?.items[index]; if (!it) return;
            setStartCourseDone(courseId, startCourseItemKey(it), true);
            Usage.event('start_course_open');
            if (it.t === 'term') { router.render(); openDetail(it.id); }
            else if (it.t === 'situation') router.navigate('situations', it.id);
            else if (it.t === 'workflow') router.navigate('navigator', it.id);
            else router.navigate(it.view, it.param);
        }
        function toggleStartCourseItem(courseId, index) {
            const course = START_COURSES.find(c => c.id === courseId); const it = course?.items[index]; if (!it) return;
            const key = startCourseItemKey(it);
            setStartCourseDone(courseId, key, !(startCourseState().done[courseId] || {})[key]);
            router.render();
        }
        // 신규 교사 30일 코스: 발령일(settings.appointDate)부터 날짜에 맞춰 '오늘 할 것 1개'를 홈에 보여 줌
        const NEWBIE_30 = [
            { day: 1, t: 'term', id: 147, why: '신규 교사가 처음 마주치는 일의 큰 그림' },
            { day: 1, t: 'view', view: 'mybox', param: null, label: '내 학교·학급 기본 정보 입력', why: '서식 자동 입력과 교육청 지침 바로가기의 출발점' },
            { day: 2, t: 'term', id: 152, why: '교무실에서 서로 기대하는 기본 예절' },
            { day: 3, t: 'term', id: 5, why: '출결·성적·복무를 처리하는 시스템' },
            { day: 4, t: 'view', view: 'timetable', param: null, label: '우리 반 시간표 입력', why: '홈에 지금 몇 교시인지와 종 알림 표시' },
            { day: 5, t: 'term', id: 6, why: '공문과 예산을 처리하는 시스템' },
            { day: 7, t: 'term', id: 60, why: '모든 업무 처리의 기본 단위' },
            { day: 8, t: 'term', id: 65, why: '공문 문장의 기본 형식' },
            { day: 10, t: 'term', id: 3001, why: '개인 사정으로 쉬는 방법과 보결' },
            { day: 11, t: 'situation', id: 'situation:05', why: '아파서 출근이 어려울 때 처리 순서' },
            { day: 13, t: 'term', id: 3, why: '돈을 쓰기 전에 먼저 받는 결재' },
            { day: 15, t: 'view', view: 'attendance', param: null, label: '출결 증빙 체크 써 보기', why: '결석 서류를 놓치지 않는 습관' },
            { day: 17, t: 'term', id: 2001, why: '1년 내내 쌓아 가는 학생 기록' },
            { day: 20, t: 'term', id: 31, why: '해마다 챙기는 복지 제도' },
            { day: 22, t: 'term', id: 3005, why: '첫 급여명세서의 담임·보직 수당' },
            { day: 25, t: 'term', id: 4, why: '사안이 생기면 처음 할 일' },
            { day: 27, t: 'term', id: 3007, why: '교사가 꼭 지켜야 하는 신고 의무' },
            { day: 30, t: 'term', id: 148, why: '물어볼 선배를 정식으로 두는 방법' }
        ];
        function newbiePlan(now = new Date()) {
            const start = parseYMD(getSettings().appointDate || ''); if (isNaN(start)) return null;
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            const dayNo = Math.floor((today - start) / 86400000) + 1;
            const done = startCourseState().done.newbie30 || {};
            const items = NEWBIE_30.map((it, idx) => ({ ...it, idx, key: startCourseItemKey(it), info: startCourseItemInfo(it) })).filter(x => x.info).map(x => ({ ...x, done: !!done[x.key] }));
            const todayItem = dayNo >= 1 ? items.find(x => !x.done && x.day <= dayNo) || null : null;
            const next = items.find(x => !x.done && x.day > dayNo) || null;
            return { dayNo, items, todayItem, next, finished: items.every(x => x.done) };
        }
        function setAppointDate() {
            const v = document.getElementById('newbie-date')?.value || '';
            if (v && !validBackupDate(v)) { showToast('날짜를 골라 주세요.', 'error'); return; }
            if (saveSetting('appointDate', v)) { showToast(v ? '30일 코스를 켰어요. 홈에서 매일 오늘 할 것을 알려 드려요.' : '30일 코스를 껐어요.'); router.render(); }
        }
        function openNewbieItem(idx) {
            const it = NEWBIE_30[idx]; if (!it) return;
            setStartCourseDone('newbie30', startCourseItemKey(it), true);
            if (it.t === 'term') { router.render(); openDetail(it.id); }
            else if (it.t === 'situation') router.navigate('situations', it.id);
            else router.navigate(it.view, it.param);
        }
        function toggleNewbieItem(idx) {
            const it = NEWBIE_30[idx]; if (!it) return; const key = startCourseItemKey(it);
            setStartCourseDone('newbie30', key, !(startCourseState().done.newbie30 || {})[key]);
            router.render();
        }
        function newbie30HTML() {
            const date = getSettings().appointDate || ''; const plan = newbiePlan();
            return `
                    <section class="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 space-y-3" aria-label="신규 교사 30일 코스">
                        <div class="flex flex-wrap items-end justify-between gap-2">
                            <div><h3 class="text-base font-bold text-slate-900 dark:text-white">📅 날짜에 맞춘 30일 코스</h3><p class="text-xs text-slate-600 dark:text-slate-300">첫 출근일을 넣으면 날짜에 맞춰 <b>오늘 할 것 1개</b>를 홈 '이번 주 할 일'에 띄워요. 마감 알림을 켜 두면 앱을 열 때 알려 줘요.</p></div>
                            <div class="flex flex-wrap items-center gap-2"><label for="newbie-date" class="text-xs font-bold text-slate-600 dark:text-slate-300">첫 출근일</label><input id="newbie-date" type="date" value="${escapeHTML(date)}" class="px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100"><button type="button" data-act="setAppointDate" class="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold">${date ? '바꾸기' : '켜기'}</button>${date ? `<button type="button" data-on-click="clearAppointDate()" class="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold">끄기</button>` : ''}</div>
                        </div>
                        ${plan ? `
                        <p class="text-sm font-bold text-slate-800 dark:text-slate-100">${plan.dayNo < 1 ? `첫 출근까지 ${1 - plan.dayNo}일 남았어요.` : plan.finished ? '🎉 30일 코스를 모두 마쳤어요!' : plan.todayItem ? `${plan.dayNo}일째 · 오늘 할 것: <button type="button" data-on-click="openNewbieItem(${plan.todayItem.idx})" class="text-blue-700 dark:text-blue-300 underline">${escapeHTML(plan.todayItem.info.title)}</button>` : `${plan.dayNo}일째 · 오늘은 쉬어 가요${plan.next ? ` (다음: ${plan.next.day}일째 ${escapeHTML(plan.next.info.title)})` : ''}`}</p>
                        <ol class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">${plan.items.map(x => `<li class="flex items-center gap-2 text-xs ${x.done ? 'text-slate-500 dark:text-slate-400' : x.day <= plan.dayNo ? 'text-slate-900 dark:text-white font-semibold' : 'text-slate-600 dark:text-slate-300'}"><input type="checkbox" ${x.done ? 'checked' : ''} data-on-change="toggleNewbieItem(${x.idx})" aria-label="${escapeHTML(x.info.title)} 완료" class="w-4 h-4 shrink-0 accent-emerald-600"><span class="w-12 shrink-0 font-bold">${x.day}일째</span><button type="button" data-on-click="openNewbieItem(${x.idx})" class="text-left hover:underline">${escapeHTML(x.info.title)}</button></li>`).join('')}</ol>` : ''}
                    </section>`;
        }
        function renderStartCourses(container) {
            const st = startCourseState();
            const active = START_COURSES.find(c => c.id === (router.param || st.active)) || null;
            const cards = START_COURSES.map(c => {
                const pr = startCourseProgress(c); const pct = pr.total ? Math.round(pr.done / pr.total * 100) : 0;
                const on = active && active.id === c.id;
                return `<button type="button" data-on-click="chooseStartCourse('${c.id}')" aria-pressed="${!!on}" class="text-left p-3 sm:p-4 rounded-2xl border ${on ? 'border-blue-600 ring-2 ring-blue-500/20 bg-blue-50/60 dark:bg-blue-900/20' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-blue-400'} transition">
                    <span class="flex items-center gap-1.5 sm:gap-2 min-w-0 text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white"><i class="fa-solid ${c.icon} text-blue-600 dark:text-blue-400"></i>${c.label}</span>
                    <span class="block text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1">${c.who}</span>
                    <span class="mt-3 flex items-center gap-2"><span class="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden"><span class="block h-full bg-blue-600" style="width:${pct}%"></span></span><span class="text-xs font-bold text-slate-600 dark:text-slate-300">${pr.done}/${pr.total}</span></span>
                </button>`;
            }).join('');
            const doneMap = active ? (st.done[active.id] || {}) : {};
            const list = active ? active.items.map((it, i) => ({ it, i, info: startCourseItemInfo(it) })).filter(x => x.info).map(({ it, i, info }, n) => {
                const done = !!doneMap[startCourseItemKey(it)];
                return `<li class="flex items-center gap-3 p-3 rounded-2xl border ${done ? 'bg-emerald-50/60 dark:bg-emerald-900/10 border-emerald-200 dark:border-emerald-800/40' : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'}">
                    <input type="checkbox" ${done ? 'checked' : ''} data-on-change="toggleStartCourseItem('${active.id}', ${i})" aria-label="${escapeHTML(info.title)} 완료" class="w-5 h-5 shrink-0 accent-emerald-600 cursor-pointer">
                    <span class="w-7 text-xs font-extrabold text-slate-400 shrink-0">${String(n + 1).padStart(2, '0')}</span>
                    <button type="button" data-on-click="openStartCourseItem('${active.id}', ${i})" class="flex-1 min-w-0 text-left group">
                        <span class="flex flex-wrap items-center gap-x-2"><span class="text-sm font-bold ${done ? 'text-slate-500 dark:text-slate-400' : 'text-slate-900 dark:text-white'} group-hover:text-blue-600">${escapeHTML(info.title)}</span><span class="text-[11px] font-semibold text-slate-400 whitespace-nowrap"><i class="fa-solid ${info.icon} mr-0.5"></i>${info.kind}</span></span>
                        <span class="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">${escapeHTML(it.why)}</span>
                    </button>
                    <span class="text-slate-300 dark:text-slate-600 shrink-0" aria-hidden="true">›</span>
                </li>`;
            }).join('') : '';
            container.innerHTML = `
                <div class="space-y-6 animate-fade-in">
                    <div><h2 class="text-2xl font-bold tracking-tight mb-1 text-slate-900 dark:text-white">역할별 시작 코스</h2><p class="text-sm text-slate-500 dark:text-slate-400">지금 내 상황에 맞는 코스를 고르면, 먼저 알아 둘 용어·상황 가이드·도구를 순서대로 안내합니다. 열어 본 항목은 자동으로 체크돼요.</p></div>
                    <div class="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">${cards}</div>
                    ${active ? `
                    <section class="space-y-3" aria-label="${active.label} 코스">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <h3 class="text-lg font-bold text-slate-900 dark:text-white">${active.label}</h3>
                            <button type="button" data-on-click="copyStartCourseLink('${active.id}')" class="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"><i class="fa-solid fa-link mr-1"></i>코스 링크 복사</button>
                        </div>
                        <ol class="space-y-2">${list}</ol>
                        ${active.id === 'newbie' ? newbie30HTML() : ''}
                        <p class="text-xs text-slate-400 dark:text-slate-500">각 항목의 내용은 시도교육청·학교마다 다를 수 있으니 상세 화면의 근거와 학교 안내를 함께 확인하세요.</p>
                    </section>` : `<p class="p-5 rounded-2xl bg-white dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-600 text-sm text-slate-500 dark:text-slate-400 text-center">위에서 코스를 하나 골라 주세요.</p>`}
                </div>
            ` + FOOTER_HTML;
        }

        // AI 문장 도우미 (선택): 선생님 본인의 Anthropic API 키로 이 기기에서 직접 요청. 키는 백업에 포함되지 않음
        // AI 모델: 기본은 비용이 낮은 모델, '고급'은 선택 (선생님 본인 키로 요금이 나가므로)
        const AI_MODELS = {
            standard: { id: 'claude-sonnet-5-5', label: '기본 (비용 낮음)', note: '문장 다듬기에 충분하고 요금이 고급의 절반 정도예요.' },
            premium: { id: 'claude-opus-5-5', label: '고급 (더 꼼꼼함)', note: '긴 글이나 미묘한 표현에 더 꼼꼼하지만 요금이 약 2배예요.' }
        };
        function aiModelId() { return (AI_MODELS[getSettings().aiModel] || AI_MODELS.standard).id; }
        const AI_CONFIG = { model: 'claude-sonnet-5-5', sdkUrl: 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.3.0/+esm', keyName: 'gb1000_ai_key' };
        const AI_RULES = '대괄호 표시([학생1], [학교명], [전화번호] 등)는 개인정보를 가린 자리이므로 글자 그대로 두세요. 초안에 없는 사실은 지어내지 마세요. 설명이나 머리말 없이 고친 글만 출력하세요.';
        const AI_MODES = {
            record: { label: '생기부 문장 다듬기', system: `초등학교 교사의 학교생활기록부 문장 작성을 돕습니다. 초안을 학교생활기록부 기재 문체로 다듬으세요: 관찰한 사실과 성장 중심, 객관적 서술, '~함', '~임'처럼 명사형으로 끝맺음. 분량은 초안과 비슷하게 유지하세요. ${AI_RULES}` },
            letter: { label: '가정통신문·알림장 정중하게', system: `초등학교 교사가 학부모에게 보낼 글을 다듬습니다. 정중하고 읽기 쉬운 문장으로 고치되 날짜·시간·장소·준비물 같은 정보는 바꾸지 마세요. ${AI_RULES}` },
            spell: { label: '맞춤법·띄어쓰기만', system: `한국어 맞춤법·띄어쓰기와 명백한 문법 오류만 고치세요. 표현과 내용, 문체는 바꾸지 마세요. ${AI_RULES}` }
        };
        let aiCtx = { targetId: '', mode: 'record', masked: '', map: [], result: '' };
        function aiGetKey() { try { return sessionStorage.getItem(AI_CONFIG.keyName) || localStorage.getItem(AI_CONFIG.keyName) || ''; } catch (_) { return ''; } }
        function aiSetKey(key, remember) {
            try {
                sessionStorage.removeItem(AI_CONFIG.keyName); localStorage.removeItem(AI_CONFIG.keyName);
                if (key) (remember ? localStorage : sessionStorage).setItem(AI_CONFIG.keyName, key);
                return true;
            } catch (_) { return false; }
        }
        function aiKeyRemembered() { try { return !!localStorage.getItem(AI_CONFIG.keyName); } catch (_) { return false; } }
        // 개인정보 가리기: 학급 명단·학생 이름, 학교/교사 이름, 전화번호·이메일·주민번호. 보낸 뒤 결과에서 이 기기 안에서만 되돌림
        function aiMask(text) {
            const map = []; let out = String(text || '');
            const swap = (value, label) => {
                if (!value || value.length < 2 || !out.includes(value)) return;
                let entry = map.find(m => m.value === value);
                if (!entry) { entry = { token: `[${label}]`, value }; map.push(entry); }
                out = out.split(value).join(entry.token);
            };
            const s = getSettings();
            const names = [...new Set([...parseNameList(Storage.get('class_names', '')), typeof recordStudent === 'string' ? recordStudent : ''].map(n => String(n || '').trim()).filter(n => n.length >= 2))].sort((a, b) => b.length - a.length);
            names.forEach((name, i) => swap(name, `학생${i + 1}`));
            swap(String(s.schoolName || '').trim(), '학교명');
            swap(String(s.teacherName || '').trim(), '교사');
            const patterns = [[/\d{6}-?[1-4]\d{6}/g, '주민번호'], [/01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}/g, '전화번호'], [/0\d{1,2}-\d{3,4}-\d{4}/g, '전화번호'], [/[\w.+-]+@[\w-]+\.[\w.-]+/g, '이메일']];
            patterns.forEach(([re, label]) => { out = out.replace(re, m => { const n = map.filter(x => x.token.startsWith(`[${label}`)).length + 1; const token = `[${label}${n}]`; map.push({ token, value: m }); return token; }); });
            return { masked: out, map };
        }
        function aiUnmask(text, map) { let out = String(text || ''); map.forEach(m => { out = out.split(m.token).join(m.value); }); return out; }
        function openAiAssist(targetId, mode = 'record') {
            const el = document.getElementById(targetId);
            const m = document.getElementById('setup-wizard-modal'); const c = document.getElementById('setup-wizard-content'); if (!m || !c) return;
            // 학급 명단이 잠겨 있으면 이름을 가릴 수 없으므로 보내기를 막음
            if (Vault.namesLocked()) { showToast('학급 명단이 잠겨 있어 학생 이름을 가릴 수 없어요. 잠금을 먼저 풀어 주세요.', 'error'); return; }
            const text = (el?.value || '').trim();
            aiCtx = { targetId, mode: AI_MODES[mode] ? mode : 'record', masked: '', map: [], result: '' };
            const { masked, map } = aiMask(text); aiCtx.masked = masked; aiCtx.map = map;
            const hasKey = !!aiGetKey();
            const field = 'w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100 outline-none';
            c.innerHTML = `
                <div class="space-y-4">
                    <div class="flex items-start justify-between gap-3">
                        <div><h3 id="setup-wizard-title" class="text-xl font-black text-slate-900 dark:text-white">AI 문장 도우미 <span class="text-xs font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300 align-middle">선택 기능</span></h3>
                        <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">개인정보를 가린 글만 Anthropic(Claude)으로 보내고, 결과는 이 기기에서 이름을 되돌려 보여 줍니다.</p></div>
                        <button type="button" data-act="closeSetupWizard" class="shrink-0 p-2.5 rounded-xl bg-slate-100 dark:bg-slate-700" aria-label="닫기"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    ${hasKey ? '' : aiKeyFormHTML()}
                    <div class="flex flex-wrap gap-2" role="radiogroup" aria-label="다듬는 방식">${Object.entries(AI_MODES).map(([key, v]) => `<button type="button" role="radio" aria-checked="${key === aiCtx.mode}" data-on-click="selectAiMode(this, '${key}')" class="${key === aiCtx.mode ? AI_BTN_ON : AI_BTN_OFF}">${v.label}</button>`).join('')}</div>
                    <div>
                        <p class="text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">보낼 내용 (개인정보 가림 ${map.length}곳)</p>
                        <pre id="ai-masked" class="${field} whitespace-pre-wrap break-words max-h-40 overflow-y-auto font-sans">${escapeHTML(masked || '(글이 비어 있어요. 먼저 초안을 써 주세요.)')}</pre>
                        <p class="text-[11px] text-amber-700 dark:text-amber-300 mt-1">학급 명단에 없는 이름·별명, 주소 등은 자동으로 가려지지 않아요. 보내기 전에 위 내용을 꼭 확인하세요.</p>
                    </div>
                    <div id="ai-result-box" class="hidden">
                        <p class="text-xs font-bold text-emerald-700 dark:text-emerald-300 mb-1">다듬은 글</p>
                        <textarea id="ai-result" rows="6" class="${field}"></textarea>
                        <div class="flex flex-wrap justify-end gap-2 mt-2">
                            <button type="button" data-on-click="copyFieldValue('ai-result', '다듬은 글을 복사했습니다.')" class="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-sm font-bold text-slate-700 dark:text-slate-200">복사</button>
                            <button type="button" data-act="applyAiResult" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold">원래 글을 이걸로 바꾸기</button>
                        </div>
                    </div>
                    <p id="ai-status" class="text-sm text-slate-500 dark:text-slate-400" aria-live="polite"></p>
                    <div class="flex flex-wrap justify-between items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-700">
                        <button type="button" data-nav="mybox" data-nav-param="ai" class="text-xs font-bold text-slate-500 hover:underline">API 키 관리</button>
                        <button type="button" id="ai-run-btn" data-act="runAiAssist" ${masked ? '' : 'disabled'} class="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-sm font-bold">다듬기 요청</button>
                    </div>
                </div>`;
            m.classList.remove('hidden');
        }
        const AI_BTN_ON = 'px-3 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white';
        const AI_BTN_OFF = 'px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200';
        function aiKeyFormHTML() {
            return `
                    <div class="p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800/50 space-y-2">
                        <label for="ai-key-input" class="block text-xs font-bold text-blue-900 dark:text-blue-200">내 Anthropic API 키</label>
                        <input id="ai-key-input" type="password" autocomplete="off" placeholder="sk-ant-..." class="w-full p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm">
                        <label class="flex items-center gap-2 text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap"><input id="ai-key-remember" type="checkbox" class="w-4 h-4 shrink-0"> 이 기기에 기억하기 (끄면 창 닫을 때 삭제)</label>
                        <p class="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">키는 <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener noreferrer" class="underline font-bold">Anthropic 콘솔</a>에서 만들 수 있고 사용량만큼 요금이 청구됩니다. 키는 이 기기에만 저장되며 백업 파일에 들어가지 않습니다. 공용 컴퓨터에서는 기억하기를 켜지 마세요.</p>
                        <button type="button" data-act="saveAiKeyFromForm" class="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">키 저장</button>
                    </div>`;
        }
        function saveAiKeyFromForm() {
            const key = (document.getElementById('ai-key-input')?.value || '').trim();
            if (!/^sk-ant-[\w-]{10,}$/.test(key)) { showToast('키 형식을 확인해 주세요. sk-ant- 로 시작합니다.', 'error'); return; }
            if (!aiSetKey(key, !!document.getElementById('ai-key-remember')?.checked)) { showToast('이 브라우저에서는 키를 저장할 수 없어요.', 'error'); return; }
            showToast('API 키를 저장했습니다.');
            if (router.current === 'mybox') router.render();
            if (aiCtx.targetId && !document.getElementById('setup-wizard-modal')?.classList.contains('hidden')) openAiAssist(aiCtx.targetId, aiCtx.mode);
        }
        function forgetAiKey() { aiSetKey('', false); showToast('API 키를 이 기기에서 지웠습니다.'); if (router.current === 'mybox') router.render(); }
        let aiSdkPromise = null;
        function loadAiSdk() { if (!aiSdkPromise) aiSdkPromise = import(AI_CONFIG.sdkUrl).catch(err => { aiSdkPromise = null; throw err; }); return aiSdkPromise; }
        async function runAiAssist() {
            const status = document.getElementById('ai-status'); const btn = document.getElementById('ai-run-btn');
            const say = (msg, tone = '') => { if (status) { status.textContent = msg; status.className = `text-sm ${tone || 'text-slate-500 dark:text-slate-400'}`; } };
            const apiKey = aiGetKey();
            if (!apiKey) { say('먼저 API 키를 저장해 주세요.', 'text-rose-600'); return; }
            if (!aiCtx.masked) return;
            if (!navigator.onLine) { say('인터넷에 연결된 상태에서만 쓸 수 있어요.', 'text-rose-600'); return; }
            if (btn) btn.disabled = true; say('다듬는 중… (보통 몇 초~십여 초)'); Usage.event('ai_run');
            let sdk;
            try { sdk = await loadAiSdk(); } catch (_) { say('AI 도구를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.', 'text-rose-600'); if (btn) btn.disabled = false; return; }
            const Anthropic = sdk.default;
            try {
                const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
                const response = await client.beta.messages.create({
                    model: aiModelId(),
                    max_tokens: 16000,
                    output_config: { effort: 'low' },
                    betas: ['server-side-fallback-2026-07-01'],
                    fallbacks: 'default',
                    system: AI_MODES[aiCtx.mode].system,
                    messages: [{ role: 'user', content: aiCtx.masked }]
                });
                if (response.stop_reason === 'refusal') { say('이 글은 AI가 처리하지 않았습니다. 내용을 확인하고 다시 시도해 주세요.', 'text-rose-600'); return; }
                const text = response.content.filter(block => block.type === 'text').map(block => block.text).join('').trim();
                if (!text) { say('결과가 비어 있습니다. 다시 시도해 주세요.', 'text-rose-600'); return; }
                aiCtx.result = aiUnmask(text, aiCtx.map);
                document.getElementById('ai-result-box')?.classList.remove('hidden');
                const out = document.getElementById('ai-result'); if (out) { out.value = aiCtx.result; out.focus(); }
                say(response.stop_reason === 'max_tokens' ? '글이 길어 끝까지 다듬지 못했어요. 나눠서 요청해 주세요.' : '완료! 고친 내용을 확인한 뒤 적용하세요. AI 결과는 틀릴 수 있어요.', response.stop_reason === 'max_tokens' ? 'text-amber-700' : 'text-emerald-700 dark:text-emerald-300');
            } catch (err) {
                if (err instanceof sdk.AuthenticationError || err instanceof sdk.PermissionDeniedError) say('API 키가 올바르지 않거나 권한이 없습니다. 키를 다시 확인해 주세요.', 'text-rose-600');
                else if (err instanceof sdk.RateLimitError) say('요청이 많아 잠시 막혔어요. 1분쯤 뒤에 다시 시도해 주세요.', 'text-rose-600');
                else if (err instanceof sdk.BadRequestError) say(`요청을 처리할 수 없습니다: ${err.message}`.slice(0, 200), 'text-rose-600');
                else if (err instanceof sdk.APIConnectionError) say('AI 서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.', 'text-rose-600');
                else if (err instanceof sdk.APIError) say(`AI 서버 오류(${err.status ?? '알 수 없음'})입니다. 잠시 뒤 다시 시도해 주세요.`, 'text-rose-600');
                else say('알 수 없는 오류가 났습니다. 다시 시도해 주세요.', 'text-rose-600');
            } finally { if (btn) btn.disabled = false; }
        }
        function applyAiResult() {
            const el = document.getElementById(aiCtx.targetId); const out = document.getElementById('ai-result');
            if (!el || !out) return;
            el.value = out.value;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            closeSetupWizard(); showToast('다듬은 글로 바꿨습니다.');
        }
        function aiButtonHTML(targetId, mode) {
            return aiGetKey() ? `<button type="button" data-on-click="openAiAssist('${targetId}', '${mode}')" class="px-3 py-2 bg-violet-50 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300 text-xs font-bold rounded-xl"><i class="fa-solid fa-wand-magic-sparkles mr-1"></i>AI로 다듬기</button>` : '';
        }

        // 사용 통계: 이 기기 안에서만 집계(서버 전송 없음). 끌 수 있고, 원하면 요약만 직접 보내기
        const Usage = {
            KEY: 'usage_stats', MAX_QUERIES: 50, zeroTimer: null,
            enabled() { return getSettings().usageStats !== false; },
            load() {
                const st = Storage.get(this.KEY, null);
                return st && typeof st === 'object' && !Array.isArray(st) && st.v === 1 ? st : { v: 1, since: ymd(new Date()), views: {}, events: {}, zero: {} };
            },
            save(st) { try { localStorage.setItem(Storage.PREFIX + this.KEY, JSON.stringify(st)); } catch (_) {} }, // 통계 저장 실패는 알리지 않음
            view(name) { if (!this.enabled() || !name) return; const st = this.load(); st.views[name] = (st.views[name] || 0) + 1; this.save(st); },
            event(name) { if (!this.enabled()) return; const st = this.load(); st.events[name] = (st.events[name] || 0) + 1; this.save(st); },
            // 결과 0건 검색어: 입력을 멈춘 뒤에만 기록. 숫자·이메일·학급 명단 이름이 들어간 말, 긴 문장은 기록하지 않음
            noteZero(query) {
                clearTimeout(this.zeroTimer);
                const q = normalizeSearch(query);
                if (Vault.namesLocked()) return; // 명단과 비교할 수 없으면 검색어를 기록하지 않음
                if (!this.enabled() || q.length < 2 || q.length > 30 || /\d|@/.test(q)) return;
                const names = parseNameList(Storage.get('class_names', '')).map(n => normalizeSearch(n)).filter(n => n.length >= 2);
                if (names.some(n => q.includes(n))) return;
                this.zeroTimer = setTimeout(() => {
                    const current = normalizeSearch(document.getElementById('main-search-input')?.value || '');
                    if (current !== q) return;
                    const st = this.load(); const rec = st.zero[q] || { n: 0, last: '' };
                    st.zero[q] = { n: rec.n + 1, last: ymd(new Date()) };
                    const keys = Object.keys(st.zero);
                    if (keys.length > this.MAX_QUERIES) keys.sort((a, b) => st.zero[a].last.localeCompare(st.zero[b].last) || st.zero[a].n - st.zero[b].n).slice(0, keys.length - this.MAX_QUERIES).forEach(k => delete st.zero[k]);
                    this.save(st);
                }, 2500);
            },
            clear() { try { localStorage.removeItem(Storage.PREFIX + this.KEY); localStorage.removeItem(Storage.LEGACY + this.KEY); } catch (_) {} }
        };
        const USAGE_EVENT_LABELS = { detail_open: '용어 상세 열기', situation_run: '상황 단계별 처리 시작', start_course_open: '시작 코스 항목 열기', ai_run: 'AI로 다듬기', feedback_send: '의견 보내기' };
        function usageCardHTML(card) {
            const on = Usage.enabled(); const st = Usage.load();
            const viewNames = Object.fromEntries(MENU_PAGES.map(([id, title]) => [id, title.replace(/\s*\(.*\)$/, '')]));
            const views = Object.entries(st.views).sort((a, b) => b[1] - a[1]).slice(0, 6);
            const max = views[0]?.[1] || 1;
            const zero = Object.entries(st.zero).sort((a, b) => b[1].n - a[1].n || b[1].last.localeCompare(a[1].last)).slice(0, 10);
            const events = Object.entries(st.events).filter(([k]) => USAGE_EVENT_LABELS[k]);
            return `
                    <div id="usage-card" class="${card}">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-solid fa-chart-simple text-teal-500"></i> 내 사용 통계 <span class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300">이 기기에만 저장</span></h3>
                            <div class="flex flex-wrap gap-2">
                                <button type="button" data-act="toggleUsageStats" aria-pressed="${on}" class="px-3 py-1.5 rounded-lg text-xs font-bold ${on ? 'bg-teal-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'}">${on ? '집계 켜짐' : '집계 꺼짐'}</button>
                                <button type="button" data-on-click="clearUsageStats()" class="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200">지우기</button>
                            </div>
                        </div>
                        <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">어느 화면을 자주 쓰는지, 검색했는데 결과가 없던 말은 무엇인지 <b>이 기기 안에서만</b> 셉니다. 어디로도 자동 전송하지 않고 백업에도 넣지 않습니다. 숫자·이메일이 들어간 검색어와 학급 명단의 이름이 들어간 검색어는 기록하지 않습니다.</p>
                        ${views.length || zero.length || events.length ? `
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <h4 class="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">많이 연 화면 (${escapeHTML(st.since)}부터)</h4>
                                <ul class="space-y-1.5">${views.map(([v, n]) => `<li class="text-xs"><div class="flex justify-between gap-2 mb-0.5"><span class="font-semibold text-slate-700 dark:text-slate-200 truncate">${escapeHTML(viewNames[v] || v)}</span><span class="text-slate-500">${n}회</span></div><div class="h-1.5 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden"><div class="h-full bg-teal-500" style="width:${Math.round(n / max * 100)}%"></div></div></li>`).join('') || '<li class="text-xs text-slate-400">아직 없음</li>'}</ul>
                                ${events.length ? `<p class="mt-3 text-[11px] text-slate-500 dark:text-slate-400">${events.map(([k, n]) => `${USAGE_EVENT_LABELS[k]} ${n}회`).join(' · ')}</p>` : ''}
                            </div>
                            <div>
                                <h4 class="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">찾았지만 결과가 없던 말</h4>
                                ${zero.length ? `<ul class="flex flex-wrap gap-1.5">${zero.map(([q, r]) => `<li><button type="button" data-q="${escapeHTML(q)}" data-on-click="openFeedback('request', this.dataset.q)" title="이 용어 추가 요청하기" class="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200 text-xs font-semibold hover:underline">${escapeHTML(q)} <span class="opacity-60">${r.n}</span></button></li>`).join('')}</ul><p class="mt-2 text-[11px] text-slate-400">누르면 그 말을 넣어 용어 추가 요청 창이 열려요.</p>` : '<p class="text-xs text-slate-400">아직 없음</p>'}
                            </div>
                        </div>
                        <div class="flex justify-end"><button type="button" data-act="shareUsageSummary" class="px-3 py-2 rounded-xl bg-teal-50 dark:bg-teal-900/30 text-teal-800 dark:text-teal-200 text-xs font-bold">요약을 개발자에게 보내기 (선택)</button></div>` : `<p class="text-xs text-slate-400">${on ? '앱을 쓰면 여기에 쌓입니다.' : '집계가 꺼져 있습니다.'}</p>`}
                    </div>

`;
        }
        function toggleUsageStats() {
            const on = !Usage.enabled();
            saveSetting('usageStats', on);
            if (!on && confirm('집계를 껐습니다. 지금까지 모은 통계도 지울까요?')) Usage.clear();
            router.render();
        }
        // 화면별 횟수와 결과 없는 검색어만 담은 요약을 의견 창에 채워 보여 줌. 보내기 전에 직접 확인·수정
        function shareUsageSummary() {
            const st = Usage.load();
            const views = Object.entries(st.views).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([v, n]) => `${v} ${n}`).join(', ');
            const zero = Object.entries(st.zero).sort((a, b) => b[1].n - a[1].n).slice(0, 15).map(([q, r]) => `${q}(${r.n})`).join(', ');
            openFeedback('request', '사용 통계 요약');
            const body = document.getElementById('fb-body');
            if (body) body.value = `집계 시작: ${st.since}\n많이 연 화면: ${views || '-'}\n결과 없던 검색어: ${zero || '-'}\n\n(보내기 전에 빼고 싶은 내용은 지워 주세요.)`;
            const reason = document.getElementById('fb-reason'); if (reason) reason.value = '기타';
        }

        // 업무 순서: 제목 목록으로 보여 주고 눌러서 단계 펼치기 (펼친 상태는 이 탭에서 유지)
        const navOpen = new Set((() => { try { return JSON.parse(sessionStorage.getItem('gb1000_nav_open') || '[]'); } catch (_) { return []; } })());
        function saveNavOpen() { try { sessionStorage.setItem('gb1000_nav_open', JSON.stringify([...navOpen])); } catch (_) {} }
        function setNavCardOpen(card, open) {
            card.querySelector('.situation-toggle')?.setAttribute('aria-expanded', String(open));
            const body = card.querySelector('.nav-body'); if (body) body.hidden = !open;
        }
        function toggleNavCard(publicId) {
            const card = document.getElementById(`course-${publicId}`); if (!card) return;
            const open = card.querySelector('.situation-toggle').getAttribute('aria-expanded') !== 'true';
            if (open) navOpen.add(publicId); else navOpen.delete(publicId);
            saveNavOpen(); setNavCardOpen(card, open); updateNavToggleAll();
        }
        function toggleAllNav() {
            const cards = [...document.querySelectorAll('#navigator-grid .nav-card')];
            const open = cards.some(c => c.querySelector('.situation-toggle').getAttribute('aria-expanded') !== 'true');
            cards.forEach(c => { const id = c.dataset.publicId; if (open) navOpen.add(id); else navOpen.delete(id); setNavCardOpen(c, open); });
            saveNavOpen(); updateNavToggleAll();
        }
        function updateNavToggleAll() {
            const btn = document.getElementById('nav-toggle-all'); if (!btn) return;
            const allOpen = [...document.querySelectorAll('#navigator-grid .situation-toggle')].every(b => b.getAttribute('aria-expanded') === 'true');
            btn.textContent = allOpen ? '모두 접기' : '모두 펼치기';
        }
        function renderNavigator(container) {
            const target = router.param ? NAVIGATOR_COURSES.find(item => item.publicId === router.param || String(item.id) === router.param) : null;
            if (target) { navOpen.add(target.publicId); saveNavOpen(); }
            container.innerHTML = `
                <div class="space-y-6 animate-fade-in">
                    <div class="flex items-end justify-between gap-3"><div><h2 class="text-2xl font-bold tracking-tight mb-1 text-slate-900 dark:text-white">업무 순서</h2><p class="editorial-help">업무를 눌러 처리 단계와 관련 용어를 확인하세요.</p></div><button type="button" id="nav-toggle-all" data-act="toggleAllNav" class="shrink-0 min-h-[44px] px-3 rounded-xl bg-slate-100 dark:bg-slate-700 text-sm font-bold text-slate-700 dark:text-slate-200">모두 펼치기</button></div>
                    <div id="navigator-grid" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
                        ${NAVIGATOR_COURSES.map(course => {
                            const open = navOpen.has(course.publicId);
                            const bodyId = `nav-body-${course.id}`;
                            return `
                            <div id="course-${escapeHTML(course.publicId)}" data-public-id="${escapeHTML(course.publicId)}" class="nav-card scroll-mt-4 bg-white dark:bg-slate-800 p-5 rounded-3xl border ${target === course ? 'border-emerald-500 ring-2 ring-emerald-500/20' : 'border-slate-200/80 dark:border-slate-700'} shadow-sm">
                                <button type="button" class="situation-toggle" aria-expanded="${open}" aria-controls="${bodyId}" data-public-id="${escapeHTML(course.publicId)}" data-act="toggleNavCard" data-arg-key="publicId">
                                    <span class="min-w-0"><span class="text-xs font-bold px-2.5 py-0.5 bg-emerald-50 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 rounded-lg inline-block">${escapeHTML(course.category)}</span>
                                    <span class="block mt-1.5 text-base font-bold text-slate-900 dark:text-white">${escapeHTML(course.title)}</span>
                                    <span class="block mt-0.5 text-xs text-slate-500 dark:text-slate-400">${course.steps.length}단계</span></span>
                                    <i class="fa-solid fa-chevron-down situation-chevron text-slate-400" aria-hidden="true"></i>
                                </button>
                                <div id="${bodyId}" class="nav-body mt-3" ${open ? '' : 'hidden'}>
                                    ${reviewDetailsHTML(course.publicId)}
                                    <ol class="space-y-3 relative pl-4 border-l-2 border-emerald-500/30 my-4">
                                        ${course.steps.map((st, i) => `<li><span class="text-xs font-bold text-slate-500 dark:text-slate-400 block mb-0.5">${i + 1}단계</span><p class="font-bold text-sm text-slate-800 dark:text-slate-200">${escapeHTML(st)}</p></li>`).join('')}
                                    </ol>
                                    ${course.targetKeyword ? `<button type="button" data-kw="${escapeHTML(course.targetKeyword)}" data-act="openDetailByKeyword" data-arg-key="kw" class="w-full min-h-[44px] bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-sm font-bold transition shadow">관련 핵심 키워드 확인 →</button>` : ''}
                                </div>
                            </div>`;
                        }).join('')}
                    </div>
                </div>
            ` + FOOTER_HTML;
            updateNavToggleAll();
            if (target) requestAnimationFrame(() => document.getElementById(`course-${target.publicId}`)?.scrollIntoView({ block: 'start', behavior: 'instant' }));
        }


        let mapCenterKeyword = "장학사";
        function setMapCenter(id) { const it = DB.find(d => d.id === id); if (it) { mapCenterKeyword = it.keyword; renderMap(document.getElementById('app-view')); } }
        function renderMap(container) {
            const pool = curatedTerms();
            const centerItem = pool.find(d => d.keyword === mapCenterKeyword) || DB.find(d => d.keyword === mapCenterKeyword) || pool[0];
            const rels = centerItem.related || [];
            // 연관어를 먼저, 이후 같은 분류 항목으로 채움 (중심 노드 자신은 제외)
            const relItems = rels.map(k => DB.find(d => d.keyword === k)).filter(it => it && it.id !== centerItem.id);
            const sameCat = shuffle(pool.filter(d => d.category === centerItem.category && d.id !== centerItem.id && !rels.includes(d.keyword)));
            const surround = [...relItems, ...sameCat].slice(0, 8);
            container.innerHTML = `
                <div class="space-y-6 animate-fade-in">
                    <div><h2 class="text-2xl font-bold tracking-tight mb-1 text-slate-900 dark:text-white">교직 지식맵</h2><p class="text-sm text-slate-500 dark:text-slate-400">중심 노드와 연결된 교직 개념을 네트워크 형태로 탐색합니다.</p></div>
                    <div class="bg-white dark:bg-slate-800 p-8 pt-16 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm text-center relative min-h-[460px] flex flex-col items-center justify-center overflow-hidden">
                        <div class="absolute top-4 left-4 flex gap-2">
                            <button data-on-click="resetMapCenter()" class="min-h-[40px] px-3 py-1 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs rounded-xl font-bold hover:bg-slate-200 dark:hover:bg-slate-600 transition">기본 중심</button>
                            <button data-on-click="randomMapCenter()" class="min-h-[40px] px-3 py-1 bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 text-xs rounded-xl font-bold transition">랜덤 중심</button>
                        </div>
                        <div data-on-click="openDetail(${centerItem.id})" class="mb-12 p-6 rounded-3xl bg-blue-600 text-white shadow-xl cursor-pointer hover:scale-105 transition max-w-xs mx-auto z-10">
                            <span class="text-[10px] font-bold uppercase block mb-1">${escapeHTML(centerItem.category)}</span>
                            <h3 class="text-xl font-bold">${escapeHTML(centerItem.keyword)}</h3>
                        </div>
                        <div class="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase mb-4">연결된 연관 개념 (클릭하여 이동)</div>
                        <div class="flex flex-wrap justify-center gap-3 z-10">
                            ${surround.map(item => `<button data-on-click="setMapCenter(${item.id})" class="min-h-[40px] px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:text-blue-600 dark:hover:text-blue-400 shadow-sm transition">${escapeHTML(item.keyword)}</button>`).join('')}
                        </div>
                    </div>
                </div>
            ` + FOOTER_HTML;
        }

        let yearFilterRole = 'all';
        let icsPanelOpen = false;
        const YEAR_MONTHS = [3,4,5,6,7,8,9,10,11,12,1,2];
        const ROLE_LABEL = { all: '공통', homeroom: '담임', manager: '부장·담당' };
        const roleMatch = task => yearFilterRole === 'all' || task.role === yearFilterRole || task.role === 'all';

        // 할 일 풀이: 처음 보는 업무 이름을 눌러 '무엇인지·보통 누구에게 묻는지·관련 자료'를 봄 (일반 안내, 학교마다 다를 수 있음)
        const TASK_HELP = {
            '학년말 업무 마무리': { t: '한 해 동안 맡은 업무 서류를 정리하고, 다음 담당자에게 넘길 자료를 챙기는 일이에요.', ask: '업무 담당 부장 · 교무부', q: '결과 보고서' },
            '졸업식': { t: '6학년 졸업식 준비와 진행이에요. 학교 계획에 따라 역할을 나눠 맡아요.', ask: '6학년 부장 · 교무부', q: '졸업 사정' },
            '방학 중 연수 이수 확인': { t: '방학 동안 들은 연수가 이수 처리됐는지 확인해요. 근무지 외 연수(41조)를 했다면 낸 계획대로 했는지도 챙겨요.', ask: '교무부(연수 담당)', q: '41조' },
            '학년말 교실·물품 정리': { t: '교실 물품을 정리하고, 다음 담임에게 넘길 것과 반납할 것을 나눠요.', ask: '학년부장 · 행정실(물품)' },
            '새학기 워크숍': { t: '새 학년도 시작 전에 교직원이 모여 교육과정·업무·학년 운영을 함께 정하는 기간이에요. 신규 교사는 이때 맡을 학년과 업무를 안내받는 경우가 많아요.', ask: '교무부장 · 학년부장', q: '국가 교육과정' },
            '신입생 예비소집': { t: '입학할 아동이 학교에 와서 안내를 받는 날이에요. 오지 않은 아동은 학교가 소재와 안전을 확인해요.', ask: '교무부(학적 담당)', q: '취학 유예' },
            '새 학년 학급 운영 계획 구상': { t: '1년 동안의 학급 규칙, 활동, 상담 계획을 미리 그려 보는 일이에요.', ask: '동학년 선생님 · 학년부장', q: '학급 경영' },
            '반 편성·생활기록부 이관 확인': { t: '새 반 명단과, 학생부가 새 학년·담임에게 제대로 넘어왔는지 나이스에서 확인해요.', ask: '교무부(학적·나이스 담당)', q: '나이스' },
            '학급 교육과정 수립': { t: '학교 교육과정을 바탕으로 우리 반 1년 수업·행사 계획을 세워요.', ask: '학년부장 · 연구부', q: '국가 교육과정' },
            '업무분장 확정': { t: '누가 어떤 학교 업무를 맡을지 최종으로 정해지는 때예요. 맡은 업무의 전임자에게 인수인계 자료를 받아 두세요.', ask: '교무부장' },
            '학부모 총회·학급 운영 안내': { t: '학기 초에 학부모에게 학교·학급 운영을 안내하는 자리예요. 담임은 학급 운영 방침과 연락 방법을 소개해요.', ask: '학년부장', q: '학부모회' },
            '학생 기초 조사·비상 연락망 정리': { t: '학생 건강·알레르기·연락처를 확인하고 비상 연락망을 만들어요. 개인정보이니 보관과 공유에 주의해요.', ask: '보건교사(건강) · 교무부', q: '개인정보 보호' },
            'PAPS 측정': { t: '학생건강체력평가예요. 체력을 측정해 결과를 입력하고 가정에 안내해요.', ask: '체육 담당 · 학년부장', doc: 't5' },
            '학부모 상담주간': { t: '학부모 상담을 몰아서 하는 기간이에요. 일정표를 만들고 상담 내용을 기록해 둬요.', ask: '학년부장', view: 'counsel' },
            '장애 이해 교육': { t: '학교가 정한 시기에 하는 장애 이해 교육이에요. 통합학급이라면 특수교사와 함께 준비해요.', ask: '특수교사', q: '통합 교육' },
            '과학의 달 행사': { t: '4월 과학의 달에 맞춘 학교 행사예요. 학교 계획에 따라 학급 참여를 준비해요.', ask: '과학 행사 담당' },
            '대회 출전 결재': { t: '학생이 대회에 나가려면 출전 계획과 비용을 결재(품의)받아요.', ask: '담당 부장 · 행정실', doc: 't4' },
            '체험학습 실시': { t: '현장체험학습 인솔과 안전 관리예요. 사전 답사, 안전교육, 인원 확인이 핵심이에요.', ask: '학년부장 · 행정실(계약)', sit: 'situation:09' },
            '가정의 달 계기 교육': { t: '어린이날·어버이날 등에 맞춘 계기 교육이에요. 학년에서 함께 정하는 경우가 많아요.', ask: '동학년 선생님' },
            '1학기 평가 계획 중간 점검': { t: '학기 초에 세운 평가 계획대로 평가가 진행되는지 확인해요.', ask: '연구부(평가 담당)', q: '수행 평가' },
            '상반기 교육과정 반성': { t: '1학기 교육과정 운영을 돌아보고 2학기에 고칠 점을 정리해요.', ask: '연구부', q: '국가 교육과정' },
            '하반기 예산 요구': { t: '2학기에 쓸 학급·업무 예산을 미리 요청하는 일이에요.', ask: '행정실 · 업무 담당 부장', q: '예산 요구' },
            '현충일 계기 교육': { t: '현충일에 맞춘 계기 교육이에요.', ask: '동학년 선생님' },
            '1학기 평가 결과 정리': { t: '1학기 평가 결과를 정리해 학생부 기록에 반영할 준비를 해요.', ask: '연구부(평가 담당)', q: '성취도 평가' },
            '생기부 마감': { t: '1학기 학생부 입력을 마치고 점검하는 기간이에요.', ask: '교무부(학생부 담당)', sit: 'situation:15' },
            '방학 안전 지도': { t: '방학 전에 생활·안전 교육을 하고 가정에 안내해요.', ask: '생활인권부 · 학년부장' },
            '여름방학 연수 신청 확인': { t: '방학 중 들을 연수를 신청하고, 근무지 외 연수(41조) 계획을 학교에 내요.', ask: '교무부(연수 담당)', q: '41조' },
            '1학기 업무 인수인계 메모': { t: '한 학기 동안 한 업무를 다음 담당자(또는 2학기의 나)를 위해 적어 둬요.', ask: '업무 담당 부장' },
            '2학기 워크숍': { t: '2학기 시작 전에 교육과정과 행사를 다시 맞추는 기간이에요.', ask: '교무부 · 학년부장' },
            '시간표 확정': { t: '2학기 시간표(전담 시간 포함)가 정해져요. 정해지면 이 앱 시간표에도 넣어 두세요.', ask: '교무부(시간표 담당)', view: 'timetable' },
            '2학기 학급 운영 계획 정비': { t: '1학기를 돌아보고 2학기 학급 규칙과 활동을 다시 정리해요.', ask: '동학년 선생님' },
            '2학기 첫 주 안전 교육': { t: '방학 뒤 첫 주에 생활·안전 교육을 다시 해요.', ask: '생활인권부' },
            '2학기 상담주간': { t: '2학기 학부모 상담 기간이에요. 1학기 상담 기록을 먼저 다시 보고 준비해요.', ask: '학년부장', view: 'counsel' },
            '교원평가 실시': { t: '교원능력개발평가 기간이에요. 동료교원 평가와 학생·학부모 만족도 조사가 진행돼요.', ask: '교무부(평가 담당)', q: '교평' },
            '독서의 달 행사': { t: '9월 독서의 달에 맞춘 학교 행사예요.', ask: '도서관 담당' },
            '2학기 평가 계획 확인': { t: '2학기 평가 시기와 방법을 확인해요.', ask: '연구부(평가 담당)', q: '수행 평가' },
            '체육대회': { t: '학교 운동회 준비와 진행이에요. 학급별 종목과 안전 담당을 미리 정해요.', ask: '체육 담당 · 학년부장', q: '가을 체육대회' },
            '안전한국훈련': { t: '재난 대피 훈련이에요. 우리 반 대피 경로와 역할을 미리 확인해요.', ask: '안전 담당' },
            '한글날 계기 교육': { t: '한글날에 맞춘 계기 교육이에요.', ask: '동학년 선생님' },
            '학교 교육과정 중간 점검': { t: '학교 교육과정이 계획대로 운영되는지 중간에 점검해요.', ask: '연구부' },
            '차년도 교육과정': { t: '다음 해 학교 교육과정을 짜는 작업이에요. 설문이나 협의에 참여해요.', ask: '연구부' },
            '전보 내신서 제출': { t: '다른 학교로 옮기고 싶거나 옮겨야 할 때 내는 서류예요. 교육청 인사 기준의 근무 기간 요건을 먼저 확인해요.', ask: '교무부(인사 담당)', q: '인사 내신' },
            '학교 교육과정 평가 설문 참여': { t: '올해 학교 교육과정이 어땠는지 설문으로 의견을 내요.', ask: '연구부' },
            '학년말 생활기록부 입력 일정 확인': { t: '학년말 학생부 입력·점검 일정을 미리 확인해요.', ask: '교무부(학생부 담당)', q: '생기부' },
            '생기부 및 예산 최종 마감': { t: '학년말 학생부 입력을 마무리하고, 올해 예산을 쓰고 정산을 마치는 시기예요.', ask: '교무부(학생부) · 행정실(예산)', sit: 'situation:15' },
            '업무분장 희망조사': { t: '내년에 맡고 싶은 학년과 업무를 적어 내는 조사예요. 확정은 보통 2~3월에 돼요.', ask: '교무부장' },
            '겨울방학 생활 안내·안전 교육': { t: '방학 전에 생활·안전 교육을 하고 가정에 안내해요.', ask: '생활인권부 · 학년부장' },
            '학급 기록물·문집 정리': { t: '1년 동안의 학급 활동 기록과 문집을 정리해요.', ask: '동학년 선생님' }
        };
        function openTaskHelp(m, idx) {
            const task = (YEAR_TASKS[m] || [])[idx]; if (!task) return;
            const h = TASK_HELP[task.title] || {};
            const modal = document.getElementById('detail-modal'), content = document.getElementById('modal-content'); if (!modal || !content) return;
            if (!isModalOpen()) lastFocusedElement = document.activeElement;
            currentDetailId = null;
            const go = h.sit ? `router.navigate('situations', '${h.sit}')` : h.view ? `router.navigate('${h.view}')` : h.doc ? `router.navigate('tools-doc', '${h.doc}')` : h.q ? `router.navigate('search', '${escapeHTML(h.q)}')` : '';
            const goLabel = h.sit ? '상황 가이드 보기' : h.view === 'counsel' ? '상담 기록장 열기' : h.view === 'timetable' ? '시간표 열기' : h.doc ? '관련 양식 열기' : h.q ? `'${h.q}' 풀이 보기` : '';
            content.innerHTML = `
                <div class="flex items-start justify-between gap-3 mb-4">
                    <div><span class="text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-200">${m}월 할 일</span>
                    <h2 id="modal-title" class="mt-2 text-xl font-extrabold text-slate-900 dark:text-white">${escapeHTML(task.title)}</h2></div>
                    <button data-on-click="closeModal(true)" class="shrink-0 p-2.5 bg-slate-100 dark:bg-slate-700 rounded-xl" aria-label="닫기"><i class="fa-solid fa-xmark text-base"></i></button>
                </div>
                <div class="space-y-3 text-sm">
                    <p class="leading-relaxed text-slate-800 dark:text-slate-100">${escapeHTML(h.t || '학교마다 시기와 방법이 달라요. 학년부장이나 업무 담당자에게 먼저 확인해 보세요.')}</p>
                    ${h.ask ? `<p class="px-4 py-3 rounded-2xl bg-emerald-50/70 dark:bg-slate-900/60 border border-emerald-100 dark:border-slate-700"><b class="text-emerald-800 dark:text-emerald-300"><i class="fa-solid fa-comments mr-1" aria-hidden="true"></i>보통 묻는 곳</b> ${escapeHTML(h.ask)}${schoolContactHTML(`${task.title} ${h.ask}`)}<br>${askNoteButtonHTML(task.title, h.ask)}</p>` : `<div>${schoolContactHTML(task.title)}${askNoteButtonHTML(task.title)}</div>`}
                    <p class="text-xs text-slate-600 dark:text-slate-400">일반적인 안내예요. 시기·담당은 학교 업무분장과 학사일정에 따라 달라요.</p>
                    ${go ? `<button type="button" data-on-click="closeModal(false); ${go}" class="ui-btn-primary w-full">${escapeHTML(goLabel)} →</button>` : ''}
                </div>`;
            modal.classList.remove('hidden'); document.body.style.overflow = 'hidden';
            window.addEventListener('keydown', handleModalKeyDown); focusModalStart(content);
        }
        function taskHelpBtn(m, idx, title) { return `<button type="button" data-on-click="event.stopPropagation(); openTaskHelp(${m}, ${idx})" class="shrink-0 min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-full text-slate-500 dark:text-slate-300 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-slate-700" aria-label="${escapeHTML(title)} 풀이 보기"><i class="fa-regular fa-circle-question" aria-hidden="true"></i></button>`; }
        let yearIcsOpen = false;
        function renderYear(container) {
            const currentMonth = new Date().getMonth() + 1;
            const sy = getIcsYear();
            const tabBtn = (role, label) => `<button data-on-click="setYearFilter('${role}')" class="min-h-[40px] px-3.5 rounded-xl text-sm font-bold transition ${yearFilterRole===role?'bg-blue-600 text-white':'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600'}">${label}</button>`;
            container.innerHTML = `
                <div class="space-y-6 animate-fade-in">
                    <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div><h2 class="text-2xl font-bold tracking-tight mb-1 text-slate-900 dark:text-white">교사의 1년</h2><p class="text-sm text-slate-500 dark:text-slate-400">이번 달부터 차례로 보여요. ‘예시’ 표시는 학교마다 시기가 다를 수 있는 일반 업무예요.</p></div>
                        <div class="flex flex-wrap gap-2">${tabBtn('all','전체 보기')}${tabBtn('homeroom','담임 업무')}${tabBtn('manager','부장·담당')}</div>
                    </div>

                    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        ${[...YEAR_MONTHS.slice(YEAR_MONTHS.indexOf(currentMonth)), ...YEAR_MONTHS.slice(0, YEAR_MONTHS.indexOf(currentMonth))].map(m => {
                            const isCurrent = m === currentMonth;
                            const allTasks = YEAR_TASKS[m] || [];
                            // 필터링해도 원래 인덱스를 유지해야 체크 상태가 다른 업무에 적용되지 않음
                            const filteredTasks = allTasks.map((task, idx) => ({ task, idx })).filter(({ task }) => roleMatch(task));
                            const checkedState = getChecklist(m);

                            return `
                                <div id="year-month-${m}" class="scroll-mt-4 bg-white dark:bg-slate-800 p-6 rounded-3xl border ${isCurrent ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-200/80 dark:border-slate-700'} shadow-sm flex flex-col justify-between">
                                    <div>
                                        <div class="flex items-center justify-between mb-4">
                                            <span class="text-xs font-extrabold px-3 py-1 rounded-full ${isCurrent ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}">${m}월</span>
                                            ${isCurrent ? '<span class="text-xs font-bold text-blue-600 dark:text-blue-400">현재 달 ✨</span>' : ''}
                                        </div>
                                        <h3 class="text-base font-bold text-slate-900 dark:text-white mb-4">${m}월 주요 업무</h3>
                                        <div class="space-y-1 max-h-80 overflow-y-auto pr-1">
                                            ${filteredTasks.length === 0 ? '<p class="text-xs text-slate-400 dark:text-slate-500">해당 역할의 업무가 없습니다.</p>' : ''}
                                            ${filteredTasks.map(({ task, idx }) => `
                                                <div class="text-sm text-slate-700 dark:text-slate-300">
                                                    <div class="flex items-start gap-1"><label class="flex-1 min-w-0 flex items-start gap-2.5 min-h-[40px] py-1.5 cursor-pointer group">
                                                        <input type="checkbox" ${checkedState[idx] ? 'checked' : ''} data-on-change="toggleYearChecklist(${m}, ${idx})" class="w-5 h-5 mt-0.5 rounded text-blue-600 border-slate-300 dark:border-slate-600 focus:ring-blue-500 cursor-pointer shrink-0">
                                                        <span class="font-medium ${checkedState[idx] ? 'line-through text-slate-400 dark:text-slate-500' : 'group-hover:text-blue-600 dark:group-hover:text-blue-400 transition'}">${escapeHTML(task.title)} ${task.common ? '<span class="ml-1 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded text-[11px] font-bold" title="학교마다 시기가 다를 수 있는 일반 예시">예시</span>' : ''}${task.isPeak ? '<span class="ml-1 bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 px-1.5 py-0.5 rounded text-[11px] font-black">집중</span>' : ''}</span>
                                                    </label>${taskHelpBtn(m, idx, task.title)}</div>
                                                    ${task.linkToDoc && !checkedState[idx] ? `<button type="button" data-doc="${escapeHTML(task.linkToDoc)}" data-on-click="router.navigate('tools-doc', this.dataset.doc)" class="ml-[30px] min-h-[36px] px-2 -mt-1 rounded-lg text-xs font-bold text-blue-700 dark:text-blue-300 hover:underline">양식 바로가기 →</button>` : ''}
                                                </div>
                                            `).join('')}
                                        </div>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>

                    <details id="year-ics" ${yearIcsOpen ? 'open' : ''} data-on-toggle="setYearIcsOpen(this.open)" class="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-sm">
                        <summary class="min-h-[52px] px-5 py-3 flex items-center gap-2 cursor-pointer list-none"><i class="fa-regular fa-calendar-plus text-blue-500" aria-hidden="true"></i><span class="text-sm font-bold text-slate-900 dark:text-white">내 달력에 한 번에 넣기</span><span class="text-xs text-slate-500 dark:text-slate-400">.ics 파일</span><i class="fa-solid fa-chevron-down ml-auto text-xs text-slate-400 year-ics-chevron" aria-hidden="true"></i></summary>
                        <div class="px-5 pb-5 space-y-4">
                        <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
                            <p class="text-xs text-slate-500 dark:text-slate-400">구글 캘린더·휴대폰 달력용 .ics 파일을 만들어요. 위에서 고른 역할 필터가 적용됩니다.</p>
                            <div class="flex flex-wrap gap-2 items-center">
                                <select data-on-change="Storage.set('ics_year', Number(this.value)); rerenderKeepScroll()" class="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200" aria-label="학년도">${[sy - 1, sy, sy + 1].map(y => `<option value="${y}" ${y === sy ? 'selected' : ''}>${y}학년도</option>`).join('')}</select>
                                <button data-on-click="toggleIcsPanel()" class="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"><i class="fa-solid fa-calendar-day"></i> 날짜 조정 ${icsPanelOpen ? '닫기' : ''}</button>
                                <button data-act="exportYearICS" class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow"><i class="fa-solid fa-download"></i> 달력 파일 받기</button>
                            </div>
                        </div>
                        ${icsPanelOpen ? `
                        <div class="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700">
                            <table class="w-full text-xs min-w-[420px]">
                                <thead class="bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400"><tr><th class="p-2 text-left">월</th><th class="p-2 text-left">업무</th><th class="p-2 text-left">날짜</th></tr></thead>
                                <tbody>${YEAR_MONTHS.flatMap(m => (YEAR_TASKS[m] || []).map((task, idx) => ({ m, task, idx }))).filter(({ task }) => roleMatch(task)).map(({ m, task, idx }) => `
                                    <tr class="border-t border-slate-100 dark:border-slate-700 text-slate-700 dark:text-slate-300"><td class="p-2 font-bold">${m}월</td><td class="p-2">${escapeHTML(task.title)}</td><td class="p-2"><input type="date" value="${getTaskDate(sy, m, idx)}" data-on-change="setTaskDate(${sy}, ${m}, ${idx}, this.value)" class="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"></td></tr>`).join('')}</tbody>
                            </table>
                        </div>
                        <p class="text-[11px] text-slate-500 dark:text-slate-400">기본값은 각 달 1일이에요. 우리 학교·교육청 학사일정에 맞춰 바꾸면 기기에 저장돼요.</p>` : ''}
                        <p class="text-[11px] text-slate-400 dark:text-slate-500">가져오는 방법 — 구글 캘린더(PC): 설정 → 가져오기/내보내기 → 파일 선택 · 아이폰: 받은 파일을 열고 '모두 추가' · 갤럭시: 파일을 열어 삼성 캘린더에 추가</p>
                    </div>
                    </details>
                </div>
            ` + FOOTER_HTML;
        }

        function rerenderKeepScroll() {
            const v = document.getElementById('app-view'); const top = v ? v.scrollTop : 0;
            router.render(); if (v) v.scrollTop = top;
        }

        // 이번 주 할 일: 연간 업무(직접 정한 날짜 또는 해당 월) + 우리 학교 학사일정을 오늘 기준으로 모음
        function weeklyAgenda(now = new Date()) {
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            const month = today.getMonth() + 1; const sy = getIcsYear();
            const savedDates = Storage.get('year_task_dates', {});
            const items = [];
            [month === 1 ? 12 : month - 1, month, month === 12 ? 1 : month + 1].forEach(m => {
                const done = month === 2 && m === 3 ? {} : getChecklist(m); // 2월에 보는 '3월 준비'는 다음 학년도 일이라 작년 3월 체크를 쓰지 않음
                const yearOf = month === 3 && m === 2 ? sy - 1 : month === 2 && m === 3 ? sy + 1 : sy; // 학년도는 3월에 바뀜
                (YEAR_TASKS[m] || []).forEach((task, idx) => {
                    if (done[idx]) return;
                    const custom = savedDates && savedDates[`${yearOf}_${m}_${idx}`];
                    if (custom) {
                        const date = parseYMD(custom); if (isNaN(date)) return;
                        const days = Math.round((date - today) / 86400000);
                        if (days < -14 || days > 13) return;
                        items.push({ type: 'task', m, idx, title: task.title, role: task.role, days, when: days < 0 ? `${-days}일 지남` : days === 0 ? '오늘' : days <= 6 ? `이번 주 · D-${days}` : `다음 주 · D-${days}` });
                    } else if (m === month) {
                        items.push({ type: 'task', m, idx, title: task.title, role: task.role, days: 30, when: `${m}월 중` });
                    } else if (m === (month === 12 ? 1 : month + 1) && today.getDate() >= 22) {
                        items.push({ type: 'task', m, idx, title: task.title, role: task.role, days: 40, when: `${m}월 준비` });
                    }
                });
            });
            const nb = newbiePlan(now);
            if (nb && nb.todayItem && nb.dayNo <= 45) items.push({ type: 'newbie', idx: nb.todayItem.idx, title: `신규 30일 · ${nb.todayItem.info.title}`, days: -900, when: `${nb.dayNo}일째` });
            const evid = Vault.isLocked() ? [] : attendancePending().filter(r => r.left <= 3);
            if (evid.length) items.push({ type: 'evidence', title: `출결 증빙 ${evid.length}건 받기`, days: Math.min(...evid.map(r => r.left)), when: evid.some(r => r.left < 0) ? '마감 지남' : '3일 안 마감' });
            replyDeadlines().forEach((r, idx) => {
                if (r.done) return;
                const days = Math.round((parseYMD(r.date) - today) / 86400000);
                if (days >= -14 && days <= 13) items.push({ type: 'reply', idx, title: r.title, days, when: days < 0 ? `${-days}일 지남` : days === 0 ? '오늘 마감' : `마감 D-${days}` });
            });
            const cal = schoolCalendar();
            SCHOOL_EVENTS.forEach(ev => {
                const date = parseYMD(cal[ev.key] || ''); if (isNaN(date)) return;
                const days = Math.round((date - today) / 86400000);
                if (days >= 0 && days <= 13) items.push({ type: 'event', title: ev.label, days, when: days === 0 ? '오늘' : `D-${days}` });
            });
            schoolPackAgendaItems(today).forEach(it => { if (!items.some(x => x.type === 'event' && x.title === it.title && x.days === it.days)) items.push(it); }); // 우리 학교 팩 일정
            const asks = getAskNotes().filter(n => !n.done).length;
            if (asks) items.push({ type: 'ask', title: `물어볼 것 ${asks}개`, days: 29, when: '교직함에서 보기' });
            const runs = situationRuns();
            SITUATIONS.forEach(sit => {
                const pr = runs[sit.publicId] && situationProgress(sit);
                if (pr && pr.done < pr.total) items.push({ type: 'run', publicId: sit.publicId, title: sit.title, days: -999, when: `처리 중 ${pr.done}/${pr.total}` });
            });
            return items.sort((a, b) => a.days - b.days);
        }
        function weeklyAgendaHTML() {
            const sNow = getSettings();
            const items = weeklyAgenda().filter(it => !(it.type === 'newbie' && sNow.role === 'newbie' && !sNow.newbieCardOff)); // 신규 교사 카드에 이미 보이면 중복 제외
            const reminder = !!getSettings().weeklyReminder;
            const tone = it => it.days < 0 ? 'text-rose-600 dark:text-rose-400' : it.days <= 6 ? 'text-blue-700 dark:text-blue-300' : 'text-slate-500 dark:text-slate-400';
            // 날짜가 정해진 일(이번 주·다음 주)과 날짜를 안 정한 이번 달 업무를 나눠 보여 줌
            // 학교 일정은 따로 묶어 3개까지: 일정이 많아도 마감·업무를 밀어내지 않게. 줄인 것은 '외 N개'로 알려 줌
            const events = items.filter(it => it.type === 'event'), work = items.filter(it => it.type !== 'event');
            const datedAll = work.filter(it => it.days < 30), undatedAll = work.filter(it => it.days >= 30);
            const dated = datedAll.slice(0, 8), undated = undatedAll.slice(0, Math.max(2, 6 - dated.length)), eventsShown = events.slice(0, 3);
            const hiddenWork = work.length - dated.length - undated.length, hiddenEvents = events.length - eventsShown.length;
            const moreBtn = (n, nav, param, text) => n > 0 ? `<button type="button" data-nav="${nav}"${param ? ` data-nav-param="${param}"` : ''} class="w-full min-h-[40px] px-3 text-left text-xs font-bold text-blue-700 dark:text-blue-300 hover:underline">외 ${n}개 · ${text} →</button>` : '';
            const groupLabel = text => `<p class="pt-2 pb-0.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">${text}</p>`;
            const listHTML = list => list.map(it => it.type === 'newbie' ? `
                                <button type="button" data-on-click="openNewbieItem(${it.idx})" class="w-full flex items-center gap-3 min-h-[44px] px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200/80 dark:border-blue-800/60 text-left">
                                    <i class="fa-solid fa-seedling text-blue-700 dark:text-blue-300 w-5 text-center"></i>
                                    <span class="flex-1 min-w-0 truncate text-sm font-bold text-blue-900 dark:text-blue-100">${escapeHTML(it.title)}</span>
                                    <span class="shrink-0 text-xs font-bold text-blue-700 dark:text-blue-300">${it.when}</span>
                                </button>` : it.type === 'evidence' ? `
                                <button type="button" data-nav="attendance" class="w-full flex items-center gap-3 min-h-[44px] px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200/80 dark:border-rose-800/60 text-left">
                                    <i class="fa-solid fa-file-circle-check text-rose-700 dark:text-rose-300 w-5 text-center"></i>
                                    <span class="flex-1 min-w-0 truncate text-sm font-bold text-rose-900 dark:text-rose-100">${escapeHTML(it.title)}</span>
                                    <span class="shrink-0 text-xs font-bold text-rose-700 dark:text-rose-300">${it.when}</span>
                                </button>` : it.type === 'reply' ? `
                                <div class="flex items-center gap-3 min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-amber-200/80 dark:border-amber-800/60">
                                    <input type="checkbox" id="wr-${it.idx}" data-on-change="toggleReplyDeadline(${it.idx})" class="w-5 h-5 shrink-0 accent-blue-600 cursor-pointer">
                                    <label for="wr-${it.idx}" class="flex-1 min-w-0 text-sm font-semibold text-slate-800 dark:text-slate-100 cursor-pointer truncate">📌 ${escapeHTML(it.title)}</label>
                                    <span class="shrink-0 text-xs font-bold ${tone(it)}">${it.when}</span>
                                </div>` : it.type === 'task' ? `
                                <div class="flex items-center gap-3 min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
                                    <input type="checkbox" id="wa-${it.m}-${it.idx}" data-on-change="toggleAgendaTask(${it.m}, ${it.idx})" class="w-5 h-5 shrink-0 accent-blue-600 cursor-pointer">
                                    <label for="wa-${it.m}-${it.idx}" class="flex-1 min-w-0 text-sm font-semibold text-slate-800 dark:text-slate-100 cursor-pointer truncate">${escapeHTML(it.title)}</label>
                                    <span class="shrink-0 text-xs font-bold ${tone(it)}">${it.when}</span>${taskHelpBtn(it.m, it.idx, it.title)}
                                </div>` : it.type === 'ask' ? `
                                <button type="button" data-nav="mybox" data-nav-param="ask" class="w-full flex items-center gap-3 min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-blue-200/80 dark:border-blue-800/60 text-left">
                                    <i class="fa-regular fa-circle-question text-blue-700 dark:text-blue-300 w-5 text-center"></i>
                                    <span class="flex-1 min-w-0 truncate text-sm font-bold text-slate-800 dark:text-slate-100">${escapeHTML(it.title)}</span>
                                    <span class="shrink-0 text-xs font-bold text-blue-700 dark:text-blue-300">${it.when}</span>
                                </button>` : it.type === 'run' ? `
                                <button type="button" data-public-id="${escapeHTML(it.publicId)}" data-act="openSituationRun" data-arg-key="publicId" class="w-full flex items-center gap-3 min-h-[44px] px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200/70 dark:border-emerald-800/50 text-left">
                                    <i class="fa-solid fa-list-check text-emerald-600 dark:text-emerald-300 w-5 text-center"></i>
                                    <span class="flex-1 min-w-0 truncate text-sm font-bold text-emerald-900 dark:text-emerald-100">${escapeHTML(it.title)}</span>
                                    <span class="shrink-0 text-xs font-bold text-emerald-700 dark:text-emerald-300">${it.when}</span>
                                </button>` : `
                                <button type="button" data-nav="mybox" data-nav-param="${it.pack ? 'pack' : 'calendar'}" class="w-full flex items-center gap-3 min-h-[44px] px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200/70 dark:border-indigo-800/50 text-left">
                                    <i class="fa-regular fa-calendar text-indigo-600 dark:text-indigo-300 w-5 text-center"></i>
                                    <span class="flex-1 text-sm font-bold text-indigo-900 dark:text-indigo-100">${escapeHTML(it.title)}</span>
                                    <span class="shrink-0 text-xs font-bold text-indigo-700 dark:text-indigo-300">${it.when}</span>
                                </button>`).join('');
            return `
                            <div class="space-y-1.5" id="weekly-agenda">
                                ${items.length ? `${listHTML(dated)}${undated.length ? (dated.length ? groupLabel('날짜를 정하지 않은 이번 달 업무') : '') + listHTML(undated) : ''}${moreBtn(hiddenWork, 'year', '', '교사의 1년에서 모두 보기')}${eventsShown.length ? (work.length ? groupLabel('2주 안 학교 일정') : '') + listHTML(eventsShown) + moreBtn(hiddenEvents, 'mybox', 'pack', '학교 일정 모두 보기') : ''}` : `<p class="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 text-sm text-slate-500 dark:text-slate-400">이번 주에 남은 연간 업무가 없어요. 교사의 1년에서 업무별 날짜를 정하면 마감이 다가올 때 여기에 먼저 보여요.</p>`}
                            </div>
                            <div class="flex flex-wrap items-center justify-between gap-2 mt-2">
                                <p class="editorial-note !mt-0">업무 날짜는 교사의 1년 › 내 달력에 넣기에서 바꿀 수 있어요.</p>
                                <button type="button" data-act="toggleWeeklyReminder" aria-pressed="${reminder}" class="min-h-[40px] px-3 rounded-lg text-sm font-bold ${reminder ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'}"><i class="fa-regular fa-bell mr-1"></i>${reminder ? '마감 알림 켜짐' : '마감 알림 받기'}</button>
                            </div>`;
        }
        function toggleAgendaTask(month, idx) {
            const state = getChecklist(month);
            state[idx] = true;
            if (setChecklist(month, state)) showToast('완료로 표시했어요. 교사의 1년에서 되돌릴 수 있어요.', 'success');
            if (router.current === 'home') router.render();
        }
        async function toggleWeeklyReminder() {
            const on = !getSettings().weeklyReminder;
            if (on && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch (_) {} }
            saveSetting('weeklyReminder', on);
            showToast(on ? '앱을 열 때 하루 한 번, 3일 안에 마감인 업무를 알려 드려요.' : '마감 알림을 껐어요.');
            if (on) { const s = getSettings(); delete s.lastAgendaNotice; Storage.set('settings', s); remindWeeklyAgenda(); }
            if (router.current === 'home') router.render();
        }
        // 앱을 열 때 하루 한 번: 지났거나 3일 안에 다가온 업무·학사일정 알림
        function remindWeeklyAgenda() {
            const s = getSettings(); if (!s.weeklyReminder) return;
            const day = ymd(new Date()); if (s.lastAgendaNotice === day) return;
            const near = weeklyAgenda().filter(it => it.days <= 3);
            const due = [...near.filter(it => it.type !== 'event'), ...near.filter(it => it.type === 'event')]; // 마감·업무를 학교 일정보다 먼저 알림
            saveSetting('lastAgendaNotice', day);
            if (!due.length) return;
            const title = `오늘 챙길 일 ${due.length}개`;
            const body = due.slice(0, 3).map(it => `${it.title}(${it.when})`).join(', ');
            showToast(`🗓 ${title} · ${body}`, 'info');
            if ('Notification' in window && Notification.permission === 'granted') {
                const opts = { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: `agenda-${day}` };
                const plain = () => { try { new Notification(title, opts); } catch (_) {} };
                if ('serviceWorker' in navigator && navigator.serviceWorker.controller) navigator.serviceWorker.ready.then(r => r.showNotification(title, opts)).catch(plain);
                else plain();
            }
        }

        function toggleYearChecklist(month, idx) {
            const state = getChecklist(month);
            state[idx] = !state[idx]; setChecklist(month, state);
            showToast('체크리스트가 반영되었습니다.', 'success'); rerenderKeepScroll(); // 체크 후 스크롤 위치 유지
        }
