#!/usr/bin/env python3
"""Generate the polaris-explanation spec dependency declaration (CC-IMPACT-1).

The output is the computed union of the requirement-level ``warrants``
blocks of the candidate specification in
``openspec/changes/polaris-explanation-rewrite/``. Identifiers only; no
clause prose is quoted.

    build_polaris_explanation_spec_dependencies.py            write the file
    build_polaris_explanation_spec_dependencies.py --check    fail on drift
    build_polaris_explanation_spec_dependencies.py --selftest fixtures
"""

import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_capability_1_spec_dependencies as base
from syzygy_gov.digest import sha256_text

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
CHANGE_NAME = "polaris-explanation-rewrite"
CAPABILITY = "polaris-explanation"
CHANGE = os.path.join(ROOT, "openspec", "changes", CHANGE_NAME)
SPEC = os.path.join(CHANGE, "specs", CAPABILITY, "spec.md")
OUT = os.path.join(CHANGE, "GOVERNING-DEPENDENCIES.md")

REQ_RE = re.compile(r"^### Requirement: (PEX-REQ-\d{3}) — ", re.M)


def parse(spec_text):
    saved = base.REQ_RE
    base.REQ_RE = REQ_RE
    try:
        return base.parse(spec_text)
    finally:
        base.REQ_RE = saved


def render(requirements, spec_digest):
    output = base.render(requirements, spec_digest)
    old_title = "# Governing dependencies — project-registration-and-honest-shape-visibility"
    old_script = "build_capability_1_spec_dependencies.py"
    if old_title not in output or old_script not in output:
        raise SystemExit("base renderer changed: title or script name not found")
    output = output.replace(old_title, f"# Governing dependencies — {CAPABILITY}")
    return output.replace(old_script, "build_polaris_explanation_spec_dependencies.py")


def generate(spec_text):
    requirements, errors = parse(spec_text)
    if errors:
        return None, errors
    digest = sha256_text(spec_text)
    return render(requirements, digest), []


def selftest():
    good = """\
### Requirement: PEX-REQ-001 — Alpha

body

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2]
  contracts: []
  policies: []
  decisions: []
  topology: []
  parent_requirements: []
```
"""
    output, errors = generate(good)
    if errors or output is None or "`VIS-2`" not in output:
        print(f"SELFTEST FAILED: valid block rejected: {errors}")
        return 1
    for label, mutated in (
        ("primary outside every list", good.replace("primary: VIS-2", "primary: SEC-5")),
        ("missing class", good.replace("  topology: []\n", "")),
        ("unknown parent", good.replace("parent_requirements: []",
                                        "parent_requirements: [PEX-REQ-999]")),
    ):
        _output, errors = generate(mutated)
        if not errors:
            print(f"SELFTEST FAILED: mutation passed: {label}")
            return 1
    output2, _errors = generate(good)
    if output != output2:
        print("SELFTEST FAILED: generation is not deterministic")
        return 1
    print("selftest: one valid block accepted, three mutations refused, deterministic")
    return 0


def main(argv):
    if "--selftest" in argv:
        return selftest()
    spec_text = base.read(SPEC)
    output, errors = generate(spec_text)
    if errors:
        print("SPEC WARRANTS DO NOT VALIDATE — no declaration was generated:")
        for error in errors:
            print(f"  {error}")
        return 1
    requirements, _errors = parse(spec_text)
    if "--check" in argv:
        if not os.path.exists(OUT) or base.read(OUT) != output:
            print("DRIFT: GOVERNING-DEPENDENCIES.md differs from regeneration")
            return 1
        print(f"polaris-explanation dependencies match regeneration — "
              f"{len(requirements)} requirement(s)")
        return 0
    with open(OUT, "w", encoding="utf-8") as file_handle:
        file_handle.write(output)
    print(f"wrote GOVERNING-DEPENDENCIES.md — {len(requirements)} requirement(s)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
