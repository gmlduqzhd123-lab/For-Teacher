// <head>에서 가장 먼저 부르는 작은 파일: 시작 자료를 미리 요청하고, Pretendard 글꼴을 받을 때를 정함
// 1) 시작 자료(용어·검수 기록 등): 앱 코드가 다 받아질 때까지 기다리지 않고 동시에 요청 → app-1-core.js loadData()가 이어받음
(function () {
    window.earlyData = {};
    if (!window.fetch) return;
    ['data/legacy-map.json', 'data/public-links.json', 'data/terms-extra.json', 'terms.json', 'data/content-meta.json', 'data/year-tasks-extra.json', 'data/law-status.json'].forEach(function (url) {
        window.earlyData[url] = fetch(url, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
        window.earlyData[url].catch(function () {}); // 실패는 loadData()가 처리
    });
})();
// 2) Pretendard 글꼴(한글 2,350자 축소본 두 굵기, 약 540KB): 데이터 절약 모드나 느린 연결이면 받지 않음.
//    처음 온 방문이면 첫 화면이 뜬 뒤에 받고(그동안 기기 기본 글꼴), 다시 온 방문이면 저장된 글꼴을 바로 씀
(function () {
    var c = navigator.connection;
    if (c && (c.saveData || /^(slow-2g|2g|3g)$/.test(c.effectiveType || ''))) return;
    var base = 'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/woff2-subset/Pretendard-', done = false;
    function load() {
        if (done) return; done = true;
        var link = document.createElement('link');
        link.rel = 'preload'; link.as = 'font'; link.type = 'font/woff2'; link.crossOrigin = 'anonymous'; link.href = base + 'Regular.subset.woff2';
        document.head.appendChild(link);
        var style = document.createElement('style');
        style.textContent = "@font-face { font-family: 'Pretendard'; src: url('" + base + "Regular.subset.woff2') format('woff2'); font-style: normal; font-weight: 400 500; font-display: swap; }"
            + "@font-face { font-family: 'Pretendard'; src: url('" + base + "Bold.subset.woff2') format('woff2'); font-style: normal; font-weight: 600 900; font-display: swap; }";
        document.head.appendChild(style);
    }
    if (navigator.serviceWorker && navigator.serviceWorker.controller) { load(); return; }
    window.addEventListener('gb:ready', function () { setTimeout(load, 100); }, { once: true });
    setTimeout(load, 10000); // 앱이 뜨지 않아도 글꼴은 받음
})();
