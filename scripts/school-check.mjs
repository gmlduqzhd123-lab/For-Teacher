#!/usr/bin/env node
// 우리 학교 팩 점검 (빌드·브라우저 없이): 학사일정 파일 해석, 여러 날·반복 일정, 담당자 연결, 저장 한도, 백업 형식
process.env.TZ = 'Asia/Seoul';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { APP_PARTS } from './app-parts.mjs';

const all = APP_PARTS.map(f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).join('\n');
const between = (a, b) => { const i = all.indexOf(a), j = all.indexOf(b, i); assert(i >= 0 && j > i, `코드 구간을 찾지 못함: ${a}`); return all.slice(i, j); };
const store = {};
const ctx = vm.createContext({ console, Storage: { get: (k, d) => k in store ? store[k] : d, set: (k, v) => { store[k] = structuredClone(v); return true; } }, showToast() {}, getSettings: () => store.settings || {}, getClassNames: () => classNames, Intl, atob, btoa, TextEncoder, TextDecoder });
let classNames = [];
vm.runInContext(between('function bareName(', 'function splitNames(') + between('const LONG_SURNAMES', 'function classRoster(') + between('function pad2(', 'function koreanDate(') + between('const BACKUP_EXCLUDE', 'function backupData') + ['app-7-school', 'app-8-season'].map(f => fs.readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8')).join('\n'), ctx);
const run = code => JSON.parse(vm.runInContext(`JSON.stringify(${code})`, ctx) ?? 'null');
const ics = (...ev) => run(`parseICS(${JSON.stringify(['BEGIN:VCALENDAR', ...ev.flatMap(e => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n'))})`);
const dates = (...ev) => ics(...ev).events.map(e => e.end ? `${e.date}~${e.end}` : e.date);

// 1) .ics 해석
assert.deepEqual(ics(['DTSTART;VALUE=DATE:20270405', 'DTEND;VALUE=DATE:20270410', 'SUMMARY:상담주간\\, 1학', ' 기']).events, [{ date: '2027-04-05', title: '상담주간, 1학기', src: 'ics', end: '2027-04-09' }], '종일 일정의 끝은 하루 앞당김');
assert.deepEqual(dates(['DTSTART;VALUE=DATE:20270405', 'DTEND;VALUE=DATE:20270406', 'SUMMARY:하루']), ['2027-04-05']);
assert.deepEqual(dates(['DTSTART:20270405T090000', 'DTEND:20270407T120000', 'SUMMARY:수련회']), ['2027-04-05~2027-04-07']);
assert.deepEqual(dates(['DTSTART;VALUE=DATE:20270405', 'DURATION:P3D', 'SUMMARY:사흘']), ['2027-04-05~2027-04-07']);
assert.deepEqual(dates(['DTSTART:20270301T150000Z', 'SUMMARY:UTC']), ['2027-03-02'], 'UTC는 우리나라 날짜로');
assert.deepEqual(dates(['DTSTART:20270301T090000', 'RRULE:FREQ=WEEKLY;COUNT=4', 'SUMMARY:회의']), ['2027-03-01', '2027-03-08', '2027-03-15', '2027-03-22']);
assert.deepEqual(dates(['DTSTART;VALUE=DATE:20270302', 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;UNTIL=20270320', 'SUMMARY:격주']), ['2027-03-02', '2027-03-04', '2027-03-16', '2027-03-18']);
assert.deepEqual(dates(['DTSTART;VALUE=DATE:20270308', 'RRULE:FREQ=MONTHLY;BYDAY=2MO;COUNT=3', 'SUMMARY:둘째 월']), ['2027-03-08', '2027-04-12', '2027-05-10']);
assert.deepEqual(dates(['DTSTART;VALUE=DATE:20270326', 'RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=3', 'SUMMARY:마지막 금']), ['2027-03-26', '2027-04-30', '2027-05-28']);
assert.deepEqual(dates(['DTSTART;VALUE=DATE:20270131', 'RRULE:FREQ=MONTHLY;COUNT=3', 'SUMMARY:31일']), ['2027-01-31', '2027-03-31', '2027-05-31'], '없는 날짜는 건너뜀');
assert.deepEqual(dates(['DTSTART;VALUE=DATE:20270301', 'RRULE:FREQ=WEEKLY;COUNT=3', 'EXDATE;VALUE=DATE:20270308', 'SUMMARY:쉬는 주']), ['2027-03-01', '2027-03-15']);
assert.deepEqual(dates(['UID:a', 'DTSTART;VALUE=DATE:20270301', 'RRULE:FREQ=WEEKLY;COUNT=2', 'SUMMARY:회의'], ['UID:a', 'RECURRENCE-ID;VALUE=DATE:20270308', 'DTSTART;VALUE=DATE:20270309', 'SUMMARY:회의']), ['2027-03-01', '2027-03-09'], '옮긴 회차');
assert.deepEqual(dates(['DTSTART;VALUE=DATE:20270301', 'STATUS:CANCELLED', 'SUMMARY:취소']), []);
assert.deepEqual(dates(['DTSTART;VALUE=DATE:20270301', 'SUMMARY:알림', 'BEGIN:VALARM', 'SUMMARY:알림 글', 'DURATION:P9D', 'END:VALARM']), ['2027-03-01'], '알림 묶음은 무시');
assert.deepEqual([ics(['DTSTART;VALUE=DATE:20270301', 'RRULE:FREQ=MONTHLY;BYSETPOS=1;BYDAY=MO', 'SUMMARY:복잡'])].map(r => [r.events.length, r.skipped])[0], [1, 1]);

// 2) 저장 한도: 가까운 일정이 먼저 남아야 함
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const many = [...Array(50)].map((_, i) => ({ date: day(-i - 1), title: `지난 ${i}` })).concat([...Array(420)].map((_, i) => ({ date: day(i), title: `앞 ${i}` })));
const kept = run(`sanitizeSchoolPack({ events: ${JSON.stringify(many)} }).events`);
assert.equal(kept.length, 400); assert.equal(kept[0].title, '앞 0');

// 3) 편집 칸의 한 줄 형식
assert.deepEqual(run(`parsePackEvents('2027-04-12~2027-04-16 상담주간\\n2027.3.2 입학식\\n2027-05-01~5-03 짧은 표기\\n2027-04-16~2027-04-12 거꾸로')`), { list: [{ date: '2027-04-12', title: '상담주간', src: 'pack', end: '2027-04-16' }, { date: '2027-03-02', title: '입학식', src: 'pack' }, { date: '2027-05-01', title: '짧은 표기', src: 'pack', end: '2027-05-03' }], bad: ['2027-04-16~2027-04-12 거꾸로'] });

// 4) 담당자 연결
store.school_pack = { name: '', contacts: [{ duty: '학교 행사', who: 'A' }, { duty: '학생 생활', who: 'B' }, { duty: '학교폭력', who: 'C' }, { duty: '현장체험학습', who: 'D' }, { duty: '학적·전입', who: 'E' }], events: [] };
const who = t => run(`schoolContactsFor(${JSON.stringify(t)}).map(c => c.who)`);
assert.deepEqual(who('학교운영위원회 학교조직·행정 교무부'), []);
assert.deepEqual(who('학교폭력 전담기구'), ['C']);
assert.deepEqual(who('체험학습 실시 학년부장'), ['D']);
assert.deepEqual(who('전입 학생 등록'), ['E']);
assert.deepEqual(who('학교 행사 계획'), ['A']);

// 5) 홈 할 일: 이어지는 일정은 '진행 중'
store.school_pack = { contacts: [], events: [{ date: day(-2), end: day(2), title: '주간' }, { date: day(-1), title: '지난 일' }, { date: day(20), title: '먼 일' }] };
const agenda = run('schoolPackAgendaItems(parseYMD(ymd(new Date())))');
assert.equal(agenda.length, 1); assert.match(agenda[0].when, /^진행 중/);

// 6) 백업 형식
assert.equal(run(`validBackupValue('school_pack', ${JSON.stringify(store.school_pack)})`), true);
assert.equal(run(`validBackupValue('ask_notes', [{ id: 'q', text: 't', who: '', done: false }])`), true);
assert.equal(run(`validBackupValue('ask_notes', [{ text: 1 }])`), false);
// 7) 쉬는 날: 공휴일·대체공휴일·방학·재량휴업일
const off = d => run(`schoolDayOff(parseYMD('${d}'))`)?.title || null;
store.settings = {}; store.school_pack = null;
const expected = { // 관공서의 공휴일에 관한 규정으로 확인한 날짜
  '2026-12-25': '성탄절', '2027-01-01': '새해 첫날', '2027-02-08': '설날 연휴', '2027-02-09': '대체공휴일', '2027-03-01': '3·1절', '2027-05-05': '어린이날', '2027-05-13': '부처님오신날',
  '2027-08-16': '대체공휴일', '2027-09-14': '추석 연휴', '2027-09-15': '추석', '2027-09-16': '추석 연휴', '2027-10-04': '대체공휴일', '2027-10-11': '대체공휴일', '2027-12-27': '대체공휴일', '2028-01-26': '설날 연휴', '2028-05-02': '부처님오신날',
  '2027-05-01': '노동절', '2027-05-03': '대체공휴일', '2027-07-19': '대체공휴일', '2026-07-17': '제헌절', '2028-05-01': '노동절', '2025-05-06': '대체공휴일', '2025-05-07': null, '2025-10-08': '대체공휴일', '2025-03-03': '대체공휴일', '2025-05-01': null,
  '2028-10-05': '대체공휴일', '2028-10-06': null,
  '2027-03-02': null, '2027-05-14': null, '2027-06-07': null, '2027-09-17': null, '2027-04-01': null, '2027-04-03': '주말'
};
for (const [d, name] of Object.entries(expected)) assert.equal(off(d), name, `쉬는 날 ${d}`);
store.settings = { calendar: { summerStart: '2026-07-22', sem2Start: '2026-08-20', winterStart: '2026-12-31', winterEnd: '2027-02-01', yearEnd: '2027-02-12', sem1Start: '2027-03-02' } };
for (const [d, name] of Object.entries({ '2026-07-21': null, '2026-07-22': '여름방학', '2026-08-19': '여름방학', '2026-08-20': null, '2027-01-20': '겨울방학', '2027-02-01': null, '2027-02-12': null, '2027-02-15': '학년말 방학', '2027-03-02': null })) assert.equal(off(d), name, `방학 ${d}`);
store.settings = { calendar: { winterStart: '2027-01-08', yearEnd: '2027-01-07' } }; assert.equal(off('2027-02-24'), '학년말 방학', '1월에 종업식을 하는 학교'); assert.equal(off('2027-03-03'), null);
store.settings = { calendar: { winterStart: '2026-12-31', yearEnd: '2027-02-12' } }; assert.equal(off('2027-01-20'), '겨울방학'); assert.equal(off('2027-02-03'), null, '개학일을 모르면 28일까지만 방학으로 봄');
store.settings = { calendar: { summerStart: '2025-07-22', sem2Start: '2025-08-20' } }; assert.equal(off('2026-07-22'), null, '작년 날짜는 올해에 영향을 주지 않음');
store.settings = {}; store.school_pack = { contacts: [], events: [{ date: '2027-05-04', title: '재량휴업일' }, { date: '2027-05-06', title: '운동회' }, { date: '2027-07-21', end: '2027-08-18', title: '여름방학' }, { date: '2027-07-20', title: '여름방학식' }] };
assert.equal(off('2027-05-04'), '재량휴업일'); assert.equal(off('2027-05-06'), null); assert.equal(off('2027-07-20'), null); assert.equal(off('2027-08-10'), '여름방학');

// 8) 새 학년 준비를 권하는 때
const prep = (d, extra) => { store.settings = { className: '3학년 2반', ...extra }; return run(`yearPrepNeeded(new Date('${d}T09:00:00+09:00'))`); };
ctx.parseNameList = t => String(t || '').split(',').filter(Boolean); ctx.getTimetable = () => ({ grid: {} });
assert.equal(prep('2027-02-10'), false); assert.equal(prep('2027-02-20'), true); assert.equal(prep('2027-02-20', { yearPrepDone: '2027' }), false);
assert.equal(prep('2027-03-02', { yearRolledFrom: '2026' }), true); assert.equal(prep('2027-03-02'), false, '올해 처음 쓰는 선생님'); assert.equal(prep('2027-03-02', { yearRolledFrom: '2026', yearPrepLater: '2027-03-09' }), false); assert.equal(prep('2027-05-10', { yearRolledFrom: '2026' }), false);

assert.equal(run(`yearPrepYear(new Date('2026-12-26T09:00:00+09:00'))`), 2027, '연말에는 다음 학년도 준비'); assert.equal(run(`yearPrepYear(new Date('2027-01-10T09:00:00+09:00'))`), 2027); assert.equal(run(`yearPrepYear(new Date('2027-09-01T09:00:00+09:00'))`), 2027);
// 9) 물어볼 것 노트: 명단에 있는 학생 이름 가리기
classNames = ['김하늘', '이수']; assert.equal(run(`maskStudentNames('김하늘 연수 이수 문의')`), '○○ 연수 이수 문의');
classNames = ['1.김하늘', '2번 박바다']; assert.equal(run(`maskStudentNames('김하늘과 박바다 문의')`), '○○과 ○○ 문의', '번호를 붙인 명단');
classNames = ['강하늘', '정지우']; assert.equal(run(`maskStudentNames('하늘이가 강 하늘이고 지우는 지우개를 빌림')`), '○○이가 ○○이고 ○○는 지우개를 빌림', '성을 뺀 이름');
console.log('School pack checks passed: .ics ranges/recurrence, storage limit, editor lines, contact matching, agenda, backup format, days off, new school year, name masking');
