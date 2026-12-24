#!/usr/bin/env node
// 버튼 동작·보안 정책 점검 (빌드 없이 node만으로)
// 1) data-act="이름"의 이름이 js/app-*.js 안에 function으로 선언돼 있는지 (오타로 버튼이 안 눌리는 것 방지)
// 2) data-nav="화면"이 라우터에 있는 화면인지
// 3) index.html에 보안 정책(CSP)이 있고, 허용 외부 주소가 늘어나지 않았는지
// 4) 저장소에 내장한 외부 라이브러리 파일이 있는지
import fs from 'node:fs';
import { APP_PARTS, usedIcons } from './app-parts.mjs';

const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const app = APP_PARTS.map(read).join('\n');
const html = read('index.html');
const stripComments = t => t.replace(/^\s*\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '');
const all = stripComments(`${app}\n${html}`);
const problems = [];

const declared = new Set([...all.matchAll(/(?:^|\n)\s*(?:async\s+)?function\s+([A-Za-z_]\w*)\s*\(/g)].map(m => m[1]));
const acts = new Set([...all.matchAll(/data-act="([^"$]+)"/g)].map(m => m[1]));
for (const a of acts) if (!declared.has(a)) problems.push(`data-act="${a}" 함수가 없습니다`);

const views = new Set([...app.matchAll(/case '([a-z-]+)':\s*render/g)].map(m => m[1]));
for (const m of all.matchAll(/data-nav="([^"$]+)"/g)) if (!views.has(m[1])) problems.push(`data-nav="${m[1]}" 화면이 라우터에 없습니다`);

// data-on-이벤트="함수 호출" 문장이 읽을 수 있는 형식인지, 부르는 함수가 있는지
const code = app.slice(app.indexOf('const UI_ARG'), app.indexOf('// 동작 문장에서 쓸 수 있는'));
const parseUiCalls = new Function(`${code}; return parseUiCalls;`)();
const events = new Set(['click', 'change', 'input', 'submit', 'keydown', 'mousedown', 'compositionend', 'toggle', 'mouseenter']);
let calls = 0;
const checkCall = (text, where) => {
  const parsed = parseUiCalls(text.replace(/'\$\{(?:[^{}]|\{[^{}]*\})*\}'/g, "'x'").replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, '1'));
  if (!parsed) { problems.push(`읽을 수 없는 동작 문장 (${where}): ${text.slice(0, 120)}`); return; }
  calls++;
  for (const { name } of parsed) if (!name.includes('.') && !declared.has(name)) problems.push(`동작 문장의 함수가 없습니다 (${where}): ${name}`);
};
for (const m of all.matchAll(/data-on-([a-z]+)="([^"]*)"/g)) {
  if (!events.has(m[1])) problems.push(`연결되지 않는 이벤트: data-on-${m[1]}`);
  if (!/^\$\{(?:[^{}]|\{[^{}]*\})*\}$/.test(m[2]) && !/;\s*\$\{[^}]*\}$/.test(m[2]) && !m[2].includes('이벤트') && m[2] !== '함수 호출') checkCall(m[2], `data-on-${m[1]}`);
}
for (const m of app.matchAll(/\baction: ("([^"]+)"|'([^']+)'|`([^`]+)`)/g)) checkCall(m[2] || m[3] || m[4], '바로가기 목록');
const inlineCode = [...all.matchAll(/<[a-z][^>]*?\son[a-z]+\s*=\s*\\?["']/gi)].length + (all.match(/<script>/g) || []).length;
if (inlineCode) problems.push(`화면에 직접 적은 코드(onclick 등)가 ${inlineCode}개 있습니다. data-on-click="함수()"로 적으세요 (보안 정책이 막습니다)`);

const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
if (!csp) problems.push('index.html에 Content-Security-Policy가 없습니다');
else {
  const allowed = new Set(['https://cdn.jsdelivr.net', 'https://api.anthropic.com']);
  for (const host of csp[1].match(/https:\/\/[a-z0-9.-]+/g) || []) if (!allowed.has(host)) problems.push(`CSP에 허용하지 않은 외부 주소: ${host} (scripts/action-check.mjs 허용 목록과 함께 검토)`);
  if (/script-src[^;]*'unsafe-(inline|eval)'/.test(csp[1])) problems.push('CSP script-src에 unsafe-inline/unsafe-eval을 다시 넣지 마세요');
  if (!/object-src 'none'/.test(csp[1])) problems.push("CSP에 object-src 'none'이 없습니다");
}
if (/cdnjs\.cloudflare\.com/.test(all)) problems.push('cdnjs 주소가 남아 있습니다 (아이콘은 vendor/fontawesome 사용)');

for (const f of ['vendor/fontawesome/icons.css', 'vendor/fontawesome/webfonts/icons-solid.woff2', 'vendor/fontawesome/webfonts/icons-regular.woff2', 'vendor/qr/qrcode.js', 'vendor/qr/jsQR.js'])
  if (!fs.existsSync(new URL(`../${f}`, import.meta.url))) problems.push(`내장 파일이 없습니다: ${f}`);

// 쓰는 아이콘이 축소한 아이콘 글꼴에 모두 들어 있는지 (모양·크기 이름은 제외)
{
  const css = fs.readFileSync(new URL('../vendor/fontawesome/icons.css', import.meta.url), 'utf8');
  const missing = usedIcons().filter(n => !css.includes(`.fa-${n}`));
  if (missing.length) problems.push(`아이콘 글꼴에 없는 아이콘: ${missing.map(n => `fa-${n}`).join(', ')} (scripts/subset-icons.mjs를 실행해 다시 만드세요)`);
}

if (problems.length) { problems.forEach(p => console.error(`✗ ${p}`)); process.exit(1); }
console.log(`Action & CSP checks passed: data-act ${acts.size}종, 동작 문장 ${calls}개, 화면에 직접 적은 코드 0개`);
