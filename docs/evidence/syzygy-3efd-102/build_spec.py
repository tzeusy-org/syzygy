#!/usr/bin/env python3
"""Build the version 2.112 REQ-polaris-generation-046 member (syzygy-3efd.102) from its predecessor's bytes.

The predecessor is the MODIFIED REQ-polaris-generation-046 of the raw-read disclosure amendment, version 2.17 (A-51), read from its
adopted tag. The block runs from its heading to the end of that spec. The script copies it and applies each replacement below at an
anchor it asserts occurs exactly once, then writes the requirement wording diff. `--check` compares both with the committed files and
changes nothing.
"""
import difflib
import hashlib
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
PREDECESSOR = "openspec/changes/dossier-raw-read-disclosure/proposed/polaris-generation/spec.md"
PREDECESSOR_TAG = "polaris-dossier-raw-read-disclosure-v2.17"
CHANGE = ROOT / "openspec/changes/dossier-decision-records"
OUT = CHANGE / "proposed/polaris-generation/spec.md"
DIFF = CHANGE / "REQUIREMENTS.diff"
DELTA = CHANGE / "SEMANTIC-DELTA.md"
POLICY_DIR = ".syzygy/governance/policies/"
HEAD = (
    "# Dossier decision records as governance text\n\n"
    "Candidate version 2.112. One MODIFIED requirement, REQ-polaris-generation-046, whose complete text below replaces its version 2.17 "
    "text. It applies the owner's ruling of 2026-12-07 on decision records through the declared-source policy 5.0.0, and binds by its "
    "agent adoption row and version tag.\n\n"
    "## MODIFIED Requirements\n\n"
)
START = "### Requirement: Declared local-source admission\n"

V5_PATH = "`.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json`"

