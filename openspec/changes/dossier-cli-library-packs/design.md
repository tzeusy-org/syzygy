# Design — CLI and library packs (version 2.69)

[Inferred] This is version 2.69 of REQ-polaris-generation-034, for syzygy-3efd.44 (pursuit 2026-11-21, Q9 slice 2). It is drafted on `agent/syzygy-3efd.44-spec` over main's newest REQ-034, state figure errata 2.68 (first over claim-ledger equality 2.83, rebuilt when top-unit coverage 2.84 landed first, and again when errata 2.68 landed over 2.84); its code follows on `agent/syzygy-3efd.44`.

## D1. The version label, the predecessor and the numbers

- [Observed] On 2026-11-29 a sweep of every origin ref found these REQ-034 versions in use: 2.66, 2.67, 2.80 and 2.83 tagged on main; 2.68 (state figure errata) on `agent/syzygy-3efd.63-errata-spec`; and 2.84 on `agent/syzygy-5dhm.78`. No ref uses 2.69, so this change takes 2.69 and the tag `polaris-dossier-cli-library-packs-v2.69`.
- [Observed] It was first built over claim-ledger equality 2.83 (row A-361). Top-unit coverage 2.84 (row A-363, `dossier-top-unit-coverage`, #1085) then landed first, also over 2.83, so this version was rebuilt over 2.84 by the same anchored script and wired after it. State figure errata 2.68 (row A-364, `dossier-state-figures-errata`, #1088) then landed over 2.84, so this version is rebuilt over 2.68 the same way and wired after it, by replaying #1088's wiring (`cli_library_packs_wire_reconciliation.py`). Over 2.68 the spec differs from its 2.84 build only in the seven lines the errata corrected and the preamble's predecessor name.
- [Observed] REQ-034 goes from 432 to 438 scenarios, and Polaris from 762 to 768, as `scripts/count_polaris_effective_scenarios.py` counts once the row lands.

## D2. A second format, not an optional member

- [Inferred] Version 2.4 fixes a format-1 pack's members and their order, and `shapePackRefusal` refuses any other key. An optional `pagePlan` in format 1 would change what that format admits. So `pagePlan` comes with a second format, `polaris-dossier-shape-pack/2`: format 1 plus one required member, last.
- [Inferred] `default@1` and `server@1` keep format 1, their bytes and their digests. A brief record that names them still recomposes the same text.
- [Inferred] A page-plan entry takes a dimension's shape (`id`, `order`, one bullet's `lines`), so it composes the same way and is validated by the same bullet grammar.

## D3. The two packs

- [Inferred] Neither pack replaces a dimension: both keep the default `interfaces` ("how people and programs reach it (CLI, API, SDK, protocol)"). So beside `server@1` no API or protocol question is lost (review finding 2).
- [Inferred] `cli@1` adds `command-line` (order 61: commands, flags, standard streams, exit codes) and `configuration` (65). Its plan is `first-run` (10), the commands grouped by task (`commands`, 20), and how one command's arguments reach its output (`arguments-to-output`, 30).
- [Inferred] `library@1` adds `public-api` (62) and `embedding` (66). Its plan is `first-use` (15), the core concepts before any one function (`concepts`, 25), and the extension points (`extension-points`, 35).
- [Inferred] The orders interleave, so a tree with both traits reads `interfaces`, `command-line`, `public-api`, `configuration`, `embedding`. No pack carries a server-only dimension, so a selection without `server@1` still names none of 2.4's five strings.
- [Observed] Every line is at most 78 characters and matches the bullet grammar (`  - ` then four-space continuations); the build script asserts both.

## D4. The trait rules

Each rule is an exact list of path forms, never a heuristic over content. Each reads paths only, like `server-entry`, with the same exclusions: vendored, generated and test paths, and the example, sample and demo segments. A secret-matching path is left out the same way.

