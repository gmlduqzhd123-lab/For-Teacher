# 파일 구성과 고치는 법

| 파일 | 내용 |
| --- | --- |
| `index.html` | 화면 뼈대(머리글, 메뉴, 빈 화면 틀, 공통 창)와 QR 접속 버튼 |
| `css/app.css` | 앱 전용 스타일 (Tailwind 외 직접 쓴 CSS) |
| `js/data.js` | 내장 콘텐츠 데이터: `DEFAULT_DATA`(terms.json을 못 불러올 때 쓰는 기본값), `CATEGORY_PLAYBOOKS`, `TERM_VS_GROUPS`, `TERM_ENRICH_MAP` |
| `js/app-1-core.js` | 공용 함수, 저장소(Storage), 데이터 불러오기, 라우터, 검수 표시 |
| `js/app-2-home.js` | 홈, 첫 방문·신규 교사 안내 |
| `js/app-3-tools.js` | 문서 양식, 학급 도구, 업무 체크리스트, 검색, 상황 가이드, 업무 순서, 교사의 1년 |
| `js/app-4-learn.js` | 달력 내보내기, 교직력 테스트·카드, 나의 교직함, 백업·QR |
| `js/app-5-records.js` | 시간표, 생기부 도우미, 상담 기록장, 출결 증빙, 개인 기록 잠금 |
| `js/app-6-shell.js` | 새 버전 알림, 빠른 이동, 공용 창, 의견 보내기, 시작(`boot`) |
| `js/app-7-school.js` | 우리 학교 팩, 학사일정(.ics) 가져오기, 오늘 우리 반 화면, 물어볼 것 노트, 최근 바뀐 내용 |
| `js/app-8-season.js` | 쉬는 날(방학·공휴일·재량휴업일) 판단, 새 학년 준비 |
| `vendor/fontawesome/` | 아이콘(Font Awesome 6.4.0 무료판) — CDN 대신 저장소에 둠 |
| `terms.json`, `data/*.json` | 용어·상황·업무 순서·연간 업무, 공개 ID, 검수 기록 |
| `sw.js` | 오프라인 저장. 파일을 새로 만들면 `CORE` 목록에 넣고, 파일을 고친 뒤에는 `node scripts/stamp-sw.mjs`로 `VERSION` 해시를 갱신합니다 |

- 화면 문구나 기능을 고칠 때는 위 표에서 해당 화면의 `js/app-*.js`를 고칩니다. 8개 파일은 `index.html`이 순서대로 불러오는 고전 스크립트라 함수·변수를 서로 그대로 씁니다(빌드 없음). 새 파일을 추가하면 `index.html`, `sw.js`의 `CORE`, `scripts/app-parts.mjs`의 개수를 함께 고칩니다.
- 파일 맨 위(바로 실행되는 줄)에서는 뒤 파일의 함수를 부르지 마세요. 함수 안에서 부르는 것은 괜찮습니다.
- 새 화면은 `css/app.css`의 공용 클래스(`.ui-card`, `.ui-chip`, `.ui-btn-primary`, `.ui-label`)를 쓰고, 버튼은 아래 '버튼 연결' 방식으로 적습니다.
- 용어 내용은 `terms.json`, 덧붙인 용어, 상황 가이드(16번부터), 업무 순서(`courses`, 11번부터)는 `data/terms-extra.json`, 검수 기록은 `scripts/content-review.mjs`(→ `docs/CONTENT_REVIEW.md`)로 고칩니다.

## 자동 점검

PR을 열거나 main에 올리면 GitHub Actions(**자동 점검**)가 돌아갑니다. 빨간 X가 뜨면 Actions 탭에서 어떤 줄이 실패했는지 볼 수 있습니다.

