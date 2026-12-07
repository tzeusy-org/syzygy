# Design: Dossier R9 Pole strips, dated rationale cards, and derived-row citations

## Invariants

1. **Exact deterministic overlap (`pole-test-strip` v1):**
   - `stripTokens(text)`: NFKC → camelCase/acronym split → lowercase → split on `[^\p{L}\p{N}]+` → non-empty deduplicated set.
   - Match iff some surface form of a non-Unknown glossary term linked on the Pole page has a non-empty token set `F ⊆ stripTokens(test.name)`.
   - Order: `overlapScore` desc, `path` asc, `line` asc, `name` asc, `id` asc. Cap: 8.
2. **Dated rationale extraction (`changelog-rationale` v1):**
   - Only admitted listed dated version headings (`date !== null`) produce cards; refused or over-budget headings are skipped.
   - Body lines outside Markdown fences matching explicit reason prefix or causal rationale cue pass `refusedValue` (SEC-5 fail-closed), counting refused rationale lines separately in `rationaleValuesLeftOut` (never inflating heading `valuesLeftOut`).
   - IDs `_rationale-1..N` in file-path then file-line order, cap 200.
3. **Derived-row citation verification:**
   - Dedicated `v32` schema transformer (`polaris-dossier-local-draft-v32`) adds optional `derivedRow` matching `/^_(?:test-name|marker|release|rationale)-[1-9][0-9]*$/u` on `citation`, keeping `v2`–`v31` and `local-inventory-v1`/`v2` byte-identical.
   - `check` derives `roughEdges` / `changelogTimeline` lazily only when a v32 draft cites `_marker-*` / `_release-*` / `_rationale-*`, so drafts without `derivedRow` incur zero extra reads.
   - Missing row, Unknown table, or path/line mismatch emits `derived-row-citation` without echoing untrusted citation paths (SEC-5).
4. **Safety & backward compatibility:**
   - No `<script>`, all dynamic text escaped, no fragment target inside `<details>`, page-scoped CSS only, provider golden byte-identical.
