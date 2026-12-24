// 교직백서 1000 — 앱 동작 코드 6/8: 빠른 이동·공용 창·의견 보내기·시작(boot)
// 고전 스크립트 8개를 index.html에서 순서대로 불러옵니다 (전역 함수·변수를 함께 씀). 빌드 과정 없음.
        // ====================================================
        // 2. 앱 설치(PWA) · 오프라인
        // ====================================================
        // 📲 앱 설치 버튼([data-ys-install])은 ys-install.js가 맡는다: 바로 설치 또는 기기별 설치 방법 안내
        function registerSW() {
            if (!('serviceWorker' in navigator)) return;
            const ok = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
            if (!ok) return;
            navigator.serviceWorker.register('sw.js').catch(err => console.warn('[교직백서] 오프라인 기능 등록 실패:', err));
            watchForUpdates();
        }
        // 새 버전 알림: 앱을 다시 볼 때·15분마다 서버의 sw.js 변경 표시(ETag·수정 시각)를 비교해 (sw.js는 앱 파일이 바뀔 때마다 VERSION 해시가 바뀜), 바뀌었으면 아래에 새로고침 띠를 보여 줌
        let updateMark = null, updateCheckedAt = 0, updateShown = false;
        async function appFileMark() {
            try {
                const res = await fetch('sw.js', { method: 'HEAD', cache: 'no-store' });
                if (!res.ok) return null;
                return res.headers.get('etag') || res.headers.get('last-modified') || null;
            } catch (_) { return null; } // 오프라인이면 건너뜀
        }
        async function checkForUpdate() {
            if (updateShown || Date.now() - updateCheckedAt < 5 * 60 * 1000) return;
            updateCheckedAt = Date.now();
            const mark = await appFileMark(); if (!mark) return;
            if (updateMark === null) { updateMark = mark; return; }
            if (mark !== updateMark) showUpdateBanner();
        }
        function watchForUpdates() {
            appFileMark().then(m => { updateMark = m; updateCheckedAt = Date.now(); });
            document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkForUpdate(); });
            setInterval(checkForUpdate, 15 * 60 * 1000);
        }
        function showUpdateBanner() {
            if (updateShown || document.getElementById('update-banner')) return;
            updateShown = true;
            const bar = document.createElement('div');
            bar.id = 'update-banner'; bar.className = 'update-banner'; bar.setAttribute('role', 'status');
            bar.innerHTML = '<span>새 기능이 있어요</span><button type="button" data-banner="reload" class="update-banner-go">새로고침</button><button type="button" data-banner="later" class="update-banner-later" aria-label="나중에">나중에</button>';
            bar.addEventListener('click', e => {
                const act = e.target.closest("[data-banner]")?.dataset.banner;
                if (act === 'reload') { if (router.current === 'tools-record' && typeof saveRecordDraftNow === 'function') saveRecordDraftNow(); location.reload(); }
                else if (act === 'later') bar.remove();
            });
            document.body.appendChild(bar);
        }

        let menuTrigger = null;
        function openMobileMenu() {
            const m = document.getElementById('mobile-menu-modal'); if (!m) return;
            if (!m.classList.contains('hidden')) return;
            menuTrigger = document.activeElement;
            m.querySelectorAll('[data-menu-view]').forEach(button => {
                if (button.dataset.menuView === router.current) button.setAttribute('aria-current', 'page');
                else button.removeAttribute('aria-current');
            });
            m.classList.remove('hidden');
            m.querySelector('.editorial-menu-panel').scrollTop = 0;
            document.querySelectorAll('[aria-controls="mobile-menu-modal"]').forEach(trigger => trigger.setAttribute('aria-expanded', 'true'));
            m.querySelector('[aria-label="전체 메뉴 닫기"]')?.focus();
        }
        document.addEventListener('keydown', e => {
            if (document.querySelector('.yq-back, .ysi-back')) return;
            const m = document.getElementById('mobile-menu-modal');
            if (!m || m.classList.contains('hidden')) return;
            if (e.key === 'Escape') { e.stopPropagation(); closeMobileMenu(); return; }
            if (e.key !== 'Tab') return;
            const buttons = [...m.querySelectorAll('button')].filter(el => getComputedStyle(el).display !== 'none');
            if (!buttons.length) return;
            if (e.shiftKey && document.activeElement === buttons[0]) { e.preventDefault(); buttons.at(-1).focus(); }
            else if (!e.shiftKey && document.activeElement === buttons.at(-1)) { e.preventDefault(); buttons[0].focus(); }
        });
        function openMenuSettings() {
            const panel = document.querySelector('#mobile-menu-modal .editorial-menu-panel');
            const header = panel.querySelector('.editorial-menu-head');
            const section = document.getElementById('menu-settings');
            const top = panel.scrollTop + section.getBoundingClientRect().top - header.getBoundingClientRect().bottom - 8;
            panel.scrollTo({ top, behavior: 'instant' });
            document.getElementById('menu-settings-title').focus({ preventScroll: true });
        }

        function closeMobileMenu() {
            const m = document.getElementById('mobile-menu-modal');
            if (!m || m.classList.contains('hidden')) return;
            m.classList.add('hidden');
            document.querySelectorAll('[aria-controls="mobile-menu-modal"]').forEach(trigger => trigger.setAttribute('aria-expanded', 'false'));
            menuTrigger?.focus();
            menuTrigger = null;
        }
        function toggleMobileMenu() {
            const m = document.getElementById('mobile-menu-modal');
            if (m && !m.classList.contains('hidden')) closeMobileMenu();
            else openMobileMenu();
        }

        // ====================================================
        // 3. 글자 크기 배율 (100% / 110% / 120%) · 1분 학급 세팅 마법사 · 빠른 실행 팔레트 (Ctrl+K)
        // ====================================================
        function applyFontScale() {
            const scale = ['100', '110', '120'].includes(String(getSettings().fontScale)) ? String(getSettings().fontScale) : '100';
            document.documentElement.style.fontSize = scale + '%';
            const lbl = document.getElementById('font-scale-label');
            if (lbl) lbl.textContent = scale + '%';
            document.querySelectorAll('[data-font-toggle]').forEach(btn => {
                btn.textContent = `글자 크기 ${scale}%`;
                btn.setAttribute('aria-label', `글자 크기 조절 (현재 ${scale}%)`);
            });
        }
        function setFontScale(scale) {
            const valid = ['100', '110', '120'].includes(String(scale)) ? String(scale) : '100';
            saveSetting('fontScale', valid);
            applyFontScale();
            showToast(`글자 크기를 ${valid}%로 변경했습니다.`, 'info');
            if (router.current === 'mybox') router.render();
        }
        function cycleFontScale() {
            const cur = String(getSettings().fontScale || '100');
            const next = cur === '100' ? '110' : cur === '110' ? '120' : '100';
            setFontScale(next);
        }

        function openSetupWizard() {
            const m = document.getElementById('setup-wizard-modal');
            const c = document.getElementById('setup-wizard-content');
            if (!m || !c) return;
            const s = getSettings();
            const names = getClassNames();
            c.innerHTML = `
                <div>
                    <div class="flex items-start justify-between gap-4 mb-5">
                        <div>
                            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-300 text-xs font-extrabold mb-2 whitespace-nowrap">🪄 1분 학급 초기 세팅</span>
                            <h3 id="setup-wizard-title" class="text-lg sm:text-xl font-black text-slate-900 dark:text-white">우리 반 학급·명단 통합 세팅</h3>
                            <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">입력한 내용은 서버로 전송되지 않고 선생님의 기기(브라우저)에만 안전하게 저장됩니다.</p>
                        </div>
                        <button type="button" data-act="closeSetupWizard" aria-label="닫기" class="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                        <label class="text-xs font-bold text-slate-600 dark:text-slate-300">학교명
                            <input id="wiz-school" value="${escapeHTML(s.schoolName || '')}" placeholder="예: 행복초등학교" class="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-white">
                        </label>
                        <label class="text-xs font-bold text-slate-600 dark:text-slate-300">학반명
                            <input id="wiz-class" value="${escapeHTML(s.className || '')}" placeholder="예: 3학년 2반" class="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-white">
                        </label>
                        <label class="text-xs font-bold text-slate-600 dark:text-slate-300">담임 교사 성함
                            <input id="wiz-teacher" value="${escapeHTML(s.teacherName || '')}" placeholder="예: 김교사" class="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-white">
                        </label>
                        <label class="text-xs font-bold text-slate-600 dark:text-slate-300">소속 시·도교육청 (지침·누리집 연동)
                            <select id="wiz-office" class="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-white">
                                <option value="">선택 안 함 (전국 공통)</option>
                                ${EDUCATION_OFFICES.map(o => `<option value="${escapeHTML(o.code)}" ${(s.office || '') === o.code ? 'selected' : ''}>${escapeHTML(o.name)}</option>`).join('')}
                            </select>
                        </label>
                    </div>
                    <div class="mb-5">
                        <div class="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                            <label for="wiz-names" class="text-xs font-bold text-slate-600 dark:text-slate-300">우리 반 학생 명렬표 <span class="font-normal text-slate-400 whitespace-nowrap">(뽑기·자리배치·생기부·상담 연동)</span></label>
                            <button type="button" data-act="fillSampleClassNamesInWizard" class="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 whitespace-nowrap">✨ 예시 명렬표 채우기</button>
                        </div>
                        <textarea id="wiz-names" rows="4" placeholder="줄바꿈 또는 쉼표(,)로 구분해 입력해 주세요. (예: 1.강하늘, 2.김바다, 3.박별...)" class="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-white">${escapeHTML(names.join(', '))}</textarea>
                    </div>
                    <div class="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-100 dark:border-slate-700">
                        <span class="text-xs text-slate-400"><i class="fa-solid fa-wand-magic-sparkles text-indigo-500 mr-1"></i>가정통신문·알림장·상담표에 자동 입력됩니다.</span>
                        <div class="flex gap-2 shrink-0">
                            <button type="button" data-act="closeSetupWizard" class="whitespace-nowrap px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-200 text-xs font-bold">나중에</button>
                            <button type="button" data-act="saveSetupWizard" class="whitespace-nowrap px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-sm"><i class="fa-solid fa-check mr-1"></i>저장하고 시작하기</button>
                        </div>
                    </div>
                </div>`;
            m.classList.remove('hidden');
            if (window.innerWidth > 768) setTimeout(() => document.getElementById('wiz-school')?.focus(), 50);
        }
        function fillSampleClassNamesInWizard() {
            const sample = ['1.강하늘', '2.김바다', '3.김서연', '4.박도윤', '5.박지우', '6.서민준', '7.손예린', '8.신유찬', '9.안소율', '10.오시우', '11.윤채원', '12.이서준', '13.이지호', '14.임하은', '15.장현우', '16.정다은', '17.조은우', '18.최수아', '19.한지민', '20.홍준서'];
            const el = document.getElementById('wiz-names');
            if (el) el.value = sample.join(', ');
            const sch = document.getElementById('wiz-school'); if (sch && !sch.value.trim()) sch.value = '행복초등학교';
            const cls = document.getElementById('wiz-class'); if (cls && !cls.value.trim()) cls.value = '3학년 2반';
            const tch = document.getElementById('wiz-teacher'); if (tch && !tch.value.trim()) tch.value = '김교사';
            showToast('체험용 예시 학급 정보와 20명 명렬표를 채웠습니다.', 'info');
        }
        // 내용 오류 신고 · 용어 추가 요청. 깃허브 이슈(공개)로 보내거나 내용을 복사해 다른 경로로 전달
        // 구글 설문을 만들면 formUrl에 주소를 넣음 → '설문으로 보내기'가 첫 번째 버튼이 됨.
        // formEntry에 긴 글 문항의 번호('entry.123456')를 넣으면 적은 내용이 설문 칸에 미리 채워짐
        const FEEDBACK_CONFIG = { repo: 'gmlduqzhd123-lab/For-Teacher', formUrl: '', formEntry: '' };
        const FEEDBACK_KINDS = {
            error: { title: '내용 오류 신고', prefix: '[오류 신고]', reasons: ['내용이 틀렸어요', '지침·법령이 바뀌었어요', '우리 지역은 달라요', '설명이 어려워요', '기타'] },
            request: { title: '용어·가이드 추가 요청', prefix: '[추가 요청]', reasons: ['새 용어를 넣어 주세요', '상황 가이드가 필요해요', '서식이 필요해요', '기타'] }
        };
        let feedbackCtx = { kind: 'error', subject: '', ref: '' };
        function openFeedback(kind = 'error', subject = '', ref = '') {
            const m = document.getElementById('setup-wizard-modal'); const c = document.getElementById('setup-wizard-content');
            if (!m || !c) return;
            if (isModalOpen()) closeModal(true);
            feedbackCtx = { kind: FEEDBACK_KINDS[kind] ? kind : 'error', subject: String(subject || '').slice(0, 80), ref: String(ref || '') };
            const k = FEEDBACK_KINDS[feedbackCtx.kind];
            const field = 'w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-blue-500 mt-1';
            c.innerHTML = `
                <div class="space-y-4">
                    <div class="flex items-start justify-between gap-3">
                        <div>
                            <h3 id="setup-wizard-title" class="text-xl font-black text-slate-900 dark:text-white">${k.title}</h3>
                            <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">보내 주신 의견으로 내용을 고치고 새 항목을 만듭니다.</p>
                        </div>
                        <button type="button" data-act="closeSetupWizard" class="shrink-0 p-2.5 rounded-xl bg-slate-100 dark:bg-slate-700" aria-label="닫기"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <div class="flex flex-wrap gap-2" role="tablist" aria-label="의견 종류">
                        ${Object.entries(FEEDBACK_KINDS).map(([key, v]) => `<button type="button" role="tab" aria-selected="${key === feedbackCtx.kind}" data-on-click="switchFeedbackType('${key}')" class="px-3 py-2 rounded-xl text-xs font-bold ${key === feedbackCtx.kind ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'}">${v.title}</button>`).join('')}
                    </div>
                    <label class="block text-xs font-bold text-slate-600 dark:text-slate-300">${feedbackCtx.kind === 'error' ? '어느 항목인가요?' : '어떤 용어·상황인가요?'}<input id="fb-subject" type="text" maxlength="80" value="${escapeHTML(feedbackCtx.subject)}" placeholder="${feedbackCtx.kind === 'error' ? '예: 관외 전보' : '예: 교원능력개발평가'}" class="${field}"></label>
                    <label class="block text-xs font-bold text-slate-600 dark:text-slate-300">종류<select id="fb-reason" class="${field}">${k.reasons.map(r => `<option>${r}</option>`).join('')}</select></label>
                    <label class="block text-xs font-bold text-slate-600 dark:text-slate-300">자세한 내용<textarea id="fb-body" rows="4" maxlength="1500" placeholder="${feedbackCtx.kind === 'error' ? '어떤 부분이 어떻게 다른지 적어 주세요.' : '언제 필요했는지, 어떤 내용이 있으면 좋을지 적어 주세요.'}" class="${field}"></textarea></label>
                    <label class="block text-xs font-bold text-slate-600 dark:text-slate-300">근거 링크 (선택)<input id="fb-source" type="url" maxlength="300" placeholder="법령·공문·교육청 안내 주소" class="${field}"></label>
                    <p class="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50 text-xs text-amber-900 dark:text-amber-200 leading-relaxed"><b>학생·학부모 이름, 연락처 등 개인정보는 적지 마세요.</b> ${FEEDBACK_CONFIG.formUrl ? '설문은 계정 없이 보낼 수 있어요.' : `${typeof navigator.share === 'function' ? '메신저나 메일로 바로 보내거나, ' : ''}내용을 복사해 이 앱을 소개해 준 분이나 만든 사람에게 전해 주세요.`} 깃허브로 보내면 누구나 볼 수 있는 공개 글이 되고, 깃허브 계정이 필요해요.</p>
                    <div class="flex flex-wrap items-center gap-2">
                        ${FEEDBACK_CONFIG.formUrl ? `<button type="button" data-act="sendFeedback" data-arg="form" class="min-h-[44px] px-4 rounded-xl bg-emerald-700 text-white text-sm font-bold">설문으로 보내기</button>` : ''}
                        ${typeof navigator.share === 'function' ? `<button type="button" data-act="shareFeedback" class="min-h-[44px] px-4 rounded-xl ${FEEDBACK_CONFIG.formUrl ? 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200' : 'bg-blue-600 text-white'} text-sm font-bold">메신저·메일로 보내기</button>` : ''}
                        <button type="button" data-act="copyFeedback" class="min-h-[44px] px-4 rounded-xl ${FEEDBACK_CONFIG.formUrl || typeof navigator.share === 'function' ? 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200' : 'bg-blue-600 text-white'} text-sm font-bold">내용 복사</button>
                        <button type="button" data-act="sendFeedback" data-arg="github" class="min-h-[44px] px-3 rounded-xl text-slate-600 dark:text-slate-300 text-sm font-bold underline">깃허브로 보내기 ↗</button>
                    </div>
                </div>`;
            m.classList.remove('hidden');
            setTimeout(() => document.getElementById(feedbackCtx.subject ? 'fb-body' : 'fb-subject')?.focus(), 30);
        }
        function feedbackDraft() {
            const k = FEEDBACK_KINDS[feedbackCtx.kind];
            const v = id => (document.getElementById(id)?.value || '').trim();
            const subject = v('fb-subject'), reason = v('fb-reason'), body = v('fb-body'), source = v('fb-source');
            const lines = [
                `- 종류: ${reason}`,
                `- 항목: ${subject || '(미입력)'}${feedbackCtx.ref ? ` (${feedbackCtx.ref})` : ''}`,
                `- 내용 기준일: ${DATA_META.updatedAt || '-'}`,
                ...(currentOffice() ? [`- 소속 교육청: ${currentOffice().name}`] : []),
                '', body || '(내용 없음)',
                ...(source ? ['', `근거: ${source}`] : [])
            ];
            return { title: `${k.prefix} ${subject || reason}`.slice(0, 120), body: lines.join('\n'), ok: !!(subject || body) };
        }
        function copyFeedback() {
            const d = feedbackDraft();
            if (!d.ok) { showToast('항목이나 내용을 적어 주세요.', 'error'); return; }
            copyText(`${d.title}\n\n${d.body}`, '의견 내용을 복사했습니다.');
        }
        // 휴대폰의 공유 창(카카오톡·메일 등)으로 보내기. 받는 사람은 선생님이 고름
        async function shareFeedback() {
            const d = feedbackDraft();
            if (!d.ok) { showToast('항목이나 내용을 적어 주세요.', 'error'); return; }
            try { await navigator.share({ title: `교직백서 ${d.title}`, text: `[교직백서] ${d.title}\n\n${d.body}` }); Usage.event('feedback_send'); closeSetupWizard(); }
            catch (err) { if (err?.name !== 'AbortError') copyFeedback(); } // 공유 창을 닫은 것은 그대로 두고, 안 되면 복사
        }
        function sendFeedback(target = 'github') {
            const d = feedbackDraft();
            if (!d.ok) { showToast('항목이나 내용을 적어 주세요.', 'error'); return; }
            let url = target === 'form' && FEEDBACK_CONFIG.formUrl
                ? FEEDBACK_CONFIG.formUrl + (FEEDBACK_CONFIG.formEntry ? `${FEEDBACK_CONFIG.formUrl.includes('?') ? '&' : '?'}usp=pp_url&${FEEDBACK_CONFIG.formEntry}=${encodeURIComponent(`${d.title}\n\n${d.body}`.slice(0, 1500))}` : '')
                : `https://github.com/${FEEDBACK_CONFIG.repo}/issues/new?title=${encodeURIComponent(d.title)}&body=${encodeURIComponent(d.body)}`;
            if (target !== 'form' && url.length > 7000) { // 주소가 너무 길면 열리지 않으므로 본문은 복사해 붙여 넣게 함
                copyText(`${d.title}\n\n${d.body}`, '내용이 길어 복사해 두었어요. 열리는 창의 본문에 붙여 넣어 주세요.');
                url = `https://github.com/${FEEDBACK_CONFIG.repo}/issues/new?title=${encodeURIComponent(d.title)}`;
            }
            if (target === 'form' && !FEEDBACK_CONFIG.formEntry) copyText(`${d.title}\n\n${d.body}`, '내용을 복사했어요. 설문에 붙여 넣어 주세요.');
            window.open(url, '_blank', 'noopener');
            Usage.event('feedback_send');
            closeSetupWizard();
        }
        function closeSetupWizard() {
            const m = document.getElementById('setup-wizard-modal');
            if (m) m.classList.add('hidden');
            if (typeof stopQrTransfer === 'function') stopQrTransfer(); // QR 보내기·받기 중이면 카메라·타이머 정리
        }
        // 공용 팝업(SOS·학급 세팅·계산기·의견 보내기 등): 열리면 팝업 안으로 포커스, Tab은 팝업 안에서만 돌고, 닫히면 원래 자리로
        (() => {
            const m = document.getElementById('setup-wizard-modal'); if (!m) return;
            let trigger = null;
            const focusables = () => [...m.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(el => !el.disabled && el.offsetParent !== null);
            new MutationObserver(() => {
                const open = !m.classList.contains('hidden');
                if (open && !trigger) {
                    trigger = m.contains(document.activeElement) ? null : document.activeElement;
                    // 제목에 먼저 초점: 휴대폰 자판이 뜨지 않고, 닫기 버튼이 눌린 것처럼 보이지 않음
                    const head = m.querySelector('#setup-wizard-content h2, #setup-wizard-content h3');
                    if (head) { head.tabIndex = -1; head.classList.add('outline-none'); head.focus({ preventScroll: true }); }
                    else (m.querySelector('button') || focusables()[0])?.focus({ preventScroll: true });
                } else if (!open && trigger) {
                    if (document.body.contains(trigger) && !isModalOpen()) { try { trigger.focus({ preventScroll: true }); } catch (_) {} }
                    trigger = null;
                }
            }).observe(m, { attributes: true, attributeFilter: ['class'] });
            document.addEventListener('keydown', e => {
                if (e.key !== 'Tab' || m.classList.contains('hidden')) return;
                const list = focusables(); if (!list.length) return;
                const first = list[0], last = list[list.length - 1];
                if (!m.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
                else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
            });
        })();
        function saveSetupWizard() {
            const schoolName = (document.getElementById('wiz-school')?.value || '').trim();
            const className = (document.getElementById('wiz-class')?.value || '').trim();
            const teacherName = (document.getElementById('wiz-teacher')?.value || '').trim();
            const office = (document.getElementById('wiz-office')?.value || '').trim();
            const rawNames = (document.getElementById('wiz-names')?.value || '');
            const names = parseNameList(rawNames);
            const cur = getSettings();
            if (!Storage.set('settings', { ...cur, schoolName, className, teacherName, office })) return;
            if (!Storage.set('class_names', names.join(', '))) return;
            const clsInput = document.getElementById('class-names-input');
            if (clsInput) clsInput.value = names.join(', ');
            pickedNames.clear();
            closeSetupWizard();
            showToast(`학급 세팅 완료! (${className || '우리 반'} · 학생 ${names.length}명)`);
            router.render();
        }

        let currentSosIdx = 0;
        function openSosModal(idx = 0) {
            const m = document.getElementById('setup-wizard-modal');
            const c = document.getElementById('setup-wizard-content');
            if (!m || !c) return;
            currentSosIdx = Math.max(0, Math.min(SOS_CASES.length - 1, Number(idx) || 0));
            const cur = SOS_CASES[currentSosIdx];
            c.innerHTML = `
                <div class="space-y-4">
                    <div class="flex items-start justify-between gap-3">
                        <div>
                            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-900/40 text-rose-600 dark:text-rose-300 text-xs font-extrabold mb-1.5">🚨 당황하지 마세요 · 골든타임 1초 대응</span>
                            <h3 id="setup-wizard-title" class="text-xl font-black text-slate-900 dark:text-white">위급 상황 SOS 퀵 가이드</h3>
                        </div>
                        <button type="button" data-act="closeSetupWizard" aria-label="닫기" class="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <div class="flex flex-wrap gap-1.5" role="group" aria-label="상황 고르기">
                        ${SOS_CASES.map((sc, i) => `<button type="button" data-on-click="openSosModal(${i})" aria-pressed="${i === currentSosIdx}" class="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${i === currentSosIdx ? 'bg-rose-600 text-white shadow' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}">${escapeHTML(sc.badge)}</button>`).join('')}
                    </div>
                    <div class="p-4 rounded-2xl bg-rose-50/70 dark:bg-slate-900 border border-rose-200 dark:border-slate-700 space-y-3">
                        <div>
                            <h4 class="text-base font-extrabold text-slate-900 dark:text-white">${escapeHTML(cur.title)}</h4>
                            <p class="text-xs font-bold text-rose-600 dark:text-rose-400 mt-0.5">⏱️ 핵심 원칙: ${escapeHTML(cur.goldenTime)}</p>
                        </div>
                        ${cur.calls ? `<div class="flex flex-wrap gap-2">${cur.calls.map(([tel, label]) => `<a href="tel:${tel}" class="min-h-[44px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-rose-600 text-white text-sm font-extrabold"><i class="fa-solid fa-phone" aria-hidden="true"></i>${escapeHTML(label)}</a>`).join('')}</div>` : ''}
                        <div class="space-y-2">
                            ${cur.steps.map((st, si) => `
                                <div class="flex items-start gap-2.5 text-xs">
                                    <span class="w-5 h-5 rounded-full bg-rose-600 text-white font-extrabold flex items-center justify-center shrink-0 mt-0.5">${si + 1}</span>
                                    <span class="text-slate-800 dark:text-slate-200 font-medium leading-relaxed">${escapeHTML(st)}</span>
                                </div>
                            `).join('')}
                        </div>
                        <div class="p-3 rounded-xl bg-white dark:bg-slate-800 border border-rose-200/70 dark:border-slate-700 space-y-2">
                            <div class="flex items-center justify-between gap-2">
                                <span class="text-[11px] font-extrabold text-slate-600 dark:text-slate-300"><i class="fa-solid fa-phone-volume text-rose-500 mr-1"></i>${escapeHTML(cur.scriptLabel || '학부모 · 관리자 첫 연락 대본')}</span>
                                <button type="button" data-on-click="copySosScript(${currentSosIdx})" class="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold">대본 복사</button>
                            </div>
                            <p class="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">${escapeHTML(cur.script)}</p>
                        </div>
                        <div class="flex flex-wrap gap-2 pt-1">
                            <button type="button" data-on-click="closeSetupWizard(); router.navigate('situations', '${escapeHTML(cur.situationId)}')" class="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-extrabold">상세 상황 가이드 →</button>
                            ${cur.docId ? `<button type="button" data-on-click="closeSetupWizard(); router.navigate('tools-doc', '${escapeHTML(cur.docId)}')" class="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-extrabold">관련 안내문·양식 열기 →</button>` : ''}
                            <button type="button" data-on-click="closeSetupWizard(); openDetail(${cur.termId})" class="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold">관련 법령·용어 상세 →</button>
                        </div>
                    </div>
                </div>`;
            m.classList.remove('hidden');
        }

        let currentCalcTab = 'att';
        function openCalcModal(tab = 'att') {
            const m = document.getElementById('setup-wizard-modal');
            const c = document.getElementById('setup-wizard-content');
            if (!m || !c) return;
            currentCalcTab = ['att', 'sick', 'trip', 'duty'].includes(tab) ? tab : 'att';
            const todayStr = ymd(new Date());
            c.innerHTML = `
                <div class="space-y-4">
                    <div class="flex items-start justify-between gap-3">
                        <div>
                            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-300 text-xs font-extrabold mb-1.5">🧮 헷갈리는 일수·시간 1초 자동 계산</span>
                            <h3 id="setup-wizard-title" class="text-xl font-black text-slate-900 dark:text-white">교무실 실무 계산기 · 복무 도우미</h3>
                        </div>
                        <button type="button" data-act="closeSetupWizard" aria-label="닫기" class="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <div class="flex flex-nowrap gap-1.5 overflow-x-auto pb-1 hide-scrollbar">
                        <button type="button" data-act="openCalcModal" data-arg="att" class="shrink-0 px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${currentCalcTab === 'att' ? 'bg-indigo-600 text-white shadow' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}">📅 수업일수 2/3 출석</button>
                        <button type="button" data-act="openCalcModal" data-arg="sick" class="shrink-0 px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${currentCalcTab === 'sick' ? 'bg-indigo-600 text-white shadow' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}">🏥 병가 6일(48시간) 누계</button>
                        <button type="button" data-act="openCalcModal" data-arg="trip" class="shrink-0 px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${currentCalcTab === 'trip' ? 'bg-indigo-600 text-white shadow' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}">🚌 체험학습 평일 일수</button>
                        <button type="button" data-act="openCalcModal" data-arg="duty" class="shrink-0 px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${currentCalcTab === 'duty' ? 'bg-indigo-600 text-white shadow' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}">🗂️ 복무 신청 도우미</button>
                    </div>
                    ${currentCalcTab === 'att' ? `
                        <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3">
                            <p class="text-xs text-slate-500 dark:text-slate-400">초·중등교육법 시행령에 따라 각 학년 과정의 <b>수업일수의 3분의 2 이상</b> 출석해야 수료·졸업이 인정됩니다(소수점 올림).</p>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <label class="text-xs font-bold text-slate-700 dark:text-slate-200">우리 학교 연간 수업일수 (일)
                                    <input id="calc-att-total" type="number" min="1" max="365" value="190" data-on-input="refreshCalcModalResult()" class="mt-1 w-full p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold">
                                </label>
                                <label class="text-xs font-bold text-slate-700 dark:text-slate-200">현재까지 누적 결석일수 (일)
                                    <input id="calc-att-absent" type="number" min="0" max="365" value="0" data-on-input="refreshCalcModalResult()" class="mt-1 w-full p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold">
                                </label>
                            </div>
                            <div id="calc-modal-result" class="p-3.5 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs space-y-1"></div>
                        </div>
                    ` : currentCalcTab === 'duty' ? dutyHelperHTML(todayStr) : currentCalcTab === 'sick' ? `
                        <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3">
                            <p class="text-xs text-slate-500 dark:text-slate-400">연간 일반병가(지각·조퇴·외출 누계 포함, 8시간=1일)가 <b>6일(48시간)을 초과</b>하면 의료법상 진단서 첨부가 필수입니다.</p>
                            <div class="grid grid-cols-3 gap-2.5">
                                <label class="text-xs font-bold text-slate-700 dark:text-slate-200">사용한 일수
                                    <input id="calc-sick-d" type="number" min="0" max="60" value="4" data-on-input="refreshCalcModalResult()" class="mt-1 w-full p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold">
                                </label>
                                <label class="text-xs font-bold text-slate-700 dark:text-slate-200">사용한 시간
                                    <input id="calc-sick-h" type="number" min="0" max="200" value="5" data-on-input="refreshCalcModalResult()" class="mt-1 w-full p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold">
                                </label>
                                <label class="text-xs font-bold text-slate-700 dark:text-slate-200">사용한 분
                                    <input id="calc-sick-m" type="number" min="0" max="59" value="30" data-on-input="refreshCalcModalResult()" class="mt-1 w-full p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold">
                                </label>
                            </div>
                            <div id="calc-modal-result" class="p-3.5 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs space-y-1"></div>
                        </div>
                    ` : `
                        <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3">
                            <p class="text-xs text-slate-500 dark:text-slate-400">시작일과 종료일 사이의 <b>주말(토·일)을 제외한 평일 일수</b>를 계산합니다(법정공휴일·재량휴업일은 별도 제외).</p>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <label class="text-xs font-bold text-slate-700 dark:text-slate-200">시작일
                                    <input id="calc-trip-start" type="date" value="${todayStr}" data-on-change="refreshCalcModalResult()" class="mt-1 w-full p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold">
                                </label>
                                <label class="text-xs font-bold text-slate-700 dark:text-slate-200">종료일
                                    <input id="calc-trip-end" type="date" value="${todayStr}" data-on-change="refreshCalcModalResult()" class="mt-1 w-full p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold">
                                </label>
                            </div>
                            <div id="calc-modal-result" class="p-3.5 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs space-y-1"></div>
                        </div>
                    `}
                </div>`;
            m.classList.remove('hidden');
            c.querySelector(`[data-act="openCalcModal"][data-arg="${currentCalcTab}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest' }); // 옆으로 넘친 탭도 보이게
            refreshCalcModalResult();
        }

        function refreshCalcModalResult() {
            const box = document.getElementById('calc-modal-result');
            if (!box) return;
            if (currentCalcTab === 'att') {
                const res = calcAttendance23(document.getElementById('calc-att-total')?.value, document.getElementById('calc-att-absent')?.value);
                box.innerHTML = `
                    <p class="font-extrabold text-indigo-900 dark:text-indigo-200 text-sm">✅ 수료 최소 출석일수: <span class="underline">${res.requiredDays}일</span> 이상 (최대 결석 허용: ${res.maxAbsentDays}일)</p>
                    <p class="text-slate-700 dark:text-slate-300 font-semibold">${res.remainAllowance >= 0 ? `현재 결석 ${res.currentAbsent}일 반영 시 수료 마지노선까지 ${res.remainAllowance}일 여유가 있습니다.` : `⚠️ 수료 기준 출석일수보다 ${Math.abs(res.remainAllowance)}일 부족합니다(유급·미수료 주의).`}</p>
                `;
            } else if (currentCalcTab === 'duty') {
                refreshDutyHelper(box);
            } else if (currentCalcTab === 'sick') {
                const res = calcSickLeave6(document.getElementById('calc-sick-d')?.value, document.getElementById('calc-sick-h')?.value, document.getElementById('calc-sick-m')?.value);
                box.innerHTML = `
                    <p class="font-extrabold text-indigo-900 dark:text-indigo-200 text-sm">🏥 누적 사용량: ${escapeHTML(res.usedLabel)}</p>
                    <p class="${res.needsDoctorNote ? 'text-rose-600 dark:text-rose-400 font-extrabold' : 'text-slate-700 dark:text-slate-300 font-semibold'}">${escapeHTML(res.remainLabel)}</p>
                `;
            } else {
                const res = calcWeekdaysBetween(document.getElementById('calc-trip-start')?.value, document.getElementById('calc-trip-end')?.value);
                box.innerHTML = `
                    <p class="font-extrabold text-indigo-900 dark:text-indigo-200 text-sm">🚌 주말 제외 평일 일수: <span class="underline">${res.weekdays}일</span></p>
                    <p class="text-slate-700 dark:text-slate-300 font-semibold">전체 기간 ${res.totalDays}일 중 주말(토·일) ${res.weekendDays}일 제외 (기간 내 공휴일이 있다면 추가로 빼주세요)</p>
                `;
            }
        }

        // 복무 신청 도우미: 종류·날짜·시간 → 사용 시간, 겹치는 수업(시간표), 진단서 필요 여부, 나이스 입력 순서, 교감 보고 메시지
        const DUTY_TYPES = { leave: { name: '연가', term: 3001 }, sick: { name: '병가', term: 1001 }, trip: { name: '출장', term: 3003 } };
        function planDutyRequest({ type = 'leave', date = '', allDay = true, start = '09:00', end = '13:00', reason = '', sickDays = 0, sickHours = 0, timetable = null } = {}) {
            const t = DUTY_TYPES[type] ? type : 'leave';
            const d = parseYMD(date); const valid = !isNaN(d);
            const s = allDay ? 8 * 60 + 40 : toMin(start), e = allDay ? 16 * 60 + 40 : toMin(end);
            const minutes = allDay ? 480 : Math.max(0, e - s);
            const hoursLabel = allDay ? '하루(8시간)' : `${Math.floor(minutes / 60)}시간${minutes % 60 ? ` ${minutes % 60}분` : ''}`;
            const partOf = e >= 16 * 60 + 30 ? '조퇴' : s <= 9 * 60 ? '지각' : '외출'; // 시간 단위: 퇴근 무렵까지면 조퇴, 출근 무렵부터면 지각, 그 사이는 외출
            const kind = t === 'trip' ? '출장' : allDay ? DUTY_TYPES[t].name : (t === 'leave' && minutes === 240 ? '반일 연가' : `${DUTY_TYPES[t].name}(${partOf})`);
            const dayIdx = valid ? d.getDay() - 1 : -1;
            const classes = [];
            if (timetable && dayIdx >= 0 && dayIdx < 5) timetable.periods.forEach((p, i) => {
                const subj = (timetable.grid[dayIdx] || [])[i];
                if (subj && toMin(p.start) < e && toMin(p.end) > s) classes.push(`${i + 1}교시(${subj})`);
            });
            const usedMin = Math.max(0, Number(sickDays) || 0) * 480 + Math.max(0, Number(sickHours) || 0) * 60;
            const afterMin = usedMin + (t === 'sick' ? minutes : 0);
            const needsDoctor = t === 'sick' && afterMin > 6 * 480;
            const evidence = t === 'sick' ? (needsDoctor ? `진단서 첨부 필요 — 이번 신청까지 올해 병가 누계가 ${Math.floor(afterMin / 480)}일 ${Math.round(afterMin % 480 / 60)}시간으로 6일을 넘어요.` : `진단서 없이 신청 가능 — 이번 신청까지 누계 ${Math.floor(afterMin / 480)}일 ${Math.round(afterMin % 480 / 60)}시간 (6일 이하). 학교 규정은 확인하세요.`)
                : t === 'trip' ? '출장 근거 공문(연수·회의 안내 등)을 첨부하고, 다녀온 뒤 필요하면 결과 보고(복명)를 해요.' : '연가는 따로 증빙이 필요 없어요.';
            const when = valid ? `${d.getMonth() + 1}/${d.getDate()}(${'일월화수목금토'[d.getDay()]})${allDay ? '' : ` ${start}~${end}`}` : '';
            const message = `교감 선생님, ${when} ${kind}${reason ? `(${reason})` : ''} 신청하려고 합니다.${classes.length ? ` 해당 시간에 ${classes.join(', ')} 수업이 있어 보결 부탁드립니다.` : ''} 나이스로 바로 상신하겠습니다.`;
            const steps = [
                classes.length ? `교감 선생님께 먼저 알리고 보결 요청 — 겹치는 수업: ${classes.join(', ')}` : '교감 선생님께 먼저 알리기 (겹치는 수업이 없어도 미리 보고)',
                `4세대 나이스 [나의메뉴 > 복무 > 개인근무상황신청]에서 '${kind}' 선택 → 기간 ${when || '(날짜)'} → 사유${t === 'trip' ? '·출장지·목적' : ''} 입력 → 상신`,
                evidence
            ];
            if (t === 'leave' && !allDay) steps.push('시간 단위로 쓴 연가(지각·조퇴·외출)는 모아서 8시간이 되면 연가 1일로 빠져요.');
            if (classes.length) steps.push('보결 수업 자료(차시·학습지·학생 특이사항)를 한 장으로 남겨 두기');
            return { valid, kind, hoursLabel, minutes, classes, needsDoctor, steps, message, term: DUTY_TYPES[t].term };
        }
        function dutyHelperHTML(todayStr) {
            const f = 'mt-1 w-full p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100';
            return `
                        <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3">
                            <p class="text-xs text-slate-600 dark:text-slate-300">종류와 날짜를 넣으면 겹치는 수업(내 시간표), 진단서 필요 여부, 나이스 입력 순서, 교감 선생님께 보낼 메시지를 만들어요. 입력 내용은 저장하지 않아요.</p>
                            <div class="grid grid-cols-2 gap-2.5">
                                <label class="text-xs font-bold text-slate-700 dark:text-slate-200">종류<select id="duty-type" data-on-change="refreshCalcModalResult()" class="${f}"><option value="leave">연가</option><option value="sick">병가</option><option value="trip">출장</option></select></label>
                                <label class="text-xs font-bold text-slate-700 dark:text-slate-200">날짜<input id="duty-date" type="date" value="${todayStr}" data-on-change="refreshCalcModalResult()" class="${f}"></label>
                            </div>
                            <label class="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200"><input id="duty-allday" type="checkbox" checked data-on-change="refreshCalcModalResult()" class="w-4 h-4"> 하루 종일</label>
                            <div id="duty-times" class="grid grid-cols-2 gap-2.5 hidden">
                                <label class="text-xs font-bold text-slate-700 dark:text-slate-200">시작<input id="duty-start" type="time" value="13:00" data-on-change="refreshCalcModalResult()" class="${f}"></label>
                                <label class="text-xs font-bold text-slate-700 dark:text-slate-200">끝<input id="duty-end" type="time" value="16:40" data-on-change="refreshCalcModalResult()" class="${f}"></label>
                            </div>
                            <label class="text-xs font-bold text-slate-700 dark:text-slate-200">사유 (선택, 짧게)<input id="duty-reason" type="text" maxlength="30" placeholder="예: 병원 진료, 가족 행사" data-on-input="refreshCalcModalResult()" class="${f}"></label>
                            <div id="duty-sick" class="grid grid-cols-2 gap-2.5 hidden">
                                <label class="text-xs font-bold text-slate-700 dark:text-slate-200">올해 쓴 병가 (일)<input id="duty-sick-d" type="number" min="0" max="60" value="0" data-on-input="refreshCalcModalResult()" class="${f}"></label>
                                <label class="text-xs font-bold text-slate-700 dark:text-slate-200">+ 시간<input id="duty-sick-h" type="number" min="0" max="200" value="0" data-on-input="refreshCalcModalResult()" class="${f}"></label>
                            </div>
                            <div id="calc-modal-result" class="p-3.5 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs space-y-2"></div>
                        </div>`;
        }
        function refreshDutyHelper(box) {
            const val = id => document.getElementById(id)?.value || '';
            const type = val('duty-type') || 'leave', allDay = !!document.getElementById('duty-allday')?.checked;
            document.getElementById('duty-times')?.classList.toggle('hidden', allDay);
            document.getElementById('duty-sick')?.classList.toggle('hidden', type !== 'sick');
            const r = planDutyRequest({ type, date: val('duty-date'), allDay, start: val('duty-start'), end: val('duty-end'), reason: val('duty-reason').trim(), sickDays: val('duty-sick-d'), sickHours: val('duty-sick-h'), timetable: getTimetable() });
            if (!r.valid) { box.innerHTML = '<p class="font-bold text-slate-700 dark:text-slate-200">날짜를 골라 주세요.</p>'; return; }
            if (!allDay && r.minutes <= 0) { box.innerHTML = '<p class="font-bold text-rose-700 dark:text-rose-300">끝 시각이 시작 시각보다 늦어야 해요.</p>'; return; }
            box.innerHTML = `
                    <p class="font-extrabold text-indigo-900 dark:text-indigo-200 text-sm">🗂️ ${escapeHTML(r.kind)} · ${escapeHTML(r.hoursLabel)}</p>
                    ${r.needsDoctor ? '<p class="font-extrabold text-rose-700 dark:text-rose-300">⚠️ 진단서가 필요해요</p>' : ''}
                    <ol class="list-decimal pl-4 space-y-1 text-slate-700 dark:text-slate-200">${r.steps.map(st => `<li>${escapeHTML(st)}</li>`).join('')}</ol>
                    <div class="p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-indigo-100 dark:border-slate-700">
                        <div class="flex items-center justify-between gap-2 mb-1"><span class="font-bold text-slate-500 dark:text-slate-400">교감 선생님께 보낼 메시지</span><button type="button" id="duty-copy" class="font-bold text-blue-700 dark:text-blue-300 hover:underline">복사</button></div>
                        <p class="text-slate-800 dark:text-slate-100">${escapeHTML(r.message)}</p>
                    </div>
                    <button type="button" data-id="${r.term}" data-on-click="closeSetupWizard(); openDetail(Number(this.dataset.id))" class="font-bold text-blue-700 dark:text-blue-300 hover:underline">'${escapeHTML(DUTY_TYPES[type]?.name || '연가')}' 규정 자세히 보기 →</button>`;
            document.getElementById('duty-copy').onclick = () => copyText(r.message, '메시지를 복사했어요. 메신저에 붙여 넣으세요.');
        }
        function openGuideModal() {
            const m = document.getElementById('setup-wizard-modal');
            const c = document.getElementById('setup-wizard-content');
            if (!m || !c) return;
            c.innerHTML = `
                <div class="space-y-4">
                    <div class="flex items-start justify-between gap-3">
                        <div>
                            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 text-xs font-extrabold mb-1.5 whitespace-nowrap">🧭 처음 오신 선생님을 위한 30초 안내</span>
                            <h3 id="setup-wizard-title" class="text-base sm:text-xl font-black text-slate-900 dark:text-white">교직백서 1000 핵심 활용 가이드</h3>
                        </div>
                        <button type="button" data-act="closeSetupWizard" aria-label="닫기" class="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                            <span class="font-extrabold text-blue-600 dark:text-blue-400 block text-sm">1. 일상어로 검색 &amp; 역할별 필터</span>
                            <p class="text-slate-600 dark:text-slate-300 leading-relaxed">공문 용어가 기억나지 않아도 <b>"학생이 다쳤어요"</b>, <b>"물건 살 때"</b>처럼 검색하거나 <b>🌱 신규·저경력 필수</b> 탭만 눌러 모아보세요.</p>
                        </div>
                        <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                            <span class="font-extrabold text-rose-600 dark:text-rose-400 block text-sm">2. 위급할 땐 🚨 긴급 SOS 모달</span>
                            <p class="text-slate-600 dark:text-slate-300 leading-relaxed">학생 부상, 학폭 초기, 강한 민원 전화, 미등교 발생 시 <b>골든타임 3단계 조치</b>와 <b>학부모 통화 대본</b>을 1초 만에 복사합니다.</p>
                        </div>
                        <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                            <span class="font-extrabold text-emerald-600 dark:text-emerald-400 block text-sm">3. 교실 TV 전체화면 &amp; 칼퇴 도구</span>
                            <p class="text-slate-600 dark:text-slate-300 leading-relaxed">타이머·발표자 뽑기·자리배치를 <b>전자칠판 전체화면</b>으로 띄우고, 20종 기안문과 생기부 바이트·금지어 점검으로 퇴근을 앞당기세요.</p>
                        </div>
                        <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                            <span class="font-extrabold text-indigo-600 dark:text-indigo-400 block text-sm">4. 기기 내 저장 &amp; 암호화 백업</span>
                            <p class="text-slate-600 dark:text-slate-300 leading-relaxed">학생 명단과 상담 일지는 외부 서버로 전송되지 않으며, <b>나의 교직함</b>에서 AES-256 암호화 파일 하나로 안전하게 백업·복원됩니다.</p>
                        </div>
                    </div>
                    <div class="flex flex-wrap justify-between items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-700">
                        <span class="text-xs text-slate-400 whitespace-nowrap">💡 <span class="kbd-hint"><kbd class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 font-mono">Ctrl+K</kbd> 또는 </span>상단 <b>⚡ 빠른 이동</b>으로 점프</span>
                        <div class="flex gap-2 shrink-0">
                            <button type="button" data-act="openSetupWizard" class="whitespace-nowrap px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold">🪄 1분 학급 세팅 열기</button>
                            <button type="button" data-act="closeSetupWizard" class="whitespace-nowrap px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-extrabold">확인했어요</button>
                        </div>
                    </div>
                </div>`;
            m.classList.remove('hidden');
        }

        function printTermCheatSheet(mode = 'search') {
            let items = [];
            let sheetTitle = '교직 실무 핵심 요약표 (치트시트)';
            if (mode === 'bookmarks') {
                const bms = new Set((Storage.get('bookmarks', []) || []).map(canonicalTermId));
                items = DB.filter(d => bms.has(d.id) && canonicalTermId(d.id) === d.id);
                sheetTitle = '나의 즐겨찾기 교직어 요약표';
                if (!items.length) {
                    items = DB.filter(d => (ROLE_PRESETS['role:newbie'].ids || []).includes(d.id) && canonicalTermId(d.id) === d.id);
                    sheetTitle = '신규·저경력 필수 교직어 요약표 (기본)';
                }
            } else {
                const input = document.getElementById('main-search-input');
                const q = input ? normalizeSearch(input.value) : '';
                const sort = (document.getElementById('sort-select') && document.getElementById('sort-select').value) || 'accuracy';
                items = rankTerms(q, currentCategoryFilter, sort).slice(0, 25);
                const roleLabel = ROLE_PRESETS[currentCategoryFilter]?.label || currentCategoryFilter;
                sheetTitle = `교직백서 요약표 (${roleLabel}${q ? ' · 검색: ' + q : ''})`;
            }
            if (!items.length) {
                showToast('인쇄할 교직어 항목이 없습니다.', 'info');
                return;
            }
            items.forEach(it => applyTermEnrichment(it));
            const s = getSettings();
            const sub = `${s.schoolName ? s.schoolName + ' · ' : ''}${koreanDate()} 출력 (${items.length}개 항목)`;
            printHTML(`
                <div class="pl-table">
                    <h1>${escapeHTML(sheetTitle)}</h1>
                    <p style="text-align:center;font-size:12px;color:#475569;margin-bottom:14px">${escapeHTML(sub)}</p>
                    <table>
                        <thead>
                            <tr>
                                <th style="width:18%">교직어 (분류)</th>
                                <th style="width:27%">한줄 정의 · 핵심 수치</th>
                                <th style="width:30%">나이스·에듀파인 경로</th>
                                <th style="width:25%">실무 팁 · 우리 학교 메모</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${items.map(it => {
                                const note = getTermNote(it.id);
                                const metricStr = (it.metrics && it.metrics.length) ? `<br><small>[${escapeHTML(it.metrics[0])}]</small>` : '';
                                return `<tr>
                                    <td><strong>${escapeHTML(it.keyword)}</strong><br><small>${escapeHTML(it.category)}</small></td>
                                    <td>${escapeHTML(it.simple)}${metricStr}</td>
                                    <td>${escapeHTML(it.systemPath || '-')}</td>
                                    <td>${escapeHTML(note ? '📝 ' + note : (it.tip || '-'))}</td>
                                </tr>`;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            `);
        }

        const MENU_PAGES = [
            ['home', '홈', '1초 실행 도구 · 오늘의 안내 · 주요 일정'],
            ['search', '검색', '대표 교직 용어 · 일상어·초성 검색 지원'],
            ['situations', '상황 가이드', '돌발 상황별 대응 순서 · 통화 스크립트 · 양식 연결'],
            ['navigator', '업무 순서', '업무별로 먼저 할 일과 처리 순서 확인'],
            ['map', '교직 지식맵', '연관 교직 개념 네트워크 탐색'],
            ['tools-doc', '문서 양식', '빈칸 채우기로 가정통신문·알림장·품의서 완성'],
            ['tools-class', '학급 도구', '타이머 · 발표자 뽑기 · 자리 배치기'],
            ['tools-board', '업무 체크리스트', '행사·신학기·생기부 체크리스트 및 동학년 공유'],
            ['tools-edutech', '에듀테크 큐레이션', '수업 활용 AI 도구 및 추천 프롬프트'],
            ['timetable', '시간표·종 알림', '주간 시간표 관리 및 수업 시작/종료 알림'],
            ['tools-record', '생기부 문장 도우미', '학생별 작성 · 나이스 바이트 · 금지어 점검 · 엑셀 저장'],
            ['counsel', '상담 기록장', '상담 기록 · 상담주간 시간표 자동 배정 · 암호화 백업'],
            ['attendance', '출결 증빙 체크', '결석 종류별 서류 · 제출 마감 · 누락 목록'],
            ['start', '역할별 시작 코스', '신규·담임·전입·부장 맞춤 순서 안내'],
            ['year', '교사의 1년', '월별 주요 학사·행정 업무 체크 및 달력(.ics) 내보내기'],
            ['career', '교직 커리어맵', '수석교사 · 장학사 · 교감/교장 성장 경로'],
            ['quiz', '교직력 테스트', '실무 상황 판단 퀴즈 및 틀린 문제 복습'],
            ['card', '오늘의 교직카드', '하루 1개 대표 교직 키워드 학습'],
            ['mybox', '나의 교직함', '즐겨찾기 · 학급/교육청 설정 · 글자 크기 · 암호화 백업']
        ];
        function viewTitle(view) { return MENU_PAGES.find(([id]) => id === view)?.[1] || '교직 도구'; }
        let cmdPaletteItems = [];
        let cmdPaletteIdx = 0;
        function buildCommandPaletteItems(query) {
            const q = normalizeSearch(query);
            const qComp = compactSearch(query);
            const all = [
                { badge: '1초 실행', icon: 'fa-table-columns', color: 'text-amber-600', title: '오늘 우리 반 (전체화면 한 화면)', sub: '날짜·지금 교시·오늘 시간표·타이머·칠판 안내를 전자칠판에 한 번에', run: () => openPresent('today') },
                { badge: '우리 학교', icon: 'fa-people-roof', color: 'text-emerald-600', title: '우리 학교 팩 · 학사일정 파일 가져오기', sub: '업무 담당(누구에게 묻나)과 학교 일정을 넣고 링크로 나누기', run: () => router.navigate('mybox', 'pack') },
                { badge: '우리 학교', icon: 'fa-seedling', color: 'text-indigo-600', title: '새 학년 준비 (명단·시간표·학사일정 바꾸기)', sub: '작년 반 자료를 백업하고 새 반으로 차례로 바꾸기', run: () => openYearPrep() },
                { badge: '우리 학교', icon: 'fa-circle-question', color: 'text-blue-600', title: '물어볼 것 노트', sub: '처음 하는 업무의 질문을 모아 담당자별로 한 번에 묻기', run: () => router.navigate('mybox', 'ask') },
                { badge: '1초 실행', icon: 'fa-stopwatch', color: 'text-rose-500', title: '수업 타이머 (전체화면 바로 열기)', sub: '교실 TV용 큰 숫자 타이머 · 1/3/5/10분 프리셋', run: () => openPresent('timer') },
                { badge: '1초 실행', icon: 'fa-dice', color: 'text-amber-500', title: '발표자 뽑기 (전체화면 바로 열기)', sub: '우리 반 명렬표 연동 무작위 발표자 추첨', run: () => openPresent('pick') },
                { badge: '1초 실행', icon: 'fa-chair', color: 'text-emerald-500', title: '자리 배치표 (전체화면 바로 열기)', sub: '칠판 기준 자리표 확대 · 즉시 다시 섞기', run: () => openPresent('seats') },
                { badge: '1초 실행', icon: 'fa-chalkboard', color: 'text-amber-600', title: '칠판 알림 메모 (전체화면 바로 열기)', sub: '오늘의 준비물·과제·아침 자습 안내를 TV에 크게 표시', run: () => openPresent('memo') },
                { badge: '1초 실행', icon: 'fa-clock', color: 'text-indigo-500', title: '현재 교시·시계 (전체화면 바로 열기)', sub: '시종 시간표 연동 현재 교시와 남은 시간 표시', run: () => openPresent('clock') },
                { badge: '긴급 SOS', icon: 'fa-kit-medical', color: 'text-rose-600', title: '위급 상황 SOS 퀵 가이드 (부상·자해·학대·성폭력·학폭·민원)', sub: '골든타임 3단계 조치 및 학부모 첫 통화 대본 1초 복사', run: () => openSosModal() },
                { badge: '실무 계산기', icon: 'fa-calculator', color: 'text-indigo-600', title: '교무실 미니 계산기 3종 (출석일수 2/3 · 병가 6일 · 평일수)', sub: '수료 기준 출석일수와 진단서 기준 병가 누계를 즉시 계산', run: () => openCalcModal() },
                { badge: '사용법 안내', icon: 'fa-circle-question', color: 'text-blue-600', title: '처음 오신 선생님을 위한 30초 사용법 가이드', sub: '일상어 검색, SOS 대본, 전자칠판 모드, 암호화 백업 핵심 요약', run: () => openGuideModal() },
                { badge: '학급 설정', icon: 'fa-wand-magic-sparkles', color: 'text-indigo-600', title: '1분 학급 초기 세팅 마법사', sub: '학교·학반·교사명·교육청·학생 명렬표 한 번에 등록', run: () => openSetupWizard() },
                { badge: '백업/복원', icon: 'fa-shield-halved', color: 'text-indigo-600', title: '전체 데이터 통합 암호화 백업·복원', sub: '마이박스 > 일반 설정 + 생기부 초안 + 상담 기록 원클릭 백업', run: () => router.navigate('mybox') },
                { badge: '글자 크기', icon: 'fa-text-height', color: 'text-slate-600', title: '화면 글자 크기 배율 전환 (100% / 110% / 120%)', sub: '현재 배율을 다음 단계로 즉시 변경합니다', run: () => cycleFontScale() }
            ];
            MENU_PAGES.forEach(([id, title, desc]) => {
                all.push({ badge: '메뉴 이동', icon: 'fa-compass', color: 'text-indigo-500', title, sub: desc, run: () => router.navigate(id) });
            });
            DOC_TEMPLATES.forEach(t => {
                all.push({ badge: '통신문/알림장', icon: 'fa-file-signature', color: 'text-violet-500', title: `[문서 서식] ${t.title}`, sub: '문서 양식 · 빈칸 채우기로 3초 완성', run: () => router.navigate('tools-doc', t.id) });
            });
            NAVIGATOR_COURSES.forEach(c => {
                all.push({ badge: '실무 코스', icon: 'fa-route', color: 'text-emerald-600', title: `[실무 내비게이터] ${c.title}`, sub: `${c.category || '실무'} · ${(c.steps || []).join(' → ')}`, run: () => router.navigate('navigator', c.publicId) });
            });
            SITUATIONS.forEach(s => {
                all.push({ badge: '상황별 대처', icon: 'fa-bolt', color: 'text-amber-500', title: `[상황 가이드] ${s.title}`, sub: `${s.category || ''} · ${(s.steps || []).join(' → ')}`, run: () => router.navigate('situations', s.publicId) });
                if (s.script) {
                    all.push({ badge: '학부모 통화 대본', icon: 'fa-phone-volume', color: 'text-emerald-600', title: `[통화 스크립트 복사] ${s.title}`, sub: s.script, run: () => copyText(s.script, '통화 스크립트를 복사했습니다.') });
                }
            });
            const matched = !q ? all.slice(0, 28) : all.filter(item => {
                const hay = `${item.title} ${item.sub} ${item.badge}`;
                return normalizeSearch(hay).includes(q) || compactSearch(hay).includes(qComp) || compactSearch(getChosung(item.title)).includes(qComp);
            });
            // 자연어 즉시 명령 실행 (타이머 N분 · 테마 전환 · 수식 계산 · 우리 반 학생 바로가기)
            const naturalCmds = [];
            if (q) {
                const tm = String(query || '').match(/(?:타이머\s*(\d{1,3})\s*분?|(\d{1,3})\s*분\s*타이머)/);
                if (tm) {
                    const mins = Math.max(1, Math.min(180, Number(tm[1] || tm[2])));
                    naturalCmds.push({
                        badge: '⚡ 즉시 실행', icon: 'fa-stopwatch', color: 'text-rose-500',
                        title: `${mins}분 타이머 즉시 시작 (전체화면)`,
                        sub: `교실 TV 전체화면 타이머를 ${mins}분(${mins * 60}초)으로 세팅하고 바로 시작합니다`,
                        run: () => { setTimerPreset(mins * 60); openPresent('timer'); startTimer(); }
                    });
                }
                if (/(다크\s*모드|라이트\s*모드|야간\s*모드|테마\s*변경|화면\s*모드)/.test(query)) {
                    naturalCmds.push({
                        badge: '⚡ 즉시 실행', icon: 'fa-circle-half-stroke', color: 'text-amber-500',
                        title: '다크 / 라이트 모드 즉시 전환',
                        sub: '현재 화면 테마를 즉시 반전합니다',
                        run: () => toggleQuickDarkMode()
                    });
                }
                const smartCalc = parseSmartCalcQuery(query);
                if (smartCalc) {
                    naturalCmds.push({
                        badge: '🧮 즉시 계산', icon: 'fa-calculator', color: 'text-indigo-600',
                        title: smartCalc.title,
                        sub: `${smartCalc.sub} (클릭하면 상세 계산기 열기)`,
                        run: () => openCalcModal(smartCalc.tab)
                    });
                }
                const students = [...new Set([...getRecordStudents(), ...counselStudents()])];
                students.filter(st => normalizeSearch(st).includes(q) || compactSearch(getChosung(st)).includes(qComp)).slice(0, 3).forEach(st => {
                    naturalCmds.push({
                        badge: '👩‍🎓 학생 생기부', icon: 'fa-pen-nib', color: 'text-blue-600',
                        title: `[${st}] 생기부 문장 도우미 바로 열기`,
                        sub: `${st} 학생의 행동특성·세특·창체 초안 작성 화면으로 이동`,
                        run: () => { recordStudent = st; router.navigate('tools-record'); }
                    });
                    naturalCmds.push({
                        badge: '💬 학생 상담', icon: 'fa-comments', color: 'text-emerald-600',
                        title: `[${st}] 학부모·학생 상담 기록 보기`,
                        sub: `${st} 학생으로 필터링된 상담 기록장을 엽니다`,
                        run: () => { counselFilter.student = st; router.navigate('counsel'); }
                    });
                });
            }
            if (naturalCmds.length) matched.unshift(...naturalCmds);
            if (DB && DB.length) {
                const termPool = q ? rankTerms(q, '전체', 'accuracy').slice(0, 25) : curatedTerms().slice(0, 12);
                termPool.forEach(t => {
                    matched.push({ badge: '용어', icon: 'fa-book-open', color: 'text-slate-500', title: t.keyword, sub: `${t.category} · ${t.simple}`, run: () => openDetail(t.id) });
                });
            }
            return matched.slice(0, 40);
        }
        function openCommandPalette() {
            const m = document.getElementById('command-palette-modal');
            const input = document.getElementById('command-palette-input');
            if (!m || !input) return;
            m.classList.remove('hidden');
            input.value = '';
            cmdPaletteIdx = 0;
            renderCommandPaletteList('');
            setTimeout(() => input.focus(), 30);
        }
        function closeCommandPalette() {
            const m = document.getElementById('command-palette-modal');
            if (m) m.classList.add('hidden');
        }
        function filterCommandPalette(value) { cmdPaletteIdx = 0; renderCommandPaletteList(value); }
        function setCommandPaletteIndex(i) { cmdPaletteIdx = i; }
        function switchFeedbackType(type) { openFeedback(type, document.getElementById('fb-subject')?.value || '', feedbackCtx.ref); }
        function copySosScript(i) { copyText(SOS_CASES[i].script, '긴급 연락 대본을 복사했습니다.'); }
        function renderCommandPaletteList(q) {
            const box = document.getElementById('command-palette-list');
            if (!box) return;
            cmdPaletteItems = buildCommandPaletteItems(q);
            if (cmdPaletteIdx >= cmdPaletteItems.length) cmdPaletteIdx = 0;
            if (!cmdPaletteItems.length) {
                box.innerHTML = `<div class="p-8 text-center text-sm text-slate-400">일치하는 도구·문서 서식·백과 항목이 없습니다.</div>`;
                return;
            }
            box.innerHTML = cmdPaletteItems.map((it, idx) => `
                <button type="button" data-cmd-active="${idx === cmdPaletteIdx}" data-on-click="runCommandPaletteItem(${idx})" data-on-mouseenter="setCommandPaletteIndex(${idx})" class="w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 transition-colors ${idx === cmdPaletteIdx ? 'bg-indigo-50 dark:bg-indigo-900/40 text-indigo-900 dark:text-white' : 'hover:bg-slate-50 dark:hover:bg-slate-700/50 text-slate-700 dark:text-slate-200'}">
                    <div class="flex items-center gap-3 min-w-0">
                        <i class="fa-solid ${it.icon} ${it.color} w-5 text-center shrink-0"></i>
                        <div class="min-w-0">
                            <div class="text-sm font-bold truncate">${escapeHTML(it.title)}</div>
                            <div class="text-xs text-slate-400 dark:text-slate-400 truncate">${escapeHTML(it.sub)}</div>
                        </div>
                    </div>
                    <span class="shrink-0 text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">${escapeHTML(it.badge)}</span>
                </button>
            `).join('');
            const activeEl = box.querySelector('[data-cmd-active="true"]');
            if (activeEl && typeof activeEl.scrollIntoView === 'function') activeEl.scrollIntoView({ block: 'nearest' });
        }
        function handleCommandPaletteKey(e) {
            if (e.isComposing) return;
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (cmdPaletteItems.length) { cmdPaletteIdx = (cmdPaletteIdx + 1) % cmdPaletteItems.length; renderCommandPaletteList(e.target.value); }
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (cmdPaletteItems.length) { cmdPaletteIdx = (cmdPaletteIdx - 1 + cmdPaletteItems.length) % cmdPaletteItems.length; renderCommandPaletteList(e.target.value); }
            } else if (e.key === 'Enter') {
                e.preventDefault();
                runCommandPaletteItem(cmdPaletteIdx);
            } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                closeCommandPalette();
            }
        }
        function runCommandPaletteItem(idx) {
            const item = cmdPaletteItems[idx];
            if (!item) return;
            closeCommandPalette();
            item.run();
        }
        document.addEventListener('keydown', e => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                const m = document.getElementById('command-palette-modal');
                if (m && !m.classList.contains('hidden')) closeCommandPalette();
                else openCommandPalette();
                return;
            }
            if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
                const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
                if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || e.target?.isContentEditable) return;
                const cp = document.getElementById('command-palette-modal');
                const sw = document.getElementById('setup-wizard-modal');
                const mm = document.getElementById('mobile-menu-modal');
                if ((cp && !cp.classList.contains('hidden')) || (sw && !sw.classList.contains('hidden')) || (mm && !mm.classList.contains('hidden')) || isModalOpen() || presentKind) return;
                e.preventDefault();
                openCommandPalette();
                return;
            }
            if (e.key === 'Escape') {
                if (document.querySelector('.yq-back, .ysi-back')) return;
                const cp = document.getElementById('command-palette-modal');
                if (cp && !cp.classList.contains('hidden')) { e.stopPropagation(); closeCommandPalette(); return; }
                const sw = document.getElementById('setup-wizard-modal');
                if (sw && !sw.classList.contains('hidden')) { e.stopPropagation(); closeSetupWizard(); return; }
            }
        });

        // 안정적인 초기화 시작점: 테마 먼저 적용 → 데이터(terms.json) 로딩 → 화면 표시
        async function boot() {
            applyThemeMode();
            applyFontScale();
            await loadData();
            await Vault.init();
            const rolled = startNewChecklistYear();
            router.init();
            if (typeof rolled === 'number') setTimeout(() => showToast(`${currentAcademicYear()}학년도를 시작했어요. ${rolled}학년도 체크는 보관했어요.`, 'info'), 600);
            startBellWatcher();
            window.dispatchEvent(new Event('gb:ready')); // 첫 화면이 뜸 → 글꼴을 받기 시작(js/font-load.js)
            // 처음 온 방문이면 오프라인용 파일 저장(약 500KB)을 글꼴 뒤로 미룸
            setTimeout(registerSW, navigator.serviceWorker?.controller ? 0 : 3000);
            setTimeout(remindWeeklyAgenda, 1500);
        }
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
        else boot();


