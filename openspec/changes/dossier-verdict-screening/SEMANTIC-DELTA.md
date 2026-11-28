# Version 2.63 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. No adoption is claimed; this file states exactly what changes so the change is reviewable as a delta (`NORMATIVE-CHANGE-WORKFLOW.md`).

## Composition

[Observed] The effective REQ-polaris-generation-035 is the MODIFIED text in `openspec/changes/dossier-coverage-hold/proposed/polaris-generation/spec.md` (coverage hold version 2.28, row A-305; that file's SHA-256 is `aa65f8050d9fc2ea1b2757241403291d97ac18f3a9ec65ca45dabbcc5addd24d`, the digest `scripts/check_spec_reconciliation.py` binds as its reviewed subject). Over the 465 remote refs carrying `scripts/check_spec_reconciliation.py` on 2026-11-29, the only overlays replacing 035 are run-tree read bounds 2.18, coverage hold 2.28 and URL declared source 2.1, each older than 2.28 in the composition.

[Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-035 replaces that text. Its ID, Source line, Scope line, requirement name and warrants block are unchanged, and its Form block gains one line, so its dependency union is the predecessor's 035 warrants. The requirement goes from 46 to 50 scenarios; no other requirement changes.

## Carried unchanged

[Observed] Over the two requirement blocks, all 234 non-empty predecessor lines are carried in order, byte for byte, and 18 non-empty lines are added (234 + 18 = 252). The proposed file is built by `verdict_screening_build_spec.py`, which asserts the predecessor's digest and the ordered carry.

## Added

1. One paragraph, after the paragraph beginning "Since version 2.28 the fidelity review waits until every listed inventory entry has an outcome": the verdict screen (the text is in `proposed/polaris-generation/spec.md`).
2. Four scenarios, after the predecessor's last scenario ("The bounded supervisor notice preserves the repair") and before `Form: lifecycle transition.`: "Secret-shaped verdict text is never frozen or sent", "Screening that cannot decide keeps the check record whole", "Verdict screen not loaded", "Clean verdict frozen as written".
3. One line after the "**Case, oracle and falsifier (coverage hold):**" line: "**Case, oracle and falsifier (verdict screening):**", naming the fixture, its literal oracle and what falsifies it (CC-SPEC-4).

## Displaced

None. No sentence of the predecessor is removed or reworded. [Inferred] Before this version 035 validated a verdict's schema, packet digest, completeness, quotations and readiness; this version adds a screen to that validation and states what is frozen when it fails.
