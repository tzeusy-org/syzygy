#!/usr/bin/env bash
# One coach session of the syzygy-x0j4.38 trial: case $2 of docs/evidence/syzygy-x0j4-38/cases, published by its stand-in
# author and assessed by a live coach on model $3, run tag $4 (r1 or r2), in arm $1:
#   v4sep  the separating arm, on version 4's trialed bytes: a checkout of 10843e098 (design profile version 4, recipe
#          version 8), named by $SEP, with no browser named, as the version 4 trial ran (its coach_run_v4.sh);
#   v5     the version 5 trial, on this worktree's recipe (design profile version 5, recipe version 10), with the browser
#          the repository's browser tests use named in SYZYGY_EXPLAIN_BROWSER.
# Real provider spend. Prints only the run's exit.
#
# The binding: before the session starts, the script writes <out>.binding.json beside the run's output directory: the
# Syzygy checkout's HEAD commit, whether its tree is clean, and one sha256 over every file of the built command it runs
# (apps/syzygy/dist and each packages/*/dist, each file's path and digest, sorted by path). The run record
# (polaris-explanation/run-record/1) names the recipe and the subject but not the build of the command that made it, and
# the command cannot name its own commit at run time without a build stamp, so the trial's harness binds it instead of
# the format (syzygy-x0j4.38; the #1236 review's carry).
#
# The output directory is under /tmp/x38: the browser's socket lies under it, and a socket path is at most 107 bytes
# (capture.ts); the version 4 trial's scratch paths were 113.
set -u
ARM=$1; CASE=$2; MODEL=$3; TAG=$4
W=/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-x0j4.38
S=/tmp/claude-999/s/090315979224/scratchpad
CASES=$W/docs/evidence/syzygy-x0j4-38/cases
case $ARM in
  v4sep) C=${SEP:?SEP names the checkout of 10843e098}; BROWSER=() ;;
  v5) C=$W; BROWSER=(SYZYGY_EXPLAIN_BROWSER=/home/orca/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome XDG_RUNTIME_DIR=$S/x038/xdg) ;;
  *) echo "unknown arm $ARM" >&2; exit 2 ;;
esac
R=$S/x038/recipe-$ARM-$MODEL
mkdir -p $S/x038 /tmp/x38/r
# The recipe copy is built in a temporary directory and moved into place in one rename, so parallel runs never copy into a
# directory another run has just created (the version 3 trial's recipe identity race).
if [ ! -d "$R" ]; then
  T=$(mktemp -d "$S/x038/.recipe-XXXXXX")
  cp -r $C/packages/polaris-explanation/recipe/. "$T"
  python3 - "$T/settings.json" "$MODEL" <<'PY'
import json, sys
p, model = sys.argv[1], sys.argv[2]
s = json.load(open(p))
s["sessions"]["coach"]["model"] = model
s["bounds"]["escalations"] = 0
open(p, "w").write(json.dumps(s, indent=2) + "\n")
PY
  mv -T "$T" "$R" 2>/dev/null || rm -rf "$T"
fi
OUT=/tmp/x38/r/$ARM-$CASE-$TAG
python3 - "$C" "$OUT.binding.json" "$ARM" <<'PY'
import hashlib, json, subprocess, sys
from pathlib import Path
checkout, out, arm = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
git = lambda *a: subprocess.run(["git", "-C", str(checkout), *a], capture_output=True, check=True, text=True).stdout
dists = [checkout / "apps/syzygy/dist", *sorted((checkout / "packages").glob("*/dist"))]
rows = sorted(f"{p.relative_to(checkout).as_posix()}\0{hashlib.sha256(p.read_bytes()).hexdigest()}"
              for d in dists for p in d.rglob("*") if p.is_file())
json.dump({"format": "syzygy-x0j4.38/tool-binding/1", "arm": arm, "commit": git("rev-parse", "HEAD").strip(),
           "clean": git("status", "--porcelain", "--untracked-files=no") == "",
           "distFiles": len(rows), "distSha256": hashlib.sha256("\n".join(rows).encode()).hexdigest()},
          open(out, "w"), indent=1)
PY
env "${BROWSER[@]}" node $C/apps/syzygy/dist/main.js explain --repo $S/m1f/subject --commit 76dfda3dbbe33933fa68700320ad889a3b97aa6a \
  --out $OUT --declaration $S/m1f/declaration.json --budget 200000 --recipe "$R" \
  --stand-in $CASES/$CASE --live coach > $OUT.stdout 2> $OUT.stderr
echo "$ARM $CASE $TAG exit=$?"
