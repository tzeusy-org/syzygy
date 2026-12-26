#!/usr/bin/env python3
"""Generate and check the Orrery map-surface CC-IMPACT-1 warrant union and coverage matrices."""
import argparse
from pathlib import Path
import re
import sys

_SCRIPTS_DIR = Path(__file__).resolve().parent
if str(_SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(_SCRIPTS_DIR))

import build_capability_1_spec_dependencies as base
from syzygy_gov.digest import sha256_text

REPO = _SCRIPTS_DIR.parent
ROOT = REPO / "openspec"
CHANGE = ROOT / "changes/orrery-map-surface"
SPEC = CHANGE / "specs/orrery-map-surface/spec.md"
PARENT = ROOT / "specs/three-surface-poc-experience/spec.md"
CONTRACT_COV = CHANGE / "CONTRACT-COVERAGE.md"
CAPABILITY_COV = CHANGE / "CAPABILITY-COVERAGE.md"
RFC9_DIR = REPO / ".syzygy/governance/contracts/rfcs/RFC-0009"
OUTPUT = CHANGE / "GOVERNING-DEPENDENCIES.md"

RFC9_DEF_RE = re.compile(r"^\*\*(RFC9-\d+(?:\([a-z]\))?)(?=[.\s—*])", re.M)


def collect_rfc9_clauses(rfc9_dir: Path = RFC9_DIR) -> set[str]:
    clauses = set()
    for path in sorted(rfc9_dir.glob("*.md")):
        if path.name == "README.md":
            continue
        clauses.update(RFC9_DEF_RE.findall(path.read_text(encoding="utf-8")))
    return clauses


def check_coverage_tables(
    requirements: list[tuple[str, dict[str, list[str]]]],
    contract_text: str,
    capability_text: str,
    rfc9_clauses: set[str],
):
    req_ids = [rid for rid, _ in requirements]
    suffixes = {rid.rsplit("-", 1)[1] for rid in req_ids}

    # Build expected RFC9 clause -> set of requirement suffixes from spec.md warrants
    warrant_rfc9: dict[str, set[str]] = {}
    for rid, warrants in requirements:
        sfx = rid.rsplit("-", 1)[1]
        for c in warrants["contracts"]:
            if c.startswith("RFC9-"):
                warrant_rfc9.setdefault(c, set()).add(sfx)

    # Check CONTRACT-COVERAGE.md covers every RFC-0009 clause with valid targets or Reviewed N/A
    rows = re.findall(r"^\|\s*`(RFC9-\d+(?:\([a-z]\))?)`\s*\|[^|]+\|\s*([^|\n]+?)\s*\|$", contract_text, re.M)
    cov_rfc9: dict[str, set[str]] = {}
    reviewed_na: set[str] = set()
    for clause, target in rows:
        if "Reviewed N/A" in target:
            reviewed_na.add(clause)
            cov_rfc9.setdefault(clause, set())
            continue
        refs = re.findall(r"`(\d{3})`", target)
        if not refs or any(ref not in suffixes for ref in refs):
            raise ValueError(f"{clause} invalid CONTRACT-COVERAGE target: {target!r}")
        cov_rfc9.setdefault(clause, set()).update(refs)

    covered_clauses = set(cov_rfc9)
    missing_clauses = sorted(rfc9_clauses - covered_clauses, key=base.natkey)
    extra_clauses = sorted(covered_clauses - rfc9_clauses, key=base.natkey)
    if missing_clauses:
        raise ValueError(f"CONTRACT-COVERAGE missing RFC-0009 clauses: {', '.join(missing_clauses)}")
    if extra_clauses:
        raise ValueError(f"CONTRACT-COVERAGE cites unknown RFC-0009 clauses: {', '.join(extra_clauses)}")

    # Assert exact set equality between CONTRACT-COVERAGE targets and spec.md warrants for every non-N/A RFC9 clause
    for clause in sorted(rfc9_clauses, key=base.natkey):
        if clause in reviewed_na:
            if warrant_rfc9.get(clause):
                raise ValueError(f"{clause} marked Reviewed N/A yet cited in spec warrants: {sorted(warrant_rfc9[clause])}")
            continue
        expected_set = warrant_rfc9.get(clause, set())
        actual_set = cov_rfc9.get(clause, set())
        if actual_set != expected_set:
            raise ValueError(
                f"{clause} CONTRACT-COVERAGE targets {sorted(actual_set)} != spec warrants {sorted(expected_set)}"
            )

    # Check CAPABILITY-COVERAGE.md cites every requirement ID, has unique O-N rows, and matches declared set counts
    obligations = re.findall(
        r"^\|\s*(O-\d+)\s*\|[^|]+\|\s*(covered|lawfully out of scope|Unknown / unresolved)\s*\|([^|\n]+)\|$",
        capability_text,
        re.M,
    )
    if not obligations:
        raise ValueError("CAPABILITY-COVERAGE has no obligation rows")
    ob_ids = [o[0] for o in obligations]
    if len(ob_ids) != len(set(ob_ids)):
        raise ValueError("CAPABILITY-COVERAGE duplicate obligation ID")
    counts = {"covered": 0, "lawfully out of scope": 0, "Unknown / unresolved": 0}
    for _, kind, _ in obligations:
        counts[kind] += 1
    total = len(obligations)
    footer_m = re.search(
        r"`covered = (\d+)`, `lawfully out of scope = (\d+)`, `Unknown / unresolved = (\d+)`, \*\*total = (\d+)\*\*",
        capability_text,
    )
    if not footer_m or tuple(int(g) for g in footer_m.groups()) != (
        counts["covered"],
        counts["lawfully out of scope"],
        counts["Unknown / unresolved"],
        total,
    ):
        raise ValueError("CAPABILITY-COVERAGE set counts mismatch computed obligation rows")

    cited_reqs = set(re.findall(r"REQ-orrery-map-surface-\d{3}", capability_text))
    missing_reqs = sorted(set(req_ids) - cited_reqs, key=base.natkey)
    extra_reqs = sorted(cited_reqs - set(req_ids), key=base.natkey)
    if missing_reqs:
        raise ValueError(f"CAPABILITY-COVERAGE omits requirements: {', '.join(missing_reqs)}")
    if extra_reqs:
        raise ValueError(f"CAPABILITY-COVERAGE cites unknown requirements: {', '.join(extra_reqs)}")


