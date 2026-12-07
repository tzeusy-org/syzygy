# Proposal: Dossier R9 Pole strips, dated rationale cards, and derived-row citations (REQ-polaris-generation-034 v2.111)

## Motivation

R9 slices 1–3 (`syzygy-5dhm.45`, `.46`, `.47`) derived three verified tables from the pinned repository tree: declared test names (`testNames`), rough-edge markers (`roughEdges`), and release timeline entries (`changelogTimeline`). Until now, those tables lived only on standalone reference pages and could not be surfaced beside a Pole's narrative or cited by derived row identity in the authoring draft.

## Proposed change

1. **Pole `"What the tests pin down"` strip (`pole-test-strip` v1):** Deterministically select up to 8 listed declared test names whose token set contains every token of at least one surface form of a glossary term linked on that Pole page, linking each test to its verified source file + line (or its test-names row).
2. **Dated `"How it got here"` rationale cards (`changelog-rationale` v1):** Extract dated reason lines from admitted changelog entries (SEC-5 fail-closed, Observed) and render them as dated cards on `reference/timeline.html`.
3. **Brief v41 & `check` verification for derived-row citations:** Issue `polaris-dossier-local-draft-v32` adding optional `derivedRow` on citations (leaving `v2`–`v31` and `local-inventory-v1`/`v2` unchanged), document it in `polaris-dossier-brief-v41`, and verify in `syzygy dossier check` that every cited `derivedRow` resolves to an existing listed row at the exact cited `path` and `line` without echoing untrusted paths.
