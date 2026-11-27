# 개발자용 설치(Terraform)

자기 AWS 계정에 이 블로그를 설치하는 방법이에요. 처음 설치에는 한두 시간쯤 걸려요(도메인 DNS가 퍼지는 시간 제외).

## 이렇게 동작해요

- 사이트: Next.js를 OpenNext로 바꿔 Lambda에서 돌리고, 앞단은 CloudFront예요.
- 데이터: DynamoDB 테이블 하나에 담아요.
- 사진: 원본을 비공개 S3에 두고, 사진 Lambda가 웹용 크기를 만들어요.
- 인프라: 모두 Terraform으로 만들어요. 스택은 둘이에요.
  - `infra/bootstrap`: 상태 버킷, 예산 알림, 도메인 DNS 영역
  - `infra/app`: 나머지 전부
- 비용: 방문이 적을 때 월 1~3달러 정도예요(KMS 키 1달러, Route 53 영역 0.5달러, 나머지는 대부분 무료 사용량 안). 실제 비용은 트래픽과 사진 양에 따라 달라요.

## 준비물

| 준비물 | 비고 |
|---|---|
| AWS 계정 | 다른 서비스와 섞이지 않게 블로그 전용 계정을 권해요(Organizations 하위 계정이면 추가 비용 없음) |
| 도메인 | 어느 등록 업체든 돼요. 네임서버를 바꿀 수 있어야 해요 |
| 도구 | AWS CLI v2, Terraform 1.10 이상, Node.js 22 이상 |
| 로그인 앱 | Google은 꼭 필요해요. 카카오·네이버는 선택이에요 |

AWS CLI 프로필은 미리 만들어 두세요. 예: `aws configure sso --profile myblog`

## 1. 사이트 정보 적기: `sites/<사이트>/site.config.json`

`sites/example/`를 복사해 내 사이트 폴더(예: `sites/myblog/`)를 만들고 고쳐요. 이 파일 하나가 사이트의 이름과 주소를 정하고, 웹과 Terraform이 같이 읽어요. 사이트가 하나뿐이면 `infra.workspace`를 `"default"`로 둬요. `staging`은 지워요(검색엔진 차단용이에요).

| 항목 | 뜻 |
|---|---|
| `name`, `altNames` | 사이트 이름. altNames는 회원이 닉네임으로 못 쓰게 막을 다른 표기 |
| `domain` | 사이트 주소(예: `example.com`). `www.`는 이 주소로 넘어가요 |
| `description`, `about` | 검색·공유에 쓰는 설명, 첫 화면 소개 문장 |
| `operator`, `contact.privacy` | 운영자 이름, 개인정보 문의 메일(처리방침에 나와요) |
| `privacyEffective` | 처리방침 시행일(YYYY-MM-DD) |
| `logo` | `{"type":"text","text":"내 블로그"}` 또는 `{"type":"image","src":"/logo.svg"}`. 기본 스킨은 글자 로고가 없으면 `name`을 글자로 써요.  |
| `footerLinks` | 메뉴 아래 작은 링크(예: 소개 페이지) |
| `theme.accent`, `theme.accentDark` | 강조색(라이트·다크), `#RRGGBB` |
| `vault.folder` | Obsidian 내보내기 폴더 이름(쓰지 않으면 그대로 둬요) |
| `infra.name` | AWS 자원 이름 앞머리(영문 소문자·숫자·하이픈). **설치한 뒤에는 바꾸지 않아요** |
| `infra.region` | AWS 리전. **설치한 뒤에는 바꾸지 않아요** |
| `infra.workspace` | Terraform 작업 공간 이름. 사이트가 하나면 `"default"`, 비우면 사이트 폴더 이름 |
| `staging` | `true`면 검색엔진에 내보내지 않아요(데모·테스트 사이트용) |

## 2. 기초 스택: `infra/bootstrap`

처음에는 상태 버킷이 없으니, 로컬 상태로 만든 뒤 버킷으로 옮겨요.

