#!/bin/sh
# WIPH 도커 설치(실험판) 준비: 비밀값을 새로 만들어 .env 에 적는다. 처음 한 번만 실행한다.
#   ./setup.sh blog.example.com     # 도메인(이 서버를 가리키는 DNS A/AAAA 레코드가 먼저 있어야 HTTPS 인증서가 나온다)
#   ./setup.sh localhost            # 이 컴퓨터에서 시험(http://localhost)
# 그다음: docker compose up -d
set -eu
cd "$(dirname "$0")"
if [ -f .env ]; then
  echo ".env 가 이미 있어요. 지우면 DB·저장소 비밀번호를 잃어 데이터를 못 읽게 되니 그대로 둘게요." >&2
  echo "(.env already exists. Keeping it: replacing it would lose the passwords for your existing data.)" >&2
  exit 1
fi
DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then printf "도메인 / Domain (blog.example.com, localhost): "; read -r DOMAIN; fi
DOMAIN="$(printf %s "$DOMAIN" | tr 'A-Z' 'a-z' | sed 's#^https\{0,1\}://##; s#/.*$##')"
case "$DOMAIN" in ""|*[!a-z0-9.-]*) echo "도메인 형식이 아니에요 / Not a domain: $DOMAIN" >&2; exit 1;; esac

rand() { LC_ALL=C tr -dc "$1" </dev/urandom | head -c "$2"; }
b64() { head -c "$1" /dev/urandom | base64 | tr -d '\n'; }
hex() { head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'; }

if [ "$DOMAIN" = "localhost" ]; then ADDR=":80"; URL="http://localhost"; else ADDR="$DOMAIN"; URL="https://$DOMAIN"; fi
umask 077
cat > .env <<ENV
# WIPH 도커 설치 설정. 비밀값이 들어 있어요. 남에게 보이지 말고, 백업과 함께 안전한 곳에 사본을 두세요.
# (Secrets inside. Keep a copy somewhere safe together with your backups.)

# 사이트 주소
SITE_URL=$URL
WIPH_ADDRESS=$ADDR
# 이미지 버전(업데이트할 때 바꾸거나 latest)
WIPH_VERSION=latest

# 메일(구독 알림). 예: smtps://user:password@smtp.example.com:465
SMTP_URL=
# 로그인(선택). 관리 > 로그인에서 넣어도 돼요
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
KAKAO_CLIENT_ID=
KAKAO_CLIENT_SECRET=
NAVER_CLIENT_ID=
NAVER_CLIENT_SECRET=
# 예약 작업 시간대(볼트 내보내기 04시 기준)
TZ=UTC

# ── 아래는 자동으로 만든 비밀값이에요. 바꾸지 마세요(바꾸면 데이터를 못 읽어요) ──
PG_PASSWORD=$(rand 'A-Za-z0-9' 32)
EXTENDDB_APP_PASSWORD=$(rand 'A-Za-z0-9' 32)
EXTENDDB_ADMIN_PASSWORD=$(rand 'A-Za-z0-9' 32)
AWS_ACCESS_KEY_ID=AKIA$(rand 'A-Z0-9' 16)
AWS_SECRET_ACCESS_KEY=$(rand 'A-Za-z0-9' 40)
GARAGE_RPC_SECRET=$(hex 32)
GARAGE_ADMIN_TOKEN=$(rand 'A-Za-z0-9' 40)
CRON_KEY=$(rand 'A-Za-z0-9' 40)
WIPH_SECRET_KEY=$(b64 32)
ENV
echo "만들었어요: .env"
echo "다음: docker compose up -d"
echo "      docker compose logs app | grep -A1 'Setup code'    # 첫 관리자를 만드는 설치 코드"
echo "      $URL/login 을 열어 설치 코드로 관리자를 만들고 설치 마법사를 따라가세요."
echo "(Created .env. Next: docker compose up -d, read the setup code from the app log, then open $URL/login.)"
