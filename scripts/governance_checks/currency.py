"""CG-27: default-path current-state claims are derived or bannered."""

from __future__ import annotations

import re

from syzygy_gov.report import (
    gfm_data_row as _gfm_data_row,
    gfm_table_start as _gfm_table_start,
)

from governance_checks.common import Cap, read
from governance_checks.registry import check

CURRENCY_DEFAULT_PATH = (
    "README.md",
    "AGENTS.md",
    "PROCESS-GLOSSARY.md",
    "CONTRIBUTING.md",
    ".syzygy/intent/OVERVIEW.md",
    ".syzygy/governance/decisions/README.md",
    ".syzygy/governance/contracts/candidates/TASK-ROUTER.md",
    ".syzygy/governance/contracts/candidates/FIRST-OPENSPEC-SEQUENCE.md",
)

CURRENCY_CLASSES = (
    ("wave", "PROJECT-STATUS.md",
     re.compile(r"\bWaves?\s+(?:A|B|A\s*(?:and|\+)\s*B)\b"
                r"(?:(?!\n\n).){0,120}?"
                r"\b(?:accepted|unaccepted|confirmed|offered|installed|"
                r"performed|blocking|satisfied|complete)\b",
                re.S | re.I)),
    ("gate-version", "launch-gate-pre-specifications.md",
     re.compile(r"\b(?:launch[- ]gate|gate)\b(?:(?!\n\n).){0,80}?"
                r"\bv\d+\.\d+\b", re.S | re.I)),
    ("gate-verdict", "PROJECT-STATUS.md",
     re.compile(r"\b(?:NOT READY|GATE VERDICT)\b", re.I)),
    ("prerequisite", "PENDING-OWNER-DECISIONS.md",
     re.compile(r"\bP-\d+\b(?:(?!\n\n).){0,240}?"
                r"\b(?:satisfied|waived|ruled|resolved|answered|closed)\b",
                re.S | re.I)),
)

CURRENCY_HISTORICAL = re.compile(
    r"\b(?:histor\w*|superseded|retired|previously|formerly|no longer|"
    r"used to|at the time|as it stood|prior revision)\b", re.I)

CURRENCY_ASOF = re.compile(
    r"(?:\bas of\b|\bcounted\b|\bcorrected\b|\badded\b|\bmeasured\b)[^\n]{0,40}"
    r"\b20\d\d-\d\d-\d\d\b|\b20\d\d-\d\d-\d\d\b[^\n]{0,20}"
    r"(?:\bas of\b|\bcounted\b|\bcorrected\b)", re.I)

_GFM_FENCE = re.compile(r"^ {0,3}(`{3,}|~{3,})")


def _leading_banner(body):
    """The leading blockquote block at the top of a file, if it has one."""
    lines, out = body.splitlines(), []
    i = 0
    while i < len(lines) and (not lines[i].strip()
                              or lines[i].lstrip().startswith("#")):
        i += 1
    while i < len(lines) and (lines[i].startswith(">") or
                              (out and not lines[i].strip())):
        if lines[i].startswith(">"):
            out.append(lines[i])
        i += 1
    return "\n".join(out)


def _currency_contexts(body):
    """Split currency claims into blank-line contexts, or GFM table rows."""
    lines = body.splitlines()
    if not lines:
        return []

    fenced, in_fence, fence_char, fence_width = [], False, None, 0
    for line in lines:
        fenced.append(in_fence)
        marker = _GFM_FENCE.match(line)
        if marker:
            run = marker.group(1)
            char = run[0]
            if not in_fence:
                info = line[marker.end():]
                if char == "`" and "`" in info:
                    continue
                in_fence, fence_char, fence_width = True, char, len(run)
            elif (char == fence_char and len(run) >= fence_width and
                  not line[marker.end():].strip()):
                in_fence, fence_char, fence_width = False, None, 0

    contexts, paragraph = [], []

    def flush_paragraph():
        if paragraph:
            contexts.append("\n".join(paragraph))
            paragraph.clear()

    i = 0
    while i < len(lines):
        if _gfm_table_start(lines, i, fenced) is not None:
            flush_paragraph()
            contexts.append(lines[i])
            i += 2
            while (i < len(lines) and not fenced[i] and
                   _gfm_data_row(lines[i])):
                contexts.append(lines[i])
                i += 1
            continue

        paragraph.append(lines[i])
        if not lines[i].strip():
            flush_paragraph()
        i += 1

    flush_paragraph()
    return contexts


