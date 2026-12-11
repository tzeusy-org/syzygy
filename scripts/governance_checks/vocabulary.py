"""Term registry and vocabulary checks: CG-16, CG-22 (22, 22b, 22c), CG-23."""

from __future__ import annotations

import re

from governance_checks.common import (
    TERM_REGISTRY,
    VENDORED_EXTERNAL,
    Cap,
    read,
    verbatim_source,
)
from governance_checks.registry import REPORT_ONLY_NOTE, check


# --------------------------------------------------------------- CG-16

def cg16_term_registry_status(paths, res, corpus=None):
    """Nothing may describe the term registry as accepted, adopted, or binding."""
    claim = re.compile(r"\b(adopted|accepted|approved|binding|authoritative|"
                       r"canonical)\b", re.I)
    negated = re.compile(
        r"\b(not|never|no|neither|nor|non|un|unaccepted|candidate)\b"
        r"[^.;:!?]{0,60}?$", re.I)
    self_quote = re.compile(r"\bCG-16\b", re.I)
    items = corpus if corpus is not None else [
        (rel, read(rel)) for rel in paths if rel.endswith(".md")
        and not verbatim_source(rel)]
    findings, examined = [], 0
    for rel, body in items:
        if rel.endswith("TERM-REGISTRY.md"):
            continue
        for line_no, line in enumerate(body.splitlines(), 1):
            low = line.lower()
            at = low.find("term registry")
            if at < 0:
                at = line.find("TERM-REGISTRY")
            if at < 0:
                continue
            examined += 1
            window = line[max(0, at - 60):at + 90]
            m = claim.search(window)
            if not m:
                continue
            if self_quote.search(window):
                continue
            if negated.search(window[:m.start()]):
                continue
            findings.append(f"{rel}:{line_no} — calls the term registry "
                            f"`{m.group(0)}`; it is candidate material "
                            f"with no owner act")
    res.add("FAIL" if findings else ("OK" if examined else "WARN"),
            "CG-16  term registry never described as accepted", examined,
            len(findings), "mention",
            note=None if examined else "term registry not mentioned anywhere",
            details=findings)


def _cg16_fixtures():
    cases = []
    c = Cap()
    cg16_term_registry_status([], c,
                              corpus=[("f.md", "the adopted term registry")])
    cases.append(("CG-16 'adopted term registry' detected",
                  c.rows[0][0] == "FAIL"))

    c = Cap()
    cg16_term_registry_status([], c,
                              corpus=[("f.md", "the term registry is not adopted")])
    cases.append(("CG-16 negated claim exempted", c.rows[0][0] == "OK"))

    c = Cap()
    cg16_term_registry_status([], c, corpus=[
        ("f.md", "term registry never described as accepted — 59 mentions")])
    cases.append(("CG-16 negation across intervening words exempts",
                  c.rows[0][0] == "OK"))

    c = Cap()
    cg16_term_registry_status([], c, corpus=[
        ("f.md", "the CG-16 row calls the term registry `accepted` here")])
    cases.append(("CG-16 a line naming CG-16 is quoting, not claiming",
                  c.rows[0][0] == "OK"))

    c = Cap()
    cg16_term_registry_status([], c,
                              corpus=[("f.md", "the term registry is accepted")])
    cases.append(("CG-16 unnegated claim still fails after the widening",
                  c.rows[0][0] == "FAIL"))

    c = Cap()
    cg16_term_registry_status([], c, corpus=[
        ("f.md", "No act has been performed. The term registry is accepted")])
    cases.append(("CG-16 negator past a sentence boundary does not exempt",
                  c.rows[0][0] == "FAIL"))
    return cases


@check(
    "CG-16",
    owner=(
        "VIS-4 (`doctrine/vision.md`) — a registry is adopted by an "
        "owner decision or a recorded agent adoption, never by being "
        "cited as adopted"
    ),
    fixtures=(_cg16_fixtures,),
    order=16,
)
def _run_cg16(ctx):
    cg16_term_registry_status(ctx.existing, ctx.res)


# --------------------------------------------------------------- CG-22

