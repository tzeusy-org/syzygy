#!/usr/bin/env python3
"""Programmatic withheld-line leak verifier for 0.2.13 span-redacted source files.

Reads the 100 withheld lines across the 7 redacted-span files from the read-only
psf/requests@76dfda3d clone using prepareSource() + the 8 declared policy detectors,
identifies every non-trivial withheld line and every matched detector span, and sweeps
every file under each retained run output (site/, evidence.html, run-record.json, and all
other output/ files) to verify ZERO withheld source lines or matched secret spans leaked.

Never prints or writes raw withheld line texts or matched secret spans (only counts,
1-based line numbers, and SHA-256 digests of checked needles).

Usage:
  python3 -I check_withheld_leaks.py --subject /tmp/pv13-src1 --run-dirs <dir1> [<dir2> ...]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[5]
POLICY_PATH = ROOT / ".syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json"
SUBJECT_COMMIT = "76dfda3dbbe33933fa68700320ad889a3b97aa6a"

TRIVIAL_TOKENS = frozenset({
    "", '"""', "'''", "{", "}", "[", "]", "(", ")", ",", ":", ";",
    "pass", "return", "else:", "try:", "finally:", "break", "continue",
    ">>>", "...", "# ", "#", "return None", "return True", "return False",
})


def sha256_text(s: str) -> str:
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


def load_policy_detectors() -> list[tuple[str, str, Any]]:
    policy = json.loads(POLICY_PATH.read_text(encoding="utf-8"))
    raw = list(policy["detectors"]) + list(policy["publicSourceScope"]["scopeDetectors"]["detectors"])
    out: list[tuple[str, str, Any]] = []
    for d in raw:
        did = d["id"]
        if d["kind"] == "literal-fragment":
            out.append((did, "literal", list(d["values"])))
        else:
            flags = 0
            fstr = d.get("flags") or ""
            if "i" in fstr:
                flags |= re.IGNORECASE
            if "m" in fstr:
                flags |= re.MULTILINE
            if "s" in fstr:
                flags |= re.DOTALL
            out.append((did, "regex", re.compile(d["pattern"], flags)))
    return out


def extract_withheld_spec(subject: Path) -> list[dict[str, Any]]:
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
                f'const tree = await readPinnedTree({json.dumps(str(subject))}, {json.dumps(SUBJECT_COMMIT)});'
                'const prep = prepareSource(tree.files, loaded.screen);'
                'const redacted = prep.excluded.filter(e => e.class === "redacted-span").map(e => ({'
                '  path: e.path, detectors: e.detectors, withheldLines: e.withheldLines ?? []'
                '})).sort((a, b) => a.path.localeCompare(b.path));'
                'process.stdout.write(JSON.stringify(redacted));'
            ),
        ],
        cwd=str(ROOT),
        text=True,
    )
    return json.loads(raw)


def is_trivial_line(stripped: str) -> bool:
    if stripped in TRIVIAL_TOKENS:
        return True
    if len(stripped) < 10:
        return True
    # Skip pure punctuation/comment borders like "---" or "========"
    if not re.search(r"[A-Za-z0-9]", stripped):
        return True
    return False


def build_needles(subject: Path) -> dict[str, Any]:
    spec = extract_withheld_spec(subject)
    detectors = load_policy_detectors()

    total_lines = 0
    direct_match_lines = 0
    non_trivial_needles: list[dict[str, Any]] = []
    matched_span_needles: list[dict[str, Any]] = []
    trivial_skipped: list[dict[str, Any]] = []
    seen_spans: set[str] = set()
    per_file_summary: list[dict[str, Any]] = []

    for entry in spec:
        rel = entry["path"]
        file_lines = (subject / rel).read_text(encoding="utf-8", errors="replace").splitlines()
        wlines = [int(n) for n in entry["withheldLines"]]
        f_non_trivial = 0
        f_trivial = 0
        f_direct = 0

        for ln in wlines:
            total_lines += 1
            raw_line = file_lines[ln - 1]
            stripped = raw_line.strip()

            line_matched = False
            for did, kind, matcher in detectors:
                if kind == "literal":
                    for v in matcher:
                        if v in raw_line:
                            line_matched = True
                            if v not in seen_spans:
                                seen_spans.add(v)
                                matched_span_needles.append({
                                    "file": rel,
                                    "line": ln,
                                    "detector": did,
                                    "needleSha256": sha256_text(v),
                                    "length": len(v),
                                    "_needle": v,
                                })
                else:
                    for m in matcher.finditer(raw_line):
                        span = m.group(0)
                        if span:
                            line_matched = True
                            if span not in seen_spans:
                                seen_spans.add(span)
                                matched_span_needles.append({
                                    "file": rel,
                                    "line": ln,
                                    "detector": did,
                                    "needleSha256": sha256_text(span),
                                    "length": len(span),
                                    "_needle": span,
                                })

            if line_matched:
                direct_match_lines += 1
                f_direct += 1

            if is_trivial_line(stripped):
                f_trivial += 1
                trivial_skipped.append({
                    "file": rel,
                    "line": ln,
                    "length": len(stripped),
                    "directDetectorMatch": line_matched,
                })
            else:
                f_non_trivial += 1
                non_trivial_needles.append({
                    "file": rel,
                    "line": ln,
                    "directDetectorMatch": line_matched,
                    "needleSha256": sha256_text(stripped),
                    "length": len(stripped),
                    "_needle": stripped,
                })

        per_file_summary.append({
            "path": rel,
            "withheldLinesTotal": len(wlines),
            "directDetectorMatchLines": f_direct,
            "nonTrivialLinesChecked": f_non_trivial,
            "trivialLinesSkipped": f_trivial,
        })

    return {
        "redactedSpanFilesCount": len(spec),
        "totalWithheldLines": total_lines,
        "directDetectorMatchLines": direct_match_lines,
        "nonTrivialLinesCheckedCount": len(non_trivial_needles),
        "trivialLinesSkippedCount": len(trivial_skipped),
        "distinctMatchedSecretSpansCount": len(matched_span_needles),
        "perFileSummary": per_file_summary,
        "trivialLinesSkipped": trivial_skipped,
        "_nonTrivialNeedles": non_trivial_needles,
        "_matchedSpanNeedles": matched_span_needles,
    }


