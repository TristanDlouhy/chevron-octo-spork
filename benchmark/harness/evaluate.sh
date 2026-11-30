#!/usr/bin/env bash
# Evaluate one finished run: tsc, hidden acceptance tests, Chevron findings, token usage. Runs
# inside the container.
# Usage: harness/evaluate.sh <runDir>
set -euo pipefail

RUN=$(cd "$1" && pwd)
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/../.." && pwd)
IMAGE=${CHEVRON_IMAGE:-chevron-bench:latest}
mkdir -p "$RUN/eval"

docker run --rm -v "$RUN/work:/work" "$IMAGE" sh -c 'npx tsc --noEmit' >"$RUN/eval/tsc.txt" 2>&1 \
  && echo '{"ok":true}' >"$RUN/eval/tsc.json" || echo '{"ok":false}' >"$RUN/eval/tsc.json"

# The hidden tests run from the repository checkout, against the solution mounted read-only.
docker run --rm -v "$REPO:/repo" -v "$RUN/work:/solution:ro" -v "$RUN/eval:/eval" -e SOLUTION_DIR=/solution \
  -w /repo/benchmark "$IMAGE" sh -c \
  'npx vitest run --config acceptance/vitest.config.ts --reporter=json --outputFile=/eval/acceptance.json >/eval/acceptance.log 2>&1 || true'

# Chevron rule violations as a secondary metric for every variant, if the tools are packed
# (pack-chevron.sh). Installed once per runs folder; the solution is mounted read-only.
# Findings suppressed by a baseline the agent created count as findings in the summary.
PACKED="$REPO/benchmark/variants/C/extra/.chevron"
if [[ -f "$PACKED/chevron-cli.tgz" ]]; then
  TOOLS_DIR="$(dirname "$RUN")/.chevron-tools"
  if [[ ! -f "$TOOLS_DIR/COMMIT" ]] || ! cmp -s "$PACKED/COMMIT" "$TOOLS_DIR/COMMIT"; then
    rm -rf "$TOOLS_DIR"
    cp -R "$PACKED" "$TOOLS_DIR"
    docker run --rm -v "$TOOLS_DIR:/tools" -w /tools "$IMAGE" sh -c \
      'npm install --no-audit --no-fund --loglevel=error >/dev/null'
  fi
  docker run --rm -v "$TOOLS_DIR:/tools:ro" -v "$RUN/work:/work:ro" "$IMAGE" sh -c \
    '/tools/node_modules/.bin/chevron check --project /work --format json' \
    >"$RUN/eval/chevron.json" 2>"$RUN/eval/chevron.log" || true
fi

AUTH=$(node -e 'console.log(require(process.argv[1]).auth ?? "key")' "$RUN/meta.json")
node "$HERE/tokens.ts" "$RUN/logs/transcript.jsonl" "$AUTH" >"$RUN/eval/tokens.json"
echo "evaluated $(basename "$RUN")"
