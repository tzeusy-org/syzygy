#!/usr/bin/env python3
"""Generates the pre-run freeze plan docs/evidence/syzygy-x0j4/paired-v13/plan-2026-12-11.json
with all digests, tool bindings, recipe v13 file hashes, policy v1 hash, Protocol 1 hashes,
and 0.2.13 span-redacted admission summary computed dynamically from disk.

Usage:
  python3 -I docs/evidence/syzygy-x0j4/paired-v13/tools/freeze_plan.py --subject /tmp/pv13-src1
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[5]
PV13 = ROOT / "docs/evidence/syzygy-x0j4/paired-v13"
RECIPE_DIR = ROOT / "packages/polaris-explanation/recipe"
DESIGN_PROFILE_PATH = ROOT / "docs/polaris-explanation/DESIGN-PROFILE.md"
EVAL_MD = ROOT / "docs/polaris-explanation/EVALUATION.md"
POLICY_PATH = ROOT / ".syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json"
DECL_PATH = PV13 / "declaration.json"
M3C_EVIDENCE_PATH = ROOT / "docs/evidence/syzygy-x0j4/m3c/m3c-evidence-2026-12-10.json"
M4_EVIDENCE_PATH = ROOT / "docs/evidence/syzygy-x0j4/m4/m4-evidence-2026-12-10.json"
BASELINE_USAGE_PATH = ROOT / "docs/evidence/syzygy-x0j4/baseline/baseline-usage-record-2026-12-08.json"
BROWSER_PATH = Path("/home/orca/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome")
SUBJECT_COMMIT = "76dfda3dbbe33933fa68700320ad889a3b97aa6a"
SUBJECT_TREE = "a8f1d6ead92f7257e9312909e23406609acfdc49"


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
    return subprocess.check_output(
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
                'const loaded = await loadDeclaredPolicy();'
                f'const tree = await readPinnedTree({json.dumps(str(repo))}, {json.dumps(commit)});'
                'const prep = prepareSource(tree.files, loaded.screen);'
                'const exByClass = {};'
                'for (const e of prep.excluded) exByClass[e.class] = (exByClass[e.class] || 0) + 1;'
                'const redacted = prep.excluded.filter(e => e.class === "redacted-span").map(e => ({'
                '  path: e.path, rawSha256: e.sha256, detectors: e.detectors, '
                '  withheldLinesCount: e.withheldLines?.length ?? 0, withheldLines: e.withheldLines ?? []'
                '}));'
                'const admByPath = Object.fromEntries(prep.admitted.map(a => [a.path, a]));'
                'for (const r of redacted) r.admittedRedactedSha256 = admByPath[r.path]?.sha256 ?? null;'
                'process.stdout.write(JSON.stringify({'
                '  policyIdentity: loaded.policy.identity,'
                '  trackedFiles: tree.files.length,'
                '  admittedCount: prep.admitted.length,'
                '  unredactedAdmittedCount: prep.admitted.filter(a => !a.redactedLines).length,'
                '  redactedSpanAdmittedCount: prep.admitted.filter(a => a.redactedLines > 0).length,'
                '  excludedCount: prep.excluded.length,'
                '  excludedByClass: exByClass,'
                '  totalWithheldLines: redacted.reduce((s, r) => s + r.withheldLinesCount, 0),'
                '  redactedSpanFiles: redacted,'
                '  excludedArtifactPaths: prep.excluded.filter(e => e.class === "excluded-artifact").map(e => e.path),'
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
    parser.add_argument("--subject", required=True, type=Path)
    args = parser.parse_args()

    head = git_out(ROOT, "rev-parse", "HEAD")
    eval_blob = git_out(ROOT, "hash-object", str(EVAL_MD))
    eval_sha = sha256_file(EVAL_MD)
    assert eval_blob == "2a7f5c78b95e447a26dbeb1b0caafc3d93b21c88", f"Unexpected EVALUATION.md blob: {eval_blob}"

    shipped_recipe_id = compute_recipe_identity()
    assert shipped_recipe_id == "a20c3c0b25be3dd24f2aeb45cf83502665dc4b71bc68f4cff14f1434bedc3628", (
        f"Unexpected recipe v13 identity: {shipped_recipe_id}"
    )
    recipe_files = {
        p.relative_to(RECIPE_DIR).as_posix(): sha256_file(p)
        for p in sorted(RECIPE_DIR.rglob("*"))
        if p.is_file()
    }
    profile_json = json.loads((RECIPE_DIR / "profile.json").read_text(encoding="utf-8"))
    design_profile_sha = sha256_file(DESIGN_PROFILE_PATH)
    assert profile_json.get("sha256") == design_profile_sha
    settings_json = json.loads((RECIPE_DIR / "settings.json").read_text(encoding="utf-8"))

    policy_sha = sha256_file(POLICY_PATH)
    assert policy_sha == "385a9f9919caa212fc3bdd3c29a9d6a878ac8ae595e610acf477ede923c31477", (
        f"Unexpected policy v1 sha256: {policy_sha}"
    )

    subj_commit = git_out(args.subject, "rev-parse", "HEAD")
    subj_tree = git_out(args.subject, "rev-parse", "HEAD^{tree}")
    assert subj_commit == SUBJECT_COMMIT, f"Subject commit mismatch: {subj_commit}"
    assert subj_tree == SUBJECT_TREE, f"Subject tree mismatch: {subj_tree}"

    ls_modes: dict[str, int] = {}
    symlinks: list[dict[str, str]] = []
    for rec in subprocess.check_output(["git", "-C", str(args.subject), "ls-tree", "-r", "-z", subj_commit]).split(b"\0"):
        if not rec:
            continue
        meta, path_b = rec.split(b"\t", 1)
        mode, _typ, oid = meta.decode().split(" ")
        ls_modes[mode] = ls_modes.get(mode, 0) + 1
        if mode == "120000":
            target = subprocess.check_output(["git", "-C", str(args.subject), "cat-file", "blob", oid], text=True)
            symlinks.append({"path": path_b.decode(), "target": target})

    screening = probe_subject_screening(args.subject, subj_commit)
    assert screening["policyIdentity"] == policy_sha
    assert screening["admittedCount"] == 57
    assert screening["unredactedAdmittedCount"] == 50
    assert screening["redactedSpanAdmittedCount"] == 7
    assert screening["excludedByClass"]["excluded-artifact"] == 7
    assert screening["excludedByClass"]["unclassifiable-excluded"] == 66
    assert screening["excludedByClass"]["redacted-span"] == 7
    assert screening["totalWithheldLines"] == 100

    claude_path = Path(subprocess.check_output(
        ["readlink", "-f", subprocess.check_output(["which", "claude"], text=True).strip()],
        text=True,
    ).strip())
    claude_version = subprocess.check_output(["claude", "--version"], text=True).strip()
    assert claude_version.startswith("2.1.345"), f"Expected proven Claude Code 2.1.345, got {claude_version}"
    bwrap_version = subprocess.check_output(["/usr/bin/bwrap", "--version"], text=True).strip()
    browser_version = subprocess.check_output([str(BROWSER_PATH), "--version"], text=True).strip()
    home = os.environ.get("HOME", "")

    def redact_home(p: Path) -> str:
        s = str(p)
        return s.replace(home, "$HOME", 1) if home and s.startswith(home) else s

    plan = {
        "record": (
            "polaris-explanation post-v13 + 0.2.13 pre-run freeze: Protocol 1 hash, tool binding, "
            "unchanged shipped Recipe v13 identity (coach maxTurns=30, A-480), closed-vocabulary refusal diagnostics (A-479), "
            "source-file span-level redaction 0.2.13 (A-481) with dedicated policy v1, Design Profile v6, proven Claude Code 2.1.345 (A-482), "
            "Chromium-1255, psf/requests@76dfda3d 57-admitted screening profile, and paired-draft + blind reader plan "
            "(committed before any live syzygy explain run)"
        ),
        "bead": "syzygy-x0j4.45",
        "date": "2026-12-11",
        "specVersion": (
            "polaris-explanation 0.2.13 (tag polaris-explanation-v0.2.13, A-481 source-file span-level redaction under "
            "OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11; A-480 Recipe v13 coach maxTurns=30; A-479 closed-vocabulary refusal diagnostics; "
            "A-482 Claude Code 2.1.345 confinement)"
        ),
        "baseCommitBeforeFreeze": head,
        "protocol": {
            "file": "docs/polaris-explanation/EVALUATION.md",
            "protocolNumber": 1,
            "gitBlobSha1": eval_blob,
            "sha256": eval_sha,
        },
        "upstreamReferenceRecords": {
            "baselineUsageRecord": {
                "file": BASELINE_USAGE_PATH.relative_to(ROOT).as_posix(),
                "sha256": sha256_file(BASELINE_USAGE_PATH),
            },
            "m3cEvidenceRecord": {
                "file": M3C_EVIDENCE_PATH.relative_to(ROOT).as_posix(),
                "sha256": sha256_file(M3C_EVIDENCE_PATH),
            },
            "m4EvidenceRecord": {
                "file": M4_EVIDENCE_PATH.relative_to(ROOT).as_posix(),
                "sha256": sha256_file(M4_EVIDENCE_PATH),
            },
        },
        "toolBinding": compute_dist_binding(),
        "recipe": {
            "directory": "packages/polaris-explanation/recipe",
            "version": 13,
            "unchangedShipped": True,
            "identity": shipped_recipe_id,
            "coachMaxTurns": settings_json["sessions"]["coach"]["maxTurns"],
            "repairRoundsBound": settings_json["bounds"]["repairRounds"],
            "repairsPerRoundBound": settings_json["bounds"]["repairsPerRound"],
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
            "sha256": policy_sha,
        },
        "sessionTool": {
            "command": "claude",
            "version": claude_version,
            "symlink": "$HOME/.local/bin/claude",
            "binaryPath": redact_home(claude_path),
            "binarySha256": sha256_file(claude_path),
            "confinementProofs": {
                "adoption": "A-482",
                "base": "docs/evidence/syzygy-x0j4-46/confinement-2026-12-11/base/2.1.345/CONFINEMENT-RECORD.json",
                "view": "docs/evidence/syzygy-x0j4-46/confinement-2026-12-11/view/2.1.345/CONFINEMENT-RECORD.json",
            },
            "namespaceTool": bwrap_version,
            "captureBrowser": {
                "envVar": "SYZYGY_EXPLAIN_BROWSER",
                "path": redact_home(BROWSER_PATH),
                "version": browser_version,
            },
        },
        "referenceSubject": {
            "repository": "https://github.com/psf/requests",
            "commit": subj_commit,
            "expectedTree": subj_tree,
            "readOnlyClonesPrepared": True,
            "gitModes": ls_modes,
            "trackedEntries": screening["trackedFiles"],
            "trackedInTreeSymlinks": symlinks,
            "authorViewEnabled": True,
            "screeningProfile0213": {
                "admittedTotal": screening["admittedCount"],
                "unredactedAdmitted": screening["unredactedAdmittedCount"],
                "redactedSpanAdmitted": screening["redactedSpanAdmittedCount"],
                "excludedEntriesTotal": screening["excludedCount"],
                "excludedByClass": screening["excludedByClass"],
                "totalWithheldLines": screening["totalWithheldLines"],
                "redactedSpanFiles": screening["redactedSpanFiles"],
                "excludedArtifactPaths": screening["excludedArtifactPaths"],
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
            "straceCommand": "strace -ff -qq -e signal=none -e trace=socket,connect,sendto,sendmsg,close,execve -s 256",
            "arms": [
                "Pair 1 Looped: live syzygy explain on read-only psf/requests@76dfda3d (unchanged Recipe v13, 0.2.13 policy v1, default author's view, Chromium-1255 captures, --budget 300000, wrapped in strace).",
                "Pair 1 Unrepaired: branched from byte-identical Pair 1 author-1 draft and common coach-1 assessment via --stand-in with configuration.json {\"authorReadsUnscreenedClone\": true} and no repair/ directory.",
                "Pair 2 Looped: second independent live syzygy explain on a separate read-only clone of psf/requests@76dfda3d, wrapped in strace.",
                "Pair 2 Unrepaired: branched from byte-identical Pair 2 author-1 draft and common coach-1 assessment via --stand-in with configuration.json {\"authorReadsUnscreenedClone\": true} and no repair/ directory.",
            ],
            "commonAssessmentAccounting": "Per EVALUATION.md, the common coach-1 assessment is charged to both Unrepaired and Looped arm costs.",
            "blindReaderPlan": (
                "After both pairs complete, a separate pre-reader freeze commit (reader-plan-and-key-2026-12-11.json) will "
                "freeze a fresh 6-task blind source-derived question set & key (V1-V6) authored in a bwrap sandbox seeing only "
                "read-only psf/requests@76dfda3d and the 57-admitted / 7-redacted-span (line numbers only) / 73-excluded inventory, "
                "then run isolated bwrap claude-sonnet-5-5 fresh readers (no-artifact + site-only + site-with-source-links on every "
                "distinct kept site among pair-1/unrepaired, pair-1/looped, pair-2/unrepaired, pair-2/looped, baseline/run-c, baseline/run-d) "
                "and two independent blind grading passes."
            ),
            "noCodeOrRecipeChangesPolicy": (
                "Zero edits to packages/ or apps/ (git diff baseCommitBeforeFreeze..HEAD -- packages/ apps/ MUST be 0 bytes); "
                "all checks, refusals, coach findings, failures, or turn limits are recorded verbatim."
            ),
        },
    }

    out_path = PV13 / "plan-2026-12-11.json"
    out_path.write_text(json.dumps(plan, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({
        "wrote": out_path.relative_to(ROOT).as_posix(),
        "sha256": sha256_file(out_path),
        "baseCommitBeforeFreeze": head,
        "recipeIdentity": shipped_recipe_id,
        "policyIdentity": policy_sha,
        "distFiles": plan["toolBinding"]["distFiles"],
        "distSha256": plan["toolBinding"]["distSha256"],
        "admittedTotal": screening["admittedCount"],
        "redactedSpanFiles": len(screening["redactedSpanFiles"]),
        "totalWithheldLines": screening["totalWithheldLines"],
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
