"""Repository routing and hygiene checks: CG-2, CG-3, CG-9, CG-10, CG-11, CG-12."""

from __future__ import annotations

import os
import re
import tempfile

from governance_checks.common import (
    CANDIDATES,
    CRAFT,
    DOCTRINE,
    PENDING,
    SELF_REL,
    Cap,
    allow_hit,
    get_root,
    read,
    temporary_root,
)
from governance_checks.registry import REPORT_ONLY_NOTE, check


# --------------------------------------------------------------- CG-2

ABOUT_SCOPE = ("AGENTS.md", "README.md")
ABOUT_ALLOW = (
    (".claude/skills/heart-and-soul/SKILL.md", "no-about/-tree guidance"),
    (".codex/skills/heart-and-soul/SKILL.md", "no-about/-tree guidance"),
    (f"{CRAFT}/README.md", "historical note on the upstream pillar home"),
)
ABOUT_PAT = re.compile(r"(?<![\w/.-])about/")


def cg2_about(paths, res, corpus=None):
    """`about/` is absent from the active instruction files (CG-2c); the
    files allowed to name it are counted and printed (CG-2d)."""
    text = corpus.get if corpus is not None else read
    scope = [p for p in ABOUT_SCOPE if p in set(paths)]
    hits = []
    for rel in scope:
        for i, ln in enumerate(text(rel).splitlines(), 1):
            if ABOUT_PAT.search(ln):
                hits.append(f"{rel}:{i} — `about/` named in an instruction file")
    res.add("FAIL" if hits else ("OK" if scope else "WARN"),
            "CG-2c  `about/` absent from AGENTS/README", len(scope),
            len(hits), "file",
            note=None if scope else "neither file present — nothing examined",
            details=hits)
    allow_present = [f"{p} — {r}" for p, r in ABOUT_ALLOW if p in set(paths)]
    res.add("WARN", "CG-2d  `about/` allowlist", len(allow_present), 0, "file",
            note="guidance and historical mentions, out of CG-2c scope",
            details=allow_present)


def _cg2_fixtures():
    cases = []
    c = Cap()
    cg2_about(["AGENTS.md"], c,
              corpus={"AGENTS.md": "Read the doctrine under about/vision.md.\n"})
    cases.append(("CG-2c `about/` route in an instruction file detected",
                  c.rows[0][0] == "FAIL" and len(c.rows[0][4]) == 1))

    c = Cap()
    cg2_about(["AGENTS.md"], c,
              corpus={"AGENTS.md": "Doctrine lives in .syzygy/governance/doctrine/.\n"})
    cases.append(("CG-2c instruction file without `about/` passes",
                  c.rows[0][0] == "OK" and c.rows[0][2] == 1))
    return cases


@check(
    "CG-2",
    owner=(
        "mechanical — this repository has no `about/` tree, so an "
        "instruction file that routes to one routes nowhere"
    ),
    fixtures=(_cg2_fixtures,),
    order=2,
)
def _run_cg2(ctx):
    cg2_about(ctx.existing, ctx.res)


# --------------------------------------------------------------- CG-3

STALE_ROUTES = ("_bootstrap/prompts/",)


def cg3_stale_routing(paths, res):
    files = [p for p in paths if p.endswith((".md", ".txt", ".yaml", ".yml"))]
    findings = []
    for rel in files:
        if rel == SELF_REL:
            continue
        for i, ln in enumerate(read(rel).splitlines(), 1):
            for route in STALE_ROUTES:
                if route in ln:
                    findings.append(f"{rel}:{i} — routes to `{route}`")
    res.add("FAIL" if findings else "OK",
            "CG-3   stale bootstrap routing absent", len(files),
            len(findings), "file", details=findings)


def _cg3_fixtures():
    cases = []
    with tempfile.TemporaryDirectory(prefix="cg3-selftest-") as d:
        with open(os.path.join(d, "bad.md"), "w", encoding="utf-8") as fh:
            fh.write("Start by loading `_bootstrap/prompts/init.md`.\n")
        with open(os.path.join(d, "ok.md"), "w", encoding="utf-8") as fh:
            fh.write("Start by loading `AGENTS.md`.\n")
        with temporary_root(d):
            c = Cap()
            cg3_stale_routing(["bad.md"], c)
            cases.append(("CG-3 stale `_bootstrap/prompts/` route detected",
                          c.rows[0][0] == "FAIL" and c.rows[0][3] == 1))
            c = Cap()
            cg3_stale_routing(["ok.md"], c)
            cases.append(("CG-3 clean file without stale bootstrap route passes",
                          c.rows[0][0] == "OK" and c.rows[0][3] == 0))
    return cases


