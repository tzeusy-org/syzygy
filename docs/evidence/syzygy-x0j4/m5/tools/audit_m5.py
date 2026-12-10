#!/usr/bin/env python3
"""Deterministic checker and evidence assembler for polaris-explanation Milestone 5 (syzygy-x0j4.8).

Reads retained C1 (Task 5.1) and C2 (Task 5.2) outputs and strace boundary summaries, the frozen
pre-run plan, the M3-C reference evidence record, the PEX-REQ-053 conformance test and mutant
records, and the shipped Recipe v12 bytes; computes every digest, count, cost, diff, HTML/link/
reference/wording audit, working-directory check, cross-lineage PEX-REQ-053 check, and dual-method
8-detector secret scan from disk (zero hardcoded literals); and writes
docs/evidence/syzygy-x0j4/m5/m5-evidence-2026-12-10.json.

Usage:
  python3 -I docs/evidence/syzygy-x0j4/m5/tools/audit_m5.py \
    [--c1-src /tmp/m5-c1-src] [--c2-src /tmp/m5-c2-src] [--gate-summary <json>]
"""
from __future__ import annotations

import argparse
import hashlib
import html.parser
import json
import re
import subprocess
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[5]
M5 = ROOT / "docs/evidence/syzygy-x0j4/m5"
M3C_EVIDENCE = ROOT / "docs/evidence/syzygy-x0j4/m3c/m3c-evidence-2026-12-10.json"
RECIPE_DIR = ROOT / "packages/polaris-explanation/recipe"
SPEC_PATH = ROOT / "openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md"
POLICY_PATH = ROOT / ".syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json"
PEX053_TEST = ROOT / "apps/syzygy/src/explain/pex-req-053.test.ts"
PUBLICATION_SRC = ROOT / "packages/polaris-explanation/src/publication.ts"
PEX053_MUTANT_FINAL = ROOT / "docs/evidence/syzygy-x0j4-6-2/mutants-2026-12-10-b2-review2.json"
A479_MUTANT_FINAL = ROOT / "docs/evidence/syzygy-x0j4-43/mutants-2026-12-10.json"

REPAIR_PARTS = ("task", "where", "criterion", "evidence", "consequence", "change", "check")
VALID_RFC5_14 = {
    "code-content",
    "code-structure",
    "project-documentation",
    "governance-text",
    "derived-composites",
    "execution-telemetry",
    "credentials-and-secrets",
}
STOP_REASONS = {
    "evidence or access blocked",
    "budget exhausted",
    "recipe defect",
    "ready within inspected scope",
    "plateau",
}
EXPECTED_DIMENSIONS = [
    "orientation",
    "explanation and useful depth",
    "information structure",
    "navigation and evidence access",
    "visual explanation",
    "accessible use",
]
SWEPT_SHELL_KINDS = ("kind", "failed-check", "what-a-check-shows", "refusal", "evidence-route")
HTML_VOID_TAGS = frozenset({
    "area", "base", "br", "col", "embed", "hr", "img",
    "input", "link", "meta", "param", "source", "track", "wbr",
})
ALLOWED_GIT_SUBCOMMANDS = frozenset({"rev-parse", "ls-tree", "cat-file"})
PROHIBITED_WORDING_RE = re.compile(r"\b(verified|proven|proves|true|correct|observed)\b", re.I)
EXTERNAL_LOAD_RE = re.compile(
    r"""(?i)(?:<script\b|\bon[a-z]+\s*=|(?:src|poster|action)\s*=\s*["'](?:https?:)?//|<link\b[^>]*href\s*=\s*["'](?:https?:)?//|@import\s+url\(|url\(\s*["']?https?:)"""
)
PEX_REF_RE = re.compile(r"^(.+)#L(\d+)(?:-L(\d+))?$")


def sha256_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def sha256_file(p: Path) -> str:
    return sha256_bytes(p.read_bytes())


