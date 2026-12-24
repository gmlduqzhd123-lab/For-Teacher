#!/usr/bin/env node
// 내용 검수 기록 편집 도구 (data/content-meta.json)
//
//   node scripts/content-review.mjs status
//   node scripts/content-review.mjs sources
//   node scripts/content-review.mjs queue          (검수 우선 20개와 대조할 근거)
//   node scripts/content-review.mjs show term:4
//   node scripts/content-review.mjs mark term:4 --source law-school-violence [--source ...] [--date 2026-10-25] [--scope 전국 공통]
//   node scripts/content-review.mjs change term:4 --type fix --note "무엇을 고쳤는지" [--date YYYY-MM-DD]   ('최근 바뀐 내용'에 표시. add = 보탬)
//   node scripts/content-review.mjs flag term:4      (지침 변경 확인 필요로 표시)
//   node scripts/content-review.mjs due [--days 30]  (곧 다시 확인할 항목)
//   node scripts/content-review.mjs years [--year 2027]   (그 학년도에 새 지침으로 바꿔야 할 근거와 항목)
//   node scripts/content-review.mjs renew <지난 근거ID> --id <새 근거ID> --title "…" --url "…" --year 2027   (새 지침 등록 + 관련 항목을 '지침 변경 확인 중'으로)
//   node scripts/content-review.mjs notice term:32 --note "곧 바뀔 내용" --until 2027-02-28   (용어 창에 '곧 바뀌어요'로 표시. --note 없이 쓰면 지움)
//   node scripts/content-review.mjs plan             (다시 확인할 날짜를 전체 새로 나눔)
//   node scripts/content-review.mjs reset term:4     (검수 전으로 되돌림)
//
// 'reviewed'는 공식 근거(--source)와 확인일이 모두 있어야 기록됩니다.
import fs from 'node:fs';
import { pickRecheck, planAll, schoolYearOf, weeklyLoad } from './review-plan.mjs';

const file = new URL('../data/content-meta.json', import.meta.url);
const meta = JSON.parse(fs.readFileSync(file, 'utf8'));
const [cmd, ...args] = process.argv.slice(2);
const target = args[0]?.startsWith('--') ? undefined : args[0];
const rest = target === undefined ? args : args.slice(1);

function opt(name) {
  const values = [];
  for (let i = 0; i < rest.length; i++) if (rest[i] === `--${name}`) values.push(rest[i + 1]);
  return values;
}
function fail(message) { console.error(`오류: ${message}`); process.exit(1); }
function today() { return new Date().toISOString().slice(0, 10); }
function save() { fs.writeFileSync(file, `${JSON.stringify(meta, null, 2)}\n`); }
const read = path => JSON.parse(fs.readFileSync(new URL(path, import.meta.url), 'utf8'));
let names = null;
function nameOf(id) {
  if (!names) {
    const base = read('../terms.json'), extra = read('../data/terms-extra.json');
    names = new Map([...base.terms, ...extra.terms].map(t => [`term:${t.id}`, t.keyword]));
  }
  return names.get(id) || '';
}
const usedBy = sourceId => Object.keys(meta.items).filter(id => meta.items[id].sourceIds.includes(sourceId));
function item(id) {
  if (!id) fail('항목 ID가 필요합니다. 예: term:4, situation:student-injury');
  const record = meta.items[id];
  if (!record) fail(`'${id}' 항목이 없습니다.`);
  return record;
}

