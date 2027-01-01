#!/usr/bin/env node
// 법령 점검: 내용이 근거로 든 조문의 글이 지난번에 확인한 것과 같은지 국가법령정보센터에서 비교.
//
//   node scripts/law-check.mjs            (비교만. 바뀐 조문이 있으면 종료 코드 1)
//   node scripts/law-check.mjs --save     (지금 글을 '확인한 글'로 기록. 바뀐 내용을 앱에 반영한 뒤, 또는 새 근거를 넣은 뒤에 실행)
//
// 기록: data/law-watch.json — articles(조문별 글의 지문과 시행일)
//       data/law-status.json — checkedAt·articles(홈에 보이는 확인일과 조문 수), upcoming(시행이 예정된 조문. 홈에 보이고, 재확인 날짜를 시행일에 맞춤)
import fs from 'node:fs';
import crypto from 'node:crypto';
import { collectCites } from './law-cites.mjs';

const AT_ONCE = 6, TIMEOUT = 20000, TRIES = 3;
const file = new URL('../data/law-watch.json', import.meta.url), statusFile = new URL('../data/law-status.json', import.meta.url);
const strip = t => t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

// 조문 글만 남김: 개정 표시·띄어쓰기는 비교하지 않음
export function articleText(html) {
  const t = strip(html), at = t.search(/제\d+조(?:의\d+)?\s*(?:\(|삭제)/); if (at < 0) return null;
  const eff = /\[시행 ([^\]]+)\]/.exec(t.slice(0, at))?.[1] || '';
  return { eff, text: t.slice(at).replace(/<(?:개정|신설|삭제|단서신설|종전)[^>]*>/g, '').replace(/\[(?:전문개정|본조신설|제목개정|종전|제\d+조|시행일)[^\]]*\]/g, '').replace(/[\s"“”'‘’]/g, '') };
}
export const fingerprint = text => crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);

const pad = (n, w) => String(n).padStart(w, '0');
async function look([law, jo, ui]) {
  const url = jo ? `https://www.law.go.kr/LSW/lsLinkProc.do?lsNm=${encodeURIComponent(law)}&joNo=${pad(jo, 4)}${pad(ui, 2)}000&mode=11` : `https://www.law.go.kr/행정규칙/${encodeURIComponent(law.replace(/\s/g, ''))}`;
  const spare = jo ? url : `https://www.law.go.kr/LSW/admRulLinkProc.do?admRulNm=${encodeURIComponent(law)}&mode=20`; // 행정규칙은 짧은 주소가 안 열릴 때가 있어 번갈아 시도
  let why = '';
  for (let n = 0; n < TRIES; n++) {
    if (n) await new Promise(done => setTimeout(done, 1500 * n));
    try {
      const res = await fetch(n % 2 ? spare : url, { signal: AbortSignal.timeout(TIMEOUT), headers: { 'user-agent': 'Mozilla/5.0 (compatible; law-check)' } });
      const html = await res.text();
      if (!jo) { const m = /\[시행 [^\]]+\]\s*\[[^\]]+\]/.exec(strip(html)); if (m) return { eff: /시행 ([^\]]+)/.exec(m[0])[1], hash: fingerprint(m[0].replace(/\s/g, '')), url }; why = '머리글을 찾지 못함'; continue; }
      const a = articleText(html); if (a) return { eff: a.eff, hash: fingerprint(a.text), url }; why = `조문을 찾지 못함(${res.status})`;
    } catch (err) { why = err.name === 'TimeoutError' ? '시간 초과' : (err.cause?.code || err.message); }
  }
  return { error: why, url };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const save = process.argv.includes('--save');
  const watch = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { articles: {} };
  const status = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
  const cites = collectCites(), queue = [...cites], now = {};
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let q; (q = queue.shift());) now[q[0]] = await look(q[1].cite); }));
  const keys = [...cites.keys()].sort(), list = k => [...cites.get(k).items].join(', ');
  const show = k => `- **${k.replace('|', ' 제').replace(/제(\d+)(의\d+)?$/, '제$1조$2')}** (시행 ${now[k].eff || '?'}) → ${list(k)}\n  ${now[k].url}`;
  const failed = keys.filter(k => now[k].error), fresh = keys.filter(k => !now[k].error && !watch.articles[k]), changed = keys.filter(k => !now[k].error && watch.articles[k] && watch.articles[k].hash !== now[k].hash);
  const today = new Date().toISOString().slice(0, 10), soon = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
  const coming = (status.upcoming || []).filter(u => u.date > today && u.date <= soon);
  const report = ['## 근거 법령 점검', `조문·규칙 ${keys.length}곳 · 그대로 ${keys.length - failed.length - fresh.length - changed.length} · 바뀜 ${changed.length} · 기록 없음 ${fresh.length} · 확인 못 함 ${failed.length}`,
    ...(changed.length ? ['', '### 글이 바뀐 조문 — 관련 항목을 다시 대조한 뒤 `node scripts/law-check.mjs --save`', ...changed.map(show)] : []),
    ...(fresh.length ? ['', '### 아직 기록하지 않은 조문', ...fresh.map(show)] : []),
    ...(coming.length ? ['', '### 60일 안에 시행되는 조문', ...coming.map(u => `- ${u.date} ${u.law} 제${u.article}조: ${u.note} → ${u.items.join(', ')}`)] : []),
    ...(failed.length ? ['', '### 확인 못 함', ...failed.map(k => `- ${k}: ${now[k].error}`)] : [])].join('\n');
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
  if (save) {
    const articles = {}; for (const k of keys) articles[k] = now[k].error ? watch.articles[k] : { hash: now[k].hash, eff: now[k].eff };
    for (const k of Object.keys(articles)) if (!articles[k]) delete articles[k];
    fs.writeFileSync(file, `${JSON.stringify({ ...watch, savedAt: today, articles }, null, 1)}\n`);
    if (!failed.length) fs.writeFileSync(statusFile, `${JSON.stringify({ ...status, checkedAt: today, articles: keys.length }, null, 1)}\n`); // 하나라도 확인하지 못했으면 홈의 확인일은 그대로 둠
    console.log(`기록함: ${Object.keys(articles).length}곳`);
  } else {
    for (const k of changed) console.log(`::error::바뀐 근거 조문: ${k} → ${list(k)}`);
    process.exitCode = changed.length ? 1 : 0;
  }
}