```sh
cd infra/bootstrap
cp local.auto.tfvars.example local.auto.tfvars   # 프로필, 예산 알림 메일 등을 채운다
mv backend.tf backend.tf.off                     # 처음 한 번만: 로컬 상태로 시작
terraform init && terraform apply
terraform output state_bucket                    # 상태 버킷 이름
cp backend.hcl.example backend.hcl               # bucket에 위 값을, region·profile을 채운다
mv backend.tf.off backend.tf
terraform init -migrate-state -backend-config=backend.hcl
```

그다음 도메인 등록 업체에서 네임서버를 `terraform output quest_name_servers`의 4개로 바꿔요. 퍼지는 데 몇 분에서 하루까지 걸려요.

## 3. 로그인 앱과 비밀값

### Google(필수)

1. Google Cloud 콘솔 > API 및 서비스 > OAuth 동의 화면을 만든다.
2. 사용자 인증 정보 > OAuth 클라이언트 ID(웹 애플리케이션)를 만든다.
3. 승인된 리디렉션 URI에 `https://<도메인>/api/auth/callback/google`를 넣는다.
4. 받은 값을 SSM Parameter Store에 넣는다(`<이름>`은 `infra.name`).

```sh
aws ssm put-parameter --profile <프로필> --name /<이름>/google/client-id --type String --value "<클라이언트 ID>"
aws ssm put-parameter --profile <프로필> --name /<이름>/google/client-secret --type SecureString --value "<클라이언트 보안 비밀>"
aws ssm put-parameter --profile <프로필> --name /<이름>/admin-emails --type String --value "me@example.com"
```

`admin-emails`에 적은 메일로 Google 로그인하면 관리자가 돼요. 쉼표로 여러 개를 적을 수 있어요.

### 카카오(선택)

1. Kakao Developers에서 앱을 만든다.
2. 카카오 로그인을 켜고 OpenID Connect를 활성화한다.
3. Redirect URI에 `https://<도메인>/api/auth/callback/kakao`를 넣는다.
4. 보안 > Client Secret을 만들고 활성화한다.
5. REST API 키는 `infra/app/local.auto.tfvars`의 `kakao_client_id`에, Client Secret은 SSM `/<이름>/kakao/client-secret`(SecureString)에 넣는다.

카카오는 이메일을 주지 않을 수 있어요. 그래서 카카오 계정으로는 관리자가 될 수 없어요(관리자는 Google로 로그인해요).

### 네이버(선택)

1. 네이버 개발자센터에서 애플리케이션을 등록한다(네이버 로그인).
2. Callback URL에 `https://<도메인>/api/auth/callback/naver`를 넣는다.
3. Client ID는 `naver_client_id`에, Client Secret은 SSM `/<이름>/naver/client-secret`(SecureString)에 넣는다.

## 4. 앱 스택: `infra/app`

```sh
cd infra/app
cp local.auto.tfvars.example local.auto.tfvars   # 프로필, 알림 메일, (선택) 카카오·네이버 ID
cp backend.hcl.example backend.hcl               # bootstrap과 같은 버킷
terraform init -backend-config=backend.hcl
npm --prefix ../image run install:lambda         # 사진 Lambda 의존성(linux arm64용)
npm --prefix ../ai run install:lambda            # AI 글쓰기 Lambda 의존성
cd ../../web && npm ci && cd ..
SITE=myblog scripts/deploy.sh build    # 빌드하고 terraform plan을 저장한다(끝에 apply 명령을 알려 줘요)
SITE=myblog scripts/deploy.sh assets   # 정적 파일을 올린다(처음에는 버킷이 없어 실패하면 apply 뒤에 다시 실행)
TF_WORKSPACE=default terraform -chdir=infra/app apply app-myblog.tfplan
SITE=myblog scripts/deploy.sh assets   # 처음 설치라면 한 번 더
SITE=myblog scripts/deploy.sh finish   # CloudFront 캐시를 비우고 응답을 확인한다
```

알림 메일을 적었다면 AWS에서 온 메일의 "Confirm subscription"을 눌러야 오류 알림이 와요.

