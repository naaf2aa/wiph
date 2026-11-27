#!/bin/sh
# 블로그 배포(WIPHCore). 사이트는 sites/<이름>/ 아래에 있고, SITE로 고른다.
#   SITE=demo scripts/deploy.sh build    # 이 사이트 설정으로 Next.js + OpenNext 빌드, terraform plan 저장(app-<이름>.tfplan)
#   SITE=demo scripts/deploy.sh assets   # 정적 파일과 캐시를 S3에 올림(apply 전에: 새 서버가 찾을 파일을 먼저 올린다)
#   (사용자) TF_WORKSPACE=<작업 공간> terraform -chdir=infra/app apply app-<이름>.tfplan   ← build가 정확한 명령을 알려 준다
#   SITE=demo scripts/deploy.sh finish   # CloudFront 캐시 무효화, 응답 확인
# 순서: 데모 사이트에 먼저 내서 확인한 뒤, 같은 커밋을 다른 사이트에 낸다(sites/README.md).
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="$ROOT/infra/app"
SITE="${SITE:-}"
if [ -z "$SITE" ] || [ ! -f "$ROOT/sites/$SITE/site.config.json" ]; then
  echo "SITE를 정해 주세요. 있는 사이트: $(ls "$ROOT/sites" | grep -v '\.' | tr '\n' ' ')" >&2
  exit 1
fi
CONF="$ROOT/sites/$SITE/site.config.json"
# Terraform 작업 공간: site.config.json의 infra.workspace, 없으면 사이트 이름
WS="$(python3 -c 'import json,sys;i=json.load(open(sys.argv[1]))["infra"];print(i.get("workspace") or sys.argv[2])' "$CONF" "$SITE")"
export TF_WORKSPACE="$WS"
PLAN="app-$SITE.tfplan"
VARS="-var=site=$SITE"
[ -f "$ROOT/sites/$SITE/app.tfvars" ] && VARS="$VARS -var-file=$ROOT/sites/$SITE/app.tfvars"
# AWS 프로필: 환경 변수 AWS_PROFILE, 없으면 사이트의 app.tfvars, 없으면 infra/app/local.auto.tfvars의 aws_profile
PROFILE="${AWS_PROFILE:-$(sed -n 's/^aws_profile *= *"\(.*\)"/\1/p' "$ROOT/sites/$SITE/app.tfvars" "$APP/local.auto.tfvars" 2>/dev/null | head -1)}"
: "${PROFILE:?AWS 프로필을 정해 주세요(AWS_PROFILE 또는 infra/app/local.auto.tfvars)}"

out() { terraform -chdir="$APP" output -raw "$1"; }

case "${1:-}" in
  build)
    # 빌드는 web/site.config.json을 읽는다(저장소에 올리지 않는 파일). 이 사이트 설정으로 바꿔 둔다
    cp "$CONF" "$ROOT/web/site.config.json"
    "$ROOT/scripts/site-skin.sh" "$SITE"   # 사이트 전용 스킨(없으면 기본 스킨만)
    COMMIT="$(git -C "$ROOT" rev-parse --short HEAD)$(git -C "$ROOT" diff --quiet HEAD -- web infra || echo '+')"
    (cd "$ROOT/web" && NEXT_PUBLIC_CORE_COMMIT="$COMMIT" npx open-next build)
    # shellcheck disable=SC2086
    terraform -chdir="$APP" plan -input=false $VARS -out="$PLAN"
    echo "$SITE: WIPHCore $(python3 -c 'import json;print(json.load(open("'"$ROOT"'/web/package.json"))["version"])') · $COMMIT"
    echo "다음: SITE=$SITE scripts/deploy.sh assets → (사용자) TF_WORKSPACE=$WS terraform -chdir=infra/app apply $PLAN → SITE=$SITE scripts/deploy.sh finish"
    ;;
  assets)
    BUCKET="$(out site_bucket)"
    # 해시가 붙은 파일은 1년 캐시, 나머지는 매번 확인
    aws s3 sync "$ROOT/web/.open-next/assets/_next" "s3://$BUCKET/_assets/_next" --profile "$PROFILE" \
      --cache-control "public,max-age=31536000,immutable"
    aws s3 cp "$ROOT/web/.open-next/assets/BUILD_ID" "s3://$BUCKET/_assets/BUILD_ID" --profile "$PROFILE" \
      --cache-control "public,max-age=0,s-maxage=31536000,must-revalidate"
    aws s3 sync "$ROOT/web/.open-next/cache" "s3://$BUCKET/_cache" --profile "$PROFILE" --delete
    ;;
  landing)
    # 제품 소개 페이지(landing/)를 app.tfvars의 landing_path 경로로 올린다. 앱 빌드·apply와 상관없다
    LP="$(sed -n 's/^landing_path *= *"\(.*\)".*/\1/p' "$ROOT/sites/$SITE/app.tfvars" 2>/dev/null | head -1)"
    : "${LP:?sites/$SITE/app.tfvars에 landing_path가 없어요}"
    BUCKET="$(out site_bucket)"
    # 그림·글꼴은 하루, 페이지는 5분 캐시. 문서(.md)는 올리지 않는다
    aws s3 sync "$ROOT/landing" "s3://$BUCKET/_assets/$LP" --profile "$PROFILE" --delete \
      --exclude "*" --include "img/*" --include "fonts/*" --exclude "*.md" --cache-control "public,max-age=86400"
    aws s3 cp "$ROOT/landing/index.html" "s3://$BUCKET/_assets/$LP/index.html" --profile "$PROFILE" \
      --cache-control "public,max-age=300" --content-type "text/html; charset=utf-8"
    DIST="$(out distribution_id)"
    aws cloudfront create-invalidation --distribution-id "$DIST" --paths "/$LP" "/$LP/*" --profile "$PROFILE" \
      --query 'Invalidation.[Id,Status]' --output text
    URL="$(out site_url)"
    curl -sS -o /dev/null -w "$URL/$LP/ → %{http_code}\n" "$URL/$LP/"
    ;;
  finish)
    DIST="$(out distribution_id)"
    aws cloudfront create-invalidation --distribution-id "$DIST" --paths "/*" --profile "$PROFILE" \
      --query 'Invalidation.[Id,Status]' --output text
    URL="$(out site_url)"
    curl -sS -o /dev/null -w "$URL → %{http_code}\n" "$URL/"
    ;;
  *)
    echo "사용법: SITE=<사이트> $0 build|assets|finish|landing" >&2
    exit 1
    ;;
esac
