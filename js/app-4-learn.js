// 교직백서 1000 — 앱 동작 코드 4/8: 달력 내보내기·교직력 테스트·카드·나의 교직함·백업
// 고전 스크립트 8개를 index.html에서 순서대로 불러옵니다 (전역 함수·변수를 함께 씀). 빌드 과정 없음.
        // ---------- 9. 달력(.ics) 내보내기 ----------
        // 학년도별 체크: checklist_1~12는 settings.checklistYear 학년도의 체크. 새 학년도(3월~)에 처음 열면 작년 체크를 보관함으로 옮기고 새로 시작
        function currentAcademicYear(d = new Date()) { return d.getMonth() + 1 >= 3 ? d.getFullYear() : d.getFullYear() - 1; }
        function checklistIsStale() { const y = Number(getSettings().checklistYear); return Number.isInteger(y) && y > 0 && y < currentAcademicYear(); }
        function getChecklist(m) { if (checklistIsStale()) return {}; const v = Storage.get(`checklist_${m}`, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
        function setChecklist(m, state) { if (checklistIsStale()) startNewChecklistYear(); return Storage.set(`checklist_${m}`, state); }
        function startNewChecklistYear() {
            const cur = currentAcademicYear(); const s0 = getSettings(); const old = Number(s0.checklistYear);
            if (!Number.isInteger(old) || old <= 0) { saveSetting('checklistYear', String(cur)); return false; } // 처음: 지금 체크를 이번 학년도 것으로
            if (old >= cur) return false;
            saveSetting('yearRolledFrom', String(old)); // 새 학년 준비 안내에 씀
            const months = {};
            for (let m = 1; m <= 12; m++) { const v = Storage.get(`checklist_${m}`, {}); if (v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).some(Boolean)) months[m] = v; }
            if (Object.keys(months).length) {
                const archive = Storage.get('checklist_archive', {}); const safe = archive && typeof archive === 'object' && !Array.isArray(archive) ? archive : {};
                safe[String(old)] = months;
                const keep = Object.keys(safe).sort().slice(-3); // 최근 3개 학년도만
                if (!Storage.set('checklist_archive', Object.fromEntries(keep.map(k => [k, safe[k]])))) return false;
            }
            for (let m = 1; m <= 12; m++) if (!Storage.set(`checklist_${m}`, {})) return false;
            if (Number(Storage.get('ics_year', cur)) < cur) Storage.set('ics_year', cur);
            saveSetting('checklistYear', String(cur));
            return Object.keys(months).length ? old : true;
        }
        function getIcsYear() { const d = new Date(); const def = d.getMonth() + 1 >= 3 ? d.getFullYear() : d.getFullYear() - 1; const y = Number(Storage.get('ics_year', def)); return Number.isFinite(y) && y > 2000 ? y : def; }
        function getTaskDate(sy, m, idx) { const saved = Storage.get('year_task_dates', {})[`${sy}_${m}_${idx}`]; return saved || `${m >= 3 ? sy : sy + 1}-${pad2(m)}-01`; }
        function setTaskDate(sy, m, idx, v) { const all = Storage.get('year_task_dates', {}); if (v && !isNaN(parseYMD(v))) all[`${sy}_${m}_${idx}`] = v; else delete all[`${sy}_${m}_${idx}`]; Storage.set('year_task_dates', all); }
        function icsEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
        // RFC 5545: 한 줄은 75바이트 이하, 넘으면 줄바꿈 + 공백으로 이어 씀
        function foldIcsLine(line) {
            const enc = new TextEncoder(); const parts = []; let cur = '', bytes = 0;
            for (const ch of line) { const b = enc.encode(ch).length; const limit = parts.length === 0 ? 75 : 74; if (bytes + b > limit) { parts.push(cur); cur = ''; bytes = 0; } cur += ch; bytes += b; }
            parts.push(cur); return parts.join('\r\n ');
        }
        function exportYearICS() {
            const sy = getIcsYear(); const f = x => `${x.getFullYear()}${pad2(x.getMonth() + 1)}${pad2(x.getDate())}`;
            const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
            const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gyojik Baekseo 1000//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${icsEscape(`교사의 1년 (${sy}학년도)`)}`, 'X-WR-TIMEZONE:Asia/Seoul'];
            let n = 0;
            YEAR_MONTHS.forEach(m => (YEAR_TASKS[m] || []).forEach((task, idx) => {
                if (!roleMatch(task)) return;
                const d = parseYMD(getTaskDate(sy, m, idx)); if (isNaN(d)) return;
                const next = new Date(d); next.setDate(d.getDate() + 1);
                lines.push('BEGIN:VEVENT', `UID:${sy}-${m}-${idx}@gyojik-baekseo-1000`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${f(d)}`, `DTEND;VALUE=DATE:${f(next)}`,
                    `SUMMARY:${icsEscape((task.isPeak ? '[집중] ' : '') + task.title)}`, `DESCRIPTION:${icsEscape(`교직백서 1000 · ${ROLE_LABEL[task.role] || '공통'} 업무`)}`, 'TRANSP:TRANSPARENT', 'END:VEVENT');
                n++;
            }));
            lines.push('END:VCALENDAR');
            if (!n) { showToast('내보낼 업무가 없습니다.', 'error'); return; }
            downloadFile(`교사의1년_${sy}학년도.ics`, lines.map(foldIcsLine).join('\r\n') + '\r\n', 'text/calendar;charset=utf-8');
            showToast(`${n}개 일정을 달력 파일로 저장했습니다.`);
        }


        function renderCareer(container) {
            container.innerHTML = `
                <div class="space-y-6 animate-fade-in">
                    <div><h2 class="text-2xl font-bold tracking-tight mb-1 text-slate-900 dark:text-white">교직 커리어맵</h2><p class="text-sm text-slate-500 dark:text-slate-400">교사의 다양한 성장 경로와 직위별 발전 방향을 확인하세요.</p></div>
                    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        <div class="bg-white dark:bg-slate-800 p-6 rounded-3xl shadow-sm border border-slate-200/80 dark:border-slate-700 flex flex-col justify-between">
                            <div><span class="text-[10px] font-bold px-3 py-1 bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 rounded-lg mb-3 inline-block">수업 전문성</span><h3 class="text-lg font-bold text-slate-900 dark:text-white mb-2">수업전문가 / 수석교사</h3><p class="text-xs text-slate-500 dark:text-slate-400 mb-6">교실 수업 개선을 주도하고 후배 교사의 멘토가 되는 현장 전문가 경로</p></div>
                            <button data-act="openCareerInfo" data-arg="수석교사" class="w-full py-3 bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 rounded-xl text-xs font-bold transition hover:bg-blue-100 dark:hover:bg-blue-900/60">제도 상세 안내 보기 →</button>
                        </div>
                        <div class="bg-white dark:bg-slate-800 p-6 rounded-3xl shadow-sm border border-slate-200/80 dark:border-slate-700 flex flex-col justify-between">
                            <div><span class="text-[10px] font-bold px-3 py-1 bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 rounded-lg mb-3 inline-block">교육행정 및 지원</span><h3 class="text-lg font-bold text-slate-900 dark:text-white mb-2">교육전문직 (장학사)</h3><p class="text-xs text-slate-500 dark:text-slate-400 mb-6">교육청 및 직속기관에서 교육 정책 기획 및 학교 지원 업무 수행</p></div>
                            <button data-act="openCareerInfo" data-arg="장학사" class="w-full py-3 bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 rounded-xl text-xs font-bold transition hover:bg-indigo-100 dark:hover:bg-indigo-900/60">제도 상세 안내 보기 →</button>
                        </div>
                        <div class="bg-white dark:bg-slate-800 p-6 rounded-3xl shadow-sm border border-slate-200/80 dark:border-slate-700 flex flex-col justify-between">
                            <div><span class="text-[10px] font-bold px-3 py-1 bg-purple-50 dark:bg-purple-900/40 text-purple-600 dark:text-purple-400 rounded-lg mb-3 inline-block">학교 경영</span><h3 class="text-lg font-bold text-slate-900 dark:text-white mb-2">교감 / 교장</h3><p class="text-xs text-slate-500 dark:text-slate-400 mb-6">학교 행정의 총괄 관리자로서 교육 비전을 실현하는 리더십 경로</p></div>
                            <button data-act="openCareerInfo" data-arg="교감" class="w-full py-3 bg-purple-50 dark:bg-purple-900/40 text-purple-600 dark:text-purple-400 rounded-xl text-xs font-bold transition hover:bg-purple-100 dark:hover:bg-purple-900/60">제도 상세 안내 보기 →</button>
                        </div>
                    </div>
                </div>
            ` + FOOTER_HTML;
        }

        // ---------- 10. 교직력 테스트 + 오답 노트 ----------
        let quizState = { active: false, mode: 'normal', count: 10, index: 0, correct: 0, score: 0, items: [], answers: [], level: "" };
        function getWrongs() { const w = Storage.get('quiz_wrongs', []); return Array.isArray(w) ? w.filter(id => DB.some(d => d.id === id)) : []; }
        function removeWrong(id) { const w = Storage.get('quiz_wrongs', []); if (w.includes(id)) return Storage.set('quiz_wrongs', w.filter(x => x !== id)) ? true : null; return false; }
        function clearWrongs() { const before = Storage.get('quiz_wrongs', []); if (!Storage.set('quiz_wrongs', [])) return; deleteWithUndo('오답 노트를 비웠어요.', () => { if (!Storage.set('quiz_wrongs', before)) return false; if (router.current === 'quiz') router.render(); }); router.render(); }

        function renderQuiz(container) {
            if (quizState.active) { renderQuizActive(container); return; }
            const wrongs = getWrongs(); const wrongItems = wrongs.map(id => DB.find(d => d.id === id)).filter(Boolean);
            container.innerHTML = `
                <div class="space-y-6 max-w-2xl mx-auto text-center animate-fade-in">
                    <div><h2 class="text-2xl font-bold text-slate-900 dark:text-white mb-1">교직력 테스트</h2>
                    <p class="text-sm text-slate-500 dark:text-slate-400">현장 상황 판단형 퀴즈로 나의 실무 역량을 검증하세요.</p></div>
                    <div class="bg-white dark:bg-slate-800 p-5 sm:p-8 rounded-3xl shadow-sm border border-slate-200/80 dark:border-slate-700">
                        <div class="w-16 h-16 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-900/40 text-rose-500 dark:text-rose-400 flex items-center justify-center text-2xl mb-4"><i class="fa-solid fa-gamepad"></i></div>
                        <h3 class="text-xl font-bold text-slate-900 dark:text-white mb-6">문항 수를 선택하세요</h3>
                        <div class="flex justify-center gap-2.5 sm:gap-3">
                            <button data-act="startQuiz" data-arg-num="10" class="whitespace-nowrap shrink-0 px-4 sm:px-6 py-3 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl shadow transition">10문제</button>
                            <button data-act="startQuiz" data-arg-num="20" class="whitespace-nowrap shrink-0 px-4 sm:px-6 py-3 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600 font-bold rounded-xl transition">20문제</button>
                            <button data-act="startQuiz" data-arg-num="50" class="whitespace-nowrap shrink-0 px-4 sm:px-6 py-3 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600 font-bold rounded-xl transition">50문제</button>
                        </div>
                    </div>
                    <div class="bg-white dark:bg-slate-800 p-6 rounded-3xl shadow-sm border border-slate-200/80 dark:border-slate-700 text-left space-y-4">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <h3 class="text-base font-bold text-slate-900 dark:text-white"><i class="fa-solid fa-book-bookmark text-amber-500"></i> 오답 노트 <span class="text-amber-600 dark:text-amber-400">${wrongItems.length}개</span></h3>
                            ${wrongItems.length ? `<div class="flex gap-2"><button data-act="clearWrongs" class="px-3 py-1.5 text-xs font-bold rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">비우기</button><button data-on-click="startQuiz(20, 'review')" class="px-4 py-1.5 text-xs font-bold rounded-lg bg-amber-500 hover:bg-amber-600 text-white shadow"><i class="fa-solid fa-rotate"></i> 틀린 문제만 다시 풀기</button></div>` : ''}
                        </div>
                        ${wrongItems.length ? `<div class="flex flex-wrap gap-2">${wrongItems.slice(0, 40).map(it => `<button data-on-click="openDetail(${it.id})" class="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 text-xs font-semibold hover:underline">${escapeHTML(it.keyword)}</button>`).join('')}${wrongItems.length > 40 ? `<span class="text-xs text-slate-400 self-center">외 ${wrongItems.length - 40}개</span>` : ''}</div>
                        <p class="text-[11px] text-slate-500 dark:text-slate-400">다시 풀어서 맞히면 오답 노트에서 빠져요. 틀린 용어는 '오늘의 교직카드'에도 먼저 나와요.</p>` : `<p class="text-xs text-slate-400 dark:text-slate-500">아직 틀린 문제가 없어요. 퀴즈를 풀면 틀린 용어가 여기에 모입니다.</p>`}
                    </div>
                </div>
            ` + FOOTER_HTML;
        }

        function startQuiz(count, mode = 'normal') {
            let items;
            if (mode === 'review') {
                const w = getWrongs(); items = shuffle(DB.filter(d => w.includes(d.id))).slice(0, count);
                if (!items.length) { showToast('오답 노트가 비어 있어요.', 'info'); return; }
            } else items = shuffle(curatedTerms()).slice(0, count);
            quizState = { active: true, mode, count: items.length, index: 0, correct: 0, score: 0, items, answers: [], level: "", options: null };
            router.render();
        }

        // 문제 설명에 정답 단어가 그대로 노출되지 않도록 가림
        function maskAnswer(text, item) {
            let out = String(text);
            const words = [item.keyword, ...(item.aliases || [])].filter(w => w && w.length >= 2).sort((a, b) => b.length - a.length);
            words.forEach(w => { out = out.split(w).join('○○○'); });
            return out;
        }

        function renderQuizActive(container) {
            if (quizState.index >= quizState.items.length) { renderQuizResult(container); return; }
            const q = quizState.items[quizState.index];
            // 자동 생성 항목은 설명이 템플릿 문장뿐이라 설명형 문제로는 풀 수 없음 → 분류 맞히기 문제로 출제
            const quizQuestionText = q.quizQuestion || (q._generated
                ? `다음 중 '${q.category}' 분야에 속하는 교직 용어는 무엇인가요?`
                : `다음 설명에 해당하는 교직 용어는 무엇인가요?\n\n"${maskAnswer(q._shortDesc || q.description, q)}"`);

            // 보기는 문항당 한 번만 생성 (다크모드 전환 등으로 재렌더링돼도 순서 유지)
            if (!quizState.options || quizState.options.qid !== q.id) {
                // "만기 전보"/"초등 만기 전보"처럼 같은 주제어에서 나온 항목은 오답 보기에서 제외 (정답이 둘이 되는 문제 방지)
                const base = (q.aliases || [])[0];
                const pool = curatedTerms().filter(d => d.id !== q.id && !(base && (d.aliases || [])[0] === base) && !d.keyword.includes(q.keyword) && !q.keyword.includes(d.keyword));
                const seen = new Set();
                const uniq = arr => arr.filter(d => { const k = (d.aliases || [])[0] || d.keyword; if (seen.has(k)) return false; seen.add(k); return true; });
                let wrong = q._generated ? uniq(shuffle(pool.filter(d => d.category !== q.category))) : uniq(shuffle(pool.filter(d => d.category === q.category)));
                if (wrong.length < 3) wrong = [...wrong, ...uniq(shuffle(pool.filter(d => d.category !== q.category)))];
                quizState.options = { qid: q.id, list: shuffle([...wrong.slice(0, 3).map(d => d.keyword), q.keyword]) };
            }
            const options = quizState.options.list;

            container.innerHTML = `
                <div class="space-y-6 max-w-2xl mx-auto animate-fade-in">
                    <div class="flex items-center justify-between text-xs font-bold text-slate-400 dark:text-slate-500"><span>${quizState.mode === 'review' ? '<span class="text-amber-500">오답 복습</span> · ' : ''}문제 ${quizState.index + 1} / ${quizState.count}</span><span>${escapeHTML(q.category)}</span></div>
                    <div class="bg-white dark:bg-slate-800 p-8 rounded-3xl shadow-sm border border-slate-200/80 dark:border-slate-700">
                        <div class="bg-slate-50 dark:bg-slate-900 p-5 rounded-2xl mb-6">
                            <p class="text-xs font-semibold text-rose-600 dark:text-rose-400 mb-2"><i class="fa-solid fa-q"></i> 상황 및 설명</p>
                            <p class="text-base font-bold text-slate-900 dark:text-white leading-relaxed whitespace-pre-wrap">${escapeHTML(quizQuestionText)}</p>
                        </div>
                        <div class="space-y-3">
                            ${options.map((opt, i) => `<button data-on-click="answerQuiz(${i})" class="w-full text-left p-4 rounded-xl bg-slate-50 dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-900/40 border border-slate-200 dark:border-slate-700 font-medium text-sm text-slate-800 dark:text-slate-200 transition">${escapeHTML(opt)}</button>`).join('')}
                        </div>
                    </div>
                    <div class="text-center"><button data-on-click="quitQuiz()" class="text-xs text-slate-400 hover:underline">그만두기</button></div>
                </div>
            ` + FOOTER_HTML;
        }

        function answerQuiz(optIndex) {
            const q = quizState.items[quizState.index]; if (!q || !quizState.options) return;
            const selected = quizState.options.list[optIndex];
            const isCorrect = selected === q.keyword;
            if (isCorrect) quizState.correct++;
            quizState.answers.push({ id: q.id, q: q.keyword, isCorrect });
            if (!isCorrect) {
                const wrongs = Storage.get('quiz_wrongs', []);
                wrongs.push(q.id);
                Storage.set('quiz_wrongs', [...new Set(wrongs)]);
                showToast(`오답! 정답은 '${q.keyword}' · 오답 노트에 담았어요`, 'error');
            } else if (removeWrong(q.id)) showToast('정답! 오답 노트에서 뺐어요 🎉');
            else showToast('정답입니다!');
            quizState.index++; quizState.options = null; router.render();
        }

        function renderQuizResult(container) {
            quizState.active = false;
            quizState.score = quizState.count ? Math.round(quizState.correct / quizState.count * 100) : 0;
            let level = "1단계 · 교직 탐험가";
            if (quizState.score >= 90) level = "5단계 · 교직 백과사전";
            else if (quizState.score >= 70) level = "4단계 · 교직 고수";
            else if (quizState.score >= 50) level = "3단계 · 업무 해결사";
            else if (quizState.score >= 30) level = "2단계 · 학교 적응 완료";
            quizState.level = level;

            if (quizState.mode !== 'review') {
                const hist = Storage.get('quiz_history', []);
                hist.push({ date: new Date().toLocaleDateString(), score: quizState.score, level });
                Storage.set('quiz_history', hist.slice(-50));
            }
            const missed = quizState.answers.filter(a => !a.isCorrect);
            const wrongCount = getWrongs().length;

            container.innerHTML = `
                <div class="space-y-6 max-w-2xl mx-auto text-center animate-fade-in">
                    <div class="bg-white dark:bg-slate-800 p-8 rounded-3xl shadow-sm border border-slate-200/80 dark:border-slate-700">
                        <div class="w-16 h-16 mx-auto rounded-2xl bg-amber-50 dark:bg-amber-900/40 text-amber-500 dark:text-amber-400 flex items-center justify-center text-2xl mb-4"><i class="fa-solid fa-trophy"></i></div>
                        <span class="text-xs font-bold px-3 py-1 rounded-full bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400 mb-2 inline-block">${quizState.mode === 'review' ? '오답 복습' : level}</span>
                        <h3 class="text-2xl font-extrabold text-slate-900 dark:text-white mb-1">${quizState.mode === 'review' ? '복습 완료!' : '퀴즈 완료!'}</h3>
                        <p class="text-sm text-slate-500 dark:text-slate-400 mb-6">${quizState.count}문제 중 ${quizState.correct}개 정답 · 총점: <strong class="text-rose-600 dark:text-rose-500 text-xl">${quizState.score}점</strong></p>
                        ${missed.length ? `<div class="text-left bg-slate-50 dark:bg-slate-900 rounded-2xl p-4 mb-6"><p class="text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">이번에 틀린 용어</p><div class="flex flex-wrap gap-2">${missed.map(a => `<button data-on-click="openDetail(${a.id})" class="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-blue-600">${escapeHTML(a.q)}</button>`).join('')}</div></div>` : ''}
                        <div class="flex flex-wrap justify-center gap-3">
                            ${quizState.mode !== 'review' ? `<button data-act="shareQuizResult" class="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow transition"><i class="fa-solid fa-share-nodes"></i> 점수 공유</button>` : ''}
                            ${wrongCount ? `<button data-on-click="startQuiz(20, 'review')" class="px-6 py-3 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl shadow transition"><i class="fa-solid fa-rotate"></i> 오답 복습 (${wrongCount})</button>` : ''}
                            <button data-on-click="router.render()" class="px-6 py-3 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-xl hover:bg-slate-200 dark:hover:bg-slate-600 transition">처음으로</button>
                        </div>
                    </div>
                </div>
            ` + FOOTER_HTML;
        }

        function shareQuizResult() {
            const text = `나는 교직백서 실무력 테스트 [${quizState.level}] 달성!\n총점: ${quizState.score}점\n선생님도 도전해보세요!\n${location.href.split('#')[0]}`;
            copyText(text, '결과가 클립보드에 복사되었습니다. 메신저에 공유해보세요!');
        }

        // 오늘의 카드: 퀴즈에서 틀리고 아직 학습 완료하지 않은 용어를 우선 보여줌 (기본 풀은 직접 작성된 대표 용어)
        function getTodaysCard() {
            const h = Math.abs(hashCode(ymd(new Date())));
            const learned = Storage.get('learned_cards', []);
            const pending = getWrongs().filter(id => !learned.includes(id));
            if (pending.length) { const item = DB.find(d => d.id === pending[h % pending.length]); if (item) return { item, review: true, pending: pending.length }; }
            const pool = curatedTerms();
            return { item: pool[h % pool.length] || DB[0], review: false, pending: 0 };
        }

        function renderCard(container) {
            const d = new Date();
            const todayStr = `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
            const { item, review, pending } = getTodaysCard();
            const pool = curatedTerms();
            const learnedCards = Storage.get('learned_cards', []);
            const isLearned = learnedCards.includes(item.id);
            const rate = Math.min(100, Math.round((learnedCards.length / pool.length) * 100));

            container.innerHTML = `
                <div class="space-y-6 max-w-xl mx-auto animate-fade-in">
                    <div>
                        <h2 class="text-2xl font-bold tracking-tight mb-1 text-slate-900 dark:text-white">오늘의 교직카드</h2>
                        <p class="text-sm text-slate-500 dark:text-slate-400">매일 하나의 대표 교직 키워드로 지식을 넓히세요. 퀴즈에서 틀린 용어가 있으면 먼저 복습해요.</p>
                    </div>
                    ${review ? `<div class="p-3 rounded-2xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/40 text-xs font-semibold text-amber-800 dark:text-amber-300"><i class="fa-solid fa-rotate"></i> 복습 카드 · 퀴즈에서 틀렸던 용어예요 (남은 복습 ${pending}개)</div>` : ''}
                    <div class="bg-white dark:bg-slate-800 p-8 rounded-3xl border border-slate-200/80 dark:border-slate-700 shadow-lg space-y-6">
                        <div class="flex items-center justify-between">
                            <span class="text-xs font-bold px-3 py-1 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400">${escapeHTML(item.category)}</span>
                            <span class="text-xs font-semibold text-slate-400">${todayStr}</span>
                        </div>
                        <div>
                            <h3 class="text-2xl font-extrabold text-slate-900 dark:text-white mb-2">${escapeHTML(item.keyword)}</h3>
                            <p class="text-sm font-semibold text-blue-600 dark:text-blue-400 mb-4">${escapeHTML(item.simple)}</p>
                            <p class="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">${escapeHTML(item.description)}</p>
                        </div>
                        <div class="bg-slate-50 dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                            <div class="flex justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
                               <span>발견한 대표 교직어 (${learnedCards.length} / ${pool.length})</span>
                               <span class="font-bold text-blue-600 dark:text-blue-400">${rate}%</span>
                            </div>
                            <div class="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
                                <div class="bg-blue-600 dark:bg-blue-500 h-full transition-all duration-300" style="width: ${rate}%"></div>
                            </div>
                        </div>
                        <div class="pt-4 border-t border-slate-100 dark:border-slate-700 flex gap-3">
                            <button data-on-click="markCardLearned(${item.id})" class="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition shadow-sm">${review ? '이제 알아요 ✨' : (isLearned ? '✨ 이미 학습 완료' : '알고 있었어요 ✨')}</button>
                            <button data-on-click="openDetail(${item.id})" class="px-5 py-3 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold rounded-xl hover:bg-slate-200 dark:hover:bg-slate-600 transition">상세보기</button>
                        </div>
                    </div>
                </div>
            ` + FOOTER_HTML;
        }

        function markCardLearned(id) {
            const learnedCards = Storage.get('learned_cards', []);
            const wasWrong = removeWrong(id);
            if (wasWrong === null) return;
            if (!learnedCards.includes(id)) { learnedCards.push(id); if (!Storage.set('learned_cards', learnedCards)) return; }
            else if (!wasWrong) { showToast('이미 학습 완료된 카드입니다.', 'info'); return; }
            showToast(wasWrong ? '복습 완료! 오답 노트에서 뺐어요.' : '학습 완료 기록이 저장되었습니다!', 'success'); router.render();
        }


        function quitQuiz() { if (confirm('퀴즈를 그만둘까요?')) { quizState.active = false; router.render(); } }
        function saveOffice(value) { if (saveSetting('office', value)) { showToast('소속 교육청을 저장했습니다.'); router.render(); } }
        function saveTextSetting(key, value) { if (saveSetting(key, value)) showToast('저장했습니다.'); }
        function renderMyBox(container) {
            handleSchoolPackParam(); // #view=mybox&param=pack:… 링크로 받은 우리 학교 팩
            const bookmarks = Storage.get('bookmarks', []);
            const canonicalBookmarks = new Set(bookmarks.map(canonicalTermId));
            const bookmarkedItems = DB.filter(d => canonicalBookmarks.has(d.id) && canonicalTermId(d.id) === d.id);
            const recentViews = [...new Set(Storage.get('recent_views', []).map(canonicalTermId))].map(id => DB.find(d => d.id === id)).filter(Boolean).slice(0, 10);
            const currentThemeMode = Storage.get('theme_mode', 'light');
            const s = getSettings();
            const fontScale = s.fontScale || '100';
            const office = currentOffice();
            const field = 'w-full p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-sm outline-none mt-1';
            const card = 'bg-white dark:bg-slate-800 p-6 rounded-3xl shadow-sm border border-slate-200/80 dark:border-slate-700 space-y-4';
            const setupDone = !!(s.schoolName || s.className || s.teacherName) && (Vault.namesLocked() || parseNameList(Storage.get('class_names', '')).length > 0);

            container.innerHTML = `
                <div class="space-y-6 animate-fade-in">
                    <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div><h2 class="text-2xl font-bold tracking-tight mb-1 text-slate-900 dark:text-white">나의 교직함</h2><p class="text-sm text-slate-500 dark:text-slate-400">즐겨찾기·학급 설정·백업을 한곳에서 관리해요.</p></div>
                        ${setupDone ? '' : `<button type="button" data-mybox-only="mine" data-act="openSetupWizard" class="min-h-[44px] px-4 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-extrabold rounded-xl shadow self-start"><i class="fa-solid fa-wand-magic-sparkles mr-1"></i>1분 학급·명단 세팅 열기</button>`}
                    </div>

                    <div class="${card}">
                        <div class="flex flex-wrap items-center justify-between gap-2"><h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-solid fa-bookmark text-amber-500"></i> 즐겨찾기한 교직어 (${bookmarkedItems.length}개)</h3><button type="button" data-act="printTermCheatSheet" data-arg="bookmarks" class="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-200 transition"><i class="fa-solid fa-print mr-1"></i>내 즐겨찾기 요약표 인쇄</button></div>
                        ${bookmarkedItems.length > 0 ? `<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">${bookmarkedItems.map(item => `<div data-on-click="openDetail(${item.id})" class="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 hover:border-blue-500 dark:hover:border-blue-500 border border-slate-200 dark:border-slate-700 cursor-pointer flex justify-between transition group"><div><span class="text-xs font-bold text-blue-600 dark:text-blue-400">${escapeHTML(item.category)}</span><h4 class="font-bold text-sm text-slate-800 dark:text-slate-200 mt-1">${escapeHTML(item.keyword)}</h4></div><button data-on-click="event.stopPropagation(); toggleBookmark(${item.id});" class="text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 transition" aria-label="즐겨찾기 삭제"><i class="fa-solid fa-trash"></i></button></div>`).join('')}</div>` : `<p class="text-xs text-slate-400 dark:text-slate-500 py-4 text-center">저장된 즐겨찾기가 없습니다.</p>`}
                    </div>

                    <div class="${card}">
                        <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-solid fa-pen-to-square text-emerald-500"></i> 우리 학교 기준 메모한 교직어 (${getAllTermNotes().length}개)</h3>
                        ${getAllTermNotes().length > 0 ? `<div class="grid grid-cols-1 md:grid-cols-2 gap-3">${getAllTermNotes().map(({ item, note }) => `<div data-on-click="openDetail(${item.id})" class="p-3.5 rounded-xl bg-emerald-50/50 dark:bg-slate-900 border border-emerald-200/80 dark:border-slate-700 cursor-pointer hover:border-emerald-500 transition"><div class="flex items-center justify-between mb-1"><span class="text-xs font-extrabold text-slate-900 dark:text-white">${escapeHTML(item.keyword)}</span><span class="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">${escapeHTML(item.category)}</span></div><p class="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">${escapeHTML(note)}</p></div>`).join('')}</div>` : `<p class="text-xs text-slate-400 dark:text-slate-500 py-3 text-center">용어 상세창 하단 '우리 학교 기준 메모장'에 기록한 메모가 여기에 모입니다.</p>`}
                    </div>

                    <div class="${card}">
                        <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-solid fa-clock-rotate-left text-slate-500"></i> 최근 본 교직어</h3>
                        ${recentViews.length > 0 ? `<div class="flex flex-wrap gap-2">${recentViews.map(item => `<button data-on-click="openDetail(${item.id})" class="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-medium hover:text-blue-600 dark:hover:text-blue-400 text-slate-800 dark:text-slate-200 transition">${escapeHTML(item.keyword)}</button>`).join('')}</div>` : `<p class="text-xs text-slate-400 dark:text-slate-500 py-4 text-center">최근 본 기록이 없습니다.</p>`}
                    </div>

                    <div class="${card}">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-solid fa-school text-emerald-500"></i> 기본 정보 · 소속 시·도교육청</h3>
                            <span class="flex flex-wrap items-center gap-3">${office ? `<a href="${escapeHTML(office.url)}" target="_blank" rel="noopener noreferrer" class="text-xs font-bold text-amber-700 dark:text-amber-300 hover:underline">${escapeHTML(office.name)} 누리집 ↗</a>` : ''}<button type="button" data-act="openSetupWizard" class="min-h-[40px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-200 text-sm font-bold"><i class="fa-solid fa-wand-magic-sparkles mr-1" aria-hidden="true"></i>${setupDone ? '학급·명단 세팅 다시 열기' : '학생 명단 한 번에 넣기'}</button></span>
                        </div>
                        <p class="text-xs text-slate-500 dark:text-slate-400">문서 생성기의 [학교명]·[담임]·[학년반] 자동 입력, 가정통신문·자리 배치표 인쇄 머리글, 시도교육청 지침 바로가기에 쓰여요.</p>
                        <div class="grid grid-cols-1 md:grid-cols-4 gap-3">
                            <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">소속 교육청<select data-on-change="saveOffice(this.value)" class="${field}"><option value="">선택 안 함 (전국 공통)</option>${EDUCATION_OFFICES.map(o => `<option value="${escapeHTML(o.code)}" ${s.office === o.code ? 'selected' : ''}>${escapeHTML(o.name)}</option>`).join('')}</select></label>
                            <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">학교명<input type="text" value="${escapeHTML(s.schoolName)}" data-on-change="saveTextSetting('schoolName', this.value.trim())" placeholder="예: 한빛초등학교" class="${field}"></label>
                            <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">담임 이름<input type="text" value="${escapeHTML(s.teacherName)}" data-on-change="saveTextSetting('teacherName', this.value.trim())" placeholder="예: 김엽" class="${field}"></label>
                            <label class="text-xs font-semibold text-slate-500 dark:text-slate-400">학년·반<input type="text" value="${escapeHTML(s.className)}" data-on-change="saveTextSetting('className', this.value.trim())" placeholder="예: 3학년 2반" class="${field}"></label>
                        </div>
                    </div>

                    <div id="school-calendar-card" class="${card}">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-regular fa-calendar text-indigo-500"></i> 우리 학교 학사일정</h3>
                            ${(() => { const ev = nextSchoolEvent(); return ev ? `<span class="text-xs font-bold px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300">다음 일정 · ${escapeHTML(ev.label)} ${ev.days === 0 ? '오늘' : `D-${ev.days}`}</span>` : ''; })()}
                        </div>
                        <p class="text-xs text-slate-500 dark:text-slate-400">방학·개학 날짜는 학교마다 다릅니다. 학교 학사일정표를 보고 입력하면 홈 화면에 다음 일정까지 남은 날이 표시되고, 방학에는 교시 표시와 종 알림이 멈춰요. ${office ? `${escapeHTML(office.name)} 학사 운영 지침은 <a href="${escapeHTML(office.url)}" target="_blank" rel="noopener noreferrer" class="font-bold text-amber-700 dark:text-amber-300 hover:underline">교육청 누리집 ↗</a>에서 확인하세요.` : ''}</p>
                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            ${SCHOOL_EVENTS.map(ev => `<label class="text-xs font-semibold text-slate-500 dark:text-slate-400">${ev.input || ev.label}<input type="date" value="${escapeHTML(schoolCalendar()[ev.key] || '')}" data-on-change="saveSchoolCalendar('${ev.key}', this.value); router.render();" class="${field}"></label>`).join('')}
                        </div>
                    </div>

${schoolPackCardHTML(card)}${askNotesCardHTML(card)}${recentChangesCardHTML(card)}
${usageCardHTML(card)}${vaultCardHTML(card)}                    <div id="ai-settings-card" class="${card}">
                        <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-solid fa-wand-magic-sparkles text-violet-500"></i> AI 문장 도우미 <span class="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300">선택 기능 · 기본 꺼짐</span></h3>
                        <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">본인의 Anthropic API 키를 넣으면 생기부 문장 도우미와 문서 양식에 <b>AI로 다듬기</b> 버튼이 생깁니다. 학급 명단의 이름, 학교·교사 이름, 전화번호·이메일·주민번호는 가린 뒤 보내고, 보내기 전에 보낼 내용을 보여 줍니다. 키는 이 기기에만 저장되고 백업 파일에는 들어가지 않습니다.</p>
                        <div class="flex flex-wrap items-center gap-2"><label for="ai-model-select" class="text-sm font-bold text-slate-700 dark:text-slate-200">사용할 모델</label><select id="ai-model-select" data-on-change="saveSetting('aiModel', this.value); showToast('AI 모델을 바꿨어요.')" class="min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm">${Object.entries(AI_MODELS).map(([k, m]) => `<option value="${k}" ${(getSettings().aiModel || 'standard') === k ? 'selected' : ''}>${m.label}</option>`).join('')}</select><span class="text-xs text-slate-600 dark:text-slate-300">${escapeHTML((AI_MODELS[getSettings().aiModel] || AI_MODELS.standard).note)}</span></div>
                        ${aiGetKey() ? `<div class="flex flex-wrap items-center gap-2"><span class="text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300">켜짐 · ${aiKeyRemembered() ? '이 기기에 기억 중' : '브라우저를 닫으면 지워짐'}</span><button type="button" data-act="forgetAiKey" class="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300 text-xs font-bold">키 지우고 끄기</button></div>` : aiKeyFormHTML()}
                    </div>

                    <div class="${card}">
                        <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-solid fa-scale-balanced text-amber-500"></i> 내용 검수 현황</h3>
                        <div class="flex flex-wrap gap-2"><button type="button" data-act="openFeedback" data-arg="error" class="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300 text-xs font-bold">틀린 내용 신고</button><button type="button" data-act="openFeedback" data-arg="request" class="px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-xs font-bold">용어·가이드 추가 요청</button></div>
                        ${(() => { const r = reviewSummary(); const checked = r.reviewed + r.stale + r['old-guide'], pct = r.total ? Math.round(checked / r.total * 100) : 0; return r.total ? `
                        <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">용어·상황 가이드·업무 순서 ${r.total}개 중 공식 근거와 대조를 마친 항목은 <b>${checked}개(${pct}%)</b>입니다. 항목마다 다시 확인할 날을 나눠 두었고, 날짜가 지나면 🔁, 지난 학년도 지침을 근거로 쓰면 📅로 표시합니다. 처리 전에 소속 교육청의 최신 지침을 꼭 확인해 주세요.</p>
                        <div class="w-full bg-slate-100 dark:bg-slate-700 h-2 rounded-full overflow-hidden" aria-hidden="true"><div class="bg-emerald-500 h-full" style="width:${pct}%"></div></div>
                        <div class="flex flex-wrap gap-2 text-xs font-bold"><span class="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300">✅ 대조 완료 ${r.reviewed}</span>${r.stale ? `<span class="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-900 dark:text-amber-200">🔁 재확인 필요 ${r.stale}</span>` : ''}${r['old-guide'] ? `<span class="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-900 dark:text-amber-200">📅 지난 학년도 지침 ${r['old-guide']}</span>` : ''}<span class="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300">⚠️ 변경 확인 중 ${r['needs-update']}</span><span class="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300">📝 검수 전 ${r['needs-review']}</span></div>` : `<p class="text-xs text-slate-500 dark:text-slate-400">검수 기록을 불러오지 못했습니다. 인터넷에 연결된 상태에서 다시 열어 주세요.</p>`; })()}
                        ${reviewQueueHTML()}
                    </div>

                    <div class="${card}">
                        <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-solid fa-mobile-screen-button text-blue-500"></i> 앱 설치와 QR</h3>
                        <button type="button" data-ys-install-guide class="editorial-action">앱 설치·QR 안내</button>
                        <p id="offline-status" class="editorial-help">오프라인 준비 상태 확인 중…</p>
                    </div>

                    <div class="${card}">
                        <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-solid fa-circle-half-stroke text-purple-500"></i> 화면 테마 및 글자 크기</h3>
                        <div class="space-y-3">
                            <div>
                                <p class="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">색상 테마</p>
                                <div class="flex flex-wrap gap-2">
                                    <button type="button" data-act="setThemeMode" data-arg="light" aria-pressed="${currentThemeMode === 'light'}" class="editorial-action">라이트 모드</button>
                                    <button type="button" data-act="setThemeMode" data-arg="dark" aria-pressed="${currentThemeMode === 'dark'}" class="editorial-action">다크 모드</button>
                                    <button type="button" data-act="setThemeMode" data-arg="system" aria-pressed="${currentThemeMode === 'system'}" class="editorial-action">시스템 설정 따르기</button>
                                </div>
                            </div>
                            <div>
                                <p class="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">글자 크기 배율 (시니어·저시력 친화 모드)</p>
                                <div class="flex flex-wrap gap-2">
                                    ${[['100','기본 (100%)'],['110','크게 (110%)'],['120','아주 크게 (120%)']].map(([val, label]) => `<button data-on-click="setFontScale('${val}')" class="px-4 py-2 rounded-xl text-xs font-bold transition ${fontScale===val?'bg-emerald-600 text-white shadow-md':'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200'}">${label}</button>`).join('')}
                                </div>
                            </div>
                        </div>
                    </div>

                    <div class="${card}">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <h3 class="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><i class="fa-solid fa-database text-blue-500 dark:text-blue-400"></i> 저장과 백업</h3>
                            <span class="text-xs font-bold px-2.5 py-1 rounded-lg ${s.lastBackupAt ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300' : 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300'}"><i class="fa-regular fa-clock mr-1"></i>마지막 백업: ${escapeHTML(s.lastBackupAt || '아직 백업 기록 없음')}</span>
                        </div>
                        <p class="text-xs leading-relaxed text-slate-600 dark:text-slate-300">기록은 현재 이 기기의 이 브라우저에 저장됩니다. 학기말이나 컴퓨터 교체 시 <b>통합 암호화 백업</b>으로 모든 자료를 한 번에 안전하게 보관하세요.</p>
                        <p id="persist-status" class="text-xs leading-relaxed text-slate-600 dark:text-slate-300" aria-live="polite"></p>

                        <div class="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-3">
                            <div class="flex items-center justify-between">
                                <h4 class="text-sm font-extrabold text-emerald-900 dark:text-emerald-200"><i class="fa-solid fa-shield-halved mr-1"></i> 원클릭 통합 암호화 백업 (추천)</h4>
                            </div>
                            <p class="text-xs text-emerald-800 dark:text-emerald-300">학급 명단, 생기부 초안, 내 양식, 체크리스트, <b>학부모 상담 기록</b>까지 단 하나의 AES-256 암호화 파일로 묶어 내보내거나 복원합니다.</p>
                            <div class="flex flex-wrap gap-2 items-center">
                                <input id="full-backup-pw" type="password" autocomplete="new-password" placeholder="백업 비밀번호 (8자 이상)" class="w-full sm:w-64 min-w-0 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-xs text-slate-800 dark:text-slate-200 outline-none">
                                <button type="button" data-act="exportFullEncryptedBackup" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-sm transition"><i class="fa-solid fa-lock mr-1"></i>통합 암호화 백업 받기</button>
                                <label class="px-4 py-2 bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 font-bold rounded-xl text-xs cursor-pointer hover:bg-emerald-100 transition shadow-sm"><i class="fa-solid fa-unlock mr-1"></i>통합 백업 복원하기<input type="file" accept=".json,application/json" data-on-change="importFullEncryptedBackup(event)" class="hidden"></label>
                                <button type="button" data-act="openQrSend" class="px-4 py-2 bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 font-bold rounded-xl text-xs shadow-sm"><i class="fa-solid fa-qrcode mr-1"></i>QR로 보내기</button>
                                <button type="button" data-act="openQrReceive" class="px-4 py-2 bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 font-bold rounded-xl text-xs shadow-sm"><i class="fa-solid fa-camera mr-1"></i>QR로 받기</button>
                            </div>
                        </div>

                        <div class="pt-2 border-t border-slate-100 dark:border-slate-700 space-y-2">
                            <p class="text-xs font-bold text-slate-600 dark:text-slate-300">일반 백업 (암호화 없음 · 상담 기록 제외)</p>
                            <div class="flex flex-wrap gap-3">
                                <button data-act="backupData" class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs transition shadow-sm"><i class="fa-solid fa-download mr-1"></i> 일반 데이터 백업</button>
                                <label class="px-4 py-2 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-600 transition shadow-sm"><i class="fa-solid fa-upload mr-1"></i> 일반 백업 파일 불러오기<input type="file" accept=".json,application/json" data-on-change="restoreData(event)" class="hidden"></label>
                            </div>
                            <p class="text-[11px] text-slate-500 dark:text-slate-400">일반 백업에는 개인정보 보호를 위해 상담 기록이 포함되지 않습니다.</p>
                        </div>
                        <p class="text-[11px] text-slate-400 dark:text-slate-500">교직어 데이터: ${escapeHTML(DATA_META.source)}${DATA_META.updatedAt ? ` · ${escapeHTML(DATA_META.updatedAt)} 기준` : ''} · 직접 작성 ${DATA_META.curated}개 / 전체 ${DB.length}개</p>
                    </div>

                    <div class="bg-white dark:bg-slate-800 p-6 rounded-3xl shadow-sm border border-slate-200/80 dark:border-slate-700 flex flex-col md:flex-row gap-4 md:items-center justify-between">
                        <div><h4 class="font-bold text-sm text-slate-900 dark:text-white mb-1">개인 기록 전체 초기화</h4><p class="text-xs text-slate-500 dark:text-slate-400">이 앱에 저장된 즐겨찾기, 진행률, 상담 기록 등 모든 기록을 삭제합니다.</p></div>
                        <button data-act="resetAllData" class="px-5 py-2.5 bg-rose-50 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400 font-bold rounded-xl text-sm hover:bg-rose-100 dark:hover:bg-rose-900/60 transition">전체 초기화</button>
                    </div>
                </div>
            ` + FOOTER_HTML;
            updateOfflineStatus();
            applyMyboxTabs(container);
            updatePersistStatus();
            const myboxTarget = { calendar: 'school-calendar-card', pack: 'school-pack-card', ask: 'ask-notes-card', changes: 'recent-changes-card' }[router.param];
            if (myboxTarget) requestAnimationFrame(() => document.getElementById(myboxTarget)?.scrollIntoView({ block: router.param === 'calendar' ? 'center' : 'start' }));
            if (router.param === 'ai') requestAnimationFrame(() => document.getElementById('ai-settings-card')?.scrollIntoView({ block: 'center' }));
            if (router.param === 'vault') requestAnimationFrame(() => document.getElementById('vault-card')?.scrollIntoView({ block: 'center' }));
        }

        // 나의 교직함을 4개 탭으로: 카드 제목으로 탭을 정함 (새 카드는 '학급·화면 설정'에 들어감)
        const MYBOX_TABS = [
            { id: 'mine', label: '내 자료', match: /즐겨찾기|메모한|최근 본|물어볼 것/ },
            { id: 'settings', label: '학급·화면 설정', match: /기본 정보|학사일정|우리 학교 팩|화면 테마|AI 문장/ },
            { id: 'backup', label: '백업·보안', match: /개인 기록 잠금|저장과 백업|앱 설치|전체 초기화/ },
            { id: 'info', label: '정보', match: /내용 검수|사용 통계|최근 바뀐/ }
        ];
        let myboxTab = (() => { try { return sessionStorage.getItem('gb1000_mybox_tab') || 'mine'; } catch (_) { return 'mine'; } })();
        function applyMyboxTabs(container) {
            const wrap = container.firstElementChild; if (!wrap) return;
            const byParam = { calendar: 'settings', pack: 'settings', ask: 'mine', changes: 'info', ai: 'settings', vault: 'backup' }[router.param] || (MYBOX_TABS.some(t => t.id === router.param) ? router.param : null);
            if (byParam) myboxTab = byParam;
            const cards = [...wrap.children].slice(1);
            cards.forEach(c => {
                const title = c.querySelector('h2,h3,h4')?.textContent || '';
                c.dataset.myboxTab = (MYBOX_TABS.find(t => t.match.test(title)) || MYBOX_TABS[1]).id;
                // 내 자료가 비어 있으면 한 줄 안내 크기로
                if (c.dataset.myboxTab === 'mine' && /없습니다|여기에 모입니다/.test(c.textContent) && !c.querySelector('[data-on-click^="openDetail"]')) c.classList.add('mybox-empty');
            });
            // 내 자료 카드가 모두 비었으면 카드 3개 대신 한 줄 안내와 자주 찾는 용어
            const mine = cards.filter(c => c.dataset.myboxTab === 'mine' && c.id !== 'ask-notes-card'); // 물어볼 것 노트는 비어 있어도 입력 칸이라 그대로 보임
            if (mine.length && mine.every(c => c.classList.contains('mybox-empty'))) {
                const guide = document.createElement('div');
                guide.className = 'mybox-mine-guide bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4';
                guide.dataset.myboxTab = 'mine';
                guide.innerHTML = `<p class="text-sm font-bold text-slate-700 dark:text-slate-200">용어를 열어 즐겨찾기나 메모를 남기면 여기에 모여요.</p><div class="mt-3 flex flex-wrap gap-2" aria-label="자주 찾는 용어">${['관외 전보', '학교폭력', '품의', '안전사고', '출석인정결석', '생기부'].map(kw => `<button type="button" data-kw="${escapeHTML(kw)}" data-on-click="router.navigate('search', this.dataset.kw)" class="min-h-[44px] px-3 rounded-xl bg-slate-100 dark:bg-slate-700 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-600">${escapeHTML(kw)}</button>`).join('')}</div>`;
                mine[0].before(guide);
                mine.forEach(c => { c.dataset.myboxTab = 'mine-empty'; c.hidden = true; });
            }
            const bar = document.createElement('div');
            bar.className = 'mybox-tabs'; bar.setAttribute('role', 'tablist'); bar.setAttribute('aria-label', '나의 교직함 구역');
            bar.innerHTML = MYBOX_TABS.map(t => `<button type="button" role="tab" id="mybox-tab-${t.id}" data-tab="${t.id}" aria-selected="false" class="mybox-tab">${t.label}</button>`).join('');
            wrap.children[0].after(bar);
            bar.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) setMyboxTab(b.dataset.tab); });
            bar.addEventListener('keydown', e => {
                if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
                const i = MYBOX_TABS.findIndex(t => t.id === myboxTab); const n = MYBOX_TABS[(i + (e.key === 'ArrowRight' ? 1 : MYBOX_TABS.length - 1)) % MYBOX_TABS.length];
                setMyboxTab(n.id); document.getElementById(`mybox-tab-${n.id}`)?.focus();
            });
            setMyboxTab(myboxTab, false);
        }
        // 예상 못 한 오류: 멈춘 화면 대신 한 번만 '새로고침' 안내 + 기기 안에 최근 오류 5개 기록 (개인 내용 없이 메시지·위치만)
        let errorNoticeShown = false;
        function noteAppError(message, where) {
            const msg = String(message || '').slice(0, 200);
            if (!msg || /ResizeObserver loop|Script error\.?$/i.test(msg)) return; // 브라우저 경고·다른 사이트 스크립트 오류는 무시
            try { const list = JSON.parse(localStorage.getItem('gb1000_errors') || '[]'); list.unshift({ at: new Date().toISOString(), msg, where: String(where || '').slice(0, 120), view: router?.current || '' }); localStorage.setItem('gb1000_errors', JSON.stringify(list.slice(0, 5))); } catch (_) {}
            if (errorNoticeShown) return; errorNoticeShown = true;
            const bar = document.createElement('div');
            bar.setAttribute('role', 'alert');
            bar.className = 'app-error-bar fixed left-3 right-3 md:left-auto md:right-6 md:w-[380px] top-20 z-[60] p-3 rounded-2xl bg-white dark:bg-slate-800 border border-rose-300 dark:border-rose-700 shadow-xl text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2';
            bar.innerHTML = '<span class="flex-1 min-w-0"><b class="text-rose-700 dark:text-rose-300">문제가 생겼어요.</b> 새로고침하면 대부분 해결돼요. 저장한 자료는 그대로예요.</span><button type="button" class="shrink-0 min-h-[40px] px-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold" data-on-click="reloadPage()">새로고침</button><button type="button" class="shrink-0 min-w-[40px] min-h-[40px] rounded-xl text-slate-500" aria-label="닫기" data-on-click="removeParent(this)">✕</button>';
            document.body.appendChild(bar);
        }
        window.addEventListener('error', e => { if (e.filename && !e.filename.startsWith(location.origin)) return; noteAppError(e.message, `${(e.filename || '').split('/').pop()}:${e.lineno || ''}`); });
        window.addEventListener('unhandledrejection', e => { const r = e.reason; noteAppError(r && (r.message || r), 'promise'); });
        // 옆으로 넘기는 버튼 줄(.scroll-fade): 끝까지 넘기면 오른쪽 흐림을 없앰
        function updateScrollFade(el) { el.classList.toggle('at-end', el.scrollLeft + el.clientWidth >= el.scrollWidth - 2); }
        document.addEventListener('scroll', e => { if (e.target.classList?.contains('scroll-fade')) updateScrollFade(e.target); }, true);
        new MutationObserver(() => document.querySelectorAll('.scroll-fade').forEach(updateScrollFade)).observe(document.getElementById('app-view') || document.body, { childList: true, subtree: true });
        // 검색 '도구 ▾' 메뉴: 바깥을 누르거나 Esc를 누르면 닫기
        document.addEventListener('click', e => {
            document.querySelectorAll('details.search-tools-menu[open]').forEach(d => { if (!d.contains(e.target) || e.target.closest('.search-tools-pop button')) d.open = false; });
        });
        document.addEventListener('keydown', e => {
            if (e.key !== 'Escape') return;
            const open = document.querySelectorAll('details.search-tools-menu[open]');
            open.forEach(d => { d.open = false; d.querySelector('summary')?.focus(); });
            if (open.length) e.stopPropagation(); // 메뉴만 닫고 용어 창은 그대로
        });
        function setMyboxTab(id, remember = true) {
            if (!MYBOX_TABS.some(t => t.id === id)) id = 'mine';
            myboxTab = id;
            if (remember) { try { sessionStorage.setItem('gb1000_mybox_tab', id); } catch (_) {} }
            document.querySelectorAll('.mybox-tab').forEach(b => { const on = b.dataset.tab === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
            document.querySelectorAll('[data-mybox-only]').forEach(el => { el.hidden = el.dataset.myboxOnly !== id; }); // 큰 세팅 버튼은 '내 자료' 탭에서만 (설정 탭엔 같은 입력칸이 있음)
            document.querySelectorAll('[data-mybox-tab]:not([data-mybox-tab="mine-empty"])').forEach(c => { c.hidden = c.dataset.myboxTab !== id; c.setAttribute('role', 'tabpanel'); c.setAttribute('aria-labelledby', `mybox-tab-${c.dataset.myboxTab}`); });
        }
        async function updateOfflineStatus() {
            const label = document.getElementById('offline-status'); if (!label) return;
            if (!('caches' in window)) { label.textContent = '이 브라우저에서는 오프라인 상태를 확인할 수 없습니다.'; return; }
            try {
                const keys = (await caches.keys()).filter(k => k.startsWith('gb1000-v'));
                if (!keys.length) {
                    label.textContent = '오프라인 열람 자료를 아직 모두 저장하지 못했습니다. 온라인에서 다시 열어 주세요.';
                    return;
                }
                const cacheName = keys.sort((a, b) => (parseInt(b.slice(8), 10) || 0) - (parseInt(a.slice(8), 10) || 0))[0];
                const cache = await caches.open(cacheName);
                const required = ['./index.html', './css/app.css', './js/data.js', './js/app-1-core.js', './js/app-2-home.js', './js/app-3-tools.js', './js/app-4-learn.js', './js/app-5-records.js', './js/app-6-shell.js', './js/app-7-school.js', './js/app-8-season.js', './terms.json', './data/legacy-map.json', './data/public-links.json', './data/content-meta.json'];
                const found = await Promise.all(required.map(path => cache.match(new URL(path, location.href))));
                label.textContent = found.every(Boolean) ? '이 기기에 핵심 자료가 저장되어 오프라인 열람을 준비했습니다.' : '오프라인 열람 자료를 아직 모두 저장하지 못했습니다. 온라인에서 다시 열어 주세요.';
            } catch (_) { label.textContent = '오프라인 상태를 확인하지 못했습니다.'; }
        }

        // --- 공통 및 시스템 기능 ---
        function setThemeMode(mode, silent = false) {
            Storage.set('theme_mode', mode); applyThemeMode();
            if (!silent) showToast('테마 변경 완료', 'info');
            // 교직함 화면일 때만 버튼 상태 갱신 (다른 화면의 입력·퀴즈 진행 상태가 초기화되지 않도록)
            if (router.current === 'mybox') router.render();
        }
        function toggleQuickDarkMode() { setThemeMode(document.documentElement.classList.contains('dark') ? 'light' : 'dark', true); }
        function updateThemeToggleLabels() {
            const label = document.documentElement.classList.contains('dark') ? '라이트 모드' : '다크 모드';
            document.querySelectorAll('[data-theme-toggle]').forEach(button => {
                button.textContent = label;
                button.setAttribute('aria-label', `${label}로 전환`);
            });
        }
        function applyThemeMode() {
            const mode = Storage.get('theme_mode', 'light');
            if(mode==='dark' || (mode==='system' && window.matchMedia('(prefers-color-scheme: dark)').matches)) document.documentElement.classList.add('dark');
            else document.documentElement.classList.remove('dark');
            updateThemeToggleLabels();
        }
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if(Storage.get('theme_mode')==='system') applyThemeMode(); });

        // 이 앱의 저장 데이터를 백업 (상담 기록은 개인정보라 제외 → 상담 기록장의 암호화 백업 이용)
        const BACKUP_EXCLUDE = ['counsel_records'];
        const BACKUP_TYPES = {
            bookmarks:'array', recent_views:'array', quiz_wrongs:'array', learned_cards:'array', quiz_history:'array', recent_searches:'array',
            year_task_dates:'object', board_title:'string', board_tasks:'object', custom_templates:'array', settings:'object',
            class_names:'string', seat_opts:'object', seat_result:'object', pick_norepeat:'boolean', timetable:'object',
            record_drafts:'object', record_limits:'object', record_my_phrases:'array', counsel_schedule_opts:'object',
            theme_mode:'string', ics_year:'number', situation_runs:'object', start_courses:'object', reply_deadlines:'array', attendance_evidence:'array',
            school_pack:'object', ask_notes:'array'
        };
        for (let month = 1; month <= 12; month++) BACKUP_TYPES[`checklist_${month}`] = 'object';
        BACKUP_TYPES.checklist_archive = 'object';
        const BACKUP_MAX_BYTES = 20 * 1024 * 1024;
        function validBackupDate(value) {
            if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
            const [year, month, day] = value.split('-').map(Number);
            const date = new Date(Date.UTC(year, month - 1, day));
            return date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month && date.getUTCDate() === day;
        }
        // 출결 증빙 (학생 이름·결석 종류·기간·서류 받음 여부) — 개인 기록 잠금 대상
        const ATT_KINDS = {
            sick: { label: '질병 결석', docs: '결석 신고서와 의사 진단서·의견서 등. 상습적이지 않은 2일 이내 결석은 보호자 의견서·처방전·담임 확인서 등 가능', days: 5 },
            approved: { label: '출석 인정 결석', docs: '사유 증빙 (경조사 확인서·감염병 진단서·대회 공문 등)', days: 5 },
            trip: { label: '교외체험학습', docs: '사전 신청서 + 다녀온 뒤 체험학습 보고서', days: 7 },
            unexcused: { label: '미인정 결석', docs: '보호자 확인·연락 기록 (안전 확인 절차)', days: 1 },
            partial: { label: '지각·조퇴·결과', docs: '사유에 따라 보호자 확인서 또는 진료확인서', days: 5 }
        };
        function validAttendanceRecord(r) {
            return !!r && typeof r === 'object' && !Array.isArray(r) && typeof r.id === 'string' && r.id.length <= 40 && typeof r.student === 'string' && r.student.length <= 30
                && Object.prototype.hasOwnProperty.call(ATT_KINDS, r.kind) && validBackupDate(r.from) && validBackupDate(r.to) && r.from <= r.to && typeof r.received === 'boolean';
        }
        function validBackupValue(key, value) {
            const type = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
            if (type !== BACKUP_TYPES[key]) return false;
            if (key === 'theme_mode' && !['light','dark','system'].includes(value)) return false;
            if (key === 'school_pack') return !!sanitizeSchoolPack(value);
            if (key === 'ask_notes') return value.length <= 100 && value.every(n => n && typeof n === 'object' && !Array.isArray(n) && ['id', 'text', 'who'].every(f => typeof n[f] === 'string') && typeof n.done === 'boolean' && (n.at === undefined || validBackupDate(n.at)));
            if (key === 'ics_year' && (!Number.isInteger(value) || value < 1900 || value > 2200)) return false;
            if (['bookmarks','recent_views','quiz_wrongs','learned_cards'].includes(key) && !value.every(id => Number.isInteger(id) && id > 0 && id <= 1000000)) return false;
            if (key === 'checklist_archive') return Object.entries(value).length <= 5 && Object.entries(value).every(([y, months]) => /^\d{4}$/.test(y) && months && typeof months === 'object' && !Array.isArray(months) && Object.entries(months).every(([m, st]) => /^(?:[1-9]|1[0-2])$/.test(m) && st && typeof st === 'object' && !Array.isArray(st) && Object.entries(st).every(([i, d]) => /^\d+$/.test(i) && typeof d === 'boolean')));
            if (key.startsWith('checklist_') && !Object.entries(value).every(([index, done]) => /^\d+$/.test(index) && typeof done === 'boolean')) return false;
            if (key === 'recent_searches' && !value.every(query => typeof query === 'string')) return false;
            if (key === 'custom_templates' && !value.every(item => item && typeof item === 'object' && !Array.isArray(item) && ['id','title','content'].every(field => typeof item[field] === 'string'))) return false;
            if (key === 'settings' && !Object.entries(value).every(([name, field]) => typeof field === 'string'
                || (['weeklyReminder', 'usageStats'].includes(name) && typeof field === 'boolean')
                || (name === 'calendar' && field && typeof field === 'object' && !Array.isArray(field) && Object.values(field).every(validBackupDate)))) return false;
            if (key === 'start_courses' && !(Object.keys(value).every(k => ['active', 'done'].includes(k)) && (value.active === undefined || typeof value.active === 'string') && (value.done === undefined || (value.done && typeof value.done === 'object' && !Array.isArray(value.done) && Object.values(value.done).every(m => m && typeof m === 'object' && !Array.isArray(m) && Object.values(m).every(v => v === true)))))) return false;
            if (key === 'situation_runs' && !Object.values(value).every(run => run && typeof run === 'object' && !Array.isArray(run) && typeof run.startedAt === 'string' && run.checks && typeof run.checks === 'object' && Object.values(run.checks).every(t => typeof t === 'string'))) return false;
            if (key === 'record_limits' && !Object.values(value).every(limit => Number.isInteger(limit) && limit > 0)) return false;
            if (key === 'year_task_dates' && !Object.values(value).every(validBackupDate)) return false;
            if (key === 'seat_result' && value.date !== undefined && !validBackupDate(value.date)) return false;
            if (key === 'counsel_schedule_opts' && (value.from && !validBackupDate(value.from) || value.to && !validBackupDate(value.to))) return false;
            if (key === 'record_drafts' && !Object.values(value).every(text => typeof text === 'string')) return false;
            if (key === 'record_my_phrases' && !value.every(text => typeof text === 'string')) return false;
            if (key === 'reply_deadlines' && !(value.length <= 30 && value.every(r => r && typeof r === 'object' && !Array.isArray(r) && typeof r.title === 'string' && r.title.length <= 60 && validBackupDate(r.date) && typeof r.done === 'boolean'))) return false;
            if (key === 'attendance_evidence' && !(value.length <= 500 && value.every(validAttendanceRecord))) return false;
            return true;
        }
        function validateBackup(data) {
            if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('자료 형식이 올바르지 않습니다.');
            const entries = Object.entries(data);
            if (!entries.length) throw new Error('가져올 자료가 없습니다.');
            let count = 0;
            const visit = (value, depth) => {
                if (depth > 20) throw new Error('자료 구조가 너무 깊습니다.');
                if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
                    if (['__proto__','prototype','constructor'].includes(key)) throw new Error('안전하지 않은 자료 이름이 있습니다.');
                    if (++count > 20000) throw new Error('자료 항목이 20,000개를 넘습니다.');
                    visit(child, depth + 1);
                }
            };
            for (const [key, value] of entries) {
                if (!Object.prototype.hasOwnProperty.call(BACKUP_TYPES, key)) throw new Error(`지원하지 않는 자료 항목: ${key.slice(0, 60)}`);
                if (!validBackupValue(key, value)) throw new Error(`자료 형식 오류: ${key}`);
                visit(value, 0);
            }
            return entries;
        }
        function parseBackup(raw) {
            if (new TextEncoder().encode(raw).length > BACKUP_MAX_BYTES) throw new Error('백업 자료가 20 MiB를 넘습니다.');
            const payload = JSON.parse(raw);
            if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('백업 형식이 올바르지 않습니다.');
            const wrapped = Object.prototype.hasOwnProperty.call(payload, 'data');
            if (wrapped && (payload.app !== 'gyojik-baekseo-1000' || payload.version !== 3)) throw new Error('앱 또는 백업 버전이 다릅니다.');
            return validateBackup(wrapped ? payload.data : payload);
        }
        function backupData() {
            const data = {};
            Storage.error = null;
            const keys = Storage.ownKeys().filter(key => !BACKUP_EXCLUDE.includes(key) && !Vault.protects(key));
            if (Storage.error) { showToast('저장소 목록을 읽지 못해 백업을 중지했습니다.', 'error'); return; }
            for (const k of keys) {
                if (!Object.prototype.hasOwnProperty.call(BACKUP_TYPES, k)) continue;
                Storage.error = null;
                const val = Storage.get(k, null);
                if (Storage.error) { showToast('읽을 수 없는 자료가 있어 백업을 중지했습니다.', 'error'); return; }
                if (val !== null && val !== undefined) data[k] = val;
            }
            const today = ymd(new Date());
            data.settings = { ...(data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings) ? data.settings : getSettings()), lastBackupAt: today };
            const payload = { app: 'gyojik-baekseo-1000', version: 3, exportedAt: new Date().toISOString(), data };
            try {
                validateBackup(data);
                const json = JSON.stringify(payload);
                if (new TextEncoder().encode(json).length > BACKUP_MAX_BYTES) throw new Error('백업 크기가 20 MiB를 넘습니다.');
                saveSetting('lastBackupAt', today);
                downloadFile(`baekseo_backup_${today}.json`, json, 'application/json');
                showToast('백업 파일을 만들었습니다. 다운로드 위치를 확인해 주세요.', 'success');
                if (router.current === 'mybox') router.render();
            } catch (err) { showToast(err.message, 'error'); }
        }

        function restoreData(e) {
            const f = e.target.files[0]; if(!f) return;
            e.target.value = '';
            if (f.size > BACKUP_MAX_BYTES) { showToast('백업 파일은 20 MiB 이하여야 합니다.', 'error'); return; }
            const r = new FileReader();
            r.onload = ev => {
                try {
                    const entries = parseBackup(String(ev.target.result));
                    if (Vault.isLocked() && entries.some(([key]) => Vault.KEYS.includes(key))) { showToast('개인 기록 잠금을 먼저 풀고 다시 가져와 주세요.', 'error'); return; }
                    const existing = new Set(Storage.ownKeys());
                    const conflicts = entries.filter(([key]) => existing.has(key)).length;
                    if (!confirm(`${entries.length}종류의 자료를 가져옵니다. 기존 자료 ${conflicts}종류는 교체됩니다. 계속할까요?`)) return;
                    const applied = [], failed = [];
                    for (const [key, value] of entries) (Storage.set(key, value) ? applied : failed).push(key);
                    if (failed.length) {
                        showToast(`일부만 적용됐습니다. 적용 ${applied.length}종류, 실패 ${failed.length}종류. 파일을 보관하고 다시 시도해 주세요.`, 'error');
                        return;
                    }
                    showToast('복원했습니다. 화면을 새로고침합니다.'); setTimeout(()=>window.location.reload(), 1000);
                } catch(err) { showToast(err.message || '올바른 백업 파일이 아닙니다.', 'error'); }
            };
            r.onerror = () => showToast('백업 파일을 읽지 못했습니다.', 'error');
            r.readAsText(f);
        }

        // 통합 암호화 백업 본문 만들기 (파일 저장·QR 전송 공용). compress: 지원 브라우저에서 deflate로 줄여 QR 장수를 줄임
        async function buildFullEncryptedBackup(pw, { compress = false } = {}) {
            if (pw.length < 8) { showToast('비밀번호를 8자 이상 입력해 주세요.', 'error'); return null; }
            if (!cryptoReady()) return null;
            if (Vault.isLocked()) { showToast('개인 기록 잠금을 먼저 풀어야 상담 기록까지 백업할 수 있어요.', 'error'); router.navigate('counsel'); return null; }
            const general = {};
            Storage.error = null;
            const keys = Storage.ownKeys().filter(key => !BACKUP_EXCLUDE.includes(key));
            if (Storage.error) { showToast('저장소 목록을 읽지 못해 백업을 중지했습니다.', 'error'); return null; }
            for (const k of keys) {
                if (Object.prototype.hasOwnProperty.call(BACKUP_TYPES, k)) {
                    Storage.error = null;
                    const val = Storage.get(k, null);
                    if (Storage.error) { showToast('읽을 수 없는 자료가 있어 백업을 중지했습니다.', 'error'); return null; }
                    if (val !== null && val !== undefined) general[k] = val;
                }
            }
            const today = ymd(new Date());
            general.settings = { ...(general.settings && typeof general.settings === 'object' && !Array.isArray(general.settings) ? general.settings : getSettings()), lastBackupAt: today };
            const counsel = getCounsel();
            try {
                validateBackup(general);
                const iterations = 250000; const salt = crypto.getRandomValues(new Uint8Array(16)); const iv = crypto.getRandomValues(new Uint8Array(12));
                const key = await deriveKey(pw, salt, iterations);
                let plain = new TextEncoder().encode(JSON.stringify({ general, counsel, exportedAt: new Date().toISOString() }));
                const z = compress && typeof CompressionStream === 'function' ? 'deflate-raw' : null;
                if (z) plain = new Uint8Array(await new Response(new Blob([plain]).stream().pipeThrough(new CompressionStream(z))).arrayBuffer());
                const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
                return { today, text: JSON.stringify({ app: 'gyojik-baekseo-1000', type: 'full-encrypted', v: 1, kdf: 'PBKDF2-SHA256', iterations, salt: bufToB64(salt), iv: bufToB64(iv), ...(z ? { z } : {}), data: bufToB64(ct) }) };
            } catch (err) { showToast(err.message || '통합 암호화 백업 중 오류가 발생했습니다.', 'error'); return null; }
        }
        async function exportFullEncryptedBackup() {
            const r = await buildFullEncryptedBackup(document.getElementById('full-backup-pw')?.value || '');
            if (!r) return;
            saveSetting('lastBackupAt', r.today);
            downloadFile(`교직백서_통합암호화백업_${r.today}.json`, r.text, 'application/json');
            showToast('모든 데이터와 상담 기록을 통합 암호화 백업했습니다!', 'success');
            if (router.current === 'mybox') router.render();
        }

        // ---- QR로 옮기기: 통합 암호화 백업을 QR 여러 장으로 보여 주고, 다른 기기 카메라로 모아 복원 (서버 거치지 않음) ----
        // 라이브러리는 저장소 안(vendor/qr, qrcode-generator 1.4.4·jsQR 1.4.0)에 두고, 이 기능을 쓸 때만 무결성 검사로 불러옴
        const QR_LIBS = {
            gen: { url: 'vendor/qr/qrcode.js', integrity: 'sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k', global: 'qrcode' },
            read: { url: 'vendor/qr/jsQR.js', integrity: 'sha384-b5Ya4Bq3qCyz39m2ISh+4DxjAIljdeFwK/BsXLuj9gugaNwAcj/ia15fxNZL9Nlx', global: 'jsQR' }
        };
        const qrLibPromises = {};
        function loadQrLib(name) {
            const lib = QR_LIBS[name];
            if (window[lib.global]) return Promise.resolve(window[lib.global]);
            if (!qrLibPromises[name]) qrLibPromises[name] = new Promise((resolve, reject) => {
                const el = document.createElement('script'); el.src = lib.url; el.integrity = lib.integrity; el.crossOrigin = 'anonymous';
                el.onload = () => window[lib.global] ? resolve(window[lib.global]) : reject(new Error('load'));
                el.onerror = () => { delete qrLibPromises[name]; el.remove(); reject(new Error('load')); };
                document.head.appendChild(el);
            });
            return qrLibPromises[name];
        }
        const QR_CHUNK = 450, QR_MAX_FRAMES = 120;
        let qrSendTimer = null, qrRecv = null;
        function qrFrameSvg(text) {
            const q = window.qrcode(0, 'L'); q.addData(text, 'Byte'); q.make();
            return q.createSvgTag({ cellSize: 4, margin: 4, scalable: true }).replace('<svg ', '<svg class="w-full h-auto bg-white" role="img" aria-label="백업 QR 코드" ');
        }
        function stopQrTransfer() {
            clearInterval(qrSendTimer); qrSendTimer = null;
            if (qrRecv) { qrRecv.stopped = true; qrRecv.stream?.getTracks().forEach(t => t.stop()); qrRecv = null; }
        }
        async function openQrSend() {
            const r = await buildFullEncryptedBackup(document.getElementById('full-backup-pw')?.value || '', { compress: true }); if (!r) return;
            try { await loadQrLib('gen'); } catch (_) { showToast('QR 도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.', 'error'); return; }
            const id = Math.random().toString(36).slice(2, 6), n = Math.ceil(r.text.length / QR_CHUNK);
            if (n > QR_MAX_FRAMES) { showToast(`백업이 커서 QR ${n}장이 필요해요. 파일로 옮겨 주세요(통합 암호화 백업).`, 'error'); return; }
            const frames = Array.from({ length: n }, (_, i) => `GB1|${id}|${i + 1}|${n}|${r.text.slice(i * QR_CHUNK, (i + 1) * QR_CHUNK)}`);
            const m = document.getElementById('setup-wizard-modal'); const c = document.getElementById('setup-wizard-content'); if (!m || !c) return;
            stopQrTransfer();
            c.innerHTML = `
                <div class="space-y-3">
                    <div class="flex items-start justify-between gap-3">
                        <div><h3 id="setup-wizard-title" class="text-xl font-black text-slate-900 dark:text-white">QR로 보내기</h3><p class="text-xs text-slate-600 dark:text-slate-300 mt-1">받을 기기에서 <b>나의 교직함 › QR로 받기</b>를 열고 이 화면을 비추세요. QR ${n}장이 차례로 바뀌며, 순서와 상관없이 모이면 복원돼요. 받을 때 <b>같은 비밀번호</b>를 넣어야 해요.</p></div>
                        <button type="button" data-act="closeSetupWizard" aria-label="닫기" class="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <div id="qr-send-box" class="mx-auto w-full max-w-[360px] rounded-xl overflow-hidden border border-slate-200"></div>
                    <div class="flex items-center justify-center gap-3 text-sm font-bold text-slate-700 dark:text-slate-200"><button type="button" id="qr-prev" aria-label="이전 장" class="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700">‹</button><span id="qr-count" aria-live="polite">1 / ${n}</span><button type="button" id="qr-next" aria-label="다음 장" class="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700">›</button><button type="button" id="qr-play" class="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700">일시정지</button></div>
                    <p class="text-[11px] text-slate-500 dark:text-slate-400 text-center">QR 안의 자료는 비밀번호로 암호화되어 있어요. 화면 밝기를 높이면 더 잘 읽혀요.</p>
                </div>`;
            let i = 0, playing = true;
            const show = () => { const box = document.getElementById('qr-send-box'); if (!box || m.classList.contains('hidden')) { stopQrTransfer(); return; } box.innerHTML = qrFrameSvg(frames[i]); document.getElementById('qr-count').textContent = `${i + 1} / ${n}`; };
            document.getElementById('qr-prev').onclick = () => { i = (i - 1 + n) % n; show(); };
            document.getElementById('qr-next').onclick = () => { i = (i + 1) % n; show(); };
            document.getElementById('qr-play').onclick = e => { playing = !playing; e.target.textContent = playing ? '일시정지' : '자동 넘김'; };
            m.classList.remove('hidden'); show();
            if (n > 1) qrSendTimer = setInterval(() => { if (m.classList.contains('hidden')) { stopQrTransfer(); return; } if (playing) { i = (i + 1) % n; show(); } }, 1300);
        }
        async function openQrReceive() {
            if (!navigator.mediaDevices?.getUserMedia) { showToast('이 브라우저에서는 카메라를 쓸 수 없어요.', 'error'); return; }
            const m = document.getElementById('setup-wizard-modal'); const c = document.getElementById('setup-wizard-content'); if (!m || !c) return;
            stopQrTransfer();
            const pw0 = document.getElementById('full-backup-pw')?.value || '';
            c.innerHTML = `
                <div class="space-y-3">
                    <div class="flex items-start justify-between gap-3">
                        <div><h3 id="setup-wizard-title" class="text-xl font-black text-slate-900 dark:text-white">QR로 받기</h3><p class="text-xs text-slate-600 dark:text-slate-300 mt-1">보내는 기기의 QR 화면을 카메라에 비추세요. 장이 모두 모이면 비밀번호로 풀어 복원해요.</p></div>
                        <button type="button" data-act="closeSetupWizard" aria-label="닫기" class="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <label class="block text-xs font-bold text-slate-700 dark:text-slate-200">백업 비밀번호<input id="qr-recv-pw" type="password" autocomplete="current-password" value="${escapeHTML(pw0)}" class="mt-1 w-full p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100"></label>
                    <video id="qr-video" class="w-full max-h-[45vh] rounded-xl bg-black object-cover" playsinline muted></video>
                    <p id="qr-recv-status" class="text-sm font-bold text-slate-800 dark:text-slate-100 text-center" aria-live="polite">카메라를 켜는 중…</p>
                    <div id="qr-recv-bar" class="flex flex-wrap gap-0.5 justify-center"></div>
                </div>`;
            m.classList.remove('hidden');
            const state = qrRecv = { parts: new Map(), id: '', n: 0, stopped: false, stream: null };
            const status = t => { const el = document.getElementById('qr-recv-status'); if (el) el.textContent = t; };
            try { state.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); }
            catch (_) { status('카메라를 켜지 못했어요. 브라우저의 카메라 권한을 허용해 주세요.'); qrRecv = null; return; }
            if (state.stopped) { state.stream.getTracks().forEach(t => t.stop()); return; }
            const video = document.getElementById('qr-video'); video.srcObject = state.stream; await video.play().catch(() => {});
            let detector = null;
            try { if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) detector = new BarcodeDetector({ formats: ['qr_code'] }); } catch (_) {}
            if (!detector) { try { await loadQrLib('read'); } catch (_) { status('QR 읽기 도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'); stopQrTransfer(); return; } }
            const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d', { willReadFrequently: true });
            status('QR을 비춰 주세요');
            const accept = text => {
                const mt = /^GB1\|([a-z0-9]{1,8})\|(\d{1,3})\|(\d{1,3})\|([\s\S]*)$/.exec(text || ''); if (!mt) return;
                const [, id, iStr, nStr, part] = mt; const i = Number(iStr), n = Number(nStr);
                if (!n || n > QR_MAX_FRAMES || i < 1 || i > n) return;
                if (state.id !== id) { state.id = id; state.n = n; state.parts.clear(); }
                state.parts.set(i, part);
                const bar = document.getElementById('qr-recv-bar');
                if (bar) bar.innerHTML = Array.from({ length: n }, (_, k) => `<span class="w-2.5 h-2.5 rounded-sm ${state.parts.has(k + 1) ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'}"></span>`).join('');
                status(`받은 장 ${state.parts.size} / ${n}`);
            };
            const tick = async () => {
                if (state.stopped || m.classList.contains('hidden')) { stopQrTransfer(); return; }
                if (video.readyState >= 2 && video.videoWidth) {
                    try {
                        if (detector) (await detector.detect(video)).forEach(code => accept(code.rawValue));
                        else {
                            const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
                            canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
                            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
                            const code = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
                            if (code) accept(code.data);
                        }
                    } catch (_) {}
                }
                if (state.n && state.parts.size === state.n) {
                    const text = Array.from({ length: state.n }, (_, k) => state.parts.get(k + 1)).join('');
                    stopQrTransfer(); status('모두 받았어요. 복원하는 중…');
                    const ok = await restoreFullEncryptedBackupText(text, document.getElementById('qr-recv-pw')?.value || '');
                    if (!ok) status('복원하지 못했어요. 비밀번호를 확인하고 다시 받아 주세요.');
                    return;
                }
                setTimeout(tick, 150);
            };
            tick();
        }
        async function importFullEncryptedBackup(e) {
            const f = e.target.files[0]; e.target.value = ''; if (!f) return;
            await restoreFullEncryptedBackupText(await f.text(), document.getElementById('full-backup-pw')?.value || '');
        }
        async function restoreFullEncryptedBackupText(text, pw) {
            if (!pw) { showToast('백업할 때 설정한 비밀번호를 먼저 입력해 주세요.', 'error'); return false; }
            if (!cryptoReady()) return false;
            try {
                const env = JSON.parse(text);
                if (!env || env.type !== 'full-encrypted') { showToast('통합 암호화 백업 파일이 아닙니다.', 'error'); return false; }
                if (env.z && (env.z !== 'deflate-raw' || typeof DecompressionStream !== 'function')) { showToast('이 브라우저에서는 압축된 백업을 열 수 없어요. 최신 브라우저로 시도해 주세요.', 'error'); return false; }
                let plain;
                try {
                    const key = await deriveKey(pw, b64ToBuf(env.salt), env.iterations || 250000);
                    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBuf(env.iv) }, key, b64ToBuf(env.data));
                } catch (_) { showToast('비밀번호가 틀렸거나 파일이 손상되었습니다.', 'error'); return false; }
                if (env.z) plain = await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream(env.z))).arrayBuffer();
                const payload = JSON.parse(new TextDecoder().decode(plain));
                if (Vault.isLocked()) { showToast('개인 기록 잠금을 먼저 풀고 다시 가져와 주세요.', 'error'); return; }
                const generalEntries = payload.general && Object.keys(payload.general).length ? validateBackup(payload.general) : [];
                const counselList = Array.isArray(payload.counsel) ? payload.counsel : [];
                if (!confirm(`일반 자료 ${generalEntries.length}종류와 상담 기록 ${counselList.length}건을 복원할까요?`)) return false;
                const failed = [];
                for (const [k, v] of generalEntries) if (!Storage.set(k, v)) failed.push(k);
                if (counselList.length) {
                    const map = new Map(getCounsel().map(r => [r.id, r]));
                    counselList.forEach(r => { if (r && r.id) map.set(r.id, r); });
                    if (!saveCounsel([...map.values()])) failed.push('counsel_records');
                }
                if (failed.length) {
                    showToast(`일부 자료를 저장하지 못했습니다(${failed.length}종류). 다시 시도해 주세요.`, 'error');
                    return;
                }
                showToast('통합 백업을 복원했습니다. 화면을 새로고침합니다.');
                setTimeout(() => window.location.reload(), 900);
                return true;
            } catch (err) { showToast(err.message || '백업 파일을 읽지 못했습니다.', 'error'); return false; }
        }