## 5. 처음 할 일

1. 사이트에서 관리자 메일로 로그인하고 닉네임을 정한다.
2. OTP를 설정한다(관리자는 필수).
3. 관리 > 메뉴·카테고리에서 카테고리를 만든다.
4. 관리 > 글쓰기로 첫 글을 쓴다.
5. 처리방침(`/privacy`)을 읽고 운영 형태에 맞는지 확인한다. 이 문서는 개인 블로그용 기본 틀이에요.

## 검색 등록(SEO)

관리 > SEO에서 Google Search Console, 네이버 서치어드바이저, Bing 웹마스터 도구의 소유 확인 코드(HTML 태그 방식)를 붙여 넣고 저장한 뒤, 각 도구에서 확인을 누르고 사이트맵(`/sitemap.xml`)과 RSS(`/rss.xml`)를 제출해요. 사이트 설명, 기본 공유 이미지, 사이트 전체 검색 막기(시험용)도 여기서 정해요. 글마다 검색용 제목·설명과 "검색에 내보내지 않기"는 글쓰기 화면 아래 "검색 설정"에 있어요.

## AI 글쓰기(선택)

- **연결**: 회원마다 내 정보 > AI 연결에서 자기 서비스(Claude, ChatGPT, Gemini), 모델, API 키를 넣어요. 사용 요금은 각자의 키 계정으로 청구돼요. 키는 KMS로 암호화해 DB에 두고, 별도 Lambda(`infra/ai`)가 글을 만들어요.
- **관리 > AI로 작성**(운영진): 아래 라이브러리에 사진·글·코드·메모를 올리고, 작업에 넣어 쓰임(근거 자료, 말투 참고, 고칠 원고)과 말투를 고른 뒤 요청을 적으면 초안이 나와요. 자료에 없던 내용은 따로 표시돼 남길지 뺄지 고르고, 자료와 요청을 더해 계속 고친 뒤 발행해요. 글 자료는 S3 `work/`에 두고, "자료 보관"을 끄면 발행할 때 그 작업에만 쓴 글 자료를 지워요.
- **글쓰기 도우미**: 관리 글쓰기와 게시판 글쓰기의 "AI로 쓰기"(초안, 이어 쓰기, 다듬기). 키를 넣은 회원만 써요.
- 검토: AI가 자료에 없던 내용을 덧붙인 곳(형광)과 바뀐 문단(테두리)을 눌러 남기기·빼기·되돌리기를 골라요(J·K로 이동). 문단을 누르면 "근거 보기"(그 문단과 겹치는 자료 찾기, AI 요금 없음)와 "이 문단만 다시 쓰기"를 쓸 수 있어요.
- 작업과 발행한 글은 따로 저장돼요. 작업을 지워도 글은 남고, 글을 지워도 작업은 남아요. 작업을 지울 때 그 작업에만 쓴 자료를 함께 지울지 골라요.
- 한 사람이 한 시간에 30번까지 쓸 수 있어요.

## 새 글 받기: 웹 푸시와 이메일(선택)
- **웹 푸시**는 설치하면 바로 돼요. 글 아래 "새 글 받기" 칸에서 방문자가 브라우저 알림을 켜요. 로그인한 회원이 켜면 답글·언급 알림도 그 기기로 가요. 아이폰은 사이트를 홈 화면에 추가한 뒤에 켤 수 있어요.
- **이메일**은 AWS 메일 발송(SES)을 준비해야 켜져요.
  1. 도메인 인증: 도메인이 같은 계정의 Route 53에 있으면 `infra/app/local.auto.tfvars`에 `mail_route53 = true`를 넣고 배포해요. 다른 곳에서 도메인을 관리하면 `terraform output mail_dkim_records`의 CNAME 3개를 도메인 설정에 넣어요.
  2. 발송 승인: AWS 콘솔 > Amazon SES > 계정 대시보드에서 프로덕션 액세스를 요청해요. 승인 전에는 SES에서 인증한 주소로만 보내져요. 거절될 수도 있어요.
  3. 관리 > 구독에서 준비 상태를 확인하고, 시험 메일을 보낸 뒤 "이메일 구독 받기"를 켜요.
