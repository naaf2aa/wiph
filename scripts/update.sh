#!/bin/sh
# 새 버전으로 업데이트한다. 예: scripts/update.sh myblog
#   1) 저장소를 최신으로 받는다(내 사이트 폴더 sites/<사이트>/ 는 건드리지 않는다)
#   2) 패키지가 바뀌었으면 다시 설치한다
#   3) 빌드하고 정적 파일을 올린다(deploy.sh build, assets)
#   그다음 화면에 나오는 terraform apply 와 finish 를 직접 실행한다.
#   데이터 변경(마이그레이션)은 새 버전이 처음 뜰 때 자동으로 실행된다. 바뀐 점: web/src/changelog.ts
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SITE="${1:-}"
[ -n "$SITE" ] && [ -f "$ROOT/sites/$SITE/site.config.json" ] || { echo "사용법: $0 <사이트>" >&2; exit 1; }
cd "$ROOT"
if ! git diff --quiet -- web infra scripts; then
  echo "web/, infra/, scripts/ 에 커밋하지 않은 변경이 있어요. 정리한 뒤 다시 실행해 주세요." >&2; exit 1
fi
BEFORE="$(git rev-parse HEAD)"
git pull --ff-only
if git diff --name-only "$BEFORE" HEAD | grep -q '^web/package-lock.json$'; then (cd web && npm ci); fi
OLD="$(git show "$BEFORE:web/package.json" | sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' | head -1)"
NEW="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' web/package.json | head -1)"
echo "WIPHCore $OLD → $NEW"
SITE="$SITE" "$ROOT/scripts/deploy.sh" build
SITE="$SITE" "$ROOT/scripts/deploy.sh" assets
echo "이제 위에 나온 terraform apply 를 실행하고, 끝나면: SITE=$SITE scripts/deploy.sh finish"
