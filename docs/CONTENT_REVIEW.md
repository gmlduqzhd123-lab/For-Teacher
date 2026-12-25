# 내용 검수 기록 남기는 법

앱의 용어·상황 가이드·업무 순서 화면에는 **내용 확인 정보**(검수 상태, 최종 확인일, 내용 기준일, 대조한 근거)가 표시됩니다. 기록은 `data/content-meta.json`에 있고, 아래 도구로만 고칩니다.

| 상태 | 앱 표시 | 조건 |
| --- | --- | --- |
| `needs-review` | 📝 검수 전 · 실무 경험 기반 정리 | 기본값 |
| `reviewed` | ✅ 공식 근거와 대조 완료 | 근거(`sourceIds`)와 확인일(`checkedAt`)이 **모두** 있어야 함. 하나라도 없으면 앱이 검수 전으로 표시 |
| `reviewed` + 다시 확인할 날 지남 | 🔁 공식 근거와 대조 완료 · 다시 확인할 때가 됨 | 앱이 `recheckBy`를 보고 자동으로 표시 |
| `reviewed` + 지난 학년도 지침 | 📅 2026학년도 지침 기준 · 새 지침 확인 필요 | 앱이 3월 1일부터 근거의 `schoolYear`를 보고 자동으로 표시 |
| `needs-update` | ⚠️ 지침 변경 확인 중 | 개정 소식 등으로 다시 확인이 필요할 때 |

## 순서

1. 상세 화면 내용을 공식 근거(법령·훈령·고시, 교육청 지침)와 한 줄씩 대조합니다.
2. 근거 목록 확인: `node scripts/content-review.mjs sources`
   목록에 없는 근거는 `data/content-meta.json`의 `sources`에 `id`, `title`, `kind`, `url`(법령정보센터나 문서를 발행한 기관의 공식 주소)로 먼저 추가합니다.
3. 대조 완료 기록:
   `node scripts/content-review.mjs mark term:4 --source law-school-violence --date 2026-10-25 --scope "전국 공통"`
4. 개정 등으로 다시 봐야 하면 `flag`, 기록을 지우려면 `reset`.
5. `node scripts/usability-check.mjs`로 기록 형식을 점검한 뒤 커밋합니다.

항목 ID는 `term:<번호>`, `situation:<id>`, `workflow:<id>` 형식이며 `data/content-meta.json`의 `items`에서 찾을 수 있습니다. 전체 현황은 `node scripts/content-review.mjs status`, 앱에서는 **나의 교직함 › 내용 검수 현황**에서 볼 수 있습니다.

## 해마다 새로 나오는 지침 바꾸기

교육청 연간 지침, 생활기록부 기재요령, 학교폭력 가이드북처럼 해마다 새로 나오는 자료는 `sources`에 `schoolYear`(적용 학년도)를 적어 둡니다.

1. 바꿔야 할 근거와 항목 보기: `node scripts/content-review.mjs years --year 2027`
2. 새 지침이 나오면 등록: `node scripts/content-review.mjs renew <지난 근거ID> --id <새 근거ID> --title "…" --url "…" --year 2027`
   관련 항목이 앱에 '지침 변경 확인 중'으로 바뀌고, 항목마다 실행할 `mark` 명령이 나옵니다.
3. 새 지침 본문과 한 줄씩 대조하고 내용을 고친 뒤 `mark`로 기록합니다. 고친 내용이 있으면 `change`도 남깁니다.
4. 더 쓰지 않는 지난 근거는 `sources`에서 지웁니다.

## 다시 확인할 날

한날에 확인한 항목이 한꺼번에 '재확인 필요'가 되지 않도록 항목마다 `recheckBy`를 나눠 정합니다. 규칙은 `scripts/review-plan.mjs`에 있습니다.

| 근거 | 다시 확인하는 때 |
| --- | --- |
| 해마다 새로 나오는 지침 | 다음 학년도 3월 8일부터 6주 |
| 보수·수당·세금 | 다음 1월 11일부터 3주 |
| 그 밖의 법령 | 확인일 150일 뒤부터 17주 (우선 목록 먼저) |

- 곧 확인할 항목: `node scripts/content-review.mjs due --days 45`
- `mark`를 하면 가장 한가한 주가 자동으로 정해집니다. 전체를 새로 나누려면 `plan`.

- 근거 법이 바뀌는 날이 정해져 있으면 `data/law-status.json`의 `upcoming`에 시행일·조문·관련 항목과 선생님께 보일 제목(`title`)·설명(`text`)을 적습니다. 홈의 '곧 바뀌는 법령'에도 그대로 나옵니다. 그러면 시행일부터 2주 안으로 재확인 날짜가 잡힙니다(`plan` 실행).

## 곧 바뀔 내용 알리기

아직 확정되지 않았지만 곧 바뀔 내용은 용어 창에 '곧 바뀌어요'로 보여 줄 수 있습니다. 정한 날이 지나면 저절로 사라집니다.

`node scripts/content-review.mjs notice term:32 --note "…" --until 2027-02-28` (지우기: `notice term:32`)

## 근거 자료 자동 점검

`.github/workflows/links.yml`이 매달 5일에 두 가지를 확인합니다. 바뀐 것이 있으면 실패로 끝나 GitHub가 메일로 알립니다.

**법령 조문** (`scripts/law-check.mjs`)
- 용어의 근거 법령과 근거 제목에 적힌 조문(예: 저작권법 제25·37조)을 국가법령정보센터에서 읽어, 기록해 둔 글과 비교합니다. 띄어쓰기나 개정 날짜 표시만 바뀐 것은 무시합니다.
- 바뀐 조문이 나오면 관련 항목을 다시 대조해 고친 뒤 `node scripts/law-check.mjs --save`로 새 글을 기록합니다.
- 새 근거 조문을 넣었을 때도 `--save`를 한 번 실행해야 자동 점검이 통과합니다.
- 별표, 부칙, 조례는 비교하지 않습니다. 훈령·예규·고시는 새 번호로 바뀌었는지만 봅니다.

**자료 주소** (`scripts/link-check.mjs`)
- 법령정보센터가 아닌 주소가 아직 열리는지 봅니다. 결과 요약에는 다음 45일 안에 다시 확인할 항목도 나옵니다.
- '확인 못 함'은 접속이 막혔거나 제목이 안 보이는 경우라 직접 눌러 확인합니다. 실패로 치지 않습니다.
- 글이 지워진 뒤 비슷한 낱말이 많은 목록 화면이 뜨면 못 잡을 수 있습니다.

손으로 돌리기: GitHub의 Actions › 근거 자료 점검 › Run workflow. 저장소에 60일 동안 변경이 없으면 GitHub가 예약 실행을 멈춥니다. 그때는 Actions 화면에서 다시 켭니다.
