#!/usr/bin/env bash
# Run every line of a plan file (from plan.ts) in order, then evaluate it. Existing runs are skipped.
# A run that hits a subscription limit is moved to <outRoot>/_aborted/ and the plan stops; start the
# same command again once the limit has reset, and it continues with that run.
# Usage: harness/run-plan.sh <planFile> [outRoot]
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
OUT_ROOT=${2:-${CHEVRON_RUNS:-$HOME/chevron-runs}}
grep -v '^#' "$1" | while read -r VARIANT AGENT REP; do
  [[ -z "$VARIANT" ]] && continue
  RUN="$OUT_ROOT/${VARIANT}-${AGENT}-r${REP}"
  if [[ -e "$RUN/meta.json" ]]; then
    echo "skip $(basename "$RUN")"
    continue
  fi
  "$HERE/run-one.sh" "$VARIANT" "$AGENT" "$REP" "$OUT_ROOT"
  if grep -q '"limitHit": true' "$RUN/meta.json"; then
    mkdir -p "$OUT_ROOT/_aborted"
    ABORTED="$OUT_ROOT/_aborted/$(basename "$RUN")-$(date -u +%Y%m%dT%H%M%SZ)"
    mv "$RUN" "$ABORTED"
    echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $(basename "$RUN") limit hit, moved to $ABORTED" \
      >>"$OUT_ROOT/_aborted/log.txt"
    echo "$(basename "$RUN") hit the subscription limit; plan stopped. Re-run after the reset." >&2
    exit 3
  fi
  "$HERE/evaluate.sh" "$RUN"
done
