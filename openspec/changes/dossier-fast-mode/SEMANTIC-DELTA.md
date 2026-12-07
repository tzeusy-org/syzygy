# Semantic Delta — Dossier fast mode (REQ-polaris-generation-035 v2.119)

## Summary

[Inferred] Extends `REQ-polaris-generation-035` (from v2.117 changed-block fidelity packets) with pursuit 2026-11-21b move R5 slice 4 (`syzygy-5dhm.34`): adds an explicit `--fast` mode (`syzygy dossier init --fast`, `syzygy polaris --fast`, refused with `--attach`/`--stop`/`--resume`) that keeps every admission, consent, revision-pin, declared-source policy, D11 raw-read disclosure and SEC-5 secret-screening gate identical to a full run, records `fast: true` permanently in `run.json` and `brief.json` (with fail-closed validation and `reverifyPinnedRevision` mismatch refusal), runs only authoring, deterministic layers, `check` and `render` in `fastLoopTick`, refuses all inventory, review, waiting-session, supervisor-resume and `close` promotion paths fail-closed (`stage: "fast-mode"`, including `hasFastRenderedSite` defense-in-depth in `close` over `site/<n>/machine.json`), renders the exact accessible banner `Draft, not reviewed: no independent inventory, no fidelity or design review` with token-only CSS on 100% of emitted `.html` pages (verified post-render by `renderRun`) with zero `<script>`, and reports nothing reviewed in run sentence, `review.html`, `appendix.html`, `RenderReport` and `machine.json` (`fastMode`, `fastBanner`, `reviewTally`), while keeping non-fast runs, all 5 frozen protocol manifests, and provider-mode golden bytes (`dossier-render-provider-golden.test.ts`) byte-identical.

## Composition

[Observed] The version-chain predecessor is `openspec/changes/dossier-doc-commands-and-drift/proposed/polaris-generation/spec.md` (version 2.118, row A-438, commit `d25be6439f7c77268ccaefb19a36590a2ea7a884`, tag `polaris-dossier-doc-commands-and-drift-v2.118`). The predecessor text of REQ-polaris-generation-035 is in `openspec/changes/dossier-changed-block-fidelity/proposed/polaris-generation/spec.md` (version 2.117, row A-437, commit `80fc82ca2b60ab1e15c83a187a6e1320cf166de8`, tag `polaris-dossier-changed-block-fidelity-v2.117`; sha256 `015d20fc23ac0eea225c03088fa2107c7613373f771c38c498c35f2805115150`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-035 (`openspec/changes/dossier-fast-mode/proposed/polaris-generation/spec.md`, sha256 `58661e5666428ddf7917840879cb5026ed226e079ed65d10cbc8a22a3068a7b3`) replaces REQ-polaris-generation-035, composed after version 2.118. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is REQ-polaris-generation-035's warrant union, byte for byte.

## Carried unchanged

[Observed] Of the predecessor REQ-polaris-generation-035's 413 lines and 57 scenarios, all predecessor requirement lines and all 57 scenarios are carried unchanged and in order; 1 normative paragraph, 5 scenarios, and 1 `Case, oracle and falsifier` line are inserted (`57 -> 62` in REQ-polaris-generation-035, `1014 -> 1019` total effective scenarios across 41 requirements).

## Added

[Observed] 1 paragraph, 5 scenarios, and 1 `Case, oracle and falsifier` line are inserted:
- "Fast mode runs under unchanged screening and consent gates and records immutable fast state"
- "Every rendered HTML page of a fast run carries the exact unreviewed draft banner with zero scripts and honest nothing-reviewed tally"
- "Fast runs refuse inventory, review, waiting-session and close commands fail-closed with no promotion path"
- "Record tampering and faulty bannerless renderers fail closed"
- "Standard non-fast runs and provider-mode golden output remain byte-identical"

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Observed] Adds `packages/polaris-dossier/src/fast-mode.test.ts` (unit), `apps/three-surface-poc/src/polaris-generation/dossier-fast-mode.test.ts` (unit), and `packages/polaris-dossier/src/fast-mode-flow.test.ts` (integration, registered in `vitest.tiers.ts`), and updates `packages/polaris-generation-core/src/local-render.ts` and `live.ts`, `packages/polaris-dossier/src/run-record.ts`, `init.ts`, `brief.ts`, `reverify.ts`, `run-dir.ts`, `status.ts`, `check-model.ts`, `check.ts`, `inventory.ts`, `review.ts`, `session-handover.ts`, `waiting-sessions.ts`, `close.ts`, `render.ts`, `cli.ts`, `polaris.ts`, `agent-texts.test.ts`, `argv.test.ts`, `cli-table.test.ts`, and `apps/three-surface-poc/src/polaris-generation/dossier-render-local.ts` and `dossier-site.ts`. Standard non-fast runs, all 5 frozen protocol manifests, and every provider-mode golden byte (`dossier-render-provider-golden.test.ts`) are unchanged.
