#!/usr/bin/env bash
# Packs eslint-plugin-chevron and chevron-cli from this checkout into the tools folder of variant C
# (benchmark/variants/C/extra/.chevron). Run it once before a plan with variant C; run-one.sh
# refuses variant C without the tarballs and records the packed commit in meta.json.
set -euo pipefail

REPO=$(cd "$(dirname "$0")/../.." && pwd)
DEST="$REPO/benchmark/variants/C/extra/.chevron"

cd "$REPO"
if [[ -n "$(git status --porcelain -- packages)" ]]; then
  echo "packages/ has uncommitted changes; commit them so the packed commit is reproducible" >&2
  exit 1
fi
pnpm install --frozen-lockfile
pnpm run build
rm -f "$DEST"/*.tgz
pnpm --filter eslint-plugin-chevron pack --pack-destination "$DEST" >/dev/null
pnpm --filter chevron-cli pack --pack-destination "$DEST" >/dev/null
mv "$DEST"/eslint-plugin-chevron-*.tgz "$DEST/eslint-plugin-chevron.tgz"
mv "$DEST"/chevron-cli-*.tgz "$DEST/chevron-cli.tgz"
git rev-parse HEAD >"$DEST/COMMIT"
echo "Packed Chevron tools at $(cat "$DEST/COMMIT") into $DEST"