@check(
    "CG-3",
    owner=(
        "mechanical — `_bootstrap/prompts/` is absent from every clone, "
        "so a route to it is unexecutable"
    ),
    fixtures=(_cg3_fixtures,),
    order=3,
)
def _run_cg3(ctx):
    cg3_stale_routing(ctx.existing, ctx.res)


# --------------------------------------------------------------- CG-9

AUTHORITY_HOMES = (
    ("doctrine", DOCTRINE, ("/doctrine/",)),
    ("craft-and-care", CRAFT, ("/craft-and-care/",)),
)


def cg9_duplicate_homes(paths, res):
    findings, n = [], 0
    for label, home, markers in AUTHORITY_HOMES:
        for rel in paths:
            if not rel.endswith(".md"):
                continue
            if any(mk in "/" + rel for mk in markers):
                n += 1
                if not rel.startswith(home + "/"):
                    findings.append(f"{rel} — {label} material outside its one "
                                    f"home {home}/")
    status = "FAIL" if findings else ("OK" if n else "WARN")
    res.add(status, "CG-9   authority-home files sit under their one home", n,
            len(findings), "file",
            note=None if n else "no authority-home files found — nothing examined",
            details=findings)


def _cg9_fixtures():
    cases = []
    c = Cap()
    cg9_duplicate_homes(["other/doctrine/copy.md"], c)
    cases.append(("CG-9 authority-home file outside its one home detected",
                  c.rows[0][0] == "FAIL" and c.rows[0][3] == 1))
    c = Cap()
    cg9_duplicate_homes([f"{DOCTRINE}/vision.md"], c)
    cases.append(("CG-9 authority-home file inside its one home passes",
                  c.rows[0][0] == "OK" and c.rows[0][3] == 0))
    return cases


@check(
    "CG-9",
    owner=(
        "mechanical — two copies of an authority artifact make \"which "
        "one binds\" undecidable. **No clause states the one-home rule**; "
        "the nearest written statement is AGENTS.md's routing table, "
        "which says of itself that it is never citable as authority. "
        "The check tests paths only: duplicated *content* in another "
        "home is invisible to it (RD-6 F-4)"
    ),
    fixtures=(_cg9_fixtures,),
    order=9,
)
def _run_cg9(ctx):
    cg9_duplicate_homes(ctx.existing, ctx.res)


# --------------------------------------------------------------- CG-10

ASOF = re.compile(r"as[- ]of\b[^\n]*", re.I)


def cg10_pending_asof(paths, res):
    if PENDING not in set(paths):
        res.add("WARN", "CG-10  pending register as-of reported", 0, 0, "register",
                note=f"{PENDING} not present — nothing examined")
        return
    head = read(PENDING).splitlines()[:40]
    hits = [f"{PENDING}:{i} — {ASOF.search(ln).group(0).strip()}"
            for i, ln in enumerate(head, 1) if ASOF.search(ln)]
    if not hits:
        res.add("FAIL", "CG-10  pending register as-of reported", 1, 1, "register",
                details=[f"{PENDING} — no 'As-of' line in the first 40 lines"])
        return
    res.add("WARN", "CG-10  pending register as-of reported", 1, 0, "register",
            note="reported for human currency judgement, never auto-verified",
            details=hits)


def _cg10_fixtures():
    cases = []
    with tempfile.TemporaryDirectory(prefix="cg10-selftest-") as d:
        full = os.path.join(d, PENDING)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8") as fh:
            fh.write("# Pending owner decisions\n\nNo date header here.\n")
        with temporary_root(d):
            c = Cap()
            cg10_pending_asof([PENDING], c)
            cases.append(("CG-10 pending register missing As-of line detected",
                          c.rows[0][0] == "FAIL" and c.rows[0][3] == 1))
        with open(full, "w", encoding="utf-8") as fh:
            fh.write("# Pending owner decisions\n\nAs-of: 2026-10-01\n")
        with temporary_root(d):
            c = Cap()
            cg10_pending_asof([PENDING], c)
            cases.append(("CG-10 pending register with As-of line reported",
                          c.rows[0][0] == "WARN" and c.rows[0][3] == 0
                          and len(c.rows[0][4]) == 1))
    return cases


@check(
    "CG-10",
    owner=(
        "VIS-2 (`doctrine/vision.md`) — \"No evidence means Unknown, "
        "not success.\" A register with no as-of line makes its own "
        "currency Unknown, and Unknown is not current"
    ),
    fixtures=(_cg10_fixtures,),
    order=10,
    advisory_kind="report_only",
    advisory_reason=REPORT_ONLY_NOTE,
)
def _run_cg10(ctx):
    cg10_pending_asof(ctx.existing, ctx.res)