| 점검 | 직접 실행 |
| --- | --- |
| JSON 형식, 자바스크립트 문법(인라인 포함), 파일 참조, 오프라인 저장 목록 | `node scripts/static-check.mjs` |
| 저장·백업·검색·공개 ID 규칙 | `node scripts/usability-check.mjs` |
| 저장 키 계약과 옛 ID 대응표 | `node scripts/r0a-contract.mjs verify` |
| 버튼 동작 연결(data-act)·보안 정책(CSP)·내장 라이브러리 | `node scripts/action-check.mjs` |
| 우리 학교 팩·학사일정 파일·담당자 연결·물어볼 것 노트 | `node scripts/school-check.mjs` |
| 오프라인 저장본 버전 해시 | `node scripts/stamp-sw.mjs --check` (갱신: `node scripts/stamp-sw.mjs`) |
| 근거 법령 조문이 바뀌었는지 (매달 5일 자동 실행) | `node scripts/law-check.mjs` |
| 근거 링크가 아직 열리는지 (매달 5일 자동 실행) | `node scripts/link-check.mjs` |
| 모든 화면을 PC·휴대폰 크기로 열어 오류 확인 | `npm i --no-save playwright && npx playwright install chromium && node scripts/smoke-test.mjs` |

스모크 테스트는 `SMOKE_WIDTH=390 node scripts/smoke-test.mjs`처럼 화면 크기(1366·390·320)를 하나만 골라 돌릴 수 있습니다.

## 버튼 연결 (onclick을 쓰지 않음)

보안 정책(CSP)이 화면에 직접 적은 코드(`onclick="..."`, `<script>` 안 글)를 막습니다. 버튼과 입력 칸은 이렇게 적습니다.

- `data-on-click="closeModal(false); router.navigate('year')"` — 함수 호출만 적을 수 있습니다. `click`, `change`, `input`, `submit`, `keydown`, `mousedown`, `compositionend`, `toggle`, `mouseenter`를 지원합니다.
- 인자: `'글자'`, 숫자, `true`/`false`/`null`, `event`, `this`, `this.value`, `this.value.trim()`, `this.checked`, `this.open`, `this.dataset.이름`, `Number(this.value)`
- 조건·대입·계산이 필요하면 함수를 하나 만들어 그 이름을 적습니다.
- 짧은 표기: `data-act="함수이름"`(+`data-arg` / `data-arg-num` / `data-arg-key`), `data-nav="화면"`(+`data-nav-param`)
- 빠뜨린 함수나 잘못 적은 문장은 `node scripts/action-check.mjs`와 스모크 테스트가 잡아냅니다.

## 바뀐 내용 알리기

용어 내용을 고쳤거나 보탰으면 기록합니다. 교직함과 홈의 '최근 바뀐 내용'에 30일 동안 보입니다.

`node scripts/content-review.mjs change term:36 --type fix --note "연금 개시 나이 추가"`

## 의견 받기 설문 연결

1. 구글 설문을 만듭니다. 문항은 긴 글 하나('의견 내용')면 충분합니다. 이메일 수집은 끕니다.
2. 설문의 '미리 채워진 링크 가져오기'로 문항 번호(`entry.숫자`)를 확인합니다.
3. `js/app-6-shell.js`의 `FEEDBACK_CONFIG`에 `formUrl`(응답 주소)과 `formEntry`를 적습니다. 그러면 '설문으로 보내기'가 첫 번째 버튼이 되고, 적은 내용이 설문에 채워집니다.

## 아이콘과 첫 화면 속도

- 아이콘 글꼴은 쓰는 것만 남긴 축소본(`vendor/fontawesome/icons.css`)입니다. 새 `fa-…` 아이콘을 쓰면 `scripts/subset-icons.mjs` 맨 위의 두 줄을 실행하고 결과를 함께 커밋합니다. 빠뜨리면 `action-check`가 알려 줍니다.
- `js/font-load.js`가 시작 자료를 미리 요청하고, 처음 온 방문이면 Pretendard 글꼴을 첫 화면 뒤에 받습니다. 오프라인용 저장은 그 뒤에 합니다.

## 학급 명단과 학생 이름

- 명단(`class_names`)은 선생님이 적은 그대로 저장합니다. 읽을 때는 `parseNameList()`로 이름만, 번호가 필요하면 `classRoster()`나 `studentLabel()`을 씁니다. `Storage.get('class_names')`를 직접 나누지 마세요.
- 글에서 이름을 가리거나 찾을 때는 반드시 `bareName()`으로 번호를 뗀 이름을 씁니다. 번호가 붙은 채로 비교하면 가려지지 않습니다.
- 글 속 이름은 `namePatterns()`가 온전한 이름, 띄어 쓴 이름, 성을 뺀 이름 세 모양으로 찾습니다. 정규식 뒤돌아보기(`(?<!…)`)는 오래된 아이폰에서 앱이 멈추므로 쓰지 않습니다.
- 예전에 '1.강하늘'로 저장된 기록은 `getCounsel()`·`getAttendance()`·`getRecordDrafts()`가 읽을 때 같은 학생으로 이어 줍니다.

