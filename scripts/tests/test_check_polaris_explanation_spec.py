"""Unittest suite for ``scripts/check_polaris_explanation_spec.py``."""

from __future__ import annotations

from collections.abc import Callable
import unittest

from pathlib import Path as _Path
import sys as _sys

_TESTS_DIR = str(_Path(__file__).resolve().parent)
if _TESTS_DIR not in _sys.path:
    _sys.path.insert(0, _TESTS_DIR)

from support import ensure_scripts_on_path, safe_test_id

ensure_scripts_on_path()

import check_polaris_explanation_spec as mod  # noqa: E402

Inputs = tuple[str, str, str, str]
EXTRA_SCENARIO = "\n#### Scenario: extra\n\n- **WHEN** x\n- **THEN** y\n"


def _add_three_scenarios(spec: str, coverage: str, table: str, tasks: str) -> Inputs:
    first_yaml = spec.index("```yaml")
    return (spec[:first_yaml] + EXTRA_SCENARIO * 3 + spec[first_yaml:], coverage, table, tasks)


MUTATIONS: tuple[tuple[str, Callable[[str, str, str, str], Inputs], str], ...] = (
    ("three more scenarios pass the ceiling", _add_three_scenarios, "exceed the ceiling of"),
    (
        "a requirement loses its Oracle bullet",
        lambda s, c, t, k: (s.replace("- **Oracle**:", "- **Oracle** :", 1), c, t, k),
        "expected exactly one `**Oracle**` bullet",
    ),
    (
        "a form that is not a CC-SPEC-4 form",
        lambda s, c, t, k: (s.replace("Form: **prohibition**", "Form: **wish**", 1), c, t, k),
        "is not a CC-SPEC-4 form",
    ),
    (
        "a clause dropped from Part B2",
        lambda s, c, t, k: (s, c.replace("\n| RFC9-1 |", "\n| RFC9-9999 |", 1), t, k),
        "accepted clause(s) in no part",
    ),
    (
        "a clause placed in two parts",
        lambda s, c, t, k: (s, c.replace("\n| RFC9-2 |", "\n| RFC5-14 |", 1), t, k),
        "is in more than one part",
    ),
    (
        "a contracts warrant with no Part A row",
        lambda s, c, t, k: (s.replace("contracts: [RFC1-19]", "contracts: [RFC1-19, RFC8-19]", 1), c, t, k),
        "Part A clause set differs from the `contracts` warrant union",
    ),
    (
        "a Part A row left Unknown",
        lambda s, c, t, k: (s, c.replace(" | covered | PEX-REQ-005 |", " | **Unknown** | — |", 1), t, k),
        "Part A row neither covered nor N/A with a reason",
    ),
    (
        "a retired requirement that keeps a scenario",
        lambda s, c, t, k: (
            s.replace("### Requirement: PEX-REQ-053 — ", "### Requirement: PEX-REQ-053 — (retired) ", 1),
            c,
            t,
            k,
        ),
        "retired, but still holds a scenario",
    ),
    (
        "an obligation with no coverage row",
        lambda s, c, t, k: (s, c, t.replace("\n| O-30 |", "\n| O-99 |", 1), k),
        "0 rows in CAPABILITY-COVERAGE.md",
    ),
    (
        "a coverage row naming a missing requirement",
        lambda s, c, t, k: (s, c, t.replace("PEX-REQ-053", "PEX-REQ-099", 1), k),
        "names PEX-REQ-099, which does not exist",
    ),
    (
        "a task naming a missing requirement",
        lambda s, c, t, k: (s, c, t, k.replace("PEX-REQ-053", "PEX-REQ-099", 1)),
        "tasks.md names PEX-REQ-099, which does not exist",
    ),
)


class CheckPolarisExplanationSpecTest(unittest.TestCase):
    base_inputs: Inputs

    @classmethod
    def setUpClass(cls) -> None:
        cls.base_inputs = mod.load()
        base_findings, _ = mod.run(*cls.base_inputs)
        if base_findings:
            raise AssertionError(f"clean tree required; unmutated inputs had findings: {base_findings}")


def _bind_mutation(
    index: int,
    label: str,
    mutator: Callable[[str, str, str, str], Inputs],
    expected_needle: str,
) -> None:
    def _test(self: CheckPolarisExplanationSpecTest) -> None:
        mutated = mutator(*self.base_inputs)
        self.assertNotEqual(mutated, self.base_inputs, f"mutation changed nothing: {label}")
        findings, _ = mod.run(*mutated)
        self.assertTrue(
            any(expected_needle in f for f in findings),
            f"mutation {label!r}: expected finding containing {expected_needle!r}, got {findings}",
        )

    method_name = safe_test_id(index, label)
    _test.__name__ = method_name
    _test.__doc__ = label
    setattr(CheckPolarisExplanationSpecTest, method_name, _test)


for _idx, (_label, _mutator, _needle) in enumerate(MUTATIONS, 1):
    _bind_mutation(_idx, _label, _mutator, _needle)


if __name__ == "__main__":
    unittest.main()
