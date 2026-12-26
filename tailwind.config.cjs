// 화면 꾸미기 파일(css/tailwind.css)을 앱 안에 미리 만들어 두는 설정 (바깥 CDN 스크립트 대신 사용)
// 새 Tailwind 클래스를 쓰면 아래 명령으로 다시 만들어 함께 커밋한다:
//   npx tailwindcss@3.4.17 -c tailwind.config.cjs -i tailwind.input.css -o css/tailwind.css --minify
// 모양은 홈과 같은 규칙: 파랑은 사이트 파랑(css/app.css --paper-primary 계열) 하나, 모서리는 6px(버튼·입력칸)·8px(카드·창), 카드 그림자 없음
module.exports = {
  content: ['./index.html', './js/*.js', './data/*.json', './terms.json'],
  darkMode: 'class',
  theme: {
    extend: {
      fontSize: { xs: ['.8125rem', '1.25rem'], sm: ['.9375rem', '1.4rem'] },
      colors: { blue: { 50: '#eff5fd', 100: '#dceafb', 200: '#bdd6f6', 300: '#93bdff', 400: '#6ba3f5', 500: '#3a7bd9', 600: '#1b5fc4', 700: '#154c9e', 800: '#123e80', 900: '#13294f', 950: '#0d1d3a' } },
      borderRadius: { md: '6px', lg: '6px', xl: '6px', '2xl': '8px', '3xl': '8px' },
      boxShadow: { sm: 'none', DEFAULT: 'none', md: 'none' }
    }
  }
};
