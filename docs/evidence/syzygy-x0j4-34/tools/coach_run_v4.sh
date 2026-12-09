#!/usr/bin/env bash
# One profile-v4 trial coach session (syzygy-x0j4.34): case $1 of docs/evidence/syzygy-x0j4-34/cases, published by its
# stand-in author and assessed by a live coach on model $2, run tag $3 (r1 or r2). The version 3 trial's coach_run_v3.sh,
# for this worktree's recipe and cases. Real provider spend.
set -u
CASE=$1; MODEL=$2; TAG=$3
W=/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-x0j4.34
S=/tmp/claude-999/s/090315979224/scratchpad
R=$S/x034/recipe-v4-$MODEL
mkdir -p $S/x034
# The recipe copy is built in a temporary directory and moved into place in one rename, so parallel runs never copy into
# a directory another run has just created (the version 3 trial's recipe identity race, its reading.json).
if [ ! -d "$R" ]; then
  T=$(mktemp -d "$S/x034/.recipe-XXXXXX")
  cp -r $W/packages/polaris-explanation/recipe/. "$T"
  python3 - "$T/settings.json" "$MODEL" <<'PY'
import json, sys
p, model = sys.argv[1], sys.argv[2]
s = json.load(open(p))
s["sessions"]["coach"]["model"] = model
s["bounds"]["escalations"] = 0
open(p, "w").write(json.dumps(s, indent=2) + "\n")
PY
  # mv -T refuses to replace a non-empty directory: a run that lost the race discards its copy and uses the winner's.
  mv -T "$T" "$R" 2>/dev/null || rm -rf "$T"
fi
OUT=$S/x034/runs-v4/$MODEL/$CASE-$TAG
mkdir -p $(dirname $OUT)
node $W/apps/syzygy/dist/main.js explain --repo $S/m1f/subject --commit 76dfda3dbbe33933fa68700320ad889a3b97aa6a \
  --out $OUT --declaration $S/m1f/declaration.json --budget 200000 --recipe "$R" \
  --stand-in $W/docs/evidence/syzygy-x0j4-34/cases/$CASE --live coach > $OUT.stdout 2> $OUT.stderr
echo "$CASE $TAG exit=$?"
