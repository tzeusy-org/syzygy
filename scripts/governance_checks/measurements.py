"""Context-fixture recomputation and measurement-placement checks: CG-18, CG-20, CG-21."""

from __future__ import annotations

import os
import re
import tempfile

from syzygy_gov.digest import sha256_hex

from governance_checks.common import (
    CANDIDATES,
    CRAFT,
    DOCTRINE,
    FIXTURES_DIR,
    LOAD_MAP,
    RFCS_DIR,
    Cap,
    get_root,
    read,
    rfc_modules,
)
from governance_checks.registry import check

PYTHON_ONLY_REASON = (
    "rule stated only in check_governance.py — advisory until the "
    "knowledge-hygiene policy is adopted (RD-17 f11, gate C2)"
)


# --------------------------------------------------------------- CG-18

def _resolve_load_spec(spec):
    prefixes = {"doctrine:": DOCTRINE, "craft:": CRAFT}
    for pfx, home in prefixes.items():
        if spec.startswith(pfx):
            return os.path.join(home, spec[len(pfx):])
    return os.path.join(CANDIDATES, spec)


def cg18_fixture_freshness(res, fixtures=None):
    """Each context fixture's packet digest and word count still recompute."""
    root = get_root()
    items = fixtures
    if items is None:
        base = os.path.join(root, FIXTURES_DIR)
        items = []
        if os.path.isdir(base):
            for n in sorted(os.listdir(base)):
                if n.startswith("context-selection-") and n.endswith(".md"):
                    items.append((f"{FIXTURES_DIR}/{n}",
                                  read(f"{FIXTURES_DIR}/{n}")))
    findings = []
    for rel, body in items:
        cmd = re.search(r"```\s*\n(scripts/context_load\.py[\s\S]*?)\n```", body)
        section = body.split("## Packet digest", 1)
        quoted = (re.search(r"`([0-9a-f]{8,64})(?:…|\.\.\.)?`", section[1])
                  if len(section) > 1 else None)
        if not cmd or not quoted:
            findings.append(
                f"{rel} — could not locate a load command and a packet digest "
                f"to recompute from; a fixture this check cannot parse is "
                f"unverified, not passing")
            continue
        specs = [s for s in cmd.group(1).replace("\\\n", " ").split()
                 if s not in ("scripts/context_load.py",) and s.strip()]
        blob, word_count, missing = b"", 0, []
        for s in specs:
            path = os.path.join(root, _resolve_load_spec(s))
            if not os.path.exists(path):
                missing.append(s)
                continue
            with open(path, "rb") as fh:
                data = fh.read()
            blob += data
            word_count += len(data.decode("utf-8", "replace").split())
        if missing:
            findings.append(f"{rel} — mandatory load names {missing}, which "
                            f"do not exist; the fixture cannot be reproduced")
            continue
        actual = sha256_hex(blob)
        q = quoted.group(1)
        if not actual.startswith(q):
            findings.append(f"{rel} — packet digest `{q}…` but the declared "
                            f"mandatory set hashes to `{actual[:len(q)]}…`")
        claimed = re.search(r"Measured:\s*\*\*([\d,]+)\s*words", body)
        if not claimed:
            findings.append(
                f"{rel} — no `Measured: **N words` anchor; the word-count "
                f"predicate has nothing to recompute against, and a skipped "
                f"predicate is unverified, not passing")
        else:
            c = int(claimed.group(1).replace(",", ""))
            if c != word_count:
                findings.append(f"{rel} — claims {c:,} words; the declared "
                                f"mandatory set is {word_count:,}")
    n_fixtures = len(items)
    examined = 2 * n_fixtures
    res.add("FAIL" if findings else ("OK" if examined else "WARN"),
            "CG-18  context fixtures recompute", examined, len(findings),
            "measurement",
            note=(f"{n_fixtures} fixture(s) × 2 predicates (digest, word "
                  f"count) — the denominator is computed, never incremented "
                  f"per predicate found" if examined
                  else "no reproducible fixtures found"),
            details=findings)


