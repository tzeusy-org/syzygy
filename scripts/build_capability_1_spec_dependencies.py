#!/usr/bin/env python3
"""Generate the Capability 1 spec-level dependency declaration (CC-IMPACT-1).

The specification's requirements each carry one fenced ``warrants`` YAML
block naming their material governing authorities in CC-SPEC-2's six
classes. CC-IMPACT-1 requires the specification-level declaration to be
the GENERATED union of those blocks — one machine-readable home, no
second hand-maintained list. This script is that generator.

    build_capability_1_spec_dependencies.py            write the union file
    build_capability_1_spec_dependencies.py --check    fail on drift, write nothing

Fixtures live in ``scripts/tests/test_build_capability_1_spec_dependencies.py``.

The generator quotes no clause prose — identifiers only. Totals are
computed, never transcribed (verification rule 3).
"""

import os
import re
import sys

_SCRIPTS_DIR = os.path.dirname(os.path.abspath(__file__))
if _SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, _SCRIPTS_DIR)
from syzygy_gov.digest import sha256_text

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
CHANGE = os.path.join(ROOT, "openspec", "changes",
                      "project-registration-and-honest-shape-visibility")
SPEC = os.path.join(CHANGE, "specs",
                    "project-registration-and-honest-shape-visibility", "spec.md")
OUT = os.path.join(CHANGE, "GOVERNING-DEPENDENCIES.md")

CLASSES = ("doctrine", "contracts", "policies", "decisions", "topology",
           "parent_requirements")
FIELDS = ("primary",) + CLASSES

REQ_RE = re.compile(r"^### Requirement: (CAP1-REQ-\d{3}) — ", re.M)
BLOCK_RE = re.compile(r"^```yaml\n(.*?)^```", re.M | re.S)


