// 내용이 근거로 든 법령 조문을 뽑음. 예: '교원지위법 제6·17조, 시행령 제11조' → [['교원의 지위 향상…특별법', 6, 0], …]
import fs from 'node:fs';
const FULL = {
  '학교폭력예방법': '학교폭력예방 및 대책에 관한 법률', '교원지위법': '교원의 지위 향상 및 교육활동 보호를 위한 특별법', '아동학대처벌법': '아동학대범죄의 처벌 등에 관한 특례법',
  '학교안전법': '학교안전사고 예방 및 보상에 관한 법률', '감염병예방법': '감염병의 예방 및 관리에 관한 법률', '교육공무원임용령': '교육공무원 임용령', '공무원 보수규정': '공무원보수규정'
};
// 행정규칙(훈령·예규·고시)은 조문 주소가 없어 '[시행 …] [번호]' 머리글이 바뀌었는지만 봄
export const RULES = ['교원휴가에 관한 예규', '학교생활기록 작성 및 관리지침', '교원의 학생생활지도에 관한 고시', '교육활동 침해 행위 및 조치 기준에 관한 고시', '연구대회 관리에 관한 훈령', '공무원 비위사건 처리규정'];
const LAWISH = /(법|법률|령|규정|규칙|특별법|행동강령)$/;
const SKIP = /교육청|교육부훈령|조례|자격연수/;

export function parseCites(text) {
  const out = []; let law = '';
  for (let part of String(text || '').replace(/\([^)]*\)/g, ' ').replace(/교육부고시 제[\d-]+호/g, '').split(/,\s*/)) {
    part = part.replace(/제\d+(?:[·,]\d+)*항/g, ' ').trim();
    const rule = RULES.find(r => part.startsWith(r)); if (rule) { out.push([rule]); law = ''; continue; }
    const at = part.search(/제\d/), name = (at < 0 ? part.replace(/별표.*$/, '') : part.slice(0, at)).trim();
    const rel = /^(?:같은 법 |같은 규정 )?(시행령|시행규칙)$/.exec(name);
    if (rel) law = law.replace(/ (시행령|시행규칙)$/, '') + (law ? ` ${rel[1]}` : '');
    else if (name) law = SKIP.test(name) || !LAWISH.test(name) ? '' : Object.entries(FULL).reduce((n, [a, b]) => n === a || n.startsWith(`${a} `) ? n.replace(a, b) : n, name);
    if (!law || at < 0) continue;
    for (const m of part.slice(at).matchAll(/제(\d+(?:조(?:의\d+)?)?(?:[·~](?:제)?\d+(?:조(?:의\d+)?)?)*)(조(?:의\d+)?)?/g)) {
      const raw = (m[1] + (m[2] || '')).split(/([·~])/), items = []; let sub = null;
      raw.forEach((tok, i) => {
        if (i % 2) return;
        const t = /^(?:제)?(\d+)(조)?(?:의(\d+))?$/.exec(tok); if (!t) return;
        const later = raw.slice(i + 1).some(x => /조/.test(x));
        if (!t[2] && sub && !later) items.push([sub, Number(t[1])]); // '제28조의2·4·7' = 28조의2, 28조의4, 28조의7
        else { items.push([Number(t[1]), Number(t[3] || 0)]); sub = t[3] ? Number(t[1]) : null; }
        if (raw[i - 1] === '~' && items.length > 1) { const [a, b] = items.slice(-2); if (!a[1] && !b[1]) for (let n = a[0] + 1; n < b[0]; n++) items.push([n, 0]); }
      });
      for (const [jo, ui] of items) out.push([law, jo, ui]);
    }
  }
  return out;
}
export const citeKey = ([law, jo, ui]) => jo ? `${law}|${jo}${ui ? `의${ui}` : ''}` : law;

// 조문 → 그 조문을 근거로 쓰는 항목들
export function collectCites() {
  const read = p => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  const meta = JSON.parse(read('data/content-meta.json')), base = JSON.parse(read('terms.json')).terms, extra = JSON.parse(read('data/terms-extra.json')).terms;
  const enrich = JSON.parse(read('js/data.js').match(/const TERM_ENRICH_MAP = (\{.*?\});\n/s)[1]);
  const laws = new Map([...base.map(t => [`term:${t.id}`, enrich[t.id]?.legalBasis?.law]), ...extra.map(t => [`term:${t.id}`, t.enrich?.legalBasis?.law])]);
  const map = new Map();
  for (const [id, r] of Object.entries(meta.items)) {
    const titles = r.sourceIds.map(s => meta.sources.find(x => x.id === s)).filter(s => s?.url.includes('law.go.kr')).map(s => s.title);
    for (const text of [laws.get(id), ...titles]) for (const c of parseCites(text)) { const k = citeKey(c); if (!map.has(k)) map.set(k, { cite: c, items: new Set() }); map.get(k).items.add(id); }
  }
  return map;
}
