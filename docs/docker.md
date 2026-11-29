# 도커로 설치하기 (실험판)

[English](docker.en.md)

AWS 없이 내 서버(VPS, 집 서버, NAS, Proxmox LXC 등)에서 WIPH를 돌리는 방법이에요. **실험판**이라 아래 "실험판에서 다른 점"을 먼저 읽어 주세요.

## 무엇이 뜨나요

`docker/compose.yml` 하나로 컨테이너 다섯 개가 함께 떠요.

| 이름 | 하는 일 |
|---|---|
| `app` | WIPH(사이트·관리 화면) + 작업 도우미(사진 변환, AI 작업, 예약 작업) |
| `extenddb` + `postgres` | 글·회원 정보 DB. [ExtendDB](https://github.com/ExtendDB/extenddb)(Apache 2.0)가 AWS DynamoDB와 같은 API를 PostgreSQL 위에서 내 줘서, AWS판과 같은 코드가 그대로 돌아요 |
| `garage` | 사진·파일 저장소. [Garage](https://garagehq.deuxfleurs.fr/)(AGPL-3.0, 고치지 않고 따로 띄움) |
| `caddy` | HTTPS 인증서 자동 발급과 연결 |

필요한 것:
- Docker Engine과 Docker Compose v2 (`docker compose version`)
- 램 2GB 이상(다섯 개 합쳐 평소 약 0.5GB), 디스크는 사진 양에 따라
- 도메인 하나와, 그 도메인이 이 서버를 가리키는 DNS 레코드(A/AAAA). **패스키 로그인은 HTTPS 주소에서만 돼요.**
- 서버의 80·443 포트가 밖에서 열려 있어야 해요(인증서 발급). 집 서버라 포트를 못 열면 Cloudflare Tunnel 같은 터널을 쓰세요.
- amd64(일반 PC·서버)와 arm64(라즈베리파이 4/5, 애플 칩) 둘 다 돼요.

## 설치

```sh
git clone https://github.com/naaf2aa/wiph.git
cd wiph/docker
./setup.sh blog.example.com          # 비밀값을 새로 만들어 .env 에 적어요(처음 한 번)
docker compose up -d                 # 처음에는 이미지를 받느라 몇 분 걸려요
docker compose logs app | grep -A1 "Setup code"
```

로그에 나온 **설치 코드**(XXXX-XXXX-XXXX)를 들고 `https://blog.example.com/login` → "패스키로 가입하기"로 들어가 첫 관리자를 만드세요. 그다음 설치 마법사가 사이트 이름과 운영 형태를 물어요.

- 설치 코드를 잃어버렸다면(아직 아무도 관리자가 아닐 때): `docker compose exec app node worker/setup-code.mjs`
- 이 컴퓨터에서만 시험해 보려면 `./setup.sh localhost` 로 만들고 `http://localhost` 를 여세요.

**`.env` 파일은 꼭 따로 보관하세요.** DB·저장소 비밀번호와 암호화 키가 들어 있어서, 잃어버리면 데이터를 읽을 수 없어요. `setup.sh` 는 `.env` 가 이미 있으면 덮어쓰지 않아요.

## 설정

`.env` 를 고친 뒤 `docker compose up -d` 로 다시 띄우면 적용돼요.

- **구독 메일**: `SMTP_URL=smtps://아이디:비밀번호@smtp.example.com:465`. 보내는 주소의 도메인에 SPF·DKIM을 설정해야 스팸함에 빠지지 않아요. 관리 > 구독에서 연결 상태를 보여 줘요.
- **구글·카카오·네이버 로그인**: 관리 > 로그인에서 넣거나 `.env` 의 `*_CLIENT_ID`, `*_CLIENT_SECRET` 에 넣어요. 돌아올 주소는 관리 > 로그인 화면에 나와요.
- **예약 작업 시간대**: `TZ=Asia/Seoul` 처럼 바꿔요(볼트 내보내기 04시 기준).
- **포트를 바꾸려면**: `HTTP_PORT`, `HTTPS_PORT` 를 `.env` 에 넣어요(앞에 다른 역방향 프록시가 있을 때).

## 업데이트

관리 화면 위에 새 버전 알림이 나오면, 먼저 **관리 > 백업**에서 백업을 받고:

```sh
cd wiph/docker
git pull                      # compose.yml 등 설치 파일도 새 버전에 맞춘다
docker compose pull
docker compose up -d
```

데이터 변경은 새 버전이 처음 뜰 때 자동으로 실행돼요. 버전을 고정하려면 `.env` 의 `WIPH_VERSION` 을 `latest` 대신 `0.14.0` 처럼 적어요.

## 백업

- **콘텐츠 백업**: 관리 > 백업 → 내려받기. 글·댓글·카테고리·메뉴·게시판·사진 정보·설정이 JSON 하나로 받아져요(회원 정보는 넣지 않아요). AWS판과 같은 형식이라 서로 옮길 수 있어요.
- **통째로 백업**: 데이터는 도커 볼륨(`wiph_pg`, `wiph_extenddb`, `wiph_garage-meta`, `wiph_garage-data`)에 있어요. 서버 백업이나 스냅숏에 이 볼륨과 `.env` 를 함께 넣으세요. 회원 정보와 사진 파일까지 되살리려면 이쪽이 필요해요.

## AWS에서 옮겨 오기

1. AWS 사이트의 관리 > 백업에서 백업 파일을 받아요.
2. 도커 사이트를 설치하고 관리자를 만든 뒤, 관리 > 백업에서 그 파일로 되돌려요.
3. 사진 파일을 옮겨요. AWS 자격 증명이 있는 컴퓨터에서 사진 버킷의 `web/` 을 받아(`aws s3 sync s3://<사진 버킷>/web ./wiph-web`), 도커 서버로 옮긴 뒤 `docker` 폴더에서:

```sh
set -a; . ./.env; set +a
docker run --rm --network wiph_default -v "$PWD/wiph-web:/data:ro" \
  -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION=us-east-1 \
  amazon/aws-cli:2.40.3 --endpoint-url http://s3.garage:3900 s3 sync /data s3://wiph-media/web
```

회원 계정, 로그인 기록, OTP, AI 키, 로그인 서비스 비밀값은 옮겨지지 않아요(암호화 방식이 달라요). 회원은 새 사이트에서 다시 가입하고, AI 키와 로그인 설정은 다시 넣어 주세요.

## 실험판에서 다른 점

- **보안 패치와 백업은 운영자 몫이에요.** 서버 운영체제, Docker, 이 이미지들을 직접 최신으로 유지하고 백업을 챙겨야 해요(AWS판은 대부분 AWS가 맡아요).
- **자동 업데이트가 없어요.** 업데이트는 위의 명령으로 직접 해요.
- **도메인 연결은 관리 화면이 아니라 DNS와 `.env`(`SITE_URL`, `WIPH_ADDRESS`)로 해요.** 바꾸면 `docker compose up -d`.
- **제작자에게 보내는 익명 사용량 집계를 보내지 않아요**(관리 > 백업의 설정과 상관없이).
- **개인정보 처리방침 틀**은 "운영자가 고른 서버에 저장" 문장으로 바뀌어요. 호스팅 업체 이름, 서버 위치(국외 이전 여부)는 운영자가 확인해서 관리 > 사이트 안내와 함께 보완해 주세요.
- Obsidian 볼트 동기화 스크립트(`scripts/vault-sync.sh`)는 AWS판 전용이에요.

## 지우기

```sh
docker compose down        # 멈추기(데이터는 남아요)
docker compose down -v     # 데이터까지 모두 지우기 — 되돌릴 수 없어요
```