# --------------------------------------------------------------- CG-11

MUST_IGNORE = (".syzygy/cache/", ".syzygy/local/")


def cg11_ignored(res):
    gi = os.path.join(get_root(), ".gitignore")
    if not os.path.exists(gi):
        res.add("FAIL", "CG-11  cache/local git-ignored", 0, 1, "pattern",
                details=[".gitignore is absent"])
        return
    txt = read(".gitignore")
    entries = {ln.strip() for ln in txt.splitlines() if ln.strip()}
    findings = [f"{p} not present in .gitignore" for p in MUST_IGNORE
                if p not in entries and p.rstrip("/") not in entries]
    res.add("FAIL" if findings else "OK", "CG-11  cache/local git-ignored",
            len(MUST_IGNORE), len(findings), "pattern", details=findings)


def _cg11_fixtures():
    cases = []
    with tempfile.TemporaryDirectory(prefix="cg11-selftest-") as d:
        gi = os.path.join(d, ".gitignore")
        with open(gi, "w", encoding="utf-8") as fh:
            fh.write(".syzygy/local/\n")
        with temporary_root(d):
            c = Cap()
            cg11_ignored(c)
            cases.append(("CG-11 missing cache ignore entry in .gitignore detected",
                          c.rows[0][0] == "FAIL" and c.rows[0][3] == 1))
        with open(gi, "w", encoding="utf-8") as fh:
            fh.write(".syzygy/cache/\n.syzygy/local/\n")
        with temporary_root(d):
            c = Cap()
            cg11_ignored(c)
            cases.append(("CG-11 complete cache/local entries in .gitignore pass",
                          c.rows[0][0] == "OK" and c.rows[0][3] == 0))
    return cases


@check(
    "CG-11",
    owner=(
        "mechanical — `.syzygy/cache/` and `.syzygy/local/` are "
        "declared machine-local; a clone must not carry them"
    ),
    fixtures=(_cg11_fixtures,),
    order=11,
)
def _run_cg11(ctx):
    if ctx.source == "git":
        cg11_ignored(ctx.res)
    else:
        ctx.res.add("WARN", "CG-11  ignore rules", 0, 0, unit="rule",
                    note="git unavailable — ignore status is Unknown, "
                         "not clean; re-run inside a git checkout")


# --------------------------------------------------------------- CG-12

BOOTSTRAP_MARKERS = (
    "histor", "founder-local", "excluded", "unavailable", "archive",
    "bootstrap record", "bootstrap-phase", "fd-021", "fd-037",
    "frozen", "verbatim", "preserved", "process mirror", "never edit",
    "do not load", "do not cite", "not a source", "extracted under",
    "invisible to clone", "before this round", "source:", "git-excluded",
    "machine-local", "prior draft", "supersede", "not authority",
    "bootstrap home",
)
BOOTSTRAP_ABSENCE_MARKERS = (
    "no `_bootstrap", "no _bootstrap", "without `_bootstrap",
    "without _bootstrap", "-free clone", "remove access",
    "no access", "did not read", "does not read", "cannot read",
    "no hidden semantic dependency", "nothing under `_bootstrap",
    "absent", "is not present", "excluded from clones",
)
MARKER_WINDOW = 2
DISCLOSURE_LINES = 40
DISCLOSURE_MARKERS = ("git-excluded", "founder-local", "absent from clones",
                      "unavailable", "cannot resolve those pointers")


def _has_file_disclosure(all_lines):
    head = all_lines[:DISCLOSURE_LINES]
    for i, ln in enumerate(head):
        if "_bootstrap/" not in ln:
            continue
        window = "\n".join(head[max(0, i - 2):i + 3]).lower()
        if any(mk in window for mk in DISCLOSURE_MARKERS):
            return window.strip().splitlines()[0][:80]
    return None


