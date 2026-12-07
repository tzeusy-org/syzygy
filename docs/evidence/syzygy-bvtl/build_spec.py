#!/usr/bin/env python3
"""Build the version 2.113 REQ-polaris-generation-046 member (syzygy-bvtl) from its predecessor's bytes.

The predecessor is the MODIFIED REQ-polaris-generation-046 of the decision-records amendment, version 2.112 (A-429), read from its
adopted tag. The block runs from its heading to the end of that spec. The script copies it and applies each replacement below at an
anchor it asserts occurs exactly once, then writes the requirement wording diff and the semantic delta. `--check` compares all three
with the committed files and changes nothing.
"""
import difflib
import hashlib
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
PREDECESSOR = "openspec/changes/dossier-decision-records/proposed/polaris-generation/spec.md"
PREDECESSOR_TAG = "polaris-dossier-decision-records-v2.112"
VERSION = "2.113"
CHANGE = ROOT / "openspec/changes/dossier-raw-read-disclosure-delivery"
OUT = CHANGE / "proposed/polaris-generation/spec.md"
DIFF = CHANGE / "REQUIREMENTS.diff"
DELTA = CHANGE / "SEMANTIC-DELTA.md"
POLICY_DIR = ".syzygy/governance/policies/"
HEAD = (
    "# Dossier raw-read disclosure delivery and declared-source policy 6.0.0\n\n"
    f"Candidate version {VERSION}. One MODIFIED requirement, REQ-polaris-generation-046, whose complete text below replaces its version "
    "2.112 text. New runs bind the declared-source policy 6.0.0, which carries version 4.0.0's D11 texts with version 5.0.0's lists, as "
    "version 2.112 required of the policy that lands with the runtime delivery of REQ-polaris-generation-033's raw-read disclosure. It "
    "binds by its agent adoption row and version tag.\n\n"
    "## MODIFIED Requirements\n\n"
)
START = "### Requirement: Declared local-source admission\n"

V6_PATH = "`.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v6.json`"

