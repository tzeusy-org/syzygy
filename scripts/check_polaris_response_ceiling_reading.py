#!/usr/bin/env python3
"""Check the response-ceiling reading packet (syzygy-dov.27, P-77 Q2).

The packet is a plain owner-direction offering: it binds no digest, so
there is no manifest to build. What can drift is what it quotes and what it
covers. This script checks, read-only:

  C1 every quoted clause is present, whitespace-normalized, both in its
     source file and in the packet;
  C2 the packet names every response ceiling whose registry sentence opens
     "the final encoded HTTP body", in the registry as it stands and as the
     candidate .18 patch would leave it;
  C3 no non-test TypeScript or JavaScript source under apps/*/src or
     packages/*/src carries compression code outside what an issued,
     unwithdrawn direction permits (a sweep over zero files fails). The
     direction permits a coding only through fixed markers: paragraph 1
     ("THE READING.") carries a Q1 (a) or (b) answer, and paragraph 2
     ("WHAT MAY SHIP.") opens with a clause in PERMIT_MARKERS. Today the
     one marker is the issued Q5 (a) clause, which permits gzip: the terms
     zlib, gzip and content-encoding leave the sweep and every other term
     stays in it. A decisions file anywhere under decisions/ closes the
     gate when one of its paragraphs names the direction (file name or
     Decision ID) beside a form of "withdraw" or "narrow", or when it names
     the direction anywhere and carries a labelled "Withdraws:" line.
  C4 the packet keeps its candidate banner, an open-questions section in
     which every question states a default, and no 64-hex digest;
  C5 every candidate patch under contracts/candidates/*/proposed/ that
     targets a quoted file leaves every quote from that file intact, both
     applied alone and composed in sequence with the others (sorted by
     path; a patch that does not apply on top of the earlier ones is
     reported, not failed).

Fixtures live in ``scripts/tests/test_check_polaris_response_ceiling_reading.py``.

Known limits of C3 (R-DOV27-2 N2/N3, bd syzygy-dov.31), none fail-open on
the issued direction's own text:
  - the sweep is a line-level term match, not a parse: compression reached
    through an alias, a computed import specifier, a dependency other than
    the `compression` package, or a coding name split across lines is not
    seen;
  - unlabelled prose whose naming words and withdrawing words sit in
    different paragraphs (a blank line or a new list item apart) does not
    close the gate, and one that names neither the file nor the Decision ID
    is not seen at all. A record that names the file or Decision ID anywhere
    and carries a labelled "Withdraws:" or "Narrows:" line (also
    "Withdrawn:", "Narrowed:") anywhere closes it, whatever paragraph the
    label sits in (syzygy-xohp); the label is not checked against what it
    withdraws, so an unrelated labelled line in a record naming the
    direction also closes it (fail-closed);
  - any withdrawal or narrowing word closes the gate, whatever it narrows
    (fail-closed);
  - a direction permitting a coding other than gzip opens nothing until
    PERMIT_MARKERS names its clause (fail-closed);
  - the sweep reads apps/*/src and packages/*/src only, minus node_modules,
    dist and test-fixtures, and skips *.test.* files.
"""
from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

DECISIONS = ".syzygy/governance/decisions"
PACKET = f"{DECISIONS}/POLARIS-RESPONSE-CEILING-READING-DECISION-PACKET.md"
DIRECTION = f"{DECISIONS}/POLARIS-RESPONSE-CEILING-READING-DIRECTION.md"
REGISTRY = ".syzygy/governance/declarations/adapter-registry/POLARIS-BUTLERS-PROJECT-SHAPE-OBSERVER-CANDIDATE.json"
CANDIDATES = ".syzygy/governance/contracts/candidates"
BRIEFING_PATCH = f"{CANDIDATES}/pwb-registry-currency-briefing-amendment/proposed/POLARIS-BUTLERS-PROJECT-SHAPE-OBSERVER-CANDIDATE.json.patch"
RULINGS = f"{DECISIONS}/POLARIS-PURSUIT-OWNER-RULINGS-P68-P83-DECISION.md"
CONTINUATION = f"{DECISIONS}/PWB-IMPLEMENTATION-AUTHORIZATION-CONTINUATION-ACT.md"
RETENTION = f"{DECISIONS}/POLARIS-RETAINED-EVALUATIONS-RETENTION-POSTURE-DIRECTION.md"
ROUTES = "apps/three-surface-poc/src/routes.ts"
SPEC = "openspec/changes/polaris-project-wide-butlers-model/specs/polaris-project-wide-butlers-model/spec.md"
VISION = ".syzygy/governance/doctrine/vision.md"