switch (cmd) {
  case 'status': {
    const counts = {};
    for (const record of Object.values(meta.items)) counts[record.reviewStatus] = (counts[record.reviewStatus] || 0) + 1;
    console.log(`전체 ${Object.keys(meta.items).length}개`, counts);
    break;
  }
  case 'queue': {
    for (const entry of meta.reviewPriority || []) {
      const record = meta.items[entry.id] || {};
      const mark = record.reviewStatus === 'reviewed' ? `✅ ${record.checkedAt}` : '📝 검수 전';
      const srcs = (entry.suggestedSourceIds || []).map(id => meta.sources.find(src => src.id === id)?.title || id).join(', ');
      console.log(`${entry.id.padEnd(11)} ${mark.padEnd(14)} 근거: ${srcs}`);
    }
    break;
  }
  case 'sources':
    for (const src of meta.sources) console.log(`${src.id.padEnd(26)} ${src.kind.padEnd(6)} ${src.title}`);
    break;
  case 'show':
    console.log(target, item(target));
    break;
  case 'mark': {
    const record = item(target);
    const sourceIds = opt('source');
    if (!sourceIds.length) fail('--source 로 대조한 공식 근거를 하나 이상 적어 주세요. 목록: node scripts/content-review.mjs sources');
    const unknown = sourceIds.filter(id => !meta.sources.some(src => src.id === id));
    if (unknown.length) fail(`등록되지 않은 근거: ${unknown.join(', ')}`);
    const date = opt('date')[0] || today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('--date 는 YYYY-MM-DD 형식이어야 합니다.');
    Object.assign(record, { reviewStatus: 'reviewed', checkedAt: date, sourceIds: [...new Set(sourceIds)] });
    const scope = opt('scope')[0];
    if (scope) record.scope = scope;
    record.recheckBy = pickRecheck(target, meta);
    save();
    console.log(`${target}: 대조 완료 (${date}) · 다시 확인할 날 ${record.recheckBy}`);
    break;
  }
  case 'change': {
    const record = item(target), type = opt('type')[0], note = opt('note')[0], date = opt('date')[0] || today();
    if (!['fix', 'add'].includes(type)) fail('--type 은 fix(고침) 또는 add(보탬)입니다.');
    if (!note || note.length > 60) fail('--note 에 바뀐 내용을 60자 이내로 적어 주세요.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail('--date 는 YYYY-MM-DD 형식이어야 합니다.');
    Object.assign(record, { changedAt: date, changeType: type, change: note });
    save();
    console.log(`${target}: 바뀐 내용 기록 (${date})`);
    break;
  }
  case 'flag': {
    const record = item(target);
    record.reviewStatus = 'needs-update';
    save();
    console.log(`${target}: 지침 변경 확인 필요`);
    break;
  }
  case 'reset': {
    Object.assign(item(target), { reviewStatus: 'needs-review', checkedAt: null, scope: null, sourceIds: [] });
    delete meta.items[target].recheckBy;
    save();
    console.log(`${target}: 검수 전으로 되돌림`);
    break;
  }
  case 'due': {
    const days = Number(opt('days')[0] || 30), until = new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
    const list = Object.entries(meta.items).filter(([, r]) => r.reviewStatus === 'needs-update' || (r.recheckBy && r.recheckBy <= until)).sort((a, b) => (a[1].recheckBy || '').localeCompare(b[1].recheckBy || ''));
    for (const [id, r] of list) console.log(`${r.recheckBy || '-'}  ${id.padEnd(22)} ${nameOf(id)}${r.reviewStatus === 'needs-update' ? ' (변경 확인 중)' : ''}`);
    console.log(`${until}까지 다시 확인할 항목 ${list.length}개`);
    break;
  }
  case 'years': {
    const year = Number(opt('year')[0] || schoolYearOf(today()) + 1), items = new Set();
    for (const src of meta.sources.filter(s => s.schoolYear && s.schoolYear < year)) {
      const ids = usedBy(src.id); ids.forEach(id => items.add(id));
      console.log(`\n[${src.schoolYear}] ${src.id} · ${src.title}\n  ${src.url}\n  ${ids.map(id => `${id}${nameOf(id) ? ` ${nameOf(id)}` : ''}`).join(', ')}`);
    }
    console.log(`\n${year}학년도 지침으로 바꿔야 할 항목 ${items.size}개. 새 지침이 나오면: renew <지난 근거ID> --id … --title … --url … --year ${year}`);
    break;
  }
  case 'renew': {
    const old = meta.sources.find(s => s.id === target); if (!old) fail(`등록되지 않은 근거: ${target}`);
    const [id, title, url] = ['id', 'title', 'url'].map(k => opt(k)[0]), schoolYear = Number(opt('year')[0]);
    if (!id || !title || !url || !(schoolYear > 2000)) fail('--id, --title, --url, --year 가 모두 필요합니다.');
    if (meta.sources.some(s => s.id === id)) fail(`이미 있는 근거 ID: ${id}`);
    meta.sources.push({ id, title, kind: old.kind, url, schoolYear });
    const ids = usedBy(old.id);
    for (const x of ids) meta.items[x].reviewStatus = 'needs-update';
    save();
    console.log(`새 근거 등록: ${title}\n아래 ${ids.length}개를 새 지침과 대조한 뒤 mark 로 기록하세요. (그때까지 앱에는 '지침 변경 확인 중'으로 보입니다)`);
    for (const x of ids) console.log(`  node scripts/content-review.mjs mark ${x} ${meta.items[x].sourceIds.map(s => `--source ${s === old.id ? id : s}`).join(' ')}   # ${nameOf(x)}`);
    break;
  }
  case 'notice': {
    const record = item(target), text = opt('note')[0], until = opt('until')[0];
    if (!text) { delete record.notice; save(); console.log(`${target}: 안내 지움`); break; }
    if (text.length > 200 || !/^\d{4}-\d{2}-\d{2}$/.test(until || '')) fail('--note 는 200자 이내, --until 은 YYYY-MM-DD 형식이어야 합니다.');
    record.notice = { text, until }; save(); console.log(`${target}: ${until}까지 안내 표시`);
    break;
  }
  case 'plan': {
    planAll(meta); save();
    console.log(`다시 확인할 날짜를 나눴습니다. 가장 많은 주: ${Math.max(...weeklyLoad(meta).values())}개`);
    break;
  }
  default:
    console.log('사용법: node scripts/content-review.mjs <status|sources|show|due|years|mark|change|notice|flag|renew|plan|reset> [항목ID] [--source 근거ID] [--date YYYY-MM-DD] [--scope 범위]');
}
