# Design: Dossier configuration keys and defaults reconciliation

## Invariants

1. **Published lexical rules (`derive-rules.ts`, `doc-config-recognize.ts`):**
   - `DOC_DEFAULT` (`doc-default` v1) lives outside `DERIVE_RULES` so path-only structure records keep their bytes.
   - Markdown fences and inline code spans are read exclusively via the PWB-REQ-006 recognizer `recognizeCodeContexts` (AGENTS.md); malformed Markdown returns `{ ok: false, parseFault }`.
   - High-precision extraction requires either a pipe table with one key column and one default column or an explicit inline default cue paired on the same line with a preceding non-path key code span with no sentence break; prose phrases like `(default configuration)` yield nothing.
   - Arithmetic expressions are never evaluated: differing expressions or expression-vs-literal stay Unknown (`expression-not-evaluated`); differing types such as `30` vs `30s` or `1` vs `true` stay Unknown (`incompatible-value-types`).
2. **Bidirectional VIS-2 completeness and priority (`doc-config.ts`):**
   - `document-only` is Observed only when `codeComplete` holds (`code-not-fully-read` otherwise); `code-only` is Observed only when `docsComplete` holds (`docs-not-fully-read` otherwise).
   - Multiple code/config definitions for the same key must agree on one comparable literal value; conflicting or non-literal definitions stay Unknown (`ambiguous-code-default`).
   - Rows sort with `disagrees` first (before `code-only`, `document-only`, `unknown`, `agrees`), capped at 2,000 rows so `agrees` can never crowd out a disagreement.
3. **SEC-5 fail-closed boundary and anti-hiding (`doc-references.ts`, `render.ts`, `dossier-docs-and-code.ts`):**
   - Document reads reuse `doc-references.ts`'s already-read admitted bodies (zero extra blob reads) and `limitsAndDefaults` from `renderLimits`; defensive `refusedValue` screening withholds any secret-matching or out-of-bounds key, value, or quote.
   - Member naming (`configurationDefaults`, `doc-default`, `_docdef-*`) preserves the private-repository secret-path sweep.
   - No draft field can suppress or alter `configurationDefaults`, so author edits cannot hide disagreements.
   - Independent reachability (A-384): `recognizeDocConfigDefaults`, `reconcileDocConfigDefaults`, and `deriveDocConfigDefaults` work directly without the renderer.
   - Rule-6 mutation evidence (`docs/evidence/syzygy-5dhm-120/doc-config-mutants-2026-12-07.json`) records 44/44 mutants killed across `recognizer` (27/27), `reconciler` (10/10), and `page` (7/7) at implementation commit `734c079b2f5b4d041f54a38875f13b200c52234d`.
