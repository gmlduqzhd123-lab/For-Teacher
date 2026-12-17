#!/usr/bin/env node
// sw.js의 VERSION 끝 해시를 CORE 파일 내용으로 다시 계산합니다.
//   node scripts/stamp-sw.mjs          → sw.js 갱신
//   node scripts/stamp-sw.mjs --check  → 안 맞으면 실패 (CI용)
// 파일이 바뀌면 캐시 이름이 바뀌어, 오프라인 저장본이 새 파일로 교체됩니다.
import fs from 'node:fs';
import crypto from 'node:crypto';

const root = new URL('../', import.meta.url);
const swPath = new URL('sw.js', root);
const sw = fs.readFileSync(swPath, 'utf8');
const core = JSON.parse(sw.match(/const CORE = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
const hash = crypto.createHash('sha256');
for (const file of core) {
  if (file === './') continue;
  hash.update(file);
  hash.update(fs.readFileSync(new URL(file.replace(/^\.\//, ''), root)));
}
const stamp = hash.digest('hex').slice(0, 10);
const m = sw.match(/const VERSION = 'gb1000-v(\d+)-([0-9a-f]{10})';/);
if (!m) { console.error("sw.js VERSION 형식이 'gb1000-v<번호>-<해시10자리>'가 아닙니다."); process.exit(1); }
if (process.argv.includes('--check')) {
  if (m[2] !== stamp) {
    console.error(`sw.js VERSION 해시가 파일 내용과 다릅니다 (${m[2]} → ${stamp}). 'node scripts/stamp-sw.mjs'를 실행해 함께 커밋하세요.`);
    process.exit(1);
  }
  console.log(`sw.js VERSION stamp OK (${stamp})`);
} else {
  fs.writeFileSync(swPath, sw.replace(m[0], `const VERSION = 'gb1000-v${m[1]}-${stamp}';`));
  console.log(`sw.js VERSION → gb1000-v${m[1]}-${stamp}`);
}
