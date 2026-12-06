#!/usr/bin/env python3
"""Compare the Trajectory amendment's authored model with its directed literals."""

import hashlib
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / "docs/launch-gate/trajectory/evidence/E2-E3-NORMALIZED-STATE-FIXTURE.json"
SIGNALS = {"branch-tip", "commit", "pr-state"}


def compare(model_source, defaults, cases):
    namespace = {"SIGNALS": SIGNALS}
    # Replay the checked-in author model, independent of the production adapters.
    exec(compile(model_source, str(FIXTURE), "exec"), namespace)
    evaluate = namespace["evaluate"]
    disagreements = {}
    for name, inputs, expected in cases:
        actual = list(evaluate(defaults | inputs))
        if actual != expected:
            disagreements[name] = {"expected": expected, "actual": actual}
    return disagreements


def main():
    fixture_bytes = FIXTURE.read_bytes()
    fixture = json.loads(fixture_bytes)
    pins = fixture["candidate_subjects"] | {fixture["assessment"]: fixture["assessment_sha256"]}
    for path, expected_sha in pins.items():
        actual_sha = hashlib.sha256((ROOT / path).read_bytes()).hexdigest()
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
    print(f"Fixture SHA-256 {hashlib.sha256(fixture_bytes).hexdigest()}")


if __name__ == "__main__":
    main()
