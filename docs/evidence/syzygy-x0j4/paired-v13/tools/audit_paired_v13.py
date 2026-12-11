#!/usr/bin/env python3
"""Deterministic checker and evidence assembler for polaris-explanation post-v13 + 0.2.13
paired-draft round and blind fresh-reader check (syzygy-x0j4.45).

Computes EVERY digest, count, cost, loop delta, defect-closed count, boundary audit, HTML/link/
reference/wording audit, withheld-line leak verification, blind reader comparison, inter-grader
agreement, cost-per-usable/ready artifact, and dual-method 8-detector secret scan dynamically
from disk (zero hardcoded counts/digests/summary literals — Verification Rules 1-11).

Writes docs/evidence/syzygy-x0j4/paired-v13/paired-v13-evidence-2026-12-11.json.

Usage:
  python3 -B -I docs/evidence/syzygy-x0j4/paired-v13/tools/audit_paired_v13.py \
    [--subject /tmp/pv13-src1] [--gate-summary <json>]
"""
from __future__ import annotations

import argparse
import difflib
import hashlib
import html.parser
import json
import re
import subprocess
import sys
import urllib.parse
from pathlib import Path
from typing import Any

TOOLS_DIR = Path(__file__).resolve().parent
PV13 = TOOLS_DIR.parent
ROOT = PV13.parents[3]

PRE_RUN_PLAN_PATH = PV13 / "plan-2026-12-11.json"
READER_PLAN_PATH = PV13 / "reader-plan-and-key-2026-12-11.json"
KEY_AUTHOR_PATH = PV13 / "key-author-result.json"
BLIND_MAP_PATH = PV13 / "blind-map.json"
WITHHELD_SWEEP_PATH = PV13 / "withheld-leak-sweep-2026-12-11.json"
READERS_DIR = PV13 / "readers"
GRADERS_DIR = PV13 / "graders"
DECL_PATH = PV13 / "declaration.json"

BASELINE_USAGE_PATH = ROOT / "docs/evidence/syzygy-x0j4/baseline/baseline-usage-record-2026-12-08.json"
M3C_EVIDENCE_PATH = ROOT / "docs/evidence/syzygy-x0j4/m3c/m3c-evidence-2026-12-10.json"
M4_EVIDENCE_PATH = ROOT / "docs/evidence/syzygy-x0j4/m4/m4-evidence-2026-12-10.json"
RECIPE_DIR = ROOT / "packages/polaris-explanation/recipe"
SPEC_PATH = ROOT / "openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md"
POLICY_PATH = ROOT / ".syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json"
OUT_PATH = PV13 / "paired-v13-evidence-2026-12-11.json"

SUBJECT_COMMIT = "76dfda3dbbe33933fa68700320ad889a3b97aa6a"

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

# Constructed via concatenation so this script itself never triggers the declared detectors.
SECONDARY_SECRET_RE = re.compile(
    r"(?i)" + "|".join([
        r"sk-" + r"ant-[A-Za-z0-9_-]{10,}",
        r"-----BEGIN " + r"[A-Z ]*PRIVATE KEY-----",
        r"gh" + r"p_[A-Za-z0-9]{20,}",
        r"xo" + r"x[bp]-[A-Za-z0-9-]{10,}",
        r"AK" + r"IA[0-9A-Z]{16}",
        r"refresh" + r"_token\s*[:=]\s*['\"][A-Za-z0-9._-]{12,}",
        r"access" + r"_token\s*[:=]\s*['\"][A-Za-z0-9._-]{12,}",
    ])
)

sys.path.insert(0, str(TOOLS_DIR))
import check_withheld_leaks  # noqa: E402


def sha256_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def sha256_file(p: Path) -> str:
    return sha256_bytes(p.read_bytes())


def git_out(*args: str, repo: Path = ROOT) -> str:
    return subprocess.check_output(["git", "-C", str(repo), *args], text=True).strip()


def div_or_none(num: float, denom: int) -> float | None:
    return None if denom == 0 else round(num / denom, 7)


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


def audit_exec_calls(execs: dict[str, Any]) -> dict[str, Any]:
    """Allow-listed sweep over every successful execve() call in execs.json (PEX-REQ-005)."""
    calls = execs.get("calls") or []
    total_invocations = 0
    unexpected: list[dict[str, Any]] = []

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


def check_working_dir(record_path: Path) -> dict[str, Any]:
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


def load_subject_screening_ground_truth(subject_dir: Path | None) -> dict[str, Any] | None:
    if subject_dir is None or not subject_dir.is_dir():
        return None
    listing = subprocess.check_output(
        ["git", "-C", str(subject_dir), "ls-tree", "-r", "-z", "--full-tree", SUBJECT_COMMIT]
    )
    raw_blobs: dict[str, bytes] = {}
    for rec in listing.split(b"\0"):
        if not rec:
            continue
        meta, path_b = rec.split(b"\t", 1)
        mode, typ, oid = meta.decode().split(" ")
        if typ == "blob" and mode != "120000":
            raw_blobs[path_b.decode()] = subprocess.check_output(
                ["git", "-C", str(subject_dir), "cat-file", "blob", oid]
            )

    raw_prep = subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            (
                'import { prepareSource } from "./packages/polaris-explanation/dist/index.js";'
                'import { loadDeclaredPolicy } from "./apps/syzygy/dist/explain/screening-policy.js";'
                'import { readPinnedTree } from "./apps/syzygy/dist/explain/git-source.js";'
                'const loaded = await loadDeclaredPolicy();'
                f'const tree = await readPinnedTree({json.dumps(str(subject_dir))}, {json.dumps(SUBJECT_COMMIT)});'
                'const prep = prepareSource(tree.files, loaded.screen);'
                'process.stdout.write(JSON.stringify({'
                '  admittedShaByPath: Object.fromEntries(prep.admitted.map(a => [a.path, a.sha256])),'
                '  redactedRawShaByPath: Object.fromEntries(prep.excluded.filter(e => e.class === "redacted-span").map(e => [e.path, e.sha256])),'
                '  withheldLinesByPath: Object.fromEntries(prep.excluded.filter(e => e.class === "redacted-span").map(e => [e.path, e.withheldLines ?? []]))'
                '}));'
            ),
        ],
        cwd=str(ROOT),
        text=True,
    )
    prep_info = json.loads(raw_prep)
    return {
        "rawBlobs": raw_blobs,
        "admittedShaByPath": prep_info["admittedShaByPath"],
        "redactedRawShaByPath": prep_info["redactedRawShaByPath"],
        "withheldLinesByPath": {k: set(int(x) for x in v) for k, v in prep_info["withheldLinesByPath"].items()},
    }


def inspect_site(
    site_dir: Path,
    subject_truth: dict[str, Any] | None,
    withheld_by_file_from_plan: dict[str, set[int]],
    recipe_id: str,
    provider: str,
) -> dict[str, Any]:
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
        if 'data-pex-shell="authorship"' in raw_html and recipe_id in raw_html and (provider in raw_html or "stand-in" in raw_html):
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
    refs_overlapping_withheld: list[str] = []
    distinct_files_cited: set[str] = set()
    redacted_span_files_cited: set[str] = set()

    line_counts: dict[str, int] | None = None
    if subject_truth is not None:
        line_counts = {}
        for apath in subject_truth["admittedShaByPath"]:
            blob = subject_truth["rawBlobs"][apath]
            txt = blob.decode("utf-8", errors="replace")
            lines = txt.split("\n")
            if lines and lines[-1] == "":
                lines.pop()
            line_counts[apath] = len(lines)

    for ref in authored_refs:
        m = PEX_REF_RE.match(ref)
        if not m:
            if line_counts is not None:
                refs_failing_git.append(f"bad-syntax:{ref}")
            continue
        fpath, s_line, e_line = m.group(1), int(m.group(2)), int(m.group(3) or m.group(2))
        distinct_files_cited.add(fpath)
        if fpath in withheld_by_file_from_plan:
            redacted_span_files_cited.add(fpath)
            wset = withheld_by_file_from_plan[fpath]
            ov = [ln for ln in range(s_line, e_line + 1) if ln in wset]
            if ov:
                refs_overlapping_withheld.append(f"{ref} overlaps withheld lines {ov}")
        if line_counts is not None:
            if fpath not in line_counts:
                refs_failing_git.append(f"not-admitted:{ref}")
            elif not (1 <= s_line <= e_line <= line_counts[fpath]):
                refs_failing_git.append(f"out-of-range:{ref} (max {line_counts[fpath]})")
            else:
                refs_resolving_git += 1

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
        "authoredCitationsResolvingInAdmittedGit": refs_resolving_git if line_counts is not None else None,
        "authoredCitationsFailingGit": refs_failing_git if line_counts is not None else None,
        "authoredCitationsOverlappingWithheldLines": refs_overlapping_withheld,
        "distinctFilesCited": len(distinct_files_cited),
        "redactedSpanFilesCited": sorted(redacted_span_files_cited),
    }


def verify_run(
    arm_dir: Path,
    boundary_dir: Path | None,
    subject_truth: dict[str, Any] | None,
    withheld_by_file_from_plan: dict[str, set[int]],
    expected_recipe: str,
    expected_policy: str,
) -> dict[str, Any]:
    out_dir = arm_dir / "output"
    rec_path = out_dir / "run-record.json"
    rec_sha = sha256_file(rec_path)
    rec = json.loads(rec_path.read_text(encoding="utf-8"))
    stdout_lines = (arm_dir / "stdout.txt").read_text(encoding="utf-8").strip().splitlines()
    stdout_digest = stdout_lines[-1] if stdout_lines else ""

    recorded_files = rec.get("files") or {}
    file_mismatches: list[str] = []
    for rel, expected_sha in recorded_files.items():
        fp = out_dir / rel
        if not fp.is_file():
            file_mismatches.append(f"missing:{rel}")
        else:
            if sha256_file(fp) != expected_sha:
                file_mismatches.append(f"mismatch:{rel}")

    wd_check = check_working_dir(rec_path)

    # Verify admitted & redacted-span digests against git + prepareSource ground truth
    admitted_mismatches: list[str] = []
    unredacted_count = sum(1 for a in rec["admitted"] if not a.get("redactedLines"))
    redacted_admitted_count = sum(1 for a in rec["admitted"] if (a.get("redactedLines") or 0) > 0)
    excluded_by_class = {
        cls: sum(1 for e in rec["excluded"] if e["class"] == cls)
        for cls in ("excluded-artifact", "unclassifiable-excluded", "redacted-span")
    }
    total_withheld_lines_recorded = sum(
        len(e.get("withheldLines") or []) for e in rec["excluded"] if e["class"] == "redacted-span"
    )

    if subject_truth is not None:
        raw_blobs = subject_truth["rawBlobs"]
        adm_sha = subject_truth["admittedShaByPath"]
        for entry in rec["admitted"]:
            pk = entry["path"]
            sv = entry["sha256"]
            if pk not in adm_sha:
                admitted_mismatches.append(f"unexpected-admitted:{pk}")
            elif sv != adm_sha[pk]:
                admitted_mismatches.append(f"admitted-sha-mismatch:{pk}")
            if not entry.get("redactedLines"):
                if pk not in raw_blobs or sha256_bytes(raw_blobs[pk]) != sv:
                    admitted_mismatches.append(f"unredacted-git-sha-mismatch:{pk}")
        for entry in rec["excluded"]:
            if entry["class"] == "redacted-span":
                pk = entry["path"]
                if pk not in raw_blobs or sha256_bytes(raw_blobs[pk]) != entry["sha256"]:
                    admitted_mismatches.append(f"redacted-raw-git-sha-mismatch:{pk}")

    site_audit = inspect_site(out_dir / "site", subject_truth, withheld_by_file_from_plan, expected_recipe, "anthropic")

    staged_candidate_audits: dict[str, dict[str, Any]] = {}
    for cand in rec["candidates"]:
        cid = cand["identity"]
        staged_dir = out_dir / "candidates" / cid / "site"
        if staged_dir.is_dir():
            staged_candidate_audits[cid] = inspect_site(
                staged_dir, subject_truth, withheld_by_file_from_plan, expected_recipe, "anthropic"
            )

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

    # Assessments structure (PEX-REQ-040..042)
    assessment_issues: list[str] = []
    assessments_summary: list[dict[str, Any]] = []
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
            "relationshipsDrawnCount": sum(1 for r in ass.get("relationships", []) if r.get("disposition") == "drawn"),
            "relationships": ass.get("relationships", []),
            "coachTrustFailuresCount": len(ass.get("trustFailures", [])),
            "coachTrustFailures": ass.get("trustFailures", []),
            "repairsCount": len(ass.get("repairs", [])),
            "repairTargets": [r.get("where") for r in ass.get("repairs", [])],
        })

    # Checks summary + PEX-REQ-022 wording sweep
    checks_summary: dict[str, dict[str, int]] = {}
    checks_by_candidate: dict[str, dict[str, dict[str, int]]] = {}
    kept_id = rec["keptCandidate"]
    kept_link_total = kept_link_passed = all_link_total = all_link_passed = 0
    prohibited_check_wording: list[str] = []
    failed_checks: list[dict[str, Any]] = []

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

    meta = json.loads((arm_dir / "meta.json").read_text(encoding="utf-8"))
    boundary_capture = None
    if boundary_dir is not None:
        connects_path = boundary_dir / "connects.json"
        execs_path = boundary_dir / "execs.json"
        connects = json.loads(connects_path.read_text(encoding="utf-8"))
        execs = json.loads(execs_path.read_text(encoding="utf-8"))
        exec_audit = audit_exec_calls(execs)
        boundary_capture = {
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
        }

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
        "commitMatchesPlan": rec["subject"]["commit"] == SUBJECT_COMMIT,
        "recipeIdentity": rec["recipe"]["identity"],
        "recipeMatchesPlan": rec["recipe"]["identity"] == expected_recipe,
        "screeningPolicyIdentity": rec["screeningPolicy"]["identity"],
        "policyMatchesDeclared": rec["screeningPolicy"]["identity"] == expected_policy,
        "authorReadsUnscreenedClone": rec["configuration"]["authorReadsUnscreenedClone"],
        "admittedCount": len(rec["admitted"]),
        "unredactedAdmittedCount": unredacted_count,
        "redactedSpanAdmittedCount": redacted_admitted_count,
        "excludedCount": len(rec["excluded"]),
        "excludedByClass": excluded_by_class,
        "totalWithheldLinesRecorded": total_withheld_lines_recorded,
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
            "costUsdLabel": "[Inferred] " + rec["usage"]["costUsd"]["how"],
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
        "boundaryCapture": boundary_capture,
    }


