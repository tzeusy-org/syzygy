# Design: Dossier invariants and failure strings per unit

## Invariants

1. **Closed, versioned per-language rules (`derive-rules.ts`):**
   - `ASSERTION_CALL` (`assertion-call` v1) and `FAILURE_STRING` (`failure-string` v1) live outside `DERIVE_RULES` so path-only structure records keep their bytes.
   - Any call name outside its language's closed list (and outside `*assert*` on C/C++) yields nothing.
   - Offset-preserving lexical scanners blank comments and string interiors before matching (reusing `test-names-lexer.ts` for Python/JS/TS/Go/Java/C and dedicated scanners for Rust lifetimes/raw strings/nested comments, Kotlin nested comments/raw/interpolated strings, Swift nested comments, and C# verbatim/interpolated strings); unterminated syntax yields `unparsed` (`unterminated`).
2. **SEC-5 fail-closed boundary (`invariants-and-failures.ts`):**
   - Secret paths and directory prefixes are counted in `secretPathsLeftOut` and named nowhere before branching on supported vs unsupported languages.
   - Vendored and generated paths are counted in `setApart` unread.
   - Every emitted `quote`, `call` and `message` passes `refusedValue` (length 1..256, no control chars or lone surrogates, `screen.screenBody(value) !== 'secret-detector-match'`).
3. **VIS-2 explicit coverage and Unknowns:**
   - Recognized programming languages without a call-name list (Ruby, PHP, Zig, Lua, Elixir, Haskell, Shell, etc.) are counted in `unsupportedLanguages` as Unknown (`no-language-call-list`) and never read.
   - `harvestStatus` reports `observed` when rows > 0, `none-found` only when >= 1 supported file was read with zero unread/unknown/secret/unsupported/refused gaps, and `unknown` otherwise.
4. **Independent reachability (A-384) and byte preservation:**
   - `@syzygy/polaris-dossier/invariants-and-failures` exports both pure recognizers and `deriveInvariantsAndFailures` directly.
   - No new automatic standalone page is added; v31+ renders extend `reference/cliffs.html` (`#invariants-and-failures`, `#basis-envelope-units` outside `<details>`, zero `<script>`, HTML-escaped text) and `machine.json` (`invariantsAndFailures`), leaving pre-v31 renders, brief/schema files and provider mode byte-identical.
   - Rule-6 mutation evidence (`docs/evidence/syzygy-5dhm-117/invariants-and-failures-mutants-2026-12-07.json`) records 69/69 mutants killed across `recognizer`, `member`, `page`, and `site`.
