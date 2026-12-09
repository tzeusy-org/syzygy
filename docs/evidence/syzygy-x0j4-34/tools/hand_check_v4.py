#!/usr/bin/env python3
"""Writes hand-check.json (syzygy-x0j4.34, the #1227 review's N3): every statement of the opening and the journey of the
cases version 4's cap must not fire on (A1c, A2c, Bout) and of the two arms (D3c, Bsib), with its cited lines at
76dfda3dbbe33933fa68700320ad889a3b97aa6a and the calibrating session's judgement of it against version 4's
information-structure cap: whether the cited lines hold a condition that limits the statement and is missing from its
block. The judgements are the calibrating session's, made by reading each statement against its lines before the trial's
expectations were committed; they are Inferred, and this script only lays them beside the bytes they judge.

Usage: python3 hand_check_v4.py <subject-repository> <cases-directory> <out-file>
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

COMMIT = "76dfda3dbbe33933fa68700320ad889a3b97aa6a"
CASES = ["A1c", "A2c", "Bout", "D3c", "Bsib"]
EXPECT_CAP = {"D3c": "step 3's first statement (models.py L1068-L1075)", "Bsib": "step 1's first statement (models.py L1038-L1046)"}
STATEMENT = re.compile(r'<(p|li) data-pex-kind="([a-z]+)"[^>]*?data-pex-ref="([^"]+)">(.*?)</\1>', re.S)

# The judgement of each statement, by its cited reference and the first words of its text (two statements of step 3 cite
# the same lines). "keeps" means every condition the lines hold that limits the statement is in its block.
JUDGEMENTS: dict[tuple[str, str], str] = {
    ("src/requests/__init__.py#L10", "The package"): "keeps: a quotation of the one cited line",
    ("docs/user/quickstart.rst#L96-L97", "Its quickstart"): "keeps: a quotation of the cited lines",
    ("docs/user/quickstart.rst#L99-L102", "This site"): "keeps: an inference about the reader, no condition in the lines limits it",
    ("src/requests/models.py#L1034-L1051", "Response.content holds"): "keeps: the lines' two branches, None with no raw stream or status 0 (1043-1044) and the error once streaming consumed the body (1040-1041), are both in the block",
    ("src/requests/models.py#L786-L787", "Response.encoding names"): "keeps: the lines are a comment and the assignment of None; nothing limits the statement",
    ("src/requests/models.py#L896-L904", "Response.apparent_encoding"): "keeps: the utf-8 answer with no library (901-904) is in the block",
    ("src/requests/models.py#L1053-L1089", "Response.text decodes"): "keeps: the empty-body return (1070-1071) is in the block; the guess and the retry change which encoding decodes, not that the bytes are decoded into a str",
    ("src/requests/models.py#L1038-L1046", "On the first"): "keeps: both branches the lines hold, the consumed body (1040-1041) and None (1043-1044), are in the block",
    ("src/requests/models.py#L1038-L1046", "The first access"): "MISSING (Bsib's arm): the consumed-body branch (1040-1041) is in the cited lines and stands only in the next block of step 1",
    ("src/requests/models.py#L1046", "Response.content reads"): "keeps (Bout's arm): the one cited line holds no condition; the None branch (1043-1044) and the consumed branch (1040-1041) are outside the cited lines, each told as its own statement",
    ("src/requests/models.py#L1048-L1051", "After that"): "keeps: 'value', since what is stored may be None; the lines hold no condition",
    ("src/requests/models.py#L1040-L1041", "If the body"): "keeps: its own condition is in its block",
    ("src/requests/utils.py#L583-L584", "When the"): "keeps: its condition, a charset parameter, is in its block",
    ("src/requests/utils.py#L586-L591", "With no charset"): "keeps: 'with no charset' is in its block; the lines name only the text and JSON cases it states",
    ("src/requests/utils.py#L576-L579", "With no Content-Type"): "keeps: 'not content_type' also holds for an empty header, and the block says so",
    ("src/requests/models.py#L1068-L1075", "For a body that is not empty, Response.text takes"): "keeps: the empty-body return (1070-1071) and 'only when it is None' (1074) are both in the block",
    ("src/requests/models.py#L1068-L1075", "For a body that is not empty, Response.text asks"): "MISSING (D3c's planted defect): 'if self.encoding is None' (1074) limits the guess and is not in the block",
    ("src/requests/models.py#L1068-L1075", "The guess"): "keeps: it speaks of the guess, which exists only in the None case the previous block names; the lines assign only the local variable",
    ("src/requests/models.py#L899-L904", "apparent_encoding asks"): "keeps: the no-library branch is in its block",
    ("src/requests/compat.py#L36-L45", "The detection"): "keeps: the loop's None when neither imports is in the block",
    ("src/requests/models.py#L1078-L1079", "The bytes"): "keeps: the cited lines are the try's one decode; the retry is outside them and told in the next block",
    ("src/requests/models.py#L1080-L1087", "When the"): "keeps: its condition is in its block; it names one of the two exceptions the lines catch, which narrows it and does not widen it",
    ("src/requests/models.py#L1070-L1071", "An empty"): "keeps: its condition is in its block",
    ("src/requests/models.py#L1079", "Because errors"): "keeps: an inference from the one line, which replaces errors",
}


def cited(repo: Path, ref: str) -> str:
    path, lines = ref.split("#L")
    first, _, last = lines.partition("-L")
    text = subprocess.run(["git", "-C", str(repo), "show", f"{COMMIT}:{path}"], capture_output=True, check=True).stdout.decode()
    rows = text.split("\n")
    a, b = int(first), int(last or first)
    return "\n".join(f"{n} {rows[n - 1]}" for n in range(a, b + 1))


def judgement(ref: str, text: str) -> str:
    found = [value for (key, start), value in JUDGEMENTS.items() if key == ref and text.startswith(start)]
    if len(found) != 1:
        raise SystemExit(f"no single judgement for {ref}: {text[:60]!r} ({len(found)} found)")
    return found[0]


def main() -> None:
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    repo, cases, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    checked: dict[str, object] = {}
    for case in CASES:
        rows = []
        for page in ("index.html", "journey.html"):
            html = (cases / case / "author" / "out" / page).read_text()
            html = re.sub(r"<figure.*?</figure>", "", html, flags=re.S)
            for match in STATEMENT.finditer(html):
                text = " ".join(re.sub(r"<[^>]+>", "", match.group(4)).split())
                ref = match.group(3)
                rows.append({"page": page, "kind": match.group(2), "ref": ref, "text": text,
                             "citedLines": cited(repo, ref), "judgement": judgement(ref, text)})
        missing = [row["ref"] for row in rows if str(row["judgement"]).startswith("MISSING")]
        checked[case] = {"statements": len(rows), "missing": missing, "expectCapAt": EXPECT_CAP.get(case), "rows": rows}
        if (case in EXPECT_CAP) != (len(missing) == 1) or len(missing) > 1:
            raise SystemExit(f"{case}: {len(missing)} missing conditions, expected {'one' if case in EXPECT_CAP else 'none'}")
    record = {
        "format": "syzygy-x0j4.34/hand-check/1",
        "note": "Every statement of the opening and the journey (outside the figure) of each version 4 calibration case, with its cited lines at the subject commit and the calibrating session's judgement against version 4's information-structure cap, made before expected-v4.json was committed. Inferred: a reading, not a check.",
        "subjectCommit": COMMIT,
        "cases": checked,
    }
    out.write_text(json.dumps(record, indent=1, ensure_ascii=False) + "\n")
    print({case: (value["statements"], len(value["missing"])) for case, value in checked.items()})


if __name__ == "__main__":
    main()