CEILING_PREFIX = "the final encoded HTTP body"
IN_FORCE_CEILINGS = ("maxHumanResponseBytes", "maxMachineResponseBytes")

QUOTES: tuple[tuple[str, str, str], ...] = (
    ("P-77 Q2 ruling", RULINGS, "Q2 compression needs a dated owner act on the ceiling reading before it ships"),
    ("P-77 registry consequence", RULINGS, "The registry entry is edited on no arm."),
    ("P-79 Q1 ruling", RULINGS, "a retention-posture change needing an owner act before slice 1"),
    ("continuation trigger", CONTINUATION, "a change to the constraints or envelope the 2026-09-05 registry entry declares"),
    ("retention direction shape", RETENTION, "binds no artifact digest, needs no manifest or recorder script"),
    ("human ceiling sentence", REGISTRY, "the final encoded HTTP body for each Polaris HTML response"),
    ("machine ceiling sentence", REGISTRY, "the final encoded HTTP body for each authenticated Polaris machine JSON response"),
    ("final-output breach rule", REGISTRY, "final-output breaches emit only a bounded typed failure carrying evaluation identity, limit identity, declared value, observed value and population counts; no truncated or success-shaped model is emitted"),
    ("measurement line", ROUTES, "const observed = Buffer.byteLength(body, 'utf8');"),
    ("PWB-REQ-006 ceiling sentence", SPEC, "Final encoded human HTML and machine JSON SHALL each have an explicit byte ceiling."),
    ("PWB-REQ-006 scenario title", SPEC, "Resource breach is bounded and explicit"),
    ("PWB-REQ-006 scenario AND", SPEC, "human and machine responses stay within their own declared encoded-byte ceilings"),
    ("PWB-REQ-006 oracle", SPEC, "exact final encoded-byte counts"),
    (".18 briefing sentence", BRIEFING_PATCH, "the final encoded HTTP body for each authenticated derived read-only machine view response"),
    ("VIS-2 heading", VISION, "No evidence means Unknown, not success"),
    ("per-source UTF-8 sentence", REGISTRY, "the exact UTF-8 blob before classification or parsing"),
    ("PWB-REQ-006 primary warrant", SPEC, "primary: SEC-3"),
)

# Each sweep term, with the coding whose permission takes it out of the
# sweep (None: no direction permits it). One selftest line pins each term.
COMPRESSION_TERMS: tuple[tuple[str, str, str | None], ...] = (
    ("zlib", r"zlib", "gzip"),
    ("gzip", r"gzip", "gzip"),
    ("content-encoding", r"content-encoding", "gzip"),
    ("brotli", r"brotli", None),
    ("br literal", r"""['"`]br['"`]""", None),
    ("deflate", r"deflate", None),
    ("CompressionStream", r"CompressionStream", None),
    ("compression package", r"""['"`]compression['"`]""", None),
)
SOURCE_FILE = re.compile(r"\.(?:[mc]?ts|[mc]?js)$")
TEST_FILE = re.compile(r"\.test\.(?:[mc]?ts|[mc]?js)$")

