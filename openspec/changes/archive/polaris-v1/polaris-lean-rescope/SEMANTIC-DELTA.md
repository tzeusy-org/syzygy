# Local Polaris lean successor | semantic delta and census

This direction sets the decisions that syzygy-jcgd.7 will express as a successor to the effective polaris-generation specification. The current protected baseline at `545e70ffda02460b26fe8cf54749f809c0602472` composes 39 requirements with 824 scenarios. `scripts/count_polaris_effective_scenarios.py --check` uses two parsers and the adopted order. The table lists each current identity once. “Restate” applies to the local operator-agent form. Other applicable modes keep their current authority. Each restatement carries its current scenario body to the successor's recorded keep, rewrite or retirement dispositions.

| Requirement | Current name | Scenarios | Proposed disposition |
| --- | --- | ---: | --- |
| REQ-polaris-generation-001 | Admitted project input | 2 | Keep. |
| REQ-polaris-generation-002 | Project argument and voice | 6 | Keep. |
| REQ-polaris-generation-003 | Bounded anchored assets | 10 | Restate local asset placement around skill-selected pages. Keep provenance, bounded assets and anchored evidence. |
| REQ-polaris-generation-004 | Understandable reading depths | 16 | Restate the local reading path as a question-led page set. Keep accessibility and depth-to-source navigation. |
| REQ-polaris-generation-005 | Explicit bounded generation | 2 | Keep. |
| REQ-polaris-generation-006 | Independent review and repair | 6 | Restate the local design review rubric and readiness witnesses. Preserve independent reviews of the frozen subject. |
| REQ-polaris-generation-007 | Cancellation and interruption | 4 | Keep. |
| REQ-polaris-generation-008 | Safe resume and duplicate requests | 7 | Keep. |
| REQ-polaris-generation-009 | Source drift and regeneration | 6 | Keep. |
| REQ-polaris-generation-010 | Human authorship provenance | 3 | Keep. |
| REQ-polaris-generation-011 | Rejection and retention | 6 | Keep. |
| REQ-polaris-generation-012 | Safe accessible presentation | 5 | Keep. |
| REQ-polaris-generation-013 | Shared drafting lifecycle | 6 | Keep. |
| REQ-polaris-generation-014 | Reusable product validation | 8 | Keep. |
| REQ-polaris-generation-015 | Presentation profile admission | 4 | Keep. |
| REQ-polaris-generation-016 | Authored artifact ownership and writes | 4 | Keep. |
| REQ-polaris-generation-017 | Registered adapter boundaries | 5 | Keep. |
| REQ-polaris-generation-018 | Complete execution history | 5 | Keep. |
| REQ-polaris-generation-019 | Versioned interchange and reference integrity | 8 | Restate local page interchange for an ordered, typed, version-bound page list. Keep exact reference identity. |
| REQ-polaris-generation-020 | Guided start and materialization | 5 | Keep. |
| REQ-polaris-generation-021 | Scoped caller admission for generator operations | 6 | Keep. |
| REQ-polaris-generation-022 | Protected audit and prospective revocation | 8 | Keep. |
| REQ-polaris-generation-023 | Fixed manifesto entry and repository discoverability | 3 | Keep. |
| REQ-polaris-generation-024 | Owner walkthrough and review-freeze discipline | 9 | Keep. |
| REQ-polaris-generation-025 | Provenance-bound source policy | 6 | Keep. |
| REQ-polaris-generation-026 | Stable selection and explicit context | 6 | Keep. |
| REQ-polaris-generation-027 | Shared facts and honest aggregate composition | 8 | Keep. |
| REQ-polaris-generation-028 | Evidence-derived work state and liveness | 6 | Keep. |
| REQ-polaris-generation-029 | Captured work history and traceable accounting | 6 | Keep. |
| REQ-polaris-generation-030 | Accounted unfamiliar-project discovery | 3 | Keep. |
| REQ-polaris-generation-031 | Consequential owner clarification | 4 | Keep. |
| REQ-polaris-generation-032 | Non-governed narrative profile | 12 | Keep. |
| REQ-polaris-generation-033 | Operator-agent authoring mode | 27 | Keep. |
| REQ-polaris-generation-034 | Agent brief and mechanically checked draft | 525 | Restate local brief, check and projections. Remove obligatory standalone page families per design. Keep screened evidence, safe targets, scoped Unknown and parity. |
| REQ-polaris-generation-035 | Fresh-context review in the operator-agent mode | 35 | Restate the skill's design input and the core's counted artifacts. Preserve context separation, fidelity and verifier provenance. |
| REQ-polaris-generation-036 | Self-reported discovery and in-session clarification | 7 | Restate local discovery and clarification presentation in the appendix and linked evidence. Keep the underlying populations distinct. |
| REQ-polaris-generation-046 | Declared local-source admission | 14 | Keep. |
| REQ-polaris-generation-047 | Trunk-tip revision pinned at launch | 6 | Keep. |
| REQ-polaris-generation-048 | Declared URL dossier supervisor | 15 | Keep. |

