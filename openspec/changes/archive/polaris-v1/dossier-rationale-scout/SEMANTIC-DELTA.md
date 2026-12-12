# Semantic Delta — Dossier rationale scout (REQ-polaris-generation-035 v2.120)

## Summary

[Inferred] Extends `REQ-polaris-generation-035` (from v2.119 fast mode) with pursuit 2026-11-21b move R9 slice 5 (`syzygy-5dhm.49`, closing move R9 `syzygy-5dhm.9`): adds an independent rationale scout session role (`role: "scout"` on `session-prompt` and `launch-form`, plus `scout-brief` and `scout-check`) emitting a literal, deterministic, author-bounded packet (`scout-packet.json`, `polaris-dossier-rationale-scout-packet/1`) over Syzygy's five screened derived tables with counts-only withheld reporting and zero denied/secret/unconsented/draft leakage, always carrying SEC-3's non-execution rule; validates candidates against the closed schema `polaris-dossier-rationale-scout-v1` fail-closed under `RUN_TREE_BOUNDS.scout` (`followLink: false`), unchanged SEC-5 secret screening over every string and key at any depth (`WITHHELD_SCOUT_BYTES` on match), full citation/derived-row/lead-in-quotation verification against the pinned Git object store, and refusal of every uncited, excluded, secret-flagged or out-of-range candidate; requires launch-form recording and non-fast run verification before `scoutOfRecord` counts; surfaces verified candidates as `rationaleScoutInput` (`polaris-dossier-rationale-scout-author-input/1`, quoted-data notice) on the author's `check` report only (never in stored check records); refuses all scout commands on v2.119 fast-mode runs (`stage: "fast-mode"`); and keeps standard non-scout runs, all 5 frozen protocol manifests, and provider-mode golden bytes (`dossier-render-provider-golden.test.ts`) byte-identical.

## Composition

[Observed] Both the version-chain predecessor and the predecessor text of `REQ-polaris-generation-035` are `openspec/changes/dossier-fast-mode/proposed/polaris-generation/spec.md` (version 2.119, row A-439, commit `b110776eea4c15f8a4ab9e445ba0c59fbd4b9378`, tag `polaris-dossier-fast-mode-v2.119`; sha256 `58661e5666428ddf7917840879cb5026ed226e079ed65d10cbc8a22a3068a7b3`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-035 (`openspec/changes/dossier-rationale-scout/proposed/polaris-generation/spec.md`, sha256 `89eb7f66e452752763ff39bc10eb15c10d50e1fe5ad9087eb0cbab69a1e9e788`) replaces REQ-polaris-generation-035, composed after version 2.119. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is REQ-polaris-generation-035's warrant union, byte for byte.

## Carried unchanged

[Observed] Of the predecessor REQ-polaris-generation-035's 442 lines and 62 scenarios, all predecessor requirement lines and all 62 scenarios are carried unchanged and in order; 1 normative paragraph, 5 scenarios, and 1 `Case, oracle and falsifier` line are inserted (`62 -> 67` in REQ-polaris-generation-035, `1019 -> 1024` total effective scenarios across 41 requirements).

## Added

[Observed] 1 paragraph, 5 scenarios, and 1 `Case, oracle and falsifier` line are inserted:
- "Scout session handover emits a literal, deterministic, author-bounded packet with SEC-3 only"
- "Scout-check refuses uncited candidates and invalid, excluded or mismatched citations fail-closed"
- "SEC-5 secret screening and bounded non-symlink reads fail closed on scout candidates"
- "Passing cited candidates require launch-form before scoutOfRecord counts and surface to the author report only"
- "Fast-mode runs refuse rationale scout commands and standard/provider outputs stay unchanged"

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Observed] Adds `packages/polaris-dossier/src/rationale-scout.ts`, `packages/polaris-dossier/src/rationale-scout.test.ts` (unit), and `packages/polaris-dossier/src/rationale-scout-flow.test.ts` (integration, registered in `vitest.tiers.ts`), and updates `packages/polaris-dossier/src/session-handover.ts`, `cli.ts`, `check-model.ts`, `check.ts`, `state-directory.ts`, `run-tree-read.ts`, `execution-rule.ts`, `launch-statements.ts`, `credential-probe.ts`, `cli-table.test.ts`, `cli.test.ts`, `agent-texts.test.ts`, and `.claude/skills/polaris-dossier/references/{legacy-authoring.md,session-roles.md}` and `.codex/skills/polaris-dossier/references/{legacy-authoring.md,session-roles.md}`. Standard non-scout runs, all 5 frozen protocol manifests, and every provider-mode golden byte (`dossier-render-provider-golden.test.ts`) are unchanged.
