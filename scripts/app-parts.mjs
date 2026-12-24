// 앱 동작 코드는 js/app-*.js 8개로 나뉘어 있고, index.html이 이 순서대로 불러옵니다.
// 검사 스크립트들은 이 목록을 이어 붙여 예전 js/app.js 한 파일처럼 읽습니다.
import fs from 'node:fs';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
export const APP_PARTS = [...html.matchAll(/<script src="(js\/app-\d-[a-z]+\.js)"><\/script>/g)].map(m => m[1]);
if (APP_PARTS.length !== 8) throw new Error(`index.html에서 앱 코드 파일 8개를 찾지 못했습니다 (${APP_PARTS.length}개)`);

// 화면에서 쓰는 Font Awesome 이름 (fa-solid 같은 모양 이름도 섞여 있음). 글자를 이어 붙여 만드는 이름은 ICONS_BUILT에 적음
const ICONS_BUILT = ['circle-exclamation', 'circle-check'];
export function usedIcons() {
  const read = p => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  const files = ['index.html', 'ys-install.js', 'css/app.css', 'js/data.js', 'terms.json', ...fs.readdirSync(new URL('../js/', import.meta.url)).filter(f => f.endsWith('.js')).map(f => `js/${f}`), ...fs.readdirSync(new URL('../data/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => `data/${f}`)];
  return [...new Set([...files.flatMap(f => [...read(f).matchAll(/\bfa-([a-z0-9]+(?:-[a-z0-9]+)*)/g)].map(m => m[1])), ...ICONS_BUILT])].sort();
}