STATUS_SHAPES = (
    (re.compile(r"`status`"), "code span `status`"),
    (re.compile(r"`status\s*:"), "code-span field `status:`"),
    (re.compile(r"^\s{2,}status\s*:", re.M), "indented field `status:`"),
)
STATUS_QUALIFIERS = (
    "state plane", "epistemic label", "evidence tier", "rendering tier",
    "work lifecycle", "governance lifecycle", "chain state", "lifecycle state",
)
STATUS_RETIRED_MARKERS = (
    "renamed", "retired", "superseded", "cg-22", "term registry §1",
)
STATUS_ALLOW = {
    TERM_REGISTRY:
        "states the rule itself; the bare form is the thing being forbidden",
    ".syzygy/governance/contracts/candidates/round-2026-08d/OWNER-WORK-ORDER.md":
        "owner-supplied work order, quoted verbatim — its bare `status` "
        "spans name the defect it orders fixed",
    "syzygy_claude_structural_contract_decomposition_prompt.md":
        "the owner's working copy of the round-2026-08d work order, "
        "untracked at repo root; same text as the archived copy",
    ".syzygy/governance/policies/craft-and-care/interfaces-and-dependencies.md":
        "quotes a violating API's own field name as the rule's worked "
        "counter-example — adopted craft text, not a Syzygy field",
}
STATUS_WINDOW = 2
DIMENSION_SECTION = re.compile(r"^## 1\. [^\n]*\n([\s\S]*?)(?=^## )", re.M)
DIMENSION_ROW = re.compile(r"^\|\s*\*\*([^*|]+?)\*\*\s*\|", re.M)


def cg22c_qualifier_coverage(res, registry=None):
    """`STATUS_QUALIFIERS` still names every dimension the registry does."""
    label = "CG-22c status qualifiers cover the term registry's dimensions"
    reg = registry if registry is not None else read(TERM_REGISTRY)
    sec = DIMENSION_SECTION.search(reg or "")
    dims = [d.strip().lower() for d in DIMENSION_ROW.findall(sec.group(1))] \
        if sec else []
    if not dims:
        res.add("FAIL", label, 0, 1, "dimension",
                details=[f"{TERM_REGISTRY} §1 — no dimension table parsed; "
                         f"the qualifier list cannot be checked against it"])
        return
    findings = [f"{TERM_REGISTRY} §1 names `{d}`; no entry of "
                f"STATUS_QUALIFIERS ends it, so a use qualified that way "
                f"still fails CG-22" for d in dims
                if not any(d.endswith(q) for q in STATUS_QUALIFIERS)]
    own = [q for q in STATUS_QUALIFIERS
           if not any(d.endswith(q) for d in dims)]
    res.add("FAIL" if findings else "OK", label, len(dims), len(findings),
            "dimension",
            note=(f"qualifiers that are not §1 dimension-row names: "
                  f"{', '.join(own)}" if own else None),
            details=findings)


def cg22_ambiguous_status(paths, res, corpus=None):
    """No unqualified `status` where the dimension is ambiguous."""
    if corpus is None:
        corpus = [(p, read(p)) for p in paths
                  if p.endswith(".md")
                  and "/history/" not in p and "/reviews/" not in p
                  and "/round-2026-08/" not in p
                  and not p.startswith("_bootstrap/")
                  and not p.startswith(VENDORED_EXTERNAL)]
    findings, allowed = [], []
    examined = 0
    for rel, text in corpus:
        examined += 1
        lines = text.splitlines()
        hits = []
        for pat, label in STATUS_SHAPES:
            for m in pat.finditer(text):
                hits.append((text[:m.start()].count("\n") + 1, label))
        if not hits:
            continue
        if rel in STATUS_ALLOW:
            allowed.append(f"{rel} ({len(hits)} hit(s)) — {STATUS_ALLOW[rel]}")
            continue
        for i, label in sorted(set(hits)):
            lo = max(0, i - 1 - STATUS_WINDOW)
            window = " ".join(
                " ".join(lines[lo:i + STATUS_WINDOW]).split()).lower()
            if not any(q in window for q in
                       STATUS_QUALIFIERS + STATUS_RETIRED_MARKERS):
                findings.append(
                    f"{rel}:{i} — unqualified {label}; name the dimension "
                    f"(state plane / epistemic label / evidence tier / work "
                    f"lifecycle / governance lifecycle): "
                    f"{lines[i - 1].strip()[:70]}")
    res.add("FAIL" if findings else ("OK" if examined else "WARN"),
            "CG-22  no unqualified `status` in the active lane", examined,
            len(findings), "file",
            note=None if examined else "no active markdown examined",
            details=findings)
    res.add("WARN", "CG-22b unqualified-`status` allowlist", len(allowed), 0,
            "file", note="the rule's own statement and its counter-example",
            details=sorted(allowed))


