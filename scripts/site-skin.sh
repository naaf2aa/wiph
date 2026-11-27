#!/bin/sh
# 사이트 전용 스킨을 web/src/skins/site/ 로 복사한다(저장소에 올리지 않는 폴더).
#   sites/<사이트>/skin/ 이 있으면 그것을, 없으면 "스킨 없음"(web/src/skins/none)을 넣는다.
#   use-site.sh 와 deploy.sh build 가 부른다. 사이트 이름 없이 부르면 비어 있을 때만 "스킨 없음"을 넣는다(새로 받은 저장소용).
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DST="$ROOT/web/src/skins/site"
if [ -z "${1:-}" ]; then
  [ -f "$DST/index.ts" ] || [ -f "$DST/index.tsx" ] || { mkdir -p "$DST"; cp "$ROOT/web/src/skins/none/"* "$DST/"; }
  exit 0
fi
rm -rf "$DST"; mkdir -p "$DST"
if [ -d "$ROOT/sites/$1/skin" ]; then cp -R "$ROOT/sites/$1/skin/." "$DST/"; echo "web/src/skins/site ← sites/$1/skin"
else cp "$ROOT/web/src/skins/none/"* "$DST/"; echo "web/src/skins/site ← 스킨 없음(기본 스킨만)"; fi