def cg27_default_path_currency(res, corpus=None):
    """A default-path file asserting current state derives it, or banners it."""
    label = "CG-27  default-path current-state claims are derived or bannered"
    if corpus is None:
        corpus = []
        for rel in CURRENCY_DEFAULT_PATH:
            try:
                corpus.append((rel, read(rel)))
            except OSError:
                corpus.append((rel, None))

    findings, examined, unreadable = [], 0, []
    for rel, body in corpus:
        if body is None:
            unreadable.append(rel)
            continue
        banner = _leading_banner(body)
        for cls, owner, pat in CURRENCY_CLASSES:
            for context in _currency_contexts(body):
                for m in pat.finditer(context):
                    examined += 1
                    if CURRENCY_HISTORICAL.search(context):
                        continue
                    if owner in context or owner in banner:
                        continue
                    if CURRENCY_ASOF.search(context):
                        continue
                    quote = " ".join(m.group(0).split())[:90]
                    findings.append(
                        f"{rel} — `{cls}` claim with nothing to check it "
                        f"against: \"{quote}\". Name `{owner}`, which owns "
                        f"this fact, in the paragraph or its table row, or "
                        f"in the file's leading banner; or carry an as-of "
                        f"date")

    note = (f"{len(corpus) - len(unreadable)} of {len(CURRENCY_DEFAULT_PATH)} "
            f"default-path file(s) read, {len(CURRENCY_CLASSES)} claim class"
            f"(es)")
    if unreadable:
        note += f"; unreadable, so Unknown rather than clean: {unreadable}"
    if not examined:
        res.add("WARN", label, 0, 0, "claim",
                note=note + " — no current-state claim matched, and a "
                            "zero-count check reports WARN, never PASS")
        return
    res.add("FAIL" if findings else "OK", label, examined, len(findings),
            "claim", note=note, details=findings)


