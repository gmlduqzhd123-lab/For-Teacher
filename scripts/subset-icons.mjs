#!/usr/bin/env node
// 아이콘 글꼴 줄이기: 코드에서 실제로 쓰는 Font Awesome 아이콘만 남긴 vendor/fontawesome/icons.css 와 글꼴 두 개를 만듦.
// 새 아이콘(fa-…)을 썼으면 한 번 실행하고 결과를 함께 커밋하세요. (빠뜨리면 action-check가 알려 줌)
//
//   npm install --no-save --no-package-lock subset-font@2.4.0 @fortawesome/fontawesome-free@6.4.0
//   node scripts/subset-icons.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { usedIcons } from './app-parts.mjs';

const require = createRequire(`${process.env.ICON_MODULES || process.cwd()}/`);
const subset = (await import(require.resolve('subset-font'))).default;
const src = require.resolve('@fortawesome/fontawesome-free/css/all.min.css').replace(/css\/all\.min\.css$/, '');
const css = fs.readFileSync(`${src}css/all.min.css`, 'utf8'), out = new URL('../vendor/fontawesome/', import.meta.url);

const icons = new Map(); // 이름 → 글자
for (const m of css.matchAll(/((?:\.fa-[\w-]+:before,?)+)\{content:"\\([0-9a-f]+)"\}/g)) for (const n of m[1].matchAll(/\.fa-([\w-]+):before/g)) icons.set(n[1], m[2]);
const used = usedIcons().filter(n => icons.has(n));
const text = used.map(n => String.fromCodePoint(parseInt(icons.get(n), 16))).join('');
const header = css.match(/^\/\*![\s\S]*?\*\//)[0].replace('*/', '* 교직백서에서 쓰는 아이콘만 남긴 축소본 (scripts/subset-icons.mjs)\n */');
const base = css.slice(header.length > 0 ? css.indexOf('*/') + 2 : 0)
  .replace(/(?:\.fa-[\w-]+:before,?)+\{content:"\\[0-9a-f]+"\}/g, '').replace(/@font-face\{[^}]*\}/g, '').replace(/\.fa-brands,\.fab\{[^}]*\}/g, '').replace(/:host,:root\{[^}]*\}/g, m => m);
const face = (weight, file) => `@font-face{font-family:"Font Awesome 6 Free";font-style:normal;font-weight:${weight};font-display:block;src:url(webfonts/${file}) format("woff2")}`;
fs.writeFileSync(new URL('icons.css', out), `${header}\n${base.trim()}${face(900, 'icons-solid.woff2')}${face(400, 'icons-regular.woff2')}${used.map(n => `.fa-${n}:before{content:"\\${icons.get(n)}"}`).join('')}\n`);
for (const [from, to] of [['fa-solid-900', 'icons-solid'], ['fa-regular-400', 'icons-regular']]) {
  const buf = await subset(fs.readFileSync(`${src}webfonts/${from}.woff2`), text, { targetFormat: 'woff2' });
  fs.writeFileSync(new URL(`webfonts/${to}.woff2`, out), buf); console.log(`${to}.woff2 ${buf.length}바이트`);
}
console.log(`아이콘 ${used.length}개, icons.css ${fs.statSync(new URL('icons.css', out)).size}바이트`);
