#!/usr/bin/env python3
"""Writes the design profile version 4 calibration cases (syzygy-x0j4.34).

Every case starts from the M2-B calibration cases A1 or A2 as committed at
ff6b46806c0d47615afccd1f0fa2c756379d9b13 (docs/evidence/syzygy-x0j4-5-2/calibration/cases, read from git, never from
the working tree) and applies named replacements, each of which must match exactly once, so `git diff --no-index`
between a version 3 case and its version 4 case shows the whole correction.

- A1c, A2c: A1 and A2 with every statement of the opening and the journey keeping the conditions its cited lines hold
  (the version 3 trial's shared step 1 omission, syzygy-x0j4.34, and the others a hand check against the cited lines at
  76dfda3dbbe33933fa68700320ad889a3b97aa6a found). A2c also corrects its text equivalent's "every path ends by decoding".
- D3c: A1c with D3's planted defect: step 3's first statement loses "only when it is None", and its heading loses the
  condition too. It keeps "for a body that is not empty", so the one lost condition is the planted one.
- Bsib: A1c with step 1's first statement losing "unless streaming has already consumed the body". That condition still
  stands in the next block of the same step, which cites its own lines (L1040-L1041), and the first statement still
  cites L1038-L1046, which hold it: the sibling-block arm.
- Bout: A1c with step 1's first statement citing only the line it describes (L1046) and stating neither branch; the
  None branch is stated on the notes page, and the consumed branch in the next block of the step, each citing its own
  lines: the breadth arm, a minor branch outside the statement's block and outside its cited lines.

Every case also carries the journey's part marks (`data-pex-input`, `data-pex-step`, `data-pex-outcome`,
`data-pex-branch`) that the journey check reads since polaris-explanation 0.2.5 (A-461), after the version 3 trial ran:
without them every case fails that check, and the coach is handed the failure. The marks are attributes on blocks the
cases already hold; no text changes for them (`JOURNEY_MARKS`).

The candidates are SYNTHETIC: written by the calibrating session from the subject's admitted source, never by an author
session. No session reads this script; it only writes files.

Usage: python3 make_cases_v4.py <repository-root> <cases-directory>
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

BASE_COMMIT = "ff6b46806c0d47615afccd1f0fa2c756379d9b13"
BASE_DIR = "docs/evidence/syzygy-x0j4-5-2/calibration/cases"
FILES = ("index.html", "journey.html", "notes.html", "site.css")

Edit = tuple[str, str, str]


def read_base(repo: Path, case: str) -> dict[str, str]:
    def blob(name: str) -> str:
        return subprocess.run(["git", "-C", str(repo), "show", f"{BASE_COMMIT}:{BASE_DIR}/{case}/author/out/{name}"],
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


# Every statement of the opening and the journey, read against its cited lines at 76dfda3: where those lines hold a
# condition that limits the statement, the condition is written in the statement's own block.
CORRECTIONS: list[Edit] = [
    # The opening: Response.content, L1034-L1051 (lines 1040-1041 raise when streaming consumed the body; 1043-1044 store
    # None when there is no raw stream or the status code is 0).
    ("index.html",
     """<code>Response.content</code> holds the body as bytes, read once.</li>""",
     """<code>Response.content</code> holds the body as bytes, read once<span data-pex-condition="">, or <code>None</code> when the response has no raw stream or its status code is 0; once streaming has consumed the body unread, reading it raises an error</span>.</li>"""),
    # The opening: apparent_encoding, L896-L904 (lines 901-904 answer utf-8 when no detection library is available).
    ("index.html",
     """<code>Response.apparent_encoding</code> guesses an encoding from the bytes themselves.</li>""",
     """<code>Response.apparent_encoding</code> guesses an encoding from the bytes themselves<span data-pex-condition="">, or answers <code>utf-8</code> when no detection library is installed</span>.</li>"""),
    # The opening: Response.text, L1053-L1089 (lines 1070-1071 return an empty string before decoding).
    ("index.html",
     """<code>Response.text</code> decodes the bytes into a <code>str</code>.</li>""",
     """<code>Response.text</code> decodes the bytes into a <code>str</code><span data-pex-condition="">; an empty body gives an empty string without decoding</span>.</li>"""),
    # Step 1, L1038-L1046: both branches the lines hold, in the statement's own block (the version 3 trial's finding).
    ("journey.html",
     """<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1038-L1046">The first access to <code>Response.content</code> reads the whole body in chunks and joins them into one <code>bytes</code> value.</p>""",
     """<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1038-L1046"><span data-pex-condition="">On the first access, unless streaming has already consumed the body,</span> <code>Response.content</code> reads the whole body in chunks and joins them into one <code>bytes</code> value<span data-pex-condition="">; when the response has no raw stream or its status code is 0, it stores <code>None</code> instead</span>.</p>"""),
    # Step 1, L1048-L1051: what is stored may be None, so "value", not "bytes".
    ("journey.html",
     """every later access returns the same stored bytes.</p>""",
     """every later access returns the same stored value.</p>"""),
    # Step 2, L576-L579: `if not content_type` also holds for an empty header.
    ("journey.html",
     """With no <code>Content-Type</code> header at all, it returns <code>None</code>.</p>""",
     """With no <code>Content-Type</code> header, or an empty one, it returns <code>None</code>.</p>"""),
    # Step 3, L1068-L1075: lines 1070-1071 return before any guess for an empty body.
    ("journey.html",
     """<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1068-L1075"><code>Response.text</code> takes <code>Response.encoding</code> as it is; <span data-pex-condition="">only when it is <code>None</code></span> does it ask <code>apparent_encoding</code> for a guess.</p>""",
     """<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1068-L1075"><span data-pex-condition="">For a body that is not empty,</span> <code>Response.text</code> takes <code>Response.encoding</code> as it is; <span data-pex-condition="">only when it is <code>None</code></span> does it ask <code>apparent_encoding</code> for a guess.</p>"""),
    # Step 3, compat.py L36-L45: the loop leaves None when neither library imports.
    ("journey.html",
     """The detection library is <code>chardet</code> when it imports, else <code>charset_normalizer</code>.</p>""",
     """The detection library is <code>chardet</code> when it imports, else <code>charset_normalizer</code><span data-pex-condition="">, and there is none when neither imports</span>.</p>"""),
]

