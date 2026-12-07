# Version 2.115 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. This file states what changes against version 2.114 and against the predecessor text of REQ-polaris-generation-034 (`NORMATIVE-CHANGE-WORKFLOW.md`).

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). Three normative paragraphs and four scenarios are added after the version 2.111 R9 Pole strips, dated rationale cards, and derived-row citations additions:
1. Pure lexical recognizer `assertion-call` version 1 (`ASSERTION_CALL`) across nine supported languages (`python`, `javascript`, `go`, `java`, `c`, `rust`, `kotlin`, `swift`, `csharp`) matching closed, versioned per-language assertion call/keyword/member/macro lists plus the explicit closed `*assert*` project-macro rule on C/C++ alone (excluding `#define` including backslash-continued macros, function/pointer declarations, comments, strings and unlisted call names).
2. Pure lexical recognizer `failure-string` version 1 (`FAILURE_STRING`) matching closed, versioned per-language `error`, `panic` and error/warn `log` calls carrying a direct top-level plain non-empty string literal argument (excluding formatted/interpolated strings, non-literal variables, nested-call strings, info/debug logs and unlisted calls), plus error-code enum members (`kind: "error-enum"`) across all nine languages.
3. Tree-level derivation `deriveInvariantsAndFailures` (`format: "polaris-dossier-invariants-and-failures/1"`, independently reachable via `@syzygy/polaris-dossier/invariants-and-failures`) applying fail-closed SEC-5 dispositions (secret paths unnamed before branching on language, vendored/generated set apart, batched 1 MiB reads, whole-body screening and per-row value/secret checks on `quote`, `call` and `message`), explicit `unsupportedLanguages` Unknown reporting (`no-language-call-list`), three-state VIS-2 `harvestStatus` (`observed` / `none-found` / `unknown`), and v31+ rendering inside `reference/cliffs.html` (`#invariants-and-failures`, `#basis-envelope-units` outside `<details>`, zero `<script>`) and `machine.json` (`invariantsAndFailures`) with zero new standalone pages and unchanged pre-v31 and provider-mode bytes.

## Composition

[Observed] The version-chain predecessor is `openspec/changes/dossier-raw-read-disclosure-delivery/proposed/polaris-generation/spec.md` (version 2.114, row A-431, commit `775e0c79e320b1b141b7396feb50da1d537fa236`, tag `polaris-dossier-raw-read-disclosure-delivery-v2.114`). The predecessor text of REQ-polaris-generation-034 is in `openspec/changes/dossier-r9-pole-strips-rationale-cards/proposed/polaris-generation/spec.md` (version 2.111, row A-428, commit `31527dbe7b92fbed0904e5d9c4c01d6a8feb81c6`, tag `polaris-dossier-r9-pole-strips-v2.111`; sha256 `71c9504539e03cdd3fab2fe76eb33d1e7c17060a28984ac8596cde79ef7e2a2a`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-invariants-and-failures/proposed/polaris-generation/spec.md`, sha256 `d4380b7e113ea4fa7bc28b317f060db9f1511677b28a8d0bb7d307b6b809f8a1`) replaces REQ-polaris-generation-034, composed after version 2.114. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is REQ-polaris-generation-034's warrant union, byte for byte.

## Carried unchanged

[Observed] Of the predecessor REQ-polaris-generation-034's 4460 lines and 631 scenarios, all predecessor requirement lines and all 631 scenarios are carried unchanged and in order; 3 normative paragraphs and 4 scenarios (30 net lines) are inserted (`631 -> 635` in REQ-polaris-generation-034, `997 -> 1001` total effective scenarios across 41 requirements).

## Added

[Observed] 3 normative paragraphs and 4 scenarios are inserted:
- "Assertion calls and failure strings are harvested per unit from closed language lists"
- "Unlisted call names, comments, strings, non-error logs and non-error enums yield nothing"
- "Secret paths, secret bodies, refused values and unsupported languages fail closed and report explicit Unknown coverage"
- "Invariants and failure strings render inside the cliffs page and machine view while pre-v31 renders and provider mode keep their bytes"

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Observed] Adds `packages/polaris-dossier/src/invariants-and-failures-recognize.ts`, `invariants-and-failures.ts`, their unit tests, and `docs/evidence/syzygy-5dhm-117/` (rule-6 mutation script and commit-bound 69/69 mutant record); updates `derive-rules.ts`, `render.ts`, `package.json`, `cli.test.ts`, `no-egress.test.ts`, `render.test.ts`, `packages/polaris-generation-core/src/local-render.ts` & `live.ts`, and `apps/three-surface-poc/src/polaris-generation/dossier-cliffs.ts`, `dossier-cliffs.test.ts` & `dossier-site.ts`. Pre-v31 renders, brief/schema files, all 5 frozen protocol manifests, and every provider-mode golden byte (`dossier-render-provider-golden.test.ts`) are unchanged.
