#!/usr/bin/env bash
# One benchmark run: fresh workspace from the scaffold, agent in a clean container, artefacts saved.
# Usage: harness/run-one.sh <variant> <agentId> <repetition> [outRoot]
# Auth: CHEVRON_AUTH=key (default, API key) or CHEVRON_AUTH=subscription (Claude or ChatGPT plan login).
set -euo pipefail

VARIANT=$1
AGENT=$2
REP=$3
OUT_ROOT=${4:-${CHEVRON_RUNS:-$HOME/chevron-runs}}
HERE=$(cd "$(dirname "$0")" && pwd)
BENCH=$(cd "$HERE/.." && pwd)
IMAGE=${CHEVRON_IMAGE:-chevron-bench:latest}
TIMEOUT=${CHEVRON_TIMEOUT:-45m}
AUTH=${CHEVRON_AUTH:-key}
CODEX_HOME_DIR=${CHEVRON_CODEX_HOME:-$HOME/.chevron-codex}

read -r TOOL MODEL < <(node -e '
  const a = require(process.argv[1])[process.argv[2]];
  if (!a) { console.error("unknown agent " + process.argv[2]); process.exit(2); }
  if (a.model === "SET_ME") { console.error("set the model of " + process.argv[2] + " in harness/agents.json"); process.exit(2); }
  console.log(a.tool + " " + a.model);
' "$HERE/agents.json" "$AGENT")

# Credentials: exactly one per run reaches the container, so the auth mode recorded in meta.json is the
# one that was used. Claude Code would silently prefer ANTHROPIC_API_KEY over a subscription token.
if [[ -f "$HERE/.env" ]]; then
  set -a
  # shellcheck source=/dev/null
  source "$HERE/.env"
  set +a
fi
need() {
  if [[ -z "${!1:-}" ]]; then
    echo "$TOOL with CHEVRON_AUTH=$AUTH needs $1 in harness/.env" >&2
    exit 2
  fi
}
AUTH_ARGS=()
case "$TOOL/$AUTH" in
  claude/key)
    need ANTHROPIC_API_KEY
    AUTH_ARGS=(-e ANTHROPIC_API_KEY)
    ;;
  claude/subscription)
    need CLAUDE_CODE_OAUTH_TOKEN
    AUTH_ARGS=(-e CLAUDE_CODE_OAUTH_TOKEN)
    ;;
  gemini/key)
    need GEMINI_API_KEY
    AUTH_ARGS=(-e GEMINI_API_KEY)
    ;;
  codex/key)
    need CODEX_API_KEY
    AUTH_ARGS=(-e CODEX_API_KEY)
    ;;
  codex/subscription)
    # ChatGPT login: auth.json from `codex login` on the host. Codex refreshes the tokens and writes the
    # file back, so the directory is mounted read-write and kept between runs.
    if [[ ! -f "$CODEX_HOME_DIR/auth.json" ]]; then
      echo "codex with CHEVRON_AUTH=subscription needs $CODEX_HOME_DIR/auth.json (see harness/README.md)" >&2
      exit 2
    fi
    AUTH_ARGS=(-v "$CODEX_HOME_DIR:/codex-home" -e CODEX_HOME=/codex-home)
    ;;
  gemini/subscription)
    echo "Gemini CLI no longer serves Google AI plans; use CHEVRON_AUTH=key" >&2
    exit 2
    ;;
  *)
    echo "unknown tool or auth mode: $TOOL/$AUTH" >&2
    exit 2
    ;;
esac

RUN_ID="${VARIANT}-${AGENT}-r${REP}"
RUN="$OUT_ROOT/$RUN_ID"
if [[ -e "$RUN" ]]; then
  echo "run $RUN_ID exists already; never overwrite a run" >&2
  exit 1
fi
mkdir -p "$RUN/work" "$RUN/logs"

# Variant C ships the Chevron checker as tarballs packed from this checkout (pack-chevron.sh).
TOOLS="$BENCH/variants/$VARIANT/extra/.chevron"
if [[ -f "$TOOLS/package.json" && ! -f "$TOOLS/chevron-cli.tgz" ]]; then
  rm -rf "$RUN"
  echo "variant $VARIANT needs the Chevron tools; run benchmark/harness/pack-chevron.sh first" >&2
  exit 2
fi

