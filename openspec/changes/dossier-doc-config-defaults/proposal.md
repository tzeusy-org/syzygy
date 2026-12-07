# Proposal: Dossier configuration keys and defaults reconciliation (REQ-polaris-generation-034 v2.116)

## Motivation

R24 slice 1 (`syzygy-5dhm.119`, version 2.48, `dossier-docs-and-code`) resolved documented paths and inline-code identifiers against the pinned tree into `resolves`, `document-only` and `unknown`, leaving stated-value comparison and undocumented code keys for slice 2. Move R24 (`syzygy-5dhm.107`) requires reconciling configuration keys and stated defaults in both directions so mismatches surface honestly with both lines (`disagrees`), matching literals report `agrees`, undocumented code/config keys report `code-only`, and no disagreement can be hidden by the author.

## Proposed change

1. **Pure lexical recognizer and canonical literal comparator (`doc-default` v1, `doc-config-recognize.ts`):** Read Markdown code contexts through the PWB-REQ-006 recognizer `recognizeCodeContexts`, extract documented configuration keys and stated defaults from pipe tables and explicit inline default cues outside fences, publish all 14 expressions in `DOC_CONFIG_PATTERNS`, collect non-fenced `mentionedKeys`, and compare literal values canonically without evaluating arithmetic expressions.
2. **Bidirectional reconciler and standalone driver (`doc-config.ts`, A-384):** Reconcile document readings against `LimitsAndDefaults` (`limit-default` v1) under unchanged SEC-5 fail-closed screening and VIS-2 completeness guards (`codeComplete` / `docsComplete`), classifying rows into `disagrees` (ordered first, carrying both lines), `agrees`, `document-only`, `code-only`, and `unknown`, and attaching `configurationDefaults` to `docsAndCode` with zero extra blob reads.
3. **Render integration (`render.ts`, `dossier-docs-and-code.ts`):** Render all five classes and Unknown on `reference/docs-and-code.html` with dual basis notes outside `<details>`, `<h2>Disagrees</h2>` first showing both HTML-escaped lines, zero `<script>`, and `configurationDefaults` in `machine.json`. Because derivation runs solely over admitted Git blobs at render time with no draft-layer suppression field, no disagreement can be hidden by the author.
