"""Unittest suite for ``scripts/build_pwb_registry_loaded_profile_amendment.py``."""

from __future__ import annotations

import json
from pathlib import Path
import sys
import tempfile
import unittest

_TESTS_DIR = str(Path(__file__).resolve().parent)
if _TESTS_DIR not in sys.path:
    sys.path.insert(0, _TESTS_DIR)

from support import (  # noqa: E402
    ensure_scripts_on_path,
    make_fixture_suite,
    repin_tree_framing_scratch,
)

ensure_scripts_on_path()

import build_pwb_behavior_contract_repin_tree_framing as tf  # noqa: E402
import build_pwb_registry_loaded_profile_amendment as lp  # noqa: E402


def _load_replayed_inputs() -> tuple[bytes, bytes, str]:
    with tempfile.TemporaryDirectory(prefix="loaded-profile-base-") as tmp:
        clean = Path(tmp) / "clean"
        repin_tree_framing_scratch(clean)
        reg_base = (clean / tf.SUBJECTS[0].path).read_bytes()
    built = lp.PACKAGE.build(lp.ROOT, base_overrides={lp.SUBJECT: reg_base})
    spec_text = (lp.ROOT / lp.SPEC).read_text(encoding="utf-8")
    return reg_base, built.proposed[lp.SUBJECT], spec_text


def _g(doc: dict) -> dict:
    return doc["entries"][0]["observationGrammar"]


def _row(doc: dict, cls: str, source: str | None = None) -> dict:
    return next(
        r for r in _g(doc)["classGrammar"]
        if r["class"] == cls and source in (None, r.get("source"))
    )


def _mutate(proposed: bytes, fn) -> bytes:
    doc = json.loads(proposed)
    fn(doc)
    return json.dumps(doc, indent=2).encode("utf-8")


