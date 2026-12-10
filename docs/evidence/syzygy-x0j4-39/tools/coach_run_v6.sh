#!/usr/bin/env bash
# One live coach session of the syzygy-x0j4.39 design profile version 6 trial:
#   $1 = case name (ms-adequate | ms-lost-condition | ms-sibling-block | pl-adequate | pl-lost-condition | pl-sibling-block)
#   $2 = coach model (claude-sonnet-5-5)
#   $3 = run tag (r1 | r2)
#
# Runs through the built `syzygy explain` command in this worktree with `--stand-in <case> --live coach --admitted-only`,
# `bounds.escalations: 0`, and SYZYGY_EXPLAIN_BROWSER naming the repository's chromium-1255 binary.
# Writes <out>.binding.json before starting: checkout HEAD, clean flag, built dist digest, and the sha256 of every
# trialed profile, recipe, expectation, hand-check, and case file (so merging proven Claude Code 2.1.341 from main
# before running proves byte-identity of every trialed artifact against the pre-registration commit).
# Output directories stay under /tmp/x39/r/ so Chrome's socket path stays well below the 107-byte limit.
set -u
CASE=$1; MODEL=$2; TAG=$3
W=/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-x0j4.39
CASES=$W/docs/evidence/syzygy-x0j4-39/cases
case "$CASE" in
  ms-*)
    SUBJECT=/tmp/x39/subjects/markupsafe
    COMMIT=4e111271b1494995708a9e878a10829b5e10c7ba
    ;;
  pl-*)
    SUBJECT=/tmp/x39/subjects/p-limit
    COMMIT=a8a6fbec4e0e866d6d779b10889bb4f5567e70eb
    ;;
  *)
    echo "unknown case $CASE" >&2
    exit 2
    ;;
esac

mkdir -p /tmp/x39/r /tmp/x39/xdg /tmp/x39/cfg
DECL=/tmp/x39/cfg/declaration.json
if [ ! -f "$DECL" ]; then
  printf '{"providers":[{"name":"anthropic","classes":["code-content","code-structure","project-documentation","governance-text","derived-composites"]}]}\n' > "$DECL"
fi

R=/tmp/x39/cfg/recipe-v6-$MODEL
if [ ! -d "$R" ]; then
  T=$(mktemp -d /tmp/x39/cfg/.recipe-XXXXXX)
  cp -r "$W/packages/polaris-explanation/recipe/." "$T"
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

OUT=/tmp/x39/r/$CASE-$TAG
rm -rf "$OUT" "$OUT.binding.json" "$OUT.stdout" "$OUT.stderr"
python3 - "$W" "$OUT.binding.json" "$CASE" <<'PY'
import hashlib, json, subprocess, sys
from pathlib import Path

checkout, out, case = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
git = lambda *a: subprocess.run(["git", "-C", str(checkout), *a], capture_output=True, check=True, text=True).stdout
dists = [checkout / "apps/syzygy/dist", *sorted((checkout / "packages").glob("*/dist"))]
rows = sorted(
    f"{p.relative_to(checkout).as_posix()}\0{hashlib.sha256(p.read_bytes()).hexdigest()}"
    for d in dists for p in d.rglob("*") if p.is_file()
)
trialed_paths = [
    "docs/polaris-explanation/DESIGN-PROFILE.md",
    "packages/polaris-explanation/recipe/author.md",
    "packages/polaris-explanation/recipe/coach.md",
    "packages/polaris-explanation/recipe/conventions.md",
    "packages/polaris-explanation/recipe/profile.json",
    "packages/polaris-explanation/recipe/reader-tasks.md",
    "packages/polaris-explanation/recipe/repair.md",
    "packages/polaris-explanation/recipe/settings.json",
    "packages/polaris-explanation/recipe/constructs.json",
    "docs/evidence/syzygy-x0j4-39/expected-v6.json",
    "docs/evidence/syzygy-x0j4-39/hand-check.json",
]
trialed_digests = {
    rel: hashlib.sha256((checkout / rel).read_bytes()).hexdigest()
    for rel in trialed_paths
}
json.dump({
    "format": "syzygy-x0j4.39/tool-binding/1",
    "case": case,
    "commit": git("rev-parse", "HEAD").strip(),
    "clean": git("status", "--porcelain", "--untracked-files=no") == "",
    "distFiles": len(rows),
    "distSha256": hashlib.sha256("\n".join(rows).encode()).hexdigest(),
    "trialedDigests": trialed_digests,
}, open(out, "w"), indent=1)
PY

env SYZYGY_EXPLAIN_BROWSER=/home/orca/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome \
    XDG_RUNTIME_DIR=/tmp/x39/xdg \
    node "$W/apps/syzygy/dist/main.js" explain \
      --repo "$SUBJECT" --commit "$COMMIT" \
      --out "$OUT" --declaration "$DECL" \
      --budget 200000 --recipe "$R" \
      --stand-in "$CASES/$CASE" --live coach --admitted-only \
      > "$OUT.stdout" 2> "$OUT.stderr"
echo "$CASE $TAG exit=$?"