- [Inferred] `cli-entry` matches exactly these forms, each name compared exactly:
  - `main.rs` whose parent is `src` (Cargo's binary crate);
  - a `.rs` file whose parent is `bin`, directly in `src` (Cargo's `src/bin/<name>.rs`);
  - `main.rs` one directory below `src/bin` (Cargo's multi-file binary, `src/bin/<name>/main.rs`; review finding 8);
  - `__main__.py`, at any depth (Python's `python -m` entry);
  - `main.go` at the top level, or one directory below a directory named `cmd` (Go's `cmd/<name>/main.go`).
- [Inferred] The rule names a program entry, not a command-line tool. A service's own binary holds it in every language alike, so Go is no longer left out (review finding 2: the first draft left out Go for that reason but kept Rust and Python, which have the same ambiguity). That costs a service nothing: `cli@1` only adds a command-line dimension, which a service binary has too (flags, configuration, exit codes), and an advisory plan the authoring session leaves out where the sources do not support it. With `server@1` beside it, every server dimension and the default `interfaces` stay.
- [Inferred] `library-entry` matches exactly: `lib.rs` whose parent is `src`, or `__init__.py` whose parent lies directly inside a directory named `src`, at any depth. Both key on a `src` directory, so the rule is symmetric across Rust and Python (review finding 6) and reaches a monorepo's `packages/<name>/src/<pkg>`.
- [Inferred] The `src` layout is the Python packaging guide's layout for libraries. A flat-layout Django or Flask project's top-level package no longer matches, nor does the notebook pipeline shape's package, nor an `__init__.py` in `src` itself. Accepted residuals: a flat-layout library is not recognised (it gets the default pack alone), and an application in the `src` layout is (it is asked about a public API it may not have; the plan is advice). Packaging metadata was considered and left out: `pyproject.toml` is as common in applications as in libraries, and reading a build backend would read file contents, which no trait rule does.
- [Inferred] Near misses that match neither rule: a `main.rs` outside `src` (`tools/main.rs`), an `__init__.py` of a package outside `src`, and an `__init__.py` in `src` itself.

## D5. Composition, placement and records

- [Inferred] The page plan composes exactly as the dimensions do: a later pack's entry replaces one of the same `id`, and a pack of format 1 contributes no entry (review finding 12).
- [Inferred] `cli@1` and `library@1` share no plan identity. A Rust CLI with a `lib.rs` for testability, or a Python package with both `__init__.py` in `src` and `__main__.py`, is suggested a first run and then a first use, in that order. That is the sensible outcome for a project that is both a tool and a library: each surface gets its own walkthrough, and no topic appears twice. The first draft shared `first-use`, so the library's words replaced the tool's by code-unit order alone (review finding 7).
- [Inferred] The plan goes inside the composed reader standards rather than in a new brief paragraph. The standards text is what the brief record digests and what the design packet recomposes and confirms, so the plan is covered by both with no new mechanism. Its place is the end of the Structure section, before that section's source line: the plan is about pages and sections, which is that section's subject.
- [Inferred] With no plan entry, nothing is inserted. Version 2.4's own equality sentence is amended in place to require that no page plan is composed (review finding 4), so the two sentences agree: `default@1`, `server@1` gives version 1's bytes, and any selection with a plan entry gives a composed text.
- [Inferred] The brief record and check's structure record gain the two traits after `serverEntry`, in its form. The structure record's `rules` gains `cli-entry@1` and `library-entry@1` after `server-entry@1`.
- [Observed] On main the brief's version is `polaris-dossier-brief-v29` and the brief record's format `polaris-dossier-brief/1` (`brief.ts`). *(2026-11-29: stale as to the number; the running example code, #1086, has since moved main's brief to `polaris-dossier-brief-v30`, as version 2.66 states. This version still moves neither the brief's version nor the record's format.)* [Inferred] This version moves neither, as 2.4 moved neither when it composed standards and added `shapePacks` (review finding 13): a composed text is identified by its heading's pack identities and digest, and the brief record's members are additions in place. The draft schema is unchanged too. The plan is carried text and asks for no new draft member.
- [Inferred] Which bytes move, once the code lands:
  - the brief text of a tree where `cli-entry` or `library-entry` holds;
  - every derived brief record's `shapePacks.traits` (two members) and every check structure record (two traits, two rules).
- [Inferred] Which bytes keep: the brief text of every tree where neither trait holds, server trees among them; `default@1`, `server@1` and their digests; the brief-v10 golden; every page, `machine.json` and provider-mode byte.

## D6. Scenarios

- [Inferred] Six scenarios:
  - the Rust CLI shape selects `cli@1` and gets its plan;
  - the Python library shape selects `library@1` and gets its plan, with absence checks for the other packs;
  - a crate with `src/main.rs` and `src/lib.rs` and no server entry composes both packs, a first run and a first use each once, the design packet confirming the digest;
  - a service with `src/main.rs` and `src/server.rs` selects `default@1`, `cli@1`, `server@1` and keeps every server dimension and the default `interfaces` (review finding 2);
  - a server tree keeps version 1's bytes while its records name the new traits;
  - excluded paths (example, vendored, generated, test) and near misses hold no trait (review findings 9, 11).
- [Inferred] The first two list every path the synthetic shapes' scenario needs, `README.md` included (review finding 10); "holding" means the tree holds at least those.

## D7. Composition and bytes

- [Observed] `docs/evidence/syzygy-3efd-44/cli_library_packs_build_spec.py` builds the spec from 2.68's bytes by anchored insertion. `cli_library_packs_delta.py` writes `SEMANTIC-DELTA.md` from both. Every predecessor line is carried byte for byte.
- [Inferred] The code, to follow:
  - the two packs in `shape-packs.ts`, with their JSON files;
  - format 2 in `shapePackRefusal`;
  - the two rules in `derive-rules.ts` and `derive.ts`;
  - the plan in `composeReaderStandards`;
  - the record members in `brief.ts`.
- [Inferred] The provider golden does not move: shape packs do not reach the provider mode.
- [Inferred] The dossier corpus (`corpus.ts`, `scripts/dossier_corpus.mjs`) keeps recording `serverEntry` alone; surveying the new traits there is out of scope for this version (review finding 14).

## Review

[Observed] One fresh-context review, R-PACKS-SPEC-1, over `8e5377b8d` (spec then built over 2.83) recorded `REVISE` with three blocking findings and thirteen notes; the raw is byte-identical at `docs/reviews/syzygy-3efd-44/R-PACKS-SPEC-1-RAW.md`. Each finding and its repair:

- 1 (blocking, no index row): `openspec/README.md` carries a candidate row for this change, pending its adoption row; reconciliation `--check` and `--selftest` pass.
- 2 (blocking, server plus CLI): `cli@1` no longer replaces `interfaces`; it adds `command-line` (61). The Go exclusion is withdrawn and the rule is stated as a program entry in every language (D4). A server-plus-CLI scenario pins the composed dimensions (D6).
- 3 (blocking, validation lines): the Case, Observable, Oracle and Falsifier lines are amended in place to cover format 2, the page plan, both traits, their near misses and the record members; `SEMANTIC-DELTA.md` reports them as amendments.
- 4 (version-1 conflict): the 2.4 equality sentence is amended in place to name the page plan (D5).
- 5 (inexact 2.4 sentences): "This version ships two packs" and "This version adds one trait rule" now name version 2.4; format 2 differs "in every respect but its `format` string and one member".
- 6 (library false positives, asymmetry): `library-entry` requires the `src` layout, symmetric with `lib.rs`; residuals stated (D4).
- 7 (first-use tie-break): distinct identities `first-run` and `first-use` (D5).
- 8 (`src/bin/<name>/main.rs`): added to `cli-entry`.
- 9 (generated ground): a `target/` path joins the exclusions scenario; a secret-matching path stays covered by the Case and Falsifier lines rather than a scenario.
- 10 (`README.md`): listed in both shape scenarios.
- 11 (scenario fixes): the two-pack scenario excludes a server entry, the library scenario adds `serverEntry.holds` false and absence checks, and the server scenario is split into two.
- 12 (format-1 plan): stated, "a pack of format `polaris-dossier-shape-pack/1` contributing no entry".
- 13 (brief record format): the spec states that neither the brief's version nor the brief record's format moves; D5 names the bytes that move and keep.
- 14 (corpus): out of scope, stated in D7.
- 15 (plan content): confirmed by the reviewer; the plan identities changed under finding 7.
- 16 (adoption row): the row and tag follow at adoption, as for 2.83 and 2.84.

## Code review

[Observed] One fresh-context review of the code, R44-CODE-REVIEW, over `75c684a3e` (spec then built over 2.84) recorded `CONFIRM WITH EXCEPTIONS` with no blocking finding and seven notes; the raw is byte-identical at `docs/reviews/syzygy-3efd-44/R44-CODE-REVIEW-RAW.md`. Each note and what was done:

- 1 (format-1 plan): `composePagePlan` took a format-1 pack object's `pagePlan`, which that pack's encoding drops, so its digest could not cover it. No shipped pack reached it. Repaired: a pack of format 1 contributes no entry, as this version states, with a test on the reviewer's fixture (`b7cff7486`); mutant `sp-plan-format-ungated` is killed in mutation round 5.
- 2 (rule literals as data): no change; deferred to syzygy-3efd.45, whose declarative recognizers move every rule's literals into data. The predicates match the stated lists exactly, as the reviewer confirms.
- 3 (probe trees): a lone `src/bin/.rs`, a name with nothing before its extension, no longer holds `cli-entry`: a `.rs` file must have a name before `.rs`, a one-line fail-safe within "a `.rs` file in `src/bin`", with the path among the near misses in `derive.test.ts`. Residual, stated: a committed virtualenv's `__main__.py` (the reviewer's probe: pip's, under a `.venv` directory's site-packages) still holds `cli-entry`, because no excluded-path rule names `.venv` or `site-packages`, the same population `server-entry` reads; excluding it is a later vendored-path version's change.
- 4 (misplaced comment): repaired; the version 2.4 comment heads its own block again (`b7cff7486`).
- 5 (mutation coverage at the repaired tests): repaired by re-running, not by argument. Round 5 (the round-5 packs mutation record beside rounds 1 to 4 under docs/evidence/syzygy-3efd-44, on the code branch, at `b7cff7486`) replays every round 1 and 2 mutant of `reader-standards.ts`, `brief.ts` and `derive-rules.ts` over the repaired tests, plus the format gate: 12 of 12 killed.
- 6 (PR wording): the PR body now says the notebook pipeline selects `default@1` alone, because its package is not in the `src` layout.
- 7 (corpus survey): tracked by syzygy-3efd.99 (filed by the lead), as D7 already leaves it out of scope.

