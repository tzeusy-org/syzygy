#!/usr/bin/env bash
# One profile-v3 trial coach session (syzygy-x0j4.26): case $1 published by its stand-in author, assessed by a live coach
# on model $2, run tag $3. Same as the v2 trial's coach_run_v2.sh but for this worktree's recipe. Real provider spend.
set -u
CASE=$1; MODEL=$2; TAG=$3
W=/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-x0j4.26
S=/tmp/claude-999/s/090315979224/scratchpad
R=$S/cal3/recipe-v3-$MODEL
# The recipe copy is built in a temporary directory and moved into place in one rename, so parallel runs never copy into
# a directory another run has just created. The trial itself ran the earlier form (`cp -r` straight to "$R"), which raced
# and nested a second recipe/ copy (reading.json, recipeIdentityRace; the #1227 review, S5).
if [ ! -d "$R" ]; then
  T=$(mktemp -d "$S/cal3/.recipe-XXXXXX")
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
OUT=$S/cal3/runs-v3/$MODEL/$CASE-$TAG
mkdir -p $(dirname $OUT)
node $W/apps/syzygy/dist/main.js explain --repo $S/m1f/subject --commit 76dfda3dbbe33933fa68700320ad889a3b97aa6a \
  --out $OUT --declaration $S/m1f/declaration.json --budget 200000 --recipe "$R" \
  --stand-in $W/docs/evidence/syzygy-x0j4-5-2/calibration/cases/$CASE --live coach > $OUT.stdout 2> $OUT.stderr
echo "exit=$?"
python3 - "$OUT/run-record.json" <<'PY'
import json, sys
r = json.load(open(sys.argv[1]))
for a in r["attempts"]:
    print(a["attempt"], a["end"], "turns", a["turns"], "cost", a["costUsd"], "models", a["models"], "limits", a["limits"], "out", a["usage"]["output-tokens"])
for x in r["assessments"]:
    print("assessment valid", x["valid"], x.get("reasons"))
print("stop", r["stop"]["reason"])
PY