def sweep_run_output(out_dir: Path, needles: dict[str, Any]) -> dict[str, Any]:
    site_dir = out_dir / "site"
    evidence_html = site_dir / "evidence.html"
    run_record = out_dir / "run-record.json"

    all_files = sorted(p for p in out_dir.rglob("*") if p.is_file())
    site_files = sorted(p for p in site_dir.rglob("*") if p.is_file()) if site_dir.is_dir() else []

    line_hits: list[dict[str, Any]] = []
    span_hits: list[dict[str, Any]] = []

    for f in all_files:
        rel = f.relative_to(out_dir).as_posix()
        try:
            txt = f.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue
        scope = (
            "evidence.html" if f == evidence_html
            else "run-record.json" if f == run_record
            else "site" if rel.startswith("site/")
            else "other-output"
        )
        for item in needles["_nonTrivialNeedles"]:
            if item["_needle"] in txt:
                line_hits.append({
                    "outputFile": rel,
                    "scope": scope,
                    "sourceFile": item["file"],
                    "sourceLine": item["line"],
                    "directDetectorMatch": item["directDetectorMatch"],
                    "needleSha256": item["needleSha256"],
                })
        for item in needles["_matchedSpanNeedles"]:
            if item["_needle"] in txt:
                span_hits.append({
                    "outputFile": rel,
                    "scope": scope,
                    "sourceFile": item["file"],
                    "sourceLine": item["line"],
                    "detector": item["detector"],
                    "needleSha256": item["needleSha256"],
                })

    return {
        "outputDir": out_dir.relative_to(ROOT).as_posix() if out_dir.is_relative_to(ROOT) else str(out_dir),
        "totalOutputFilesScanned": len(all_files),
        "siteFilesScanned": len(site_files),
        "evidenceHtmlScanned": evidence_html.is_file(),
        "runRecordScanned": run_record.is_file(),
        "nonTrivialWithheldLineHitsCount": len(line_hits),
        "nonTrivialWithheldLineHits": line_hits,
        "matchedSecretSpanHitsCount": len(span_hits),
        "matchedSecretSpanHits": span_hits,
        "clean": (len(line_hits) == 0 and len(span_hits) == 0),
    }


def check_all_runs(subject: Path, run_output_dirs: dict[str, Path]) -> dict[str, Any]:
    needles = build_needles(subject)
    per_run: dict[str, Any] = {}
    all_clean = True
    for label, out_dir in run_output_dirs.items():
        res = sweep_run_output(out_dir, needles)
        per_run[label] = res
        if not res["clean"]:
            all_clean = False
    return {
        "subjectCommit": SUBJECT_COMMIT,
        "redactedSpanFilesCount": needles["redactedSpanFilesCount"],
        "totalWithheldLines": needles["totalWithheldLines"],
        "directDetectorMatchLines": needles["directDetectorMatchLines"],
        "nonTrivialLinesCheckedCount": needles["nonTrivialLinesCheckedCount"],
        "trivialLinesSkippedCount": needles["trivialLinesSkippedCount"],
        "distinctMatchedSecretSpansCount": needles["distinctMatchedSecretSpansCount"],
        "perFileSummary": needles["perFileSummary"],
        "trivialLinesSkipped": needles["trivialLinesSkipped"],
        "runs": per_run,
        "allRunsZeroLeaks": all_clean,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--subject", required=True, type=Path)
    parser.add_argument("--run-dirs", required=True, nargs="+", type=Path)
    args = parser.parse_args()
    mapping = {p.parent.name + "/" + p.name if p.name != "output" else p.parent.parent.name + "/" + p.parent.name: p for p in args.run_dirs}
    report = check_all_runs(args.subject, mapping)
    print(json.dumps(report, indent=2))
    return 0 if report["allRunsZeroLeaks"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
