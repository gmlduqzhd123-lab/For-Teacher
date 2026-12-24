#!/usr/bin/env node
// 근거 링크 점검: data/content-meta.json의 근거 가운데 법령정보센터가 아닌 주소(교육부·교육청 자료 등)가 아직 열리는지 확인.
//
//   node scripts/link-check.mjs              (전체)
//   node scripts/link-check.mjs review-cpr   (한 개만)
//
// 결과는 셋으로 나눔
//   정상        : 페이지가 열림
//   없어짐      : 404·410, 또는 '존재하지 않는 페이지' 안내 → 주소를 고쳐야 하므로 실패(종료 코드 1)
//   확인 못 함  : 시간 초과·접속 차단·서버 오류, 또는 페이지는 열리는데 근거 제목의 낱말이 거의 안 보임(글이 지워지고 목록만 뜨는 경우)
//                 해외에서 막는 기관이 있어 실패로 치지 않음 → 직접 눌러 확인
// 교육부 누리집은 살아 있는 글도 가끔 '찾을 수 없음'으로 답하므로, 정상이 아닌 것은 시간을 두고 두 번 더 확인한 뒤 판단
import fs from 'node:fs';

const TIMEOUT = 20000, AT_ONCE = 6, RECHECKS = 2, REST = 4000;
const GONE = /존재하지\s*않는\s*(페이지|게시물|게시글|콘텐츠)|(페이지|게시물|게시글)(을|를)?\s*찾을\s*수\s*없|삭제된\s*(게시물|게시글|페이지)|삭제되었거나/;

const words = title => [...new Set(String(title).split(/[^0-9A-Za-z가-힣-]+/).filter(w => w.length > 1))];

export function classify({ status = 0, text = '', type = '', error = '' }, title = '') {
  if (status === 404 || status === 410) return { state: 'gone', why: `${status}` };
  if (error) return { state: 'unknown', why: error };
  if (status < 200 || status >= 400) return { state: 'unknown', why: `응답 ${status}` };
  if (/html/i.test(type)) {
    const body = text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    // 본문이 짧은데 '없는 페이지' 안내가 있을 때만 (긴 문서 안에 우연히 들어간 말은 무시)
    if (body.length < 1500 && GONE.test(body)) return { state: 'gone', why: '없는 페이지 안내' };
    const notice = body.length < 200 ? text.match(/alert\(['"]([^'"]*(?:존재하지|삭제|잘못된 접근)[^'"]*)/) : null; // 안내 창만 띄우는 페이지
    if (notice) return { state: 'gone', why: notice[1] };
    const list = words(title), seen = list.filter(w => body.includes(w));
    if (list.length && seen.length < list.length * 0.8) return { state: 'unknown', why: `제목 낱말 ${list.length}개 중 ${seen.length}개만 보임` };
    if (!body) return { state: 'unknown', why: '빈 페이지' };
  }
  return { state: 'ok', why: `${status}` };
}

async function visit(url) {
  try {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT), headers: { 'user-agent': 'Mozilla/5.0 (compatible; link-check)', accept: '*/*' } });
    const type = res.headers.get('content-type') || '';
    const text = /html/i.test(type) ? await res.text() : (await res.body?.cancel(), '');
    return { status: res.status, type, text };
  } catch (err) { return { error: err.name === 'TimeoutError' ? '시간 초과' : (err.cause?.code || err.message) }; }
}
const wait = ms => new Promise(done => setTimeout(done, ms));

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const meta = JSON.parse(fs.readFileSync(new URL('../data/content-meta.json', import.meta.url), 'utf8'));
  const only = process.argv.slice(2);
  const used = new Map(); // 근거 → 쓰는 항목 수
  for (const r of Object.values(meta.items)) for (const id of r.sourceIds) used.set(id, (used.get(id) || 0) + 1);
  const list = meta.sources.filter(s => !new URL(s.url).hostname.endsWith('law.go.kr') && (!only.length || only.includes(s.id)));
  const rows = list.map(s => ({ s, state: 'unknown', why: '' }));
  for (let round = 0; round <= RECHECKS; round++) {
    const queue = rows.filter(r => r.state !== 'ok'); if (!queue.length) break;
    if (round) await wait(REST);
    await Promise.all(Array.from({ length: round ? 2 : AT_ONCE }, async () => { for (let r; (r = queue.shift());) Object.assign(r, classify(await visit(r.s.url), r.s.title)); }));
  }
  const of = state => rows.filter(r => r.state === state).sort((a, b) => a.s.id.localeCompare(b.s.id));
  const gone = of('gone'), unknown = of('unknown');
  const line = r => `- ${r.s.title} (\`${r.s.id}\`, 항목 ${used.get(r.s.id) || 0}개) — ${r.why}\n  ${r.s.url}`;
  const report = [`## 근거 링크 점검`, `전체 ${rows.length}개 · 정상 ${of('ok').length} · 없어짐 ${gone.length} · 확인 못 함 ${unknown.length}`,
    ...(gone.length ? ['', '### 없어짐 — 새 주소로 고쳐야 함', ...gone.map(line)] : []),
    ...(unknown.length ? ['', '### 확인 못 함 — 직접 눌러 확인', '해외 접속을 막는 기관은 늘 여기에 나올 수 있어요.', ...unknown.map(line)] : [])].join('\n');
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
  for (const r of gone) console.log(`::error::없어진 근거 링크: ${r.s.id} ${r.s.url}`);
  process.exitCode = gone.length ? 1 : 0;
}