def _cg18_fixtures():
    cases = []
    c = Cap()
    cg18_fixture_freshness(c, fixtures=[("f.md", "no anchors here at all")])
    cases.append(("CG-18 unparseable fixture is not silently skipped",
                  c.rows[0][0] in ("FAIL", "WARN")))

    c = Cap()
    cg18_fixture_freshness(c, fixtures=[("f.md",
        "```\nscripts/context_load.py 06-CONTEXT-LOAD-MAP.md\n```\n"
        "Measured: **99,999 words \u2248 1 estimated tokens**\n"
        "## Packet digest\n`0000000000000000` (recompute")])
    cases.append(("CG-18 falsified word count detected",
                  c.rows[0][0] == "FAIL"))

    c = Cap()
    cg18_fixture_freshness(c, fixtures=[("f.md",
        "```\nscripts/context_load.py no-such-file.md\n```\n"
        "## Packet digest\n`0000000000000000` (recompute")])
    cases.append(("CG-18 unreproducible fixture detected",
                  c.rows[0][0] == "FAIL"))

    c = Cap()
    cg18_fixture_freshness(c, fixtures=[("f.md",
        "```\nscripts/context_load.py 06-CONTEXT-LOAD-MAP.md\n```\n"
        "no measured anchor here\n"
        "## Packet digest\n`0000000000000000` (recompute")])
    cases.append(("CG-18 missing `Measured:` anchor is a finding, not a skip",
                  c.rows[0][0] == "FAIL" and c.rows[0][2] == 2
                  and any("no `Measured:" in d for d in c.rows[0][4])))
    return cases


@check(
    "CG-18",
    owner=(
        "mechanical — a fixture's stated digest and word count "
        "recompute from the files it names"
    ),
    fixtures=(_cg18_fixtures,),
    order=18,
)
def _run_cg18(ctx):
    cg18_fixture_freshness(ctx.res)


# --------------------------------------------------------------- CG-20 & CG-21

ROUTING_ARTIFACTS = (
    LOAD_MAP,
    f"{CANDIDATES}/README.md",
)

CONTRACT_MEASUREMENT = re.compile(
    r"\b\d{1,2},\d{3}\b"
    r"|(?<![\w-])\d{3,}\s*(?:words?|tokens?)\b"
    r"|\b\d{1,3}\s+(?:modules?|contracts?|clauses?|fixtures?|checks?)\b"
    r"|`wc -w`"
    r"|\bword count(?:s)?\b",
    re.I)
MEASUREMENT_POINTER = "CONTEXT-BUDGET-REPORT.md"


def cg20_load_map_states_no_measurement(res, body=None, modules=None):
    """The routing artifacts state no measurement of the corpus they route."""
    root = get_root()
    if body is not None:
        subjects = [(LOAD_MAP, body)]
    else:
        subjects = [(rel, read(rel)) for rel in ROUTING_ARTIFACTS
                    if os.path.exists(os.path.join(root, rel))]
    if not any(t for _rel, t in subjects):
        res.add("WARN", "CG-20  routing artifacts state no measurement", 0, 0,
                "line", note=f"{LOAD_MAP} unreadable")
        return
    findings, examined = [], 0
    for rel, text in subjects:
        for line_no, line in enumerate(text.splitlines(), 1):
            examined += 1
            if MEASUREMENT_POINTER in line:
                continue
            for m in CONTRACT_MEASUREMENT.finditer(line):
                findings.append(
                    f"{rel}:{line_no} — states the measurement "
                    f"`{m.group(0)}`. A routing artifact routes; it does not "
                    f"measure. The load map's own figures went stale eleven "
                    f"rows out of eleven, which is why the rule exists; the "
                    f"home for every figure is the generated "
                    f"{MEASUREMENT_POINTER}")
    res.add("FAIL" if findings else ("OK" if examined else "WARN"),
            "CG-20  routing artifacts state no measurement", examined,
            len(findings), "line",
            note=(f"{len(subjects)} artifact(s): "
                  + ", ".join(os.path.basename(r) for r, _ in subjects)
                  if examined else "load map is empty"),
            details=findings)


cg20_load_map_figures = cg20_load_map_states_no_measurement