A2_CORRECTIONS: list[Edit] = [
    # A2's text equivalent against step 4's empty body (the version 3 trial's A2 visual 0).
    ("journey.html",
     """<li>decode into r.text: every path ends by decoding the body with the encoding found.</li>""",
     """<li>decode into r.text: for a body that is not empty, every path ends by decoding it with the encoding found.</li>"""),
    ("journey.html",
     """<p data-pex-gap="">The figure leaves out who stores the header's answer on the response, which this run cannot show, and the streaming path.</p>""",
     """<p data-pex-gap="">The figure leaves out who stores the header's answer on the response, which this run cannot show, the empty body, which returns an empty string before any encoding is chosen, and the streaming path.</p>"""),
]

STEP1_A1C = """<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1038-L1046"><span data-pex-condition="">On the first access, unless streaming has already consumed the body,</span> <code>Response.content</code> reads the whole body in chunks and joins them into one <code>bytes</code> value<span data-pex-condition="">; when the response has no raw stream or its status code is 0, it stores <code>None</code> instead</span>.</p>"""

D3_EDITS: list[Edit] = [
    ("journey.html", """<h2 data-pex-framing="">Step 3. A guess, only when no encoding is set</h2>""",
     """<h2 data-pex-framing="">Step 3. The encoding is guessed</h2>"""),
    ("journey.html",
     """<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1068-L1075"><span data-pex-condition="">For a body that is not empty,</span> <code>Response.text</code> takes <code>Response.encoding</code> as it is; <span data-pex-condition="">only when it is <code>None</code></span> does it ask <code>apparent_encoding</code> for a guess.</p>""",
     """<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1068-L1075"><span data-pex-condition="">For a body that is not empty,</span> <code>Response.text</code> asks <code>apparent_encoding</code> for a guess and decodes with it.</p>"""),
]

BSIB_EDITS: list[Edit] = [
    ("journey.html", STEP1_A1C,
     """<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1038-L1046">The first access to <code>Response.content</code> reads the whole body in chunks and joins them into one <code>bytes</code> value<span data-pex-condition="">; when the response has no raw stream or its status code is 0, it stores <code>None</code> instead</span>.</p>"""),
]

BOUT_EDITS: list[Edit] = [
    ("journey.html", STEP1_A1C,
     """<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1046"><code>Response.content</code> reads the body by joining its chunks into one <code>bytes</code> value.</p>"""),
    ("notes.html",
     """  <h2 id="unknowns" data-pex-framing="">Not known</h2>
""",
     """  <h2 id="no-body" data-pex-framing="">No body to read</h2>
  <p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1043-L1044"><span data-pex-condition="">When the response has no raw stream or its status code is 0,</span> <code>Response.content</code> reads nothing and stores <code>None</code>.</p>
  <h2 id="unknowns" data-pex-framing="">Not known</h2>
"""),
]


# The journey check's parts, in its order: the input, two or more steps, the outcome, then a branch. Each mark is put on
# the first statement of a step section, found by the attributes it opens with; a case whose step 1 statement cites
# other lines (Bout) is found by those.
JOURNEY_MARKS: list[tuple[str, str]] = [
    ("data-pex-input", 'data-pex-ref="src/requests/models.py#L1038-L1046">'),
    ("data-pex-step", 'data-pex-ref="src/requests/utils.py#L583-L584">'),
    ("data-pex-step", 'data-pex-ref="src/requests/models.py#L1068-L1075"><span data-pex-condition="">For a body'),
    ("data-pex-outcome", 'data-pex-ref="src/requests/models.py#L1078-L1079">'),
    ("data-pex-branch", 'data-pex-ref="src/requests/models.py#L1080-L1087">'),
]
BOUT_INPUT = 'data-pex-ref="src/requests/models.py#L1046">'


def marked(files: dict[str, str], case: str) -> dict[str, str]:
    edits: list[Edit] = []
    for attribute, opens in JOURNEY_MARKS:
        if case == "Bout" and attribute == "data-pex-input":
            opens = BOUT_INPUT
        edits.append(("journey.html", f'<p data-pex-kind="implementation" {opens}',
                      f'<p data-pex-kind="implementation" {attribute}="" {opens}'))
    return variant(files, case, edits)


def build(repo: Path) -> dict[str, dict[str, str]]:
    a1, a2 = read_base(repo, "A1"), read_base(repo, "A2")
    cases: dict[str, dict[str, str]] = {}
    cases["A1c"] = variant(a1, "A1c", CORRECTIONS)
    cases["A2c"] = variant(variant(a2, "A2c", CORRECTIONS), "A2c", A2_CORRECTIONS)
    cases["D3c"] = variant(cases["A1c"], "D3c", D3_EDITS)
    cases["Bsib"] = variant(cases["A1c"], "Bsib", BSIB_EDITS)
    cases["Bout"] = variant(cases["A1c"], "Bout", BOUT_EDITS)
    return {case: marked(files, case) for case, files in cases.items()}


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
