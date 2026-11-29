# Version 2.63 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. No adoption is claimed; this file states exactly what changes so the change is reviewable as a delta (`NORMATIVE-CHANGE-WORKFLOW.md`).

## Composition

[Observed] The effective REQ-polaris-generation-035 is the MODIFIED text in `openspec/changes/dossier-coverage-hold/proposed/polaris-generation/spec.md` (coverage hold version 2.28, row A-305; that file's SHA-256 is `aa65f8050d9fc2ea1b2757241403291d97ac18f3a9ec65ca45dabbcc5addd24d`, the digest `scripts/check_spec_reconciliation.py` binds as its reviewed subject). On 2026-11-29, of 472 `refs/remotes/origin/*` refs after a fetch, 471 carry `scripts/check_spec_reconciliation.py`; over those, the only module-level tuple matching the Python regex `^([A-Z0-9_]+)_REPLACES = \(([^)]*)\)` (multiline) whose body contains `"035"` is `COVHOLD_REPLACES` (coverage hold 2.28, 109 refs), besides this version's `VSCREEN_REPLACES` (this branch alone). Run-tree read bounds 2.18 and URL declared source 2.1 also replace 035 by their own wiring, and both are older than 2.28 in the composition.

[Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-035 replaces that text. Its ID, Source line, Scope line, requirement name and warrants block are unchanged, and its Form block gains one line, so its dependency union is the predecessor's 035 warrants. The requirement goes from 46 to 52 scenarios; no other requirement changes. The binding requires coverage hold 2.28 to be in force; the census composes this version after the REQ-034 chain (changelog timeline 2.61 on the current main) for ordering alone.

## Carried unchanged

[Observed] Over the two requirement blocks, all 234 non-empty predecessor lines are carried in order, byte for byte, and 28 non-empty lines are added (234 + 28 = 262). The proposed file is built by `verdict_screening_build_spec.py`, which asserts the predecessor's digest and the ordered carry.

## Added

1. One paragraph, after the paragraph beginning "Since version 2.28 the fidelity review waits until every listed inventory entry has an outcome": the verdict screen, the text screen of a verdict that is not one bounded JSON object, the problem order, the scrub forms (2.57's replacement rule without its location rule), the `await --submit --stdin` screen, the scope of the no-carry sentence, and the discharge of 2.57's `blockIds`/`spanIds` pointer (the text is in `proposed/polaris-generation/spec.md`).
2. Six scenarios, after the predecessor's last scenario ("The bounded supervisor notice preserves the repair") and before `Form: lifecycle transition.`: "Secret-shaped verdict text is never frozen or sent", "Screening that cannot decide keeps the check record whole", "A verdict that is not one bounded JSON object is screened as text", "A verdict passed on standard input is screened before Syzygy writes it", "Verdict screen not loaded", "Clean verdict frozen as written".
3. One line after the "**Case, oracle and falsifier (coverage hold):**" line: "**Case, oracle and falsifier (verdict screening):**", naming the fixture, its literal oracle and what falsifies it (CC-SPEC-4).

## Displaced

None. No sentence of the predecessor is removed or reworded. [Inferred] Before this version 035 validated a verdict's schema, packet digest, completeness, quotations and readiness; this version adds a screen to that validation and states what is frozen when it fails.
