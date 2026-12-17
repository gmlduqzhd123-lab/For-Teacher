#!/usr/bin/env node
// 버튼 동작·보안 정책 점검 (빌드 없이 node만으로)
// 1) data-act="이름"의 이름이 js/app-*.js 안에 function으로 선언돼 있는지 (오타로 버튼이 안 눌리는 것 방지)
// 2) data-nav="화면"이 라우터에 있는 화면인지
// 3) index.html에 보안 정책(CSP)이 있고, 허용 외부 주소가 늘어나지 않았는지
// 4) 저장소에 내장한 외부 라이브러리 파일이 있는지
import fs from 'node:fs';
import { APP_PARTS } from './app-parts.mjs';

const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const app = APP_PARTS.map(read).join('\n');
const html = read('index.html');
const stripComments = t => t.replace(/^\s*\/\/.*$/gm, '');
const all = stripComments(`${app}\n${html}`);
const problems = [];

const declared = new Set([...all.matchAll(/(?:^|\n)\s*(?:async\s+)?function\s+([A-Za-z_]\w*)\s*\(/g)].map(m => m[1]));
const acts = new Set([...all.matchAll(/data-act="([^"$]+)"/g)].map(m => m[1]));
for (const a of acts) if (!declared.has(a)) problems.push(`data-act="${a}" 함수가 없습니다`);

const views = new Set([...app.matchAll(/case '([a-z-]+)':\s*render/g)].map(m => m[1]));
for (const m of all.matchAll(/data-nav="([^"$]+)"/g)) if (!views.has(m[1])) problems.push(`data-nav="${m[1]}" 화면이 라우터에 없습니다`);

const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
if (!csp) problems.push('index.html에 Content-Security-Policy가 없습니다');
else {
  const allowed = new Set(['https://cdn.jsdelivr.net', 'https://api.anthropic.com']);
  for (const host of csp[1].match(/https:\/\/[a-z0-9.-]+/g) || []) if (!allowed.has(host)) problems.push(`CSP에 허용하지 않은 외부 주소: ${host} (scripts/action-check.mjs 허용 목록과 함께 검토)`);
  if (!/object-src 'none'/.test(csp[1])) problems.push("CSP에 object-src 'none'이 없습니다");
}
if (/cdnjs\.cloudflare\.com/.test(all)) problems.push('cdnjs 주소가 남아 있습니다 (아이콘은 vendor/fontawesome 사용)');

for (const f of ['vendor/fontawesome/css/all.min.css', 'vendor/fontawesome/webfonts/fa-solid-900.woff2', 'vendor/fontawesome/webfonts/fa-regular-400.woff2', 'vendor/qr/qrcode.js', 'vendor/qr/jsQR.js'])
  if (!fs.existsSync(new URL(`../${f}`, import.meta.url))) problems.push(`내장 파일이 없습니다: ${f}`);

const inline = (all.match(/onclick="/g) || []).length;
if (problems.length) { problems.forEach(p => console.error(`✗ ${p}`)); process.exit(1); }
console.log(`Action & CSP checks passed: data-act ${acts.size}종, 남은 인라인 onclick ${inline}개`);