[Observed] The seven restatements account for 607 predecessor scenarios. The other 32 requirements account for 217. The proposal retires selected automatic pages and page-specific obligations under those restatements. It retains the full requirements that protect other modes or own independent controls. The table describes the 824 inherited scenarios and their containing requirements. A successor census must sum the actual retained, amended and retired scenario bodies after review.

To recheck the table at this baseline, run the canonical checker, then compare its ordered name/count report with the table:

```sh
python3 scripts/count_polaris_effective_scenarios.py --check > /path/to/private/scratch/polaris-count.txt
python3 - /path/to/private/scratch/polaris-count.txt <<'PY'
import re
import sys
from pathlib import Path

report = Path(sys.argv[1]).read_text()
block = report.split("Per-requirement composed scenario counts", 1)[1].split("TOTAL:", 1)[0]
canonical = {
    name: int(count) for count, name in re.findall(r"^ +(\d+)  ([^\n]+)$", block, re.M)
}
delta = Path("openspec/changes/polaris-lean-rescope/SEMANTIC-DELTA.md").read_text()
rows = re.findall(r"^\| (REQ-polaris-generation-\d+) \| ([^|]+) \| (\d+) \|", delta, re.M)
assert len(rows) == len({row[0] for row in rows}) == len(canonical) == 39
assert {name: int(count) for _, name, count in rows} == canonical
assert sum(canonical.values()) == 824
PY
```

## Successor acceptance scenarios

#### Scenario: A small repository has a useful reading path

- **WHEN** a one-file repository yields admitted evidence for its use and one implementation path
- **THEN** the skill supplies two to four reading pages and begins with “Using it” and “How it works”
- **AND** a fresh reviewer can name each page's actual reader question, follow its evidence while using a keyboard, and find the next relevant page with scripts off

#### Scenario: A larger repository earns additional pages

- **WHEN** a distinct topic has admitted evidence and a reader task that the starting pages do not answer
- **THEN** an authored page may add that depth using the normal pinned references and evidence labels
- **AND** a candidate with a zero-only reading section fails the design review for that page

#### Scenario: Missing support stays Unknown

- **WHEN** a claim in an otherwise admissible draft has no current admitted support
- **THEN** the affected claim is Unknown with its reason in both projections
- **AND** a stable link reaches the omission's safe disclosure from the affected reading passage

#### Scenario: Refused evidence stays excluded

- **WHEN** matching or unclassifiable material fails the versioned required screen for a proposed reference
- **THEN** the core refuses the affected effect, withholds a candidate that fails a required check, and keeps the material out of artifacts, machine views and provider payloads
- **AND** the run records the safe exclusion reason and any otherwise admissible view links to its disclosure without the excluded bytes

#### Scenario: The D11 disclosure survives without a page

- **WHEN** the authoring session has the disclosed D11 raw-clone view for the declared provider and the run closes without pages
- **THEN** the run record still discloses the unscreened raw reads and that a secret in the clone may have reached that provider, with uncaptured transmissions Unknown
- **AND** a rendered run also has the disclosure in its human appendix and in every rendered page's machine form, and Syzygy screens material the author returns in either case

#### Scenario: A checked citation identifies its claim and target

- **WHEN** a non-quotation assertion has a resolvable but unrelated link, and a separate assertion has a covering admitted anchor to its exact target state
- **THEN** the core checks identity, admission and target resolution and keeps each claim-to-anchor association in both projections
- **AND** the independent fidelity verdict identifies the unsupported assertion and can support the covered one on its own evidence
- **AND** any non-normative or epistemically labeled alternative retains its designation in both projections

#### Scenario: The independent design verdict covers unlinked routes

- **WHEN** the frozen site has a declared useful reading path and a valid exact-source or review evidence destination, and also emits an unplanned populated legacy report
- **THEN** the independent design reviewer counts the entire site-route population, recognizes the evidence destination, and records a finding for the unplanned report
- **AND** the core counts only a verdict bound to the exact reviewed site, and author preparation carries no independent verdict

#### Scenario: Review binds the delivered bytes

- **WHEN** an author revises a frozen candidate after fidelity or design review
- **THEN** review of the prior digest remains attached to that digest
- **AND** the new candidate carries its own evidence and review state, with readiness determined by the applicable existing rule

#### Scenario: Retained runs reopen under their own contracts

- **WHEN** an existing run is opened while the successor is supported
- **THEN** its pin, policy, limits, pages, counts and reviews remain bound to the version that admitted them
- **AND** a new run bound to the successor uses its explicit entry route and any interruption retains the closed or incomplete receipt for its actual attempt

### Evidence and ownership

The [design](design.md) accounts for each emitted or supported page family and puts automated checks at the runner/skill boundary. syzygy-jcgd.7 owns the exact successor requirement and scenario diff, including any currently pending approved change protected before that freeze. syzygy-jcgd.5/.6 own topology and skill, syzygy-jcgd.8 owns the scoped core trim, and syzygy-jcgd.9 owns the real small and mid-size pilot. The actual old small-run site's bytes and a cold reader's assessment of any successor remain Unknown. [VIS-2 and VIS-4](../../../.syzygy/governance/doctrine/vision.md#non-negotiable-rules) [SEC-5](../../../.syzygy/governance/doctrine/security.md#non-negotiable-rules)
