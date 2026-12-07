# Version 2.116 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. This file states what changes against version 2.115 and against the predecessor text of REQ-polaris-generation-034 (`NORMATIVE-CHANGE-WORKFLOW.md`).

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). Three normative paragraphs and four scenarios are added after the version 2.115 invariants and failure strings additions:
1. Pure lexical recognizer and canonical literal comparator `doc-default` version 1 (`DOC_DEFAULT`, `doc-config-recognize.ts`) reading Markdown pipe tables and explicit inline default cues outside fences via `recognizeCodeContexts`, publishing all 14 expressions in `DOC_CONFIG_PATTERNS`, collecting non-fenced `mentionedKeys`, and comparing literals canonically without evaluating arithmetic expressions or guessing across incompatible types.
2. Pure bidirectional reconciler `reconcileDocConfigDefaults` and independently reachable driver `deriveDocConfigDefaults` (`doc-config.ts`, A-384), attached as `configurationDefaults` on `DocsAndCode` (`doc-references.ts`) with zero extra blob reads, producing `disagrees` (Observed, both lines, ordered first), `agrees` (Observed, both lines), `document-only` (Observed when `codeComplete`), `code-only` (Observed when `docsComplete`), and `unknown` (VIS-2) under unchanged SEC-5 fail-closed screening.
3. Render integration (`render.ts`, `dossier-docs-and-code.ts`, `local-render.ts`, `live.ts`) computing `limitsAndDefaults` before `renderBodyMembers`, rendering all five classes and Unknown on `reference/docs-and-code.html` with dual basis notes outside `<details>`, `<h2>Disagrees</h2>` first with both HTML-escaped lines, zero `<script>`, and `configurationDefaults` in `machine.json` — unhideable by the author while leaving provider-mode golden bytes unchanged.

## Composition

[Observed] The version-chain predecessor and the predecessor text of REQ-polaris-generation-034 are both in `openspec/changes/dossier-invariants-and-failures/proposed/polaris-generation/spec.md` (version 2.115, row A-433, commit `bf8d7a282c75d6ff65551c49c6c97245c64b17a5`, tag `polaris-dossier-invariants-and-failures-v2.115`; sha256 `d4380b7e113ea4fa7bc28b317f060db9f1511677b28a8d0bb7d307b6b809f8a1`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-doc-config-defaults/proposed/polaris-generation/spec.md`, sha256 `e7cc8bd4d647a332945fd2784b0570bbf0aac00cee80d49323b95c5a33ba0589`) replaces REQ-polaris-generation-034, composed after version 2.115. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is REQ-polaris-generation-034's warrant union, byte for byte.

## Carried unchanged

[Observed] Of the predecessor REQ-polaris-generation-034's 4490 lines and 635 scenarios, all predecessor requirement lines and all 635 scenarios are carried unchanged and in order; 3 normative paragraphs and 4 scenarios (31 net lines) are inserted (`635 -> 639` in REQ-polaris-generation-034, `1001 -> 1005` total effective scenarios across 41 requirements).

## Added

[Observed] 3 normative paragraphs and 4 scenarios are inserted:
- "Documented configuration defaults reconcile in both directions into disagrees, agrees, document-only and code-only"
- "Non-literal values, unevaluated expressions, incompatible types, conflicting defaults and unread files stay Unknown"
- "Secret-bearing defaults, denied paths and active content fail closed without leaking"
- "Docs-and-code page renders disagreements with both lines unhideable by the author while keeping provider mode unchanged"

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Observed] Adds `packages/polaris-dossier/src/doc-config-recognize.ts`, `doc-config.ts`, their unit tests, and `docs/evidence/syzygy-5dhm-120/` (rule-6 mutation harness and commit-bound 44/44 mutant record at `734c079b2`); updates `derive-rules.ts`, `doc-references.ts`, `render.ts`, `cli.test.ts`, `render.test.ts`, `state-figures.test.ts`, `running-example.test.ts`, `packages/polaris-generation-core/src/local-render.ts` & `live.ts`, and `apps/three-surface-poc/src/polaris-generation/dossier-docs-and-code.ts` & `.test.ts`. `limits*.ts`, all 5 frozen protocol manifests, and every provider-mode golden byte (`dossier-render-provider-golden.test.ts`) are unchanged.
