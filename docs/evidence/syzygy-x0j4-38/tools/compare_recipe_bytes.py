#!/usr/bin/env python3
"""Writes recipe-bytes.json (syzygy-x0j4.38): the recipe's files and the design profile at the two trials' commits and at
the shipped commit, each by sha256 read from git, with which files reach the coach. The coach is handed coach.md,
reader-tasks.md and conventions.md (`COACH_RECIPE_FILES`, packages/polaris-explanation/src/coach.ts) and the profile the
recipe pins (`profile.md`); constructs.json, author.md, repair.md, settings.json and profile.json do not reach it. It
answers whether what a coach reads under the shipped recipe version 10 is what either trial ran.

Usage: python3 compare_recipe_bytes.py <repository-root> <shipped-commit> <out-file>
"""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
from pathlib import Path

RECIPE = "packages/polaris-explanation/recipe/"
PROFILE = "docs/polaris-explanation/DESIGN-PROFILE.md"
FILES = [f"{RECIPE}{name}" for name in ("coach.md", "reader-tasks.md", "conventions.md", "author.md", "repair.md",
                                       "constructs.json", "settings.json", "profile.json")] + [PROFILE]
TO_COACH = {f"{RECIPE}coach.md", f"{RECIPE}reader-tasks.md", f"{RECIPE}conventions.md", PROFILE}
COMMITS = {
    "v4 trial (syzygy-x0j4.34), recipe version 8": "3f0c79e3ca005754afa83dcad950d3f1b5c3fb0c",
    "separating arm, version 4's bytes, recipe version 8": "10843e098",
    "v5 trial, recipe version 10 as trialed": "d9e702e82904b15f870d4c9a12069feb74203a3c",
}


def main() -> None:
    repo, shipped, out = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
    git = lambda *a: subprocess.run(["git", "-C", str(repo), *a], capture_output=True, check=True).stdout
    commits = {**COMMITS, "shipped recipe version 10": shipped}
    full = {label: git("rev-parse", commit).decode().strip() for label, commit in commits.items()}
    digests = {label: {path: hashlib.sha256(git("show", f"{commit}:{path}")).hexdigest() for path in FILES}
               for label, commit in full.items()}
    shipped_label = "shipped recipe version 10"
    compare = {}
    for label in COMMITS:
        differ = [path for path in FILES if digests[label][path] != digests[shipped_label][path]]
        compare[label] = {"differ": differ, "differReachingCoach": [path for path in differ if path in TO_COACH]}
    record = {
        "format": "syzygy-x0j4.38/recipe-bytes/1",
        "note": "Each file's sha256 at each commit, read from git. 'reachesCoach' is the coach's packet: coach.md, reader-tasks.md, conventions.md and the pinned profile. 'comparedWithShipped' lists, for each trialed commit, the files whose bytes differ from the shipped ones, and those of them a coach reads.",
        "commits": full,
        "reachesCoach": sorted(TO_COACH),
        "sha256": digests,
        "comparedWithShipped": compare,
    }
    out.write_text(json.dumps(record, indent=1) + "\n")
    for label, value in compare.items():
        print(label, "differ:", len(value["differ"]), "reaching the coach:", [Path(p).name for p in value["differReachingCoach"]])


if __name__ == "__main__":
    main()