def _cg20_fixtures():
    cases = []
    c = Cap()
    cg20_load_map_states_no_measurement(
        c, body="Coverage: 39 modules across 11 contracts — see "
                "`CONTEXT-BUDGET-REPORT.md`.")
    cases.append(("CG-20 corpus count behind the pointer exempted",
                  c.rows[0][0] == "OK"))

    c = Cap()
    cg20_load_map_states_no_measurement(c, body="| 11 contracts | 32 modules |")
    cases.append(("CG-20 stale corpus count detected",
                  c.rows[0][0] == "FAIL" and len(c.rows[0][4]) == 2))

    c = Cap()
    cg20_load_map_states_no_measurement(
        c, body="| RFC-0001 | single, 99,999 |")
    cases.append(("CG-20 stale load-map figure detected",
                  c.rows[0][0] == "FAIL"))

    for label, body in (
        ("comma figure", "| 1 — core | `x.md` | RFC2-1..RFC2-11 | 1,955 |"),
        ("spelled count", "This module is 1955 words at the rev10 compaction."),
        ("wc -w claim", "Counts are `wc -w` at the rev10 compaction."),
    ):
        c = Cap()
        cg20_load_map_states_no_measurement(c, body=body)
        cases.append((f"CG-20 {label} in the load map detected",
                      c.rows[0][0] == "FAIL"))

    c = Cap()
    cg20_load_map_states_no_measurement(
        c, body="Current measurement lives in `CONTEXT-BUDGET-REPORT.md` §3.")
    cases.append(("CG-20 pointer to the budget report exempted",
                  c.rows[0][0] == "OK"))

    c = Cap()
    cg20_load_map_states_no_measurement(c, body="")
    cases.append(("CG-20 empty load map warns, never passes",
                  c.rows[0][0] == "WARN"))
    return cases


@check(
    "CG-20",
    owner=(
        "**Python-only — downgraded to WARN.** The rule *the context-"
        "load map states no measurement of the corpus it routes* is "
        "stated in this file's docstring and nowhere else; the nearest "
        "prose is a round narrative report, not a clause"
    ),
    fixtures=(_cg20_fixtures,),
    order=20,
    advisory_kind="python_only",
    advisory_reason=PYTHON_ONLY_REASON,
)
def _run_cg20(ctx):
    cg20_load_map_figures(ctx.res)


def cg21_contract_prose_states_no_measurement(res, modules=None):
    """No contract module states a measurement of anything."""
    if modules is None:
        modules = rfc_modules()
    findings, examined = [], 0
    for rel in modules:
        body = read(rel)
        if not body:
            continue
        examined += 1
        for line_no, line in enumerate(body.splitlines(), 1):
            if MEASUREMENT_POINTER in line:
                continue
            for m in CONTRACT_MEASUREMENT.finditer(line):
                findings.append(
                    f"{rel}:{line_no} — states the measurement "
                    f"`{m.group(0)}`; contract prose carries no measurement, "
                    f"and this one is inside act 1's digest set. Its home is "
                    f"the generated {MEASUREMENT_POINTER}")
    res.add("FAIL" if findings else ("OK" if examined else "WARN"),
            "CG-21  contract prose states no measurement", examined,
            len(findings), "module",
            note=None if examined else "no contract modules found",
            details=findings)


cg21_package_readme_counts = cg21_contract_prose_states_no_measurement


def _cg21_fixtures():
    cases = []
    c = Cap()
    cg21_contract_prose_states_no_measurement(
        c, modules=[f"{RFCS_DIR}/RFC-0002/README.md"])
    cases.append(("CG-21 examines the real corpus without error",
                  c.rows[0][2] > 0 and c.rows[0][0] == "OK"))

    with tempfile.TemporaryDirectory(prefix="cg21-selftest-") as d:
        m = os.path.join(d, "synthetic-module.md")
        with open(m, "w", encoding="utf-8") as fh:
            fh.write("The corpus spans 11 contracts and 32 modules.\n")
        c = Cap()
        cg21_contract_prose_states_no_measurement(c, modules=[m])
    cases.append(("CG-21 corpus count in prose detected",
                  c.rows[0][0] == "FAIL"))

    c = Cap()
    cg21_contract_prose_states_no_measurement(c, modules=[])
    cases.append(("CG-21 empty module list warns, never passes",
                  c.rows[0][0] == "WARN"))
    return cases


@check(
    "CG-21",
    owner=(
        "**Python-only — downgraded to WARN.** The rule *a contract "
        "module states no measurement* is stated in this file's "
        "docstring and nowhere else (review RD-17 finding 11)"
    ),
    fixtures=(_cg21_fixtures,),
    order=21,
    advisory_kind="python_only",
    advisory_reason=PYTHON_ONLY_REASON,
)
def _run_cg21(ctx):
    cg21_package_readme_counts(ctx.res)
