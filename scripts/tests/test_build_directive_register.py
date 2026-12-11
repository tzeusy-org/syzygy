"""Unittest suite for ``scripts/build_directive_register.py``."""

from __future__ import annotations

import os
import re
import unittest

from pathlib import Path as _Path
import sys as _sys

_TESTS_DIR = str(_Path(__file__).resolve().parent)
if _TESTS_DIR not in _sys.path:
    _sys.path.insert(0, _TESTS_DIR)

from support import ensure_scripts_on_path, safe_test_id

ensure_scripts_on_path()

import build_directive_register as mod  # noqa: E402

DEFINITION_CASES: tuple[tuple[str, str, str, str | None], ...] = (
    ("a heading defines", "CC-BAR-1", "## CC-BAR-1 — Canonical bar adopted", "Canonical bar adopted"),
    (
        "a bold run with an inline title defines",
        "VIS-1",
        "**VIS-1 — Comprehensible truth first.** The full",
        "Comprehensible truth first",
    ),
    (
        "a wrapped bold run defines",
        "VIS-5",
        "**VIS-5 — Syzygy never writes code; direct writes are confined to two namespaces.** Syzygy's",
        "Syzygy never writes code; direct writes are confined to two namespaces",
    ),
    (
        "a period inside the bold run separates identifier from title",
        "RFC10-18",
        "**RFC10-18. Completion is reported by the executor and established by the evaluator.** An",
        "Completion is reported by the executor and established by the evaluator",
    ),
    (
        "a bare bold identifier is still not given the next sentence as a title",
        "RFC2-26",
        "**RFC2-26.** This contract schedules nothing",
        "",
    ),
    (
        "a second bold run is the title",
        "RFC3-2",
        "**RFC3-2.** **Every manifest field names one write authority**, from",
        "Every manifest field names one write authority",
    ),
    ("a parenthetical origin is the title", "SDR-37", "- **SDR-37** (P-40): the granularity rule", "(P-40)"),
    (
        "an origin tag keeps its flag and drops the owner's rationale",
        "SDR-13",
        "- **SDR-13** (R-3 \u2691 \u2014 neither pure governance nor pure presentation): Polaris narrative is",
        "(R-3 \u2691)",
    ),
    (
        "a marked site with no title yields empty, not None",
        "RFC2-26",
        "**RFC2-26.** This contract schedules nothing",
        "",
    ),
    (
        "a leading possessive citation is NOT a definition",
        "RFC1-1",
        "RFC1-1's zero-roots rule (cited, not restated) surfaces that case at the",
        None,
    ),
    (
        "a mid-sentence citation is NOT a definition",
        "CC-REV-3",
        "documentation cites CC-REV-3 and moves on",
        None,
    ),
    (
        "a banner quote is NOT a definition",
        "CC-IMPACT-1",
        "> Identifiers `CC-IMPACT-1…7`; amended in place, never renumbered.",
        None,
    ),
    (
        "a table row is NOT a definition",
        "RFC3-15",
        "| `governance-homes.md` | **RFC3-15** | the five categories |",
        None,
    ),
)

EXPECTED_RFC_DEFINITIONS: tuple[tuple[str, str], ...] = (
    ("RFC3-16(a)", "RFC3-16(a). The owner-act provenance predicate."),
    ("RFC3-16(b)", "RFC3-16(b). What an adoption record binds"),
    ("RFC3-16(c)", "RFC3-16(c). Owner-adopted bootstrap act versus Syzygy-verified act."),
    ("RFC4-13(a)", "RFC4-13(a) — The external-confirmation capture artifact."),
)


