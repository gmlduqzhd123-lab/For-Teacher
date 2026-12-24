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
            return { view: params.get('view') || 'home', param };
        }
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
                if (window.location.hash !== h) window.location.hash = h; // hashchange에서는 상태가 같으므로 재렌더링 생략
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
                     const navGroup = { start: 'quiz', navigator: 'situations', map: 'search', 'tools-board': 'tools-class', 'tools-doc': 'tools-class', career: 'year', timetable: 'tools-class', 'tools-record': 'tools-class', counsel: 'tools-class', attendance: 'tools-class', card: 'quiz', 'tools-edutech': 'quiz' };
                     const mobGroup = { home: 'home', search: 'search', navigator: 'situations', map: 'search', situations: 'situations', 'tools-class': 'tools-class', timetable: 'tools-class', 'tools-record': 'tools-class', counsel: 'tools-class', attendance: 'tools-class', 'tools-doc': 'tools-class', 'tools-board': 'tools-class', year: 'menu', career: 'menu', quiz: 'menu', card: 'menu', 'tools-edutech': 'menu', mybox: 'menu', start: 'menu' };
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
                        case 'map': renderMap(viewContainer); break;
                        case 'year': renderYear(viewContainer); break;
                        case 'career': renderCareer(viewContainer); break;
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

        let homeDockTab = null; // 처음엔 고른 역할에 맞춘 탭, 이후엔 마지막으로 누른 탭
        function switchHomeDock(tab) { homeDockTab = tab; renderHome(document.getElementById('app-view')); }
        // 첫 방문 역할 선택: 고르면 홈 도구 탭·시작 코스를 맞추고 3단계 사용법을 보여 줌 (settings.role, settings.onboarded)
        const ONBOARD_ROLES = [
            { id: 'newbie', label: '신규 교사', dock: 'first' },
            { id: 'homeroom', label: '담임', dock: 'class' },
            { id: 'transfer', label: '새 학교 전입', dock: 'monthly' },
            { id: 'manager', label: '부장·업무담당', dock: 'admin' }
        ];
        function chooseOnboardRole(id) {
            const role = ONBOARD_ROLES.find(r => r.id === id); if (!role) return;
            const st = startCourseState(); st.active = id; Storage.set('start_courses', st);
            const cur = getSettings(); Storage.set('settings', { ...cur, role: id });
            homeDockTab = role.dock;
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
                    <section id="home-backup-nudge" class="mt-5 p-4 rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-900/20 flex flex-wrap items-center justify-between gap-3" aria-label="백업 알림">
                        <p class="text-sm font-bold text-amber-900 dark:text-amber-100"><i class="fa-solid fa-shield-halved mr-1" aria-hidden="true"></i>${since === Infinity ? '아직 백업한 적이 없어요.' : `백업한 지 ${since}일 지났어요.`} <span class="font-semibold">기록은 이 기기에만 있어요.</span></p>
                        <div class="flex gap-2"><button type="button" data-nav="mybox" data-nav-param="backup" class="min-h-[40px] px-4 rounded-xl bg-amber-800 text-white text-xs font-bold">백업하러 가기</button><button type="button" data-on-click="dismissBackupNudge()" class="min-h-[40px] px-3 rounded-xl text-xs font-bold text-amber-900 dark:text-amber-100 underline">다음에</button></div>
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
                        : plan.finished ? '<p class="text-sm font-bold text-slate-800 dark:text-slate-100">🎉 30일 코스를 모두 마쳤어요!</p>'
                        : today ? `<button type="button" data-on-click="openNewbieItem(${today.idx})" class="w-full min-h-[52px] text-left px-4 py-3 rounded-xl bg-white dark:bg-slate-800 border-2 border-blue-500 flex items-center gap-3"><span class="text-xs font-bold text-blue-700 dark:text-blue-300 shrink-0">${plan.dayNo}일째 · 오늘 할 것</span><span class="min-w-0 flex-1"><b class="block text-base text-slate-900 dark:text-white">${escapeHTML(today.info.title)}</b><span class="block text-xs text-slate-600 dark:text-slate-300">${escapeHTML(today.why || '')}</span></span><span aria-hidden="true">→</span></button>`
                        : `<p class="text-sm text-slate-700 dark:text-slate-200">오늘 할 것은 다 했어요.${plan.next ? ` 다음: <b>${escapeHTML(plan.next.info.title)}</b> (${plan.next.day}일째)` : ''}</p>`}`;
            return `
                    <section id="home-newbie" class="mt-5 p-4 rounded-2xl border border-blue-200 dark:border-slate-600 bg-blue-50/70 dark:bg-slate-800 space-y-3" aria-label="신규 교사 안내">
                        <div class="flex items-start justify-between gap-2"><h3 class="text-base font-extrabold text-slate-900 dark:text-white">🌱 신규 선생님 첫 30일</h3><button type="button" data-on-click="saveSetting('newbieCardOff', '1'); saveSetting('onboarded', '1'); router.render()" class="min-h-[40px] -mt-2 px-1 shrink-0 text-xs font-bold text-slate-600 dark:text-slate-300 underline">그만 보기</button></div>
                        ${body}
                        <div class="flex flex-wrap gap-2"><button type="button" data-nav="start" data-nav-param="newbie" class="min-h-[40px] px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-sm font-bold text-slate-800 dark:text-slate-100">전체 코스 보기</button>${getSettings().schoolName ? '' : '<button type="button" data-act="openSetupWizard" class="min-h-[40px] px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-sm font-bold text-slate-800 dark:text-slate-100">우리 반 정보 넣기</button>'}</div>
                        <div><p class="text-sm font-bold text-slate-800 dark:text-slate-100 mb-1.5">교무실에서 자주 듣는 줄임말 <span class="font-normal text-xs text-slate-600 dark:text-slate-300">누르면 바로 풀이</span></p>${abbrChipsHTML()}</div>
                    </section>`;
        }
        function onboardHTML(s) {
            if (s.role === 'newbie' && !s.newbieCardOff) return newbieCardHTML(s);
            if (s.onboarded) return '';
            const role = ONBOARD_ROLES.find(r => r.id === s.role);
            const course = role && START_COURSES.find(c => c.id === role.id);
            return `
                    <section id="home-onboard" class="mt-5 p-4 rounded-2xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-900/20 space-y-3" aria-label="처음 쓰는 분 안내">
                        ${role ? `
                        <div class="flex items-start justify-between gap-2"><h3 class="text-sm font-extrabold text-slate-900 dark:text-white">${escapeHTML(role.label)} 선생님께 맞췄어요</h3><button type="button" data-act="dismissOnboard" class="min-h-[40px] -mt-2 px-1 shrink-0 text-xs font-bold text-slate-600 dark:text-slate-300 underline">다 봤어요</button></div>
                        <ol class="grid gap-2 sm:grid-cols-3 text-xs text-slate-700 dark:text-slate-200">
                            <li class="p-3 rounded-xl bg-white dark:bg-slate-800"><b class="block text-slate-900 dark:text-white mb-0.5">① 일상어로 검색</b>"학생이 다쳤어요", "물건 살 때"처럼 물어보세요.</li>
                            <li class="p-3 rounded-xl bg-white dark:bg-slate-800"><b class="block text-slate-900 dark:text-white mb-0.5">② 이번 주 할 일 체크</b>이 달 업무와 마감이 홈에 모여요.</li>
                            <li class="p-3 rounded-xl bg-white dark:bg-slate-800"><b class="block text-slate-900 dark:text-white mb-0.5">③ 시작 코스 따라가기</b>${course ? `'${escapeHTML(course.label)}' 코스를 골라 두었어요.` : '역할별 코스를 순서대로 열어 보세요.'}</li>
                        </ol>
                        <div class="flex flex-wrap gap-2"><button type="button" data-on-click="router.navigate('start', '${role.id}')" class="min-h-[40px] px-4 rounded-xl bg-blue-700 text-white text-xs font-bold">시작 코스 열기</button><button type="button" data-act="openSetupWizard" class="min-h-[40px] px-4 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold">우리 반 정보 넣기</button></div>` : `
                        <div class="flex items-start justify-between gap-2"><h3 class="text-sm font-extrabold text-slate-900 dark:text-white">처음 오셨나요? 지금 상황을 골라 주세요</h3><button type="button" data-act="dismissOnboard" class="min-h-[40px] -mt-2 px-1 shrink-0 text-xs font-bold text-slate-600 dark:text-slate-300 underline">괜찮아요</button></div>
                        <div class="flex flex-wrap gap-2">${ONBOARD_ROLES.map(r => `<button type="button" data-on-click="chooseOnboardRole('${r.id}')" class="min-h-[40px] px-4 rounded-full bg-white dark:bg-slate-800 border border-blue-200 dark:border-blue-800 text-sm font-bold text-blue-800 dark:text-blue-200">${r.label}</button>`).join('')}</div>
                        <p class="text-[11px] text-slate-600 dark:text-slate-300">고르면 홈 도구와 시작 코스를 맞춰 드려요. 나중에 역할별 시작 코스에서 바꿀 수 있어요.</p>`}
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
        function renderHome(container) {
            const month = new Date().getMonth() + 1;
            const monthlyTasks = YEAR_TASKS[month] || [];
            const feature = featuredSituation();
            const s = getSettings();
            const office = currentOffice();
            const studentCount = parseNameList(Storage.get('class_names', '')).length;
            const hasSetup = !!(s.schoolName || s.className || s.teacherName);
            const nowSt = getNowStatus();

            const classDockItems = [
                { icon: 'fa-stopwatch text-blue-600', title: '스마트 타이머', sub: '전자칠판 전체화면', action: "openPresent('timer')" },
                { icon: 'fa-wand-magic-sparkles text-rose-600', title: '발표자 랜덤 뽑기', sub: Vault.namesLocked() ? '명단이 잠겨 있어요' : studentCount ? `명단 ${studentCount}명 연동` : '학급 명단을 넣으면 바로 연동', action: "openPresent('pick')" },
                { icon: 'fa-chair text-emerald-600', title: '자리 배치기', sub: '짝·앞자리·분리 조건', action: "router.navigate('tools-class')" },
                { icon: 'fa-table-columns text-amber-600', title: '오늘 우리 반', sub: '시간표·타이머·안내 한 화면', action: "openPresent('today')" },
                { icon: 'fa-bell text-indigo-600', title: '시간표·종 알림', sub: `${nowSt.title}`, action: "router.navigate('timetable')" }
            ];
            const adminDockItems = [
                { icon: 'fa-file-signature text-blue-600', title: '문서 양식', sub: '실전 양식 20종 자동완성', action: "router.navigate('tools-doc')" },
                { icon: 'fa-pen-nib text-purple-600', title: '생기부 문장 도우미', sub: '금지어 점검 · 엑셀 저장', action: "router.navigate('tools-record')" },
                { icon: 'fa-comments text-emerald-600', title: '상담 기록장', sub: '상담주간 일정표 · 암호화', action: "router.navigate('counsel')" },
                { icon: 'fa-triangle-exclamation text-amber-600', title: '상황 가이드', sub: '돌발 상황별 대처 순서', action: "router.navigate('situations')" },
                { icon: 'fa-list-check text-teal-600', title: '업무 체크리스트', sub: '동학년 체크리스트 공유', action: "router.navigate('tools-board')" }
            ];
            const firstDockItems = [
                { icon: 'fa-school text-emerald-600', title: '우리 반 정보·명단', sub: hasSetup && studentCount ? `입력 완료 · ${studentCount}명` : '서식 자동 입력의 출발점', action: 'openSetupWizard()' },
                { icon: 'fa-bell text-indigo-600', title: '시간표 넣기', sub: '지금 몇 교시인지·종 알림', action: "router.navigate('timetable')" },
                { icon: 'fa-file-signature text-blue-600', title: '문서 양식', sub: '가정통신문·품의서 20종', action: "router.navigate('tools-doc')" },
                { icon: 'fa-triangle-exclamation text-amber-600', title: '상황 가이드', sub: '처음 겪는 일 15가지', action: "router.navigate('situations')" },
                { icon: 'fa-comments text-emerald-600', title: '상담 기록장', sub: '학부모 상담 기록·일정', action: "router.navigate('counsel')" }
            ];
            const monthlyBriefItems = [
                ...(MONTHLY_BRIEFING[month] || []),
                ...monthlyTasks.slice(0, 3).map(t => ({ icon: 'fa-calendar-day text-emerald-600', title: t.title, sub: `${month}월 연간 주요 학사·행정 일정`, action: "router.navigate('year')" }))
            ].slice(0, 5);
            const pinnedIds = getPinnedTermIds();
            const pinnedDockItems = pinnedIds.map(id => {
                const t = DB.find(d => d.id === id);
                return t ? { icon: 'fa-thumbtack text-amber-500', title: t.keyword, sub: t.simple, action: `openDetail(${t.id})` } : null;
            }).filter(Boolean).slice(0, 5);
            if (!homeDockTab) homeDockTab = (ONBOARD_ROLES.find(r => r.id === s.role) || {}).dock || 'class';
            if (homeDockTab === 'first' && s.role !== 'newbie') homeDockTab = 'class';
            const dockItems = homeDockTab === 'first' ? firstDockItems : homeDockTab === 'class' ? classDockItems : homeDockTab === 'admin' ? adminDockItems : homeDockTab === 'monthly' ? monthlyBriefItems : pinnedDockItems;
            const dockCaption = homeDockTab === 'first'
                ? '신규 선생님이 첫 주에 세팅해 두면 편한 것'
                : homeDockTab === 'class'
                ? '전자칠판·TV에 바로 띄우는 수업 진행 도구'
                : homeDockTab === 'admin'
                ? '기안문·생기부·상담·체크리스트 실무 도구'
                : homeDockTab === 'monthly'
                ? `${month}월에 꼭 챙겨야 할 핵심 실무 & 양식 바로가기`
                : '자주 찾는 용어를 상세창에서 📌 핀으로 고정해 두세요';
            const shortcuts = [
                ['tools-doc', '문서 양식', '기안문과 알림장을 작성해 복사·인쇄'],
                ['tools-record', '생기부 문장 도우미', '바이트 계산 · 기재금지 점검'],
                ['counsel', '상담 기록장', '상담주간 시간표 자동 배정'],
                ['mybox', '나의 교직함 · 백업', '즐겨찾기와 통합 암호화 백업'],
                ...(!hasSetup ? [['start', '역할별 시작 코스', '처음 맡은 역할에 맞춰 둘러보기']] : [])
            ];
            // 두 번째 방문부터 휴대폰 홈: 큰 문구를 줄임
            const returning = homeVisitCount() >= 2;
            const agendaFirst = narrowScreen(); // 휴대폰: '이번 주 할 일'을 도구 칸보다 먼저
            const agendaSection = `<section aria-label="이번 주 할 일"${agendaFirst ? ' class="home-agenda-first"' : ''}>
                            <div class="editorial-section-head"><h3>이번 주 할 일</h3><button type="button" data-nav="year">교사의 1년 →</button></div>
${weeklyAgendaHTML()}
                        </section>`;
            container.innerHTML = `
                <div class="editorial-home animate-fade-in">
                    <section class="editorial-hero${returning ? ' is-returning' : ''}" aria-label="교직 업무 검색">
                        <div>
                            <h2>필요한 근거는 빠르게,<br><em>오늘 할 일은 분명하게</em></h2>
                        </div>
                        <div class="editorial-home-find">
                            <form class="editorial-search" data-on-submit="event.preventDefault(); triggerHomeSearch()">
                                <label for="home-search-input" class="sr-only">교직 업무 검색</label>
                                <input type="search" id="home-search-input" enterkeyhint="search" placeholder="예: 학생이 다쳤어요" autocomplete="off">
                                <button type="submit">검색</button>
                            </form>
                            <button type="button" id="home-resume-situation" data-act="openSituationRun" data-arg-key="publicId" class="editorial-home-resume" hidden>
                                <span><b>이어서 처리하기</b> · <span data-situation-title></span></span>
                                <span data-situation-progress></span>
                            </button>
                            <div class="editorial-home-actions">
                                <button type="button" id="home-sos" class="editorial-action editorial-sos" data-act="openSosModal">긴급 상황 SOS</button>
                                <button type="button" class="editorial-action" data-nav="navigator">업무 순서</button>
                                <button type="button" class="editorial-action" data-nav="tools-doc">문서 양식</button>
                            </div>
                            <div class="flex flex-wrap items-center gap-x-3 gap-y-1 editorial-home-helpers">
                                <button type="button" data-act="openCommandPalette" class="font-bold hover:underline">빠른 이동 <kbd class="kbd-hint px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-mono text-[11px]">Ctrl+K</kbd></button>
                                <button type="button" data-act="startVoiceSearch" data-arg="home-search-input" class="font-bold hover:underline"><i class="fa-solid fa-microphone mr-1" aria-hidden="true"></i>음성 검색</button>
                                <button type="button" data-act="openCalcModal" class="font-bold hover:underline">출석·병가 계산기</button>
                            </div>
                        </div>
                    </section>
                    ${yearPrepCardHTML() || backupNudgeHTML(s)}
                    ${onboardHTML(s)}
                    ${agendaFirst ? agendaSection : ''}

                    ${hasSetup ? `<div class="mt-6 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white/90 dark:bg-slate-800/90 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
                            <div class="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                                <span class="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300"><i class="fa-solid fa-school mr-1"></i>${escapeHTML(s.schoolName || '학교 미설정')} ${escapeHTML(s.className || '')} ${escapeHTML(s.teacherName ? s.teacherName + ' 선생님' : '')}</span>
                                <span class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">학생 ${studentCount}명</span>
                                <button type="button" data-nav="timetable" class="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300"><i class="fa-regular fa-clock mr-1"></i><span class="now-status-title">${escapeHTML(nowSt.title)}</span> · <span class="now-status-sub">${escapeHTML(nowSt.sub)}</span></button>
                                ${office ? `<a href="${escapeHTML(office.url)}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 hover:underline">${escapeHTML(office.name)} ↗</a>` : ''}
                                ${(() => { const ev = nextSchoolEvent(); return ev ? `<button type="button" data-nav="mybox" data-nav-param="calendar" class="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300" title="우리 학교 학사일정"><i class="fa-regular fa-calendar mr-1"></i>${escapeHTML(ev.label)} ${ev.days === 0 ? '오늘' : `D-${ev.days}`}</button>` : `<button type="button" data-nav="mybox" data-nav-param="calendar" class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600"><i class="fa-regular fa-calendar mr-1"></i>학사일정 입력하고 방학 D-day 보기</button>`; })()}
                            </div>
                            <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button type="button" data-act="openSetupWizard" class="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200"><i class="fa-solid fa-sliders mr-1"></i>학급 설정</button>
                                <button type="button" data-act="openGuideModal" class="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200" aria-label="30초 사용법 안내">❓ 사용법</button>
                            </div>
                    </div>` : ''}

                    <!-- 빠른 실행 도구 (교실 수업 도구 | 행정 칼퇴 도구 | 이달의 브리핑 | 내 고정핀) -->
                    <section class="mt-6 p-5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shadow-sm space-y-4" aria-label="빠른 실행 도구">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div class="flex flex-wrap items-center gap-1.5">
                                ${s.role === 'newbie' ? `<button type="button" data-act="switchHomeDock" data-arg="first" class="min-h-[40px] px-3.5 rounded-xl text-sm font-extrabold transition ${homeDockTab === 'first' ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}"><i class="fa-solid fa-seedling mr-1" aria-hidden="true"></i>처음 세팅</button>` : ''}
                                <button type="button" data-act="switchHomeDock" data-arg="class" class="min-h-[40px] px-3.5 rounded-xl text-sm font-extrabold transition ${homeDockTab === 'class' ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}"><i class="fa-solid fa-chalkboard-user mr-1"></i>교실 수업 도구</button>
                                <button type="button" data-act="switchHomeDock" data-arg="admin" class="min-h-[40px] px-3.5 rounded-xl text-sm font-extrabold transition ${homeDockTab === 'admin' ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}"><i class="fa-solid fa-briefcase mr-1"></i>행정 · 기록 도구</button>
                                <button type="button" data-act="switchHomeDock" data-arg="monthly" class="min-h-[40px] px-3.5 rounded-xl text-sm font-extrabold transition ${homeDockTab === 'monthly' ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}"><i class="fa-regular fa-calendar-check mr-1"></i>${month}월 브리핑</button>
                                <button type="button" data-act="switchHomeDock" data-arg="pins" class="min-h-[40px] px-3.5 rounded-xl text-sm font-extrabold transition ${homeDockTab === 'pins' ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}"><i class="fa-solid fa-thumbtack mr-1"></i>내 고정핀 (${pinnedDockItems.length})</button>
                            </div>
                            <span class="editorial-help">${escapeHTML(dockCaption)}</span>
                        </div>
                        ${dockItems.length ? `
                        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                            ${dockItems.map((item, idx) => `
                                <button type="button" data-on-click="${item.action}" class="${idx === 4 ? 'col-span-2 sm:col-span-1 ' : ''}p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 hover:bg-blue-50/70 dark:hover:bg-slate-700/80 border border-slate-200/80 dark:border-slate-700 text-left transition group">
                                    <div class="text-base mb-1.5"><i class="fa-solid ${item.icon}"></i></div>
                                    <strong class="block text-xs font-extrabold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate">${escapeHTML(item.title)}</strong>
                                    <small class="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">${escapeHTML(item.sub)}</small>
                                </button>
                            `).join('')}
                        </div>` : `<div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 text-center text-xs text-slate-500">고정된 교직어가 없습니다. 자주 보는 용어 상세창 상단의 📌 핀 아이콘을 눌러 추가해 보세요.</div>`}
                    </section>

                    <div class="editorial-content-grid">
                        <section aria-label="오늘의 안내">
                            <div class="editorial-section-head"><h3>오늘의 안내</h3><button type="button" data-nav="situations">상황 가이드 전체 →</button></div>
                            <button type="button" class="editorial-story" data-act="openFeaturedSituation">
                                <small>${feature?.steps?.length ? `처리 순서 ${feature.steps.length}단계 · 체크리스트로 따라 하기` : '상황별 처리 순서 · 관련 양식 연결'}</small>
                                <strong>${escapeHTML(feature?.title || '상황별 안내')}</strong>
                                <span>${escapeHTML(feature?.summary || '기존 가이드에서 처리 단계와 확인할 사항을 살펴보세요.')} &nbsp; 읽어보기 →</span>
                            </button>
                            <div class="editorial-shortcuts">
                                ${shortcuts.map(([route, title, desc]) => `<button type="button" class="editorial-shortcut" data-on-click="router.navigate('${route}')"><strong>${title}</strong><small>${desc}</small></button>`).join('')}
                            </div>
                        </section>
                        ${agendaFirst ? '' : agendaSection}
                    </div>
                    ${recentChangesHomeHTML()}
                    <div class="editorial-recent"><span>자주 찾는 주제</span>${['관외 전보', '학교폭력', '품의', '안전사고', '출석인정결석', '생기부'].map(kw => `<button type="button" data-kw="${escapeHTML(kw)}" data-on-click="router.navigate('search', this.dataset.kw)">${escapeHTML(kw)}</button>`).join('')}</div>
                </div>
            ` + FOOTER_HTML;
            updateHomeSituationResume();
            startClock();
        }

        // 앱을 연 횟수 (이 기기 화면 배치용 편의 값, 브라우저 탭을 새로 열 때마다 1 증가)
        function homeVisitCount() {
            try {
                let n = Number(localStorage.getItem('gb1000_home_visits')) || 0;
                if (!sessionStorage.getItem('gb1000_home_counted')) { n += 1; localStorage.setItem('gb1000_home_visits', String(n)); sessionStorage.setItem('gb1000_home_counted', '1'); }
                return n;
            } catch (_) { return 1; }
        }
        // 홈 '오늘의 안내': 이 달에 자주 생기는 상황 (제목 일부로 찾음, 없으면 첫 상황)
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

        function renderHomeChecklistPreview(month) {
            const container = document.getElementById('home-checklist-preview');
            if (!container) return;
            const tasks = YEAR_TASKS[month] || YEAR_TASKS[3];
            const checkedState = getChecklist(month);
            container.innerHTML = tasks.slice(0, 4).map((task, idx) => `
                <li><label class="flex items-center gap-3 min-h-[44px] text-base cursor-pointer text-slate-800 dark:text-slate-200">
                    <input type="checkbox" ${checkedState[idx] ? 'checked' : ''} data-on-change="toggleHomeChecklist(${month}, ${idx})" class="w-5 h-5 shrink-0 rounded accent-blue-700 cursor-pointer">
                    <span class="truncate ${checkedState[idx] ? 'line-through text-slate-400 dark:text-slate-500' : ''}">${escapeHTML(task.title)}</span>
                </label></li>
            `).join('');
            // 체크 시 달성률도 즉시 갱신
            const done = tasks.filter((_, i) => checkedState[i]).length;
            const rate = tasks.length ? Math.round(done / tasks.length * 100) : 0;
            const rateEl = document.getElementById('home-completion-rate'); if (rateEl) rateEl.innerText = `${rate}%`;
            const barEl = document.getElementById('home-completion-bar'); if (barEl) barEl.style.width = `${rate}%`;
        }

        function toggleHomeChecklist(month, idx) {
            const state = getChecklist(month);
            state[idx] = !state[idx]; setChecklist(month, state); renderHomeChecklistPreview(month);
        }