# An issued direction opens C3 only through fixed markers: paragraph 1 ("THE
# READING.", up to "WHAT MAY SHIP.") answers Q1 (a) or (b), and paragraph 2
# ("WHAT MAY SHIP.", up to paragraph 3) opens with a clause named here. A
# decline that quotes the reading, or a paragraph 2 that merely mentions a
# coding, opens nothing (R-DOV27-2 M1, M2).
READING = "THE READING."
READING_ANSWERS = (
    "before any HTTP content coding is applied",
    "as sent, after any HTTP content coding",
)
MAY_SHIP = "WHAT MAY SHIP."
PERMIT_MARKERS: tuple[tuple[str, str], ...] = (
    ("gzip response compression, applied only when the client accepts gzip", "gzip"),
)
WITHDRAW = re.compile(r"withdr[ae]w|narrow", re.I)
# A blank line, or the start of a list item, opens a new paragraph.
PARAGRAPH = re.compile(r"\n[ \t>]*\n|\n(?=[ \t>]*(?:\d+\.|[-*+])[ \t])")
# A labelled withdrawal line is Decision-ID-bound by the record naming the
# direction anywhere, not by sharing a paragraph with the name.
WITHDRAW_LABEL = re.compile(r"^[ \t>*_-]*(?:\d+\.[ \t]*)?\**(?:withdraws|withdrawn|narrows|narrowed)\**[ \t]*:", re.I | re.M)
DECISION_ID = re.compile(r"Decision ID:\s*`([^`]+)`")
HEX64 = re.compile(r"(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])")


def normalize(text: str) -> str:
    text = re.sub(r"(?m)^[ \t]*>[ \t]?", "", text)
    text = re.sub(r"(\w)-\s*\n\s*(\w)", r"\1-\2", text)
    return re.sub(r"\s+", " ", text)


def read(root: str, rel: str) -> str | None:
    path = os.path.join(root, rel)
    if not os.path.isfile(path):
        return None
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def check_quotes(root: str) -> list[str]:
    findings = []
    packet = read(root, PACKET)
    if packet is None:
        return [f"C1 packet missing: {PACKET}"]
    npacket = normalize(packet)
    for label, rel, text in QUOTES:
        body = read(root, rel)
        if body is None:
            findings.append(f"C1 {label}: source missing: {rel}")
            continue
        if normalize(text) not in normalize(body):
            findings.append(f"C1 {label}: not found in {rel}")
        if normalize(text) not in npacket:
            findings.append(f"C1 {label}: not quoted in the packet")
    return findings


def _apply_alone(root: str, patch_rel: str, target_rel: str) -> str | None:
    """Return the target's bytes after applying the patch alone, or None."""
    source = read(root, target_rel)
    if source is None:
        return None
    with tempfile.TemporaryDirectory() as tmp:
        dest = os.path.join(tmp, target_rel)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "w", encoding="utf-8") as fh:
            fh.write(source)
        proc = subprocess.run(
            ["git", "apply", "--whitespace=nowarn", os.path.join(root, patch_rel)],
            cwd=tmp, capture_output=True, text=True,
        )
        if proc.returncode != 0:
            return None
        with open(dest, encoding="utf-8") as fh:
            return fh.read()


def response_ceilings(text: str) -> set[str]:
    out = set()
    for key, value in re.findall(r'"(max[A-Za-z]*ResponseBytes)"\s*:\s*"([^"]*)"', text):
        if value.startswith(CEILING_PREFIX):
            out.add(key)
    return out


def check_ceilings(root: str) -> tuple[list[str], set[str]]:
    findings = []
    registry = read(root, REGISTRY)
    packet = read(root, PACKET) or ""
    if registry is None:
        return [f"C2 registry missing: {REGISTRY}"], set()
    keys = response_ceilings(registry)
    if read(root, BRIEFING_PATCH) is not None:
        patched = _apply_alone(root, BRIEFING_PATCH, REGISTRY)
        if patched is None:
            if "maxBriefingResponseBytes" not in registry:
                findings.append("C2 .18 patch neither applies nor has landed")
        else:
            keys |= response_ceilings(patched)
    for key in IN_FORCE_CEILINGS:
        if key not in keys:
            findings.append(f"C2 in-force ceiling {key} not found by the sentence predicate")
    for key in sorted(keys):
        if f"`{key}`" not in packet:
            findings.append(f"C2 response ceiling {key} is not named in the packet")
    return findings, keys