def _cg27_fixtures():
    cases = []

    def _cur(body):
        c = Cap()
        cg27_default_path_currency(c, corpus=[("f.md", body)])
        return c.rows[0]

    def _table(*rows, banner=""):
        return ("# F\n\n" + banner +
                "| Claim | Evidence |\n| --- | --- |\n" +
                "\n".join(rows) + "\n")

    stale = (
        ("stale Wave A state",
         "# F\n\nWave A is accepted and installed.\n",
         "# F\n\nWave A is accepted and installed "
         "(`PROJECT-STATUS.md` owns this).\n"),
        ("stale Wave B state",
         "# F\n\nWave B is confirmed and the act was performed.\n",
         "# F\n\n> Where this and `PROJECT-STATUS.md` disagree, that record "
         "wins.\n\nWave B is confirmed and the act was performed.\n"),
        ("stale launch-gate version",
         "# F\n\nThe launch gate stands at v1.4 today.\n",
         "# F\n\nThe launch gate stands at v1.4 today "
         "(`launch-gate-pre-specifications.md` states its own version).\n"),
        ("stale first-spec prerequisite",
         "# F\n\nP-33 is satisfied, so authoring may begin.\n",
         "# F\n\nP-33 is satisfied as of 2026-08-13, so authoring may "
         "begin.\n"),
        ("stale gate verdict",
         "# F\n\nThe gate returned NOT READY.\n",
         "# F\n\nThe gate returned NOT READY; `PROJECT-STATUS.md` owns the "
         "current verdict.\n"),
    )
    for name, bad, good in stale:
        cases.append((f"CG-27 {name} — unanchored claim detected",
                      _cur(bad)[3] == 1))
        cases.append((f"CG-27 {name} — anchored twin raises nothing",
                      _cur(good)[3] == 0))

    table_sibling_historical = (
        "# F\n\n"
        "| Claim | Note |\n"
        "| --- | --- |\n"
        "| Wave A is accepted. | Current state |\n"
        "| Prior note | Historically, Wave A was accepted. |\n")
    cases.append((
        "CG-27 a sibling table row's historical marker does not exempt the current claim",
        _cur(table_sibling_historical)[3] == 1))

    cases.append((
        "CG-27 pipe-less GFM data rows remain independent claim contexts",
        _cur("# F\n\nClaim | Note\n--- | ---\n"
             "Wave A is accepted.\nHistorically true.\n")[2:4]
        == (1, 1)))

    cases.append((
        "CG-27 one-column GFM table rows remain independent claim contexts",
        _cur("# F\n\n| Claim |\n| --- |\n"
             "| Wave A is accepted. |\n| Historically true. |\n")[2:4]
        == (1, 1)))

    cases.append((
        "CG-27 tab-indented code does not open a fenced-code block",
        _cur("# F\n\n\t```\n\n| Claim | Note |\n| --- | --- |\n"
             "| Wave A is accepted. | Current state |\n"
             "| Prior note | Historically true. |\n")[2:4]
        == (1, 1)))

    cases.append((
        "CG-27 a backtick in the info string prevents a fence from opening",
        _cur("# F\n\n```bad`info\n\n"
             "| Claim | Note |\n| --- | --- |\n"
             "| Wave A is accepted. | Current state |\n"
             "| Prior note | Historically true. |\n\n```\n")[2:4]
        == (1, 1)))

    cases.append((
        "CG-27 a tilde fence permits a backtick in its info string",
        _cur("# F\n\n~~~bad`info\n\n"
             "| Claim | Note |\n| --- | --- |\n"
             "| Wave A is accepted. | Current state |\n"
             "| Prior note | Historically true. |\n\n~~~\n")[3]
        == 0))

    cases.append((
        "CG-27 even backslashes leave a trailing boundary pipe unescaped",
        _cur("# F\n\n| Claim | Evidence\\\\|\n| --- | --- |\n"
             "| Wave A is accepted. | Current state |\n"
             "| Prior note | Historically true. |\n")[2:4]
        == (1, 1)))

    cases.append((
        "CG-27 a same-row historical marker exempts the table claim",
        _cur(_table(
            "| Wave A is accepted. | Historically, this was true. |"))[3]
        == 0))

    cases.append((
        "CG-27 a sibling table row's owner does not satisfy the current claim",
        _cur(_table(
            "| Wave A is accepted. | Current state |",
            "| Other note | `PROJECT-STATUS.md` owns the wave state. |"))[3]
        == 1))

    cases.append((
        "CG-27 a sibling table row's as-of date does not satisfy the current claim",
        _cur(_table(
            "| P-33 is satisfied, so authoring may begin. | Current state |",
            "| Measurement note | counted as of 2026-08-13 |"))[3]
        == 1))

    cases.append((
        "CG-27 same-row owner and as-of evidence satisfy table claims",
        _cur(_table(
            "| Wave A is accepted. | `PROJECT-STATUS.md` |",
            "| The launch gate stands at v1.4. | `launch-gate-pre-specifications.md` |",
            "| P-33 is satisfied, so authoring may begin. | as of 2026-08-13 |"))[3]
        == 0))

    cases.append((
        "CG-27 a leading owner banner satisfies a table claim",
        _cur(_table(
            "| Wave B is confirmed and the act was performed. | Current state |",
            banner="> `PROJECT-STATUS.md` owns current wave state.\n\n"))[3]
        == 0))

    cases.append((
        "CG-27 malformed table pipes retain paragraph semantics",
        _cur("# F\n\n| Claim | Evidence |\n| not a delimiter |\n"
             "| Wave A is accepted. | Current state |\n"
             "| Prior note | Historically, Wave A was accepted. |\n")[0:4]
        == ("OK", "CG-27  default-path current-state claims are derived or bannered",
            2, 0)))

    cases.append((
        "CG-27 lone pipe lines are not table rows",
        _cur("# F\n\n| Wave A is accepted.\n"
             "| Historically, Wave A was accepted.\n")[3] == 0))

    cases.append((
        "CG-27 fenced table syntax retains paragraph semantics",
        _cur("# F\n\n````text\n```\n| Claim | Evidence |\n| --- | --- |\n"
             "| Wave A is accepted. | Current state |\n"
             "| Prior note | Historically, Wave A was accepted. |\n"
             "````\n")[3] == 0))

    cases.append((
        "CG-27 tab-indented table syntax retains paragraph semantics",
        _cur("# F\n\n\t| Claim | Evidence |\n\t| --- | --- |\n"
             "\t| Wave A is accepted. | Current state |\n"
             "\t| Prior note | Historically, Wave A was accepted. |\n")[3]
        == 0))

    c = _cur(_table(
        "| Wave A is accepted and Wave B is confirmed. | Current state |",
        "| Prior note | Historically, both were accepted. |"))
    cases.append((
        "CG-27 multiple claims in one table row are counted independently",
        c[0] == "FAIL" and c[2] == 2 and c[3] == 2))

    cases.append((
        "CG-27 correctly bannered historical statement raises nothing",
        _cur("# F\n\nHistorically, Wave A was accepted at the 2026-07 "
             "pass; that revision is superseded.\n")[3] == 0))

    cases.append((
        "CG-27 a banner naming the wrong owner does not satisfy the claim",
        _cur("# F\n\n> `PROJECT-STATUS.md` wins where this disagrees.\n\n"
             "The launch gate stands at v1.4.\n")[3] == 1))

    cases.append((
        "CG-27 a precedence banner buried below the prose does not count",
        _cur("# F\n\nWave A is accepted.\n\n> `PROJECT-STATUS.md` wins "
             "where this disagrees.\n")[3] == 1))

    cases.append(("CG-27 zero matched claims warns, never passes",
                  _cur("# F\n\nNothing current is asserted here.\n")[0]
                  == "WARN"))

    c = Cap()
    cg27_default_path_currency(c, corpus=[("gone.md", None)])
    cases.append(("CG-27 an unreadable default-path file is Unknown, "
                  "not clean", c.rows[0][0] == "WARN"))
    return cases


@check(
    "CG-27",
    owner=(
        "candidate: `policy-candidates/CRAFT-KNOWLEDGE-HYGIENE-POLICY-"
        "COMPACT.md` **CC-KNOW-11** ¶2 — \"Prose asserting what is "
        "currently true carries its as-of revision and is never the "
        "sole source for the fact it states.\" The policy is queued as "
        "P-12 and binds nothing yet, which is why this check is "
        "advisory"
    ),
    fixtures=(_cg27_fixtures,),
    order=27,
    advisory_kind="candidate_home",
    advisory_reason=(
        "rule's home is CC-KNOW-11 in the candidate knowledge-hygiene "
        "policy — advisory until P-12 is ruled"
    ),
    report_only=True,
)
def _run_cg27(ctx):
    cg27_default_path_currency(ctx.res)
