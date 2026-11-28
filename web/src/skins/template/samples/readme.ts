/* 견본 스킨에 같이 넣는 제작자 안내(README.md) */
export const README = `# WIPH 템플릿 스킨 만들기

템플릿 스킨은 **Liquid 템플릿 + CSS + 그림·글꼴**로 만들어요. 자바스크립트는 넣을 수 없고, 움직임은 \`data-wip\` 속성과 CSS로 만들어요.
관리 > 사이트 > 템플릿 스킨에서 zip으로 올리면 검사 → 미리보기 → 적용 순서로 바뀌어요. 관리 화면과 로그인 화면은 스킨과 상관없이 기본 모양이에요.

## 파일

| 파일 | 하는 일 |
|---|---|
| \`skin.json\` | id(영문 소문자·숫자·하이픈), name, version, author, description, core(필요한 WIPHCore 버전), settings(관리자가 고르는 값) |
| \`layout.liquid\` | **꼭 필요.** 모든 공개 화면의 공통 틀. \`{% content %}\` 자리에 화면 내용이 들어가요 |
| \`home.liquid\` | 첫 화면(최신 글). 없으면 기본 화면 |
| \`list.liquid\` | 카테고리 글 목록. 없으면 기본 화면 |
| \`post.liquid\` | 글 화면. 없으면 기본 화면 |
| \`page.liquid\` | 페이지(장비 목록 같은 고정 글). 없으면 기본 화면 |
| \`snippets/*.liquid\` | 조각. \`{% render "snippets/card", p: p %}\` |
| \`style.css\` | 스킨 CSS 하나. 그림·글꼴은 \`url(assets/…)\` |
| \`assets/\` | 그림(png·jpg·webp·gif·avif·svg), 글꼴(woff2·woff). 한 파일 2MB, 모두 합쳐 6MB |
| \`preview.png\` | 관리 화면 미리보기 그림(선택) |

\`{% content %}\` 맨 위에는 코어가 지금 묶음(카테고리·게시판 영역)의 하위 메뉴 줄 \`nav.subnav\`를 넣어요. 지금 화면 링크에는 \`aria-current="page"\`가 붙어요. 메뉴의 하위 항목은 \`menu[].children\`으로도 넘어와서 휴대폰 메뉴 같은 곳에 직접 그릴 수 있어요.
게시판, 검색, 알림, 내 정보 같은 화면은 기본 화면이 \`{% content %}\` 자리에 들어가요. CSS로 꾸밀 수 있어요.
관리 > 첫 화면에서 "블록 배치"를 고르면 첫 화면은 \`home.liquid\` 대신 코어 블록 화면(\`.hb\`, \`.hb-grid\`, \`.hb-block\`, \`.hb-head\`, \`.hb-list\`, \`.hb-photos\`)이 들어가요.

## 템플릿에 넘어오는 값

- 어디서나: \`site\`(name, description, about, operator, logo.type·text·src, icon(파비콘 주소, 없으면 비어 있음), lang(사이트 언어 태그), since, year, footer_links, rss, privacy, search), \`me\`(로그인했으면 nick, grade, admin, unread, dms, initial / 아니면 비어 있음), \`settings\`(skin.json의 설정 값)
- layout: \`menu\` — [{ label, href, count, children: [{ label, href, count }] }]
- home·list: \`page\`(kind, title, description, count, category), \`posts\` — [{ title, url, excerpt, date, date_long, iso, category, category_url, minutes, cover{src,width,height}, photo_count, series, series_no }], \`notices\`(pinned, feed), \`categories\`
- post: \`post\`(title, url, date, date_long, iso, minutes, category{name,url}, parent, cover, excerpt, author, series{name, items[{title,url,no,current}]}, older, newer, comment_count, archived)
- page: \`page\`(title, url, parent, children)

{{ }} 출력은 모두 이스케이프돼요. 값 안의 HTML을 그대로 쓰는 곳은 없어요(본문은 \`{% content %}\`).

## 여러 언어(사이트 언어 따라가기)

사이트 언어는 관리 > 사이트 > 언어와 시간대에서 정해요(지금 한국어·영어). 스킨 안의 문구는 \`skin.json\`의 \`strings\`에 언어별로 두고, 템플릿에서 \`t\` 필터로 꺼내요.

\`\`\`json
"strings": {
  "ko": { "menu.open": "메뉴 열기", "list.count": "글 {n}개" },
  "en": { "menu.open": "Open menu", "list.count": "{n} posts" }
}
\`\`\`

\`\`\`liquid
<button aria-label="{{ 'menu.open' | t }}">…</button>
<p>{{ 'list.count' | t: page.count }}</p>
\`\`\`

- 사이트 언어 문구가 없으면 \`ko\`를, 그것도 없으면 키를 그대로 보여 줘요.
- \`t: 값\`으로 값 하나를 \`{n}\` 자리에 끼울 수 있어요.
- 키는 영문 소문자·숫자·점·밑줄(40자까지), 언어마다 300개까지예요.
- \`site.lang\`에 사이트 언어 태그(\`ko-KR\`, \`en-US\`)가 들어 있어요. \`<html lang>\`은 코어가 맞춰요.
- 날짜(\`date\`, \`date_long\`)는 코어가 사이트 언어·시간대로 만들어 넘겨요.

## 기능 덩어리(코어가 채움)

\`{% content %}\` \`{% comments %}\` \`{% reactions %}\` \`{% follow %}\` \`{% save %}\` \`{% share %}\` \`{% series %}\`
\`{% search_box %}\` \`{% account %}\`(로그인·쪽지·알림·관리) \`{% home_notice %}\`(첫 화면 고정 공지) \`{% ad_end %}\`

## 움직임: data-wip 속성

| 속성 | 하는 일 |
|---|---|
| \`data-wip="nav"\` | 안의 링크 중 지금 화면에 \`aria-current\` |
| \`data-wip="menu-toggle"\` + \`data-wip-menu\` | 버튼으로 메뉴 열고 닫기(대상에 \`data-open="true"\`, 다른 대상은 \`data-target="선택자"\`) |
| \`data-wip="theme-toggle"\` | 자동·라이트·다크 바꾸기(\`<html data-theme>\`) |
| \`data-wip="sticky-hide"\` | 내리면 \`data-hidden="true"\`, 올리면 false |
| \`data-wip="reveal"\` | 화면에 들어오면 \`.in\` |
| \`data-wip="pointer"\` | 마우스 위치 \`--mx\`, \`--my\`(0~1) |
| \`data-wip="tilt"\` | 기울기 \`--tx\`, \`--ty\`(-1~1) |
| \`data-wip="scroll"\` | 스크롤 진행 \`--progress\`(0~1). \`data-scope="page"\`면 페이지 전체 |
| \`data-wip="intro"\` | 첫 방문 인트로. \`data-once="day|session|always"\`, \`data-min="2s"\`, \`data-skip\`(누르면 건너뛰기). 재생 중 \`.playing\`, 끝나면 \`.done\` 뒤 사라짐 |
| \`data-wip="tabs"\` | 안의 \`[data-tab=이름]\` 버튼과 \`[data-panel=이름]\` |
| \`data-wip="collapse"\` + \`aria-controls\` | 접고 펴기 |

그 밖에: 동작 스크립트가 돌면 \`<html class="wip-js">\`(등장 효과로 처음에 숨길 때는 \`.wip-js .카드:not(.in)\`처럼 써서, 스크립트가 늦어도 내용이 보이게), 다른 화면으로 가는 동안 \`<html data-loading>\`, 그림이 다 오면 \`img.is-loaded\`. 화면 모드 버튼에는 \`data-mode="auto|light|dark"\`가 붙어요. "동작 줄이기"를 켠 방문자에게는 인트로를 건너뛰고 움직임 값을 고정해요.

## 쓸 수 없는 것(올릴 때 검사)

- \`<script>\`, \`on…=\` 속성, \`javascript:\` 주소, \`<iframe>\` \`<object>\` \`<embed>\` \`<form>\` \`<link>\` \`<meta>\` \`<base>\` \`<style>\`
- CSS의 \`@import\`, 바깥 주소 \`url()\`, \`expression\` 같은 실행되는 CSS
- 그림·글꼴은 \`assets/\` 안의 파일만. 링크(\`<a href>\`)만 바깥 주소를 쓸 수 있어요
- \`{% include %}\` 대신 \`{% render %}\`

템플릿을 그리다 오류가 나면 그 화면은 기본 화면으로 대신 보여요.
`;
