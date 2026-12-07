# Design: Dossier CLI commands and flags, Pole disagreement callouts, and R1 planted-drift scoring

## Invariants

1. **Published lexical rules (`derive-rules.ts`, `doc-commands-recognize.ts`):**
   - `DOC_COMMAND_FLAG` (`doc-command-flag` v1) lives outside `DERIVE_RULES` so path-only structure records keep their bytes.
   - Markdown code contexts are read exclusively through PWB-REQ-006 `recognizeCodeContexts`; malformed Markdown returns `{ ok: false, parseFault }`.
   - Code harvesting runs over offset-preserving comment/string-blanked source across closed languages (`javascript`, `python`, `go`, `rust`); unterminated literals/comments fail closed (`unterminated`), Python formatted f-strings are rejected as non-literal, and non-vendored programming-language files outside the closed set (excluding `ENTRY_POINT.notCode`) are counted in `unsupportedCodeFiles`.
2. **Bidirectional VIS-2 completeness and SEC-5 boundary (`doc-commands.ts`, `doc-references.ts`):**
   - Documented entries without a stated default resolve (`resolves`), never `agrees`.
   - `document-only` requires `codeComplete === true` (zero secret-left-out, unknown, SEC-5-filtered, or unsupported-language code files); `code-only` requires `docsComplete === true`; unstated or conflicting code defaults stay Unknown (`code-default-not-stated`, `ambiguous-code-default`).
   - `refusedValue` screens every harvested name, value, and quote on both sides; any filtered code item fails `codeComplete` closed.
   - Independent reachability (A-384): `recognizeDocCommandsAndFlags`, `recognizeCodeCommandsAndFlags`, `reconcileDocCommandsAndFlags`, and `deriveDocCommandsAndFlags` run directly without the renderer; `deriveDocsAndCode` reads no extra code files unless `commandsAndFlags: true` is set.
3. **Pole callouts and additive R1 scoring (`dossier-pole-disagreements.ts`, `dossier-site.ts`, `benchmark-planted-drift.ts`):**
   - `pole-disagreements` v1 ranks matching `disagrees` rows exact-path (3) > top-level unit (2) > glossary overlap (1), caps at 8 with remainder disclosed, escapes all HTML, emits zero `<script>` and zero `<details>`, and emits empty markup and zero extra CSS when 0 rows match.
   - `PLANTED_DRIFT_FIXTURE` and `scorePlantedDrift` live in a new non-frozen module, preserving all 46 parts across all 5 frozen protocol manifests and `synthetic-shapes.testkit.ts` byte-for-byte.
   - Rule-6 mutation evidence (`docs/evidence/syzygy-5dhm-121/doc-commands-mutants-2026-12-07.json`) records 58/58 mutants killed across `recognizer` (25/25), `reconciler` (13/13), `page` (6/6), `pole-callout` (7/7), and `benchmark-scorer` (7/7) at implementation commit `e5ce3361e831b84b78705595b9cb9e3a03c655b4`.