- 새 블로그 글이 공개되면 5분 안에 보내요. 이 기능을 처음 배포하기 전에 공개된 글은 보내지 않아요. 게시판 글은 보내지 않아요.

## 가져오기(선택)
관리 > 가져오기에서 다른 블로그의 글 주소(티스토리, 네이버 블로그, 워드프레스 등 로그인 없이 보이는 글)나 Obsidian 노트(볼트 폴더 또는 .md와 사진)를 가져와요. 임시 글이나 AI로 작성의 자료로 들어가고, 사진도 옮겨요. 원래 글을 남겨 둘 거라면 "원문 주소를 대표 주소로 알리기"를 켜 두세요.

## 광고: 구글 애드센스(선택)
관리 > 광고에서 게시자 ID를 넣으면 `/ads.txt`가 생기고, 광고를 켜면 공개 화면에 애드센스가 붙어요. 광고를 켜면 개인정보처리방침에 광고 쿠키 안내가 자동으로 들어가므로, **켜기 7일 전에 처리방침 변경 공지**를 올려 주세요. 광고를 켜는 동안에는 광고가 쓰는 그림·프레임 주소를 위해 보안 헤더(CSP)가 넓어져요(스크립트는 그대로 막혀 있어요).

## 업데이트

새 버전을 받은 뒤 `SITE=<사이트> scripts/deploy.sh build` → `assets` → `apply` → `finish` 순서로 배포해요. `sites/<사이트>/`, `local.auto.tfvars`, `backend.hcl`은 설치마다 다른 파일이라 덮어쓰지 않게 주의해요.

## 백업과 옮기기

- **자동 보호**
  - DynamoDB 시점 복구(35일)와 삭제 방지가 켜져 있어요.
  - 사진 버킷은 버전 관리가 켜져 있어요(지운 사진도 30일 보관).
- **백업 파일**: 관리 > 백업에서 JSON으로 내려받아요. 회원 정보는 넣지 않아요.
- **다른 계정으로 옮기기**
  1. 새로 설치해요.
  2. 사진을 복사해요: `aws s3 sync s3://<옛 media 버킷>/ s3://<새 media 버킷>/` (두 계정 권한 필요)
  3. 관리 > 백업 > 되돌리기로 백업 파일을 넣어요.
- **워드프레스에서 옮기기**
  1. 워드프레스 도구 > 내보내기로 XML을 받아요.
  2. `npm --prefix tools/import-wordpress install` 후 `node tools/import-wordpress/index.mjs <파일.xml>`로 백업 JSON을 만들어요.
  3. 관리 > 백업 > 되돌리기로 넣어요.
  4. 이미지는 원본 주소 링크로 남으니 필요한 사진은 다시 올려요.

## 업데이트

새 버전이 나오면 관리 화면 맨 위에 "새 버전 … 이 나왔어요"가 보여요(관리 > 백업 "제작자와 연결"에서 끌 수 있어요). 바뀐 점과, 직접 할 일이 있으면 그것도 함께 보여요.

```sh
scripts/update.sh <사이트>                          # 받기 → 패키지 → 빌드 → 정적 파일 올리기
TF_WORKSPACE=<작업 공간> terraform -chdir=infra/app apply app-<사이트>.tfplan
SITE=<사이트> scripts/deploy.sh finish
```

- 내 사이트 설정(`sites/<사이트>/`)은 건드리지 않아요. 코어 파일(`web/`, `infra/`, `scripts/`)을 직접 고쳤다면 업데이트 전에 커밋하거나 되돌려 주세요.
- 데이터 모양이 바뀌는 버전은 새 버전이 처음 뜰 때 데이터 변경을 자동으로 실행해요. 실패하면 관리 화면에 이유가 보이고, 고친 뒤 다시 배포하면 이어서 실행해요.
- 바뀐 점 전체는 `web/src/changelog.ts`에 있어요.