REPLACEMENTS = [
    # 1. The binding: new runs bind 6.0.0; 5.0.0 stays an exact binding; a record naming 4.0.0 is refused.
    (
        "From version 2.112, initialization SHALL bind, for every run it creates, the committed screening policy "
        "`.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json` (policy identity "
        "`polaris-butlers-project-shape-secrets`, version `dossier-declared-source/5.0.0`) under REQ-polaris-generation-033's "
        "policy-capture rule. It SHALL bind its path, identity, version and SHA-256 of its exact committed bytes and refuse a missing, "
        "malformed or drifted binding. The committed policy bytes of versions 1.0.0, 2.0.0, 3.0.0 and 4.0.0 stay unedited and remain the "
        "exact bindings for runs that recorded them. Syzygy SHALL NOT silently re-screen or migrate an existing run. A dependent step that "
        "cannot verify its original binding SHALL refuse, name that binding and explain how to start a new run under version 5.0.0, "
        "without changing the original run's files.",
        f"From version {VERSION}, initialization SHALL bind, for every run it creates, the committed screening policy {V6_PATH} (policy "
        "identity `polaris-butlers-project-shape-secrets`, version `dossier-declared-source/6.0.0`) under REQ-polaris-generation-033's "
        "policy-capture rule. It SHALL bind its path, identity, version and SHA-256 of its exact committed bytes and refuse a missing, "
        "malformed or drifted binding. The committed policy bytes of versions 1.0.0 to 5.0.0 stay unedited. Versions 1.0.0, 2.0.0, 3.0.0 "
        "and 5.0.0 remain the exact bindings for runs that recorded them. No initialization bound version 4.0.0, so a run record naming it "
        "is not one Syzygy wrote: reading it SHALL refuse, name that binding and explain how to start a new run under version 6.0.0, without "
        "reading it as a binding or changing the run's files. Syzygy SHALL NOT silently re-screen or migrate an existing run. A dependent "
        "step that cannot verify its original binding SHALL refuse, name that binding and explain how to start a new run under version "
        "6.0.0, without changing the original run's files.",
    ),
    # 2. 6.0.0 is the version 2.112 required.
    (
        "Its policy-level predecessor record names version 4.0.0 with that file's SHA-256.\n",
        "Its policy-level predecessor record names version 4.0.0 with that file's SHA-256.\n\n"
        "Version 6.0.0 is that policy version. It is version 5.0.0's bytes with two texts replaced by version 4.0.0's, byte for byte: "
        "`publicSourceScope.sourceVisibility.agentSessions` and `publicSourceScope.rawBodyHandling.rule`. Its policy-level predecessor record "
        "names version 5.0.0 with that file's SHA-256. With those two texts, its version and its predecessor record restored, it SHALL equal "
        "version 5.0.0 member for member: its classification lists, detectors, configuration and scope detectors, denied paths, "
        "active-content rule and exemptions, redaction, unclassifiable exclusion and private-metadata rules are version 5.0.0's. The screen "
        "SHALL read version 4.0.0's `agentSessions` text only beside the two-stage class decision, where it stands in place of the text "
        "versions 2.0.0, 3.0.0 and 5.0.0 carry. Every other pinned text keeps its one reading. No screening outcome reads the "
        "`agentSessions` or `rawBodyHandling.rule` text, so admitting them changes no detector, classification, exclusion or fail-closed "
        "rule. The REQ-polaris-generation-033 D11 disclosure applies to a run bound to version 6.0.0 as to every run.\n",
    ),
    # 3. The URL overlay is read over 6.0.0 for new runs.
    (
        "version 4.0.0 for a run that bound it, and version 5.0.0 for a run created from version 2.112. Version 4.0.0 has the exact "
        "classification and screening predicates of version 3.0.0. Version 5.0.0 has them too, except the three lists the decision-record "
        "paragraph below names.",
        "version 5.0.0 for a run created from version 2.112, and version 6.0.0 for a run created from version "
        f"{VERSION}; no run bound version 4.0.0, and a record naming it is refused as stated above. Version 4.0.0 has the exact classification and screening predicates of version 3.0.0. Version 5.0.0 has "
        "them too, except the three lists the decision-record paragraph below names. Version 6.0.0 has version 5.0.0's.",
    ),
    # 4. No detector narrowed by 6.0.0 either.
    (
        "or private-object identifier and size rule is removed or narrowed by version 2.0.0, version 3.0.0 or version 5.0.0;",
        "or private-object identifier and size rule is removed or narrowed by version 2.0.0, version 3.0.0, version 5.0.0 or version 6.0.0;",
    ),
    # 5. Classes stated under the bound version.
    (
        "(version 1.0.0, 2.0.0, 3.0.0, 4.0.0 or 5.0.0).",
        "(version 1.0.0, 2.0.0, 3.0.0, 5.0.0 or 6.0.0).",
    ),
    (
        "redaction, unclassifiable exclusion and private metadata rules are version 3.0.0's, member for member.",
        "redaction, unclassifiable exclusion and private metadata rules are version 3.0.0's, member for member. Version 6.0.0 retains "
        "version 5.0.0's, member for member.",
    ),
    # 6. The restart scenario covers a run bound to 5.0.0 and names 6.0.0.
    (
        "and of a third whose record binds `POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json`, and none of those policies can any longer be "
        "read as that run's binding\n"
        "- **THEN** each step refuses with a restart explanation naming its run's policy version and version 5.0.0, and no file of those "
        "runs changes",
        "of a third whose record binds `POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json`, and of a fourth whose record binds "
        "`POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json`, and none of those policies can any longer be read as that run's binding\n"
        "- **THEN** each step refuses with a restart explanation naming its run's policy version and version 6.0.0, and no file of those "
        "runs changes",
    ),
    # 7. The successor scenario: new runs bind 6.0.0.
    (
        "- **AND** a new run binds the exact version 5.0.0 policy bytes and its record carries the D11 disclosure required by "
        "REQ-polaris-generation-033, and a run record naming version 4.0.0 is never re-screened under version 5.0.0 or migrated to it",
        "- **AND** a new run binds the exact version 6.0.0 policy bytes and its record carries the D11 disclosure required by "
        "REQ-polaris-generation-033, and a run record naming version 4.0.0 is never re-screened under another version or migrated to it",
    ),
    # 8. The new scenarios, before the Form line.
    (
        "\nForm: event-response.\n",
        "\n#### Scenario: Policy 6.0.0 carries the D11 texts and keeps every screen\n\n"
        "- **WHEN** versions 5.0.0 and 6.0.0 are compared member for member, and one controlled tree and its bodies are screened under "
        "both, the bodies planted with each detector's form and with active content at a decision-record path and at a path both versions "
        "admit, under either visibility\n"
        "- **THEN** version 6.0.0's `agentSessions` and `rawBodyHandling.rule` are version 4.0.0's bytes, and with them, its version and "
        "its predecessor record restored it equals version 5.0.0\n"
        "- **AND** every path's class or exclusion, every detector match, configuration detector match, redaction, active-content finding "
        "and agent-text refusal agrees between the versions\n"
        "- **AND** a new run binds version 6.0.0, and a run bound to version 5.0.0 keeps that binding and is never re-screened under "
        "version 6.0.0\n\n"
        "#### Scenario: Run record naming version 4.0.0 refused\n\n"
        "- **WHEN** a step reads a run record whose screening policy binding names "
        "`POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v4.json`\n"
        "- **THEN** it refuses, naming version 4.0.0 and explaining how to start a new run under version 6.0.0, and no file of that run "
        "changes\n\n"
        "Form: event-response.\n",
    ),
    # 9. The case.
    (
        "run the decision-record harvester over a MADR and a Nygard tree; and continue a run bound to version 3.0.0.",
        "run the decision-record harvester over a MADR and a Nygard tree; and continue a run bound to version 3.0.0. Under version 6.0.0, "
        "compare it with versions 4.0.0 and 5.0.0 member for member; screen the version 5.0.0 tree and bodies under both visibilities; "
        "load the screen with version 4.0.0's `agentSessions` text beside and without the two-stage class decision; and read run records "
        "naming versions 4.0.0 and 5.0.0.",
    ),
    # 10. The oracle.
    (
        "The policy files are compared member for member with the three lists restored.",
        "The policy files are compared member for member with the three lists restored. For version 6.0.0, the two D11 texts' digests "
        "and every class and outcome are fixture literals written from the policy texts, cross-checked against a run of the version-5.0.0 "
        "screen, and the policy files are compared member for member with the two texts, the version and the predecessor record restored.",
    ),
    # 11. The falsifier.
    (
        "or a run bound to version 3.0.0 is re-screened under version 5.0.0.",
        "or a run bound to version 3.0.0 is re-screened under version 5.0.0. Under version 6.0.0: a member other than the two D11 texts, "
        "the version and the predecessor record differs from version 5.0.0; a classification, detector, configuration detector, redaction, "
        "active-content or private-metadata outcome differs from version 5.0.0's; the screen reads version 4.0.0's `agentSessions` text "
        "without the two-stage class decision or in another member; a run bound to version 5.0.0 is re-screened under version 6.0.0; or a "
        "run record naming version 4.0.0 is read as a binding.",
    ),
]