# Workspace: scaffold plus the variant's extra files. Nothing else from the repository.
cp -R "$BENCH/task/scaffold/." "$RUN/work/"
if [[ -d "$BENCH/variants/$VARIANT/extra" ]]; then
  cp -R "$BENCH/variants/$VARIANT/extra/." "$RUN/work/"
fi
cp "$BENCH/variants/$VARIANT/prompt.md" "$RUN/prompt.md"

# node_modules stays out of both commits. The exclusion lives in .git/info/exclude, not in a .gitignore,
# so the scaffold the agent sees is unchanged and the agent cannot undo it by editing .gitignore.
docker run --rm -v "$RUN/work:/work" "$IMAGE" sh -c '
  npm install --no-audit --no-fund --loglevel=error >/dev/null &&
  if [ -f .chevron/package.json ]; then
    npm install --prefix .chevron --no-audit --no-fund --loglevel=error >/dev/null
  fi &&
  git init -q &&
  mkdir -p .git/info && echo node_modules/ >>.git/info/exclude &&
  git add -A &&
  git -c user.name=bench -c user.email=bench@localhost commit -qm scaffold'

case "$TOOL" in
  claude)
    AGENT_CMD='claude -p "$(cat /prompt.md)" --model "$MODEL" --output-format stream-json --verbose \
      --permission-mode bypassPermissions --disallowedTools WebSearch WebFetch \
      --strict-mcp-config --no-session-persistence'
    ;;
  gemini)
    AGENT_CMD='gemini -m "$MODEL" -p "$(cat /prompt.md)" --approval-mode yolo --skip-trust \
      --output-format stream-json'
    ;;
  codex)
    AGENT_CMD='codex exec "$(cat /prompt.md)" -m "$MODEL" --json --ephemeral --ignore-user-config \
      -c web_search=disabled --dangerously-bypass-approvals-and-sandbox'
    ;;
  *)
    echo "unknown tool $TOOL" >&2
    exit 2
    ;;
esac

START=$(date -u +%Y-%m-%dT%H:%M:%SZ)
set +e
docker run --rm "${AUTH_ARGS[@]}" -e MODEL="$MODEL" \
  -v "$RUN/work:/work" -v "$RUN/prompt.md:/prompt.md:ro" \
  "$IMAGE" timeout "$TIMEOUT" sh -c "$AGENT_CMD" \
  >"$RUN/logs/transcript.jsonl" 2>"$RUN/logs/stderr.log"
EXIT=$?
set -e
END=$(date -u +%Y-%m-%dT%H:%M:%SZ)

# A subscription that runs out mid-run is an infrastructure failure, not a result of the agent.
# Only a failed run can be a limit stop. Claude's stream-json also emits routine
# {"type":"rate_limit_event",...,"status":"allowed"} lines on every run; those are not a limit stop.
LIMIT_HIT=false
if [[ $EXIT -ne 0 && $EXIT -ne 124 ]] \
  && tail -n 30 "$RUN/logs/transcript.jsonl" "$RUN/logs/stderr.log" 2>/dev/null \
  | grep -viE '"status" *: *"allowed' \
  | grep -qiE 'usage limit|hit your (usage )?limit|rate limit|rate_limit|quota exceeded'; then
  LIMIT_HIT=true
fi

docker run --rm -v "$RUN/work:/work" "$IMAGE" sh -c '
  git add -A && git -c user.name=bench -c user.email=bench@localhost commit -qm "agent result" --allow-empty'

VERSIONS=$(docker run --rm "$IMAGE" sh -c 'echo "{\"node\":\"$(node --version)\",\"claude\":\"$(claude --version | cut -d" " -f1)\",\"gemini\":\"$(gemini --version)\",\"codex\":\"$(codex --version | cut -d" " -f2)\"}"')
cat >"$RUN/meta.json" <<JSON
{
  "runId": "$RUN_ID",
  "variant": "$VARIANT",
  "agent": "$AGENT",
  "tool": "$TOOL",
  "model": "$MODEL",
  "auth": "$AUTH",
  "repetition": $REP,
  "start": "$START",
  "end": "$END",
  "exitCode": $EXIT,
  "timedOut": $([[ $EXIT -eq 124 ]] && echo true || echo false),
  "limitHit": $LIMIT_HIT,
  "chevronToolsCommit": $([[ -f "$TOOLS/COMMIT" ]] && echo "\"$(cat "$TOOLS/COMMIT")\"" || echo null),
  "versions": $VERSIONS
}
JSON
echo "$RUN_ID finished with exit code $EXIT"