def _collect_pure_python_fixtures(
    base: bytes,
    proposed: bytes,
    spec_text: str,
) -> list[tuple[str, bool]]:
    """Run all 101 pure-Python domain predicates plus pure-Python missing-Node guard."""
    cases: list[tuple[str, bool]] = []

    def expect_nonempty(label: str, got: list[str]) -> None:
        cases.append((label, bool(got)))

    # Base-state composition & exact --apply gate (prior_chain domain rules)
    recovered, st = lp.base_bytes(override=proposed, own_digest=lp.sha256(proposed))
    cases.append((
        "an adopted state of this package is recognised",
        recovered == base and st == lp.ADOPTED,
    ))
    cases.append((
        "the adopted state reproduces the proposed bytes",
        lp.proposed_bytes(proposed, own_digest=lp.sha256(proposed)) == proposed,
    ))
    absent_refused = False
    try:
        lp.base_bytes(
            override=base,
            prior_digest=None,
            prior_patch=lp.ROOT / lp.PRIOR / "absent.patch",
            own_digest=None,
            performed=[],
        )
    except ValueError:
        absent_refused = True
    cases.append(("an absent, unadopted .18 package fails closed", absent_refused))

    superseded, st = lp.base_bytes(
        override=base, prior_digest=None, own_digest=None, performed=[lp.sha256(base)]
    )
    cases.append((
        "a performed successor's state is recognised",
        superseded == base and "superseded by a performed act" in st,
    ))
    wrong_succ_refused = False
    try:
        lp.base_bytes(
            override=base,
            prior_digest=None,
            own_digest=None,
            prior_patch=lp.ROOT / lp.PRIOR / "absent.patch",
            performed=["0" * 64],
        )
    except ValueError:
        wrong_succ_refused = True
    cases.append(("a performed-successor row naming other bytes fails closed", wrong_succ_refused))

    real = lp.sha256(base)
    good = {"m": f"{real}  {lp.SUBJECT.as_posix()}\n"}
    cases.append((
        "a recorded performed-successor row is read",
        lp.performed_rows(good, f"ADOPT X: {real}") == [real],
    ))
    cases.append((
        "a performed-successor row for another path does not count",
        not lp.performed_rows({"m": f"{real}  OTHER.json\n"}, f"ADOPT X: {real}"),
    ))
    cases.append((
        "an unrecorded performed-successor row does not count",
        not lp.performed_rows(good, "no such digest recorded"),
    ))
    for st_val, allowed in (
        (lp.PRIOR_ADOPTED, True),
        (lp.SUPERSEDED, True),
        (lp.PENDING, False),
        (lp.ADOPTED, False),
        (".18 adopted-ish: forged", False),
    ):
        cases.append((
            f"--apply gate judges state {st_val!r}",
            (lp.apply_refusal(st_val) is None) == allowed,
        ))
    adopted_b, st = lp.base_bytes(override=base, prior_digest=lp.sha256(base))
    cases.append((
        "an adopted .18 state is recognised",
        adopted_b == base and st == lp.PRIOR_ADOPTED,
    ))
    empty_prior_refused = False
    try:
        lp.prior_row("# header only\n")
    except ValueError:
        empty_prior_refused = True
    cases.append(("a .18 manifest with no row fails closed", empty_prior_refused))

    # Nothing else moves
    unchanged_mutants = (
        ("a changed top-level field", lambda d: d.__setitem__("status", "adopted")),
        ("a changed entry field", lambda d: d["entries"][0].__setitem__("discoveryVersion", "pwb-discovery-v3")),
        ("a changed bound grammar key", lambda d: _g(d)["fixedCatalogKeys"].append("Extra")),
        ("a changed resource limit", lambda d: d["entries"][0]["resourceLimits"].__setitem__("maxSources", 1)),
        ("a grammar key added outside the declared set", lambda d: _g(d).__setitem__("extra", {})),
    )
    for label, fn in unchanged_mutants:
        expect_nonempty(label, lp.unchanged_findings(_mutate(proposed, fn), base))
    reordered = json.loads(proposed)
    grammar = _g(reordered)
    reordered["entries"][0]["observationGrammar"] = {k: grammar[k] for k in reversed(list(grammar))}
    expect_nonempty("reordered grammar keys", lp.unchanged_findings(json.dumps(reordered).encode("utf-8"), base))

    # Bytes outside permitted hunks (round-3 F1)
    text = proposed.decode("utf-8")
    reserialized = json.dumps(json.loads(proposed), indent=2).encode("utf-8") + b"\n"
    byte_mutants = (
        ("a re-serialized document (reflowed array, escaped em dash)", reserialized),
        ("one em dash escaped", text.replace("\u2014", "\\u2014", 1).encode("utf-8")),
        (
            "one array reflowed",
            text.replace(
                '"questions": ["What currently exists?"],',
                '"questions": [\n          "What currently exists?"\n        ],',
                1,
            ).encode("utf-8"),
        ),
        (
            "an unbumped version line",
            text.replace(
                f'"observerVersion": "{lp.PROPOSED_VERSION}"',
                f'"observerVersion": "{lp.BASE_VERSION}"',
                1,
            ).encode("utf-8"),
        ),
        (
            "a second inserted block",
            text.replace('      "role": "adapter",\n', '      "note": "x",\n      "role": "adapter",\n', 1).encode("utf-8"),
        ),
    )
    for label, body in byte_mutants:
        cases.append((label, body != proposed and bool(lp.byte_findings(body, base))))

    # Structure
    expect_nonempty("invalid JSON", lp.structure_findings(proposed + b"}"))
    structural_mutants = (
        ("an unbumped registryVersion", lambda d: d.__setitem__("registryVersion", lp.BASE_VERSION)),
        ("an unbumped observerVersion", lambda d: d["entries"][0].__setitem__("observerVersion", lp.BASE_VERSION)),
        ("a second entry", lambda d: d["entries"].append(dict(d["entries"][0]))),
        ("a grammar that is not an object", lambda d: d["entries"][0].__setitem__("observationGrammar", [])),
        ("empty pillars", lambda d: _g(d).__setitem__("pillars", [])),
        ("a pillar row with an extra key", lambda d: _g(d)["pillars"][0].__setitem__("x", 1)),
        ("a duplicated pillar key", lambda d: _g(d)["pillars"][1].__setitem__("key", "heart-and-soul")),
        ("an absent root index path", lambda d: _g(d)["rootIndex"].pop("path")),
        ("a population that is not an object", lambda d: _g(d).__setitem__("sourcePopulation", [])),
        ("a zero index chain depth", lambda d: _g(d)["sourcePopulation"].__setitem__("indexChainDepth", 0)),
        ("empty tree populations", lambda d: _g(d)["sourcePopulation"].__setitem__("treePopulations", [])),
        ("a tree population naming an undeclared rule", lambda d: _g(d)["sourcePopulation"]["treePopulations"][0].__setitem__("rule", "x")),
        ("a tree pattern without <key>", lambda d: _g(d)["sourcePopulation"]["treePopulations"][0].__setitem__("pathPattern", "openspec/specs/spec.md")),
        ("a binding naming an undeclared rule", lambda d: _g(d)["sourcePopulation"]["extractionBindings"][0].__setitem__("rule", "x")),
        ("a binding naming an undeclared pillar", lambda d: _g(d)["sourcePopulation"]["extractionBindings"][0].__setitem__("pillar", "x")),
        ("a binding naming an undeclared class", lambda d: _g(d)["sourcePopulation"]["extractionBindings"][0]["classes"].append("x")),
        ("a class no binding reads", lambda d: _g(d)["sourcePopulation"]["extractionBindings"].pop()),
        ("empty container shapes", lambda d: _g(d).__setitem__("containerShapes", {})),
        ("a container shape without a sentence", lambda d: _g(d)["containerShapes"].__setitem__("tree-path", " ")),
        ("a container shape never used", lambda d: _g(d)["containerShapes"].__setitem__("unused-shape", "never read")),
        ("empty class grammar", lambda d: _g(d).__setitem__("classGrammar", [])),
        ("a grammar row that is not an object", lambda d: _g(d)["classGrammar"].append("x")),
        ("a grammar row naming an undeclared class", lambda d: _g(d)["classGrammar"][6].__setitem__("class", "x")),
        ("a grammar row naming an undeclared shape", lambda d: _g(d)["classGrammar"][6].__setitem__("container", "prose")),
        ("a grammar row without an item key", lambda d: _g(d)["classGrammar"][6].pop("itemKey")),
        ("a heading without text", lambda d: _g(d)["classGrammar"][0]["heading"].__setitem__("text", "")),
        ("a heading level out of range", lambda d: _g(d)["classGrammar"][0]["heading"].__setitem__("level", 7)),
        ("a class no grammar row reads", lambda d: _g(d).__setitem__("classGrammar", [r for r in _g(d)["classGrammar"] if r["class"] != "roster-identity"])),
        ("project-account rows out of key order", lambda d: _g(d)["classGrammar"].insert(0, _g(d)["classGrammar"].pop(1))),
        ("renamed semantics key", lambda d: _g(d).__setitem__("sourceGrammarSemantics", {("scopes" if k == "scope" else k): v for k, v in _g(d)["sourceGrammarSemantics"].items()})),
        ("an empty semantics sentence", lambda d: _g(d)["sourceGrammarSemantics"].__setitem__("missingField", "")),
    )
    assert not lp.structure_findings(proposed)
    for label, fn in structural_mutants:
        expect_nonempty(label, lp.structure_findings(_mutate(proposed, fn)))

    structural_only = (
        ("M5 principle source vision.md -> v1.md", lambda d: _row(d, "principle").__setitem__("source", "v1.md")),
        ("M11 pillarIndexBasename -> INDEX.md", lambda d: _g(d)["sourcePopulation"].__setitem__("pillarIndexBasename", "INDEX.md")),
        ("M12 pillar-index binding relativePath -> INDEX.md", lambda d: _g(d)["sourcePopulation"]["extractionBindings"][0].__setitem__("relativePath", "INDEX.md")),
        ("M13 baseline binding relativePath -> SPEC.md", lambda d: _g(d)["sourcePopulation"]["extractionBindings"][6].__setitem__("relativePath", "SPEC.md")),
        ("M15 a container-shape sentence rewritten", lambda d: _g(d)["containerShapes"].__setitem__("tree-path", "the path")),
        ("a pinned item-key sentence rewritten", lambda d: _row(d, "principle").__setitem__("itemKey", "the item's label")),
        ("a pinned semantics sentence rewritten", lambda d: _g(d)["sourceGrammarSemantics"].__setitem__("scope", "restates the grammar")),
        ("the pinned pillar-root link sentence rewritten", lambda d: _g(d)["rootIndex"].__setitem__("pillarRootLinks", "links count")),
        ("a tree population with an extra key", lambda d: _g(d)["sourcePopulation"]["treePopulations"][0].__setitem__("x", True)),
        ("a heading object with both text and textsFrom", lambda d: _row(d, "catalog-entry")["heading"].__setitem__("text", "Staffers")),
        ("textsFrom naming an unknown list", lambda d: _row(d, "catalog-entry")["heading"].__setitem__("textsFrom", "x")),
        ("X4 design-contract gains column Path", lambda d: _row(d, "design-contract").__setitem__("column", "Path")),
        ("X5 architecture gains heading Non-Negotiable Rules", lambda d: _row(d, "project-account-section", "architecture.md").__setitem__("heading", {"level": 2, "text": "Non-Negotiable Rules"})),
        ("X6 principle gains table and field", lambda d: _row(d, "principle").update({"table": "x", "field": "y"})),
        ("a list row declaring headings", lambda d: _row(d, "principle").__setitem__("headings", [_row(d, "principle").pop("heading")])),
        ("a row with both heading and headings", lambda d: _row(d, "project-account-section").__setitem__("headings", [{"level": 2, "text": "What Butlers Is"}])),
        ("a fixed-key row without its key", lambda d: _row(d, "project-account-section").pop("key")),
        ("a craft row without its column", lambda d: _row(d, "craft-policy").pop("column")),
        ("a roster row without its table", lambda d: _row(d, "roster-identity").pop("table")),
        ("a list row without its heading", lambda d: _row(d, "principle").pop("heading")),
        ("a grammar row matching two bindings", lambda d: _g(d)["sourcePopulation"]["extractionBindings"].append(dict(_g(d)["sourcePopulation"]["extractionBindings"][2]))),
        ("A44 pillarRootTable gains a key", lambda d: _g(d)["rootIndex"]["pillarRootTable"].__setitem__("x", "y")),
        ("A46 the first extraction binding gains a key", lambda d: _g(d)["sourcePopulation"]["extractionBindings"][0].__setitem__("x", 1)),
        ("B7 a later extraction binding gains a key", lambda d: _g(d)["sourcePopulation"]["extractionBindings"][5].__setitem__("x", 1)),
        ("A47 sourcePopulation gains a key", lambda d: _g(d)["sourcePopulation"].__setitem__("x", 1)),
        ("A18 a redundant pillar on principle", lambda d: _row(d, "principle").__setitem__("pillar", "heart-and-soul")),
        ("a shared-source row without its pillar", lambda d: _row(d, "craft-policy").pop("pillar")),
        ("A60 roster field padded", lambda d: _row(d, "roster-identity").__setitem__("field", "name ")),
        ("a roster table padded", lambda d: _row(d, "roster-identity").__setitem__("table", " butler")),
    )
    for label, fn in structural_only:
        expect_nonempty(label, lp.structure_findings(_mutate(proposed, fn)))

    # Witness 1: specification reader definitions
    expect_nonempty(
        "a heading literal the specification does not carry",
        lp.spec_findings(
            _mutate(proposed, lambda d: _g(d)["classGrammar"][0]["heading"].__setitem__("text", "What Syzygy Is")),
            spec_text,
        ),
    )
    expect_nonempty(
        "a catalog key the specification does not carry",
        lp.spec_findings(
            _mutate(proposed, lambda d: _g(d)["fixedCatalogKeys"].__setitem__(0, "Core Plumbing")),
            spec_text,
        ),
    )
    no_block_refused = False
    try:
        lp.reader_definitions("no block here")
    except ValueError:
        no_block_refused = True
    cases.append(("a specification with no reader-definitions block fails closed", no_block_refused))

    # Witness 2: code constants
    code_mutants = (
        ("a root index path the code does not use", lambda d: _g(d)["rootIndex"].__setitem__("path", "docs/README.md")),
        ("an index chain depth the code does not use", lambda d: _g(d)["sourcePopulation"].__setitem__("indexChainDepth", 4)),
        ("a pillar label the code does not use", lambda d: _g(d)["pillars"][0].__setitem__("label", "Heart & Soul")),
        ("reordered pillars", lambda d: _g(d)["pillars"].reverse()),
        ("a binding the code does not make", lambda d: _g(d)["sourcePopulation"]["extractionBindings"][3].__setitem__("relativePath", "design.md")),
        ("a binding with a class the code does not assign", lambda d: _g(d)["sourcePopulation"]["extractionBindings"][3]["classes"].append("principle")),
        ("a pillar-index binding the code does not make", lambda d: _g(d)["sourcePopulation"]["extractionBindings"][0].__setitem__("pillar", "lay-and-land")),
        ("a roster binding the code does not make", lambda d: _g(d)["sourcePopulation"]["extractionBindings"][7].__setitem__("relativePath", "roster.toml")),
        ("a tree pattern the code does not use", lambda d: _g(d)["sourcePopulation"]["treePopulations"][0].__setitem__("pathPattern", "specs/<key>/spec.md")),
        ("reordered source rules", lambda d: _g(d)["sourcePopulation"]["sourceRules"].reverse()),
    )
    for label, fn in code_mutants:
        expect_nonempty(label, lp.code_findings(_mutate(proposed, fn)))
    missing_const_refused = False
    try:
        lp.code_findings(proposed, reader=lambda name: (_ for _ in ()).throw(ValueError(f"missing {name}")))
    except ValueError:
        missing_const_refused = True
    cases.append(("a missing constants file fails closed", missing_const_refused))

    # Pure-Python behaviour_findings missing-Node error propagation
    missing_node_refused = False
    try:
        lp.behaviour_findings(proposed, runner=lambda _cases: (_ for _ in ()).throw(ValueError("node not found")))
    except ValueError:
        missing_node_refused = True
    cases.append(("behaviour_findings propagates missing Node refusal", missing_node_refused))

    return cases


