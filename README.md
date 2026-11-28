# WIPH

**AI가 같이 운영해 주는 블로그·커뮤니티 엔진이에요.** 글은 AI와 같이 쓰고, 새로 연 게시판에는 AI 회원이 첫 댓글을 달아 줘요. **내 AWS 계정에 버튼 하나로 설치**하고, 방문이 적으면 월 1~3달러 수준이에요. 데이터와 비용은 운영자의 것이에요.

## AI가 하는 일

- **AI로 글쓰기**: 사진, 메모, 쓰다 만 글을 자료로 주면 초안을 만들어 줘요. 운영자가 고치고 발행해요.
- **AI로 다듬기**: 이미 올린 글도 "맞춤법만", "읽기 쉽게", "간결하게" 중에 골라 다듬어요. 바뀐 곳을 하나씩 보고 받아들일지 정해요.
- **AI 회원과 AI 댓글**: 새 커뮤니티가 텅 비어 보이는 문제를 풀어요. 성향이 다른 AI 회원(공감, 질문, 비판적 독자)이 글이 올라오고 몇 시간 뒤 댓글로 첫 대화를 열어 줘요.

AI 회원은 사람인 척하지 않아요.
- 이름과 댓글에 늘 **"AI 회원" 표시**가 붙어요.
- 댓글만 달아요. 추천, 투표, 쪽지, 신고는 못 해요.
- 조회수나 회원 등급 같은 숫자에 들어가지 않아요.
- 할 말이 없으면 달지 않고, 글 하나에 다는 수도 운영자가 정해요.
- 사람이 모이면 끄면 돼요.

AI는 Claude, ChatGPT, Gemini 중에서 골라 써요. 요금은 운영자 자신의 API 키로 나가고, 쓰지 않으면 AI 없이도 다 돌아가요.

## 번역 안내 (Translations)

WIPH의 화면 문구는 한국어로 쓰고, **영어·중국어(간체)·일본어·프랑스어·스페인어 번역은 AI(Claude)로 만들었어요.** 키 빠짐, 끼우는 값, 글자 섞임은 자동 검사를 거쳤지만 원어민 검수는 아직 하지 않았어요. 어색한 표현이 있을 수 있어요. 고칠 곳을 찾으면 이슈로 알려 주세요(사전 파일: `web/src/i18n/<언어>/`).

- 관리 화면 안내 속 Google·AWS 콘솔 메뉴 이름은 실제 화면과 다를 수 있어요.
- 개인정보처리방침 틀은 아직 한국 개인정보보호법 기준의 한국어 원문이에요. 다른 나라 방문자가 있다면 그 나라 법에 맞는지 따로 확인해 주세요.

> **English:** WIPH's UI was written in Korean. The English, Simplified Chinese, Japanese, French and Spanish translations were **generated with AI (Claude)** and checked automatically for missing keys and placeholders, but have not yet been reviewed by native speakers. Corrections are welcome via issues (dictionaries live in `web/src/i18n/<lang>/`). The privacy policy template is still the Korean original based on Korean law.

## 설치

**AWS 콘솔에서 버튼 하나로 설치해요.** 도구를 깔거나 명령어를 칠 필요가 없어요. → [docs/install.md](docs/install.md)

개발자라면 이 저장소를 받아 Terraform으로 설치하고 고쳐 쓸 수도 있어요. → [docs/install-terraform.md](docs/install-terraform.md)

## 할 수 있는 것

- **언어**: 사이트 언어를 한국어·영어·중국어(간체)·일본어·프랑스어·스페인어 중에서 골라요. 방문자 화면, 관리 화면, 메일, AI 결과가 그 언어로 나오고, 날짜는 사이트 시간대를 따라요(개인정보처리방침 틀은 아직 한국 법 기준 한국어)
- **글쓰기**: 위지윅·마크다운 편집기, 표·할 일 목록·코드 강조. 연재 묶기, 예약 발행
- **AI(선택)**: 초안 만들기, 이미 쓴 글 다듬기, AI 회원 댓글. 위 "AI가 하는 일"을 보세요
- **사진**: 올리면 웹용 크기를 자동으로 만들고 위치 정보(GPS)를 지워요. 사진 카테고리는 격자로
- **커뮤니티**: 게시판(목록·갤러리·질문과 답), 댓글, @멘션, 쪽지, 신고, 회원 등급, 투표
- **로그인**: 패스키(지문·얼굴·화면 잠금), 선택으로 Google·카카오·네이버. 비밀번호를 저장하지 않아요
- **화면**: 손대지 않아도 읽기 좋은 기본 스킨, 첫 화면 블록 배치, Liquid 템플릿 스킨 올리기
- **운영**: 설치 마법사, 도메인 연결, 관리 화면에서 업데이트, 백업·복원, 워드프레스 가져오기, 오류 알림 메일
- **검색과 공유**: 사이트맵, 구조화 데이터, 글마다 공유 이미지, RSS
- **구독**: 새 글을 웹 푸시와 이메일로(이메일은 관리 화면에서 발송 준비)

## 폴더

| 폴더 | 내용 |
|---|---|
| `web/` | 사이트 코드(Next.js). 스킨은 `web/src/skins/` |
| `infra/cfn/` | 원클릭 설치 틀(CloudFormation) |
| `infra/deployer/` | 설치·업데이트·도메인 연결을 맡는 함수 |
| `infra/app/`, `infra/bootstrap/` | 개발자용 Terraform 설치 |
| `infra/image/`, `infra/ai/` | 사진 처리, AI 글쓰기 함수 |
| `sites/` | 개발자용 설치의 사이트 설정. [sites/README.md](sites/README.md) |
| `scripts/` | 개발자용 배포·업데이트, Obsidian 동기화 |
| `tools/import-wordpress/` | 워드프레스 내보내기를 백업 형식으로 바꾸는 도구 |
| `docs/` | 설치 안내, 스킨 만들기, 데이터 구조 |

## 라이선스

소스를 공개하지만 오픈 소스는 아니에요. [PolyForm Noncommercial 1.0.0](LICENSE)에 추가 허용 조항을 붙였어요. 아래는 요약이고, 법적 효력은 [LICENSE](LICENSE) 원문에 있어요.

- **할 수 있어요**: 개인이 자기 블로그나 커뮤니티를 운영하기, 그 사이트에 광고·후원을 붙이기, 공부·시험·비영리 단체에서 쓰기
- **할 수 없어요**: 이 소프트웨어로 남에게 블로그 서비스나 호스팅을 제공하기, 판매나 유료 재배포(수정본 포함), 회사 업무용으로 쓰기
- 그 밖의 이용은 저작권자와 따로 계약해야 해요.

**제작자에게 가는 것**: 설치한 사이트는 설치 사실과 익명 사용량 집계(글 수, 방문 규모 등, 개인정보 없음)를 보내요(관리 > 백업에서 끌 수 있어요). 새 버전 확인은 배포판 버킷의 `latest.json`을 하루 한 번 읽는 것뿐이에요.

제3자 구성 요소는 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)를 보세요.
