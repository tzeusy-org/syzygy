# Version 2.111 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. This file states what changes against version 2.110 (`NORMATIVE-CHANGE-WORKFLOW.md`).

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). Three paragraphs and three scenarios are added after the question-kind coverage paragraphs of version 2.110:
1. Each Pole page (`poles/N.html`) in operator-agent mode renders a `"What the tests pin down"` strip (`pole-test-strip` v1) selecting listed declared test names by exact token-subset overlap with the Pole's linked glossary terms (NFKC, camelCase/acronym split, lowercase, non-alphanumeric split; ranked by `overlapScore` descending then `path`, `line`, `name`, `id` ascending; capped at 8 with remainder disclosed; each item linked to a rendered source leaf `sources/<slug>.html#L<line>` holding that numbered line, or `reference/test-names.html#test-name-<id>`).
2. `deriveChangelogTimeline` extracts dated `"How it got here"` rationale cards (`changelog-rationale` v1) from admitted listed dated changelog entries (`date !== null`) whose body lines match the explicit reason prefix or causal rationale cue (`/\b(?:(?:because|so that|in order to|due to|to prevent|to avoid)\b|(?:rationale|reason):\s*\S)/iu`), screened fail-closed under SEC-5 (`refusedValue`) with refused rationale lines counted separately in `rationaleValuesLeftOut` (leaving `valuesLeftOut` strictly for version headings), capped at 200 with IDs `_rationale-<n>`, and `reference/timeline.html` renders `#how-it-got-here` when non-empty or when rationale lines are refused.
3. Non-historical authoring brief `polaris-dossier-brief-v41` issues draft schema `polaris-dossier-local-draft-v32` (adding optional `derivedRow` on v32 citations while leaving schemas v2–v31, `polaris-dossier-brief-v35`–`v40`, and `local-inventory-v1`/`v2` byte-identical) and `syzygy dossier check` verifies exact file and line resolution (reporting `derived-row-citation` without echoing untrusted citation paths on any missing row, Unknown derived table, or mismatched path/line).

## Composition

[Observed] The predecessor is the MODIFIED text in `openspec/changes/dossier-question-kind-coverage/proposed/polaris-generation/spec.md` (dossier question-kind coverage version 2.110, row A-427, commit `4d7e9f7c8ee0aaebab4b2bb0fc886f0c2167e5a1`, tag `polaris-dossier-question-kind-coverage-v2.110`; sha256 `e871cf2433dd4a1df21dec1299ec9cb64bbbb0bfcb342470fdd1e55cebd49482`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-r9-pole-strips-rationale-cards/proposed/polaris-generation/spec.md`, sha256 `71c9504539e03cdd3fab2fe76eb33d1e7c17060a28984ac8596cde79ef7e2a2a`) replaces that text, composed after version 2.110. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.110's, byte for byte.

## Carried unchanged

[Observed] Of the predecessor requirement's 4435 lines, all requirement lines and all 628 predecessor scenarios are carried unchanged and in order; 3 normative paragraphs and 3 scenarios (25 net lines) are inserted (`628 -> 631` in REQ-polaris-generation-034, `986 -> 989` total).

## Added

[Observed] 3 paragraphs and 3 scenarios are inserted:
- "Pole renders What the tests pin down strip by exact glossary-term token overlap"
- "Timeline page renders dated How it got here rationale cards from changelog entries stating a reason"
- "Brief v41 lets the author cite a derived row and check verifies exact file and line resolution"

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Observed] Adds `packages/polaris-dossier/src/derived-row-citation.ts` and `apps/three-surface-poc/src/polaris-generation/dossier-pole-test-strip.ts` (plus their unit tests); extends `changelog-recognize.ts`, `changelog-timeline.ts`, `dossier-changelog-timeline.ts`, `dossier-test-names.ts`, `dossier-site.ts`, `pillars.ts`, `brief.ts`, `reverify.ts`, `draft-schema.ts`, `check-model.ts`, `check.ts`, and `local-render.ts`. Poles with zero overlapping tests, timelines with zero rationale cards, drafts without `derivedRow`, all 5 frozen protocol manifests, and every provider-mode golden byte are unchanged.
