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
const ctx = vm.createContext({ console, Storage: { get: (k, d) => k in store ? store[k] : d, set: (k, v) => { store[k] = structuredClone(v); return true; } }, showToast() {}, atob, btoa, TextEncoder, TextDecoder });
vm.runInContext(between('function pad2(', '// 우리 학교 학사일정') + between('const BACKUP_EXCLUDE', 'function backupData') + fs.readFileSync(new URL('../js/app-7-school.js', import.meta.url), 'utf8'), ctx);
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
console.log('School pack checks passed: .ics ranges/recurrence, storage limit, editor lines, contact matching, agenda, backup format');