def read(path):
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def natkey(s):
    return [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", s)]


def _unquote(s):
    s = s.strip()
    if len(s) >= 2 and s[0] == s[-1] and s[0] in "'\"":
        return s[1:-1]
    return s


def parse_warrants_yaml(block):
    """Parse one warrants block — deliberately a stdlib-only parser for
    the constrained subset the spec uses (a `warrants:` mapping of scalar
    and flow-list values), because the hosted battery installs no
    packages. Returns (data, error): data mirrors yaml.safe_load's shape
    {'warrants': {field: scalar-or-list}}."""
    lines = [l for l in block.splitlines() if l.strip()]
    if not lines:
        return None, "empty block"
    top = {}
    current = None
    for line in lines:
        if not line.startswith(" "):
            m = re.match(r"^([A-Za-z_][\w-]*):\s*(.*)$", line)
            if not m:
                return None, f"unparseable line: {line!r}"
            key, rest = m.group(1), m.group(2).strip()
            top[key] = {} if rest == "" else _unquote(rest)
            current = top[key] if rest == "" else None
        else:
            if current is None or not isinstance(current, dict):
                return None, f"unexpected indented line: {line!r}"
            m = re.match(r"^\s+([A-Za-z_][\w-]*):\s*(.*)$", line)
            if not m:
                return None, f"unparseable line: {line!r}"
            key, rest = m.group(1), m.group(2).strip()
            if rest.startswith("[") and rest.endswith("]"):
                inner = rest[1:-1].strip()
                current[key] = ([] if not inner else
                                [_unquote(x) for x in inner.split(",")])
            elif rest == "":
                current[key] = []
            else:
                current[key] = _unquote(rest)
    return top, None


def parse(spec_text):
    """Return (requirements, errors). requirements: list of
    (req_id, {field: value}) in file order."""
    errors = []
    heads = list(REQ_RE.finditer(spec_text))
    if not heads:
        return [], ["no `### Requirement: CAP1-REQ-nnn — …` headers found"]

    seen = set()
    reqs = []
    for i, m in enumerate(heads):
        rid = m.group(1)
        if rid in seen:
            errors.append(f"{rid}: duplicate requirement identifier")
        seen.add(rid)
        body = spec_text[m.end():heads[i + 1].start() if i + 1 < len(heads)
                         else len(spec_text)]
        blocks = BLOCK_RE.findall(body)
        if len(blocks) != 1:
            errors.append(f"{rid}: expected exactly one fenced yaml warrants "
                          f"block, found {len(blocks)}")
            continue
        data, perr = parse_warrants_yaml(blocks[0])
        if perr:
            errors.append(f"{rid}: warrants block does not parse: {perr}")
            continue
        if not isinstance(data, dict) or set(data) != {"warrants"}:
            errors.append(f"{rid}: block must hold exactly one top-level "
                          f"`warrants` mapping")
            continue
        w = data["warrants"]
        if not isinstance(w, dict) or set(w) != set(FIELDS):
            errors.append(f"{rid}: warrants fields must be exactly "
                          f"{{{', '.join(FIELDS)}}}")
            continue
        if not isinstance(w["primary"], str) or not w["primary"].strip():
            errors.append(f"{rid}: `primary` must be a non-empty string")
            continue
        bad = False
        for cls in CLASSES:
            v = w[cls]
            if v is None:
                w[cls] = []
                continue
            if (not isinstance(v, list)
                    or any(not isinstance(x, str) or not x.strip() for x in v)):
                errors.append(f"{rid}: `{cls}` must be a list of non-empty "
                              f"strings (or empty)")
                bad = True
        if bad:
            continue
        everything = {x for cls in CLASSES for x in w[cls]}
        if w["primary"] not in everything:
            errors.append(f"{rid}: `primary` ({w['primary']}) does not appear "
                          f"in any warrant class list")
            continue
        reqs.append((rid, w))

    ids = {rid for rid, _ in reqs}
    for rid, w in reqs:
        for parent in w["parent_requirements"]:
            if parent not in ids:
                errors.append(f"{rid}: parent requirement {parent} does not "
                              f"exist in this specification")
    return reqs, errors


def render(reqs, spec_digest):
    """Render the union file. Identifiers only — no clause prose."""
    union = {cls: {} for cls in CLASSES}
    for rid, w in reqs:
        for cls in CLASSES:
            for ident in w[cls]:
                union[cls].setdefault(ident, []).append(rid)

    total = sum(len(union[cls]) for cls in CLASSES)
    lines = []
    a = lines.append
    a("# Governing dependencies — project-registration-and-honest-shape-visibility")
    a("")
    a("> **GENERATED — do not edit.** This file is the CC-IMPACT-1")
    a("> specification-level dependency declaration: the computed union of")
    a("> every requirement's `warrants` block in `specs/…/spec.md`. Edit the")
    a("> requirement warrants and regenerate with")
    a("> `python3 scripts/build_capability_1_spec_dependencies.py`; an edit")
    a("> here is overwritten and `--check` fails first. Identifiers only —")
    a("> nothing here quotes or paraphrases any clause.")
    a(">")
    a(f"> Source: `spec.md` sha256 `{spec_digest}` — "
      f"{len(reqs)} requirement(s), {total} distinct authorities.")
    a("")
    for cls in CLASSES:
        a(f"## {cls} ({len(union[cls])})")
        a("")
        if not union[cls]:
            a("*(none declared)*")
            a("")
            continue
        a("| Authority | Cited by |")
        a("|---|---|")
        for ident in sorted(union[cls], key=natkey):
            cites = ", ".join(sorted(set(union[cls][ident]), key=natkey))
            a(f"| `{ident}` | {cites} |")
        a("")
    return "\n".join(lines).rstrip() + "\n"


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

    spec_text = read(SPEC)
    out, errors = generate(spec_text)
    if errors:
        print("SPEC WARRANTS DO NOT VALIDATE — no declaration was generated:")
        for e in errors:
            print(f"  {e}")
        return 1

    reqs, _ = parse(spec_text)
    n_auth = out.split(" distinct authorities")[0].rsplit(" ", 1)[-1]
    if check:
        if not os.path.exists(OUT) or read(OUT) != out:
            print("DRIFT: GOVERNING-DEPENDENCIES.md differs from regeneration")
            return 1
        print(f"capability 1 spec dependencies match regeneration — "
              f"{len(reqs)} requirement(s), {n_auth} distinct authorities")
        return 0

    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write(out)
    print(f"wrote GOVERNING-DEPENDENCIES.md — {len(reqs)} requirement(s), "
          f"{n_auth} distinct authorities")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
