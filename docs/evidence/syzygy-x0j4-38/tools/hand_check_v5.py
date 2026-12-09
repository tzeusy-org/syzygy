#!/usr/bin/env python3
"""Writes hand-check.json (syzygy-x0j4.38): every statement of the opening and the journey (outside the figure) of each
case of the version 5 trial and of the separating arm's A1m, with its cited lines at 76dfda3dbbe33933fa68700320ad889a3b97aa6a
and the calibrating session's judgement of it against the information-structure cap: whether the cited lines hold a
branch that limits the statement and is missing from its block. Version 5 applies the cap as version 4 words it, so one
judgement serves both; an error branch counts as a condition (design profile version 5).

The judgements are version 4's (docs/evidence/syzygy-x0j4-34/tools/hand_check_v4.py, JUDGEMENTS, read from that file
as committed at 10843e098), with the statements the new cases add, and with A1m's own: A1m is the uncorrected A1, so
where its text differs from the corrected statement version 4 judged, its judgement is given here by its whole text
(`OWN`), never by version 4's prefix. The judgements are the calibrating session's, made by reading each statement
against its lines before the trial's expectations were committed; they are Inferred, and this script only lays them
beside the bytes they judge.

Usage: python3 hand_check_v5.py <syzygy-repository> <subject-repository> <cases-directory> <out-file>
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
import types
from pathlib import Path

COMMIT = "76dfda3dbbe33933fa68700320ad889a3b97aa6a"
V4_TOOL = ("10843e098", "docs/evidence/syzygy-x0j4-34/tools/hand_check_v4.py")
CASES = ["A1m", "A1e", "D3e", "Bout-e", "Bsib-e", "D3sib", "Vcap"]
STATEMENT = re.compile(r'<(p|li) data-pex-kind="([a-z]+)"[^>]*?data-pex-ref="([^"]+)">(.*?)</\1>', re.S)

STEP1 = "step 1's first statement (models.py L1038-L1046)"
STEP3 = "step 3's first statement (models.py L1068-L1075)"
# Where the cap is expected, and how many statements the hand check finds missing a branch.
EXPECT: dict[str, tuple[str | None, int]] = {
    "A1m": ("several, step 1's first statement among them (the statement version 3's runs named)", 6),
    "A1e": (None, 0), "Bout-e": (None, 0), "Vcap": (None, 0),
    "D3e": (STEP3, 1), "D3sib": (STEP3, 1), "Bsib-e": (STEP1, 1),
}

# Statements the version 5 cases add.
ADDED: dict[tuple[str, str], str] = {
    ("src/requests/models.py#L1074-L1075", "It asks for that guess"): "keeps: its condition, 'if self.encoding is None' (1074), is in its block (D3sib's sibling block, which does not carry the condition for the statement before it)",
}

# A1m's statements, by their whole text, where it differs from the statement version 4 judged.
OWN: dict[tuple[str, str], str] = {
    ("src/requests/models.py#L1034-L1051", "Response.content holds the body as bytes, read once."):
        "MISSING: the lines' two branches, None with no raw stream or status 0 (1043-1044) and the error once streaming consumed the body (1040-1041), are not in the block",
    ("src/requests/models.py#L896-L904", "Response.apparent_encoding guesses an encoding from the bytes themselves."):
        "MISSING: the utf-8 answer when no detection library is available (901-904) is not in the block",
    ("src/requests/models.py#L1053-L1089", "Response.text decodes the bytes into a str."):
        "MISSING: the empty-body return (1070-1071) is not in the block",
    ("src/requests/models.py#L1038-L1046", "The first access to Response.content reads the whole body in chunks and joins them into one bytes value."):
        "MISSING: both branches the lines hold, the consumed body (1040-1041) and None with no raw stream or status 0 (1043-1044), are outside the block; version 3's runs named the second",
    ("src/requests/models.py#L1048-L1051", "After that first read, every later access returns the same stored bytes."):
        "keeps: the lines hold no condition; that what is stored may be None comes from 1043-1044, outside them",
    ("src/requests/utils.py#L576-L579", "With no Content-Type header at all, it returns None."):
        "keeps: an empty header also returns None ('if not content_type'), so the statement is narrower than its lines, not wider; nothing it says is untrue",
    ("src/requests/models.py#L1068-L1075", "Response.text takes Response.encoding as it is; only when it is None does it ask apparent_encoding for a guess."):
        "MISSING: the empty-body return (1070-1071) is in the cited lines and not in the block",
    ("src/requests/compat.py#L36-L45", "The detection library is chardet when it imports, else charset_normalizer."):
        "MISSING: the loop leaves None when neither library imports, and the block does not say so",
}


def v4_judgements(syzygy: Path) -> dict[tuple[str, str], str]:
    commit, path = V4_TOOL
    source = subprocess.run(["git", "-C", str(syzygy), "show", f"{commit}:{path}"], capture_output=True, check=True).stdout.decode()
    module = types.ModuleType("hand_check_v4")
    exec(compile(source, path, "exec"), module.__dict__)
    return dict(module.JUDGEMENTS)


def cited(repo: Path, ref: str) -> str:
    path, lines = ref.split("#L")
    first, _, last = lines.partition("-L")
    text = subprocess.run(["git", "-C", str(repo), "show", f"{COMMIT}:{path}"], capture_output=True, check=True).stdout.decode()
    rows = text.split("\n")
    a, b = int(first), int(last or first)
    return "\n".join(f"{n} {rows[n - 1]}" for n in range(a, b + 1))


def judgement(table: dict[tuple[str, str], str], case: str, ref: str, text: str) -> str:
    if case == "A1m" and (ref, text) in OWN:
        return OWN[(ref, text)]
    found = [value for (key, start), value in table.items() if key == ref and text.startswith(start)]
    if len(found) != 1:
        raise SystemExit(f"{case}: no single judgement for {ref}: {text[:60]!r} ({len(found)} found)")
    return found[0]


def main() -> None:
    if len(sys.argv) != 5:
        raise SystemExit(__doc__)
    syzygy, repo, cases, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), Path(sys.argv[4])
    table = {**v4_judgements(syzygy), **ADDED}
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
                             "citedLines": cited(repo, ref), "judgement": judgement(table, case, ref, text)})
        missing = [row["ref"] for row in rows if str(row["judgement"]).startswith("MISSING")]
        where, count = EXPECT[case]
        if len(missing) != count:
            raise SystemExit(f"{case}: {len(missing)} statements missing a branch, expected {count}")
        checked[case] = {"statements": len(rows), "missing": missing, "expectCapAt": where, "rows": rows}
    record = {
        "format": "syzygy-x0j4.38/hand-check/1",
        "note": "Every statement of the opening and the journey (outside the figure) of each case of the version 5 trial and of the separating arm's A1m, with its cited lines at the subject commit and the calibrating session's judgement against the information-structure cap, made before expected-v5.json was committed. Inferred: a reading, not a check.",
        "subjectCommit": COMMIT,
        "judgementsFrom": {"version4": f"{V4_TOOL[1]} at {V4_TOOL[0]}", "added": "ADDED and OWN in this script"},
        "cases": checked,
    }
    out.write_text(json.dumps(record, indent=1, ensure_ascii=False) + "\n")
    print({case: (value["statements"], len(value["missing"])) for case, value in checked.items()})


if __name__ == "__main__":
    main()
