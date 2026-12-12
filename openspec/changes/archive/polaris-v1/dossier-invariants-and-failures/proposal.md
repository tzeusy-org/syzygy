# Proposal: Dossier invariants and failure strings per unit (REQ-polaris-generation-034 v2.115)

## Motivation

R23 slice 1 (`syzygy-5dhm.116`, version 2.62, `dossier-cliffs`) harvested named limit constants and configuration defaults per unit into `reference/cliffs.html`. Move R23 (`syzygy-5dhm.106`) also calls for two further deterministic operating-envelope harvests over admitted source files: (1) invariants (assertion calls per language from closed, versioned call-name lists) and (2) failure surface (plain string literals passed directly to error-returning, panic and error/warn log calls, plus error-code enums).

## Proposed change

1. **Pure lexical recognizers (`assertion-call` v1 and `failure-string` v1):** Add closed, versioned per-language call-name lists (`ASSERTION_CALL`, `FAILURE_STRING`) across 9 languages (`python`, `javascript`, `go`, `java`, `c`, `rust`, `kotlin`, `swift`, `csharp`), including the explicit `*assert*` project-macro rule on C/C++ alone, offset-preserving lexical scanning, and error-code enum member extraction. Unlisted calls, comments, strings, non-error logs, interpolated/formatted strings, declarations and non-error enums yield nothing.
2. **Tree-level derivation (`deriveInvariantsAndFailures`, independently reachable via `@syzygy/polaris-dossier/invariants-and-failures`):** Apply the exact SEC-5 fail-closed disposition order of `deriveLimits` (secret paths unnamed before branching on language, vendored/generated set apart, batched 1 MiB reads, whole-body screening and per-row value/secret checks on `quote`, `call` and `message`), explicit `unsupportedLanguages` Unknown reporting (`no-language-call-list`), and three-state VIS-2 `harvestStatus` (`observed` / `none-found` / `unknown`).
3. **Render integration on v31+ dossiers:** Derive `invariantsAndFailures` in `renderRun` for v31+ (`v31`, `v32`) drafts, render `<section id="invariants-and-failures">` inside `reference/cliffs.html` (with `#basis-envelope-units` outside `<details>`, zero `<script>`, no new standalone page) and publish `invariantsAndFailures` in `machine.json`. Pre-v31 renders, brief/schema files and provider mode stay byte-identical.