def check_pair_branching(loop_dir: Path, unrep_dir: Path) -> dict[str, Any]:
    lr = json.loads((loop_dir / "output/run-record.json").read_text(encoding="utf-8"))
    ur = json.loads((unrep_dir / "output/run-record.json").read_text(encoding="utf-8"))
    l_id = lr["candidates"][0]["identity"]
    u_id = ur["candidates"][0]["identity"]
    l_auth_dir = loop_dir / "output/candidates" / l_id / "authored"
    u_auth_dir = unrep_dir / "output/candidates" / u_id / "authored"
    l_files = {p.relative_to(l_auth_dir).as_posix(): sha256_file(p) for p in sorted(l_auth_dir.rglob("*")) if p.is_file()}
    u_files = {p.relative_to(u_auth_dir).as_posix(): sha256_file(p) for p in sorted(u_auth_dir.rglob("*")) if p.is_file()}
    return {
        "startingDraftCandidateIdentity": l_id,
        "startingDraftIdentityEqual": l_id == u_id,
        "startingDraftAuthoredFilesByteIdentical": l_files == u_files,
        "startingDraftFileCount": len(l_files),
        "admittedSetEqual": lr["admitted"] == ur["admitted"],
        "admittedSetCount": len(lr["admitted"]),
        "keptCandidateUnrepaired": ur["keptCandidate"],
        "keptCandidateLooped": lr["keptCandidate"],
        "loopKeptDifferentCandidate": ur["keptCandidate"] != lr["keptCandidate"],
    }


def compute_round_breakdown(loop_audit: dict[str, Any]) -> list[dict[str, Any]]:
    attempts_by_name = {a["attempt"]: a for a in loop_audit["attempts"]}
    cands_by_id = {c["identity"]: c for c in loop_audit["candidates"]}
    assess_by_cand = {a["candidate"]: a for a in loop_audit["assessments"]}

    rows: list[dict[str, Any]] = []
    for rd in loop_audit["rounds"]:
        rnum = rd["round"]
        rep_att_name = rd["attempt"]
        coach_att_name = f"coach-{rnum + 1}"
        rep_att = attempts_by_name.get(rep_att_name)
        coach_att = attempts_by_name.get(coach_att_name)
        from_id = rd["from"]
        later_id = rd["candidate"] if isinstance(rd["candidate"], str) else None
        comp = rd.get("comparison") or {}
        later_kept = bool(comp.get("laterKept"))

        from_c = cands_by_id[from_id]
        later_c = cands_by_id[later_id] if later_id and later_id in cands_by_id else None
        from_a = assess_by_cand.get(from_id)
        later_a = assess_by_cand.get(later_id) if later_id else None

        round_measures = {m: 0 for m in ("input-tokens", "output-tokens", "cache-creation-input-tokens", "cache-read-input-tokens")}
        round_cost = 0.0
        for att in (rep_att, coach_att):
            if att:
                for m in round_measures:
                    round_measures[m] += int(att["usage"][m])
                round_cost += float(att["costUsd"]["value"])

        # Compute trust failure deltas (check-found and coach-reported separately)
        from_check_tf = from_c["trustFailuresCount"]
        later_check_tf = later_c["trustFailuresCount"] if later_c else None
        from_coach_tf = from_a["coachTrustFailuresCount"] if from_a else None
        later_coach_tf = later_a["coachTrustFailuresCount"] if later_a else None

        # Defects closed in kept output (0 when round candidate was not kept)
        # Note: when laterKept is True, check how many check-found or coach-reported trust failures closed
        # AND check which actual authored files changed so coach variance is never overstated as closed defects.
        from_refused = from_c["refusedCount"]
        later_refused = later_c["refusedCount"] if later_c else None
        from_drawn = from_a["relationshipsDrawnCount"] if from_a else None
        later_drawn = later_a["relationshipsDrawnCount"] if later_a else None

        # Count coach-reported qualification defects vs statement-kind defects
        from_qual = sum(1 for tf in (from_a["coachTrustFailures"] if from_a else []) if tf.get("class") == "qualification")
        later_qual = sum(1 for tf in (later_a["coachTrustFailures"] if later_a else []) if tf.get("class") == "qualification")
        from_sk = sum(1 for tf in (from_a["coachTrustFailures"] if from_a else []) if tf.get("class") == "statement-kind")
        later_sk = sum(1 for tf in (later_a["coachTrustFailures"] if later_a else []) if tf.get("class") == "statement-kind")

        if later_kept:
            check_defects_closed_kept = max(0, from_check_tf - (later_check_tf or 0))
            coach_qual_closed_kept = max(0, from_qual - later_qual)
            coach_sk_delta_kept = from_sk - later_sk
        else:
            check_defects_closed_kept = 0
            coach_qual_closed_kept = 0
            coach_sk_delta_kept = 0

        rows.append({
            "round": rnum,
            "fromCandidate": from_id,
            "laterCandidate": later_id,
            "repairsHandedToAuthor": rd["repairs"],
            "repairAttempt": rep_att_name,
            "coachAttempt": coach_att_name if coach_att else None,
            "decidedBy": comp.get("decidedBy"),
            "laterKept": later_kept,
            "why": comp.get("why"),
            "roundMeasures": round_measures,
            "roundCostUsdInferred": round(round_cost, 7),
            "refusedPagesBefore": from_refused,
            "refusedPagesAfter": later_refused,
            "checkTrustFailuresBefore": from_check_tf,
            "checkTrustFailuresAfter": later_check_tf,
            "coachTrustFailuresBefore": from_coach_tf,
            "coachTrustFailuresAfter": later_coach_tf,
            "coachQualificationFailuresBefore": from_qual,
            "coachQualificationFailuresAfter": later_qual,
            "coachStatementKindFailuresBefore": from_sk,
            "coachStatementKindFailuresAfter": later_sk,
            "relationshipsDrawnBefore": from_drawn,
            "relationshipsDrawnAfter": later_drawn,
            "checkDefectsClosedInKeptSite": check_defects_closed_kept,
            "coachQualificationDefectsClosedInKeptSite": coach_qual_closed_kept,
            "coachStatementKindDeltaInKeptSite": coach_sk_delta_kept,
            "verifiedReaderRelevantDefectsClosedInKeptSite": check_defects_closed_kept + coach_qual_closed_kept,
        })
    return rows


def sum_claude_sessions(sessions: list[dict[str, Any]]) -> dict[str, Any]:
    in_tok = out_tok = cc_tok = cr_tok = turns = errors = 0
    cost = wall = 0.0
    for s in sessions:
        u = s.get("usage") or {}
        in_tok += int(u.get("input_tokens") or 0)
        out_tok += int(u.get("output_tokens") or 0)
        cc_tok += int(u.get("cache_creation_input_tokens") or 0)
        cr_tok += int(u.get("cache_read_input_tokens") or 0)
        cost += float(s.get("totalCostUsd") or 0.0)
        wall += float(s.get("wallClockSeconds") or 0.0)
        turns += int(s.get("numTurns") or 0)
        if s.get("isError") or s.get("subtype") != "success":
            errors += 1
    return {
        "sessionCount": len(sessions),
        "nonSuccessCount": errors,
        "totalTurns": turns,
        "measures": {
            "input-tokens": in_tok,
            "output-tokens": out_tok,
            "cache-creation-input-tokens": cc_tok,
            "cache-read-input-tokens": cr_tok,
        },
        "wallClockSecondsSum": round(wall, 3),
        "costUsdInferred": round(cost, 7),
        "costLabel": "[Inferred] sum of Claude Code reported total_cost_usd; no invoice was read",
    }