def once(text: str, anchor: str) -> int:
    count = text.count(anchor)
    if count != 1:
        sys.exit(f"anchor occurs {count} times: {anchor[:80]!r}")
    return text.index(anchor)


def predecessor_spec() -> bytes:
    return subprocess.run(["git", "-C", str(ROOT), "show", f"{PREDECESSOR_TAG}:{PREDECESSOR}"], check=True, capture_output=True).stdout


def predecessor_block() -> str:
    """The decision-records REQ-046 block, from its heading to the end of that spec, read from the adopted tag."""
    source = predecessor_spec().decode("utf-8")
    return source[once(source, START):]


def requirements_diff(text: str) -> str:
    old = predecessor_block().splitlines(keepends=True)
    new = text[len(HEAD):].splitlines(keepends=True)
    lines = difflib.unified_diff(old, new, "protected REQ-polaris-generation-046 (v2.112)", f"candidate REQ-polaris-generation-046 (v{VERSION})",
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
    policy = {v: sha((ROOT / f"{POLICY_DIR}POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v{v}.json").read_bytes()) for v in (4, 5, 6)}
    count = lambda block: sum(1 for line in block.splitlines() if line.startswith("#### Scenario:"))
    return (
        f"# Raw-read disclosure delivery {VERSION} semantic delta\n\n"
        "[Inferred] Normative change. New runs bind the declared-source policy 6.0.0, the version 2.112 required to land with the runtime "
        "delivery of REQ-polaris-generation-033's D11 raw-read disclosure. It changes no secret detector, classification list or "
        "fail-closed rule.\n\n"
        "## Specification\n\n"
        f"[Observed] Successor specification SHA-256 is `{sha(text.encode('utf-8'))}`. It carries one MODIFIED requirement, "
        "REQ-polaris-generation-046.\n\n"
        f"[Observed] The predecessor is version 2.112's REQ-polaris-generation-046, read from tag `{PREDECESSOR_TAG}` at `{PREDECESSOR}` "
        f"(file SHA-256 `{sha(predecessor_spec())}`). Its scenario count goes from {count(old_block)} to {count(text)}; every predecessor "
        "scenario keeps its title and order, and two are added after them.\n\n"
        f"[Observed] The exact line diff is [REQUIREMENTS.diff](REQUIREMENTS.diff) (SHA-256 `{sha(diff.encode('utf-8'))}`), built by "
        "`docs/evidence/syzygy-bvtl/build_spec.py`. It binds version 6.0.0 for new runs. It keeps version 5.0.0 as an exact binding. A "
        "record naming version 4.0.0, which no initialization bound, is refused with a restart explanation. A paragraph states what 6.0.0 "
        "is and how the screen reads its D11 text. The URL overlay base, the no-narrowing and class-statement paragraphs name 6.0.0. The "
        "restart and successor scenarios are updated, two scenarios are added, and the case, oracle and falsifier are extended.\n\n"
        "[Inferred] REQ-polaris-generation-033 and REQ-polaris-generation-036 are unchanged: their version 2.17 text already requires the "
        "disclosure in the run record, the appendix and every rendered page's machine form, the bounded companion and its handoff states, "
        "and the refusal of a new handoff or render without a valid companion. This version adds no requirement to them.\n\n"
        "## Policy\n\n"
        f"[Observed] `{POLICY_DIR}POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v6.json` has SHA-256 `{policy[6]}`. It is built by "
        f"`docs/evidence/syzygy-bvtl/build_policy_v6.py` from version 5.0.0's bytes (SHA-256 `{policy[5]}`), and takes its two D11 texts "
        f"from version 4.0.0 (SHA-256 `{policy[4]}`). It differs from 5.0.0 in `policyVersion`, `successor.predecessor`, "
        "`publicSourceScope.sourceVisibility.agentSessions` and `publicSourceScope.rawBodyHandling.rule`. Versions 1.0.0 to 5.0.0 are not "
        "edited.\n"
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
