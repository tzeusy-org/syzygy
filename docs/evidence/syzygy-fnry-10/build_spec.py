#!/usr/bin/env python3
"""Build the version 2.102 REQ-polaris-generation-034 member (syzygy-fnry.10, syzygy-3efd.49) from its predecessor's bytes.

The predecessor is the MODIFIED REQ-polaris-generation-034 of the dossier computed-count basis amendment, version 2.101 (A-415),
read from its adopted tag. The block runs to the end of that spec. The script copies it byte for byte and inserts three pieces at anchors
it asserts occur exactly once, each after the computed-count basis edit at the same junction: the body paragraphs before the block's first
scenario, the case bullet after the basis case bullet that follows the block's falsifier bullet, and, after one separating blank line, the scenarios at the block's end.
`--check` compares the result with the committed spec and changes nothing.
"""
import difflib
import hashlib
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
HERE = Path(__file__).resolve().parent
PREDECESSOR = "openspec/changes/dossier-computed-count-basis/proposed/polaris-generation/spec.md"
PREDECESSOR_TAG = "polaris-dossier-computed-count-basis-v2.101"
OUT = ROOT / "openspec/changes/dossier-subsystem-exploration/proposed/polaris-generation/spec.md"
DIFF = ROOT / "openspec/changes/dossier-subsystem-exploration/REQUIREMENTS.diff"
HEAD = "# Operator-agent dossier subsystem exploration\n\nCandidate amendment. Adoption and its version tag identify the effective version.\n\n## MODIFIED Requirements\n\n"
START = "### Requirement: Agent brief and mechanically checked draft\n"
FIRST_SCENARIO = "#### Scenario: Brief carries topics, rules and schema\n"
BASIS_CASE = "- **Case, oracle and falsifier (computed-count basis, version 2.101):**"
CASE = (
    "- **Case, oracle and falsifier (subsystem exploration, version 2.102):** Controlled pinned trees: a workspace monorepo with a root "
    "manifest, three package directories and one nested package; a flat repository; trees of 1, 2, 500 and 501 outer unit directories; "
    "trees of 2000 and 2001 blobs with 1, 2, 500 and 501 top-level directories and no unit directory; a unit directory and a top-level "
    "directory a secret detector matches as a path, one it matches as text, one under a denied path, one named like a denied file, one "
    "whose name holds a control character, and one holding no file a content class admits; and a tree that cannot be listed; each with and without an `importFacts` member, and with one whose `scanned` is 0; "
    "and v31 drafts that card, defer, repeat in either list, omit and invent subsystems, defer a more central subsystem than one they "
    "card, and cite outside a card's subsystem; and renders whose check record holds the member, none, a bounded form, a malformed one "
    "and one naming a withheld path. The oracle is each partition's basis, identities, paths, rules, leftOut, centralities and ranks, "
    "each finding's kind and the subsystems it names, the coverage receipt, the subsystems page's items and lines in both forms and the "
    "brief's paragraph, written as literals in the tests before the code runs. A partition, rank or centrality other than the literal; a "
    "basis taken at 1 or 501 directories or at 2000 blobs; a directory name the screen withholds in any record, report or page; a "
    "centrality of 0 where the import facts are absent; receipt counts that do not sum to the subsystems; a subsystem neither carded nor "
    "deferred that check passes; a deferral of a more central subsystem that check passes; a card citation outside its subsystem that "
    "check passes; a render that derives its own partition or drops a card; a subsystems page missing a subsystem or its card or "
    "deferral; a brief v39 holding a path; a scout role in `session-prompt`; or a changed byte of a v30 or provider-mode render "
    "falsifies it."
)


def once(text: str, anchor: str) -> int:
    count = text.count(anchor)
    if count != 1:
        sys.exit(f"anchor occurs {count} times: {anchor[:60]!r}")
    return text.index(anchor)


def predecessor_block() -> str:
    """The computed-count basis REQ-034 block, from its heading to the end of that spec, read from the adopted tag."""
    source = subprocess.run(["git", "-C", str(ROOT), "show", f"{PREDECESSOR_TAG}:{PREDECESSOR}"],
                            check=True, capture_output=True).stdout.decode("utf-8")
    return source[once(source, START):]


def requirements_diff(text: str) -> str:
    """The exact wording diff of the requirement block, zero lines of context, line numbers counted in the block."""
    old = predecessor_block().splitlines(keepends=True)
    new = text[len(HEAD):].splitlines(keepends=True)
    lines = difflib.unified_diff(old, new, "protected REQ-polaris-generation-034", "candidate REQ-polaris-generation-034", n=0, lineterm="")
    return "".join(line if line.endswith("\n") else line + "\n" for line in lines)


def build() -> str:
    block = predecessor_block()
    body = (HERE / "body-v2.102.txt").read_text(encoding="utf-8")
    scenarios = (HERE / "scenarios-v2.102.txt").read_text(encoding="utf-8")
    at = once(block, FIRST_SCENARIO)
    block = block[:at] + body + "\n" + block[at:]
    at = once(block, BASIS_CASE)
    at = block.index("\n", at) + 1
    block = block[:at] + CASE + "\n" + block[at:]
    if not block.endswith("\n") or block.endswith("\n\n"):
        sys.exit("the predecessor block does not end with exactly one line terminator")
    return HEAD + block + "\n" + scenarios.rstrip("\n") + "\n"


def main() -> None:
    text = build()
    diff = requirements_diff(text)
    if sys.argv[1:] == ["--check"]:
        if OUT.read_bytes() != text.encode("utf-8") or DIFF.read_bytes() != diff.encode("utf-8"):
            sys.exit("the committed spec differs from the build")
        print("spec reproduces; sha256", hashlib.sha256(text.encode("utf-8")).hexdigest())
        return
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text, encoding="utf-8")
    DIFF.write_text(diff, encoding="utf-8")
    print("wrote", OUT.relative_to(ROOT), "sha256", hashlib.sha256(text.encode("utf-8")).hexdigest())


if __name__ == "__main__":
    main()