REPLACEMENTS = [
    # 1. The binding: new runs bind 5.0.0.
    (
        "From version 2.17, initialization SHALL bind, for every run it creates, the committed screening policy "
        "`.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v4.json` (policy identity "
        "`polaris-butlers-project-shape-secrets`, version `dossier-declared-source/4.0.0`) under REQ-polaris-generation-033's "
        "policy-capture rule. It SHALL bind its path, identity, version and SHA-256 of its exact committed bytes and refuse a missing, "
        "malformed or drifted binding. The committed policy bytes of versions 1.0.0, 2.0.0 and 3.0.0 stay unedited and remain the exact "
        "bindings for runs that recorded them. Syzygy SHALL NOT silently re-screen or migrate an existing run. A dependent step that cannot "
        "verify its original binding SHALL refuse, name that binding and explain how to start a new run under version 4.0.0, without "
        "changing the original run's files. The D11 disclosure in033 applies regardless of the screening policy version recorded for the run.",
        "From version 2.112, initialization SHALL bind, for every run it creates, the committed screening policy "
        f"{V5_PATH} (policy identity `polaris-butlers-project-shape-secrets`, version `dossier-declared-source/5.0.0`) under "
        "REQ-polaris-generation-033's policy-capture rule. It SHALL bind its path, identity, version and SHA-256 of its exact committed "
        "bytes and refuse a missing, malformed or drifted binding. The committed policy bytes of versions 1.0.0, 2.0.0, 3.0.0 and 4.0.0 "
        "stay unedited and remain the exact bindings for runs that recorded them. Syzygy SHALL NOT silently re-screen or migrate an "
        "existing run. A dependent step that cannot verify its original binding SHALL refuse, name that binding and explain how to start a "
        "new run under version 5.0.0, without changing the original run's files. The D11 disclosure in033 applies regardless of the "
        "screening policy version recorded for the run.\n\n"
        "Version 5.0.0 follows version 4.0.0 in this requirement and is built from version 3.0.0's bytes, whose classification and "
        "screening predicates version 4.0.0 kept exactly. It keeps version 3.0.0's agent-session and raw-body texts only because the running "
        "screen implements those texts; this retracts nothing of D11. Version 4.0.0 changed only those texts, to state the D11 boundary, and "
        "its agent-session and raw-body texts remain the specified successor texts. The policy version that lands with the F-3 delivery of "
        "the raw-read disclosure SHALL combine version 4.0.0's D11 texts with version 5.0.0's decision-record lists. Where they differ, SEC-2 and SEC-5 as amended by D11 govern, and REQ-polaris-generation-033 "
        "carries the D11 disclosure. Its policy-level predecessor record names version 4.0.0 with that file's SHA-256.",
    ),
    # 2. The URL overlay is read over 5.0.0.
    (
        "the bound URL origin/species policy (`POLARIS-DOSSIER-URL-ORIGIN-SPECIES-POLICY-v1`) SHALL be read over version 4.0.0 for runs "
        "that bind it. Version 4.0.0 has the exact classification and screening predicates of version 3.0.0.",
        "the bound URL origin/species policy (`POLARIS-DOSSIER-URL-ORIGIN-SPECIES-POLICY-v1`) SHALL be read over the base version the "
        "run binds: version 4.0.0 for a run that bound it, and version 5.0.0 for a run created from version 2.112. Version 4.0.0 has the "
        "exact classification and screening predicates of version 3.0.0. Version 5.0.0 has them too, except the three lists the "
        "decision-record paragraph below names.",
    ),
    # 3. The decision-record paragraph, after the Stage-2 paragraph.
    (
        "A path two of those rules match, a notebook (`.ipynb`) and a path a second-stage rule refuses SHALL stay indeterminate, excluded "
        "under the unclassifiable exclusion as before.\n",
        "A path two of those rules match, a notebook (`.ipynb`) and a path a second-stage rule refuses SHALL stay indeterminate, excluded "
        "under the unclassifiable exclusion as before.\n\n"
        "Version 5.0.0 applies the owner's ruling on decision records. It is version 3.0.0's classification with three lists changed: "
        "`decision` and `decisions` join `governanceTextTokens` and leave `withheldTokens`, and `decision` leaves `withheldStems`. "
        "`docExcludedTokens` keeps both words, so the first stage places no path carrying them, every first-stage outcome is unchanged, "
        "and `governance-text-by-name` and `project-documentation-extended` still never both match. Under version 5.0.0 a Markdown, "
        "reStructuredText, MDX or AsciiDoc document whose path carries the word decision or decisions and no word, stem or directory a "
        "second-stage rule refuses SHALL be `governance-text` by `governance-text-by-name`. Examples are docs/decisions/0001-use-postgres.md "
        "(MADR's default directory) and docs/adr/0001-record-architecture-decisions.md (Nygard's first record). A run-on name holding the "
        "stem, such as pkg/decisionlog.md, and a configuration or code path carrying the word, such as config/decisions.yaml, are placed "
        "by their own second-stage rules rather than refused. A path SHALL change outcome under version 5.0.0 only if version 3.0.0 leaves "
        "it indeterminate and it carries one of those words or that stem. Every other word of `withheldTokens`, stem of `withheldStems`, "
        "word of `evidenceWords` and `codeEvidenceWords`, vendored directory, notebook and two-match refusal still applies. So "
        "docs/security/decisions.md, governance/decisions.json, docs/decision-log.md and reports/decision-report.md stay indeterminate.\n",
    ),
    # 4. No detector narrowed by 5.0.0 either.
    (
        "or private-object identifier and size rule is removed or narrowed by version 2.0.0 or version 3.0.0;",
        "or private-object identifier and size rule is removed or narrowed by version 2.0.0, version 3.0.0 or version 5.0.0;",
    ),
    # 5. Classes stated under the bound version.
    (
        "(version 1.0.0, 2.0.0, 3.0.0 or 4.0.0). Version 4.0.0 retains the exact classification and screening predicates, eligible artifact "
        "classes, private metadata rules, and storage, render and checked transmission boundaries of version 3.0.0.",
        "(version 1.0.0, 2.0.0, 3.0.0, 4.0.0 or 5.0.0). Version 4.0.0 retains the exact classification and screening predicates, eligible "
        "artifact classes, private metadata rules, and storage, render and checked transmission boundaries of version 3.0.0. Version 5.0.0 "
        "retains them too, except the three classification lists named above. Its detectors, configuration and scope detectors, denied "
        "paths, active-content rule and exemptions, redaction, unclassifiable exclusion and private metadata rules are version 3.0.0's, "
        "member for member.",
    ),
    # 6. The authority paragraph: the ruling.
    (
        "This requirement admits no word of `withheldTokens` and no path the stem or evidence lists refuse, no notebook, no vendored path "
        "and no other format, and narrows no detector, active-content rule or fail-closed rule; any such change needs its own decision in "
        "the class RFC5-14 assigns it.",
        "Version 5.0.0's change to the three lists is the owner's ruling of 2026-12-07, recorded on bead syzygy-3efd.102: asked whether "
        "paths whose names carry decision or decisions should stay withheld, the owner chose \"Stop withholding them\". It is applied as an "
        "agent-adopted policy version. Secret detection is unchanged. This requirement admits no other word of `withheldTokens` and no path "
        "the stem or evidence lists of the bound version refuse, no notebook, no vendored path and no other format. It narrows no detector, "
        "active-content rule or fail-closed rule. Any such change needs its own decision in the class RFC5-14 assigns it.",
    ),
    # 7. The inherited withheld-words scenario names the version it holds under.
    (
        "#### Scenario: Withheld words, notebooks and vendored paths stay withheld\n\n"
        "- **WHEN** the pinned tree holds",
        "#### Scenario: Withheld words, notebooks and vendored paths stay withheld\n\n"
        "- **WHEN** version 3.0.0 or 4.0.0 is bound and the pinned tree holds",
    ),
    # 8. The restart explanation names 5.0.0.
    (
        "- **THEN** each step refuses with a restart explanation naming its run's policy version and version 4.0.0, and no file of those "
        "runs changes",
        "- **THEN** each step refuses with a restart explanation naming its run's policy version and version 5.0.0, and no file of those "
        "runs changes",
    ),
    # 9. The v3/v4 scenario no longer says a new run binds 4.0.0.
    (
        "- **AND** a new run binds the exact version 4.0.0 policy bytes and its record carries the D11 disclosure required by "
        "REQ-polaris-generation-033",
        "- **AND** a new run binds the exact version 5.0.0 policy bytes and its record carries the D11 disclosure required by "
        "REQ-polaris-generation-033, and a run record naming version 4.0.0 is never re-screened under version 5.0.0 or migrated to it",
    ),
    # 10. The new scenarios, before the Form line.
    (
        "\nForm: event-response.\n",
        "\n#### Scenario: Decision records sent as governance-text\n\n"
        "- **WHEN** version 5.0.0 is bound and the pinned tree holds docs/decisions/0001-use-postgres.md, docs/decisions/README.md, "
        "docs/adr/0001-record-architecture-decisions.md, decisions/0003-use-kafka.rst and docs/architecture/decisions/0004-x.adoc, none "
        "matched by a detector or holding active content\n"
        "- **THEN** each is admitted as `governance-text` by `governance-text-by-name`, may be cited, and Syzygy sends it to the declared "
        "provider only as `governance-text`\n"
        "- **AND** a decision-record harvester over docs/decisions/ and docs/adr/ reads those records and yields a card for each\n"
        "- **AND** under version 3.0.0 each of them stays indeterminate and Syzygy never reads its body\n\n"
        "#### Scenario: Decision words leave every other refusal and every screen unchanged\n\n"
        "- **WHEN** one controlled tree and its bodies are screened under versions 3.0.0 and 5.0.0, the tree holding "
        "docs/security/decisions.md, governance/decisions.json, docs/decision-log.md, reports/decision-report.md, "
        "node_modules/pkg/docs/decisions/0001-x.md, docs/decisions/0005-x.txt, docs/decisions/0006-x.ipynb, docs/decisions/terraform.tfstate, "
        "docs/DecisionRecords.md, config/decisions.yaml and pkg/decisionlog.md, and each body planted with each detector's form and with "
        "active content at a decision-record path and at a path both versions admit\n"
        "- **THEN** the first eight stay indeterminate or denied under both versions, docs/DecisionRecords.md keeps its first-stage class, "
        "config/decisions.yaml becomes `code-content` and pkg/decisionlog.md `project-documentation`, each by the second stage\n"
        "- **AND** every detector match, configuration detector match, redaction, active-content finding, agent-text refusal and "
        "private-metadata restriction agrees between the versions, and a body at a newly admitted decision-record path gets the outcome "
        "the same body gets at a path of the same class and stage under version 3.0.0, under either visibility\n\n"
        "Form: event-response.\n",
    ),
    # 11. The case.
    (
        "Compare v3 and v4 on the same synthetic tree, returned artifacts and checked relay payloads, including denied paths, matching and "
        "unclassifiable content, and private metadata.",
        "Compare v3 and v4 on the same synthetic tree, returned artifacts and checked relay payloads, including denied paths, matching and "
        "unclassifiable content, and private metadata. Under version 5.0.0, vary a decision-record path under each governance-text "
        "extension and directory form, the same path with each other refused word, stem, evidence word, vendored directory and denied name, "
        "a run-on name holding the stem, a configuration or code path carrying the word, and a first-stage path carrying it; plant each "
        "detector's form and active content in a body at each newly placed path and at a path of the same class and stage that version "
        "3.0.0 admits; run the decision-record harvester over a MADR and a Nygard tree; and continue a run bound to version 3.0.0.",
    ),
    # 12. The oracle.
    (
        "Prepare the expected allowed output and exact refusals from fixture literals before observing either policy run.",
        "Prepare the expected allowed output and exact refusals from fixture literals before observing either policy run. For version "
        "5.0.0, expected classes and outcomes are fixture literals written from its text, path by path, with version 3.0.0's written from "
        "its text and cross-checked against a run of the version-3.0.0 screen. The policy files are compared member for member with the "
        "three lists restored.",
    ),
    # 13. The falsifier.
    (
        "Versions 3.0.0 and 4.0.0 differ in a screening outcome or protected metadata; a missing original policy binding changes a run "
        "file; or raw-read disclosure is treated as permission for a separate Syzygy send.",
        "Versions 3.0.0 and 4.0.0 differ in a screening outcome or protected metadata; a missing original policy binding changes a run "
        "file; or raw-read disclosure is treated as permission for a separate Syzygy send. Under version 5.0.0: a decision-record document "
        "the paragraph above places is not `governance-text`; a path changes outcome from version 3.0.0 without carrying the word or "
        "stem; a first-stage outcome changes; a path another refused word, stem, evidence word, vendored directory, notebook or denied "
        "name holds is admitted; a detector, configuration detector, redaction, active-content or private-metadata outcome differs from "
        "version 3.0.0's for the same body at a path of the same class and stage; or a run bound to version 3.0.0 is re-screened under "
        "version 5.0.0.",
    ),
]