def _cg22_fixtures():
    cases = []
    c = Cap()
    cg22_ambiguous_status((), c, corpus=[("f.md", "the `status` field")])
    cases.append(("CG-22 bare `status` code span detected",
                  c.rows[0][0] == "FAIL" and len(c.rows[0][4]) == 1))

    c = Cap()
    cg22_ambiguous_status((), c, corpus=[("f.md", "```yaml\n  status: open\n```")])
    cases.append(("CG-22 indented `status:` field detected",
                  c.rows[0][0] == "FAIL"))

    c = Cap()
    cg22_ambiguous_status((), c, corpus=[
        ("f.md", "the governance\nlifecycle is carried by\nthe `status` field")])
    cases.append(("CG-22 qualifier across a line wrap exempts",
                  c.rows[0][0] == "OK"))

    c = Cap()
    cg22_ambiguous_status((), c, corpus=[])
    cases.append(("CG-22 empty corpus warns, never passes",
                  c.rows[0][0] == "WARN"))

    c = Cap()
    cg22_ambiguous_status((), c, corpus=[(TERM_REGISTRY, "the `status` field")])
    cases.append(("CG-22 allowlisted file exempted and printed",
                  c.rows[0][0] == "OK" and len(c.rows[1][4]) == 1))

    c = Cap()
    cg22_ambiguous_status((), c, corpus=[
        ("f.md", "the key was renamed\nfrom `status` in 2026")])
    cases.append(("CG-22 retirement marker in window exempts",
                  c.rows[0][0] == "OK"))

    c = Cap()
    cg22_ambiguous_status((), c, corpus=[
        ("f.md", "something was renamed here\n" + ("filler\n" * 6)
                 + "the `status` field")])
    cases.append(("CG-22 retirement marker outside the window does not exempt",
                  c.rows[0][0] == "FAIL"))

    dims = ("## 1. The five dimensions\n\n| Dimension | Q |\n|---|---|\n"
            "| **State plane** | x |\n| **Claim epistemic label** | x |\n"
            "{extra}\n## 2. Next\n")
    c = Cap()
    cg22c_qualifier_coverage(c, registry=dims.format(extra=""))
    cases.append(("CG-22c dimension in its long prose form is still covered",
                  c.rows[0][0] == "OK" and c.rows[0][2] == 2))
    c = Cap()
    cg22c_qualifier_coverage(
        c, registry=dims.format(extra="| **Consent standing** | x |"))
    cases.append(("CG-22c registry dimension the list misses detected",
                  c.rows[0][0] == "FAIL"
                  and "consent standing" in c.rows[0][4][0]))
    c = Cap()
    cg22c_qualifier_coverage(c, registry="## 1. Renamed\n\nprose only\n## 2.\n")
    cases.append(("CG-22c unparseable dimension table fails, never passes",
                  c.rows[0][0] == "FAIL"))
    return cases


@check(
    "CG-22",
    owner=(
        "candidate: `policy-candidates/TERM-REGISTRY.md` §1 — whose "
        "own third line reads 'Status: CANDIDATE. This file binds "
        "nothing.' The FAIL is real; the owner is not. "
        "`STATUS_QUALIFIERS` stays a list here rather than being "
        "derived, because the registry names its dimensions in prose "
        "forms (\"Claim epistemic label\") a reader never writes, and "
        "three entries are not §1 dimension-row names (the registry "
        "states each elsewhere: T-16's alias, the chain-state alias "
        "and the §1 rule); "
        "CG-22c checks the list against the registry's table instead "
        "(RD-6 F-3 row 1)"
    ),
    fixtures=(_cg22_fixtures,),
    order=22,
    advisory_kind="report_only",
    advisory_reason=REPORT_ONLY_NOTE,
)
def _run_cg22(ctx):
    cg22_ambiguous_status(ctx.existing, ctx.res)
    cg22c_qualifier_coverage(ctx.res)


