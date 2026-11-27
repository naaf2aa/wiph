# 데이터 모델 (DynamoDB 단일 테이블, 이름은 사이트 ID)

키: `PK`(파티션), `SK`(정렬), 보조 인덱스 `GSI1`(`GSI1PK`, `GSI1SK`). 시각은 모두 ISO 8601 UTC 문자열로 저장하고, 화면에서 KST로 바꾼다.

## 항목 종류

| 종류 | PK | SK | GSI1PK | GSI1SK | 주요 속성 |
|---|---|---|---|---|---|
| 카테고리 | `CAT#<id>` | `META` | `CATS` | `<order 4자리>#<id>` | name, parent, view(gallery/list), archivedAt, ex(아카이브 설명), kids(always/active) |
| 블로그 글 | `POST#<slug>` | `META` | `CATPOSTS#<category>` | `<publishedAt>#<slug>` | title, category, excerpt, body(마크다운), cover, photos, files, youtube, status, publishedAt, createdAt, updatedAt, obsidian |
| 사이트 설정 | `SITE` | `MENU` | | | items: [{key, show, kids}] |
| 페이지 (3단계) | `PAGE#<id>` | `META` | `PAGES` | `<parent or _>#<order>` | title, parent, body |
| 게시판 (5단계) | `BOARD#<id>` | `META` / `POST#<no 6자리>` / `COUNTER` | | | 번호 카운터는 `UpdateItem ADD` |
| 회원 (4단계) | `USER#<id>` | `META` | `NICK#<소문자 닉네임>` | `USER` | grade, otp, otpDue, block |

## 주요 조회
- **카테고리 목록**: GSI1 `CATS` 전부(수십 개 이하).
- **카테고리 글 목록**: GSI1 `CATPOSTS#<id>`, `GSI1SK` 역순. 상위 카테고리는 자기 자신과 하위 카테고리 결과를 합친다.
- **최신 글**: 보관되지 않은 카테고리마다 위 조회를 하고 합쳐서 정렬한다. 카테고리가 수십 개 이하라 충분히 빠르다. 늘어나면 `GSI2`(`POSTS`/publishedAt)를 추가한다.
- **글 하나**: `POST#<slug>` / `META`.
- **이전·다음 글**: 같은 카테고리 목록에서 앞뒤를 찾는다.

## 상태와 공개 규칙
- `status`: `draft`, `published`. 예약 발행은 `published` + 미래 `publishedAt`으로 표시한다. 목록과 글 조회에서 `publishedAt <= now`인 것만 보여 준다.
- 글 주소(slug)는 한 번 정하면 바꾸지 않는다. 카테고리 이름을 바꿔도 주소는 그대로다.

## 사진
- `cover`, `photos.<id>`: `{ key, w, h, cap?, exif?, showExif? }`
- `key`가 `sample/…`이면 저장소에 들어 있는 예시 이미지, `media/…`이면 S3 웹용 버킷이다(3단계).
- 본문에서는 `![](photo:<id>)`로 부르고, 화면에 그릴 때 설명과 EXIF를 붙인다.

## 로컬 개발
`TABLE_NAME` 환경 변수가 없으면 `src/lib/fixtures.ts`의 예시 데이터를 쓴다(CRM의 메모리 모의와 같은 방식).

## 2026-11-19 추가
| 항목 | PK | SK | 내용 |
|---|---|---|---|
| 답글 | (댓글과 같음) | `CMT#…` | `parent`(맨 위 댓글 SK, 한 단계만), `deleted`(답글이 있는 댓글을 지우면 자리만 남김) |
| 알림 | `NOTIF#<sub>` | `<시각>#<id>` | type(comment·reply·mention), from(보낸 사람 닉네임), title, snippet, href, read, ttl 90일 |
| 방문 통계 | `STAT#<KST 날짜>` | `TOTAL` · `P#<주소>` · `R#<경로 종류>` · `H#<사이트>` | n(ADD), ttl 400일. 쿠키·IP 없음, 운영진·봇 제외 |
| 사이트 설정 | `SITE` | `SETTINGS` | promote {on, days, comments}: 새내기 자동 승급(기본 꺼짐) |
| 회원 | `USER#<sub>` | `META` | `cmtCount`, `firstCommentAt`(승급 판단, 꺼져 있어도 쌓음), `promotedAt` |
| 블로그 글 | `POST#<slug>` | `META` | `author`(처음 쓴 관리자 sub, 댓글 알림 받는 사람) |
| 닉네임 색인 | `NICK#<소문자>` | `META` | `nick`(표시용) + GSI1 `NICKIDX#<첫 글자>` / `<소문자 닉네임>`: @닉네임 자동 완성(4글자부터 앞부분 찾기, 2~3글자는 정확히 일치) |
| 공지 | `NOTICES` | `<범위>#<시각>#<id>` | 고치면 `editedAt`(제목·내용만, 범위는 그대로) |
