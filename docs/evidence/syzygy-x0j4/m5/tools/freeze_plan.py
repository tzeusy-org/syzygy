#!/usr/bin/env python3
"""Generates the pre-run freeze plan docs/evidence/syzygy-x0j4/m5/plan-2026-12-10.json
with all digests, tool bindings, recipe file hashes, and C1..C2 subject diffs computed from disk.

Usage:
  python3 -I docs/evidence/syzygy-x0j4/m5/tools/freeze_plan.py \
    --c1-src /tmp/m5-c1-src --c2-src /tmp/m5-c2-src
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[5]
M5 = ROOT / "docs/evidence/syzygy-x0j4/m5"
RECIPE_DIR = ROOT / "packages/polaris-explanation/recipe"
DESIGN_PROFILE_PATH = ROOT / "docs/polaris-explanation/DESIGN-PROFILE.md"
POLICY_PATH = ROOT / ".syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json"
DECL_PATH = M5 / "declaration.json"
M3C_EVIDENCE_PATH = ROOT / "docs/evidence/syzygy-x0j4/m3c/m3c-evidence-2026-12-10.json"
BROWSER_PATH = Path("/home/orca/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome")


def sha256_file(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def git_out(repo: Path, *args: str) -> str:
    return subprocess.check_output(["git", "-C", str(repo), *args], text=True).strip()


def compute_dist_binding() -> dict:
    dist_dirs = sorted(
        [p for p in (ROOT / "packages").glob("*/dist") if p.is_dir()]
        + [ROOT / "apps/syzygy/dist"]
    )
    files = sorted(f for d in dist_dirs for f in d.rglob("*") if f.is_file())
    h = hashlib.sha256()
    for f in files:
        rel = f.relative_to(ROOT).as_posix()
        fh = sha256_file(f)
        h.update(f"{fh}  {rel}\n".encode("utf-8"))
    base_commit = git_out(ROOT, "rev-parse", "HEAD")
    return {
        "format": "syzygy-x0j4.38/tool-binding/1",
        "baseCommit": base_commit,
        "distRoots": [d.relative_to(ROOT).as_posix() for d in dist_dirs],
        "distFiles": len(files),
        "distSha256": h.hexdigest(),
    }


def compute_recipe_identity() -> str:
    out = subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            (
                'import { readdir, readFile } from "node:fs/promises";'
                'import * as path from "node:path";'
                'import { recipeIdentity } from "./packages/polaris-explanation/dist/index.js";'
                'const dir = "packages/polaris-explanation/recipe";'
                'const names = (await readdir(dir, { recursive: true })).sort();'
                'const files = [];'
                'for (const n of names) files.push({ path: n, bytes: await readFile(path.join(dir, n)) });'
                'process.stdout.write(recipeIdentity(files));'
            ),
        ],
        cwd=str(ROOT),
        text=True,
    ).strip()
    return out


def probe_subject_screening(repo: Path, commit: str) -> dict:
    raw = subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            (
                'import { prepareSource } from "./packages/polaris-explanation/dist/index.js";'
                'import { loadDeclaredPolicy } from "./apps/syzygy/dist/explain/screening-policy.js";'
                'import { readPinnedTree } from "./apps/syzygy/dist/explain/git-source.js";'
                f'const loaded = await loadDeclaredPolicy();'
                f'const tree = await readPinnedTree({json.dumps(str(repo))}, {json.dumps(commit)});'
                'const prep = prepareSource(tree.files, loaded.screen);'
                'const exByClass = {};'
                'for (const e of prep.excluded) exByClass[e.class] = (exByClass[e.class] || 0) + 1;'
                'process.stdout.write(JSON.stringify({'
                '  trackedFiles: tree.files.length,'
                '  admittedCount: prep.admitted.length,'
                '  excludedCount: prep.excluded.length,'
                '  excludedByClass: exByClass,'
                '  admittedPaths: prep.admitted.map(f => f.path),'
                '  excludedPaths: prep.excluded.map(e => ({ path: e.path, class: e.class, sha256: e.sha256 }))'
                '}));'
            ),
        ],
        cwd=str(ROOT),
        text=True,
    )
    return json.loads(raw)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--c1-src", required=True, type=Path)
    parser.add_argument("--c2-src", required=True, type=Path)
    args = parser.parse_args()

    # Verify M3-C recipe identity match programmatically
    m3c = json.loads(M3C_EVIDENCE_PATH.read_text(encoding="utf-8"))
    m3c_recipe_id = m3c["recipe"]["identity"]
    shipped_recipe_id = compute_recipe_identity()
    assert shipped_recipe_id == m3c_recipe_id, (
        f"Shipped recipe identity {shipped_recipe_id} != M3-C reference {m3c_recipe_id}"
    )

    recipe_files = {
        p.relative_to(RECIPE_DIR).as_posix(): sha256_file(p)
        for p in sorted(RECIPE_DIR.rglob("*"))
        if p.is_file()
    }
    profile_json = json.loads((RECIPE_DIR / "profile.json").read_text(encoding="utf-8"))
    design_profile_sha = sha256_file(DESIGN_PROFILE_PATH)
    assert profile_json.get("sha256") == design_profile_sha

    claude_path = Path(subprocess.check_output(["readlink", "-f", subprocess.check_output(["which", "claude"], text=True).strip()], text=True).strip())
    claude_version = subprocess.check_output(["claude", "--version"], text=True).strip()
    bwrap_version = subprocess.check_output(["bwrap", "--version"], text=True).strip()
    browser_version = subprocess.check_output([str(BROWSER_PATH), "--version"], text=True).strip()
    home = os.environ.get("HOME", "")

    def redact_home(p: Path) -> str:
        s = str(p)
        return s.replace(home, "$HOME", 1) if home and s.startswith(home) else s

    c1_commit = git_out(args.c1_src, "rev-parse", "HEAD")
    c1_tree = git_out(args.c1_src, "rev-parse", "HEAD^{tree}")
    c2_commit = git_out(args.c2_src, "rev-parse", "HEAD")
    c2_tree = git_out(args.c2_src, "rev-parse", "HEAD^{tree}")
    assert c1_commit != c2_commit and c1_tree != c2_tree

    c1_ls_modes = {}
    for rec in subprocess.check_output(["git", "-C", str(args.c1_src), "ls-tree", "-r", "-z", c1_commit]).split(b"\0"):
        if not rec:
            continue
        mode = rec.split(b" ", 1)[0].decode()
        c1_ls_modes[mode] = c1_ls_modes.get(mode, 0) + 1
    c2_ls_modes = {}
    for rec in subprocess.check_output(["git", "-C", str(args.c2_src), "ls-tree", "-r", "-z", c2_commit]).split(b"\0"):
        if not rec:
            continue
        mode = rec.split(b" ", 1)[0].decode()
        c2_ls_modes[mode] = c2_ls_modes.get(mode, 0) + 1

    c1_screen = probe_subject_screening(args.c1_src, c1_commit)
    c2_screen = probe_subject_screening(args.c2_src, c2_commit)

    diff_stat = git_out(args.c2_src, "diff", "--stat", f"{c1_commit}..{c2_commit}")
    diff_name_status = [
        {"status": line.split("\t", 1)[0], "path": line.split("\t", 1)[1]}
        for line in git_out(args.c2_src, "diff", "--name-status", f"{c1_commit}..{c2_commit}").splitlines()
        if "\t" in line
    ]
    commits_between = [
        {"sha": line.split(" ", 1)[0], "subject": line.split(" ", 1)[1]}
        for line in git_out(args.c2_src, "log", "--format=%H %s", f"{c1_commit}..{c2_commit}").splitlines()
        if " " in line
    ]
    c1_admitted_set = set(c1_screen["admittedPaths"])
    c2_admitted_set = set(c2_screen["admittedPaths"])
    changed_admitted_in_both = sorted(
        item["path"] for item in diff_name_status
        if item["path"] in c1_admitted_set and item["path"] in c2_admitted_set
    )
    added_admitted_in_c2 = sorted(
        item["path"] for item in diff_name_status
        if item["path"] not in c1_admitted_set and item["path"] in c2_admitted_set
    )
    changed_excluded_paths = sorted(
        item["path"] for item in diff_name_status
        if item["path"] not in c1_admitted_set and item["path"] not in c2_admitted_set
    )

    plan = {
        "record": "polaris-explanation M5 pre-run freeze: unfamiliar repository (go-chi/chi) commit pair (C1, C2), tool binding, unchanged shipped Recipe v12 identity matching M3-C, screening policy, proven Claude Code 2.1.341, browser binary, declaration, and execution plan (committed before either live run)",
        "bead": "syzygy-x0j4.8",
        "date": "2026-12-10",
        "specVersion": "polaris-explanation 0.2.12 (tag polaris-explanation-v0.2.12, A-478; closed-vocabulary refusal diagnostics A-479, 0 recipe bytes changed)",
        "baseCommitBeforeFreeze": git_out(ROOT, "rev-parse", "HEAD"),
        "referenceM3cEvidence": {
            "file": "docs/evidence/syzygy-x0j4/m3c/m3c-evidence-2026-12-10.json",
            "sha256": sha256_file(M3C_EVIDENCE_PATH),
            "recipeIdentity": m3c_recipe_id,
        },
        "toolBinding": compute_dist_binding(),
        "recipe": {
            "directory": "packages/polaris-explanation/recipe",
            "version": 12,
            "unchangedShipped": True,
            "identity": shipped_recipe_id,
            "matchesM3cReference": shipped_recipe_id == m3c_recipe_id,
            "files": recipe_files,
            "designProfile": {
                "file": "docs/polaris-explanation/DESIGN-PROFILE.md",
                "version": 6,
                "sha256": design_profile_sha,
                "matchesProfileJson": True,
            },
        },
        "screeningAndClassificationPolicy": {
            "file": POLICY_PATH.relative_to(ROOT).as_posix(),
            "sha256": sha256_file(POLICY_PATH),
        },
        "sessionTool": {
            "command": "claude",
            "version": claude_version,
            "symlink": "$HOME/.local/bin/claude",
            "binaryPath": redact_home(claude_path),
            "binarySha256": sha256_file(claude_path),
            "confinementProofs": {
                "adoption": "A-476",
                "base": "docs/evidence/syzygy-x0j4-40/confinement-2026-12-10/base/2.1.341/CONFINEMENT-RECORD.json",
                "view": "docs/evidence/syzygy-x0j4-40/confinement-2026-12-10/view/2.1.341/CONFINEMENT-RECORD.json",
            },
            "namespaceTool": bwrap_version,
            "captureBrowser": {
                "envVar": "SYZYGY_EXPLAIN_BROWSER",
                "path": redact_home(BROWSER_PATH),
                "version": browser_version,
            },
        },
        "unfamiliarSubject": {
            "repository": "https://github.com/go-chi/chi",
            "languageAndEcosystem": "Go (standard net/http radix-tree router and middleware subpackage; zero Python, zero JavaScript/TypeScript)",
            "whyUnfamiliar": (
                "Never used in Polaris development, calibration, or evaluation (previous subjects were Python psf/requests, "
                "Python pallets/markupsafe, TypeScript/JS sindresorhus/p-limit, and C redis/redis; 0 prior references to go-chi "
                "in openspec/, docs/, packages/, or apps/). Different language, module layout (flat root Go package chi.go/mux.go/tree.go/context.go/chain.go "
                "+ middleware/ subpackage + _examples/), and domain (server-side HTTP request router vs client library)."
            ),
            "readOnlyClonesPrepared": True,
            "authorViewEnabled": True,
            "c1": {
                "label": "v5.5.0",
                "commit": c1_commit,
                "tree": c1_tree,
                "gitModes": c1_ls_modes,
                "trackedFiles": c1_screen["trackedFiles"],
                "admittedCount": c1_screen["admittedCount"],
                "excludedCount": c1_screen["excludedCount"],
                "excludedByClass": c1_screen["excludedByClass"],
            },
            "c2": {
                "label": "master HEAD (post-v5.5.0)",
                "commit": c2_commit,
                "tree": c2_tree,
                "gitModes": c2_ls_modes,
                "trackedFiles": c2_screen["trackedFiles"],
                "admittedCount": c2_screen["admittedCount"],
                "excludedCount": c2_screen["excludedCount"],
                "excludedByClass": c2_screen["excludedByClass"],
            },
            "upstreamDiffC1ToC2": {
                "commitCount": len(commits_between),
                "commits": commits_between,
                "filesChangedCount": len(diff_name_status),
                "filesChanged": diff_name_status,
                "admittedFilesModifiedInBoth": changed_admitted_in_both,
                "admittedFilesAddedInC2": added_admitted_in_c2,
                "excludedFilesChangedOrAdded": changed_excluded_paths,
                "diffStat": diff_stat,
                "meaningfulCodeChangeSummary": (
                    "13 real upstream commits separating v5.5.0 (C1) and 7a71d409 (C2) modifying core radix-tree matching "
                    "(tree.go #1189: regexp placeholder with suffix must not match slash) and 4 middleware implementations "
                    "(middleware/compress.go #1243 & #1269 Accept-Encoding quality-value parsing and Content-Type normalization, "
                    "middleware/route_headers.go #1039 & #1264 Host header handling and deterministic selection, "
                    "middleware/nocache.go #1245 preserve request preconditions, middleware/wrap_writer.go #1213 preserve status "
                    "after empty ReadFrom), plus tests and docs."
                ),
            },
        },
        "runConfiguration": {
            "declarationFile": DECL_PATH.relative_to(ROOT).as_posix(),
            "declarationSha256": sha256_file(DECL_PATH),
            "declaration": json.loads(DECL_PATH.read_text(encoding="utf-8")),
            "budget": {
                "limit": 300000,
                "measure": "output-tokens",
            },
            "authorViewEnabled": True,
            "straceCommand": "strace -ff -qq -e signal=none -e trace=socket,connect,sendto,sendmsg,execve -s 256",
            "runs": [
                "Task 5.1 (C1): live syzygy explain on read-only go-chi/chi at C1 (3a33ba578e0dd93444e0ff386cc26e665d92e31e) into fresh short output dir /tmp/m5-c1-out, unchanged shipped Recipe v12, default author's view, Chromium-1255 captures, wrapped in strace.",
                "Task 5.2 (C2): live syzygy explain on read-only go-chi/chi at C2 (7a71d40988a63728d8a700c0667325ed29fd3933) into fresh short output dir /tmp/m5-c2-out, unchanged shipped Recipe v12, default author's view, Chromium-1255 captures, wrapped in strace; followed by PEX-REQ-053 cross-lineage verification against C1 and conformance suite check."
            ],
            "noManualRescuePolicy": "Zero edits to packages/ or apps/ and zero edits to packages/polaris-explanation/recipe/; all checks, coach findings, failures, refusals, or turn limits will be recorded verbatim.",
        },
    }

    out_path = M5 / "plan-2026-12-10.json"
    out_path.write_text(json.dumps(plan, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({
        "wrote": out_path.relative_to(ROOT).as_posix(),
        "sha256": sha256_file(out_path),
        "recipeIdentity": shipped_recipe_id,
        "matchesM3c": shipped_recipe_id == m3c_recipe_id,
        "distFiles": plan["toolBinding"]["distFiles"],
        "distSha256": plan["toolBinding"]["distSha256"],
        "c1": plan["unfamiliarSubject"]["c1"]["commit"],
        "c2": plan["unfamiliarSubject"]["c2"]["commit"],
        "diffFiles": len(diff_name_status),
        "admittedModifiedInBoth": len(changed_admitted_in_both),
        "admittedAddedInC2": len(added_admitted_in_c2),
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
