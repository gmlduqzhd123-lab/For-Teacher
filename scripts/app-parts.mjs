// 앱 동작 코드는 js/app-*.js 7개로 나뉘어 있고, index.html이 이 순서대로 불러옵니다.
// 검사 스크립트들은 이 목록을 이어 붙여 예전 js/app.js 한 파일처럼 읽습니다.
import fs from 'node:fs';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
export const APP_PARTS = [...html.matchAll(/<script src="(js\/app-\d-[a-z]+\.js)"><\/script>/g)].map(m => m[1]);
if (APP_PARTS.length !== 7) throw new Error(`index.html에서 앱 코드 파일 7개를 찾지 못했습니다 (${APP_PARTS.length}개)`);