class BuildDirectiveRegisterTest(unittest.TestCase):
    rendered_body: str
    rfc_definitions: dict[str, dict[str, tuple[str, int, str]]]

    @classmethod
    def setUpClass(cls) -> None:
        cls.rendered_body = mod.render()
        cls.rfc_definitions = {}
        for family in mod.families():
            if family.key.startswith("RFC-"):
                defs, _ = mod.collect(family)
                cls.rfc_definitions[family.key] = defs

    def test_14_name_max_rejects_over_long_title(self) -> None:
        long_title = "x" * (mod.NAME_MAX + 1)
        result = mod.definition("VIS-1", f"**VIS-1 — {long_title}.**")
        self.assertIsNotNone(result)
        assert result is not None
        self.assertGreater(len(result), mod.NAME_MAX)

    def test_15_family_with_no_files_renders_empty(self) -> None:
        fam = mod.Family("TMP", "Temp", r"\bVIS-\d+\b", [], "none")
        defs, cites = mod.collect(fam)
        self.assertEqual(len(defs), 0)
        self.assertEqual(len(cites), 0)

    def test_16_rfc_identifiers_keep_lettered_subclause(self) -> None:
        rfc_family = next(family for family in mod.families() if family.key == "RFC-accepted")
        self.assertEqual(
            rfc_family.pattern.findall("RFC3-16(d), RFC3-16, RFC5-6."),
            ["RFC3-16(d)", "RFC3-16", "RFC5-6"],
        )

    def test_25_every_doctrine_rule_vis_1_to_7_located(self) -> None:
        for i in range(1, 8):
            self.assertRegex(
                self.rendered_body,
                r"\| `VIS-%d` \| .+ \| `\.syzygy/governance/doctrine/vision\.md`:\d+ \|" % i,
            )

    def test_26_every_sec_1_to_5_located(self) -> None:
        for i in range(1, 6):
            self.assertIn(f"| `SEC-{i}` |", self.rendered_body)

    def test_27_cc_spec_1_to_11_registered_from_policy_candidates(self) -> None:
        for i in range(1, 12):
            self.assertIn(f"| `CC-SPEC-{i}` |", self.rendered_body)
        self.assertIn("SPECIFICATION-ACCEPTANCE-POLICY-CANDIDATE.md", self.rendered_body)

    def test_28_cc_impact_1_to_7_registered_from_policy_candidates(self) -> None:
        for i in range(1, 8):
            self.assertIn(f"| `CC-IMPACT-{i}` |", self.rendered_body)
        self.assertIn("SHAPE-TO-SPEC-IMPACT-POLICY-CANDIDATE.md", self.rendered_body)

    def test_29_sdr_1_to_37_located(self) -> None:
        for i in range(1, 38):
            self.assertIn(f"| `SDR-{i}` |", self.rendered_body)

    def test_30_no_clause_body_reached_the_page(self) -> None:
        self.assertLess(max(len(line) for line in self.rendered_body.splitlines()), 400)


def _bind_definition_case(index: int, label: str, ident: str, line: str, expected: str | None) -> None:
    def _test(self: BuildDirectiveRegisterTest) -> None:
        self.assertEqual(mod.definition(ident, line), expected)

    method_name = safe_test_id(index, label)
    _test.__name__ = method_name
    _test.__doc__ = label
    setattr(BuildDirectiveRegisterTest, method_name, _test)


for _idx, (_label, _ident, _line, _expected) in enumerate(DEFINITION_CASES, 1):
    _bind_definition_case(_idx, _label, _ident, _line, _expected)


def _bind_rfc_route_case(index: int, family_key: str, ident: str, opening: str) -> None:
    def _test(self: BuildDirectiveRegisterTest) -> None:
        file_rel, line_no, _ = self.rfc_definitions[family_key][ident]
        with open(os.path.join(mod.REPO, file_rel), encoding="utf-8") as source:
            definition_line = source.read().splitlines()[line_no - 1]
        self.assertTrue(
            definition_line.startswith("**" + opening),
            f"{family_key} {ident}: got {definition_line!r}",
        )

    label = f"{family_key} routes {ident} to its definition"
    method_name = safe_test_id(index, label)
    _test.__name__ = method_name
    _test.__doc__ = label
    setattr(BuildDirectiveRegisterTest, method_name, _test)


_rfc_idx = 17
for _fam in (item for item in mod.families() if item.key.startswith("RFC-")):
    for _ident, _opening in EXPECTED_RFC_DEFINITIONS:
        _bind_rfc_route_case(_rfc_idx, _fam.key, _ident, _opening)
        _rfc_idx += 1


if __name__ == "__main__":
    unittest.main()