BOOTSTRAP_ALLOW_PREFIX = (
    (f"{CANDIDATES}/history/", "frozen rev9 corpus and amendment history"),
    (f"{CANDIDATES}/reviews/", "raw reviewer output, stored verbatim"),
    (f"{CANDIDATES}/round-2026-08/reviews/",
     "raw reviewer output, stored verbatim — never edited, so a reviewer's "
     "own mention of the excluded tree (usually to record that they did not "
     "read it) is evidence, not an active citation"),
    (f"{CANDIDATES}/round-2026-08b/reviews/",
     "raw reviewer output, stored verbatim — same rule as the prior round; "
     "each round's review directory is allowlisted explicitly when opened, "
     "never by a `round-*/` glob, so opening one is a deliberate act"),
    (f"{CANDIDATES}/round-2026-08c/reviews/",
     "raw reviewer output, stored verbatim — allowlisted explicitly when the "
     "round opened, on the same terms as its two predecessors"),
    (f"{CANDIDATES}/round-2026-08d/reviews/",
     "raw reviewer output, stored verbatim — allowlisted explicitly when the "
     "round's review pass opened, on the same terms as its predecessors"),
    (f"{CANDIDATES}/matrix-rows/", "per-RFC clause-migration provenance rows"),
    (f"{CANDIDATES}/04-CLAUSE-MIGRATION-MATRIX.md",
     "clause-migration provenance, cites frozen rev9 sources by construction"),
    (f"{CANDIDATES}/COMPACTION-CHARTER.md",
     "the superseded round's own working charter"),
    (f"{CANDIDATES}/round-2026-08/OWNER-ROUND-CHARTER.md",
     "owner-supplied round charter, quoted verbatim"),
    (f"{CANDIDATES}/round-2026-08d/OWNER-WORK-ORDER.md",
     "owner-supplied work order, quoted verbatim — its `_bootstrap/` line "
     "sits inside the prohibition list it orders enforced"),
    ("syzygy_claude_structural_contract_decomposition_prompt.md",
     "the owner's working copy of the round-2026-08d work order, untracked "
     "at repo root; archived verbatim as round-2026-08d/OWNER-WORK-ORDER.md"),
    (SELF_REL, "this checker names the path in order to detect it"),
)


def cg12_bootstrap_sources(paths, res):
    files = [p for p in paths if p.endswith((".md", ".txt", ".yaml", ".yml"))]
    findings, allowed_files = [], []
    n_lines = 0
    for rel in files:
        reason = allow_hit(rel, BOOTSTRAP_ALLOW_PREFIX)
        all_lines = read(rel).splitlines()
        hit_lines = [(i, ln) for i, ln in enumerate(all_lines, 1)
                     if "_bootstrap/" in ln]
        if not hit_lines:
            continue
        if not reason and _has_file_disclosure(all_lines):
            reason = "file-level disclosure that these pointers are git-excluded"
        if reason:
            allowed_files.append(f"{rel} ({len(hit_lines)} line(s)) — {reason}")
            continue
        for i, ln in hit_lines:
            n_lines += 1
            lo = max(0, i - 1 - MARKER_WINDOW)
            window = " ".join(" ".join(all_lines[lo:i + MARKER_WINDOW]).split()).lower()
            if not any(mk in window for mk in
                       BOOTSTRAP_MARKERS + BOOTSTRAP_ABSENCE_MARKERS):
                findings.append(f"{rel}:{i} — cites `_bootstrap/` with no "
                                f"historical/unavailable marker: {ln.strip()[:90]}")
    status = "FAIL" if findings else ("OK" if n_lines else "WARN")
    res.add(status, "CG-12  no `_bootstrap/` cited as a required source",
            n_lines, len(findings), "citation",
            note=None if n_lines else "no citations examined",
            details=findings)
    res.add("WARN", "CG-12b `_bootstrap/` citation allowlist", len(allowed_files),
            0, "file", note="derivation and archive records",
            details=sorted(allowed_files))


def _cg12_fixtures():
    cases = []
    with tempfile.TemporaryDirectory(prefix="cg12-selftest-") as d:
        with open(os.path.join(d, "bad.md"), "w", encoding="utf-8") as fh:
            fh.write("Read `_bootstrap/notes/plan.md` for requirements.\n")
        with open(os.path.join(d, "ok.md"), "w", encoding="utf-8") as fh:
            fh.write("Historically `_bootstrap/notes/plan.md` held the draft.\n")
        with temporary_root(d):
            c = Cap()
            cg12_bootstrap_sources(["bad.md"], c)
            cases.append(("CG-12 unmarked `_bootstrap/` citation detected",
                          c.rows[0][0] == "FAIL" and c.rows[0][3] == 1))
            c = Cap()
            cg12_bootstrap_sources(["ok.md"], c)
            cases.append(("CG-12 historically marked `_bootstrap/` citation passes",
                          c.rows[0][0] == "OK" and c.rows[0][3] == 0))
    return cases


@check(
    "CG-12",
    owner=(
        "mechanical — `_bootstrap/**` is git-excluded, so a clone "
        "cannot resolve the pointer; what fails is the citing "
        "artifact's own claim that the source is available"
    ),
    fixtures=(_cg12_fixtures,),
    order=12,
)
def _run_cg12(ctx):
    cg12_bootstrap_sources(ctx.existing, ctx.res)
