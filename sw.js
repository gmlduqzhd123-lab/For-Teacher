/* 교직백서 1000 — 오프라인 지원 서비스 워커
 * - 우리 파일(index.html, terms.json 등): 네트워크 우선 → 실패하면 저장본 (수정 사항이 바로 반영됨)
 * - 아이콘(Font Awesome)은 저장소 안(vendor/)에 두어 학교망에서 CDN이 막혀도 보이게 함
 * - CDN 파일(Pretendard 글꼴): 저장본 우선 → 없으면 네트워크 (미리 받지 않고, 화면이 실제로 요청할 때 저장 → 데이터 절약 모드 존중)
 * VERSION 끝의 해시는 CORE 파일 내용으로 만든 값입니다. 파일을 고치면 'node scripts/stamp-sw.mjs'로 갱신하세요. (CI가 안 맞으면 알려 줍니다)
 */
const VERSION = 'gb1000-v38-3d055691ff';
// 같은 주소(gmlduqzhd123-lab.github.io)의 다른 앱들과 저장소를 함께 쓰므로, 이 앱의 이전 캐시만 지운다.
const CACHE_PREFIX = 'gb1000-v';
const CORE = ['./', './index.html', './css/app.css', './css/tailwind.css', './js/data.js', './js/app-1-core.js', './js/app-2-home.js', './js/app-3-tools.js', './js/app-4-learn.js', './js/app-5-records.js', './js/app-6-shell.js', './js/app-7-school.js', './js/app-8-season.js', './js/font-load.js', './js/qr-share.js', './terms.json', './data/legacy-map.json', './data/public-links.json', './data/content-meta.json', './data/year-tasks-extra.json', './data/terms-extra.json', './data/law-status.json', './manifest.webmanifest', './ys-install.js', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './vendor/fontawesome/icons.css', './vendor/fontawesome/webfonts/icons-solid.woff2', './vendor/fontawesome/webfonts/icons-regular.woff2'];
const CDN = [];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // Keep the previous active worker when any core file is unavailable.
    await Promise.all(CORE.map(u => cache.add(new Request(u, { cache: 'reload' }))));
    // 글꼴은 CORS로 요청되므로 열어 볼 수 없는(opaque) 응답을 저장하면 다음 방문부터 글꼴이 깨짐 → CORS로 받아 저장
    await Promise.all(CDN.map(u => fetch(u, { mode: 'cors' }).then(r => r.ok ? cache.put(u, r) : null).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!url.protocol.startsWith('http')) return;

  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(VERSION);
      try {
        const res = await fetch(req);
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      } catch (e) {
        const hit = await cache.match(req, { ignoreSearch: true });
        if (hit) return hit;
        if (req.mode === 'navigate') return (await cache.match('./index.html')) || (await cache.match('./'));
        throw e;
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    let hit = await cache.match(req);
    if (hit && hit.type === 'opaque' && req.mode === 'cors') hit = null; // CORS 요청(글꼴 등)에는 opaque 저장본을 쓸 수 없음
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && (res.ok || (res.type === 'opaque' && req.mode !== 'cors'))) cache.put(req, res.clone());
      return res;
    } catch (e) {
      return hit || Response.error();
    }
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (all.length) return all[0].focus();
    return self.clients.openWindow('./');
  })());
});