## 개인 기록 잠금 범위

- 기본: 상담 기록, 상담 일정, 생기부 초안, 출결 증빙(`Vault.BASE`)
- 넓게 잠그기(선택): 학급 명단, 자리 배치, 물어볼 것 노트(`Vault.EXTRA`)
- 학급 명단이 잠겨 있으면(`Vault.namesLocked()`) 이름을 가릴 수 없으므로 AI 보내기와 검색어 기록을 막습니다. 명단으로 이름을 가리는 기능을 새로 만들면 같은 확인을 넣으세요.

## 화면 디자인 (공식 안내형)

- 색은 `css/app.css`의 `:root`와 `.dark`에 있는 변수로만 정합니다. 남색 `--paper-deep`은 띠와 선택 표시, 파랑 `--paper-primary`는 주 버튼, 빨강 `--sos`·`--paper-danger`는 긴급·삭제에만 씁니다.
- Tailwind의 파랑과 모서리는 `tailwind.config.cjs`에서 사이트 색으로 맞춰 두었습니다(모서리 6px·8px, 카드 그림자 없음). 화면마다 다른 색을 쓰지 말고 파랑 한 가지에, 주의는 노랑, 삭제·긴급은 빨강만 씁니다.
- 순서·풀이·목록은 새로 꾸미지 말고 있는 모양을 씁니다: 글 묶음 `.guide`·`.term`, 줄 목록 `.home-rows`·`.result-rows`·`.doc-pick-item`, 접는 칸 `.guide-more`, 버튼 `.ui-btn`·`.ui-btn-primary`, 분류 버튼 `.cat-btn`.
- 글씨는 본문 16px(`text-sm`), 설명·이름표·버튼 15px(`text-xs`)입니다. Tailwind 기본값과 다르니 `tailwind.config.cjs`를 확인하세요. 더 작은 글씨는 아래 메뉴와 하단 문구에만 씁니다.
- 입력 화면은 `.page` 안에 구역 `.sec`(굵은 윗선), 칸 이름 `.field`, 입력 칸 `.field-in`, 버튼 줄 `.btn-row`, 기록 줄 `.recs`·`.rec`를 씁니다. 예전 화면의 구역은 `.panel`입니다. 상자와 그림자는 쓰지 않습니다.
- 빠진 칸은 알림 대신 `fieldError(칸 id, 설명)`로 그 칸에 표시하고, 저장한 기록은 `showNewRecord(id)`로 바로 보여 줍니다.
- 창은 제목(`#setup-wizard-title`)과 '닫기' 글자 버튼으로 시작합니다. 지우는 버튼은 `.ui-btn.is-danger`입니다.
- 버튼 이름은 하나로 씁니다. 우리 반 정보 창은 `classInfoLabel()`(우리 반 정보 넣기/고치기), 교실 TV로 크게 띄우는 것은 '전체 화면'입니다. 템플릿·보드·클릭·세팅 같은 말 대신 양식·체크리스트·누르기·준비를 씁니다.
- 없앤 화면의 옛 주소는 `js/app-2-home.js`의 `GONE_VIEWS`에서 다른 화면으로 돌려 줍니다.
- 글꼴은 Pretendard(본문·굵게 두 가지)이고, 받기 전에는 기기 기본 고딕으로 보입니다.
- 홈은 남색 띠(문구·검색·긴급) → 분야별 바로가기 5개 → 이번 주 할 일 | 곧 바뀌는 법령 순서입니다. 상자나 색 배경을 더하지 말고 선과 간격으로 나눕니다.
- 홈에 새 바로가기를 늘리는 대신 `homeSheet()`의 목록 창(기록과 문서·이달의 브리핑·내 고정핀·처음 준비할 것)이나 `index.html`의 전체 메뉴에 넣습니다. 자주 쓰는 것이 아니면 '더 보기'(`#menu-more`)에 넣고, 이름 옆에 짧은 설명을 붙입니다.
- '바뀌는 법령'(시행 뒤 30일까지 보임)과 '근거 법령 조문 N곳 확인'은 `data/law-status.json`에서 나옵니다. 확인일과 조문 수는 `node scripts/law-check.mjs --save`가 적고, 시행 뒤 30일이 지난 법령은 저절로 빠집니다.