# --------------------------------------------------------------- CG-23

CORE_TABLE_ROW = re.compile(r"^\|\s*[^|]+?\s*\|\s*(T-\d+)\s*\|", re.M)
CORE_SECTION = re.compile(r"\*\*Core — the [a-z]+\.\*\*[\s\S]*?\n\n(\|[\s\S]*?)\n\n")
TERM_HEADING = re.compile(r"^#### (T-\d+) · (.+?)(?:\s*\(also called.*)?$", re.M)
VOCAB_INFLECTIONS = ("s", "es", "ed", "d", "ing")
DRAWER = "<details>"
VOCAB_ORDINARY_USE = {
    ("README.md", "T-13"):
        "\"No claim of alignment, convergence, or regeneration capability\" "
        "(README.md, 'What is not implemented' section; restated 2026-08-10, "
        "RD29-10 — 'is intended by this repository') — the ordinary "
        "verb-shaped noun, not the kernel's "
        "positive-status carrier. An earlier revision of this exemption "
        "misquoted the very line it exempts; review RD-3 caught it in "
        "passing, and nothing here verifies the quotation mechanically",
}


def _core_term_ids(reg):
    m = CORE_SECTION.search(reg)
    return tuple(CORE_TABLE_ROW.findall(m.group(1))) if m else ()


def vocab_pattern(name):
    """Build a case-insensitive word-boundary pattern supporting wrap and inflection."""
    word_list = name.split()
    if not word_list:
        return re.compile(r"(?!)")
    body = r"\s+".join(re.escape(w) for w in word_list[:-1])
    tail = re.escape(word_list[-1]) + "(?:" + "|".join(VOCAB_INFLECTIONS) + ")?"
    joined = (body + r"\s+" + tail) if body else tail
    return re.compile(r"\b" + joined + r"\b", re.I)


def cg23_default_path_vocabulary(res, registry=None, default_path=None):
    reg = registry if registry is not None else read(TERM_REGISTRY)
    entries = {tid: name.strip() for tid, name in TERM_HEADING.findall(reg)}
    core = _core_term_ids(reg)
    findings, examined, exempted = [], 0, []

    if not core:
        findings.append("the registry's core table did not parse — the tier "
                        "split this check reads is unavailable, so every term "
                        "below is being reported as advanced")
    missing_core = [t for t in core if t not in entries]
    if missing_core:
        findings.append(f"core ids {missing_core} appear in the core table "
                        f"and have no registry entry of their own")
    advanced = {tid: n for tid, n in entries.items() if tid not in core}

    if default_path is None:
        default_path = []
        for rel in ("README.md", ".syzygy/intent/OVERVIEW.md"):
            body = read(rel)
            cut = body.find(DRAWER)
            default_path.append((rel, body if cut < 0 else body[:cut]))

    for rel, body in default_path:
        for tid, name in sorted(advanced.items()):
            examined += 1
            pat = vocab_pattern(name)
            hits = len(pat.findall(body))
            if not hits:
                continue
            excuse = VOCAB_ORDINARY_USE.get((rel, tid))
            if excuse:
                exempted.append(f"{rel} — `{name}` ({tid}) {hits}× — {excuse}")
                continue
            findings.append(f"{rel} — uses advanced term "
                            f"`{name}` ({tid}) {hits}× on the default path")
    res.add("WARN", "CG-23  default-path vocabulary reported", examined,
            len(findings), "term-in-file",
            note=("report-only — the core set is candidate, so this is the "
                  "registry's own bound reported, not enforced"
                  if examined else "no advanced terms parsed — registry "
                                   "headings changed shape"),
            details=findings + [f"[ordinary-English use, exempt] {e}"
                                for e in exempted])