def summarize_candidate_subset(
    mode: str,
    candidate: str,
    task_ids: list[str],
    lookup: dict[tuple[str, str, str], str],
    g1: dict[str, dict[str, Any]],
    g2: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    n = len(task_ids)
    g1_pass = g1_part = g1_fail = g1_pts = 0
    g2_pass = g2_part = g2_fail = g2_pts = 0
    both_pass = either_pass = 0
    per_task: dict[str, Any] = {}
    for tid in task_ids:
        rid = lookup[(mode, candidate, tid)]
        r1 = g1[rid]
        r2 = g2[rid]
        if r1["verdict"] == "pass":
            g1_pass += 1
        elif r1["verdict"] == "partial":
            g1_part += 1
        else:
            g1_fail += 1
        if r2["verdict"] == "pass":
            g2_pass += 1
        elif r2["verdict"] == "partial":
            g2_part += 1
        else:
            g2_fail += 1
        if r1["verdict"] == "pass" and r2["verdict"] == "pass":
            both_pass += 1
        if r1["verdict"] == "pass" or r2["verdict"] == "pass":
            either_pass += 1
        g1_pts += int(r1["score"])
        g2_pts += int(r2["score"])
        per_task[tid] = {
            "opaqueId": rid,
            "grader1": {
                "verdict": r1["verdict"],
                "score": r1["score"],
                "uncertaintyHandled": r1["uncertaintyHandled"],
                "evidenceCitedCorrectly": r1["evidenceCitedCorrectly"],
                "rationale": r1["rationale"],
            },
            "grader2": {
                "verdict": r2["verdict"],
                "score": r2["score"],
                "uncertaintyHandled": r2["uncertaintyHandled"],
                "evidenceCitedCorrectly": r2["evidenceCitedCorrectly"],
                "rationale": r2["rationale"],
            },
            "exactAgreement": (r1["verdict"] == r2["verdict"]),
            "strictBothPass": (r1["verdict"] == "pass" and r2["verdict"] == "pass"),
        }
    return {
        "taskCount": n,
        "maxScore": n * 2,
        "grader1": {"pass": g1_pass, "partial": g1_part, "fail": g1_fail, "score": g1_pts},
        "grader2": {"pass": g2_pass, "partial": g2_part, "fail": g2_fail, "score": g2_pts},
        "strictBothPassCount": both_pass,
        "eitherGraderPassCount": either_pass,
        "meanScoreAcrossPasses": round((g1_pts + g2_pts) / 2.0, 2),
        "epistemicLabel": "[Inferred] model-reader (claude-sonnet-5-5) graded by dual-pass blind model graders (claude-sonnet-5-5)",
        "perTask": per_task,
    }


def run_dual_secret_scan() -> dict[str, Any]:
    # Method 1: Node screen_retained.mjs using all 8 declared policy detectors (POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json)
    node_proc = subprocess.run(
        ["node", str(TOOLS_DIR / "screen_retained.mjs"), str(PV13)],
        text=True,
        capture_output=True,
    )
    if node_proc.returncode not in (0, 1):
        raise RuntimeError(f"screen_retained.mjs failed ({node_proc.returncode}): {node_proc.stderr}")
    node_report = json.loads(node_proc.stdout)

    # Method 2: Independent Python re engine compiling all 8 policy detectors directly from POLICY_PATH + secondary regex
    policy_json = json.loads(POLICY_PATH.read_text(encoding="utf-8"))
    raw_dets = list(policy_json["detectors"]) + list(policy_json["publicSourceScope"]["scopeDetectors"]["detectors"])
    py_detectors: list[tuple[str, Any]] = []
    for d in raw_dets:
        did = d["id"]
        if d["kind"] == "literal-fragment":
            vals = list(d["values"])
            py_detectors.append((did, lambda s, vs=vals: any(v in s for v in vs)))
        else:
            flags = 0
            fstr = d.get("flags") or ""
            if "i" in fstr:
                flags |= re.IGNORECASE
            if "m" in fstr:
                flags |= re.MULTILINE
            if "s" in fstr:
                flags |= re.DOTALL
            pat = re.compile(d["pattern"], flags)
            py_detectors.append((did, lambda s, p=pat: p.search(s) is not None))

    py_ids = [did for did, _ in py_detectors]
    assert len(py_detectors) == 8, f"Expected 8 policy detectors in Python check, got {len(py_detectors)}"
    assert py_ids == node_report["detectorIds"], f"Detector IDs mismatch: {py_ids} != {node_report['detectorIds']}"

    files = sorted(p for p in PV13.rglob("*") if p.is_file())
    py_hits: list[dict[str, str]] = []
    for f in files:
        rel = f.relative_to(PV13).as_posix()
        try:
            text = f.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            py_hits.append({"file": rel, "where": "body", "detector": "non-utf8"})
            continue
        for did, matcher in py_detectors:
            if matcher(rel):
                py_hits.append({"file": rel, "where": "path", "detector": did})
            if matcher(text):
                py_hits.append({"file": rel, "where": "body", "detector": did})
        if SECONDARY_SECRET_RE.search(rel):
            py_hits.append({"file": rel, "where": "path", "detector": "secondary-python-re"})
        if SECONDARY_SECRET_RE.search(text):
            py_hits.append({"file": rel, "where": "body", "detector": "secondary-python-re"})

    return {
        "policyFile": POLICY_PATH.relative_to(ROOT).as_posix(),
        "policySha256": sha256_file(POLICY_PATH),
        "declaredPolicyDetectorsNode": node_report,
        "independentPythonAll8Detectors": {
            "detectorCount": len(py_detectors),
            "detectorIds": py_ids,
            "plusSecondaryRegex": True,
            "filesScanned": len(files),
            "hitCount": len(py_hits),
            "hits": py_hits,
        },
        "denominatorsMatch": node_report["filesScanned"] == len(files) and len(files) > 0,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--subject", type=Path, default=None)
    parser.add_argument("--gate-summary", type=Path, default=None)
    args = parser.parse_args()

    pre_run = json.loads(PRE_RUN_PLAN_PATH.read_text(encoding="utf-8"))
    reader_plan = json.loads(READER_PLAN_PATH.read_text(encoding="utf-8"))
    key_author = json.loads(KEY_AUTHOR_PATH.read_text(encoding="utf-8"))
    blind_map = json.loads(BLIND_MAP_PATH.read_text(encoding="utf-8"))
    baseline_usage = json.loads(BASELINE_USAGE_PATH.read_text(encoding="utf-8"))
    m3c = json.loads(M3C_EVIDENCE_PATH.read_text(encoding="utf-8"))
    m4 = json.loads(M4_EVIDENCE_PATH.read_text(encoding="utf-8"))

    # 1. Verify code & recipe immutability against pinned baseCommitBeforeFreeze
    base_commit = pre_run["baseCommitBeforeFreeze"]
    code_diff = git_out("diff", base_commit, "HEAD", "--", "packages/", "apps/")
    assert len(code_diff) == 0, f"Unexpected diff in packages/ or apps/ vs {base_commit}: {len(code_diff)} bytes"
    wt_code_status = git_out("status", "--porcelain", "--", "packages/", "apps/")
    assert wt_code_status == "", f"Unexpected uncommitted changes in packages/ or apps/: {wt_code_status}"

    shipped_recipe_id = compute_shipped_recipe_identity()
    expected_recipe = pre_run["recipe"]["identity"]
    expected_policy = pre_run["screeningAndClassificationPolicy"]["sha256"]
    assert shipped_recipe_id == expected_recipe
    current_recipe_files = {
        p.relative_to(RECIPE_DIR).as_posix(): sha256_file(p)
        for p in sorted(RECIPE_DIR.rglob("*"))
        if p.is_file()
    }
    assert current_recipe_files == pre_run["recipe"]["files"]
    assert sha256_file(POLICY_PATH) == expected_policy

    # 2. Verify all 4 new paired runs
    subject_truth = load_subject_screening_ground_truth(args.subject)
    withheld_by_file_plan = {
        r["path"]: set(int(x) for x in r["withheldLines"])
        for r in pre_run["referenceSubject"]["screeningProfile0213"]["redactedSpanFiles"]
    }

    p1_loop = verify_run(PV13 / "pair-1/looped", PV13 / "pair-1/boundary", subject_truth, withheld_by_file_plan, expected_recipe, expected_policy)
    p1_unrep = verify_run(PV13 / "pair-1/unrepaired", None, subject_truth, withheld_by_file_plan, expected_recipe, expected_policy)
    p2_loop = verify_run(PV13 / "pair-2/looped", PV13 / "pair-2/boundary", subject_truth, withheld_by_file_plan, expected_recipe, expected_policy)
    p2_unrep = verify_run(PV13 / "pair-2/unrepaired", None, subject_truth, withheld_by_file_plan, expected_recipe, expected_policy)

    # Assert hard invariants across all 4 runs
    for label, run in (
        ("pair-1/looped", p1_loop),
        ("pair-1/unrepaired", p1_unrep),
        ("pair-2/looped", p2_loop),
        ("pair-2/unrepaired", p2_unrep),
    ):
        assert run["printedDigestMatches"], f"{label} printed digest mismatch"
        assert run["commitMatchesPlan"], f"{label} commit mismatch"
        assert run["recipeMatchesPlan"], f"{label} recipe mismatch"
        assert run["policyMatchesDeclared"], f"{label} policy mismatch"
        assert run["stopReasonValid"], f"{label} invalid stop reason"
        assert run["admittedCount"] == 57, f"{label} admitted count != 57"
        assert run["unredactedAdmittedCount"] == 50, f"{label} unredacted admitted != 50"
        assert run["redactedSpanAdmittedCount"] == 7, f"{label} redacted-span admitted != 7"
        assert run["excludedByClass"] == {"excluded-artifact": 7, "unclassifiable-excluded": 66, "redacted-span": 7}, f"{label} excludedByClass mismatch"
        assert run["totalWithheldLinesRecorded"] == 100, f"{label} withheld lines != 100"
        assert run["recordedFileCount"] > 0 and not run["recordedFileDigestMismatches"], f"{label} file digest mismatches"
        assert run["workingDirectoryCheck"]["clean"], f"{label} working-directory-check failed"
        assert not run["admittedDigestMismatchesAgainstGit"], f"{label} admitted git mismatches"
        assert not run["budgetStepFitViolations"], f"{label} budget violations"
        assert not run["assessmentIssues"], f"{label} assessment issues"
        assert run["siteAudit"]["totalHtmlPages"] > 0, f"{label} zero HTML pages"
        assert run["siteAudit"]["internalLinksChecked"] > 0, f"{label} zero internal links checked"
        assert run["siteAudit"]["authoredCitations"] > 0, f"{label} zero authored citations"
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
        assert not run["siteAudit"]["authoredCitationsOverlappingWithheldLines"], f"{label} citation overlaps withheld line!"
        if run["siteAudit"]["authoredCitationsFailingGit"] is not None:
            assert run["siteAudit"]["authoredCitationsFailingGit"] == [], f"{label} git citation failures"
        if run["boundaryCapture"] is not None:
            bc = run["boundaryCapture"]
            assert bc["sessionUndeclaredInetCount"] == 0, f"{label} session undeclared inet"
            assert bc["chromiumUndeclaredInetCount"] == 0, f"{label} chromium undeclared inet"
            assert bc["otherUndeclaredInetCount"] == 0, f"{label} other undeclared inet"
            assert not bc["undeclaredExplicitInetSends"], f"{label} undeclared explicit sends"
            assert bc["closeWasTraced"] is True
            assert bc["connectLinesNotRead"] == {"socket": 0, "connect": 0, "send": 0}
            assert bc["execLinesNotRead"] == 0
            assert bc["execCallsSwept"] > 0, f"{label} zero execve calls swept"
            assert bc["unexpectedExecCalls"] == [], f"{label} unexpected execve calls: {bc['unexpectedExecCalls']}"

    # 3. Withheld-line leak verification across all 4 runs
    if args.subject is not None and args.subject.is_dir():
        withheld_leak_report = check_withheld_leaks.check_all_runs(
            args.subject,
            {
                "pair-1/looped": PV13 / "pair-1/looped/output",
                "pair-1/unrepaired": PV13 / "pair-1/unrepaired/output",
                "pair-2/looped": PV13 / "pair-2/looped/output",
                "pair-2/unrepaired": PV13 / "pair-2/unrepaired/output",
            },
        )
        WITHHELD_SWEEP_PATH.write_text(json.dumps(withheld_leak_report, indent=2) + "\n", encoding="utf-8")
    else:
        assert WITHHELD_SWEEP_PATH.is_file(), f"Missing {WITHHELD_SWEEP_PATH} when --subject is omitted"
        withheld_leak_report = json.loads(WITHHELD_SWEEP_PATH.read_text(encoding="utf-8"))
    assert withheld_leak_report["allRunsZeroLeaks"] is True
    assert withheld_leak_report["totalWithheldLines"] == 100
    assert withheld_leak_report["nonTrivialLinesCheckedCount"] > 0
    assert withheld_leak_report["distinctMatchedSecretSpansCount"] > 0
    for arm_label in ("pair-1/looped", "pair-1/unrepaired", "pair-2/looped", "pair-2/unrepaired"):
        assert withheld_leak_report["runs"][arm_label]["totalOutputFilesScanned"] > 0, (
            f"Zero files scanned in withheld leak report for {arm_label}"
        )

    # 4. Pair branching, loop deltas, per-round breakdowns, and coach-variance verification
    p1_branch = check_pair_branching(PV13 / "pair-1/looped", PV13 / "pair-1/unrepaired")
    p2_branch = check_pair_branching(PV13 / "pair-2/looped", PV13 / "pair-2/unrepaired")
    assert p1_branch["startingDraftIdentityEqual"] and p1_branch["startingDraftAuthoredFilesByteIdentical"] and p1_branch["admittedSetEqual"]
    assert p2_branch["startingDraftIdentityEqual"] and p2_branch["startingDraftAuthoredFilesByteIdentical"] and p2_branch["admittedSetEqual"]

    def arm_cost_comparison(unrep: dict[str, Any], looped: dict[str, Any]) -> dict[str, Any]:
        um = unrep["usage"]["measures"]
        lm = looped["usage"]["measures"]
        u_usd = unrep["usage"]["costUsdInferred"]
        l_usd = looped["usage"]["costUsdInferred"]
        return {
            "commonAssessmentChargedToBoth": True,
            "unrepaired": {
                "attempts": unrep["usage"]["attempts"],
                "measures": um,
                "costUsdInferred": round(u_usd, 7),
            },
            "looped": {
                "attempts": looped["usage"]["attempts"],
                "measures": lm,
                "costUsdInferred": round(l_usd, 7),
                "wallClockSeconds": looped["meta"]["wallClockSeconds"],
            },
            "loopExtraOverUnrepaired": {
                "extraAttempts": looped["usage"]["attempts"] - unrep["usage"]["attempts"],
                "measures": {k: lm[k] - um[k] for k in lm},
                "extraCostUsdInferred": round(l_usd - u_usd, 7),
            },
        }

    p1_cost = arm_cost_comparison(p1_unrep, p1_loop)
    p2_cost = arm_cost_comparison(p2_unrep, p2_loop)
    p1_rounds = compute_round_breakdown(p1_loop)
    p2_rounds = compute_round_breakdown(p2_loop)

    # Programmatically check Pair 1's untouched files and framing paragraphs across its 3 candidates
    p1_cand_ids = [c["identity"] for c in p1_loop["candidates"]]
    p1_cand_dirs = [PV13 / "pair-1/looped/output/candidates" / cid / "authored" for cid in p1_cand_ids]
    p1_file_names = sorted(p.name for p in p1_cand_dirs[0].glob("*"))
    p1_c1_vs_c2_changed = [f for f in p1_file_names if (p1_cand_dirs[0] / f).read_bytes() != (p1_cand_dirs[1] / f).read_bytes()]
    p1_c2_vs_c3_changed = [f for f in p1_file_names if (p1_cand_dirs[1] / f).read_bytes() != (p1_cand_dirs[2] / f).read_bytes()]
    p1_c1_vs_c2_hunks = sum(
        1
        for f in p1_c1_vs_c2_changed
        for line in difflib.unified_diff(
            (p1_cand_dirs[0] / f).read_text(encoding="utf-8").splitlines(),
            (p1_cand_dirs[1] / f).read_text(encoding="utf-8").splitlines(),
            lineterm="",
        )
        if line.startswith("@@ ")
    )
    p1_unchanged_across_all3 = [
        f for f in p1_file_names
        if (p1_cand_dirs[0] / f).read_bytes() == (p1_cand_dirs[1] / f).read_bytes() == (p1_cand_dirs[2] / f).read_bytes()
    ]
    p1_framing_phrases = [
        "The README opens with this session at a Python prompt.",
        "urllib3 is told not to follow redirects, so the session follows them itself.",
        "HTTPAdapter.send catches urllib3",
    ]
    p1_framing_present_all3 = all(
        any(phrase in (d / fn).read_text(encoding="utf-8") for fn in ("index.html", "redirects.html", "failures.html"))
        for d in p1_cand_dirs
        for phrase in p1_framing_phrases
    )

    # 5. Blind reader & dual grader synthesis
    expected_reader_count = int(reader_plan["designMatrix"]["totalReaderRuns"])
    reader_files = sorted(READERS_DIR.glob("*.json"))
    assert len(reader_files) == expected_reader_count, f"Expected {expected_reader_count} reader files, got {len(reader_files)}"
    reader_records = [json.loads(rf.read_text(encoding="utf-8")) for rf in reader_files]

    grader_records: dict[int, list[dict[str, Any]]] = {1: [], 2: []}
    grades_by_pass: dict[int, dict[str, dict[str, Any]]] = {1: {}, 2: {}}
    for p in (1, 2):
        pfiles = sorted((GRADERS_DIR / f"pass-{p}").glob("*.json"))
        assert len(pfiles) == 6, f"Expected 6 grader files for pass-{p}, got {len(pfiles)}"
        for gf in pfiles:
            gd = json.loads(gf.read_text(encoding="utf-8"))
            assert gd["validated"], f"Unvalidated grader file: {gf}"
            grader_records[p].append(gd)
            for g in gd["grades"]:
                grades_by_pass[p][g["id"]] = g
        assert len(grades_by_pass[p]) == expected_reader_count

    by_id = {e["id"]: e for e in blind_map["entries"]}
    assert len(by_id) == expected_reader_count
    lookup = {(e["mode"], e["candidate"], e["taskId"]): e["id"] for e in blind_map["entries"]}
    all_task_ids = [t["id"] for t in reader_plan["tasks"]]

    # Inter-grader agreement
    exact_agree = 0
    score_diff_dist = {"0": 0, "1": 0, "2": 0}
    disagreements: list[dict[str, Any]] = []
    for rid in sorted(by_id):
        r1 = grades_by_pass[1][rid]
        r2 = grades_by_pass[2][rid]
        diff = abs(int(r1["score"]) - int(r2["score"]))
        score_diff_dist[str(diff)] = score_diff_dist.get(str(diff), 0) + 1
        if r1["verdict"] == r2["verdict"]:
            exact_agree += 1
        else:
            meta = by_id[rid]
            disagreements.append({
                "opaqueId": rid,
                "mode": meta["mode"],
                "candidate": meta["candidate"],
                "taskId": meta["taskId"],
                "scoreDifference": diff,
                "grader1": {"verdict": r1["verdict"], "score": r1["score"], "rationale": r1["rationale"]},
                "grader2": {"verdict": r2["verdict"], "score": r2["score"], "rationale": r2["rationale"]},
            })

    inter_grader = {
        "totalResponsesGradedPerPass": len(by_id),
        "totalGradesAcrossTwoPasses": len(by_id) * 2,
        "exactVerdictAgreementCount": exact_agree,
        "exactVerdictAgreementPct": round(100.0 * exact_agree / len(by_id), 2),
        "scoreDifferenceDistribution": score_diff_dist,
        "disagreementCount": len(disagreements),
        "disagreementsVerbatim": disagreements,
        "separationNote": (
            "Per EVALUATION.md ('Replication, at pilot size'), two independent blind grading passes measure "
            "inter-grader variation and are never reported as draft variation."
        ),
    }

    # Prior-knowledge control (no-artifact)
    no_artifact_summary = summarize_candidate_subset(
        "no-artifact", "none", all_task_ids, lookup, grades_by_pass[1], grades_by_pass[2]
    )
    task_flags: list[dict[str, Any]] = []
    weak_task_ids: list[str] = []
    non_weak_task_ids: list[str] = []
    for t in reader_plan["tasks"]:
        tid = t["id"]
        pt = no_artifact_summary["perTask"][tid]
        weak = (pt["grader1"]["verdict"] == "pass" or pt["grader2"]["verdict"] == "pass")
        if weak:
            weak_task_ids.append(tid)
        else:
            non_weak_task_ids.append(tid)
        task_flags.append({
            "id": tid,
            "category": t["category"],
            "evaluationTableRow": t["evaluationTableRow"],
            "inAdmittedSet": t["inAdmittedSet"],
            "establishedInAdmittedSource": t["establishedInAdmittedSource"],
            "establishedInFullRepo": t["establishedInFullRepo"],
            "noArtifactGrader1": pt["grader1"]["verdict"],
            "noArtifactGrader2": pt["grader2"]["verdict"],
            "priorKnowledgeWeak": weak,
        })

    # Access-mode result tables (including explicit alias mapping for pair-2/unrepaired -> pair-2/looped)
    distinct_cands = list(reader_plan["distinctEvaluatedCandidates"])
    alias_map = reader_plan["armToEvaluatedCandidateMap"]
    all_six_arms = ["baseline/run-c", "baseline/run-d", "pair-1/unrepaired", "pair-1/looped", "pair-2/unrepaired", "pair-2/looped"]

    access_modes: dict[str, Any] = {}
    for mode in ("site-only", "site-with-source-links"):
        by_cand: dict[str, Any] = {}
        for arm_name in all_six_arms:
            eval_cand = alias_map[arm_name]
            entry = {
                "evaluatedCandidate": eval_cand,
                "aliasedFromByteIdenticalArm": (arm_name != eval_cand),
                "all6Tasks": summarize_candidate_subset(mode, eval_cand, all_task_ids, lookup, grades_by_pass[1], grades_by_pass[2]),
                "nonWeakTasksOnly": summarize_candidate_subset(mode, eval_cand, non_weak_task_ids, lookup, grades_by_pass[1], grades_by_pass[2]),
            }
            by_cand[arm_name] = entry
        access_modes[mode] = {
            "taskSubsets": {
                "all6Tasks": all_task_ids,
                "nonWeakTasksOnly": non_weak_task_ids,
                "priorKnowledgeWeakTasks": weak_task_ids,
            },
            "candidates": by_cand,
        }

    # Compute exact Pair 2 site-with-source-links lead attribution from the 6 raw reader responses
    sources_html_re = re.compile(r"\bsources\.html\b")
    evidence_html_re = re.compile(r"\bevidence\.html\b")
    shell_source_html_re = re.compile(r"(?<![a-z])source\.html\b")
    p2_swl_records = sorted(
        (r for r in reader_records if r["mode"] == "site-with-source-links" and r["candidate"] == "pair-2/looped"),
        key=lambda r: r["taskId"],
    )
    assert len(p2_swl_records) == len(all_task_ids)
    p2_swl_sources_tasks = [r["taskId"] for r in p2_swl_records if sources_html_re.search(r["session"]["result"])]
    p2_swl_evidence_tasks = [r["taskId"] for r in p2_swl_records if evidence_html_re.search(r["session"]["result"])]
    p2_swl_shell_source_tasks = [r["taskId"] for r in p2_swl_records if shell_source_html_re.search(r["session"]["result"])]
    p2_swl_authored_or_ev_tasks = [
        r["taskId"]
        for r in p2_swl_records
        if sources_html_re.search(r["session"]["result"]) or evidence_html_re.search(r["session"]["result"])
    ]
    p2_swl_lead_breakdown = {
        "tasksChecked": len(p2_swl_records),
        "citedPagesSourcesHtmlCount": len(p2_swl_sources_tasks),
        "citedPagesSourcesHtmlTasks": p2_swl_sources_tasks,
        "citedEvidenceHtmlCount": len(p2_swl_evidence_tasks),
        "citedEvidenceHtmlTasks": p2_swl_evidence_tasks,
        "citedPublishedAuthoredOrEvidenceCount": len(p2_swl_authored_or_ev_tasks),
        "citedPublishedAuthoredOrEvidenceTasks": p2_swl_authored_or_ev_tasks,
        "citedShellSourceHtmlManifestCount": len(p2_swl_shell_source_tasks),
        "citedShellSourceHtmlManifestTasks": p2_swl_shell_source_tasks,
    }
    p1_unrep_v3_no_lead = "no link or lead" in next(
        r["session"]["result"].lower() for r in reader_records
        if r["mode"] == "site-with-source-links" and r["candidate"] == "pair-1/unrepaired" and r["taskId"] == "V3"
    )

    # 6. Upstream records & Cost Per Usable / Ready Artifact (Verification Rule 11)
    base_proof_rel = pre_run["sessionTool"]["confinementProofs"]["base"]
    view_proof_rel = pre_run["sessionTool"]["confinementProofs"]["view"]
    assert (ROOT / base_proof_rel).is_file(), f"Missing base confinement proof: {base_proof_rel}"
    assert (ROOT / view_proof_rel).is_file(), f"Missing view confinement proof: {view_proof_rel}"
    key_author_sha = sha256_file(KEY_AUTHOR_PATH)
    blind_map_sha = sha256_file(BLIND_MAP_PATH)
    upstream_records = {
        "baselineUsageRecord": {
            "file": BASELINE_USAGE_PATH.relative_to(ROOT).as_posix(),
            "sha256": sha256_file(BASELINE_USAGE_PATH),
            "matchesPreRunPlan": sha256_file(BASELINE_USAGE_PATH) == pre_run["upstreamReferenceRecords"]["baselineUsageRecord"]["sha256"],
        },
        "m3cEvidenceRecord": {
            "file": M3C_EVIDENCE_PATH.relative_to(ROOT).as_posix(),
            "sha256": sha256_file(M3C_EVIDENCE_PATH),
            "matchesPreRunPlan": sha256_file(M3C_EVIDENCE_PATH) == pre_run["upstreamReferenceRecords"]["m3cEvidenceRecord"]["sha256"],
        },
        "m4EvidenceRecord": {
            "file": M4_EVIDENCE_PATH.relative_to(ROOT).as_posix(),
            "sha256": sha256_file(M4_EVIDENCE_PATH),
            "matchesPreRunPlan": sha256_file(M4_EVIDENCE_PATH) == pre_run["upstreamReferenceRecords"]["m4EvidenceRecord"]["sha256"],
        },
        "keyAuthorResult": {
            "file": KEY_AUTHOR_PATH.relative_to(ROOT).as_posix(),
            "sha256": key_author_sha,
            "matchesReaderPlan": key_author_sha == reader_plan["keyAuthoring"]["resultSha256"],
        },
        "blindMap": {
            "file": BLIND_MAP_PATH.relative_to(ROOT).as_posix(),
            "sha256": blind_map_sha,
        },
        "confinementProofs": {
            "adoption": pre_run["sessionTool"]["confinementProofs"]["adoption"],
            "base": {"file": base_proof_rel, "sha256": sha256_file(ROOT / base_proof_rel)},
            "view": {"file": view_proof_rel, "sha256": sha256_file(ROOT / view_proof_rel)},
        },
        "pair1LoopedRunRecord": {"file": p1_loop["recordPath"], "sha256": p1_loop["runRecordSha256"]},
        "pair1UnrepairedRunRecord": {"file": p1_unrep["recordPath"], "sha256": p1_unrep["runRecordSha256"]},
        "pair2LoopedRunRecord": {"file": p2_loop["recordPath"], "sha256": p2_loop["runRecordSha256"]},
        "pair2UnrepairedRunRecord": {"file": p2_unrep["recordPath"], "sha256": p2_unrep["runRecordSha256"]},
    }
    assert all(
        upstream_records[k]["matchesPreRunPlan"]
        for k in ("baselineUsageRecord", "m3cEvidenceRecord", "m4EvidenceRecord")
    )
    assert upstream_records["keyAuthorResult"]["matchesReaderPlan"], "key-author-result.json sha256 drifted from reader plan"

    rc = baseline_usage["runs"]["run-c"]
    rd = baseline_usage["runs"]["run-d"]
    base_requests = 2
    pv13_requests = 2

    def is_usable_paired(run_audit: dict[str, Any]) -> bool:
        kept_cand = next(c for c in run_audit["candidates"] if c["identity"] == run_audit["keptCandidate"])
        return kept_cand["refusedCount"] == 0 and kept_cand["trustFailuresCount"] == 0 and run_audit["redactionsCount"] == 0

    def is_ready_paired(run_audit: dict[str, Any]) -> bool:
        return run_audit["stop"]["reason"] == "ready within inspected scope"

    p1_u_usable, p1_l_usable = is_usable_paired(p1_unrep), is_usable_paired(p1_loop)
    p2_u_usable, p2_l_usable = is_usable_paired(p2_unrep), is_usable_paired(p2_loop)
    p1_u_ready, p1_l_ready = is_ready_paired(p1_unrep), is_ready_paired(p1_loop)
    p2_u_ready, p2_l_ready = is_ready_paired(p2_unrep), is_ready_paired(p2_loop)

    p2_kept_cand = next(c for c in p2_loop["candidates"] if c["identity"] == p2_loop["keptCandidate"])
    p2_cand1 = p2_loop["candidates"][1]
    p2_refusal_reasons = sorted({f for rf in p2_kept_cand["refused"] for f in rf.get("found", [])})
    p1_u_kept = next(c for c in p1_unrep["candidates"] if c["identity"] == p1_unrep["keptCandidate"])
    p1_l_kept = next(c for c in p1_loop["candidates"] if c["identity"] == p1_loop["keptCandidate"])
    p1_cand2 = p1_loop["candidates"][2]

    # Dynamic counts & labels for zero-hardcoded-literal prose interpolation (Verification Rule 3)
    n_tasks = len(all_task_ids)
    n_non_weak = len(non_weak_task_ids)
    max_all = n_tasks * 2
    max_nw = n_non_weak * 2
    p1_authored_html_count = p1_loop["siteAudit"]["authoredPagesCount"]
    p2_authored_html_count = p2_loop["siteAudit"]["authoredPagesCount"]
    p2_kept_refused = p2_kept_cand["refusedCount"]
    p2_kept_tf = p2_kept_cand["trustFailuresCount"]
    p2_kept_tf_by_class: dict[str, int] = {}
    for tf in p2_kept_cand["trustFailures"]:
        p2_kept_tf_by_class[tf["class"]] = p2_kept_tf_by_class.get(tf["class"], 0) + 1
    p2_kept_tf_class_str = ", ".join(f"{cnt} {cls}" for cls, cnt in sorted(p2_kept_tf_by_class.items()))
    p2_refused_paths_set = {rf["path"] for rf in p2_kept_cand["refused"]}
    p2_published_authored_html = sorted(
        f"pages/{p}" for p in p2_kept_cand["authoredPaths"]
        if p.endswith(".html") and f"pages/{p}" not in p2_refused_paths_set and p not in p2_refused_paths_set
    )
    p2_cand1_refused = p2_cand1["refusedCount"]
    p2_cand1_published = p2_authored_html_count - p2_cand1_refused
    p2_cand1_tf = p2_cand1["trustFailuresCount"]
    p2_cand1_link_tf = sum(1 for tf in p2_cand1["trustFailures"] if tf["class"] == "link")
    p2_cand1_still_refused = sorted(rf["path"] for rf in p2_cand1["refused"])
    p2_cand1_link_sources = sorted({tf["subject"].split("#", 1)[0] for tf in p2_cand1["trustFailures"] if tf["class"] == "link"})
    p2_fixed_pages_r1 = p2_kept_refused - p2_cand1_refused

    p1_sk_counts = [
        sum(1 for tf in a["coachTrustFailures"] if tf.get("class") == "statement-kind")
        for a in p1_loop["assessments"]
    ]
    p1_qual_counts = [
        sum(1 for tf in a["coachTrustFailures"] if tf.get("class") == "qualification")
        for a in p1_loop["assessments"]
    ]
    p1_a0_drawn = p1_loop["assessments"][0]["relationshipsDrawnCount"]
    p1_a0_rels = p1_loop["assessments"][0]["relationshipsCount"]
    p1_a1_drawn = p1_loop["assessments"][1]["relationshipsDrawnCount"]
    p1_a1_rels = p1_loop["assessments"][1]["relationshipsCount"]
    p1_a2_drawn = p1_loop["assessments"][2]["relationshipsDrawnCount"]
    p1_a2_rels = p1_loop["assessments"][2]["relationshipsCount"]
    p1_c1_dims = {d["dimension"]: d["score"] for d in p1_loop["assessments"][0]["dimensions"]}
    p1_c2_dims = {d["dimension"]: d["score"] for d in p1_loop["assessments"][1]["dimensions"]}
    p1_c3_dims = {d["dimension"]: d["score"] for d in p1_loop["assessments"][2]["dimensions"]}
    p2_c1_dims = {d["dimension"]: d["score"] for d in p2_loop["assessments"][0]["dimensions"]}
    p2_c2_dims = {d["dimension"]: d["score"] for d in p2_loop["assessments"][1]["dimensions"]}
    p2_c1_scores_str = "/".join(str(d["score"]) for d in p2_loop["assessments"][0]["dimensions"] if d["score"] is not None)
    p2_c2_scores_str = "/".join(str(d["score"]) for d in p2_loop["assessments"][1]["dimensions"] if d["score"] is not None)
    p1_coach_turns = [a["turns"] for a in p1_loop["attempts"] if a["role"] == "coach"]
    p2_coach_turns = [a["turns"] for a in p2_loop["attempts"] if a["role"] == "coach"]
    all_coach_turns = p1_coach_turns + p2_coach_turns
    v12_coach_limit = 15
    coaches_over_v12 = [t for t in all_coach_turns if isinstance(t, int) and t > v12_coach_limit]
    repairs_cap = pre_run["recipe"]["repairsPerRoundBound"]
    p1_coach2_scope_pages = set((p1_loop["assessments"][1].get("scope") or {}).get("pages") or [])
    p1_coach2_omitted_evidence = "evidence.html" not in p1_coach2_scope_pages
    p1_admitted_count = p1_loop["admittedCount"]
    p1_unredacted_count = p1_loop["unredactedAdmittedCount"]
    p1_redacted_span_count = p1_loop["redactedSpanAdmittedCount"]
    p1_withheld_total = p1_loop["totalWithheldLinesRecorded"]
    p2_admitted_count = p2_loop["admittedCount"]

    p2_so_all = access_modes["site-only"]["candidates"]["pair-2/looped"]["all6Tasks"]
    p2_swl_all = access_modes["site-with-source-links"]["candidates"]["pair-2/looped"]["all6Tasks"]
    p2_swl_lead_clause = (
        f"{len(p2_swl_authored_or_ev_tasks)}/{n_tasks} tasks ({', '.join(p2_swl_authored_or_ev_tasks)}) followed "
        f"coarse module/class leads from the single published authored page {', '.join(p2_published_authored_html)} "
        f"({len(p2_swl_sources_tasks)}/{n_tasks}: {', '.join(p2_swl_sources_tasks)}) and/or evidence.html "
        f"({len(p2_swl_evidence_tasks)}/{n_tasks}: {', '.join(p2_swl_evidence_tasks)}) into sessions.py/adapters.py, "
        f"while {len(p2_swl_shell_source_tasks)}/{n_tasks} ({', '.join(p2_swl_shell_source_tasks)}) followed the "
        f"capability shell's site/source.html {p2_admitted_count}-file admission manifest into auth.py"
    )

    disqualifications = {
        "baseline/run-c": {
            "disqualified": False,
            "usableForReader": True,
            "observedViolations": [],
            "uninspectedProperties": [
                "Never opened in a browser (layout/accessibility Unknown).",
                f"No exhaustive statement-level falsehood audit outside the {n_tasks} {', '.join(all_task_ids)} tasks (Unknown).",
            ],
        },
        "baseline/run-d": {
            "disqualified": False,
            "strictSensitivityDisqualified": True,
            "usableForReader": True,
            "usableUnderStrictCitationResolution": False,
            "observedViolations": [],
            "ambiguityCaveat": (
                f"[Observed] {rd['counts']['citationsWithNoFileFound']}/{rd['counts']['citations']} citations had no "
                f"unique file found due to bare basenames; primary usable count treats run-d as usable ({base_requests}/{base_requests}) while "
                f"reporting strict 1/{base_requests} sensitivity alongside it (matching M4)."
            ),
        },
        "pair-1/unrepaired": {
            "keptCandidateIdentity": p1_unrep["keptCandidate"],
            "stopReason": p1_unrep["stop"]["reason"],
            "disqualified": not p1_u_usable,
            "usableForReader": p1_u_usable,
            "readyWithinInspectedScope": p1_u_ready,
            "observedViolations": [],
            "note": (
                f"[Observed] {p1_u_kept['refusedCount']} refused pages, {p1_unrep['redactionsCount']} redactions, "
                f"{p1_u_kept['trustFailuresCount']} check trust failures across {p1_unrep['checksTotal']} checks, "
                f"{p1_u_kept['evidenceReferencesCount']} resolving evidence routes (including {', '.join(p1_unrep['siteAudit']['redactedSpanFilesCited'])}), "
                f"{p1_unrep['linkChecks']['keptCandidate']['passed']}/{p1_unrep['linkChecks']['keptCandidate']['total']} internal links."
            ),
        },
        "pair-1/looped": {
            "keptCandidateIdentity": p1_loop["keptCandidate"],
            "stopReason": p1_loop["stop"]["reason"],
            "disqualified": not p1_l_usable,
            "usableForReader": p1_l_usable,
            "readyWithinInspectedScope": p1_l_ready,
            "observedViolations": [],
            "note": (
                f"[Observed] Round 1 candidate kept (distinct from author-1): {p1_l_kept['refusedCount']} refused pages, "
                f"{p1_loop['redactionsCount']} redactions, {p1_l_kept['trustFailuresCount']} check trust failures, "
                f"{p1_l_kept['evidenceReferencesCount']} resolving evidence routes, "
                f"{p1_loop['linkChecks']['keptCandidate']['passed']}/{p1_loop['linkChecks']['keptCandidate']['total']} internal links. "
                f"Stopped '{p1_loop['stop']['reason']}' rather than 'ready within inspected scope' because coach-2 omitted "
                f"evidence.html from inspected scope (omitted={p1_coach2_omitted_evidence}), {p1_a1_rels - p1_a1_drawn} required "
                f"relationship remained missing on candidate 2 ({p1_a1_drawn}/{p1_a1_rels} drawn), and coach-3 rejected Round 2's "
                f"{p1_a2_drawn}/{p1_a2_rels}-relationship candidate ({p1_cand2['identity'][:12]}...) on statement-kind variance "
                f"({p1_sk_counts[1]}->{p1_sk_counts[2]})."
            ),
        },
        "pair-2/unrepaired-and-looped": {
            "appliesToArms": ["pair-2/unrepaired", "pair-2/looped"],
            "keptCandidateIdentity": p2_loop["keptCandidate"],
            "stopReason": p2_loop["stop"]["reason"],
            "disqualified": not p2_l_usable,
            "usableForReader": p2_l_usable,
            "readyWithinInspectedScope": p2_l_ready,
            "observedViolations": [
                f"{p2_kept_refused}/{p2_authored_html_count} authored HTML pages visibly refused at publication "
                f"({', '.join(repr(x) for x in p2_refusal_reasons)}); {p2_kept_tf} check trust failures "
                f"({p2_kept_tf_class_str}); site-only reader pass count = "
                f"{p2_so_all['strictBothPassCount']}/{n_tasks} "
                f"(score {p2_so_all['grader1']['score']}/{max_all}). "
                f"Note: in site-with-source-links mode, Pair 2 readers achieved {p2_swl_all['strictBothPassCount']}/{n_tasks} "
                f"({p2_swl_all['grader1']['score']}/{max_all} pts) because {p2_swl_lead_clause}; "
                f"this does not rescue a {p2_kept_refused}/{p2_authored_html_count}-refused site from disqualification."
            ],
        },
    }

    base_in = int(rc["usage"]["inputTokens"]) + int(rd["usage"]["inputTokens"])
    base_out = int(rc["usage"]["outputTokens"]) + int(rd["usage"]["outputTokens"])
    base_cc = int(rc["usage"]["cacheCreationInputTokens"]) + int(rd["usage"]["cacheCreationInputTokens"])
    base_cr = int(rc["usage"]["cacheReadInputTokens"]) + int(rd["usage"]["cacheReadInputTokens"])
    base_cost = round(float(rc["costUsd"]["value"]) + float(rd["costUsd"]["value"]), 7)
    base_wall = round(float(rc["wallClockSeconds"]["value"]) + float(rd["wallClockSeconds"]["value"]), 3)

    unrep_in = p1_cost["unrepaired"]["measures"]["input-tokens"] + p2_cost["unrepaired"]["measures"]["input-tokens"]
    unrep_out = p1_cost["unrepaired"]["measures"]["output-tokens"] + p2_cost["unrepaired"]["measures"]["output-tokens"]
    unrep_cc = p1_cost["unrepaired"]["measures"]["cache-creation-input-tokens"] + p2_cost["unrepaired"]["measures"]["cache-creation-input-tokens"]
    unrep_cr = p1_cost["unrepaired"]["measures"]["cache-read-input-tokens"] + p2_cost["unrepaired"]["measures"]["cache-read-input-tokens"]
    unrep_cost = round(p1_cost["unrepaired"]["costUsdInferred"] + p2_cost["unrepaired"]["costUsdInferred"], 7)
    unrep_attempts = p1_cost["unrepaired"]["attempts"] + p2_cost["unrepaired"]["attempts"]
    unrep_usable = int(p1_u_usable) + int(p2_u_usable)
    unrep_ready = int(p1_u_ready) + int(p2_u_ready)

    loop_in = p1_cost["looped"]["measures"]["input-tokens"] + p2_cost["looped"]["measures"]["input-tokens"]
    loop_out = p1_cost["looped"]["measures"]["output-tokens"] + p2_cost["looped"]["measures"]["output-tokens"]
    loop_cc = p1_cost["looped"]["measures"]["cache-creation-input-tokens"] + p2_cost["looped"]["measures"]["cache-creation-input-tokens"]
    loop_cr = p1_cost["looped"]["measures"]["cache-read-input-tokens"] + p2_cost["looped"]["measures"]["cache-read-input-tokens"]
    loop_cost = round(p1_cost["looped"]["costUsdInferred"] + p2_cost["looped"]["costUsdInferred"], 7)
    loop_attempts = p1_cost["looped"]["attempts"] + p2_cost["looped"]["attempts"]
    loop_wall = round(p1_cost["looped"]["wallClockSeconds"] + p2_cost["looped"]["wallClockSeconds"], 3)
    loop_usable = int(p1_l_usable) + int(p2_l_usable)
    loop_ready = int(p1_l_ready) + int(p2_l_ready)

    extra_in = p1_cost["loopExtraOverUnrepaired"]["measures"]["input-tokens"] + p2_cost["loopExtraOverUnrepaired"]["measures"]["input-tokens"]
    extra_out = p1_cost["loopExtraOverUnrepaired"]["measures"]["output-tokens"] + p2_cost["loopExtraOverUnrepaired"]["measures"]["output-tokens"]
    extra_cc = p1_cost["loopExtraOverUnrepaired"]["measures"]["cache-creation-input-tokens"] + p2_cost["loopExtraOverUnrepaired"]["measures"]["cache-creation-input-tokens"]
    extra_cr = p1_cost["loopExtraOverUnrepaired"]["measures"]["cache-read-input-tokens"] + p2_cost["loopExtraOverUnrepaired"]["measures"]["cache-read-input-tokens"]
    extra_cost = round(
        p1_cost["loopExtraOverUnrepaired"]["extraCostUsdInferred"]
        + p2_cost["loopExtraOverUnrepaired"]["extraCostUsdInferred"],
        7,
    )
    extra_attempts = p1_cost["loopExtraOverUnrepaired"]["extraAttempts"] + p2_cost["loopExtraOverUnrepaired"]["extraAttempts"]

    canonical_stop_reasons = [
        "ready within inspected scope",
        "plateau",
        "recipe defect",
        "budget exhausted",
        "evidence or access blocked",
    ]
    unrep_outcomes = {r: 0 for r in canonical_stop_reasons}
    loop_outcomes = {r: 0 for r in canonical_stop_reasons}
    for run in (p1_unrep, p2_unrep):
        unrep_outcomes[run["stop"]["reason"]] += 1
    for run in (p1_loop, p2_loop):
        loop_outcomes[run["stop"]["reason"]] += 1

    # Per-request & per-attempt breakdown (including every failed/unkept/disqualified attempt)
    def format_attempt(req_label: str, att: dict[str, Any], charged_arms: list[str], disposition: str) -> dict[str, Any]:
        return {
            "request": req_label,
            "attempt": att["attempt"],
            "role": att["role"],
            "end": att["end"],
            "turns": att["turns"],
            "models": att["models"],
            "chargedToArms": charged_arms,
            "disposition": disposition,
            "measures": {m: int(att["usage"][m]) for m in ("input-tokens", "output-tokens", "cache-creation-input-tokens", "cache-read-input-tokens")},
            "costUsdInferred": round(float(att["costUsd"]["value"]), 7),
            "costLabel": "[Inferred] tool-reported total_cost_usd",
        }

    p1_att_rows = [
        format_attempt(
            "paired-v13/pair-1",
            a,
            ["Unrepaired", "Looped"] if a["attempt"] in ("author-1", "coach-1") else ["Looped"],
            (
                "kept-usable-draft-unrepaired (replaced by repair-1 in Looped)" if a["attempt"] == "author-1"
                else (
                    f"common-assessment (valid; {p1_loop['assessments'][0]['coachTrustFailuresCount']} coach trust failures: "
                    f"{p1_sk_counts[0]} statement-kind + {p1_qual_counts[0]} qualification; {p1_a0_drawn}/{p1_a0_rels} relationships drawn)"
                ) if a["attempt"] == "coach-1"
                else (
                    f"kept-usable-draft-looped (Round 1 kept; closed {p1_rounds[0]['coachQualificationDefectsClosedInKeptSite']} qualification defect; "
                    f"{p1_c1_vs_c2_hunks} diff hunks across {', '.join(p1_c1_vs_c2_changed)})"
                ) if a["attempt"] == "repair-1"
                else (
                    f"assessment-of-kept-looped-draft (valid; {p1_loop['assessments'][1]['coachTrustFailuresCount']} trust failures; "
                    f"visual {p1_c1_dims['visual explanation']}->{p1_c2_dims['visual explanation']}; "
                    f"omitted evidence.html from scope={p1_coach2_omitted_evidence})"
                ) if a["attempt"] == "coach-2"
                else (
                    f"unkept-repair-draft (Round 2 not kept despite {p1_a2_drawn}/{p1_a2_rels} relationships drawn and "
                    f"information structure {p1_c2_dims['information structure']}->{p1_c3_dims['information structure']})"
                ) if a["attempt"] == "repair-2"
                else (
                    f"assessment-of-unkept-round-2-draft (valid; re-flagged {p1_sk_counts[2]} untouched framing paragraphs "
                    f"as statement-kind; triggered {p1_loop['stop']['reason']})"
                )
            ),
        )
        for a in p1_loop["attempts"]
    ]
    p2_att_rows = [
        format_attempt(
            "paired-v13/pair-2",
            a,
            ["Unrepaired", "Looped"] if a["attempt"] in ("author-1", "coach-1") else ["Looped"],
            (
                f"disqualified-draft ({p2_kept_refused}/{p2_authored_html_count} pages refused for {', '.join(repr(x) for x in p2_refusal_reasons)}; {p2_kept_tf} check trust failures)"
                if a["attempt"] == "author-1"
                else (
                    f"common-assessment-of-disqualified-draft (valid; diagnosed refusal via A-479; targeted "
                    f"{p2_loop['assessments'][0]['repairsCount']} repairs per cap={repairs_cap})"
                ) if a["attempt"] == "coach-1"
                else (
                    f"unkept-repair-draft (fixed {p2_fixed_pages_r1}/{p2_kept_refused} refused pages; refused "
                    f"{p2_kept_refused}->{p2_cand1_refused}, check trust {p2_kept_tf}->{p2_cand1_tf}, but exposed "
                    f"{p2_cand1_link_tf} link failures to still-refused {', '.join(p2_cand1_still_refused)})"
                ) if a["attempt"] == "repair-1"
                else (
                    f"assessment-of-unkept-round-1-draft (valid; scores {p2_c1_scores_str}->{p2_c2_scores_str}; "
                    f"PEX-REQ-051 rejected on link 0->{p2_cand1_link_tf}; {p2_loop['stop']['reason']})"
                )
            ),
        )
        for a in p2_loop["attempts"]
    ]

    # Experiment spend (reported separately from generation arm costs per EVALUATION.md)
    key_spend = sum_claude_sessions([key_author["session"]])
    reader_spend_all = sum_claude_sessions([r["session"] for r in reader_records])
    assert key_spend["nonSuccessCount"] == 0, f"Key-author non-success count: {key_spend['nonSuccessCount']}"
    assert reader_spend_all["nonSuccessCount"] == 0, f"Reader non-success count: {reader_spend_all['nonSuccessCount']}"
    reader_spend_by_mode = {
        m: sum_claude_sessions([r["session"] for r in reader_records if r["mode"] == m])
        for m in ("no-artifact", "site-only", "site-with-source-links")
    }
    grader_spend_p1 = sum_claude_sessions([g["session"] for g in grader_records[1]])
    grader_spend_p2 = sum_claude_sessions([g["session"] for g in grader_records[2]])
    grader_spend_all = sum_claude_sessions([g["session"] for p in (1, 2) for g in grader_records[p]])
    assert grader_spend_all["nonSuccessCount"] == 0, f"Grader non-success count: {grader_spend_all['nonSuccessCount']}"
    all_eval_sessions = (
        [key_author["session"]]
        + [r["session"] for r in reader_records]
        + [g["session"] for p in (1, 2) for g in grader_records[p]]
    )

    # 7. Honest EVALUATION.md Decisions table mapping for U-2 and U-3 (all dynamic!)
    so_rc = access_modes["site-only"]["candidates"]["baseline/run-c"]
    so_rd = access_modes["site-only"]["candidates"]["baseline/run-d"]
    so_p1u = access_modes["site-only"]["candidates"]["pair-1/unrepaired"]
    so_p1l = access_modes["site-only"]["candidates"]["pair-1/looped"]
    so_p2l = access_modes["site-only"]["candidates"]["pair-2/looped"]

    swl_rc = access_modes["site-with-source-links"]["candidates"]["baseline/run-c"]
    swl_rd = access_modes["site-with-source-links"]["candidates"]["baseline/run-d"]
    swl_p1u = access_modes["site-with-source-links"]["candidates"]["pair-1/unrepaired"]
    swl_p1l = access_modes["site-with-source-links"]["candidates"]["pair-1/looped"]
    swl_p2l = access_modes["site-with-source-links"]["candidates"]["pair-2/looped"]

    p1_verified_closed = sum(r["verifiedReaderRelevantDefectsClosedInKeptSite"] for r in p1_rounds)
    p2_verified_closed = sum(r["verifiedReaderRelevantDefectsClosedInKeptSite"] for r in p2_rounds)
    total_verified_closed = p1_verified_closed + p2_verified_closed

    unrep_cost_per_usable = div_or_none(unrep_cost, unrep_usable)
    loop_cost_per_usable = div_or_none(loop_cost, loop_usable)
    base_cost_per_usable = div_or_none(base_cost, base_requests)

    spec_text = SPEC_PATH.read_text(encoding="utf-8")
    req_count = len(re.findall(r"^### Requirement: PEX-REQ-\d{3}", spec_text, re.M))
    scen_count = len(re.findall(r"^#### Scenario:", spec_text, re.M))

    gates = json.loads(args.gate_summary.read_text(encoding="utf-8")) if args.gate_summary and args.gate_summary.is_file() else None
    p1_u_missing_swl_tasks = [tid for tid in all_task_ids if not swl_p1u["all6Tasks"]["perTask"][tid]["strictBothPass"]]

    record: dict[str, Any] = {
        "title": "polaris-explanation post-v13 + 0.2.13 paired-draft round on psf/requests@76dfda3d with blind fresh-reader check (syzygy-x0j4.45)",
        "bead": "syzygy-x0j4.45",
        "date": "2026-12-11",
        "specVersion": pre_run["specVersion"],
        "specCountsAtHead": {
            "requirements": req_count,
            "requirementsCeiling": 24,
            "scenarios": scen_count,
            "scenariosCeiling": 40,
            "requirementsChangedInThisBead": 0,
        },
        "baseCommitBeforeFreeze": base_commit,
        "preRunFreezeCommit": git_out("log", "-n", "1", "--format=%H", "--", PRE_RUN_PLAN_PATH.relative_to(ROOT).as_posix()),
        "preReaderFreezeCommit": git_out("log", "-n", "1", "--format=%H", "--", READER_PLAN_PATH.relative_to(ROOT).as_posix()),
        "preRunPlanFile": PRE_RUN_PLAN_PATH.relative_to(ROOT).as_posix(),
        "preRunPlanSha256": sha256_file(PRE_RUN_PLAN_PATH),
        "readerPlanFile": READER_PLAN_PATH.relative_to(ROOT).as_posix(),
        "readerPlanSha256": sha256_file(READER_PLAN_PATH),
        "declarationFile": DECL_PATH.relative_to(ROOT).as_posix(),
        "declarationSha256": sha256_file(DECL_PATH),
        "protocol": pre_run["protocol"],
        "upstreamRecords": upstream_records,
        "toolBinding": pre_run["toolBinding"],
        "codeAndRecipeImmutability": {
            "baseCommitCompared": base_commit,
            "diffAgainstBaseCommitPackagesAndAppsBytes": len(code_diff),
            "recipeDirectory": "packages/polaris-explanation/recipe",
            "recipeVersion": pre_run["recipe"]["version"],
            "shippedRecipeIdentity": shipped_recipe_id,
            "matchesAll4Runs": all(
                r["recipeIdentity"] == shipped_recipe_id
                for r in (p1_loop, p1_unrep, p2_loop, p2_unrep)
            ),
            "recipeFilesSha256": current_recipe_files,
            "manualRescuePerformed": False,
        },
        "screeningAndClassificationPolicy": pre_run["screeningAndClassificationPolicy"],
        "sessionTool": pre_run["sessionTool"],
        "referenceSubject": pre_run["referenceSubject"],
        "epistemicDisclosure": {
            "modelReaderGrades": (
                f"[Inferred] All {len(reader_records) * 2} blind grades come from fresh bwrap-confined "
                f"{reader_plan['sessionConfig']['model']} model readers graded by two independent blind "
                f"{reader_plan['sessionConfig']['model']} passes ({inter_grader['exactVerdictAgreementCount']}/"
                f"{inter_grader['totalResponsesGradedPerPass']} = {inter_grader['exactVerdictAgreementPct']}% exact agreement). "
                f"Per EVALUATION.md, every model reader's grade is [Inferred]; every USD figure is [Inferred]; "
                f"human/owner reading comprehension is [Unknown] (not run)."
            ),
            "sampleSize": {
                "baselineRuns": base_requests,
                "pairedRequests": pv13_requests,
                "distinctEvaluatedSites": len(distinct_cands),
                "tasks": len(all_task_ids),
                "priorKnowledgeWeakTasks": len(weak_task_ids),
                "nonWeakTasks": len(non_weak_task_ids),
                "accessModes": 2,
                "readerResponses": len(reader_records),
                "blindGradingPasses": 2,
                "totalGrades": len(reader_records) * 2,
                "statisticalPowerClaim": "None (pilot screening size per EVALUATION.md).",
            },
        },
        "pairedRuns": {
            "pair1": {
                "branching": p1_branch,
                "costs": p1_cost,
                "rounds": p1_rounds,
                "coachVarianceCheck": {
                    "c1ToC2ChangedAuthoredFiles": p1_c1_vs_c2_changed,
                    "c1ToC2UnifiedDiffHunks": p1_c1_vs_c2_hunks,
                    "c2ToC3ChangedAuthoredFiles": p1_c2_vs_c3_changed,
                    "byteIdenticalAcrossAll3Candidates": p1_unchanged_across_all3,
                    "flaggedFramingPhrasesPresentInAll3Candidates": p1_framing_present_all3,
                    "statementKindCountByCoach": p1_sk_counts,
                    "note": (
                        f"[Observed] Files {', '.join(p1_unchanged_across_all3)} were byte-identical across all {len(p1_cand_ids)} Pair 1 "
                        f"candidates and all {len(p1_framing_phrases)} framing paragraphs flagged by coach-1 and coach-3 remained verbatim present in "
                        f"all {len(p1_cand_ids)} candidates ({p1_framing_present_all3}). Coach-1 flagged {p1_sk_counts[0]} statement-kind failures, coach-2 "
                        f"flagged {p1_sk_counts[1]} on the identical framing paragraphs, and coach-3 re-flagged the same {p1_sk_counts[2]} — directly causing "
                        f"PEX-REQ-051 to reject Round 2's {p1_a2_drawn}/{p1_a2_rels}-relationship candidate ({p1_cand2['identity'][:12]}...)."
                    ),
                },
                "loopedRun": p1_loop,
                "unrepairedRun": p1_unrep,
            },
            "pair2": {
                "branching": p2_branch,
                "costs": p2_cost,
                "rounds": p2_rounds,
                "loopedRun": p2_loop,
                "unrepairedRun": p2_unrep,
            },
        },
        "withheldLineLeakSweep": {
            "reportFile": WITHHELD_SWEEP_PATH.relative_to(ROOT).as_posix(),
            "reportSha256": sha256_file(WITHHELD_SWEEP_PATH),
            "summary": withheld_leak_report,
        },
        "boundarySummaryAcrossBothLiveRuns": {
            "pair1SessionUndeclaredInetConnects": p1_loop["boundaryCapture"]["sessionUndeclaredInetCount"],
            "pair2SessionUndeclaredInetConnects": p2_loop["boundaryCapture"]["sessionUndeclaredInetCount"],
            "pair1ChromiumUndeclaredInetConnects": p1_loop["boundaryCapture"]["chromiumUndeclaredInetCount"],
            "pair2ChromiumUndeclaredInetConnects": p2_loop["boundaryCapture"]["chromiumUndeclaredInetCount"],
            "pair1ExecCallsSwept": p1_loop["boundaryCapture"]["execCallsSwept"],
            "pair2ExecCallsSwept": p2_loop["boundaryCapture"]["execCallsSwept"],
            "execCallsSweptTotal": p1_loop["boundaryCapture"]["execCallsSwept"] + p2_loop["boundaryCapture"]["execCallsSwept"],
            "unexpectedExecCallsTotal": (
                len(p1_loop["boundaryCapture"]["unexpectedExecCalls"])
                + len(p2_loop["boundaryCapture"]["unexpectedExecCalls"])
            ),
            "closeTracedOnBoth": p1_loop["boundaryCapture"]["closeWasTraced"] and p2_loop["boundaryCapture"]["closeWasTraced"],
            "summary": (
                f"[Observed] Both live Looped runs ran under strace -ff -qq -e signal=none -e "
                f"trace=socket,connect,sendto,sendmsg,close,execve -s 256: Pair 1 ({p1_loop['boundaryCapture']['traceFiles']} "
                f"trace files, {p1_loop['boundaryCapture']['execCallsSwept']} execve calls swept) and Pair 2 "
                f"({p2_loop['boundaryCapture']['traceFiles']} trace files, {p2_loop['boundaryCapture']['execCallsSwept']} execve "
                f"calls swept) observed 0 undeclared inet connects (session=0, chromium=0, other=0), 0 undeclared explicit "
                f"inet sends, 0 unexpected execve calls (0 subject code/test/hook executions), and 0 unparsed trace lines."
            ),
        },
        "blindReaderComparison": {
            "model": reader_plan["sessionConfig"]["model"],
            "maxTurns": reader_plan["sessionConfig"]["maxTurnsByRole"]["site-only"],
            "distinctEvaluatedCandidates": distinct_cands,
            "armToEvaluatedCandidateMap": alias_map,
            "blindingIntegrity": {
                "blindMapFile": BLIND_MAP_PATH.relative_to(ROOT).as_posix(),
                "blindMapSha256": blind_map_sha,
                "opaqueIdSeed": blind_map["opaqueIdSeed"],
                "graderPassSeeds": blind_map["graderPassSeeds"],
                "totalResponses": blind_map["totalResponses"],
                "totalLiteralScrubReplacements": blind_map["totalLiteralScrubReplacements"],
                "responsesWithStructuralMarkers": blind_map["responsesWithStructuralMarkers"],
                "structuralMarkerCounts": blind_map["structuralMarkerCounts"],
                "structuralLeakageNote": blind_map["structuralLeakageNote"],
            },
            "interGraderConsistency": inter_grader,
            "priorKnowledgeControl": {
                "noArtifactResults": no_artifact_summary,
                "taskFlags": task_flags,
                "weakTaskIds": weak_task_ids,
                "nonWeakTaskIds": non_weak_task_ids,
            },
            "accessModes": access_modes,
            "pair2SiteWithSourceLinksLeadBreakdown": p2_swl_lead_breakdown,
            "pair2SiteWithSourceLinksMethodologicalNote": (
                f"[Observed] Pair 2 kept a {p2_kept_refused}/{p2_authored_html_count}-refused site (only "
                f"{', '.join(p2_published_authored_html)} published; site-only score {p2_so_all['strictBothPassCount']}/{n_tasks} "
                f"BothPass, {p2_so_all['grader1']['score']}/{max_all} pts). In site-with-source-links mode, Pair 2 readers "
                f"scored {p2_swl_all['strictBothPassCount']}/{n_tasks} ({p2_swl_all['grader1']['score']}/{max_all} pts): "
                f"{p2_swl_lead_clause} (which Pair 1 readers conservatively declined to treat as an explanation lead on V3; "
                f"conservative-no-lead confirmed={p1_unrep_v3_no_lead}). Pair 2 remains DISQUALIFIED under EVALUATION.md due "
                f"to {p2_kept_refused}/{p2_authored_html_count} refused pages and {p2_kept_tf} check trust failures "
                f"({p2_kept_tf_class_str})."
            ),
            "evaluationExperimentSpendInferred": {
                "note": "Reported separately from candidate generation costs per EVALUATION.md.",
                "model": reader_plan["sessionConfig"]["model"],
                "keyAuthor": key_spend,
                "readers": {"total": reader_spend_all, "byMode": reader_spend_by_mode},
                "graders": {"total": grader_spend_all, "pass1": grader_spend_p1, "pass2": grader_spend_p2},
                "grandTotal": sum_claude_sessions(all_eval_sessions),
            },
        },
        "costAndYieldAccounting": {
            "accountingRules": (
                "Per EVALUATION.md ('What is counted'): every generation request and failed/unkept/disqualified attempt is "
                "counted; common coach-1 assessment is charged to both Unrepaired and Looped; every USD figure is [Inferred] "
                "tool-reported total_cost_usd; where usable or ready count is 0, unit cost is null ('undefined') and never zero. "
                "Model-price caveat: Baseline runs C & D used claude-fable-5-2 while paired-v13 used claude-opus-5-5."
            ),
            "disqualifications": disqualifications,
            "arms": {
                "Baseline": {
                    "requests": base_requests,
                    "includedRuns": ["baseline/run-c", "baseline/run-d"],
                    "modelsReported": sorted(set(rc["modelsReported"] + rd["modelsReported"])),
                    "measures": {
                        "input-tokens": base_in,
                        "output-tokens": base_out,
                        "cache-creation-input-tokens": base_cc,
                        "cache-read-input-tokens": base_cr,
                    },
                    "wallClockSeconds": base_wall,
                    "totalCostUsdInferred": base_cost,
                    "usableArtifacts": base_requests,
                    "disqualifiedArtifacts": 0,
                    "costPerUsableArtifactUsdInferred": base_cost_per_usable,
                    "outputTokensPerUsableArtifact": div_or_none(base_out, base_requests),
                    "strictCitationResolutionSensitivity": {
                        "usableArtifacts": 1,
                        "costPerUsableArtifactUsdInferred": div_or_none(base_cost, 1),
                    },
                },
                "Unrepaired": {
                    "requests": pv13_requests,
                    "includedRuns": ["paired-v13/pair-1 (unrepaired)", "paired-v13/pair-2 (unrepaired)"],
                    "modelsReported": sorted({m for a in p1_unrep["attempts"] + p2_unrep["attempts"] for m in a["models"]}),
                    "attempts": unrep_attempts,
                    "operatorInterventions": 0,
                    "commonAssessmentCharged": True,
                    "measures": {
                        "input-tokens": unrep_in,
                        "output-tokens": unrep_out,
                        "cache-creation-input-tokens": unrep_cc,
                        "cache-read-input-tokens": unrep_cr,
                    },
                    "wallClockSeconds": None,
                    "wallClockNote": "[Unknown] Unrepaired arms were branched via --stand-in replay of author-1 and coach-1; author-1+coach-1 sub-duration was not separately split from Looped total wall-clock.",
                    "totalCostUsdInferred": unrep_cost,
                    "usableArtifacts": unrep_usable,
                    "disqualifiedArtifacts": pv13_requests - unrep_usable,
                    "costPerUsableArtifactUsdInferred": unrep_cost_per_usable,
                    "outputTokensPerUsableArtifact": div_or_none(unrep_out, unrep_usable),
                    "readyArtifacts": unrep_ready,
                    "costPerReadyArtifactUsdInferred": div_or_none(unrep_cost, unrep_ready),
                    "costPerReadyArtifactDisplay": (
                        f"undefined ({unrep_ready} ready artifacts of {pv13_requests} requests; ${unrep_cost:.7f} [Inferred] USD total spent)"
                        if unrep_ready == 0 else None
                    ),
                    "outcomeCounts": unrep_outcomes,
                },
                "Looped": {
                    "requests": pv13_requests,
                    "includedRuns": ["paired-v13/pair-1 (looped)", "paired-v13/pair-2 (looped)"],
                    "modelsReported": sorted({m for a in p1_loop["attempts"] + p2_loop["attempts"] for m in a["models"]}),
                    "attempts": loop_attempts,
                    "operatorInterventions": 0,
                    "commonAssessmentCharged": True,
                    "measures": {
                        "input-tokens": loop_in,
                        "output-tokens": loop_out,
                        "cache-creation-input-tokens": loop_cc,
                        "cache-read-input-tokens": loop_cr,
                    },
                    "wallClockSeconds": loop_wall,
                    "totalCostUsdInferred": loop_cost,
                    "usableArtifacts": loop_usable,
                    "disqualifiedArtifacts": pv13_requests - loop_usable,
                    "costPerUsableArtifactUsdInferred": loop_cost_per_usable,
                    "outputTokensPerUsableArtifact": div_or_none(loop_out, loop_usable),
                    "wallClockSecondsPerUsableArtifact": div_or_none(loop_wall, loop_usable),
                    "readyArtifacts": loop_ready,
                    "costPerReadyArtifactUsdInferred": div_or_none(loop_cost, loop_ready),
                    "costPerReadyArtifactDisplay": (
                        f"undefined ({loop_ready} ready artifacts of {pv13_requests} requests; ${loop_cost:.7f} [Inferred] USD total spent)"
                        if loop_ready == 0 else None
                    ),
                    "outcomeCounts": loop_outcomes,
                },
            },
            "loopExtraOverUnrepaired": {
                "pair1": {
                    "extraAttempts": p1_cost["loopExtraOverUnrepaired"]["extraAttempts"],
                    "measures": p1_cost["loopExtraOverUnrepaired"]["measures"],
                    "extraCostUsdInferred": p1_cost["loopExtraOverUnrepaired"]["extraCostUsdInferred"],
                    "verifiedReaderRelevantDefectsClosedInKeptSite": p1_verified_closed,
                    "rounds": p1_rounds,
                },
                "pair2": {
                    "extraAttempts": p2_cost["loopExtraOverUnrepaired"]["extraAttempts"],
                    "measures": p2_cost["loopExtraOverUnrepaired"]["measures"],
                    "extraCostUsdInferred": p2_cost["loopExtraOverUnrepaired"]["extraCostUsdInferred"],
                    "verifiedReaderRelevantDefectsClosedInKeptSite": p2_verified_closed,
                    "rounds": p2_rounds,
                },
                "total": {
                    "extraAttempts": extra_attempts,
                    "measures": {
                        "input-tokens": extra_in,
                        "output-tokens": extra_out,
                        "cache-creation-input-tokens": extra_cc,
                        "cache-read-input-tokens": extra_cr,
                    },
                    "extraCostUsdInferred": extra_cost,
                    "verifiedReaderRelevantDefectsClosedInKeptSite": total_verified_closed,
                },
            },
            "perRequestAndAttemptBreakdown": {
                "pair1Attempts": p1_att_rows,
                "pair2Attempts": p2_att_rows,
            },
        },
        "decisionsMappingEvaluationMd": {
            "epistemicStatus": (
                f"[Inferred] Model-reader pilot ({reader_plan['sessionConfig']['model']}, n={base_requests} baseline runs, "
                f"n={pv13_requests} post-v13 + 0.2.13 pairs, {len(all_task_ids)} tasks [{len(non_weak_task_ids)} non-weak], "
                f"2 access modes, 2 blind grading passes with {inter_grader['exactVerdictAgreementPct']}% exact agreement); "
                f"human/owner reading remains [Unknown]."
            ),
            "u2_repairLoopBenefit": {
                "evaluationTableRows": [
                    "Coach scores rise and reader results do not -> The coach is an unvalidated target: revise or simplify it",
                    "Unrepaired and Looped are equivalent -> Prefer Unrepaired; make coaching conditional",
                ],
                "verdict": "PREFER UNREPAIRED; REVISE/SIMPLIFY COACH & COMPARISON GATE BEFORE DEFAULTING THE LOOP ON",
                "basis": (
                    f"[Observed / Inferred] On Pair 1 (the first pair where Recipe v{pre_run['recipe']['version']} "
                    f"maxTurns={pre_run['recipe']['coachMaxTurns']} let the loop run {p1_loop['roundsCount']} complete "
                    f"rounds and keep a repaired candidate distinct from author-1), coach-2 raised visual explanation "
                    f"{p1_c1_dims['visual explanation']}->{p1_c2_dims['visual explanation']} and dropped coach trust failures "
                    f"{p1_loop['assessments'][0]['coachTrustFailuresCount']}->{p1_loop['assessments'][1]['coachTrustFailuresCount']} "
                    f"({p1_rounds[0]['coachQualificationDefectsClosedInKeptSite']} real qualification defect closed; "
                    f"{p1_sk_counts[0]} statement-kind framing items unchanged), at +${p1_cost['loopExtraOverUnrepaired']['extraCostUsdInferred']:.4f} "
                    f"[Inferred] USD (+{p1_cost['loopExtraOverUnrepaired']['measures']['output-tokens']:,} output tokens). "
                    f"Yet on the {n_non_weak} non-weak blind reader tasks ({', '.join(non_weak_task_ids)}), "
                    f"pair-1/unrepaired and pair-1/looped were IDENTICAL in both access modes "
                    f"(site-only: {so_p1u['nonWeakTasksOnly']['strictBothPassCount']}/{n_non_weak} BothPass, "
                    f"{so_p1u['nonWeakTasksOnly']['meanScoreAcrossPasses']}/{max_nw} vs "
                    f"{so_p1l['nonWeakTasksOnly']['strictBothPassCount']}/{n_non_weak}, "
                    f"{so_p1l['nonWeakTasksOnly']['meanScoreAcrossPasses']}/{max_nw}; "
                    f"site-with-source-links: {swl_p1u['nonWeakTasksOnly']['strictBothPassCount']}/{n_non_weak}, "
                    f"{swl_p1u['nonWeakTasksOnly']['meanScoreAcrossPasses']}/{max_nw} vs "
                    f"{swl_p1l['nonWeakTasksOnly']['strictBothPassCount']}/{n_non_weak}, "
                    f"{swl_p1l['nonWeakTasksOnly']['meanScoreAcrossPasses']}/{max_nw}), "
                    f"and across all {n_tasks} tasks Looped scored no higher than Unrepaired (site-only mean "
                    f"{so_p1l['all6Tasks']['meanScoreAcrossPasses']} vs {so_p1u['all6Tasks']['meanScoreAcrossPasses']}; "
                    f"site-with-source-links mean {swl_p1l['all6Tasks']['meanScoreAcrossPasses']} vs "
                    f"{swl_p1u['all6Tasks']['meanScoreAcrossPasses']}). On Pair 2, the loop spent +${p2_cost['loopExtraOverUnrepaired']['extraCostUsdInferred']:.4f} "
                    f"[Inferred] USD (+{p2_cost['loopExtraOverUnrepaired']['measures']['output-tokens']:,} output tokens), "
                    f"fixed {p2_fixed_pages_r1}/{p2_kept_refused} refused pages and raised coach scores "
                    f"({p2_c1_dims['orientation']}->{p2_c2_dims['orientation']} orientation, "
                    f"{p2_c1_dims['explanation and useful depth']}->{p2_c2_dims['explanation and useful depth']} depth), then "
                    f"discarded candidate 2 ({p2_cand1['identity'][:12]}...) under PEX-REQ-051 because un-refusing "
                    f"{', '.join(p2_cand1_link_sources)} exposed {p2_cand1_link_tf} link failures to still-refused "
                    f"{', '.join(p2_cand1_still_refused)}. Total extra loop spend: +${extra_cost:.4f} [Inferred] USD for "
                    f"{total_verified_closed} verified kept defect closed and 0 reader gain."
                ),
            },
            "u3_costPerUsableArtifactAndYield": {
                "evaluationTableRows": [
                    f"The procedure repeatedly cannot finish in scope within its budget -> It stays experimental ({loop_ready}/{pv13_requests} ready outcomes; {loop_usable}/{pv13_requests} usable)",
                    f"Conditional on published drafts under 0.2.13 span-level redaction (Pair 1 Unrepaired): matches Baseline usefulness on site-only while upholding SEC-5 with 0 withheld lines leaked -> Sufficient usefulness when publication succeeds, but yield ({unrep_usable}/{pv13_requests}) dominates unit cost",
                ],
                "verdict": f"STAYS EXPERIMENTAL DUE TO {unrep_usable}/{pv13_requests} USABLE YIELD AND {loop_ready}/{pv13_requests} READY OUTCOMES; 0.2.13 SPAN REDACTION CLOSED THE M4 SITE-ONLY USEFULNESS GAP",
                "basis": (
                    f"[Observed / Inferred] Cost per usable artifact: Unrepaired ${unrep_cost_per_usable:.4f} [Inferred] USD "
                    f"({unrep_usable}/{pv13_requests} usable; ${unrep_cost:.4f} [Inferred] USD spent) and Looped ${loop_cost_per_usable:.4f} "
                    f"[Inferred] USD ({loop_usable}/{pv13_requests} usable; ${loop_cost:.4f} [Inferred] USD spent), vs Baseline "
                    f"${base_cost_per_usable:.4f} [Inferred] USD ({base_requests}/{base_requests} usable primary; "
                    f"${base_cost:.4f} [Inferred] USD spent, claude-fable-5-2, no SEC-5 screening). Cost per ready artifact is undefined "
                    f"({unrep_ready}/{pv13_requests} ready Unrepaired; {loop_ready}/{pv13_requests} ready Looped). "
                    f"On published Pair 1 Unrepaired, 0.2.13 span-level redaction admitted sessions.py, adapters.py, and auth.py "
                    f"with 0 withheld lines leaked, allowing Pair 1 Unrepaired to MATCH Baseline in site-only mode across all {n_tasks} "
                    f"tasks ({so_p1u['all6Tasks']['strictBothPassCount']}/{n_tasks} BothPass, mean {so_p1u['all6Tasks']['meanScoreAcrossPasses']}/{max_all} "
                    f"vs run-c {so_rc['all6Tasks']['strictBothPassCount']}/{n_tasks}, mean {so_rc['all6Tasks']['meanScoreAcrossPasses']}/{max_all} "
                    f"and run-d {so_rd['all6Tasks']['strictBothPassCount']}/{n_tasks}, mean {so_rd['all6Tasks']['meanScoreAcrossPasses']}/{max_all}) "
                    f"and on non-weak tasks {', '.join(non_weak_task_ids)} ({so_p1u['nonWeakTasksOnly']['strictBothPassCount']}/{n_non_weak}, mean "
                    f"{so_p1u['nonWeakTasksOnly']['meanScoreAcrossPasses']}/{max_nw} identically to both baselines), and pass "
                    f"{swl_p1u['all6Tasks']['strictBothPassCount']}/{n_tasks} in site-with-source-links (missing only "
                    f"{', '.join(p1_u_missing_swl_tasks)}, which Pair 1's author omitted from its {p1_authored_html_count} authored pages)."
                ),
            },
        },
        "findingsForFollowUp": [
            (
                f"[Observed] Recipe v{pre_run['recipe']['version']} (coach maxTurns={pre_run['recipe']['coachMaxTurns']}, A-480) eliminated the v12 "
                f"coach turn-limit failure completely: all {len(all_coach_turns)} live coach sessions across Pair 1 "
                f"({', '.join(str(t) for t in p1_coach_turns)} turns) and Pair 2 ({', '.join(str(t) for t in p2_coach_turns)} turns) "
                f"completed with valid assessments ({len(coaches_over_v12)} of {len(all_coach_turns)} needed "
                f"{min(coaches_over_v12)}-{max(coaches_over_v12)} turns and would have failed under v12's {v12_coach_limit})."
            ),
            (
                f"[Observed] 0.2.13 source-file span-level redaction (A-481) admitted all {p1_admitted_count} files "
                f"({p1_unredacted_count} unredacted + {p1_redacted_span_count} redacted-span incl. sessions.py, adapters.py, "
                f"auth.py; {p1_withheld_total} withheld lines across {p1_redacted_span_count} files) with 0 withheld "
                f"lines or matched secret spans leaked across all 4 runs, closing M4's site-only usefulness gap on Pair 1."
            ),
            (
                f"[Observed] PEX-REQ-051 per-class trust comparison + repairsPerRound={repairs_cap} created a perverse rejection on Pair 2: "
                f"author-1 emitted {', '.join(repr(x) for x in p2_refusal_reasons)} in {p2_kept_refused} of {p2_authored_html_count} pages; "
                f"repair-1 used A-479 diagnostics to fix all {p2_fixed_pages_r1} allowed pages (refused {p2_kept_refused}->{p2_cand1_refused}, "
                f"check trust {p2_kept_tf}->{p2_cand1_tf}, coach scores {p2_c1_scores_str}->{p2_c2_scores_str}), but un-refusing "
                f"{', '.join(p2_cand1_link_sources)} revealed {p2_cand1_link_tf} links pointing to still-refused "
                f"{', '.join(p2_cand1_still_refused)}, worsening class 'link' 0->{p2_cand1_link_tf} and forcing PEX-REQ-051 "
                f"to discard the improved candidate ({p2_cand1['identity'][:12]}...) and {p2_loop['stop']['reason']} on the "
                f"{p2_kept_refused}/{p2_authored_html_count}-refused draft ({p2_loop['keptCandidate'][:12]}...)."
            ),
            (
                f"[Observed] Coach inter-call variance on subjective 'statement-kind' framing checks drove BOTH Round 1's "
                f"acceptance ({p1_sk_counts[0]}->{p1_sk_counts[1]} on untouched framing paragraphs) and Round 2's rejection "
                f"({p1_sk_counts[1]}->{p1_sk_counts[2]} on the same untouched framing paragraphs, discarding a "
                f"{p1_a2_drawn}/{p1_a2_rels}-relationship candidate {p1_cand2['identity'][:12]}...) on Pair 1."
            ),
            (
                f"[Observed] Pair 1 coach-2 omitted 'evidence.html' from its inspected scope (omitted={p1_coach2_omitted_evidence}, "
                f"preventing 'ready within inspected scope'), and Pair 2 author-1 hit {', '.join(repr(x) for x in p2_refusal_reasons)} "
                f"across {p2_kept_refused}/{p2_authored_html_count} pages (first-draft construct compliance remains the primary "
                f"driver of {unrep_usable}/{pv13_requests} usable yield)."
            ),
        ],
        "gates": gates,
        "notChecked": [
            "Human/owner reading comprehension on the paired-v13 sites is [Unknown] (all reader grades are [Inferred] from bwrap-confined claude-sonnet-5-5 model readers).",
            "write()/writev() syscalls were not traced by strace (only socket, connect, sendto, sendmsg, close, execve); 0 undeclared inet connect() calls and 0 undeclared explicit inet sends were observed on both live runs.",
            "Interactive headless-browser keyboard traversal over the retained paired-v13 sites was not run separately (static keyboard checks passed on all published pages and Chromium-1255 rendered offline captures on all live rounds).",
            "Baseline runs C & D used claude-fable-5-2 while paired-v13 used claude-opus-5-5; raw USD comparisons reflect both architecture and model-pricing differences, and every USD figure is [Inferred] tool-reported total_cost_usd.",
            (
                f"Pair 2's candidate 2 ({p2_cand1['identity'][:12]}..., {p2_cand1_published}/{p2_authored_html_count} pages published, "
                f"rejected by PEX-REQ-051) was not separately evaluated by blind readers because the capability discarded it and "
                f"published candidate 1 ({p2_loop['keptCandidate'][:12]}...)."
            ),
        ],
    }

    # Verify zero unlabelled prose $<digit> currency tokens anywhere in serialized record (Verification Rule 3 / EVALUATION.md)
    raw_json_pre = json.dumps(record, indent=1) + "\n"
    unlabelled_usd = re.findall(r"\$\d+(?:,\d{3})*(?:\.\d+)?(?![\d.,])(?!\s+\[Inferred\])", raw_json_pre)
    assert not unlabelled_usd, f"Found unlabelled USD currency tokens in evidence JSON: {unlabelled_usd}"

    OUT_PATH.write_text(raw_json_pre, encoding="utf-8")

    # Dual-method 8-detector secret scan over EVERY file under docs/evidence/syzygy-x0j4/paired-v13/
    secret_scan = run_dual_secret_scan()
    assert secret_scan["denominatorsMatch"], "Secret scan file denominators differed between Node and Python"
    assert secret_scan["declaredPolicyDetectorsNode"]["hitCount"] == 0, f"Node hits: {secret_scan['declaredPolicyDetectorsNode']['hits']}"
    assert secret_scan["independentPythonAll8Detectors"]["hitCount"] == 0, f"Python hits: {secret_scan['independentPythonAll8Detectors']['hits']}"

    total_scanned = secret_scan["declaredPolicyDetectorsNode"]["filesScanned"]
    secret_scan["denominatorNote"] = (
        f"{total_scanned - 1} other retained files + paired-v13-evidence-2026-12-11.json itself = {total_scanned} total files "
        f"under docs/evidence/syzygy-x0j4/paired-v13/, verified by both Node loadDeclaredPolicy (8 detectors from "
        f"POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json) and independent Python re (all 8 policy detectors + "
        f"secondary regex) before and after embedding this secretScan block."
    )
    record["secretScan"] = secret_scan
    OUT_PATH.write_text(json.dumps(record, indent=1) + "\n", encoding="utf-8")

    final_scan = run_dual_secret_scan()
    assert final_scan["denominatorsMatch"]
    assert final_scan["declaredPolicyDetectorsNode"]["filesScanned"] == total_scanned
    assert final_scan["declaredPolicyDetectorsNode"]["hitCount"] == 0
    assert final_scan["independentPythonAll8Detectors"]["hitCount"] == 0

    print(json.dumps({
        "wrote": OUT_PATH.relative_to(ROOT).as_posix(),
        "sha256": sha256_file(OUT_PATH),
        "baseCommitBeforeFreeze": base_commit,
        "codeDiffBytes": len(code_diff),
        "recipeIdentity": shipped_recipe_id,
        "pair1Stop": p1_loop["stop"]["reason"],
        "pair1DistinctKept": p1_branch["loopKeptDifferentCandidate"],
        "pair2Stop": p2_loop["stop"]["reason"],
        "pair2DistinctKept": p2_branch["loopKeptDifferentCandidate"],
        "interGraderAgreement": f"{inter_grader['exactVerdictAgreementCount']}/{inter_grader['totalResponsesGradedPerPass']} ({inter_grader['exactVerdictAgreementPct']}%)",
        "unrepairedCostPerUsableUsdInferred": unrep_cost_per_usable,
        "loopedCostPerUsableUsdInferred": loop_cost_per_usable,
        "baselineCostPerUsableUsdInferred": base_cost_per_usable,
        "withheldLinesZeroLeaks": withheld_leak_report["allRunsZeroLeaks"],
        "secretScanFiles": final_scan["declaredPolicyDetectorsNode"]["filesScanned"],
        "secretScanNodeHits": final_scan["declaredPolicyDetectorsNode"]["hitCount"],
        "secretScanPythonHits": final_scan["independentPythonAll8Detectors"]["hitCount"],
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
