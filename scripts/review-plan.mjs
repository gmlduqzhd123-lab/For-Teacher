// 다시 확인할 날짜(recheckBy)를 정하는 규칙. 한날에 확인한 항목이 한꺼번에 '재확인 필요'가 되지 않게 주 단위로 나눔.
//   1) 해마다 새로 나오는 지침(schoolYear가 있는 근거) → 다음 학년도 3월 8일부터 6주
//   2) 보수·수당·세금 (해가 바뀔 때 자주 고쳐짐)          → 다음 1월 11일부터 3주
//   3) 그 밖의 법령                                        → 확인일 150일 뒤부터 17주 (많이 찾고 틀리면 곤란한 항목 먼저)
//   단, 근거 법이 바뀌는 날(data/law-status.json의 upcoming)이 그보다 먼저 오면 시행일부터 2주 안
import fs from 'node:fs';
const DAY = 86400000;
const iso = t => new Date(t).toISOString().slice(0, 10);
const at = s => Date.parse(`${s}T00:00:00Z`);
const PAY = /^(allowance-|reg-pay$|reg-allowance$|review-(seniority|paystep|allowances|performance-bonus|welfare)$|law-income-tax$)/;
export const schoolYearOf = date => Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 3 ? 1 : 0);

export function recheckWindow(record, meta) {
  const sources = record.sourceIds.map(id => meta.sources.find(s => s.id === id)).filter(Boolean);
  if (sources.some(s => s.schoolYear)) return { group: 'guide', start: `${schoolYearOf(record.checkedAt) + 1}-03-08`, weeks: 6 };
  if (sources.some(s => PAY.test(s.id))) {
    const y = Number(record.checkedAt.slice(0, 4));
    return { group: 'pay', start: record.checkedAt < `${y}-01-11` ? `${y}-01-11` : `${y + 1}-01-11`, weeks: 3 };
  }
  return { group: 'law', start: iso(at(record.checkedAt) + 150 * DAY), weeks: 17 };
}
const slots = w => Array.from({ length: w.weeks }, (_, n) => iso(at(w.start) + (n * 7 + 6) * DAY));
const weekKey = date => Math.floor((at(date) / DAY + 3) / 7); // 월요일에 시작하는 주 번호
const statusFile = new URL('../data/law-status.json', import.meta.url);
export const upcomingLaws = () => fs.existsSync(statusFile) ? JSON.parse(fs.readFileSync(statusFile, 'utf8')).upcoming || [] : [];
// 확인일 뒤에 시행되는 근거 법이 있으면 그 시행일
export const lawChangeDate = (id, record, upcoming) => upcoming.filter(u => u.items.includes(id) && u.date > record.checkedAt).map(u => u.date).sort()[0] || null;
const afterChange = date => [2, 9].map(n => iso(at(date) + n * DAY));
export function weeklyLoad(meta) {
  const load = new Map();
  for (const r of Object.values(meta.items)) if (r.recheckBy) load.set(weekKey(r.recheckBy), (load.get(weekKey(r.recheckBy)) || 0) + 1);
  return load;
}
// 한 항목: 정해진 기간에서 가장 한가한 주를 고름 (mark 때)
export function pickRecheck(id, meta, upcoming = upcomingLaws()) {
  const record = meta.items[id]; delete record.recheckBy;
  const load = weeklyLoad(meta), change = lawChangeDate(id, record, upcoming), days = slots(recheckWindow(record, meta));
  return (change && days[0] > change ? afterChange(change) : days).reduce((best, d) => (load.get(weekKey(d)) || 0) < (load.get(weekKey(best)) || 0) ? d : best);
}
// 전체: 우선 목록에 있는 항목부터 앞 주에 채움
export function planAll(meta, upcoming = upcomingLaws()) {
  const rank = new Map((meta.reviewPriority || []).map((e, n) => [e.id, n]));
  const groups = new Map();
  for (const [id, r] of Object.entries(meta.items)) {
    delete r.recheckBy; if (r.reviewStatus !== 'reviewed') continue;
    const w = recheckWindow(r, meta), key = `${w.group}|${w.start}`;
    if (!groups.has(key)) groups.set(key, { w, ids: [] }); groups.get(key).ids.push(id);
  }
  const load = new Map();
  for (const { w, ids } of [...groups.values()].sort((a, b) => b.ids.length - a.ids.length)) {
    const days = slots(w);
    ids.sort((a, b) => (rank.get(a) ?? 999) - (rank.get(b) ?? 999));
    ids.forEach((id, n) => {
      const change = lawChangeDate(id, meta.items[id], upcoming);
      const first = change && days.at(-1) > change ? afterChange(change) : n < days.length && rank.has(id) ? days.slice(0, Math.ceil(days.length / 3)) : days; // 우선 항목은 기간의 앞 1/3 안에서
      const day = first.reduce((best, d) => (load.get(weekKey(d)) || 0) < (load.get(weekKey(best)) || 0) ? d : best);
      meta.items[id].recheckBy = day; load.set(weekKey(day), (load.get(weekKey(day)) || 0) + 1);
    });
  }
  return meta;
}