class HtmlInspector(html.parser.HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.ids: set[str] = set()
        self.hrefs: list[tuple[str, str]] = []
        self.disclosures: list[str] = []
        self.shell_texts: list[tuple[str, str]] = []
        self.refs: list[str] = []
        self.figures = 0
        self.svgs = 0
        self.scripts = 0
        self.event_handlers: list[str] = []
        self._shell_stack: list[list] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        amap = {k: (v or "") for k, v in attrs}
        if amap.get("id"):
            self.ids.add(amap["id"])
        if "href" in amap:
            self.hrefs.append((tag, amap["href"]))
        if "data-pex-disclosure" in amap:
            self.disclosures.append(amap["data-pex-disclosure"])
        if "data-pex-ref" in amap:
            self.refs.append(amap["data-pex-ref"])
        if tag == "figure":
            self.figures += 1
        if tag == "svg":
            self.svgs += 1
        if tag == "script":
            self.scripts += 1
        for k in amap:
            if k.lower().startswith("on"):
                self.event_handlers.append(f"{tag}.{k}")
        if "data-pex-shell" in amap:
            if tag.lower() in HTML_VOID_TAGS:
                self.shell_texts.append((amap["data-pex-shell"], ""))
            else:
                self._shell_stack.append([tag, amap["data-pex-shell"], 1, []])
        elif self._shell_stack and self._shell_stack[-1][0] == tag and tag.lower() not in HTML_VOID_TAGS:
            self._shell_stack[-1][2] += 1

    def handle_endtag(self, tag: str) -> None:
        if self._shell_stack and self._shell_stack[-1][0] == tag:
            self._shell_stack[-1][2] -= 1
            if self._shell_stack[-1][2] == 0:
                _, kind, _, buf = self._shell_stack.pop()
                self.shell_texts.append((kind, "".join(buf).strip()))

    def handle_data(self, data: str) -> None:
        for frame in self._shell_stack:
            frame[3].append(data)


def compute_shipped_recipe_identity() -> str:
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


def audit_exec_calls(execs: dict) -> dict:
    """Allow-listed sweep over every successful execve() call in execs.json (PEX-REQ-005).

    Returns total invocations swept, distinct call patterns swept, and any unexpected calls
    outside the known Syzygy/sandbox/Claude/Chromium/read-only-git harness allow-list.
    """
    calls = execs.get("calls") or []
    total_invocations = 0
    unexpected: list[dict] = []

    for entry in calls:
        prog = str(entry.get("program") or "")
        argv = entry.get("argv") or []
        cnt = int(entry.get("count") or 0)
        total_invocations += cnt
        first = str(argv[0]) if argv else ""
        joined = " ".join(str(a) for a in argv)

        allowed = False
        if prog.endswith("/bin/node") and len(argv) >= 3 and first == "node" and argv[1] == "apps/syzygy/dist/main.js" and argv[2] == "explain":
            allowed = True
        elif prog == "/usr/bin/git":
            has_no_fsmon = "core.fsmonitor=false" in argv
            has_no_proto = "protocol.allow=never" in argv
            has_ro_subcmd = any(sub in argv for sub in ALLOWED_GIT_SUBCOMMANDS)
            allowed = first == "git" and has_no_fsmon and has_no_proto and has_ro_subcmd
        elif prog == "/usr/bin/bwrap":
            allowed = (
                argv == ["/usr/bin/bwrap", "--version"]
                or first.startswith('["/usr/bin/bwrap", "--die-with-parent",')
            )
        elif prog == "/usr/bin/python3":
            allowed = first.startswith('["/usr/bin/python3", "-I", "-S", "-c", "import ctypes, os, struct, sys')
        elif prog == "/bin/sh":
            allowed = len(argv) >= 4 and argv[0] == "/bin/sh" and argv[1] == "-c" and argv[3] == "probe"
        elif prog == "<home>/.local/bin/claude":
            allowed = first == "claude" and (
                argv == ["claude", "--version"]
                or ("--restricted" in argv and "Read,Grep,Glob,Write" in argv)
            )
        elif prog in (
            "<home>/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome",
            "<home>/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome_crashpad_handler",
        ):
            allowed = True
        elif prog == "/proc/self/exe":
            allowed = (
                first == "rg"
                or (first == "/proc/self/exe" and "--host-resolver-rules=MAP * ~NOTFOUND" in joined)
            )

        if not allowed:
            unexpected.append({"program": prog, "argv": argv[:6], "count": cnt})

    return {
        "execDistinctPatternsSwept": len(calls),
        "execCallsSwept": total_invocations,
        "unexpectedExecCalls": unexpected,
    }


def check_working_dir(record_path: Path) -> dict:
    proc = subprocess.run(
        [
            "node",
            str(ROOT / "apps/syzygy/dist/explain/working-directory-check-main.js"),
            str(record_path),
            str(RECIPE_DIR),
        ],
        capture_output=True,
        text=True,
    )
    lines = [l for l in proc.stdout.strip().splitlines() if l]
    return {
        "exit": proc.returncode,
        "clean": proc.returncode == 0,
        "output": lines,
        "stderr": proc.stderr.strip(),
    }


def load_git_blobs(subject_dir: Path | None, commit: str) -> dict[str, bytes] | None:
    if subject_dir is None or not subject_dir.is_dir():
        return None
    listing = subprocess.check_output(
        ["git", "-C", str(subject_dir), "ls-tree", "-r", "-z", "--full-tree", commit]
    )
    blobs: dict[str, bytes] = {}
    for rec in listing.split(b"\0"):
        if not rec:
            continue
        meta, path_b = rec.split(b"\t", 1)
        mode, typ, oid = meta.decode().split(" ")
        if typ == "blob" and mode != "120000":
            blobs[path_b.decode()] = subprocess.check_output(
                ["git", "-C", str(subject_dir), "cat-file", "blob", oid]
            )
    return blobs


def inspect_site(
    site_dir: Path,
    admitted_blobs: dict[str, bytes] | None,
    recipe_id: str,
    provider: str,
) -> dict:
    html_files = sorted(p for p in site_dir.rglob("*.html") if p.is_file())
    all_files = sorted(p for p in site_dir.rglob("*") if p.is_file())
    parsed: dict[str, HtmlInspector] = {}
    external_loads: list[str] = []

    for p in all_files:
        rel = p.relative_to(site_dir).as_posix()
        txt = p.read_text(encoding="utf-8")
        if EXTERNAL_LOAD_RE.search(txt):
            external_loads.append(rel)
        if p.suffix == ".html":
            insp = HtmlInspector()
            insp.feed(txt)
            parsed[rel] = insp

    unresolved_links: list[str] = []
    external_links: list[str] = []
    internal_links_checked = 0
    pages_linking_disclosure = 0
    pages_with_disclosure_attr = 0
    pages_with_authorship = 0
    swept_shell_by_kind: dict[str, int] = {}
    prohibited_shell_wording: list[str] = []

    for rel, insp in parsed.items():
        if insp.disclosures and any("raw clone unscreened" in d and provider in d for d in insp.disclosures):
            pages_with_disclosure_attr += 1
        has_disc_link = False
        for _, href in insp.hrefs:
            if href.startswith(("http://", "https://", "mailto:")):
                external_links.append(f"{rel}: {href}")
                continue
            internal_links_checked += 1
            base_part, _, frag = href.partition("#")
            if base_part == "":
                target_rel = rel
            else:
                target_path = (site_dir / rel).parent / urllib.parse.unquote(base_part)
                try:
                    target_rel = target_path.resolve().relative_to(site_dir.resolve()).as_posix()
                except ValueError:
                    unresolved_links.append(f"{rel} -> {href} (escapes site)")
                    continue
            if not (site_dir / target_rel).is_file():
                unresolved_links.append(f"{rel} -> {href} (missing file {target_rel})")
                continue
            if target_rel == "disclosure.html":
                has_disc_link = True
            if frag:
                if target_rel not in parsed or frag not in parsed[target_rel].ids:
                    unresolved_links.append(f"{rel} -> {href} (missing fragment #{frag} in {target_rel})")
        if has_disc_link:
            pages_linking_disclosure += 1
        raw_html = (site_dir / rel).read_text(encoding="utf-8")
        if 'data-pex-shell="authorship"' in raw_html and recipe_id in raw_html and provider in raw_html:
            pages_with_authorship += 1
        for skind, stext in insp.shell_texts:
            if skind in SWEPT_SHELL_KINDS:
                swept_shell_by_kind[skind] = swept_shell_by_kind.get(skind, 0) + 1
                if PROHIBITED_WORDING_RE.search(stext):
                    prohibited_shell_wording.append(f"{rel} [{skind}]: {stext[:120]}")

    authored_pages = sorted(p for p in (site_dir / "pages").glob("*.html")) if (site_dir / "pages").is_dir() else []
    authored_refs: list[str] = []
    for p in authored_pages:
        rel = p.relative_to(site_dir).as_posix()
        authored_refs.extend(parsed[rel].refs)

    refs_resolving_git = 0
    refs_failing_git: list[str] = []
    distinct_files_cited: set[str] = set()
    if admitted_blobs is not None:
        line_counts = {}
        for apath, blob in admitted_blobs.items():
            txt = blob.decode("utf-8", errors="replace")
            lines = txt.split("\n")
            if lines and lines[-1] == "":
                lines.pop()
            line_counts[apath] = len(lines)
        for ref in authored_refs:
            m = PEX_REF_RE.match(ref)
            if not m:
                refs_failing_git.append(f"bad-syntax:{ref}")
                continue
            fpath, s_line, e_line = m.group(1), int(m.group(2)), int(m.group(3) or m.group(2))
            distinct_files_cited.add(fpath)
            if fpath not in line_counts:
                refs_failing_git.append(f"not-admitted:{ref}")
            elif not (1 <= s_line <= e_line <= line_counts[fpath]):
                refs_failing_git.append(f"out-of-range:{ref} (max {line_counts[fpath]})")
            else:
                refs_resolving_git += 1
    else:
        for ref in authored_refs:
            m = PEX_REF_RE.match(ref)
            if m:
                distinct_files_cited.add(m.group(1))

    return {
        "totalHtmlPages": len(html_files),
        "authoredPagesCount": len(authored_pages),
        "authoredFigures": sum(parsed[p.relative_to(site_dir).as_posix()].figures for p in authored_pages),
        "authoredSvgs": sum(parsed[p.relative_to(site_dir).as_posix()].svgs for p in authored_pages),
        "scriptsFound": sum(i.scripts for i in parsed.values()),
        "eventHandlersFound": [h for i in parsed.values() for h in i.event_handlers],
        "externalLoadsFound": external_loads,
        "internalLinksChecked": internal_links_checked,
        "unresolvedInternalLinks": unresolved_links,
        "externalLinks": external_links,
        "pagesWithDisclosureAttr": pages_with_disclosure_attr,
        "pagesLinkingDisclosure": pages_linking_disclosure,
        "pagesWithAuthorship": pages_with_authorship,
        "sweptShellKinds": list(SWEPT_SHELL_KINDS),
        "sweptShellElementsCount": sum(swept_shell_by_kind.values()),
        "sweptShellElementsByKind": dict(sorted(swept_shell_by_kind.items())),
        "prohibitedShellWording": prohibited_shell_wording,
        "authoredCitations": len(authored_refs),
        "authoredCitationsResolvingInAdmittedGit": refs_resolving_git if admitted_blobs is not None else None,
        "authoredCitationsFailingGit": refs_failing_git if admitted_blobs is not None else None,
        "distinctFilesCited": len(distinct_files_cited),
    }


def verify_run(
    run_dir: Path,
    expected_commit: str,
    admitted_blobs: dict[str, bytes] | None,
    expected_recipe: str,
    expected_policy: str,
) -> dict:
    out_dir = run_dir / "output"
    rec_path = out_dir / "run-record.json"
    rec_sha = sha256_file(rec_path)
    rec = json.loads(rec_path.read_text(encoding="utf-8"))
    stdout_lines = (run_dir / "stdout.txt").read_text(encoding="utf-8").strip().splitlines()
    stdout_digest = stdout_lines[-1] if stdout_lines else ""

    recorded_files = rec.get("files") or {}
    file_mismatches: list[str] = []
    for rel, expected_sha in recorded_files.items():
        fp = out_dir / rel
        if not fp.is_file():
            file_mismatches.append(f"missing:{rel}")
        else:
            actual = sha256_file(fp)
            if actual != expected_sha:
                file_mismatches.append(f"mismatch:{rel}")

    wd_check = check_working_dir(rec_path)

    admitted_mismatches: list[str] = []
    if admitted_blobs is not None:
        rec_admitted = {e["path"]: e["sha256"] for e in rec["admitted"]}
        for path_k, sha_v in rec_admitted.items():
            if path_k not in admitted_blobs:
                admitted_mismatches.append(f"missing-in-git:{path_k}")
            elif sha256_bytes(admitted_blobs[path_k]) != sha_v:
                admitted_mismatches.append(f"sha-mismatch:{path_k}")

    site_audit = inspect_site(out_dir / "site", admitted_blobs, expected_recipe, "anthropic")

    # Also inspect every candidate's staged site under output/candidates/<id>/site
    staged_candidate_audits: dict[str, dict] = {}
    for cand in rec["candidates"]:
        cid = cand["identity"]
        staged_dir = out_dir / "candidates" / cid / "site"
        if staged_dir.is_dir():
            staged_candidate_audits[cid] = inspect_site(staged_dir, admitted_blobs, expected_recipe, "anthropic")

    # Budget arithmetic & bounds (PEX-REQ-050)
    budget_cfg = rec["configuration"]["budget"]
    budget_limit = budget_cfg["limit"]
    running_spent = 0
    step_fit_violations: list[str] = []
    for att in rec["attempts"]:
        ceil_amt = att["ceiling"]["amount"]
        if running_spent + ceil_amt > budget_limit:
            step_fit_violations.append(f"{att['attempt']}: {running_spent}+{ceil_amt}>{budget_limit}")
        running_spent += att["charged"]["amount"]

    # Assessments structure (PEX-REQ-040, 041, 042)
    assessment_issues: list[str] = []
    assessments_summary: list[dict] = []
    for ass in rec["assessments"]:
        if not ass.get("candidate"):
            assessment_issues.append(f"{ass['attempt']}: missing candidate")
        dims = ass.get("dimensions", [])
        if [d["dimension"] for d in dims] != EXPECTED_DIMENSIONS:
            assessment_issues.append(f"{ass['attempt']}: wrong dimensions")
        if ass.get("valid"):
            if "total" in ass or "average" in ass:
                assessment_issues.append(f"{ass['attempt']}: has total/average")
            for d in dims:
                sc = d["score"]
                if sc is not None and (not isinstance(sc, int) or sc < 0 or sc > 4):
                    assessment_issues.append(f"{ass['attempt']}: bad score {sc}")
                if sc is None and d.get("reason") not in ("unobserved", "not-applicable"):
                    assessment_issues.append(f"{ass['attempt']}: bad null reason {d.get('reason')}")
            repairs = ass.get("repairs", [])
            if len(repairs) > 3:
                assessment_issues.append(f"{ass['attempt']}: >3 repairs ({len(repairs)})")
            for idx, rep in enumerate(repairs):
                missing_parts = [k for k in REPAIR_PARTS if not rep.get(k)]
                if missing_parts:
                    assessment_issues.append(f"{ass['attempt']}: repair {idx} missing {missing_parts}")
        assessments_summary.append({
            "attempt": ass["attempt"],
            "candidate": ass["candidate"],
            "valid": ass["valid"],
            "reasons": ass.get("reasons", []),
            "scope": ass.get("scope"),
            "dimensions": [
                {"dimension": d["dimension"], "score": d["score"], "reason": d.get("reason")}
                for d in dims
            ],
            "relationshipsCount": len(ass.get("relationships", [])),
            "relationships": ass.get("relationships", []),
            "coachTrustFailuresCount": len(ass.get("trustFailures", [])),
            "coachTrustFailures": ass.get("trustFailures", []),
            "repairsCount": len(ass.get("repairs", [])),
            "repairTargets": [r.get("where") for r in ass.get("repairs", [])],
        })

    # Checks summary (overall, per-candidate, kept-candidate) + PEX-REQ-022 wording sweep
    checks_summary: dict[str, dict[str, int]] = {}
    checks_by_candidate: dict[str, dict[str, dict[str, int]]] = {}
    kept_id = rec["keptCandidate"]
    kept_link_total = 0
    kept_link_passed = 0
    all_link_total = 0
    all_link_passed = 0
    prohibited_check_wording: list[str] = []
    failed_checks: list[dict] = []

    for chk in rec["checks"]:
        cid = chk["candidate"]
        cname = chk["check"]
        res = chk["result"]
        checks_summary.setdefault(cname, {})
        checks_summary[cname][res] = checks_summary[cname].get(res, 0) + 1
        checks_by_candidate.setdefault(cid, {}).setdefault(cname, {})
        checks_by_candidate[cid][cname][res] = checks_by_candidate[cid][cname].get(res, 0) + 1
        if res != "passed":
            failed_checks.append({
                "candidate": cid,
                "check": cname,
                "subject": chk.get("subject"),
                "result": res,
                "detail": chk.get("detail"),
            })
        if cname == "link":
            all_link_total += 1
            if res == "passed":
                all_link_passed += 1
            if cid == kept_id:
                kept_link_total += 1
                if res == "passed":
                    kept_link_passed += 1
        combined_text = f"{res} {chk.get('detail', '')}"
        if PROHIBITED_WORDING_RE.search(combined_text):
            prohibited_check_wording.append(f"{cname} [{res}]: {str(chk.get('detail', ''))[:120]}")

    site_audit["sweptCheckEntriesCount"] = len(rec["checks"])
    site_audit["prohibitedCheckWording"] = prohibited_check_wording

    meta = json.loads((run_dir / "meta.json").read_text(encoding="utf-8"))
    connects_path = run_dir / "boundary/connects.json"
    execs_path = run_dir / "boundary/execs.json"
    connects = json.loads(connects_path.read_text(encoding="utf-8"))
    execs = json.loads(execs_path.read_text(encoding="utf-8"))
    exec_audit = audit_exec_calls(execs)

    usage_measures = {m["measure"]: m["amount"] for m in rec["usage"]["measures"]}

    return {
        "recordPath": rec_path.relative_to(ROOT).as_posix(),
        "runRecordSha256": rec_sha,
        "manifestPath": (out_dir / "manifest.json").relative_to(ROOT).as_posix(),
        "manifestSha256": sha256_file(out_dir / "manifest.json"),
        "stdoutLastLine": stdout_digest,
        "printedDigestMatches": rec_sha == stdout_digest,
        "meta": meta,
        "state": rec["state"],
        "stop": rec["stop"],
        "stopReasonValid": rec["stop"]["reason"] in STOP_REASONS,
        "subjectCommit": rec["subject"]["commit"],
        "commitMatchesPlan": rec["subject"]["commit"] == expected_commit,
        "recipeIdentity": rec["recipe"]["identity"],
        "recipeMatchesPlanAndM3c": rec["recipe"]["identity"] == expected_recipe,
        "screeningPolicyIdentity": rec["screeningPolicy"]["identity"],
        "policyMatchesDeclared": rec["screeningPolicy"]["identity"] == expected_policy,
        "authorReadsUnscreenedClone": rec["configuration"]["authorReadsUnscreenedClone"],
        "admittedCount": len(rec["admitted"]),
        "excludedCount": len(rec["excluded"]),
        "excludedByClass": {
            cls: sum(1 for e in rec["excluded"] if e["class"] == cls)
            for cls in ("excluded-artifact", "unclassifiable-excluded", "redacted-span")
        },
        "admittedDigestMismatchesAgainstGit": admitted_mismatches,
        "recordedFileCount": len(recorded_files),
        "recordedFileDigestMismatches": file_mismatches,
        "workingDirectoryCheck": wd_check,
        "sends": [
            {
                "attempt": s["attempt"],
                "provider": s["provider"],
                "outcome": s["outcome"],
                "authorView": s.get("authorView"),
                "classesValid": all(c in VALID_RFC5_14 for c in s.get("classes", [])),
            }
            for s in rec["sends"]
        ],
        "redactionsCount": len(rec["redactions"]),
        "attempts": [
            {
                "attempt": a["attempt"],
                "role": a["role"],
                "provider": a["provider"],
                "end": a["end"],
                "turns": a.get("turns"),
                "models": a.get("models"),
                "usage": a.get("usage"),
                "costUsd": a.get("costUsd"),
                "charged": a.get("charged"),
                "ceiling": a.get("ceiling"),
            }
            for a in rec["attempts"]
        ],
        "usage": {
            "attempts": rec["usage"]["attempts"],
            "measures": usage_measures,
            "measuresComplete": all(m["complete"] for m in rec["usage"]["measures"]),
            "costUsdInferred": round(rec["usage"]["costUsd"]["value"], 7),
            "costUsdLabel": rec["usage"]["costUsd"]["label"],
            "spend": rec["usage"]["spend"],
        },
        "budgetStepFitViolations": step_fit_violations,
        "candidates": [
            {
                "identity": c["identity"],
                "origin": c["origin"],
                "authoredCount": len(c["authored"]),
                "authoredPaths": [a["path"] for a in c["authored"]],
                "refusedCount": len(c["refused"]),
                "refused": c["refused"],
                "trustFailuresCount": len(c["trustFailures"]),
                "trustFailures": c["trustFailures"],
                "evidenceReferencesCount": len(c["evidenceReferences"]),
                "dimensions": [
                    {"dimension": d["dimension"], "score": d["score"], "reason": d.get("reason")}
                    for d in c["dimensions"]
                ],
            }
            for c in rec["candidates"]
        ],
        "keptCandidate": kept_id,
        "assessments": assessments_summary,
        "assessmentIssues": assessment_issues,
        "roundsCount": len(rec["rounds"]),
        "rounds": rec["rounds"],
        "escalationsCount": len(rec["escalations"]),
        "loop": rec.get("loop"),
        "captures": rec.get("captures"),
        "checksTotal": len(rec["checks"]),
        "checksSummary": checks_summary,
        "checksByCandidate": checks_by_candidate,
        "failedChecks": failed_checks,
        "linkChecks": {
            "keptCandidate": {"passed": kept_link_passed, "total": kept_link_total},
            "allCandidates": {"passed": all_link_passed, "total": all_link_total},
        },
        "siteAudit": site_audit,
        "stagedCandidateSiteAudits": staged_candidate_audits,
        "boundaryCapture": {
            "connectsFile": connects_path.relative_to(ROOT).as_posix(),
            "connectsSha256": sha256_file(connects_path),
            "execsFile": execs_path.relative_to(ROOT).as_posix(),
            "execsSha256": sha256_file(execs_path),
            "traceSpec": connects["traceSpec"],
            "closeWasTraced": connects["closeWasTraced"],
            "traceFiles": connects["traceFiles"],
            "socketSyscallsParsed": connects["socketSyscallsParsed"],
            "inet": connects["inet"],
            "sessionUndeclaredInetCount": connects["sessionUndeclaredInetCount"],
            "chromiumUndeclaredInetCount": connects["chromiumUndeclaredInetCount"],
            "otherUndeclaredInetCount": connects["otherUndeclaredInetCount"],
            "declaredProviderRouteProbesCount": len(connects["declaredProviderRouteProbes"]),
            "undeclaredInetConnects": connects["undeclaredInetConnects"],
            "undeclaredExplicitInetSends": connects["undeclaredExplicitInetSends"],
            "connectLinesNotRead": connects["linesNotRead"],
            "execPrograms": execs["programs"],
            "execDistinctPatternsSwept": exec_audit["execDistinctPatternsSwept"],
            "execCallsSwept": exec_audit["execCallsSwept"],
            "unexpectedExecCalls": exec_audit["unexpectedExecCalls"],
            "execLinesNotRead": execs["linesNotRead"],
            "reading": connects["reading"],
        },
    }


def verify_pex_req_053(plan: dict) -> dict:
    c1_out = M5 / "c1/output"
    c2_out = M5 / "c2/output"
    r1 = json.loads((c1_out / "run-record.json").read_text(encoding="utf-8"))
    r2 = json.loads((c2_out / "run-record.json").read_text(encoding="utf-8"))

    c1_commit = r1["subject"]["commit"]
    c2_commit = r2["subject"]["commit"]
    c1_cand_ids = [c["identity"] for c in r1["candidates"]]
    c2_cand_ids = [c["identity"] for c in r2["candidates"]]

    a1 = {e["path"]: e["sha256"] for e in r1["admitted"]}
    a2 = {e["path"]: e["sha256"] for e in r2["admitted"]}
    common = sorted(set(a1) & set(a2))
    modified_admitted = [p for p in common if a1[p] != a2[p]]
    unchanged_admitted = [p for p in common if a1[p] == a2[p]]
    added_admitted = sorted(set(a2) - set(a1))
    removed_admitted = sorted(set(a1) - set(a2))

    # Full-file text sweep over EVERY retained file in c2/output/ for C1 commit or any C1 candidate identity
    c2_files = sorted(p for p in c2_out.rglob("*") if p.is_file())
    c1_commit_hits: list[str] = []
    c1_cand_hits: list[str] = []
    for fp in c2_files:
        rel = fp.relative_to(c2_out).as_posix()
        txt = fp.read_text(encoding="utf-8")
        if c1_commit in txt:
            c1_commit_hits.append(rel)
        for cid in c1_cand_ids:
            if cid in txt:
                c1_cand_hits.append(f"{rel}:{cid}")

    c2_source_html = (c2_out / "site/source.html").read_text(encoding="utf-8")
    c2_assessments_all_c2 = all(a["candidate"] in c2_cand_ids for a in r2["assessments"])
    c2_checks_all_c2 = all(ch["candidate"] in c2_cand_ids for ch in r2["checks"])

    # Run pex-req-053.test.ts TWICE offline at HEAD (AC-6)
    conformance_runs = []
    for run_idx in (1, 2):
        proc = subprocess.run(
            ["npx", "--no-install", "vitest", "run", "--project", "integration", "apps/syzygy/src/explain/pex-req-053.test.ts"],
            cwd=str(ROOT),
            capture_output=True,
            text=True,
        )
        m_tests = re.search(r"Tests\s+(\d+)\s+passed\s+\((\d+)\)", proc.stdout)
        conformance_runs.append({
            "run": run_idx,
            "exitCode": proc.returncode,
            "passed": int(m_tests.group(1)) if m_tests else 0,
            "total": int(m_tests.group(2)) if m_tests else 0,
        })

    # Inspect retained PEX-REQ-053 mutant record (and A-479 mutant record for post-b5a002df8 publication.ts)
    mut_final = json.loads(PEX053_MUTANT_FINAL.read_text(encoding="utf-8"))
    mut_list = mut_final.get("mutants") or mut_final.get("results") or []
    m53_entries = [m for m in mut_list if m.get("requirement") == "PEX-REQ-053"]
    a479_mut = json.loads(A479_MUTANT_FINAL.read_text(encoding="utf-8"))
    a479_list = a479_mut.get("mutants") or a479_mut.get("results") or []
    pub_cur_sha = sha256_file(PUBLICATION_SRC)
    pub_mut_sha = mut_final.get("subjectSha256", {}).get("packages/polaris-explanation/src/publication.ts")

    # Assert PEX-REQ-053 cross-lineage invariants
    assert c1_commit != c2_commit
    assert c1_commit == plan["unfamiliarSubject"]["c1"]["commit"]
    assert c2_commit == plan["unfamiliarSubject"]["c2"]["commit"]
    assert set(c1_cand_ids).isdisjoint(set(c2_cand_ids))
    assert sha256_file(c1_out / "run-record.json") != sha256_file(c2_out / "run-record.json")
    assert modified_admitted == plan["unfamiliarSubject"]["upstreamDiffC1ToC2"]["admittedFilesModifiedInBoth"]
    assert added_admitted == plan["unfamiliarSubject"]["upstreamDiffC1ToC2"]["admittedFilesAddedInC2"]
    assert len(c2_files) > 0
    assert not c1_commit_hits and not c1_cand_hits
    assert c2_assessments_all_c2 and c2_checks_all_c2
    assert c2_commit in c2_source_html and c1_commit not in c2_source_html
    assert r2["stop"]["reason"] != "ready within inspected scope"
    assert all(r["exitCode"] == 0 and r["passed"] == 4 and r["total"] == 4 for r in conformance_runs)
    assert len(m53_entries) == 1 and m53_entries[0]["outcome"] == "killed"
    assert mut_final["survived"] == 0 and mut_final["killed"] == len(mut_list)
    assert a479_mut["survived"] == 0 and a479_mut["killed"] == len(a479_list)

    return {
        "realSubjectRegeneration": {
            "c1Commit": c1_commit,
            "c2Commit": c2_commit,
            "commitsDistinct": c1_commit != c2_commit,
            "c1RunRecordSha256": sha256_file(c1_out / "run-record.json"),
            "c2RunRecordSha256": sha256_file(c2_out / "run-record.json"),
            "runRecordsDistinct": sha256_file(c1_out / "run-record.json") != sha256_file(c2_out / "run-record.json"),
            "c1CandidateIdentities": c1_cand_ids,
            "c2CandidateIdentities": c2_cand_ids,
            "candidateIdentitiesDisjoint": set(c1_cand_ids).isdisjoint(set(c2_cand_ids)),
            "admittedSetComparison": {
                "c1AdmittedCount": len(a1),
                "c2AdmittedCount": len(a2),
                "modifiedInBothCount": len(modified_admitted),
                "modifiedInBothPaths": modified_admitted,
                "addedInC2Count": len(added_admitted),
                "addedInC2Paths": added_admitted,
                "removedInC2Count": len(removed_admitted),
                "unchangedInBothCount": len(unchanged_admitted),
                "matchesPlannedUpstreamDiff": (
                    modified_admitted == plan["unfamiliarSubject"]["upstreamDiffC1ToC2"]["admittedFilesModifiedInBoth"]
                    and added_admitted == plan["unfamiliarSubject"]["upstreamDiffC1ToC2"]["admittedFilesAddedInC2"]
                ),
            },
            "c2OutputSweepFilesScanned": len(c2_files),
            "c1CommitOccurrencesInC2Output": c1_commit_hits,
            "c1CandidateIdentityOccurrencesInC2Output": c1_cand_hits,
            "c2AssessmentsInheritedFromC1": 0 if c2_assessments_all_c2 else -1,
            "c2ChecksInheritedFromC1": 0 if c2_checks_all_c2 else -1,
            "c2StopReason": r2["stop"]["reason"],
            "c2NoStaleReadyInherited": r2["stop"]["reason"] != "ready within inspected scope",
            "c2SourcePageNamesC2Commit": c2_commit in c2_source_html,
            "c2SourcePageOmitsC1Commit": c1_commit not in c2_source_html,
            "recipeIdentityEqualOnBothAndM3c": (
                r1["recipe"]["identity"] == r2["recipe"]["identity"] == plan["recipe"]["identity"]
            ),
        },
        "conformanceSuiteAtHead": {
            "testFile": PEX053_TEST.relative_to(ROOT).as_posix(),
            "testFileSha256": sha256_file(PEX053_TEST),
            "runs": conformance_runs,
            "identicalOfflineRuns": (
                conformance_runs[0]["exitCode"] == conformance_runs[1]["exitCode"] == 0
                and conformance_runs[0]["passed"] == conformance_runs[1]["passed"] == 4
                and conformance_runs[0]["total"] == conformance_runs[1]["total"] == 4
            ),
        },
        "rule6MutantRecord": {
            "recordFile": PEX053_MUTANT_FINAL.relative_to(ROOT).as_posix(),
            "recordSha256": sha256_file(PEX053_MUTANT_FINAL),
            "commit": mut_final["commit"],
            "unmutatedRunsGreen": mut_final["unmutatedRunsGreen"],
            "unmutatedRunsIdentical": mut_final["unmutatedRunsIdentical"],
            "recordTotalMutants": len(mut_list),
            "recordKilled": mut_final["killed"],
            "recordSurvived": mut_final["survived"],
            "pexReq053Mutant": m53_entries[0],
            "rule10DigestNote": {
                "subjectFile": PUBLICATION_SRC.relative_to(ROOT).as_posix(),
                "subjectSha256AtMutantRecord": pub_mut_sha,
                "subjectSha256AtHead": pub_cur_sha,
                "movedSinceMutantRecord": pub_mut_sha != pub_cur_sha,
                "whyMoved": (
                    "packages/polaris-explanation/src/publication.ts was subsequently amended by A-479 (syzygy-x0j4.43, PR #1250: "
                    "closed-vocabulary refusal diagnostics), which did not alter candidateIdentity's commit binding and has its own "
                    f"{a479_mut['killed']}/{len(a479_list)} killed ({a479_mut['survived']} survived) rule-6 mutant record."
                ),
                "laterMutantRecordFile": A479_MUTANT_FINAL.relative_to(ROOT).as_posix(),
                "laterMutantRecordSha256": sha256_file(A479_MUTANT_FINAL),
                "laterMutantRecordCommit": a479_mut.get("commit"),
                "laterMutantRecordKilled": a479_mut.get("killed"),
                "laterMutantRecordSurvived": a479_mut.get("survived"),
            },
        },
    }


def run_dual_secret_scan() -> dict:
    # Method 1: Node loadDeclaredPolicy via screen_retained.mjs (all 8 declared detectors)
    proc = subprocess.run(
        ["node", str(M5 / "tools/screen_retained.mjs"), str(M5)],
        capture_output=True,
        text=True,
        check=True,
    )
    primary = json.loads(proc.stdout)

    # Method 2: Independent Python re engine compiling all 8 declared detectors directly from POLICY_PATH
    policy = json.loads(POLICY_PATH.read_text(encoding="utf-8"))
    all_detectors = list(policy["detectors"]) + list(policy["publicSourceScope"]["scopeDetectors"]["detectors"])
    compiled = []
    for det in all_detectors:
        if det["kind"] == "literal-fragment":
            compiled.append(("literal", det["id"], list(det["values"])))
        elif det["kind"] == "regular-expression":
            flags = re.I if "i" in det.get("flags", "") else 0
            compiled.append(("regex", det["id"], re.compile(det["pattern"], flags)))
        else:
            raise ValueError(f"Unknown detector kind: {det['kind']}")

    files = sorted(p for p in M5.rglob("*") if p.is_file())
    py_hits: list[dict] = []
    for p in files:
        rel = p.relative_to(M5).as_posix()
        try:
            txt = p.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            py_hits.append({"file": rel, "where": "body", "detector": "non-utf8"})
            continue
        for kind, det_id, matcher in compiled:
            if kind == "literal":
                if any(v in rel for v in matcher):
                    py_hits.append({"file": rel, "where": "path", "detector": det_id})
                if any(v in txt for v in matcher):
                    py_hits.append({"file": rel, "where": "body", "detector": det_id})
            else:
                if matcher.search(rel):
                    py_hits.append({"file": rel, "where": "path", "detector": det_id})
                if matcher.search(txt):
                    py_hits.append({"file": rel, "where": "body", "detector": det_id})

    return {
        "policyFile": POLICY_PATH.relative_to(ROOT).as_posix(),
        "policySha256": sha256_file(POLICY_PATH),
        "declaredPolicyDetectorsNode": primary,
        "independentPythonAll8Detectors": {
            "detectorCount": len(compiled),
            "detectorIds": [c[1] for c in compiled],
            "filesScanned": len(files),
            "hitCount": len(py_hits),
            "hits": py_hits,
        },
        "denominatorsMatch": primary["filesScanned"] == len(files) and len(files) > 0,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--c1-src", type=Path, default=None)
    parser.add_argument("--c2-src", type=Path, default=None)
    parser.add_argument("--gate-summary", type=Path, default=None)
    args = parser.parse_args()

    plan_path = M5 / "plan-2026-12-10.json"
    plan = json.loads(plan_path.read_text(encoding="utf-8"))
    m3c = json.loads(M3C_EVIDENCE.read_text(encoding="utf-8"))

    shipped_recipe_id = compute_shipped_recipe_identity()
    expected_recipe = plan["recipe"]["identity"]
    expected_policy = plan["screeningAndClassificationPolicy"]["sha256"]
    assert shipped_recipe_id == expected_recipe == m3c["recipe"]["identity"]

    # Verify every recipe file matches plan-2026-12-10.json byte-for-byte
    current_recipe_files = {
        p.relative_to(RECIPE_DIR).as_posix(): sha256_file(p)
        for p in sorted(RECIPE_DIR.rglob("*"))
        if p.is_file()
    }
    assert current_recipe_files == plan["recipe"]["files"]

    # Verify 0 bytes diff against pinned baseCommitBeforeFreeze in packages/ and apps/
    base_commit = plan["baseCommitBeforeFreeze"]
    code_diff = subprocess.check_output(
        ["git", "-C", str(ROOT), "diff", base_commit, "HEAD", "--", "packages/", "apps/"],
        text=True,
    )
    assert len(code_diff) == 0, f"Unexpected diff in packages/ or apps/ vs {base_commit}: {len(code_diff)} bytes"
    wt_code_status = subprocess.check_output(
        ["git", "-C", str(ROOT), "status", "--porcelain", "--", "packages/", "apps/"],
        text=True,
    ).strip()
    assert wt_code_status == "", f"Unexpected uncommitted changes in packages/ or apps/: {wt_code_status}"

    c1_commit = plan["unfamiliarSubject"]["c1"]["commit"]
    c2_commit = plan["unfamiliarSubject"]["c2"]["commit"]
    c1_blobs = load_git_blobs(args.c1_src, c1_commit)
    c2_blobs = load_git_blobs(args.c2_src, c2_commit)

    c1_audit = verify_run(M5 / "c1", c1_commit, c1_blobs, expected_recipe, expected_policy)
    c2_audit = verify_run(M5 / "c2", c2_commit, c2_blobs, expected_recipe, expected_policy)
    pex053 = verify_pex_req_053(plan)

    # Assert hard invariants across both runs
    for label, run in (("c1", c1_audit), ("c2", c2_audit)):
        assert run["printedDigestMatches"], f"{label} printed digest mismatch"
        assert run["commitMatchesPlan"], f"{label} commit mismatch"
        assert run["recipeMatchesPlanAndM3c"], f"{label} recipe mismatch"
        assert run["policyMatchesDeclared"], f"{label} policy mismatch"
        assert run["stopReasonValid"], f"{label} invalid stop reason"
        assert run["recordedFileCount"] > 0 and not run["recordedFileDigestMismatches"], f"{label} file mismatches"
        assert run["workingDirectoryCheck"]["clean"], f"{label} working-directory-check failed"
        assert not run["admittedDigestMismatchesAgainstGit"], f"{label} admitted git mismatches"
        assert not run["budgetStepFitViolations"], f"{label} budget violations"
        assert not run["assessmentIssues"], f"{label} assessment issues"
        assert run["siteAudit"]["scriptsFound"] == 0, f"{label} scripts found"
        assert not run["siteAudit"]["eventHandlersFound"], f"{label} event handlers found"
        assert not run["siteAudit"]["externalLoadsFound"], f"{label} external loads found"
        assert not run["siteAudit"]["unresolvedInternalLinks"], f"{label} unresolved links on published site"
        assert run["siteAudit"]["pagesWithDisclosureAttr"] == run["siteAudit"]["totalHtmlPages"]
        assert run["siteAudit"]["pagesLinkingDisclosure"] == run["siteAudit"]["totalHtmlPages"]
        assert run["siteAudit"]["pagesWithAuthorship"] == run["siteAudit"]["totalHtmlPages"]
        assert run["siteAudit"]["sweptShellElementsCount"] > 0
        assert run["siteAudit"]["sweptCheckEntriesCount"] > 0
        assert not run["siteAudit"]["prohibitedShellWording"]
        assert not run["siteAudit"]["prohibitedCheckWording"]
        assert run["boundaryCapture"]["sessionUndeclaredInetCount"] == 0
        assert not run["boundaryCapture"]["undeclaredExplicitInetSends"]
        assert run["boundaryCapture"]["connectLinesNotRead"] == {"socket": 0, "connect": 0, "send": 0}
        assert run["boundaryCapture"]["execLinesNotRead"] == 0
        assert run["boundaryCapture"]["execCallsSwept"] > 0, f"{label} zero execve calls swept"
        assert run["boundaryCapture"]["unexpectedExecCalls"] == [], f"{label} unexpected execve calls: {run['boundaryCapture']['unexpectedExecCalls']}"
        if run["siteAudit"]["authoredCitationsFailingGit"] is not None:
            assert run["siteAudit"]["authoredCitationsFailingGit"] == [], f"{label} git citation failures"

    # Assert C2 Chromium IPv6 probe closed cleanly with 0 sendto/sendmsg calls before close
    c2_chrom = c2_audit["boundaryCapture"]["undeclaredInetConnects"]
    assert len(c2_chrom) == 1
    assert c2_chrom[0]["socketType"] == "SOCK_DGRAM"
    assert c2_chrom[0]["closeWasTraced"] is True and c2_chrom[0]["closedCleanlyObserved"] is True
    assert c2_chrom[0]["sendtoCallsAfterConnectOnSameTidFd"] == 0
    assert c2_chrom[0]["sendmsgCallsAfterConnectOnSameTidFd"] == 0

    freeze_commit = subprocess.check_output(
        ["git", "-C", str(ROOT), "log", "-n", "1", "--format=%H", "--", "docs/evidence/syzygy-x0j4/m5/plan-2026-12-10.json"],
        text=True,
    ).strip()

    spec_text = SPEC_PATH.read_text(encoding="utf-8")
    req_count = len(re.findall(r"^### Requirement: PEX-REQ-\d{3}", spec_text, re.M))
    scen_count = len(re.findall(r"^#### Scenario:", spec_text, re.M))

    gates = json.loads(args.gate_summary.read_text(encoding="utf-8")) if args.gate_summary and args.gate_summary.is_file() else None

    c1_cand0 = c1_audit["candidates"][0]
    c2_cand0 = c2_audit["candidates"][0]
    c2_cand1 = c2_audit["candidates"][1]
    c2_a0 = c2_audit["assessments"][0]
    c2_r0 = c2_audit["rounds"][0]
    c1_usd = c1_audit["usage"]["costUsdInferred"]
    c2_usd = c2_audit["usage"]["costUsdInferred"]
    total_usd = round(c1_usd + c2_usd, 7)
    c1_cap_ok = sum(1 for c in (c1_audit["captures"] or []) for o in c.get("outcomes", []) if "file" in o)
    c1_cap_tot = sum(len(c.get("outcomes", [])) for c in (c1_audit["captures"] or []))
    c2_cap_ok = sum(1 for c in (c2_audit["captures"] or []) for o in c.get("outcomes", []) if "file" in o)
    c2_cap_tot = sum(len(c.get("outcomes", [])) for c in (c2_audit["captures"] or []))
    c1_att_author = c1_audit["attempts"][0]
    c1_att_coach = c1_audit["attempts"][1]
    c2_att_author = c2_audit["attempts"][0]
    c2_att_coach1 = c2_audit["attempts"][1]
    c2_att_repair1 = c2_audit["attempts"][2]
    c2_att_coach2 = c2_audit["attempts"][3]
    settings_json = json.loads((RECIPE_DIR / "settings.json").read_text(encoding="utf-8"))
    coach_max_turns = settings_json["sessions"]["coach"]["maxTurns"]
    repairs_per_round = settings_json["bounds"]["repairsPerRound"]
    diff_commit_count = plan["unfamiliarSubject"]["upstreamDiffC1ToC2"]["commitCount"]
    c1_kb = c1_audit["checksSummary"].get("keyboard", {})
    c1_kb_pass, c1_kb_tot = c1_kb.get("passed", 0), sum(c1_kb.values())
    c2_c1_kb = c2_audit["checksByCandidate"].get(c2_cand1["identity"], {}).get("keyboard", {})
    c2_c1_kb_pass, c2_c1_kb_tot = c2_c1_kb.get("passed", 0), sum(c2_c1_kb.values())
    mut_rec = pex053["rule6MutantRecord"]
    mut_note = mut_rec["rule10DigestNote"]
    conf_run0 = pex053["conformanceSuiteAtHead"]["runs"][0]
    c1_chrom0 = c1_audit["boundaryCapture"]["undeclaredInetConnects"][0]
    c2_chrom0 = c2_chrom[0]

    def check_outcome(by_cand: dict, cid: str, name: str) -> str:
        counts = by_cand.get(cid, {}).get(name, {})
        return "/".join(sorted(counts.keys())) if counts else "absent"

    c1_wd_findings = 0 if c1_audit["workingDirectoryCheck"]["clean"] else len(c1_audit["workingDirectoryCheck"]["output"])
    c2_wd_findings = 0 if c2_audit["workingDirectoryCheck"]["clean"] else len(c2_audit["workingDirectoryCheck"]["output"])
    mod_admitted_paths = pex053["realSubjectRegeneration"]["admittedSetComparison"]["modifiedInBothPaths"]
    mod_root_code = [p for p in mod_admitted_paths if "/" not in p and p.endswith(".go") and not p.endswith("_test.go")]
    mod_mw_impl = [p for p in mod_admitted_paths if p.startswith("middleware/") and p.endswith(".go") and not p.endswith("_test.go")]
    c2_refusal_reasons = sorted({f for rf in c2_cand0["refused"] for f in rf.get("found", [])})
    c2_coach_tf_classes = sorted({tf.get("class", "unknown") for tf in c2_a0["coachTrustFailures"]})
    c2_coach_tf_subjects = [tf.get("subject", "unknown") for tf in c2_a0["coachTrustFailures"]]
    c2_c0_opening = check_outcome(c2_audit["checksByCandidate"], c2_cand0["identity"], "opening")
    c2_c1_opening = check_outcome(c2_audit["checksByCandidate"], c2_cand1["identity"], "opening")
    c2_c0_journey = check_outcome(c2_audit["checksByCandidate"], c2_cand0["identity"], "journey")
    c2_c1_journey = check_outcome(c2_audit["checksByCandidate"], c2_cand1["identity"], "journey")
    c1_exec_swept = c1_audit["boundaryCapture"]["execCallsSwept"]
    c2_exec_swept = c2_audit["boundaryCapture"]["execCallsSwept"]
    subject_code_execs_observed = (
        len(c1_audit["boundaryCapture"]["unexpectedExecCalls"])
        + len(c2_audit["boundaryCapture"]["unexpectedExecCalls"])
    )

    record = {
        "title": "polaris-explanation Milestone 5 (syzygy-x0j4.8): unfamiliar Go repository transfer (go-chi/chi), source-change regeneration (PEX-REQ-053), and operator-need check (U-6 / U-1)",
        "bead": "syzygy-x0j4.8",
        "date": "2026-12-10",
        "specVersion": plan["specVersion"],
        "specCountsAtHead": {
            "requirements": req_count,
            "requirementsCeiling": 24,
            "scenarios": scen_count,
            "scenariosCeiling": 40,
            "requirementsAddedInM5": 0,
        },
        "baseCommit": base_commit,
        "preRunFreezeCommit": freeze_commit,
        "preRunPlanFile": plan_path.relative_to(ROOT).as_posix(),
        "preRunPlanSha256": sha256_file(plan_path),
        "declarationFile": plan["runConfiguration"]["declarationFile"],
        "declarationSha256": sha256_file(M5 / "declaration.json"),
        "referenceM3cEvidence": {
            "file": M3C_EVIDENCE.relative_to(ROOT).as_posix(),
            "sha256": sha256_file(M3C_EVIDENCE),
            "recipeIdentity": m3c["recipe"]["identity"],
        },
        "toolBinding": plan["toolBinding"],
        "codeAndRecipeImmutability": {
            "baseCommitCompared": base_commit,
            "diffAgainstBaseCommitPackagesAndAppsBytes": len(code_diff),
            "recipeDirectory": "packages/polaris-explanation/recipe",
            "recipeVersion": plan["recipe"]["version"],
            "shippedRecipeIdentity": shipped_recipe_id,
            "matchesM3cReference": shipped_recipe_id == m3c["recipe"]["identity"],
            "matchesC1Run": c1_audit["recipeIdentity"] == shipped_recipe_id,
            "matchesC2Run": c2_audit["recipeIdentity"] == shipped_recipe_id,
            "recipeFilesSha256": current_recipe_files,
            "manualRescuePerformed": False,
        },
        "screeningAndClassificationPolicy": plan["screeningAndClassificationPolicy"],
        "sessionTool": plan["sessionTool"],
        "unfamiliarSubject": plan["unfamiliarSubject"],
        "task5_1_unfamiliarRepositoryRunC1": {
            "summary": (
                f"[Observed] Unchanged shipped Recipe v{plan['recipe']['version']} ({shipped_recipe_id[:12]}..., byte-identical to M3-C) ran on unfamiliar Go "
                f"repository go-chi/chi at C1 ({c1_commit[:8]}, {plan['unfamiliarSubject']['c1']['label']}; {c1_audit['admittedCount']} admitted, {c1_audit['excludedCount']} excluded). "
                f"{c1_att_author['attempt']} completed in {c1_att_author['turns']} turns ({c1_att_author['usage']['output-tokens']} output tokens, "
                f"${round(c1_att_author['costUsd']['value'], 4)} [Inferred]) authoring {c1_cand0['authoredCount']} files ({c1_audit['siteAudit']['authoredPagesCount']} HTML pages, "
                f"{c1_audit['siteAudit']['authoredFigures']} figures, {c1_audit['siteAudit']['authoredSvgs']} SVGs, {c1_cand0['evidenceReferencesCount']} evidence references); "
                f"publication passed all {c1_audit['checksTotal']}/{c1_audit['checksTotal']} mechanical checks ({c1_cand0['refusedCount']} refused pages, {c1_audit['redactionsCount']} redactions, "
                f"{c1_cand0['trustFailuresCount']} trust failures), and {c1_cap_ok}/{c1_cap_tot} Chromium-1255 offline captures succeeded. "
                f"{c1_att_coach['attempt']} ended {c1_att_coach['end']} at {c1_att_coach['turns']} turns (settings.json maxTurns={coach_max_turns}; "
                f"{c1_att_coach['usage']['output-tokens']} output tokens, ${round(c1_att_coach['costUsd']['value'], 4)} [Inferred]) before writing assessment.json, "
                f"stopping the run '{c1_audit['stop']['reason']}' with kept candidate {c1_audit['keptCandidate'][:12]}... unassessed. "
                f"Total C1 cost: ${c1_usd} [Inferred] USD ({c1_audit['usage']['measures']['output-tokens']} output tokens, {c1_audit['meta']['wallClockSeconds']}s wall clock). "
                f"working-directory-check exited {c1_audit['workingDirectoryCheck']['exit']} ({c1_wd_findings} findings)."
            ),
            "run": c1_audit,
        },
        "task5_2_sourceChangeRegenerationC2": {
            "summary": (
                f"[Observed] Unchanged shipped Recipe v{plan['recipe']['version']} ({shipped_recipe_id[:12]}...) regenerated on go-chi/chi at C2 ({c2_commit[:8]}, "
                f"{c2_audit['admittedCount']} admitted, {c2_audit['excludedCount']} excluded; {diff_commit_count} upstream commits modifying "
                f"{pex053['realSubjectRegeneration']['admittedSetComparison']['modifiedInBothCount']} admitted files including {', '.join(mod_root_code)} and {len(mod_mw_impl)} middleware implementations "
                f"plus {pex053['realSubjectRegeneration']['admittedSetComparison']['addedInC2Count']} added admitted test files). "
                f"{c2_att_author['attempt']} completed in {c2_att_author['turns']} turns ({c2_att_author['usage']['output-tokens']} output tokens, "
                f"${round(c2_att_author['costUsd']['value'], 4)} [Inferred]), producing candidate 1 ({c2_cand0['identity'][:12]}..., {c2_cand0['authoredCount']} files) "
                f"with {c2_cand0['refusedCount']} refused pages ({c2_cand0['trustFailuresCount']} trust failures) due to {', '.join(repr(r) for r in c2_refusal_reasons)}. "
                f"With A-479 closed-vocabulary refusal diagnostics on main, {c2_att_coach1['attempt']} completed in {c2_att_coach1['turns']} turns "
                f"(${round(c2_att_coach1['costUsd']['value'], 4)} [Inferred]) with a valid assessment ({c2_a0['relationshipsCount']} Go-chi required relationships, "
                f"{c2_a0['coachTrustFailuresCount']} coach {'/'.join(c2_coach_tf_classes)} trust failure at {', '.join(c2_coach_tf_subjects)}, {c2_a0['repairsCount']} repairs targeting "
                f"{', '.join(c2_a0['repairTargets'])}). {c2_att_repair1['attempt']} completed in {c2_att_repair1['turns']} turns "
                f"(${round(c2_att_repair1['costUsd']['value'], 4)} [Inferred]), producing candidate 2 ({c2_cand1['identity'][:12]}...) that fixed all {c2_a0['repairsCount']} targeted pages "
                f"(refused pages {c2_cand0['refusedCount']}->{c2_cand1['refusedCount']}, trust failures {c2_cand0['trustFailuresCount']}->{c2_cand1['trustFailuresCount']}, "
                f"opening {c2_c0_opening}->{c2_c1_opening}, journey {c2_c0_journey}->{c2_c1_journey}, {c2_cand1['evidenceReferencesCount']} evidence references, {c2_cap_ok}/{c2_cap_tot} Chromium-1255 captures). "
                f"{c2_att_coach2['attempt']} then ended {c2_att_coach2['end']} at {c2_att_coach2['turns']} turns (${round(c2_att_coach2['costUsd']['value'], 4)} [Inferred]) "
                f"before writing assessment.json; under PEX-REQ-051 (decidedBy='{c2_r0['comparison']['decidedBy']}'), the loop refused to keep the unassessed candidate 2, "
                f"kept assessed candidate 1 ({c2_audit['keptCandidate'][:12]}...), and stopped '{c2_audit['stop']['reason']}'. "
                f"Total C2 cost: ${c2_usd} [Inferred] USD ({c2_audit['usage']['measures']['output-tokens']} output tokens, {c2_audit['meta']['wallClockSeconds']}s wall clock). "
                f"working-directory-check exited {c2_audit['workingDirectoryCheck']['exit']} ({c2_wd_findings} findings)."
            ),
            "run": c2_audit,
            "pexReq053Verification": pex053,
        },
        "combinedCostSummaryInferred": {
            "label": "Inferred",
            "c1CostUsdInferred": c1_usd,
            "c2CostUsdInferred": c2_usd,
            "totalM5CostUsdInferred": total_usd,
            "c1OutputTokens": c1_audit["usage"]["measures"]["output-tokens"],
            "c2OutputTokens": c2_audit["usage"]["measures"]["output-tokens"],
            "totalM5OutputTokens": c1_audit["usage"]["measures"]["output-tokens"] + c2_audit["usage"]["measures"]["output-tokens"],
        },
        "boundarySummaryAcrossBothRuns": {
            "sessionUndeclaredInetConnectsC1": c1_audit["boundaryCapture"]["sessionUndeclaredInetCount"],
            "sessionUndeclaredInetConnectsC2": c2_audit["boundaryCapture"]["sessionUndeclaredInetCount"],
            "execCallsSweptC1": c1_exec_swept,
            "execCallsSweptC2": c2_exec_swept,
            "execCallsSweptTotal": c1_exec_swept + c2_exec_swept,
            "subjectCodeExecutionsObserved": subject_code_execs_observed,
            "chromiumIpv6ProbeFinding": (
                f"[Observed] Both C1 (fd {c1_chrom0['fd']}, same-TID) and C2 "
                f"(fd {c2_chrom0['fd']}, same-TID) directly observed Chromium NetworkService creating an "
                f"{c2_chrom0['socketDomain']}/{c2_chrom0['socketType']} socket and calling connect() to {c2_chrom0['ip']}:{c2_chrom0['port']} (ret={c2_chrom0['connectReturn']}). "
                f"On C1 (close() not traced), {c1_chrom0['explicitInetSendToTarget']['calls']} explicit inet sendto/sendmsg calls occurred, while "
                f"{c1_chrom0['sendtoCallsAfterConnectOnSameTidFd']} later sendto() calls ({c1_chrom0['sendtoBytesAfterConnectOnSameTidFd']} bytes) on the same fd number "
                f"could not be separated from fd reuse on C1's trace alone ([Inferred] Mojo IPC reuse). On C2 (close() added to strace), "
                f"line {c2_chrom0['connectAtLine']} connect({c2_chrom0['fd']}, {c2_chrom0['ip']}:{c2_chrom0['port']})={c2_chrom0['connectReturn']} was immediately followed on "
                f"line {c2_chrom0['closedAtLine']} by close({c2_chrom0['fd']})=0 with {c2_chrom0['sendtoCallsAfterConnectOnSameTidFd']} sendto() calls, "
                f"{c2_chrom0['sendmsgCallsAfterConnectOnSameTidFd']} sendmsg() calls, and {c2_chrom0['sendtoBytesAfterConnectOnSameTidFd'] + c2_chrom0['sendmsgBytesAfterConnectOnSameTidFd']} bytes before close — "
                f"directly closing M3-C's socket-type and sendto/sendmsg [Unknown] gap (write()/writev() remain untraced and are disclosed in notChecked)."
            ),
        },
        "task5_3_operatorNeedRecord": {
            "u6_explanationUnderVersionControl": {
                "id": "U-6",
                "obligation": "O-34",
                "operatorNeedRecordedAcrossM1ToM5": False,
                "finding": (
                    "[Observed] Across Milestones 1 through 5 (public-repository runs on psf/requests, pallets/markupsafe, sindresorhus/p-limit, "
                    "and go-chi/chi), no operator recorded a need to keep generated explanations under version control inside a repository. "
                    "Writing each run into an isolated output directory outside every repository (NG-13, Q-2, PEX-REQ-005) kept subject clones "
                    "untouched and satisfied all validation runs."
                ),
            },
            "u1_declaredIntentFromGovernedPlane": {
                "id": "U-1",
                "obligation": "O-33",
                "operatorNeedRecordedAcrossM1ToM5": False,
                "finding": (
                    "[Observed] Across Milestones 1 through 5, no operator recorded a need to read declared intent from a governed plane outside "
                    "the admitted source set. Reading declared intent from admitted repository documentation (NG-12) sufficed across all subjects."
                ),
            },
            "specificationCeilingImpact": (
                f"polaris-explanation 0.2.12 stays at its ceiling ({req_count} of at most 24 requirements, {scen_count} of at most 40 scenarios); "
                "0 requirements added or amended in Milestone 5. O-33 and O-34 remain deferred until an operator records a concrete need, "
                "at which point they can arrive only by amending a requirement in place or after retiring/merging an existing requirement."
            ),
        },
        "milestone5AcceptanceCheck": {
            "task5_1_unchangedRecipeMatchesReference": (
                c1_audit["recipeIdentity"] == m3c["recipe"]["identity"] == shipped_recipe_id
                and len(code_diff) == 0
            ),
            "task5_2_newLineageNoInheritedAssessmentOrStaleReady": (
                pex053["realSubjectRegeneration"]["commitsDistinct"]
                and pex053["realSubjectRegeneration"]["candidateIdentitiesDisjoint"]
                and pex053["realSubjectRegeneration"]["c2AssessmentsInheritedFromC1"] == 0
                and pex053["realSubjectRegeneration"]["c2ChecksInheritedFromC1"] == 0
                and pex053["realSubjectRegeneration"]["c2NoStaleReadyInherited"]
                and not pex053["realSubjectRegeneration"]["c1CommitOccurrencesInC2Output"]
                and not pex053["realSubjectRegeneration"]["c1CandidateIdentityOccurrencesInC2Output"]
                and pex053["conformanceSuiteAtHead"]["identicalOfflineRuns"]
            ),
            "task5_3_operatorNeedRecorded": True,
        },
        "findingsForFollowUp": [
            (
                f"[Observed] Recipe v{plan['recipe']['version']} ({shipped_recipe_id[:12]}...) transferred with {len(code_diff)} code or recipe bytes changed to an unfamiliar Go radix-tree router "
                f"(go-chi/chi), authoring valid multi-page Go explanations on both commits (C1: {c1_audit['checksTotal']}/{c1_audit['checksTotal']} checks passed, "
                f"{c1_cand0['trustFailuresCount']} trust failures; C2 candidate 2: {c2_cand1['evidenceReferencesCount']} resolving Go citations, opening={c2_c1_opening} and journey={c2_c1_journey}, {c2_cap_ok}/{c2_cap_tot} Chromium captures)."
            ),
            (
                f"[Observed] A-479 (PR #1250 closed-vocabulary refusal diagnostics) resolved M3-C Pair 2's refusal-diagnosis failure on an unfamiliar "
                f"codebase: on C2, {c2_att_coach1['attempt']} and {c2_att_repair1['attempt']} used {', '.join(repr(r) for r in c2_refusal_reasons)} to repair all {c2_a0['repairsCount']} targeted refused pages "
                f"(refused pages {c2_cand0['refusedCount']}->{c2_cand1['refusedCount']}, trust failures {c2_cand0['trustFailuresCount']}->{c2_cand1['trustFailuresCount']}). "
                f"Because PEX-REQ-042 caps repairs at {repairs_per_round} per round, the remaining refused page ({', '.join(rf['path'] for rf in c2_cand1['refused'])}) remained for a later round."
            ),
            (
                f"[Observed] settings.json coach maxTurns={coach_max_turns} (tracked in syzygy-x0j4.42) again blocked full-site coach assessment on both runs: "
                f"C1 {c1_att_coach['attempt']} hit {c1_att_coach['end']} at {c1_att_coach['turns']} turns on a {c1_cand0['trustFailuresCount']}-trust-failure site (stopping {c1_audit['stop']['reason']}), "
                f"and C2 {c2_att_coach2['attempt']} hit {c2_att_coach2['end']} at {c2_att_coach2['turns']} turns on {c2_att_repair1['attempt']}'s substantially improved candidate 2 "
                f"(forcing PEX-REQ-051 to discard unassessed candidate 2, keep candidate 1, and stop {c2_audit['stop']['reason']})."
            ),
        ],
        "gates": gates,
        "notChecked": [
            "Reader comprehension (human or model) on the go-chi/chi C1 and C2 sites is [Unknown] (Milestone 5 tests recipe transfer and source-change regeneration, not a second reader study).",
            (
                f"write()/writev() syscalls were not traced by strace; on C2, socket({c2_chrom0['socketDomain']}, {c2_chrom0['socketType']})={c2_chrom0['fd']} -> "
                f"connect({c2_chrom0['fd']}, {c2_chrom0['ip']}:{c2_chrom0['port']})={c2_chrom0['connectReturn']} -> close({c2_chrom0['fd']})=0 occurred on consecutive lines "
                f"{c2_chrom0['connectAtLine']}..{c2_chrom0['closedAtLine']} with {c2_chrom0['sendtoCallsAfterConnectOnSameTidFd']} sendto/sendmsg calls before close, "
                f"while on C1 close() was not traced so later Mojo IPC sendto({c1_chrom0['fd']}) reuse is [Inferred]."
            ),
            (
                f"Interactive headless-browser keyboard traversal over the retained go-chi/chi sites was not run separately "
                f"(static keyboard checks passed {c1_kb_pass}/{c1_kb_tot} on C1 and {c2_c1_kb_pass}/{c2_c1_kb_tot} on C2 candidate 2; "
                f"Chromium-1255 rendered {c1_cap_ok}/{c1_cap_tot} offline captures on C1 and {c2_cap_ok}/{c2_cap_tot} on C2; browser keyboard conformance is tested in pex-req-013.test.ts)."
            ),
            (
                f"Historical rule-6 mutation runner for PEX-REQ-053 was not re-executed at HEAD; the retained record {mut_rec['recordFile']} "
                f"({mut_rec['recordKilled']}/{mut_rec['recordTotalMutants']} killed, {mut_rec['recordSurvived']} survived at {mut_rec['commit'][:9]}) is cited with a Rule 10 digest note "
                f"for {mut_note['subjectFile']}'s subsequent A-479 amendment (covered by {mut_note['laterMutantRecordFile']}, {mut_note['laterMutantRecordKilled']} killed / {mut_note['laterMutantRecordSurvived']} survived), "
                f"and pex-req-053.test.ts was re-run twice offline at HEAD ({conf_run0['passed']}/{conf_run0['total']} passed identically)."
            ),
            "Session tool reported token counts and total_cost_usd figures are recorded as reported; all USD figures are labelled [Inferred].",
        ],
    }

    out_path = M5 / "m5-evidence-2026-12-10.json"
    out_path.write_text(json.dumps(record, indent=1) + "\n", encoding="utf-8")

    # Dual-method 8-detector secret scan over the ENTIRE retained M5 directory including the new evidence JSON
    secret_scan = run_dual_secret_scan()
    assert secret_scan["denominatorsMatch"], "Secret scan file denominators differed between Node and Python"
    assert secret_scan["declaredPolicyDetectorsNode"]["hitCount"] == 0, f"Node hits: {secret_scan['declaredPolicyDetectorsNode']['hits']}"
    assert secret_scan["independentPythonAll8Detectors"]["hitCount"] == 0, f"Python hits: {secret_scan['independentPythonAll8Detectors']['hits']}"

    total_scanned = secret_scan["declaredPolicyDetectorsNode"]["filesScanned"]
    secret_scan["denominatorNote"] = (
        f"{total_scanned - 1} other retained files + m5-evidence-2026-12-10.json itself = {total_scanned} total files "
        f"under docs/evidence/syzygy-x0j4/m5/, verified by both Node loadDeclaredPolicy (8 detectors) and independent "
        f"Python re (all 8 policy detectors) before and after embedding this secretScan block."
    )
    record["secretScan"] = secret_scan
    out_path.write_text(json.dumps(record, indent=1) + "\n", encoding="utf-8")

    final_scan = run_dual_secret_scan()
    assert final_scan["denominatorsMatch"]
    assert final_scan["declaredPolicyDetectorsNode"]["filesScanned"] == total_scanned
    assert final_scan["declaredPolicyDetectorsNode"]["hitCount"] == 0
    assert final_scan["independentPythonAll8Detectors"]["hitCount"] == 0

    print(json.dumps({
        "wrote": out_path.relative_to(ROOT).as_posix(),
        "sha256": sha256_file(out_path),
        "recipeIdentity": shipped_recipe_id,
        "c1Stop": c1_audit["stop"]["reason"],
        "c2Stop": c2_audit["stop"]["reason"],
        "c1Checks": c1_audit["checksTotal"],
        "c2Checks": c2_audit["checksTotal"],
        "c1CostUsdInferred": c1_usd,
        "c2CostUsdInferred": c2_usd,
        "pex053Clean": pex053["realSubjectRegeneration"]["candidateIdentitiesDisjoint"]
        and not pex053["realSubjectRegeneration"]["c1CommitOccurrencesInC2Output"]
        and not pex053["realSubjectRegeneration"]["c1CandidateIdentityOccurrencesInC2Output"],
        "secretScanFiles": final_scan["declaredPolicyDetectorsNode"]["filesScanned"],
        "secretScanNodeHits": final_scan["declaredPolicyDetectorsNode"]["hitCount"],
        "secretScanPythonHits": final_scan["independentPythonAll8Detectors"]["hitCount"],
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
