# Dossier identity screening — version 2.57

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over code excerpts errata 2.56 (design D1).

## Why

- [Observed] The R93 code review of syzygy-3efd.93 found that a passing draft whose handle identities are token-shaped renders them: in page section and block ids, `data-claim-id`, the contents and name-index links, and `machine.json`. No secret screen ran over identities at check. AGENTS.md forbids letting a secret be rendered.
- [Observed] Bead syzygy-3efd.95 repairs it in code (row A-349): every identity of a submitted draft is screened, and a match fails check. Its review, R95 (`R95-CODE-REVIEW-RAW.md` under `docs/reviews/syzygy-3efd-95/` on `agent/syzygy-3efd.95` until that branch lands), asked for identities of every form to be screened, not only handle-shaped ones (finding 1), for `sessionId` to be screened (finding 2) and for a spec version stating the rule (finding 3); its notes 4 and 5 asked which rules screen a finding's `blockId` and `citationId`, and where the scrub of outputs may rewrite.
- [Observed] Version 2.56's finding-detail paragraph says `at`, `blockId`, `citationId` and the record's `sessionId` are not screened by it, and names syzygy-3efd.95 as the place they are. This version is that place.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034 ("Agent brief and mechanically checked draft"), with its complete text in `proposed/polaris-generation/spec.md`:

- the last sentence of the 2.56 finding-detail paragraph points to the new one (design D5);
- one paragraph after it states the identity screen: which members, which detectors, the finding, the scrub of outputs, the location and the finding's `blockId` and `citationId` (D2 to D4);
- one scenario is added, the sweep `view-level.test.ts` runs (D6).

REQ-034 goes from 350 to 351 scenarios.

## Non-goals

[Inferred] Left out:
- any brief, draft schema or code: each statement is what A-349's code does;
- screening strings at members that are not identities (prose, quotations' text, captions): the rules that show them already screen them where they show them;
- the hero's identity, which check refuses at stage `screen` before any finding; the paragraph now states that refusal, which no earlier version stated (R-IDSCR-SPEC-1 finding 1);
- a review verdict's `blockIds` and `spanIds`, which review-check records and this rule does not screen (syzygy-3efd.96).
