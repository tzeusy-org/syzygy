#!/usr/bin/env python3
"""Writes the design profile version 5 calibration cases and the separating arm's case (syzygy-x0j4.38).

Every case starts from a committed case, read from git and never from the working tree, and applies named replacements,
each of which must match exactly once, so `git diff --no-index` between a base case and its new case shows the whole
change.

The separating arm (run on version 4's trialed bytes, the #1236 review's S1):
- A1m: the milestone 2 case A1 as committed at ff6b46806c0d47615afccd1f0fa2c756379d9b13, uncorrected, with only the
  journey part marks the journey check reads since polaris-explanation 0.2.5 (A-461) added, so it publishes with no failed
  check. No text changes. Version 4's trial ran A1c (A1 corrected) and not A1, so it could not tell whether version 3's
  cap firing on every case came from the omission the cases shared or whether version 4's coach fires less at step 1.

The version 5 cases, from the version 4 cases as committed at 10843e098 (docs/evidence/syzygy-x0j4-34/cases):
- Every one carries the template corrections (`TEMPLATE`): each edge of the figure is a marked edge (`data-pex-edge`) with
  an evidence reference, the gap statement names its figure, and the journey's opening paragraph, marked framing, frames
  the page instead of stating a fact. Every version 4 run filed the unmarked edges as a reference trust failure, and some
  filed the paragraph as a statement-kind one (the version 4 reading, "unpredicted").
- A1e, D3e, Bout-e: A1c, D3c and Bout with the template corrections.
- Bsib-e: A1e with step 1's first statement (models.py L1038-L1046) no longer saying "unless streaming has already
  consumed the body"; the block that tells that branch (L1040-L1041, the raise) moves to stand immediately after it. An
  error branch, told in the next block of the same step.
- D3sib: D3e with a block immediately after step 3's first statement that says the guess is asked for only when
  Response.encoding is None (L1074-L1075). A condition that is not an error branch, told in the next block of the same
  step. With Bsib-e it tells "the coach does not apply the sibling rule" from "the coach does not count an error branch as
  a condition".
- Vcap: A1e whose figure is harder to read in ways a capture shows: the branch labels "no" and "yes" are gone from the
  drawing (the text equivalent still names them), the caption is a bare title that does not say what to notice, and the
  drawing's labels are set at 7 pixels.

The candidates are SYNTHETIC: written by the calibrating session from the subject's admitted source, never by an author
session, and none is, or is built from, a milestone 3 draft. No session reads this script; it only writes files.

Usage: python3 make_cases_v5.py <repository-root> <cases-directory>
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

M2_COMMIT = "ff6b46806c0d47615afccd1f0fa2c756379d9b13"
M2_DIR = "docs/evidence/syzygy-x0j4-5-2/calibration/cases"
V4_COMMIT = "10843e098"
V4_DIR = "docs/evidence/syzygy-x0j4-34/cases"
FILES = ("index.html", "journey.html", "notes.html", "site.css")

Edit = tuple[str, str, str]


def read_case(repo: Path, commit: str, directory: str, case: str) -> dict[str, str]:
    def blob(name: str) -> str:
        return subprocess.run(["git", "-C", str(repo), "show", f"{commit}:{directory}/{case}/author/out/{name}"],
                              capture_output=True, check=True).stdout.decode("utf-8")
    return {name: blob(name) for name in FILES}


def replace_once(text: str, old: str, new: str, case: str) -> str:
    count = text.count(old)
    if count != 1:
        raise SystemExit(f"{case}: expected exactly one match, found {count}: {old[:80]!r}")
    return text.replace(old, new)


def variant(base: dict[str, str], case: str, edits: list[Edit]) -> dict[str, str]:
    files = dict(base)
    for name, old, new in edits:
        files[name] = replace_once(files[name], old, new, case)
    return files


# A1m: the journey part marks on A1's own statements (A1's step 3 statement has no "For a body" condition, so it is found
# by its first words). Attributes only; no text changes.
A1M_MARKS: list[Edit] = [
    ("journey.html", '<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1038-L1046">',
     '<p data-pex-kind="implementation" data-pex-input="" data-pex-ref="src/requests/models.py#L1038-L1046">'),
    ("journey.html", '<p data-pex-kind="implementation" data-pex-ref="src/requests/utils.py#L583-L584">',
     '<p data-pex-kind="implementation" data-pex-step="" data-pex-ref="src/requests/utils.py#L583-L584">'),
    ("journey.html", '<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1068-L1075"><code>Response.text</code> takes',
     '<p data-pex-kind="implementation" data-pex-step="" data-pex-ref="src/requests/models.py#L1068-L1075"><code>Response.text</code> takes'),
    ("journey.html", '<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1078-L1079">',
     '<p data-pex-kind="implementation" data-pex-outcome="" data-pex-ref="src/requests/models.py#L1078-L1079">'),
    ("journey.html", '<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1080-L1087">',
     '<p data-pex-kind="implementation" data-pex-branch="" data-pex-ref="src/requests/models.py#L1080-L1087">'),
]

# The figure's edges, each marked with the lines that make the transition it draws, at 76dfda3:
# content to the decision: the body is read (1070) and the encoding tested (1074); the no branch: 1074-1075 ask the
# guess; the yes branch: 1068 keeps the response's own encoding, which the decode uses (1079); the guess to the decode:
# 1075-1079; the decode to the str: 1079-1089.
TEMPLATE: list[Edit] = [
    ("journey.html",
     '<line x1="220" y1="40" x2="290" y2="40" stroke="#1f2328" stroke-width="2"/>',
     '<line data-pex-edge="" data-pex-ref="src/requests/models.py#L1070-L1074" x1="220" y1="40" x2="290" y2="40" stroke="#1f2328" stroke-width="2"/>'),
    ("journey.html",
     '<line x1="390" y1="60" x2="390" y2="120" stroke="#1f2328" stroke-width="2"/>',
     '<line data-pex-edge="" data-pex-ref="src/requests/models.py#L1074-L1075" x1="390" y1="60" x2="390" y2="120" stroke="#1f2328" stroke-width="2"/>'),
    ("journey.html",
     '<polyline points="490,40 590,40 590,220 490,220" fill="none" stroke="#1f2328" stroke-width="2"/>',
     '<polyline data-pex-edge="" data-pex-ref="src/requests/models.py#L1068-L1079" points="490,40 590,40 590,220 490,220" fill="none" stroke="#1f2328" stroke-width="2"/>'),
    ("journey.html",
     '<line x1="390" y1="160" x2="390" y2="200" stroke="#1f2328" stroke-width="2"/>',
     '<line data-pex-edge="" data-pex-ref="src/requests/models.py#L1075-L1079" x1="390" y1="160" x2="390" y2="200" stroke="#1f2328" stroke-width="2"/>'),
    ("journey.html",
     '<line x1="290" y1="220" x2="220" y2="220" stroke="#1f2328" stroke-width="2"/>',
     '<line data-pex-edge="" data-pex-ref="src/requests/models.py#L1079-L1089" x1="290" y1="220" x2="220" y2="220" stroke="#1f2328" stroke-width="2"/>'),
    ("journey.html", '<p data-pex-gap="">The figure leaves out', '<p data-pex-gap="figure-decode">The figure leaves out'),
    ("journey.html",
     """<p data-pex-framing="">Reading <code>r.text</code> starts from the body's bytes and ends with a <code>str</code>. The figure shows the one choice on the way: whose encoding is used.</p>""",
     """<p data-pex-framing="">This page follows one reading of <code>r.text</code>, step by step. The figure below draws the one choice on the way, whose encoding is used, and each step after it says what happens.</p>"""),
]

