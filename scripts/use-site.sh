#!/bin/sh
# 로컬 개발·검사(tsc, next dev)에 쓸 사이트 설정을 web/site.config.json으로 복사한다. 예: scripts/use-site.sh demo
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[ -f "$ROOT/sites/${1:-}/site.config.json" ] || { echo "사용법: $0 <사이트>  (있는 사이트: $(ls "$ROOT/sites" | grep -v '\.' | tr '\n' ' '))" >&2; exit 1; }
cp "$ROOT/sites/$1/site.config.json" "$ROOT/web/site.config.json"
echo "web/site.config.json ← sites/$1"
"$ROOT/scripts/site-skin.sh" "$1"
