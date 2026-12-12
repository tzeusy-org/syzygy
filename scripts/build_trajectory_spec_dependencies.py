"""Generate the candidate Trajectory warrant union, including its later-stage row."""
import argparse
from pathlib import Path
import re

import build_capability_1_spec_dependencies as base
from syzygy_gov.digest import sha256_text

ROOT = Path(__file__).resolve().parents[1] / "openspec"
CHANGE = ROOT / "changes/trajectory-work-surface"
SPEC = CHANGE / "specs/trajectory-work-surface/spec.md"
PARENT = ROOT / "specs/three-surface-poc-experience/spec.md"
OUTPUT = CHANGE / "GOVERNING-DEPENDENCIES.md"


def generate(text, poc):
    """Read OpenSpec ID and Source lines and check parents against the active POC."""
    parents = re.findall(r"^### Requirement: (POC-REQ-\d+) — ", poc, re.M)
    # A strict split alone can strand the first requirement in the preamble.
    bodies = re.split(r"^### Requirement: ", text, flags=re.M)[1:]
    for marker in (r"###\s*Requirement\b", r"ID\s*:", r"Source\s*:", r"```yaml", r"warrants\s*:"):
        if len(re.findall(r"^[ \t]*" + marker, text, re.M)) != len(bodies):
            raise ValueError(f"unassigned or malformed marker {marker}")
    requirements = []
    seen = set()
    for body in bodies:
        ids = re.findall(r"^ID: (REQ-trajectory-work-surface-\d{3})$", body, re.M)
        sources = re.findall(r"^Source: (\S+) and the warrants below$", body, re.M)
        blocks = base.BLOCK_RE.findall(body)
        if len(ids) != 1 or ids[0] in seen or len(sources) != 1 or len(blocks) != 1:
            raise ValueError("expected a unique ID, a Source and one warrant block per requirement")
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
        raise ValueError("no Trajectory requirements")
    return (base.render(requirements, sha256_text(text))
            .replace("project-registration-and-honest-shape-visibility", "trajectory-work-surface (candidate)")
            .replace("build_capability_1_spec_dependencies.py", "build_trajectory_spec_dependencies.py"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = generate(SPEC.read_text(encoding="utf-8"), PARENT.read_text(encoding="utf-8"))
    if args.check:
        if not OUTPUT.exists() or OUTPUT.read_text(encoding="utf-8") != result:
            raise SystemExit("Trajectory dependency declaration differs from regeneration")
    else:
        OUTPUT.write_text(result, encoding="utf-8")
    print(f"Trajectory declaration matches {SPEC.name}" if args.check else f"Wrote {OUTPUT.name}")
