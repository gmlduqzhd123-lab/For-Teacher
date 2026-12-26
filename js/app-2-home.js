// 교직백서 1000 — 앱 동작 코드 2/8: 홈·온보딩·첫 화면
// 고전 스크립트 8개를 index.html에서 순서대로 불러옵니다 (전역 함수·변수를 함께 씀). 빌드 과정 없음.
        // ----------------------------------------------------
        let globalTimerInterval = null; let timerSeconds = 300; let currentDocTemplate = null; let randomLeaveInterval = null; let pickRandomInterval = null;
        let currentDetailId = null;

        function stopIntervals() {
            if (globalTimerInterval) { clearInterval(globalTimerInterval); globalTimerInterval = null; }
            if (randomLeaveInterval) { clearInterval(randomLeaveInterval); randomLeaveInterval = null; }
            if (pickRandomInterval) { clearInterval(pickRandomInterval); pickRandomInterval = null; }
            if (clockInterval) { clearInterval(clockInterval); clockInterval = null; }
        }
        function buildHash(view, param) { return param ? `#view=${view}&param=${encodeURIComponent(param)}` : `#view=${view}`; }
        function parseHash() {
            const hash = window.location.hash || '';
            if (hash.startsWith('#keyword=')) { const raw = hash.slice(9); try { return { keyword: decodeURIComponent(raw) }; } catch (e) { return { keyword: raw }; } }
            // URLSearchParams가 이미 디코딩하므로 decodeURIComponent를 한 번 더 하지 않음 (% 포함 검색어 오류 방지)
            const params = new URLSearchParams(hash.replace(/^#/, ''));
            const term = params.get('term');
            if (term && /^term:\d+$/.test(term)) return { termId: Number(term.slice(5)) };
            let param = params.get('param'); if (!param || param === 'null') param = null;
            const view = params.get('view') || 'home';
            return Object.hasOwn(GONE_VIEWS, view) ? { view: 'search', param: GONE_VIEWS[view] } : { view, param };
        }
        // 없앤 화면의 옛 주소로 들어오면 검색으로 (교직 지식맵 → 검색, 교직 커리어맵 → '승진' 검색)
        const GONE_VIEWS = { map: null, career: '승진' };
        function isModalOpen() { const m = document.getElementById('detail-modal'); return !!m && !m.classList.contains('hidden'); }
        function scrollViewTop() { const v = document.getElementById('app-view'); if (v) v.scrollTo({ top: 0, behavior: 'instant' }); } // 화면 이동 때는 부드러운 스크롤 없이 바로 맨 위로
        function updateBookmarkBadge() { const badge = document.getElementById('bookmark-badge'); if (badge) badge.classList.toggle('hidden', Storage.get('bookmarks', []).length === 0); }

        // 메뉴·탭으로 화면을 옮기면 새 화면 제목으로 초점 이동 (키보드·화면 읽기 프로그램이 새 화면부터 읽도록, 화면은 움직이지 않음)
        function focusViewHeading(force = false) {
            requestAnimationFrame(() => {
                if (isModalOpen()) return;
                const a = document.activeElement;
                const fromNav = !a || a === document.body || a.closest?.('.editorial-header, .editorial-bottom-nav, #mobile-menu-modal, #command-palette-modal, .skip-link');
                if (!force && !fromNav) return;
                const h = document.querySelector('#app-view h2');
                const target = h || document.getElementById('app-view'); if (!target) return;
                target.tabIndex = -1; target.classList.add('outline-none'); target.focus({ preventScroll: true });
            });
        }
        const router = {
            current: 'home', param: null,
            navigate(view, param = null) {
                if (this.current === 'tools-record' && !saveRecordDraftNow()) return;
                rememberSearchResults();
                stopIntervals(); closePresent();
                if (isModalOpen()) closeModal(false);
                if (typeof closeCommandPalette === 'function') closeCommandPalette();
                if (typeof closeSetupWizard === 'function') closeSetupWizard();
                if (typeof closeMobileMenu === 'function') closeMobileMenu();
                this.current = view; this.param = param || null;
                Usage.view(view);
                const h = buildHash(view, this.param);
                if (window.location.hash !== h) goHash(h); // hashchange에서는 상태가 같으므로 재렌더링 생략
                dismissStaleToast(); this.render(); scrollViewTop(); focusViewHeading();
            },
            init() {
                try {
                    const s = parseHash();
                    if (s.keyword !== undefined) {
                        const item = findItemByKeyword(s.keyword);
                        this.current = 'search'; this.param = null; this.render();
                        if (item) setTimeout(() => openDetail(item.id, false), 50);
                        return;
                    }
                    if (s.termId !== undefined) {
                        this.current = 'search'; this.param = null; this.render();
                        if (DB.some(item => item.id === canonicalTermId(s.termId))) setTimeout(() => openDetail(s.termId, false), 50);
                        return;
                    }
                    this.current = s.view; this.param = s.param;
                    Usage.view(s.view);
                    this.render(true);
                } catch(e) { this.renderError(e); }
            },
            render(restoreSearch = false) {
                try {
                    if (this.current === 'tools-record' && pendingRecordDraft && !saveRecordDraftNow()) return;
                     const navGroup = { start: 'quiz', navigator: 'situations', 'tools-board': 'tools-class', 'tools-doc': 'tools-class', timetable: 'tools-class', 'tools-record': 'tools-class', counsel: 'tools-class', attendance: 'tools-class', card: 'quiz', 'tools-edutech': 'quiz' };
                     const mobGroup = { home: 'home', search: 'search', navigator: 'situations', situations: 'situations', 'tools-class': 'tools-class', timetable: 'tools-class', 'tools-record': 'tools-class', counsel: 'tools-class', attendance: 'tools-class', 'tools-doc': 'tools-class', 'tools-board': 'tools-class', year: 'menu', quiz: 'menu', card: 'menu', 'tools-edutech': 'menu', mybox: 'menu', start: 'menu' };
                     const activeNav = navGroup[this.current] || this.current;
                     document.querySelectorAll('[data-primary-nav]').forEach(el => { const active = el.dataset.primaryNav === activeNav; el.classList.toggle('active', active); if (active) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current'); });
                    document.querySelectorAll('.sidebar-item').forEach(el => el.classList.remove('bg-blue-50', 'dark:bg-slate-700', 'text-blue-600', 'dark:text-blue-400'));
                    const activeMob = mobGroup[this.current] || this.current;
                    document.querySelectorAll('.mob-item').forEach(el => {
                        // 하단 탭 4개에 없는 화면은 '전체 메뉴'에 현재 위치 표시
                        if (el.id === `mob-${activeMob}`) el.setAttribute('aria-current', activeMob === 'menu' ? 'true' : 'page');
                        else el.removeAttribute('aria-current');
                    });
                    const activeSidebar = document.getElementById(`nav-${this.current}`); if (activeSidebar) activeSidebar.classList.add('bg-blue-50', 'dark:bg-slate-700', 'text-blue-600', 'dark:text-blue-400');


                    updateBookmarkBadge();

                    const viewContainer = document.getElementById('app-view'); if (!viewContainer) return;
                    const pageTitle = viewTitle(this.current);
                    document.title = `${pageTitle} | 교직백서 1000`;
                    const pageH1 = document.getElementById('page-h1'); if (pageH1) pageH1.textContent = `교직백서 1000 · ${pageTitle}`; // 화면낭독기용 화면 제목

                    switch(this.current) {
                        case 'home': renderHome(viewContainer); break;
                        case 'search': renderSearch(viewContainer, this.param, restoreSearch ? history.state?.searchResults : null); break;
                        case 'situations': renderSituations(viewContainer); break;
                        case 'navigator': renderNavigator(viewContainer); break;
                        case 'year': renderYear(viewContainer); break;
                        case 'quiz': renderQuiz(viewContainer); break;
                        case 'card': renderCard(viewContainer); break;
                        case 'mybox': renderMyBox(viewContainer); break;
                        case 'tools-doc': renderToolsDoc(viewContainer, this.param); break;
                        case 'tools-class': renderToolsClass(viewContainer); break;
                        case 'tools-board': renderToolsBoard(viewContainer, this.param); break;
                        case 'tools-edutech': renderToolsEdutech(viewContainer); break;
                        case 'timetable': renderTimetable(viewContainer); break;
                        case 'tools-record': renderToolsRecord(viewContainer); break;
                        case 'counsel': renderCounsel(viewContainer); break;
                        case 'attendance': renderAttendance(viewContainer); break;
                        case 'start': renderStartCourses(viewContainer); break;
                        default: this.current = 'home'; renderHome(viewContainer); break;
                    }
                    refreshSaveBadges();
                } catch (error) { this.renderError(error); }
            },
            renderError(error) {
                const viewContainer = document.getElementById('app-view');
                if (viewContainer) viewContainer.innerHTML = `<div class="flex flex-col items-center justify-center h-full py-20 text-center animate-fade-in"><div class="w-16 h-16 rounded-2xl bg-rose-50 dark:bg-rose-900/40 text-rose-500 flex items-center justify-center text-2xl mb-4"><i class="fa-solid fa-triangle-exclamation"></i></div><h2 class="text-lg font-bold text-slate-800 dark:text-slate-100 mb-2">화면 로딩 오류</h2><p class="text-sm text-slate-500 mb-6 font-mono">${escapeHTML(error && error.message)}</p><button data-on-click="reloadToHome()" class="px-6 py-2.5 bg-blue-600 text-white rounded-xl font-bold text-sm shadow">다시 시도</button></div>`;
            }
        };

        window.addEventListener('hashchange', () => {
            if (!DB.length) return; // 데이터 로딩 전
            const s = parseHash();
            if (s.keyword !== undefined) {
                const item = findItemByKeyword(s.keyword);
                if (item && currentDetailId !== item.id) openDetail(item.id, false);
                return;
            }
            if (s.termId !== undefined) {
                if (DB.some(item => item.id === canonicalTermId(s.termId))) openDetail(s.termId, false);
                return;
            }
            if (isModalOpen()) closeModal(false);
            if (s.view === router.current && s.param === router.param) return; // navigate()가 이미 렌더링함 (이중 렌더링 방지)
            if (router.current === 'tools-record' && !saveRecordDraftNow()) {
                history.replaceState(null, '', buildHash(router.current, router.param));
                return;
            }
            stopIntervals(); closePresent();
            if (typeof closeCommandPalette === 'function') closeCommandPalette();
            if (typeof closeSetupWizard === 'function') closeSetupWizard();
            if (typeof closeMobileMenu === 'function') closeMobileMenu();
            router.current = s.view; router.param = s.param;
            Usage.view(s.view);
            router.render(true);
            if (s.view !== 'search') scrollViewTop();
        });

        // ----------------------------------------------------
        // 4. 화면 렌더링 세부 함수들
        // ----------------------------------------------------
        function saveRecentSearch(q) {
            q = String(q || '').trim();
            if (q.length < 2 || q === 'null') return;
            const recents = Storage.get('recent_searches', []).filter(x => x && String(x).trim() !== 'null' && x !== q);
            Storage.set('recent_searches', [q, ...recents].slice(0, 20));
        }

        // 첫 방문 역할 선택: 고르면 시작 코스를 맞추고 3단계 사용법을 보여 줌 (settings.role, settings.onboarded)
        const ONBOARD_ROLES = [
            { id: 'newbie', label: '신규 교사' },
            { id: 'homeroom', label: '담임' },
            { id: 'transfer', label: '새 학교 전입' },
            { id: 'manager', label: '부장·업무담당' }
        ];
        function chooseOnboardRole(id) {
            const role = ONBOARD_ROLES.find(r => r.id === id); if (!role) return;
            const st = startCourseState(); st.active = id; Storage.set('start_courses', st);
            const cur = getSettings(); Storage.set('settings', { ...cur, role: id });
            renderHome(document.getElementById('app-view'));
            document.getElementById('home-onboard')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        }
        function dismissOnboard() { saveSetting('onboarded', '1'); renderHome(document.getElementById('app-view')); }
        // 백업 알림: 학급·개인 기록이 있는데 30일 넘게 백업하지 않았으면 홈에 (다음에 → 7일 뒤 다시)
        function backupNudgeHTML(s) {
            const today = new Date(); const daysSince = d => { const t = parseYMD(d || ''); return isNaN(t) ? Infinity : Math.floor((today - t) / 86400000); };
            if (daysSince(s.backupNudgeAt) < 7) return '';
            const since = daysSince(s.lastBackupAt); if (since <= 30) return '';
            let has = Vault.state === 'locked' || Vault.state === 'unlocked';
            try { has = has || parseNameList(Storage.get('class_names', '')).length > 0 || getCounsel().length > 0 || getAttendance().length > 0 || Object.values(getRecordDrafts() || {}).some(t => String(t || '').trim()); } catch (_) {}
            if (!has) return '';
            return `
                    <section id="home-backup-nudge" class="home-note" aria-label="백업 알림">
                        <p><b>${since === Infinity ? '아직 백업한 적이 없어요.' : `백업한 지 ${since}일 지났어요.`}</b> 기록은 이 기기에만 있어요.</p>
                        <div><button type="button" data-nav="mybox" data-nav-param="backup">백업하러 가기</button><button type="button" class="home-note-later" data-on-click="dismissBackupNudge()">다음에</button></div>
                    </section>`;
        }
        // 신규 교사가 교무실에서 자주 듣는 줄임말 → 누르면 바로 풀이(용어 창)
        const ABBR_CHIPS = ['생기부', '근평', '품의', '에듀파인', '나이스', '보결', '41조', '교평', '학폭', '학운위', '공람', '기안', '육휴'];
        function openAbbr(word) {
            const hit = rankTerms(word)[0];
            if (hit) openDetail(hit.id); else router.navigate('search', word);
        }
        function abbrChipsHTML(extra = '') {
            return `<div class="flex flex-wrap gap-1.5 ${extra}" aria-label="자주 듣는 줄임말">${ABBR_CHIPS.map(w => `<button type="button" data-w="${escapeHTML(w)}" data-act="openAbbr" data-arg-key="w" class="ui-chip hover:border-blue-500">${escapeHTML(w)}</button>`).join('')}</div>`;
        }
        // 신규 교사 카드: 첫 출근일 → 매일 '오늘 할 것 1개', 진행률, 줄임말 풀이 (역할을 신규 교사로 고르면 '그만 보기' 전까지 홈 위쪽에)
        function newbieCardHTML(s) {
            if (s.role !== 'newbie' || s.newbieCardOff) return '';
            const plan = newbiePlan();
            const doneN = plan ? plan.items.filter(x => x.done).length : 0, total = plan ? plan.items.length : NEWBIE_30.length;
            const pct = total ? Math.round(doneN / total * 100) : 0;
            const today = plan?.todayItem;
            const body = !plan ? `
                        <p class="text-sm text-slate-700 dark:text-slate-200">첫 출근일을 넣으면 <b>매일 할 것 1개</b>를 여기에 알려 드려요. (30일 동안 ${total}가지)</p>
                        <div class="flex flex-wrap items-center gap-2"><label for="newbie-date" class="text-sm font-bold text-slate-700 dark:text-slate-200">첫 출근일</label><input id="newbie-date" type="date" class="min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-sm"><button type="button" data-act="setAppointDate" class="min-h-[44px] px-4 rounded-xl bg-blue-700 text-white text-sm font-bold">시작하기</button></div>`
                : `
                        <div class="flex items-center gap-3"><div class="flex-1 h-2 rounded-full bg-white dark:bg-slate-900 overflow-hidden" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${doneN}" aria-label="30일 코스 진행"><div class="h-full bg-blue-600" style="width:${pct}%"></div></div><span class="text-sm font-bold text-slate-700 dark:text-slate-200">${doneN}/${total}</span></div>
                        ${plan.dayNo < 1 ? `<p class="text-sm font-bold text-slate-800 dark:text-slate-100">첫 출근까지 ${1 - plan.dayNo}일 남았어요. 미리 보고 싶으면 시작 코스를 열어 보세요.</p>`
                        : plan.finished ? '<p class="text-sm font-bold text-slate-800 dark:text-slate-100">30일 코스를 모두 마쳤어요!</p>'
                        : today ? `<button type="button" data-on-click="openNewbieItem(${today.idx})" class="w-full min-h-[52px] text-left px-4 py-3 rounded-xl bg-white dark:bg-slate-800 border-2 border-blue-500 flex items-center gap-3"><span class="text-xs font-bold text-blue-700 dark:text-blue-300 shrink-0">${plan.dayNo}일째 · 오늘 할 것</span><span class="min-w-0 flex-1"><b class="block text-base text-slate-900 dark:text-white">${escapeHTML(today.info.title)}</b><span class="block text-xs text-slate-600 dark:text-slate-300">${escapeHTML(today.why || '')}</span></span><span aria-hidden="true">→</span></button>`
                        : `<p class="text-sm text-slate-700 dark:text-slate-200">오늘 할 것은 다 했어요.${plan.next ? ` 다음: <b>${escapeHTML(plan.next.info.title)}</b> (${plan.next.day}일째)` : ''}</p>`}`;
            return `
                    <section id="home-newbie" class="mt-6 p-5 rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 space-y-3" aria-label="신규 교사 안내">
                        <div class="flex items-start justify-between gap-2"><h3 class="text-base font-extrabold text-slate-900 dark:text-white">신규 선생님 첫 30일</h3><button type="button" data-on-click="saveSetting('newbieCardOff', '1'); saveSetting('onboarded', '1'); router.render()" class="min-h-[40px] -mt-2 px-1 shrink-0 text-xs font-bold text-slate-600 dark:text-slate-300 underline">그만 보기</button></div>
                        ${body}
                        <div class="flex flex-wrap gap-2"><button type="button" data-nav="start" data-nav-param="newbie" class="min-h-[40px] px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-sm font-bold text-slate-800 dark:text-slate-100">전체 코스 보기</button><button type="button" data-act="openHomeSheet" data-arg="first" class="min-h-[40px] px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-sm font-bold text-slate-800 dark:text-slate-100">처음 준비할 것</button>${getSettings().schoolName ? '' : '<button type="button" data-act="openSetupWizard" class="min-h-[40px] px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-sm font-bold text-slate-800 dark:text-slate-100">우리 반 정보 넣기</button>'}</div>
                        <div><p class="text-sm font-bold text-slate-800 dark:text-slate-100 mb-1.5">교무실에서 자주 듣는 줄임말 <span class="font-normal text-xs text-slate-600 dark:text-slate-300">누르면 바로 풀이</span></p>${abbrChipsHTML()}</div>
                    </section>`;
        }
        function onboardHTML(s) {
            if (s.role === 'newbie' && !s.newbieCardOff) return newbieCardHTML(s);
            if (s.onboarded) return '';
            const role = ONBOARD_ROLES.find(r => r.id === s.role);
            if (!role && homeVisitCount() > 1) return ''; // 역할 고르기는 첫 방문 때만 한 줄로 (나중에는 전체 메뉴 › 역할별 시작 코스)
            const course = role && START_COURSES.find(c => c.id === role.id);
            if (!role) return `
                    <section id="home-onboard" class="home-first" aria-label="처음 쓰는 분 안내">
                        <p><b>처음이세요?</b> 역할을 고르면 시작 코스를 맞춰 드려요.</p>
                        <div>${ONBOARD_ROLES.map(r => `<button type="button" data-on-click="chooseOnboardRole('${r.id}')">${r.label}</button>`).join('')}</div>
                        <button type="button" class="home-first-close" data-act="dismissOnboard">닫기</button>
                    </section>`;
            return `
                    <section id="home-onboard" class="mt-6 p-5 rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 space-y-3" aria-label="처음 쓰는 분 안내">
                        <div class="flex items-start justify-between gap-2"><h3 class="text-base font-bold text-slate-900 dark:text-white">${escapeHTML(role.label)} 선생님께 맞췄어요</h3><button type="button" data-act="dismissOnboard" class="min-h-[40px] -mt-2 px-1 shrink-0 text-sm font-bold text-slate-600 dark:text-slate-300 underline">다 봤어요</button></div>
                        <ol class="grid gap-x-8 gap-y-3 sm:grid-cols-3 text-sm text-slate-700 dark:text-slate-200">
                            <li><b class="block text-slate-900 dark:text-white mb-0.5">1. 일상어로 검색</b>"학생이 다쳤어요", "물건 살 때"처럼 물어보세요.</li>
                            <li><b class="block text-slate-900 dark:text-white mb-0.5">2. 이번 주 할 일 체크</b>이 달 업무와 마감이 홈에 모여요.</li>
                            <li><b class="block text-slate-900 dark:text-white mb-0.5">3. 시작 코스 따라가기</b>${course ? `'${escapeHTML(course.label)}' 코스를 골라 두었어요.` : '역할별 코스를 순서대로 열어 보세요.'}</li>
                        </ol>
                        <div class="flex flex-wrap gap-2"><button type="button" data-on-click="router.navigate('start', '${role.id}')" class="ui-btn-primary">시작 코스 열기</button><button type="button" data-act="openSetupWizard" class="ui-btn">우리 반 정보 넣기</button></div>
                    </section>`;
        }
        function getActiveSituationRun() {
            const candidates = SITUATIONS.map(sit => {
                const pr = situationProgress(sit);
                if (!pr || pr.done <= 0 || pr.done >= pr.total) return null;
                const ts = Date.parse(pr.run.updatedAt || pr.run.startedAt || '') || 0;
                return { sit, pr, ts };
            }).filter(Boolean).sort((a, b) => b.ts - a.ts);
            return candidates[0] || null;
        }

        function updateHomeSituationResume() {
            const button = document.getElementById('home-resume-situation');
            if (!button) return;
            const active = getActiveSituationRun();
            button.hidden = !active;
            if (!active) return;
            button.dataset.publicId = active.sit.publicId;
            button.querySelector('[data-situation-title]').textContent = active.sit.title;
            button.querySelector('[data-situation-progress]').textContent = `${active.pr.done}/${active.pr.total}`;
        }

        function reloadToHome() { window.location.hash = ''; window.location.reload(); }
        function dismissBackupNudge() { saveSetting('backupNudgeAt', ymd(new Date())); router.render(); }
        // 홈 분야별 바로가기 그림 (선 그림, 장식)
        const homeIcon = d => `<svg aria-hidden="true" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
        const homeTiles = () => [
            { title: '상황 가이드', sub: `상황 ${SITUATIONS.length}가지의 대응 순서`, attr: 'data-nav="situations"', d: 'M14 4.5L25 23.5H3zM14 11.5v5.5M14 20.2v.1' },
            { title: '교직 용어', sub: `용어 ${DATA_META.curated}개의 뜻과 근거`, attr: 'data-nav="search"', d: 'M6 4.5h16v19H6zM10.5 10h7M10.5 14h7M10.5 18h4' },
            { title: '교사의 1년', sub: '달마다 챙길 업무 일정', attr: 'data-nav="year"', d: 'M4.5 7h19v16.5h-19zM4.5 12.5h19M9.5 4v5M18.5 4v5' },
            { title: '학급 도구', sub: '타이머, 발표자 뽑기, 자리 배치', attr: 'data-nav="tools-class"', d: 'M3.5 5.5h21v14h-21zM10 24h8M14 19.5V24', wide: true }, // 휴대폰에서는 아래 메뉴에 있어 숨김
            { title: '기록과 문서', sub: '생기부, 상담 기록, 문서 양식', attr: 'data-act="openHomeSheet" data-arg="records"', d: 'M5 23.5l1.2-5.2L18.8 5.7l4 4L10.2 22.3zM16 8.5l4 4' }
        ];
        // 목록 창: 홈에 늘어놓지 않고 눌렀을 때만 보여 주는 바로가기 묶음 (기록과 문서 / 이달의 브리핑 / 내 고정핀 / 처음 세팅)
        function homeSheet(kind) {
            const month = new Date().getMonth() + 1;
            if (kind === 'monthly') {
                const feature = featuredSituation();
                return { title: `${month}월 브리핑`, help: '이달에 챙길 업무와 관련 화면이에요.', items: [
                    ...(feature ? [{ title: feature.title, sub: feature.summary || '상황별 처리 순서', action: 'openFeaturedSituation()' }] : []),
                    ...(MONTHLY_BRIEFING[month] || []),
                    ...(YEAR_TASKS[month] || []).slice(0, 3).map(t => ({ title: t.title, sub: `${month}월 연간 업무`, action: "router.navigate('year')" }))
                ] };
            }
            if (kind === 'pins') return { title: '내 고정핀', help: '용어 창 위쪽의 핀을 누르면 여기에 모여요.', empty: '아직 고정한 용어가 없어요.', items: getPinnedTermIds().map(id => DB.find(d => d.id === id)).filter(Boolean).map(t => ({ title: t.keyword, sub: t.simple, action: `openDetail(${t.id})` })) };
            if (kind === 'first') {
                const s = getSettings(), n = parseNameList(Storage.get('class_names', '')).length;
                return { title: '처음 준비할 것', help: '첫 주에 넣어 두면 편한 것들이에요.', items: [
                    { title: '우리 반 정보·명단', sub: (s.schoolName || s.className || s.teacherName) && n ? `입력 완료 · ${n}명` : '서식 자동 입력의 출발점', action: 'openSetupWizard()' },
                    { title: '시간표 넣기', sub: '지금 몇 교시인지, 종 알림', action: "router.navigate('timetable')" },
                    { title: '문서 양식', sub: '가정통신문·품의서 20종', action: "router.navigate('tools-doc')" },
                    { title: '상담 기록장', sub: '학부모 상담 기록과 일정', action: "router.navigate('counsel')" }
                ] };
            }
            return { title: '기록과 문서', help: '기록은 이 기기에만 저장돼요.', items: [
                { title: '생기부 문장 도우미', sub: '글자 수 계산, 기재 금지어 점검', action: "router.navigate('tools-record')" },
                { title: '상담 기록장', sub: '상담주간 일정표와 상담 기록', action: "router.navigate('counsel')" },
                { title: '문서 양식', sub: '가정통신문·품의서·알림장 20종', action: "router.navigate('tools-doc')" },
                { title: '출결 증빙 체크', sub: '결석계·체험학습 보고서 받을 것', action: "router.navigate('attendance')" },
                { title: '업무 체크리스트', sub: '동학년과 함께 쓰는 점검표', action: "router.navigate('tools-board')" }
            ] };
        }
        function openSheet(title, help, bodyHTML) {
            const m = document.getElementById('setup-wizard-modal'), c = document.getElementById('setup-wizard-content'); if (!m || !c) return;
            if (isModalOpen()) closeModal(true);
            c.innerHTML = `
                <div class="home-sheet">
                    <div class="home-sheet-head"><h3 id="setup-wizard-title">${escapeHTML(title)}</h3><button type="button" class="ui-btn" data-act="closeSetupWizard" aria-label="닫기">닫기</button></div>
                    <p class="editorial-help">${escapeHTML(help)}</p>
                    ${bodyHTML}
                </div>`;
            m.classList.remove('hidden'); c.scrollTop = 0;
        }
        function openHomeSheet(kind) {
            const sheet = homeSheet(kind);
            openSheet(sheet.title, sheet.help, sheet.items.length
                ? `<div class="home-rows">${sheet.items.map(it => `<button type="button" class="home-sheet-row" data-on-click="closeSetupWizard(); ${it.action}"><b>${escapeHTML(it.title)}</b><span>${escapeHTML(it.sub)}</span></button>`).join('')}</div>`
                : `<p class="home-empty">${escapeHTML(sheet.empty)}</p>`);
        }
        // 곧 바뀌는 법령 (data/law-status.json upcoming): 시행일이 지나면 저절로 빠짐
        const upcomingLaws = (now = new Date()) => LAW_STATUS.upcoming.filter(u => u && u.title && u.date > ymd(now)).sort((a, b) => a.date.localeCompare(b.date));
        const dotDate = s => { const d = parseYMD(s); return isNaN(d) ? '' : `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`; };
        const lawName = u => `${u.short || u.law} 제${String(u.article).replace(/^(\d+)(의\d+)?$/, '$1조$2')}`;
        function openLawItem(id) {
            closeSetupWizard();
            if (id.startsWith('term:')) openDetail(Number(id.slice(5))); else router.navigate('situations', id);
        }
        function openUpcomingLaws() {
            const link = id => {
                const [kind, key] = id.split(':');
                const t = kind === 'term' ? DB.find(d => d.id === Number(key)) : SITUATIONS.find(s => s.publicId === id); if (!t) return '';
                return `<button type="button" class="ui-chip" data-law-item="${escapeHTML(id)}" data-act="openLawItem" data-arg-key="lawItem">${escapeHTML(t.keyword || t.title)}</button>`;
            };
            openSheet('곧 바뀌는 법령', '이 앱이 근거로 쓰는 법령 가운데 시행일이 정해진 것이에요. 시행되면 관련 내용을 다시 확인해 고쳐요.', `<div class="home-rows">${upcomingLaws().map(u => `<section class="home-law"><h4>${escapeHTML(u.title)}</h4><p class="home-law-when">${escapeHTML(lawName(u))}, ${dotDate(u.date)} 시행</p><p>${escapeHTML(u.text)}</p><div>${u.items.map(link).join('')}</div></section>`).join('')}</div>`);
        }
        // 우리 반 정보를 넣은 선생님: 학교·지금 교시·다음 일정을 한 줄로
        function homeStatusHTML(s) {
            if (!(s.schoolName || s.className || s.teacherName)) return '';
            const st = getNowStatus(), ev = nextSchoolEvent(), office = currentOffice();
            const n = parseNameList(Storage.get('class_names', '')).length;
            return `
                    <section class="home-status" aria-label="우리 반">
                        <button type="button" data-act="openSetupWizard"><b>${escapeHTML([s.schoolName, s.className].filter(Boolean).join(' ') || `${s.teacherName} 선생님`)}</b>${n ? ` ${n}명` : ''}</button>
                        <button type="button" data-nav="timetable"><span class="now-status-title">${escapeHTML(st.title)}</span> <span class="now-status-sub">${escapeHTML(st.sub)}</span></button>
                        <button type="button" data-nav="mybox" data-nav-param="calendar">${ev ? `${escapeHTML(ev.label)} ${ev.days === 0 ? '오늘' : `D-${ev.days}`}` : '학사일정 넣기'}</button>
                        ${office ? `<a href="${escapeHTML(office.url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(office.name)} ↗</a>` : ''}
                    </section>`;
        }
        function renderHome(container) {
            const s = getSettings(), laws = upcomingLaws();
            container.innerHTML = `
                <div class="editorial-home animate-fade-in">
                    <section class="home-hero" aria-label="교직 업무 검색">
                        <div class="home-in">
                            <h2>필요한 근거는 빠르게, <span>오늘 할 일은 분명하게</span></h2>
                            <div class="home-find">
                                <form class="editorial-search" data-on-submit="event.preventDefault(); triggerHomeSearch()">
                                    <label for="home-search-input" class="sr-only">교직 업무 검색</label>
                                    <input type="search" id="home-search-input" enterkeyhint="search" placeholder="예: 학생이 다쳤어요" autocomplete="off">
                                    <button type="submit">검색</button>
                                </form>
                                <button type="button" id="home-resume-situation" data-act="openSituationRun" data-arg-key="publicId" class="editorial-home-resume" hidden>
                                    <span><b>이어서 처리하기</b> · <span data-situation-title></span></span>
                                    <span data-situation-progress></span>
                                </button>
                                <button type="button" id="home-sos" class="home-sos" data-act="openSosModal">긴급 상황 SOS</button>
                            </div>
                            <div class="home-hero-foot">
                                <div role="group" aria-label="자주 찾는 주제">${['관외 전보', '학교폭력', '품의', '출석인정결석', '생기부'].map(kw => `<button type="button" data-kw="${escapeHTML(kw)}" data-on-click="router.navigate('search', this.dataset.kw)">${escapeHTML(kw)}</button>`).join('')}</div>
                                ${LAW_STATUS.articles && LAW_STATUS.checkedAt ? `<p>근거 법령 조문 ${LAW_STATUS.articles}곳 확인, ${dotDate(LAW_STATUS.checkedAt)}</p>` : ''}
                            </div>
                        </div>
                    </section>
                    <div class="home-in">
                        ${yearPrepCardHTML() || backupNudgeHTML(s)}
                        ${onboardHTML(s)}
                        ${homeStatusHTML(s)}
                        <nav class="home-tiles" aria-label="분야별 바로가기">${homeTiles().map(t => `<button type="button" ${t.attr}${t.wide ? ' class="home-tile-wide"' : ''}>${homeIcon(t.d)}<b>${t.title}</b><span>${t.sub}</span></button>`).join('')}</nav>
                        <div class="home-cols">
                            <section aria-label="이번 주 할 일">
                                <div class="home-head"><h3>이번 주 할 일</h3><button type="button" data-nav="year">모두 보기</button></div>
${weeklyAgendaHTML()}
                            </section>
                            ${laws.length ? `<section aria-label="곧 바뀌는 법령">
                                <div class="home-head"><h3>곧 바뀌는 법령</h3><button type="button" data-act="openUpcomingLaws">모두 보기</button></div>
                                <div class="home-rows">${laws.slice(0, 3).map(u => `<button type="button" class="home-row" data-act="openUpcomingLaws"><span>${escapeHTML(u.title)}</span><small>${dotDate(u.date)}</small></button>`).join('')}</div>
                                ${recentChangesHomeHTML()}
                            </section>` : recentChangesHomeHTML()}
                        </div>
                    </div>
                </div>
            ` + FOOTER_HTML;
            updateHomeSituationResume();
            startClock();
        }

        // 앱을 연 횟수 (첫 방문 안내용 편의 값, 브라우저 탭을 새로 열 때마다 1 증가)
        function homeVisitCount() {
            try {
                let n = Number(localStorage.getItem('gb1000_home_visits')) || 0;
                if (!sessionStorage.getItem('gb1000_home_counted')) { n += 1; localStorage.setItem('gb1000_home_visits', String(n)); sessionStorage.setItem('gb1000_home_counted', '1'); }
                return n;
            } catch (_) { return 1; }
        }
        // '이달의 브리핑' 첫 줄: 이 달에 자주 생기는 상황 (제목 일부로 찾음, 없으면 첫 상황)
        const MONTH_SITUATION = { 1: '생활기록부', 2: '생활기록부', 3: '통합학급', 4: '체험학습', 5: '체험학습', 6: '감염병', 7: '알레르기', 8: '복직', 9: '체험학습', 10: '체험학습', 11: '감염병', 12: '생활기록부' };
        function featuredSituation(now = new Date()) {
            const word = MONTH_SITUATION[now.getMonth() + 1];
            return SITUATIONS.find(item => word && item.title.includes(word)) || SITUATIONS.find(item => item.title.includes('체험학습')) || SITUATIONS[0];
        }
        function openFeaturedSituation() {
            const feature = featuredSituation();
            if (!feature) return router.navigate('situations');
            router.navigate('situations', feature.publicId);
        }

        function triggerHomeSearch() {
            const input = document.getElementById('home-search-input');
            if (input && input.value.trim()) router.navigate('search', input.value.trim());
            else router.navigate('search');
        }