def _cg23_fixtures():
    cases = []
    core_tbl = ("**Core — the four.**\n\n"
                "| Term | ID | Plain question |\n|---|---|---|\n"
                "| Capability | T-04 | x |\n| Claim | T-13 | x |\n"
                "| Gap | T-20 | x |\n| Mission | T-27 | x |\n\n")
    reg = (core_tbl
           + "#### T-04 · Capability\n#### T-13 · Claim\n#### T-20 · Gap\n"
             "#### T-27 · Mission\n#### T-28 · Autonomy envelope\n")

    c = Cap()
    cg23_default_path_vocabulary(c, registry=reg,
                                 default_path=[("f.md", "an autonomy "
                                                        "envelope bounds it")])
    cases.append(("CG-23 advanced term on the default path detected",
                  len(c.rows[0][4]) == 1 and "T-28" in c.rows[0][4][0]))

    c = Cap()
    cg23_default_path_vocabulary(c, registry=reg,
                                 default_path=[("f.md", "the enveloped case")])
    cases.append(("CG-23 substring inside a longer word is not a hit",
                  not c.rows[0][4]))

    c = Cap()
    saved = dict(VOCAB_ORDINARY_USE)
    VOCAB_ORDINARY_USE[("f.md", "T-28")] = "ordinary English, for the fixture"
    try:
        cg23_default_path_vocabulary(
            c, registry=reg,
            default_path=[("f.md", "an autonomy envelope bounds it")])
    finally:
        VOCAB_ORDINARY_USE.clear()
        VOCAB_ORDINARY_USE.update(saved)
    cases.append(("CG-23 ordinary-English exemption is printed, not silent",
                  any("ordinary-English use, exempt" in d
                      for d in c.rows[0][4])))

    c = Cap()
    cg23_default_path_vocabulary(c, registry=reg,
                                 default_path=[("f.md", "a Capability is a "
                                                        "Claim about a Gap")])
    cases.append(("CG-23 core-only default path raises nothing",
                  not c.rows[0][4]))

    c = Cap()
    cg23_default_path_vocabulary(
        c, registry=core_tbl + "#### T-99 · Nothing\n",
        default_path=[("f.md", "x")])
    cases.append(("CG-23 stale tier split detected",
                  any("no registry entry of their own" in d
                      for d in c.rows[0][4])))

    c = Cap()
    cg23_default_path_vocabulary(
        c, registry="#### T-04 · Capability\n",
        default_path=[("f.md", "a Capability")])
    cases.append(("CG-23 unparsable core table reported, not silently advanced",
                  any("core table did not parse" in d for d in c.rows[0][4])))

    c = Cap()
    cg23_default_path_vocabulary(c, registry="no headings here",
                                 default_path=[("f.md", "x")])
    cases.append(("CG-23 unparsable registry warns over zero examined",
                  c.rows[0][2] == 0 and "changed shape" in str(c.rows[0])
                  or c.rows[0][2] == 0))

    wreg = ("**Core — the one.**\n\n| Term | ID | Q |\n|---|---|---|\n"
            "| Capability | T-04 | x |\n\n"
            "#### T-04 · Capability\n#### T-03 · Project Genome\n"
            "#### T-17 · Warrant\n")
    c = Cap()
    cg23_default_path_vocabulary(
        c, registry=wreg,
        default_path=[("f.md", "its **Project\nGenome** holds the record")])
    cases.append(("CG-23 line-wrapped multi-word term detected",
                  any("T-03" in d for d in c.rows[0][4])))

    c = Cap()
    cg23_default_path_vocabulary(
        c, registry=wreg,
        default_path=[("f.md", "Diff -->|warranted work| Fleet")])
    cases.append(("CG-23 inflected term detected",
                  any("T-17" in d for d in c.rows[0][4])))

    c = Cap()
    cg23_default_path_vocabulary(
        c, registry=wreg, default_path=[("f.md", "a warranty is not a term")])
    cases.append(("CG-23 unlisted inflection is not a hit",
                  not any("T-17" in d for d in c.rows[0][4])))

    c = Cap()
    cg23_default_path_vocabulary(
        c, registry=wreg,
        default_path=[("f.md", "a Warrant — that is, an approved intent — "
                               "governs the work")])
    cases.append(("CG-23 defined-in-place use is still reported (known limit)",
                  any("T-17" in d for d in c.rows[0][4])))
    return cases


@check(
    "CG-23",
    owner=(
        "report-only — the term registry's own two-tier bound, "
        "candidate; never fails. Earlier cited to charter §9.3, which "
        "no tracked charter has (RD-6 F-1)"
    ),
    fixtures=(_cg23_fixtures,),
    order=23,
)
def _run_cg23(ctx):
    cg23_default_path_vocabulary(ctx.res)