def generate(
    text: str,
    poc: str,
    contract_text: str | None = None,
    capability_text: str | None = None,
    rfc9_clauses: set[str] | None = None,
) -> str:
    """Validate OpenSpec ID, Source, Scope, warrants, and optional coverage matrices."""
    parents = re.findall(r"^### Requirement: (POC-REQ-\d+) — ", poc, re.M)
    bodies = re.split(r"^### Requirement: ", text, flags=re.M)[1:]
    for marker in (r"###\s*Requirement\b", r"ID\s*:", r"Source\s*:", r"Scope\s*:", r"```yaml", r"warrants\s*:"):
        if len(re.findall(r"^[ \t]*" + marker, text, re.M)) != len(bodies):
            raise ValueError(f"unassigned or malformed marker {marker}")
    requirements = []
    seen = set()
    for body in bodies:
        ids = re.findall(r"^ID: (REQ-orrery-map-surface-\d{3})$", body, re.M)
        sources = re.findall(r"^Source: (\S+) and the warrants below$", body, re.M)
        scopes = re.findall(r"^Scope: (v1-mandatory|v1-reserved|post-v1)$", body, re.M)
        blocks = base.BLOCK_RE.findall(body)
        if len(ids) != 1 or ids[0] in seen or len(sources) != 1 or len(scopes) != 1 or len(blocks) != 1:
            raise ValueError("expected a unique ID, Source, Scope, and one warrant block per requirement")
        rid = ids[0]
        seen.add(rid)
        keys = re.findall(r"^\s*(\w+):", blocks[0], re.M)
        if len(keys) != len(set(keys)):
            raise ValueError(f"{rid} duplicate warrant field")
        data, error = base.parse_warrants_yaml(blocks[0])
        if error or set(data) != {"warrants"} or not isinstance(data["warrants"], dict):
            raise ValueError(f"{rid} invalid warrants")
        warrants = data["warrants"]
        if set(warrants) != set(base.CLASSES) or any(
            not isinstance(values, list) or not all(values) for values in warrants.values()
        ):
            raise ValueError(f"{rid} expected six warrant lists")
        if sources[0] not in warrants["contracts"]:
            raise ValueError(f"{rid} source absent from contracts")
        if any(parents.count(ref) != 1 for ref in warrants["parent_requirements"]):
            raise ValueError(f"{rid} unknown POC parent or ambiguous reference")
        requirements.append((rid, warrants))
    if not requirements:
        raise ValueError("no Orrery requirements")
    if contract_text is not None and capability_text is not None:
        check_coverage_tables(
            requirements,
            contract_text,
            capability_text,
            rfc9_clauses if rfc9_clauses is not None else collect_rfc9_clauses(),
        )
    return (
        base.render(requirements, sha256_text(text))
        .replace("project-registration-and-honest-shape-visibility", "orrery-map-surface")
        .replace("build_capability_1_spec_dependencies.py", "build_orrery_spec_dependencies.py")
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    clauses = collect_rfc9_clauses()
    result = generate(
        SPEC.read_text(encoding="utf-8"),
        PARENT.read_text(encoding="utf-8"),
        CONTRACT_COV.read_text(encoding="utf-8"),
        CAPABILITY_COV.read_text(encoding="utf-8"),
        clauses,
    )
    if args.check:
        if not OUTPUT.exists() or OUTPUT.read_text(encoding="utf-8") != result:
            raise SystemExit("Orrery dependency declaration differs from regeneration")
        print(f"Orrery declaration matches {SPEC.name} ({len(clauses)} RFC-0009 clauses checked)")
    else:
        OUTPUT.write_text(result, encoding="utf-8")
        print(f"Wrote {OUTPUT.name} ({len(clauses)} RFC-0009 clauses checked)")
