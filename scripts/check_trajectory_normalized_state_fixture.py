#!/usr/bin/env python3
"""Compare the Trajectory amendment's authored model with its directed literals."""

import hashlib
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / "docs/launch-gate/trajectory/evidence/E2-E3-NORMALIZED-STATE-FIXTURE.json"
FIXTURE_SHA256 = "c7da2e96ebfe7859e8ba9240742c4e72306beb941ca1167c57a7fbb5e573297d"
CONTRACTS = (
    "RFC-0008/state-vocabulary-and-cost.md",
    "RFC-0004/fidelity-joins-and-mappings.md",
)
SUBJECTS = {
    f".syzygy/governance/contracts/{area}/{contract}"
    for area in ("rfcs", "candidates/rfcs")
    for contract in CONTRACTS
}
ASSESSMENT = "docs/reviews/trajectory-launch-gate/LG-2026-12-06-95c09387-RAW.md"
SIGNALS = {"branch-tip", "commit", "pr-state"}


def read_checkout_bytes(path):
    if path.resolve() != path:
        raise SystemExit(f"{path}: expected a file at its exact checkout path")
    return path.read_bytes()


def compare(model_source, defaults, cases):
    namespace = {"SIGNALS": SIGNALS, "__builtins__": {"bool": bool, "list": list}}
    # Replay only the authenticated repository fixture, independent of production adapters.
    exec(compile(model_source, str(FIXTURE), "exec"), namespace)
    evaluate = namespace["evaluate"]
    disagreements = {}
    for name, inputs, expected in cases:
        actual = list(evaluate(defaults | inputs))
        if actual != expected:
            disagreements[name] = {"expected": expected, "actual": actual}
    return disagreements


def main():
    fixture_bytes = read_checkout_bytes(FIXTURE)
    fixture_digest = hashlib.sha256(fixture_bytes).hexdigest()
    if fixture_digest != FIXTURE_SHA256:
        raise SystemExit("Fixture differs from the exact author model and mutation evidence")
    fixture = json.loads(fixture_bytes)
    if fixture["candidate_subjects"].keys() != SUBJECTS or fixture["assessment"] != ASSESSMENT:
        raise SystemExit("Fixture does not name the fixed repository subjects")
    pins = fixture["candidate_subjects"] | {ASSESSMENT: fixture["assessment_sha256"]}
    for path in sorted(SUBJECTS | {ASSESSMENT}):
        expected_sha = pins[path]
        actual_sha = hashlib.sha256(read_checkout_bytes(ROOT / path)).hexdigest()
        if actual_sha != expected_sha:
            raise SystemExit(f"{path}: expected SHA-256 {expected_sha}, found {actual_sha}")

    cases = fixture["cases"]
    case_names = {name for name, _, _ in cases}
    if not cases or len(case_names) != len(cases):
        raise SystemExit("Fixture case names must be present and unique")
    for name, inputs, expected in cases:
        unexpected_inputs = inputs.keys() - fixture["defaults"].keys()
        if unexpected_inputs:
            raise SystemExit(f"{name}: unrecognized inputs {sorted(unexpected_inputs)}")
        if len(expected) != len(fixture["expected_fields"]):
            raise SystemExit(f"{name}: wrong number of expected fields")

    model = fixture["author_model"]
    disagreements = compare(model, fixture["defaults"], cases)
    if disagreements:
        raise SystemExit(json.dumps(disagreements, indent=2))

    mutations = fixture["mutations"]
    mutation_names = {name for name, _, _, _ in mutations}
    if not mutations or len(mutation_names) != len(mutations):
        raise SystemExit("Mutation names must be present and unique")
    for name, old, new, recorded_disagreements in mutations:
        if model.count(old) != 1 or old == new:
            raise SystemExit(f"{name}: mutation must replace one exact model fragment")
        actual_disagreements = compare(model.replace(old, new, 1), fixture["defaults"], cases)
        if not actual_disagreements or list(actual_disagreements) != recorded_disagreements:
            raise SystemExit(
                f"{name}: expected disagreements {recorded_disagreements}, "
                f"found {list(actual_disagreements)}"
            )

    print(
        f"PASS: {len(cases)} literal cases, {len(mutations)} exact mutations "
        f"with matching disagreements, {len(pins)} SHA-256 pins"
    )
    print(f"Fixture SHA-256 {fixture_digest}")


if __name__ == "__main__":
    main()