def direction_permits(root: str) -> frozenset[str]:
    """Return the codings an issued, unwithdrawn direction permits."""
    direction = read(root, DIRECTION)
    if direction is None:
        return frozenset()
    words = normalize(direction)
    if READING not in words or MAY_SHIP not in words:
        return frozenset()
    reading = words.split(READING, 1)[1].split(MAY_SHIP, 1)[0]
    if not any(a in reading for a in READING_ANSWERS):
        return frozenset()
    may_ship = re.split(r"\s3\.\s", words.split(MAY_SHIP, 1)[1], maxsplit=1)[0]
    may_ship = re.sub(r"^\s*\[Q5\]\s*", "", may_ship)
    permitted = frozenset(coding for marker, coding in PERMIT_MARKERS if may_ship.startswith(marker))
    if not permitted:
        return frozenset()
    names = [os.path.basename(DIRECTION)] + DECISION_ID.findall(direction)
    base = os.path.join(root, DECISIONS)
    for dirpath, dirnames, filenames in os.walk(base):
        dirnames.sort()
        for entry in sorted(filenames):
            rel = os.path.relpath(os.path.join(dirpath, entry), root).replace(os.sep, "/")
            if rel in (DIRECTION, PACKET) or not entry.endswith(".md"):
                continue
            doc = read(root, rel) or ""
            if any(n in doc for n in names) and WITHDRAW_LABEL.search(doc):
                return frozenset()
            for para in PARAGRAPH.split(doc):
                if any(n in para for n in names) and WITHDRAW.search(para):
                    return frozenset()
    return permitted


def check_no_compression(root: str) -> tuple[list[str], int, frozenset[str]]:
    permitted = direction_permits(root)
    terms = [(label, re.compile(rx, re.I)) for label, rx, coding in COMPRESSION_TERMS
             if coding is None or coding not in permitted]
    findings, scanned = [], 0
    for top in ("apps", "packages"):
        base = os.path.join(root, top)
        if not os.path.isdir(base):
            continue
        for pkg in sorted(os.listdir(base)):
            src = os.path.join(base, pkg, "src")
            for dirpath, dirnames, filenames in os.walk(src):
                dirnames[:] = sorted(d for d in dirnames if d not in ("node_modules", "dist", "test-fixtures"))
                for name in sorted(filenames):
                    if not SOURCE_FILE.search(name) or TEST_FILE.search(name):
                        continue
                    scanned += 1
                    path = os.path.join(dirpath, name)
                    with open(path, encoding="utf-8") as fh:
                        for n, line in enumerate(fh, 1):
                            hits = [label for label, rx in terms if rx.search(line)]
                            if hits:
                                findings.append(
                                    f"C3 compression code ({', '.join(hits)}) outside what a direction permits: "
                                    f"{os.path.relpath(path, root)}:{n}")
    if scanned == 0:
        findings.append("C3 compression sweep scanned zero source files")
    return findings, scanned, permitted


def check_packet_shape(root: str) -> tuple[list[str], int]:
    packet = read(root, PACKET)
    if packet is None:
        return [f"C4 packet missing: {PACKET}"], 0
    findings = []
    if "**Candidate — binds nothing.**" not in packet:
        findings.append("C4 candidate banner missing")
    section = re.search(r"(?ms)^## Open questions\n(.*?)(?=^## )", packet)
    if section is None:
        return findings + ["C4 no '## Open questions' section"], 0
    questions = re.split(r"(?m)^### ", section.group(1))[1:]
    if not questions:
        findings.append("C4 open-questions section holds no question")
    for q in questions:
        if "**Default if unanswered:**" not in q:
            findings.append(f"C4 question without a default: {q.splitlines()[0]}")
    if HEX64.search(packet):
        findings.append("C4 packet carries a 64-hex digest")
    return findings, len(questions)