## 새 용어를 넣을 때

- `data/terms-extra.json`에 용어를 넣고 `version`을 올린 뒤, `data/content-meta.json`에 근거(`sources`)와 확인 기록(`items`)을 함께 적습니다. `extraTermsVersion`도 같은 수로 맞춥니다.
- 근거는 법령이나 교육부·교육청 등 공식 기관 자료만 씁니다. 받아 주는 주소는 `scripts/usability-check.mjs`에 있습니다. 근거 조문을 넣은 뒤에는 `node scripts/law-check.mjs --save`를 실행합니다.
- **관련 도구와 양식**은 `js/app-1-core.js`의 `TERM_TOOLS`에 용어마다 직접 적은 것만 보입니다. 붙일 것이 없으면 `NO_TOOLS`에 번호를 넣습니다. 둘 중 한 곳에 없으면 검사에서 멈춥니다. 링크 이름은 상황 가이드·업무 순서·양식의 실제 제목에서 저절로 만들어집니다.
- **누구에게 물어볼까요?**는 `js/app-1-core.js`의 `TERM_ASK`에서 용어마다 정합니다. 부서 이름은 지역마다 다르므로 '교육지원청 학적 담당'처럼 적습니다. 물어볼 곳이 없으면 빈칸으로 두면 그 줄이 숨습니다.
- 전화번호는 공식 페이지에서 확인한 **전국 번호**만 넣고, 새 번호는 `scripts/usability-check.mjs`의 `known`에도 더합니다. 2026-12-25에 확인한 근거: 1395 [정책브리핑](https://www.korea.kr/multi/visualNewsView.do?newsId=148929752), 1342 [정책브리핑](https://www.korea.kr/multi/visualNewsView.do?newsId=148967250), 1336 [정부민원안내 110](https://www.110.go.kr/data/counselView.do?num=A01_659799), 1366 [중앙디지털성범죄피해자지원센터](https://d4u.stop.or.kr/ko/support/content/info), 1588-4321 [인사혁신처](https://www.mpm.go.kr/mpm/info/compens/compens02), 126 [국세청](https://www.nts.go.kr), 1600-7440 [교육부 인증센터](https://www.epki.go.kr/faq/view.do?m=0504&boardSeq=100874). (1600-8787은 경기도교육청 번호라 쓰지 않음)
- **관련 교직어**는 `js/app-1-core.js`의 `SEARCH_LINKS`에서 함께 묶인 용어가 나옵니다. 묶인 것이 없으면 같은 분류에서 고르므로, 꼭 보여 줄 용어가 있으면 `related`에 이름을 적습니다.
- **자주 묻는 질문**(`faq`)과 **준비할 서류**(`docs`)는 기준 용어면 `js/data.js`의 `TERM_ENRICH_MAP`, 덧붙인 용어면 `enrich`에 넣습니다. 비어 있으면 그 칸이 숨습니다.
- `SEARCH_LINKS`에는 '보상'처럼 다른 낱말 속에 들어가는 짧은 말을 넣지 마세요('연가보상비' 검색에 섞입니다).
- 선생님이 쓸 만한 말은 `SEARCH_LINKS`에 넣고 `scripts/search-cases.json`에 기대하는 결과를 적습니다.

## 휴대폰 뒤로 버튼

- 창을 연 상태에서 '뒤로'를 누르면 창만 닫힙니다(`js/app-6-shell.js`의 `BACK_CLOSES`). 새 창을 만들면 여기에 닫는 방법을 넣습니다.
- 주소의 `#` 뒤를 바꿀 때는 `location.hash`에 바로 쓰지 말고 `goHash()`를 씁니다.
