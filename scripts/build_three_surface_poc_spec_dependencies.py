#!/usr/bin/env python3
"""Generate the three-surface-poc-experience spec-level dependency
declaration (CC-IMPACT-1).

Same contract as build_capability_1_spec_dependencies.py, pointed at the
candidate POC change: the specification-level declaration is the
GENERATED union of every requirement's fenced ``warrants`` YAML block —
one machine-readable home, no second hand-maintained list.

    build_three_surface_poc_spec_dependencies.py            write the union file
    build_three_surface_poc_spec_dependencies.py --check    fail on drift, write nothing

Fixtures live in ``scripts/tests/test_build_three_surface_poc_spec_dependencies.py``.

Identifiers only — no clause prose. Totals are computed, never
transcribed (verification rule 3).
"""

import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_capability_1_spec_dependencies as base
from syzygy_gov.digest import sha256_text

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
CHANGE = os.path.join(ROOT, "openspec", "changes", "three-surface-poc-experience")
SPEC = os.path.join(CHANGE, "specs", "three-surface-poc-experience", "spec.md")
OUT = os.path.join(CHANGE, "GOVERNING-DEPENDENCIES.md")

REQ_RE = re.compile(r"^### Requirement: (POC-REQ-\d{3}) — ", re.M)
TITLE = "three-surface-poc-experience"


def parse(spec_text):
    saved = base.REQ_RE
    base.REQ_RE = REQ_RE
    try:
        return base.parse(spec_text)
    finally:
        base.REQ_RE = saved


def render(reqs, spec_digest):
    out = base.render(reqs, spec_digest)
    out = out.replace(
        "# Governing dependencies — project-registration-and-honest-shape-visibility",
        f"# Governing dependencies — {TITLE}")
    out = out.replace("the CC-IMPACT-1", "the candidate change's CC-IMPACT-1")
    out = out.replace("build_capability_1_spec_dependencies.py",
                      "build_three_surface_poc_spec_dependencies.py")
    return out


def generate(spec_text):
    reqs, errors = parse(spec_text)
    if errors:
        return None, errors
    digest = sha256_text(spec_text)
    return render(reqs, digest), []


def main(argv):
    unknown = [arg for arg in argv if arg != "--check"]
    if unknown:
        print(f"unknown argument(s): {' '.join(unknown)}", file=sys.stderr)
        return 2
    check = "--check" in argv

    spec_text = base.read(SPEC)
    out, errors = generate(spec_text)
    if errors:
        print("SPEC WARRANTS DO NOT VALIDATE — no declaration was generated:")
        for e in errors:
            print(f"  {e}")
        return 1

    reqs, _ = parse(spec_text)
    n_auth = out.split(" distinct authorities")[0].rsplit(" ", 1)[-1]
    if check:
        if not os.path.exists(OUT) or base.read(OUT) != out:
            print("DRIFT: GOVERNING-DEPENDENCIES.md differs from regeneration")
            return 1
        print(f"three-surface POC spec dependencies match regeneration — "
              f"{len(reqs)} requirement(s), {n_auth} distinct authorities")
        return 0

    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write(out)
    print(f"wrote GOVERNING-DEPENDENCIES.md — {len(reqs)} requirement(s), "
          f"{n_auth} distinct authorities")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