def _apply_sequence(root: str, patch_rels: list[str], target_rel: str) -> tuple[str | None, list[str]]:
    """Apply patches in order onto the target; skip any that do not apply."""
    source = read(root, target_rel)
    if source is None:
        return None, patch_rels
    skipped = []
    with tempfile.TemporaryDirectory() as tmp:
        dest = os.path.join(tmp, target_rel)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "w", encoding="utf-8") as fh:
            fh.write(source)
        for patch_rel in patch_rels:
            proc = subprocess.run(
                ["git", "apply", "--whitespace=nowarn", os.path.join(root, patch_rel)],
                cwd=tmp, capture_output=True, text=True,
            )
            if proc.returncode != 0:
                skipped.append(patch_rel)
        with open(dest, encoding="utf-8") as fh:
            return fh.read(), skipped


def check_composition(root: str) -> tuple[list[str], int, list[str], int, list[str]]:
    by_path: dict[str, list[tuple[str, str]]] = {}
    for label, rel, text in QUOTES:
        by_path.setdefault(rel, []).append((label, text))
    findings, applied, skipped = [], 0, []
    base = os.path.join(root, CANDIDATES)
    patches = []
    if os.path.isdir(base):
        for pkg in sorted(os.listdir(base)):
            pdir = os.path.join(base, pkg, "proposed")
            if os.path.isdir(pdir):
                patches += [f"{CANDIDATES}/{pkg}/proposed/{n}" for n in sorted(os.listdir(pdir)) if n.endswith(".patch")]
    by_target: dict[str, list[str]] = {}
    for patch_rel in patches:
        text = read(root, patch_rel) or ""
        for target in re.findall(r"(?m)^\+\+\+ b/(\S+)", text):
            if target not in by_path:
                continue
            by_target.setdefault(target, []).append(patch_rel)
            after = _apply_alone(root, patch_rel, target)
            if after is None:
                skipped.append(f"{patch_rel} -> {target}")
                continue
            applied += 1
            for label, quote in by_path[target]:
                if normalize(quote) not in normalize(after):
                    findings.append(f"C5 {patch_rel} changes the quoted {label} in {target}")
    composed, not_composed = 0, []
    for target, rels in sorted(by_target.items()):
        after, missed = _apply_sequence(root, rels, target)
        not_composed += [f"{rel} -> {target}" for rel in missed]
        composed += len(rels) - len(missed)
        if after is None:
            continue
        for label, quote in by_path[target]:
            if normalize(quote) not in normalize(after):
                findings.append(f"C5 composed patches to {target} change the quoted {label}")
    return findings, applied, skipped, composed, not_composed


def check(root: str = ROOT, verbose: bool = True) -> list[str]:
    findings = check_quotes(root)
    f2, keys = check_ceilings(root)
    f3, scanned, permitted = check_no_compression(root)
    f4, nq = check_packet_shape(root)
    f5, applied, skipped, composed, not_composed = check_composition(root)
    findings += f2 + f3 + f4 + f5
    if verbose:
        print(f"C1 quoted clauses: {len(QUOTES)} checked in source and packet")
        print(f"C2 response ceilings named: {len(keys)} ({', '.join(sorted(keys))})")
        print(f"C3 compression sweep: {scanned} non-test source files scanned; "
              + (f"an issued direction permits {', '.join(sorted(permitted))}, so its terms leave the sweep"
                 if permitted else "no issued direction permits a coding, so every term is swept"))
        print(f"C4 open questions with a default: {nq}")
        print(f"C5 candidate patches touching quoted files applied alone: {applied}; not applicable alone: {len(skipped)}")
        for s in skipped:
            print(f"   not applicable alone: {s}")
        print(f"C5 the same patches composed in sequence: {composed} applied; not applicable on top: {len(not_composed)}")
        for s in not_composed:
            print(f"   not applicable composed: {s}")
        for f in findings:
            print(f"FAIL {f}")
        print("OK" if not findings else f"{len(findings)} finding(s)")
    return findings


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true", required=True)
    parser.parse_args()
    return 1 if check() else 0


if __name__ == "__main__":
    sys.exit(main())
