# Semantic Delta — Dossier changed-block fidelity packets (REQ-polaris-generation-035 v2.117)

## Summary

[Inferred] Extends `REQ-polaris-generation-035` (from v2.113 unchanged-packet stop) with pursuit 2026-11-21b move R5 slice 2 (`syzygy-5dhm.32`): after round 1, fidelity review packets carry only new, changed, or previously open-finding claim blocks, open or covering-block-changed inventory entries, re-screened previous open findings, and their cited spans (`polaris-dossier-fidelity-packet/2`), while unchanged previously supported rows carry forward by canonical content digest (`polaris-dossier-local-fidelity-verdict-v3`) verified fail-closed against frozen prior disk artifacts (with monotonic prior-verdict corruption fallback to `prior-verdict-unavailable`, full fallback `inventory-changed` whenever the inventory revision advances, expanded block wrapper-context digests with per-span pre-hashing, and preserved v28+ `notApplicable` pillar support). Every third fidelity round (`round % 3 === 0`) and explicit `--full-packet` force a full re-review, third-round full reviews report a drift figure over unchanged carried blocks, `render.ts` discloses carried rows and drift on `review.html`, and R5 S1 unchanged-packet stop, SEC-5 verdict screening, round 1 packet bytes, and provider-mode golden bytes are preserved unchanged.

## Composition

[Observed] The version-chain predecessor is `openspec/changes/dossier-doc-config-defaults/proposed/polaris-generation/spec.md` (version 2.116, row A-434, commit `023e54b702cbd08ceea2efa06a31e8e8fa731ee9`, tag `polaris-dossier-doc-config-defaults-v2.116`). The predecessor text of REQ-polaris-generation-035 is in `openspec/changes/dossier-unchanged-packet-stop/proposed/polaris-generation/spec.md` (version 2.113, row A-430, commit `0c31ef79cfe83b40c7d2fba460371e09da549722`, tag `polaris-dossier-unchanged-packet-stop-v2.113`; sha256 `1382afb560fc3c0cf4226755c201747f899dbd2aa9ad6734c06aef494d3e805c`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-035 (`openspec/changes/dossier-changed-block-fidelity/proposed/polaris-generation/spec.md`, sha256 `015d20fc23ac0eea225c03088fa2107c7613373f771c38c498c35f2805115150`) replaces REQ-polaris-generation-035, composed after version 2.116. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is REQ-polaris-generation-035's warrant union, byte for byte.

## Carried unchanged

[Observed] Of the predecessor REQ-polaris-generation-035's 382 lines and 52 scenarios, all predecessor requirement lines and all 52 scenarios are carried unchanged and in order; 1 normative paragraph, 5 scenarios, and 1 `Case, oracle and falsifier` line are inserted (`52 -> 57` in REQ-polaris-generation-035, `1005 -> 1010` total effective scenarios across 41 requirements).

## Added

[Observed] 1 paragraph, 5 scenarios, and 1 `Case, oracle and falsifier` line are inserted:
- "Changed-block fidelity packet after round one carries unchanged supported blocks by digest"
- "A one-character block mutation forces re-review and forbids carrying"
- "Every third fidelity round and an explicit full-packet request force a full re-review"
- "Fail-closed validation refuses forged, mismatched or ineligible carried rows"
- "Tampered base inputs retire a changed-blocks verdict and SEC-5 screening holds over carried rows"

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Observed] Adds `packages/polaris-dossier/src/fidelity-delta.ts`, `fidelity-delta.test.ts` (unit), and `fidelity-delta-flow.test.ts` (integration, registered in `vitest.tiers.ts`), and updates `draft-schema.ts`, `pillar-review.ts`, `review-model.ts`, `review-packet.ts`, `review-verdict.ts`, `review.ts`, `session-handover.ts`, `cli.ts`, `render.ts`, `full-run.testkit.ts`, `cli.test.ts`, `cli-table.test.ts`, `unchanged-packet-flow.test.ts`, and `waiting-sessions.test.ts`. Round 1 fidelity packet bytes, all 5 frozen protocol manifests, and every provider-mode golden byte (`dossier-render-provider-golden.test.ts`) are unchanged.
