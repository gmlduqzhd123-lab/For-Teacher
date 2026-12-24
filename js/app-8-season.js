// 교직백서 1000 — 앱 동작 코드 8/8: 쉬는 날(방학·공휴일·재량휴업일) 판단 · 새 학년 준비
// 앞 파일(1~7)의 함수를 그대로 씀. 파일 맨 위에서 바로 실행하는 코드는 두지 않음

        // ====================================================
        // 1. 쉬는 날: 시간표·종 알림·오늘 우리 반이 함께 씀
        //    방학 = 나의 교직함 › 우리 학교 학사일정, 재량휴업일 등 = 우리 학교 팩 일정, 공휴일 = 아래 규칙으로 계산
        // ====================================================
        function daysBetween(a, b) { return Math.round((parseYMD(b) - parseYMD(a)) / 86400000); }
        // 끝 날짜(개학일)를 모르면 cap일까지만 방학으로 봄 (개학 뒤에도 종이 안 울리는 일을 막으려고)
        function schoolBreak(date = new Date()) {
            const c = schoolCalendar(), d = ymd(date);
            const v = k => c[k] && !isNaN(parseYMD(c[k])) ? c[k] : '';
            const within = (label, start, ends, cap) => {
                if (!start || d < start) return null;
                const end = ends.filter(x => x && x > start).sort()[0] || '';
                return (end ? d < end : d < addDays(start, cap)) ? { label, until: end } : null;
            };
            const winter = v('winterStart'), back = v('winterEnd'), last = v('yearEnd'), next = v('sem1Start');
            let ends = [back, next], cap = 28;
            // 겨울방학 뒤 개학일을 안 적었는데 종업식이 뒤에 있으면: 가까우면 종업식 날까지, 멀면 언제 개학했는지 몰라 28일까지만
            if (winter && !back && last > winter) ends = daysBetween(winter, last) <= 28 ? [last] : [];
            const summer = within('여름방학', v('summerStart'), [v('sem2Start')], 28);
            if (summer) return summer;
            if (last && d > last) { // 종업식 다음 날부터 새 학년 개학 전까지
                const y = Number(last.slice(0, 4)) + (Number(last.slice(5, 7)) >= 3 ? 1 : 0);
                const off = within('학년말 방학', addDays(last, 1), [next, `${y}-03-02`], 1);
                if (off) return off;
            }
            return within('겨울방학', winter, ends, cap);
        }
        // 법정 공휴일: 관공서의 공휴일에 관한 규정 제2·3조 (2026-05-11 시행: 노동절·제헌절 포함).
        // 설날·추석·부처님오신날은 브라우저의 음력 달력으로 계산. 선거일·임시공휴일은 미리 알 수 없어 우리 학교 팩에 적으면 반영
        const HOLIDAY_RULES = [
            { on: '01-01', name: '새해 첫날' },
            { on: '03-01', name: '3·1절', sub: true },
            { on: '05-01', name: '노동절', sub: true, from: 2026 },
            { on: '05-05', name: '어린이날', sub: true },
            { on: '06-06', name: '현충일' },
            { on: '07-17', name: '제헌절', sub: true, from: 2026 },
            { on: '08-15', name: '광복절', sub: true },
            { on: '10-03', name: '개천절', sub: true },
            { on: '10-09', name: '한글날', sub: true },
            { on: '12-25', name: '성탄절', sub: true }
        ];
        const holidayCache = {};
        function holidaysOf(year) {
            if (holidayCache[year]) return holidayCache[year];
            const days = {}, count = {}, rules = [];
            const add = (day, name) => { days[day] = days[day] ? `${days[day]}, ${name}` : name; count[day] = (count[day] || 0) + 1; };
            HOLIDAY_RULES.filter(r => !r.from || year >= r.from).forEach(r => { const day = `${year}-${r.on}`; add(day, r.name); if (r.sub) rules.push({ days: [day], saturday: true }); });
            try {
                const lunar = new Intl.DateTimeFormat('en-u-ca-dangi', { month: 'numeric', day: 'numeric' });
                if (lunar.resolvedOptions().calendar === 'dangi') {
                    for (let i = 0; i < 366; i++) {
                        const date = new Date(year, 0, 1 + i, 12); if (date.getFullYear() !== year) break;
                        const key = lunar.formatToParts(date).filter(x => x.type !== 'literal').map(x => x.value).join('/'), day = ymd(date);
                        if (key === '1/1' || key === '8/15') {
                            const name = key === '1/1' ? '설날' : '추석', three = [addDays(day, -1), day, addDays(day, 1)];
                            three.forEach(x => add(x, x === day ? name : `${name} 연휴`));
                            rules.push({ days: three, saturday: false });
                        } else if (key === '4/8') { add(day, '부처님오신날'); rules.push({ days: [day], saturday: true }); }
                    }
                }
            } catch (_) {}
            // 대체공휴일: 일요일(설·추석이 아니면 토요일도)과 겹치거나, 평일에 다른 공휴일과 겹치면 그 뒤 첫 평일.
            // 두 공휴일이 같은 평일에 겹치면 하루만 쉼 (2025년 5월 6일과 같은 방식)
            const settled = new Set();
            rules.sort((a, b) => a.days[a.days.length - 1].localeCompare(b.days[b.days.length - 1])).forEach(r => {
                const reasons = r.days.filter(day => { const w = parseYMD(day).getDay(); return w === 0 || (w === 6 ? r.saturday : count[day] > 1 && !settled.has(day)); });
                if (!reasons.length) return;
                r.days.filter(day => count[day] > 1).forEach(day => settled.add(day));
                let next = addDays(r.days[r.days.length - 1], 1);
                while (days[next] || [0, 6].includes(parseYMD(next).getDay())) next = addDays(next, 1);
                days[next] = '대체공휴일';
            });
            return (holidayCache[year] = days);
        }
        // 우리 학교 팩에 적은 쉬는 날: 재량휴업일·임시공휴일·선거일, 여러 날로 적은 방학
        function packDayOff(day) {
            const ev = getSchoolPack().events.find(e => e.date <= day && (e.end || e.date) >= day && (/휴업|임시\s*공휴일|대체\s*공휴일|선거일/.test(e.title) || (e.end && /방학(\s*기간)?$/.test(e.title.trim()))));
            return ev ? { label: ev.title, until: ev.end ? addDays(ev.end, 1) : '' } : null;
        }
        // 쉬는 날이면 { title, sub }, 등교일이면 null
        function schoolDayOff(date = new Date()) {
            const day = ymd(date), dow = date.getDay();
            const holiday = holidaysOf(date.getFullYear())[day], off = schoolBreak(date) || packDayOff(day);
            if (off) {
                const left = off.until ? daysBetween(day, off.until) : 0;
                return { title: off.label, sub: left > 0 ? `${Number(off.until.slice(5, 7))}월 ${Number(off.until.slice(8))}일부터 등교 · D-${left}` : (off.until === '' && schoolBreak(date) ? '학사일정에 개학일을 넣으면 남은 날이 보여요' : '오늘은 등교하지 않는 날이에요') };
            }
            if (holiday) return { title: holiday, sub: '오늘은 쉬는 날이에요' };
            if (dow === 0 || dow === 6) return { title: '주말', sub: '푹 쉬세요, 선생님!' };
            return null;
        }

        // ====================================================
        // 2. 새 학년 준비: 작년 반 자료를 백업하고 명단·시간표·학사일정·담당자를 차례로 바꿈
        //    settings.yearPrepDone = 마친 학년도, yearPrepSteps = 'backup,names,…', yearPrepLater = 다시 보여 줄 날
        // ====================================================
        // 준비할 학년도: 2월 15일부터 다음 학년도, 3월부터는 이번 학년도 (5월부터는 권하지 않음)
        function yearPrepTarget(now = new Date()) {
            const m = now.getMonth() + 1;
            return m === 2 && now.getDate() >= 15 ? now.getFullYear() : m >= 3 && m <= 4 ? now.getFullYear() : 0;
        }
        function hasClassData() {
            const s = getSettings();
            return !!(s.className || parseNameList(Storage.get('class_names', '')).length || Object.values(getTimetable().grid).some(row => row.some(Boolean)));
        }
        // 작년에 넣은 자료인지: 이 기기를 지난 학년도에도 썼을 때만 권함 (올해 처음 쓰는 선생님에게는 보이지 않음)
        function yearPrepNeeded(now = new Date()) {
            const target = yearPrepTarget(now), s = getSettings(); if (!target || !hasClassData()) return false;
            if (Number(s.yearPrepDone) >= target || (s.yearPrepLater && ymd(now) < s.yearPrepLater)) return false;
            return now.getMonth() + 1 === 2 ? true : Number(s.yearRolledFrom) === target - 1;
        }
        const YEAR_PREP_STEPS = [
            { id: 'backup', icon: 'fa-shield-halved', title: '작년 자료 백업하기', desc: '상담·출결·생기부 초안까지 암호화 파일로 받아 두세요. 아래에서 지운 자료는 백업 파일로만 되돌릴 수 있어요.', btn: '백업하러 가기', go: () => router.navigate('mybox', 'backup') },
            { id: 'names', icon: 'fa-users', title: '새 반 이름과 학생 명단', desc: '작년 명단·자리 배치·뽑기 기록을 지우고 새 명단을 넣어요.', btn: '작년 명단 지우고 새로 넣기', go: prepNames },
            { id: 'timetable', icon: 'fa-table-cells', title: '새 시간표', desc: '과목만 비워요. 교시 시간과 종 알림 설정은 그대로 둡니다.', btn: '과목 비우고 새로 넣기', go: prepTimetable },
            { id: 'calendar', icon: 'fa-calendar-days', title: '새 학사일정', desc: '개학·방학·종업식 날짜를 바꿔요. 방학에는 교시와 종 알림이 멈춥니다.', btn: '작년 날짜 지우고 새로 넣기', go: prepCalendar },
            { id: 'pack', icon: 'fa-people-roof', title: '우리 학교 업무 담당자', desc: '새 업무분장에 맞게 고치거나, 동료가 보낸 새 팩으로 바꿔요. 지난 일정은 함께 정리됩니다.', btn: '담당자 고치기', go: prepPack },
            { id: 'records', icon: 'fa-folder-open', title: '작년 학생 기록 정리', desc: '상담 기록과 출결 증빙은 자동으로 지우지 않아요. 백업한 뒤 필요 없는 학생의 기록은 직접 지우는 것을 권해요.', btn: '상담 기록장 열기', go: () => router.navigate('counsel') }
        ];
        function yearPrepDoneSteps() { return String(getSettings().yearPrepSteps || '').split(',').filter(Boolean); }
        function yearPrepCardHTML() {
            if (!yearPrepNeeded()) return '';
            const done = yearPrepDoneSteps().length, target = yearPrepTarget();
            return `
                    <section id="home-year-prep" class="mt-5 p-4 rounded-2xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50 dark:bg-indigo-900/20 flex flex-wrap items-center justify-between gap-3" aria-label="새 학년 준비">
                        <p class="text-sm font-bold text-indigo-900 dark:text-indigo-100"><i class="fa-solid fa-seedling mr-1" aria-hidden="true"></i>${target}학년도 준비 ${done ? `${done}/${YEAR_PREP_STEPS.length} 완료` : ''}<span class="block font-semibold">작년 반 이름·명단·시간표를 새 반으로 바꿔 주세요.</span></p>
                        <div class="flex gap-2"><button type="button" data-act="openYearPrep" class="min-h-[40px] px-4 rounded-xl bg-indigo-700 text-white text-xs font-bold">${done ? '이어서 하기' : '차례로 바꾸기'}</button><button type="button" data-act="laterYearPrep" class="min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200">일주일 뒤에</button></div>
                    </section>`;
        }
        function laterYearPrep() { const d = new Date(); d.setDate(d.getDate() + 7); saveSetting('yearPrepLater', ymd(d)); router.render(); }
        function openYearPrep() {
            const m = document.getElementById('setup-wizard-modal'); const c = document.getElementById('setup-wizard-content'); if (!m || !c) return;
            const done = yearPrepDoneSteps(), target = yearPrepTarget() || currentAcademicYear();
            c.innerHTML = `
                <div class="space-y-4">
                    <div class="flex items-start justify-between gap-3">
                        <div><h3 id="setup-wizard-title" class="text-xl font-black text-slate-900 dark:text-white">${target}학년도 준비</h3>
                        <p class="text-xs text-slate-600 dark:text-slate-300 mt-1">위에서부터 하나씩 바꿔요. 한 번에 다 하지 않아도 되고, 필요 없는 단계는 건너뛰어도 됩니다.</p></div>
                        <button type="button" data-act="closeSetupWizard" aria-label="닫기" class="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-200 flex items-center justify-center shrink-0"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <ol class="space-y-2">${YEAR_PREP_STEPS.map((x, i) => { const ok = done.includes(x.id); return `
                        <li class="p-3 rounded-2xl border ${ok ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-900/20' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800'}">
                            <div class="flex items-start gap-3">
                                <input type="checkbox" id="yp-${x.id}" ${ok ? 'checked' : ''} data-on-change="toggleYearPrepStep('${x.id}')" class="mt-1 w-5 h-5 shrink-0 accent-emerald-600 cursor-pointer">
                                <div class="flex-1 min-w-0"><label for="yp-${x.id}" class="block text-sm font-bold text-slate-900 dark:text-white cursor-pointer">${i + 1}. ${x.title}</label>
                                <p class="text-xs text-slate-600 dark:text-slate-300 mt-0.5">${x.desc}</p>
                                <button type="button" data-act="runYearPrepStep" data-arg="${x.id}" class="mt-2 min-h-[40px] px-3 rounded-xl text-xs font-bold ${ok ? 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200' : 'bg-indigo-700 text-white'}"><i class="fa-solid ${x.icon} mr-1" aria-hidden="true"></i>${x.btn}</button></div>
                            </div>
                        </li>`; }).join('')}</ol>
                    <div class="flex flex-wrap justify-end gap-2"><button type="button" data-act="closeSetupWizard" class="ui-btn">나중에 이어서</button><button type="button" data-act="finishYearPrep" class="ui-btn-primary">준비를 마쳤어요</button></div>
                </div>`;
            m.classList.remove('hidden');
        }
        function setYearPrepStep(id, on = true) {
            const set = new Set(yearPrepDoneSteps()); if (on) set.add(id); else set.delete(id);
            return saveSetting('yearPrepSteps', YEAR_PREP_STEPS.map(x => x.id).filter(x => set.has(x)).join(','));
        }
        function toggleYearPrepStep(id) { setYearPrepStep(id, !yearPrepDoneSteps().includes(id)); openYearPrep(); if (router.current === 'home') router.render(); }
        function runYearPrepStep(id) { YEAR_PREP_STEPS.find(x => x.id === id)?.go(); }
        function finishYearPrep() {
            saveSetting('yearPrepDone', String(yearPrepTarget() || currentAcademicYear())); saveSetting('yearPrepSteps', '');
            closeSetupWizard(); showToast('새 학년 준비를 마쳤어요. 새 학년도 응원할게요!', 'success'); router.render();
        }
        function prepNames() {
            const n = parseNameList(Storage.get('class_names', '')).length;
            if (n && !confirm(`작년 학생 ${n}명의 명단과 자리 배치를 이 기기에서 지울까요?\n아직 백업하지 않았다면 먼저 백업해 주세요.`)) return;
            if (!Storage.set('class_names', '') || !Storage.set('seat_result', {})) return;
            const opts = Storage.get('seat_opts', null); if (opts && typeof opts === 'object') Storage.set('seat_opts', { ...opts, front: '', separate: '' }); // 작년 학생 이름으로 적은 조건
            pickedNames.clear(); saveSetting('className', ''); setYearPrepStep('names');
            openSetupWizard();
        }
        function prepTimetable() {
            if (Object.values(getTimetable().grid).some(row => row.some(Boolean)) && !confirm('작년 시간표의 과목을 모두 비울까요? 교시 시간은 그대로 둡니다.')) return;
            const tt = getTimetable(); tt.grid = {}; if (!saveTimetable(tt)) return;
            setYearPrepStep('timetable'); router.navigate('timetable');
        }
        function prepCalendar() {
            if (Object.keys(schoolCalendar()).length && !confirm('작년 개학·방학·종업식 날짜를 지울까요?')) return;
            if (!saveSetting('calendar', {})) return;
            setYearPrepStep('calendar'); router.navigate('mybox', 'calendar');
        }
        function prepPack() {
            const p = getSchoolPack(), today = ymd(new Date());
            if (!schoolPackEmpty(p) && !saveSchoolPack({ ...p, events: p.events.filter(e => (e.end || e.date) >= today) })) return;
            setYearPrepStep('pack'); openSchoolPackEditor();
        }