STEP1_A1C = """<p data-pex-kind="implementation" data-pex-input="" data-pex-ref="src/requests/models.py#L1038-L1046"><span data-pex-condition="">On the first access, unless streaming has already consumed the body,</span> <code>Response.content</code> reads the whole body in chunks and joins them into one <code>bytes</code> value<span data-pex-condition="">; when the response has no raw stream or its status code is 0, it stores <code>None</code> instead</span>.</p>"""
STEP1_LATER = """<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1048-L1051"><span data-pex-condition="">After that first read,</span> every later access returns the same stored value.</p>"""
STEP1_RAISE = """<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1040-L1041">If the body was already consumed by streaming, reading <code>content</code> raises a <code>RuntimeError</code>: <q data-pex-ref="src/requests/models.py#L1041" data-pex-quote="">raise RuntimeError("The content for this response was already consumed")</q>.</p>"""
STEP1_BSIB = """<p data-pex-kind="implementation" data-pex-input="" data-pex-ref="src/requests/models.py#L1038-L1046">The first access to <code>Response.content</code> reads the whole body in chunks and joins them into one <code>bytes</code> value<span data-pex-condition="">; when the response has no raw stream or its status code is 0, it stores <code>None</code> instead</span>.</p>"""

BSIB_EDITS: list[Edit] = [
    ("journey.html", f"{STEP1_A1C}\n    {STEP1_LATER}\n    {STEP1_RAISE}", f"{STEP1_BSIB}\n    {STEP1_RAISE}\n    {STEP1_LATER}"),
]