def once(text: str, anchor: str) -> int:
    count = text.count(anchor)
    if count != 1:
        sys.exit(f"anchor occurs {count} times: {anchor[:80]!r}")
    return text.index(anchor)


def predecessor_block() -> str:
    """The raw-read disclosure REQ-046 block, from its heading to the end of that spec, read from the adopted tag."""
    source = subprocess.run(["git", "-C", str(ROOT), "show", f"{PREDECESSOR_TAG}:{PREDECESSOR}"],
                            check=True, capture_output=True).stdout.decode("utf-8")
    return source[once(source, START):]


def requirements_diff(text: str) -> str:
    old = predecessor_block().splitlines(keepends=True)
    new = text[len(HEAD):].splitlines(keepends=True)
    lines = difflib.unified_diff(old, new, "protected REQ-polaris-generation-046 (v2.17)", "candidate REQ-polaris-generation-046 (v2.112)",
                                 n=0, lineterm="")
    return "".join(line if line.endswith("\n") else line + "\n" for line in lines)


def build() -> str:
    block = predecessor_block()
    for old, new in REPLACEMENTS:
        at = once(block, old)
        block = block[:at] + new + block[at + len(old):]
    return HEAD + block


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def semantic_delta(text: str, diff: str) -> str:
    """The delta page, every digest and count computed here from the bytes it names."""
    old_block = predecessor_block()
    old_spec = subprocess.run(["git", "-C", str(ROOT), "show", f"{PREDECESSOR_TAG}:{PREDECESSOR}"], check=True, capture_output=True).stdout
    policy = {v: sha((ROOT / f"{POLICY_DIR}POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v{v}.json").read_bytes()) for v in (3, 4, 5)}
    count = lambda block: sum(1 for line in block.splitlines() if line.startswith("#### Scenario:"))
    return (
        "# Decision records 2.112 semantic delta\n\n"
        "[Inferred] Normative change. It applies the owner's ruling of 2026-12-07 (\"Stop withholding them\", bead syzygy-3efd.102) as an "
        "agent-adopted declared-source policy version, and changes no secret detector or fail-closed rule.\n\n"
        "## Specification\n\n"
        f"[Observed] Successor specification SHA-256 is `{sha(text.encode('utf-8'))}`. It carries one MODIFIED requirement, "
        "REQ-polaris-generation-046.\n\n"
        f"[Observed] The predecessor is version 2.17's REQ-polaris-generation-046, read from tag `{PREDECESSOR_TAG}` at `{PREDECESSOR}` "
        f"(file SHA-256 `{sha(old_spec)}`). Its scenario count goes from {count(old_block)} to {count(text)}; every predecessor scenario "
        "keeps its title and order, and two are added after them.\n\n"
        f"[Observed] The exact line diff is [REQUIREMENTS.diff](REQUIREMENTS.diff) (SHA-256 `{sha(diff.encode('utf-8'))}`), built by "
        "`docs/evidence/syzygy-3efd-102/build_spec.py`. It changes the binding paragraph to version 5.0.0 and adds a paragraph on 5.0.0's "
        "provenance. The URL overlay is read over the bound base. It adds the decision-record paragraph, names 5.0.0 in the "
        "no-narrowing, class-statement and authority paragraphs, and scopes the inherited withheld-words scenario to 3.0.0 and 4.0.0. "
        "It updates the restart and successor scenarios, adds two scenarios, and extends the case, oracle and falsifier.\n\n"
        "## Policy\n\n"
        f"[Observed] `{POLICY_DIR}POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json` has SHA-256 `{policy[5]}`. It is built by "
        f"`docs/evidence/syzygy-3efd-102/build_policy_v5.py` from version 3.0.0's bytes (SHA-256 `{policy[3]}`), and its predecessor record "
        f"names version 4.0.0 (SHA-256 `{policy[4]}`). It differs from 3.0.0 in `policyVersion`, `successor.predecessor`, the new "
        "`successor.decisionRecords`, `governanceTextTokens` (adds `decision`, `decisions`), `withheldTokens` (removes them), "
        "`withheldStems` (removes `decision`) and the descriptive `indeterminate` text. Versions 1.0.0 to 4.0.0 are not edited.\n"
    )


def main() -> None:
    text = build()
    diff = requirements_diff(text)
    delta = semantic_delta(text, diff)
    if sys.argv[1:] == ["--check"]:
        if OUT.read_bytes() != text.encode("utf-8") or DIFF.read_bytes() != diff.encode("utf-8") or DELTA.read_bytes() != delta.encode("utf-8"):
            sys.exit("the committed spec differs from the build")
        print("spec reproduces; sha256", hashlib.sha256(text.encode("utf-8")).hexdigest())
        return
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(text.encode("utf-8"))
    DIFF.write_bytes(diff.encode("utf-8"))
    DELTA.write_bytes(delta.encode("utf-8"))
    print("wrote", OUT.relative_to(ROOT), "sha256", hashlib.sha256(text.encode("utf-8")).hexdigest())


if __name__ == "__main__":
    main()
