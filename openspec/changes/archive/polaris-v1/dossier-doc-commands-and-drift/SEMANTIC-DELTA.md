# Version 2.118 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. This file states what changes against version 2.117 (version chain) and against version 2.116 (predecessor text of REQ-polaris-generation-034) (`NORMATIVE-CHANGE-WORKFLOW.md`).

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). Three normative paragraphs and four scenarios are added after the version 2.116 configuration keys and defaults additions:
1. Pure lexical CLI command and flag recognizer (`doc-command-flag` v1, `DOC_COMMAND_FLAG`, `doc-commands-recognize.ts`) reading Markdown pipe tables, inline cues, and code spans outside fences via `recognizeCodeContexts` and harvesting observed CLI definitions across closed languages (`javascript`, `python`, `go`, `rust`) after offset-preserving comment/string blanking, publishing all 20 expressions in `DOC_COMMAND_PATTERNS`.
2. Pure bidirectional reconciler `reconcileDocCommandsAndFlags` and independently reachable driver `deriveDocCommandsAndFlags` (`doc-commands.ts`, A-384), wired into `deriveDocsAndCode` (`commandsAndFlags: true`) and `render.ts`, classifying rows into `disagrees` (Observed, ordered first with both lines), `agrees` (Observed), `resolves` (Observed, existence only), `document-only` (Observed when `codeComplete` with zero unsupported-language code files), `code-only` (Observed when `docsComplete`), and `unknown` (VIS-2) under unchanged SEC-5 fail-closed screening.
3. Rendering of all six command/flag classes on `reference/docs-and-code.html` and `machine.json` (`dossier-docs-and-code.ts`), non-suppressible Pole disagreement callouts (`pole-disagreements` v1, `dossier-pole-disagreements.ts`, `dossier-site.ts`), and additive synthetic planted-drift fixture `PLANTED_DRIFT_FIXTURE` + pure R1 scorer `scorePlantedDrift` / `runPlantedDriftBenchmark` (`polaris-benchmark-planted-drift/1`, `benchmark-planted-drift.ts`) outside all five frozen protocol manifests.

## Composition

[Observed] The version-chain predecessor is `openspec/changes/dossier-changed-block-fidelity/proposed/polaris-generation/spec.md` (version 2.117, row A-437, commit `80fc82ca2b60ab1e15c83a187a6e1320cf166de8`, tag `polaris-dossier-changed-block-fidelity-v2.117`; sha256 `015d20fc23ac0eea225c03088fa2107c7613373f771c38c498c35f2805115150`, modifying `REQ-polaris-generation-035`). The predecessor text of `REQ-polaris-generation-034` is in `openspec/changes/dossier-doc-config-defaults/proposed/polaris-generation/spec.md` (version 2.116, row A-434, commit `023e54b702cbd08ceea2efa06a31e8e8fa731ee9`, tag `polaris-dossier-doc-config-defaults-v2.116`; sha256 `e7cc8bd4d647a332945fd2784b0570bbf0aac00cee80d49323b95c5a33ba0589`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-doc-commands-and-drift/proposed/polaris-generation/spec.md`, sha256 `6da398e847c2c0f1e8892a612cf22a5cdb4b52e8b429c0ba615accf430d7aaa1`) replaces REQ-polaris-generation-034, composed after version 2.117. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is REQ-polaris-generation-034's warrant union, byte for byte.

## Carried unchanged

[Observed] Of the predecessor REQ-polaris-generation-034's 4521 lines and 639 scenarios, all predecessor requirement lines and all 639 scenarios are carried unchanged and in order; 3 normative paragraphs and 4 scenarios (30 net lines) are inserted (`639 -> 643` in REQ-polaris-generation-034, `1010 -> 1014` total effective scenarios across 41 requirements).

## Added

[Observed] 3 normative paragraphs and 4 scenarios are inserted:
- "Documented CLI commands and flags reconcile in both directions into disagrees, agrees, resolves, document-only and code-only"
- "Unsupported code languages, unread files, unstated or conflicting code defaults and SEC-5 secret matches stay Unknown or fail closed"
- "Pole pages surface covering disagreements as non-suppressible callouts while non-disagreement Poles and provider mode keep their bytes"
- "Synthetic planted-drift fixture scores found over total planted rows with precision standing without modifying any frozen protocol manifest"

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Observed] Adds `packages/polaris-dossier/src/doc-commands-recognize.ts`, `doc-commands.ts`, `benchmark-planted-drift.ts`, `apps/three-surface-poc/src/polaris-generation/dossier-pole-disagreements.ts`, their unit tests, and `docs/evidence/syzygy-5dhm-121/` (rule-6 mutation harness and commit-bound 58/58 mutant record at `e5ce3361e`); updates `derive-rules.ts`, `doc-references.ts`, `render.ts`, `cli.test.ts`, `render.test.ts`, `state-figures.test.ts`, `running-example.test.ts`, `packages/polaris-generation-core/src/local-render.ts` & `live.ts`, `apps/three-surface-poc/src/polaris-generation/dossier-docs-and-code.ts` & `.test.ts`, and `dossier-site.ts`. All 46 parts across all 5 frozen protocol manifests, `synthetic-shapes.testkit.ts`, and every provider-mode golden byte (`dossier-render-provider-golden.test.ts`) are unchanged.
