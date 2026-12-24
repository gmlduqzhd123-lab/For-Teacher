// 마루부리 글꼴 불러오기: 데이터 절약 모드나 느린 연결이면 건너뜀. 첫 화면이 그려지기 전에 실행되도록 <head>에서 부름
(function () {
    var c = navigator.connection;
    if (c && (c.saveData || /^(slow-2g|2g|3g)$/.test(c.effectiveType || ''))) return;
    var base = 'https://cdn.jsdelivr.net/gh/fonts-archive/MaruBuri/MaruBuri-';
    var link = document.createElement('link');
    link.rel = 'preload'; link.as = 'font'; link.type = 'font/woff2'; link.crossOrigin = 'anonymous'; link.href = base + 'Regular.woff2';
    document.head.appendChild(link);
    var style = document.createElement('style');
    style.textContent = "@font-face { font-family: 'Maru Buri'; src: url('" + base + "Regular.woff2') format('woff2'); font-style: normal; font-weight: 400; font-display: swap; }"
        + "@font-face { font-family: 'Maru Buri'; src: url('" + base + "Bold.woff2') format('woff2'); font-style: normal; font-weight: 600 700; font-display: swap; }";
    document.head.appendChild(style);
})();