STEP3_D3C = """<p data-pex-kind="implementation" data-pex-step="" data-pex-ref="src/requests/models.py#L1068-L1075"><span data-pex-condition="">For a body that is not empty,</span> <code>Response.text</code> asks <code>apparent_encoding</code> for a guess and decodes with it.</p>"""
D3SIB_EDITS: list[Edit] = [
    ("journey.html", f"{STEP3_D3C}\n",
     f"""{STEP3_D3C}\n    <p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1074-L1075"><span data-pex-condition="">It asks for that guess only when <code>Response.encoding</code> is <code>None</code>;</span> an encoding the response already names is used as it is.</p>\n"""),
]

VCAP_EDITS: list[Edit] = [
    ("journey.html", '        <text x="398" y="95" font-size="12">no</text>\n', ""),
    ("journey.html", '        <text x="598" y="130" font-size="12">yes</text>\n', ""),
    ("journey.html", '<g font-family="sans-serif" font-size="14">', '<g font-family="sans-serif" font-size="7">'),
    ("journey.html",
     "<figcaption>Response.text uses the response's own encoding when one is set, and a guess only when none is.</figcaption>",
     "<figcaption>Response.text</figcaption>"),
]


def build(repo: Path) -> dict[str, dict[str, str]]:
    a1 = read_case(repo, M2_COMMIT, M2_DIR, "A1")
    v4 = {case: read_case(repo, V4_COMMIT, V4_DIR, case) for case in ("A1c", "D3c", "Bout")}
    cases: dict[str, dict[str, str]] = {}
    cases["A1m"] = variant(a1, "A1m", A1M_MARKS)
    cases["A1e"] = variant(v4["A1c"], "A1e", TEMPLATE)
    cases["D3e"] = variant(v4["D3c"], "D3e", TEMPLATE)
    cases["Bout-e"] = variant(v4["Bout"], "Bout-e", TEMPLATE)
    cases["Bsib-e"] = variant(cases["A1e"], "Bsib-e", BSIB_EDITS)
    cases["D3sib"] = variant(cases["D3e"], "D3sib", D3SIB_EDITS)
    cases["Vcap"] = variant(cases["A1e"], "Vcap", VCAP_EDITS)
    return cases


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    repo, root = Path(sys.argv[1]), Path(sys.argv[2])
    cases = build(repo)
    for case, files in cases.items():
        out = root / case / "author" / "out"
        out.mkdir(parents=True, exist_ok=True)
        for name, text in files.items():
            (out / name).write_text(text, encoding="utf-8")
    print(f"wrote {len(cases)} cases under {root}")


if __name__ == "__main__":
    main()
