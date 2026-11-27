#!/bin/sh
# 사이트가 내보낸 마크다운(S3 export/<폴더>/)을 Obsidian 볼트의 같은 이름 폴더로 받아 온다.
# 방향은 사이트 → 볼트뿐이다. 볼트에서 고친 내용은 다음 동기화 때 덮어써진다.
# launchd가 매일 부른다(scripts/vault-sync.plist.example). 읽기 전용 AWS 프로필을 쓴다.
# 설치마다 다른 값은 scripts/vault-sync.env에 둔다(vault-sync.env.example 참고, 저장소에 올리지 않는다).
set -eu
DIR="$(cd "$(dirname "$0")" && pwd)"
. "$DIR/vault-sync.env"
: "${MEDIA_BUCKET:?vault-sync.env에 MEDIA_BUCKET을 적어 주세요}" "${VAULT_DIR:?}" "${AWS_PROFILE_VAULT:?}"
FOLDER="$(/usr/bin/python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["vault"]["folder"])' "$DIR/../sites/${SITE:-example}/site.config.json")"
AWS="${AWS_BIN:-$(command -v aws || echo /opt/homebrew/bin/aws)}"
mkdir -p "$VAULT_DIR"
"$AWS" s3 sync "s3://$MEDIA_BUCKET/export/$FOLDER/" "$VAULT_DIR/" \
  --profile "$AWS_PROFILE_VAULT" --exclude ".manifest.json" --delete --only-show-errors
echo "$(date '+%F %T') 동기화 완료: $(ls "$VAULT_DIR" | wc -l | tr -d ' ')개"
