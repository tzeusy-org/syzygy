#!/bin/sh
# Usage: run_one.sh <outdir> <prompt-file> <result-json> <timing-file>
# One plain print-mode session, no code-running tool, no MCP, no prompt answered.
set -u
OUTDIR="$1"; PROMPT_FILE="$2"; RESULT="$3"; TIMING="$4"
cd "$OUTDIR" || exit 2
start=$(date +%s.%N)
env -i HOME="$HOME" PATH="$PATH" TERM=dumb \
  claude -p "$(cat "$PROMPT_FILE")" \
  --model claude-fable-5-2 \
  --output-format json \
  --tools Read,Glob,Grep,Write,Edit,Skill \
  --allowedTools Read,Glob,Grep,Write,Edit,Skill \
  --disallowedTools Bash,WebFetch,WebSearch \
  --strict-mcp-config \
  --permission-mode dontAsk \
  --permission-prompts none \
  --no-session-persistence \
  < /dev/null > "$RESULT" 2> "$RESULT.stderr"
rc=$?
end=$(date +%s.%N)
printf '{"start": %s, "end": %s, "exit": %s}\n' "$start" "$end" "$rc" > "$TIMING"
exit $rc