class LoadedProfileBehaviourWitnessTest(unittest.TestCase):
    def test_behaviour_witness_cases_forged_tampered_and_clause_guards(self) -> None:
        """Pure-Python verification of ``behaviour_findings`` via injectable runner.

        Live Node observation against ``packages/three-surface-poc-core`` is not
        run in the hermetic Python governance suite (matching pre-GT-8
        ``include_behaviour=False`` in ``test_syzygy_gov.py`` because this
        unperformed candidate package predates later observer changes and
        ``governance-docs.yml`` has no built Node workspace). Instead, inject a
        hermetic stub runner to verify all 132 generated cases, forged-outcome
        and tampered-item refusals, and required prose-clause predicates.
        """
        _base, proposed, _spec_text = _load_replayed_inputs()
        captured_cases: list[dict] = []

        def forged_runner(cases: list[dict]) -> list[dict]:
            captured_cases.extend(cases)
            return [{"kind": "forged", "reason": "forged"} for _ in cases]

        forged_findings = lp.behaviour_findings(proposed, runner=forged_runner)
        self.assertEqual(len(captured_cases), 132)
        self.assertEqual(captured_cases[0]["kind"], "derive")
        # 4 manifest fields + 8 extract files + 123 probes = 135 forged refusals
        self.assertEqual(len(forged_findings), 135)

        # Tampered item statement refusal in _item_findings
        doc = json.loads(proposed)
        g = _g(doc)
        w = lp.Witness(g)
        self.assertEqual(w.problems, [])
        predicted = lp._manifest_prediction(w)
        manifest_ok = {"kind": "manifest", **predicted}
        extracts = [(path, lp._classes_of(g, path)) for path in sorted(w.items)]
        tampered_results = (
            [manifest_ok]
            + [
                {
                    "kind": "extracted",
                    "items": [
                        [cls, key, "tampered-statement", kind]
                        for cls, key, _stmt, kind in w.items[path]
                    ],
                }
                for path, _classes in extracts
            ]
            + [{"kind": "forged", "reason": "probe"} for _ in range(132 - 1 - len(extracts))]
        )
        tampered_findings = lp.behaviour_findings(
            proposed, runner=lambda _cases: tampered_results
        )
        self.assertTrue(
            any("tampered-statement" in f or "statement" in f or "expected" in f for f in tampered_findings),
            f"expected item statement refusal, got: {tampered_findings[:5]}",
        )

        # Probe-sentence clause predicates refuse omitted clauses without needing Node
        clause_mutants = (
            ("headingMatch drops column-0 clause", "does not state", lambda d: _g(d)["sourceGrammarSemantics"].__setitem__("headingMatch", lp.SEMANTICS["headingMatch"].replace(", so an indented line is never a heading", ""))),
            ("toml-table-field drops undecoded-escape clause", "does not state", lambda d: _g(d)["containerShapes"].__setitem__("toml-table-field", lp.SHAPES["toml-table-field"].replace("a backslash escape in a double-quoted value is not decoded, and ", ""))),
            ("top-level-bulleted-list drops no-items clause", "does not state", lambda d: _g(d)["containerShapes"].__setitem__("top-level-bulleted-list", lp.SHAPES["top-level-bulleted-list"].replace("yields no items and does not fail", "fails"))),
            ("sharedReadingRules drops images-excluded clause", "does not state", lambda d: _g(d)["sourceGrammarSemantics"].__setitem__("sharedReadingRules", lp.SEMANTICS["sharedReadingRules"].replace("images excluded, ", ""))),
            ("design-contract drops trimming/NFC clause", "no item-key form is stated", lambda d: _row(d, "design-contract").__setitem__("itemKey", lp.ITEM_KEY_SENTENCES["first-cell-link-text"].replace("trimmed and NFC-normalized; the cell", "the cell"))),
            ("catalog-entry drops leading-code-span clause", "no item-key form is stated", lambda d: _row(d, "catalog-entry").__setitem__("itemKey", lp.ITEM_KEY_SENTENCES["leading-bold-or-code"].replace(", or else its leading code span", ""))),
            ("roster-identity unknown key form", "no item-key form is stated", lambda d: _row(d, "roster-identity").__setitem__("itemKey", "unrecognized key form")),
        )
        for label, expected_substr, fn in clause_mutants:
            findings = lp.behaviour_findings(_mutate(proposed, fn), runner=forged_runner)
            self.assertTrue(
                any(expected_substr in f for f in findings),
                f"clause mutant {label!r} did not trigger {expected_substr!r}; got {findings[:3]}",
            )


def load_tests(
    loader: unittest.TestLoader,
    standard_tests: unittest.TestSuite,
    pattern: str | None,
) -> unittest.TestSuite:
    del loader, pattern
    suite = unittest.TestSuite()
    suite.addTests(standard_tests)
    base, proposed, spec_text = _load_replayed_inputs()
    cases = _collect_pure_python_fixtures(base, proposed, spec_text)
    suite.addTests(
        make_fixture_suite(
            "BuildPwbRegistryLoadedProfileAmendmentTest",
            cases,
            label="build_pwb_registry_loaded_profile_amendment",
            expected_count=102,
            width=3,
            module=__name__,
        )
    )
    return suite


if __name__ == "__main__":
    unittest.main()
