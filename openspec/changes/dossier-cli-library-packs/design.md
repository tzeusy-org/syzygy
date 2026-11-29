# Design — CLI and library packs (version 2.69)

[Inferred] This is version 2.69 of REQ-polaris-generation-034, for syzygy-3efd.44 (pursuit 2026-11-21, Q9 slice 2). It is drafted on `agent/syzygy-3efd.44-spec` over main's newest REQ-034, top-unit coverage 2.84 (first over claim-ledger equality 2.83, rebuilt when 2.84 landed first); its code follows on `agent/syzygy-3efd.44`.

## D1. The version label, the predecessor and the numbers

- [Observed] On 2026-11-29 a sweep of every origin ref found these REQ-034 versions in use: 2.66, 2.67, 2.80 and 2.83 tagged on main; 2.68 (state figure errata) on `agent/syzygy-3efd.63-errata-spec`; and 2.84 on `agent/syzygy-5dhm.78`. No ref uses 2.69, so this change takes 2.69 and the tag `polaris-dossier-cli-library-packs-v2.69`.
- [Observed] It was first built over claim-ledger equality 2.83 (row A-361). Top-unit coverage 2.84 (row A-363, `dossier-top-unit-coverage`, #1085) then landed first, also over 2.83, so this version is rebuilt over 2.84 by the same anchored script and wired after it. If the errata 2.68 lands first, it is rebuilt over that version the same way.
- [Observed] REQ-034 goes from 432 to 436 scenarios, and Polaris from 762 to 766, as `scripts/count_polaris_effective_scenarios.py` counts once the row lands.

## D2. A second format, not an optional member

- [Inferred] Version 2.4 fixes a format-1 pack's members and their order, and `shapePackRefusal` refuses any other key. An optional `pagePlan` in format 1 would change what that format admits. So `pagePlan` comes with a second format, `polaris-dossier-shape-pack/2`: format 1 plus one required member, last.
- [Inferred] `default@1` and `server@1` keep format 1, their bytes and their digests. A brief record that names them still recomposes the same text.
- [Inferred] A page-plan entry takes a dimension's shape (`id`, `order`, one bullet's `lines`), so it composes the same way and is validated by the same bullet grammar.

## D3. The two packs

- [Inferred] `cli@1` replaces `interfaces` with a command-line form: commands, flags, standard streams and exit codes. It adds `configuration` at order 65, right after it. Its plan is a first run, the commands grouped by task, and how one command's arguments reach its output.
- [Inferred] `library@1` keeps the default `interfaces` and adds `public-api` (62) and `embedding` (66). Its plan is a first use, the core concepts before any one function, and the extension points.
- [Inferred] The orders interleave, so a tree with both traits reads `interfaces`, `public-api`, `configuration`, `embedding`. No pack carries a server-only dimension, so a selection without `server@1` still names none of 2.4's five strings.
- [Observed] Every line is at most 78 characters and matches the bullet grammar (`  - ` then four-space continuations); the build script asserts both.

## D4. The trait rules

- [Inferred] Each rule reads paths only, like `server-entry`. It uses the same exclusions: vendored, generated and test paths, and the example, sample and demo segments. A secret-matching path is left out the same way.
- [Inferred] `cli-entry`: a `main.rs` in a directory named `src`, a `.rs` file in `src/bin/`, or a `__main__.py`. These are Cargo's and Python's own conventions for a program entry. Go's `cmd/<name>/main.go` is left out: it names a binary as often for a service as for a tool, and the Go service shape of syzygy-3efd.23 should not be asked about flags.
- [Inferred] `library-entry`: a `lib.rs` in a directory named `src`, or an `__init__.py` of a top-level package, either at the root or directly under a top-level `src`. A nested `__init__.py` is a subpackage, not evidence of a library. The notebook pipeline shape's `__init__.py` in `pipeline` matches, and the rule says only what matched.
- [Inferred] A crate with both `src/main.rs` and `src/lib.rs` holds both traits. That is the two-pack composition case.

## D5. Composition, placement and records

- [Inferred] The page plan composes exactly as the dimensions do: a later pack's entry replaces one of the same `id`. The two packs share `first-use`, so with both selected the topic appears once, in `library@1`'s words. `library` comes after `cli` in code-unit order.
- [Inferred] The plan goes inside the composed reader standards rather than in a new brief paragraph. The standards text is what the brief record digests and what the design packet recomposes and confirms, so the plan is covered by both with no new mechanism. Its place is the end of the Structure section, before that section's source line: the plan is about pages and sections, which is that section's subject.
- [Inferred] With no plan entry, nothing is inserted. The version-1 equality test then also requires an empty plan, so `default@1`, `server@1` still gives version 1's bytes and the brief is unchanged for every server tree.
- [Inferred] The brief record and check's structure record gain the two traits after `serverEntry`, in its form. The structure record's `rules` gains `cli-entry@1` and `library-entry@1` after `server-entry@1`. These are the only byte changes for a tree that matches neither trait, and they appear only in records.
- [Inferred] The brief's version and the draft schema are unchanged. The plan is carried text, as composed dimensions already are, and asks for no new draft member.

## D6. Scenarios

- [Inferred] Four scenarios. The Rust CLI shape selects `cli@1` and gets its plan. The Python library shape selects `library@1` and gets its plan. A tree with `src/main.rs` and `src/lib.rs` composes both packs, with `first-use` once and the design packet confirming the digest. A server tree, and one whose CLI and library paths are all excluded, keeps version 1's bytes while its records name the new traits. The first two use the synthetic shapes' own paths.

## D7. Composition and bytes

- [Observed] `docs/evidence/syzygy-3efd-44/cli_library_packs_build_spec.py` builds the spec from 2.84's bytes by anchored insertion. `cli_library_packs_delta.py` writes `SEMANTIC-DELTA.md` from both. Every predecessor line is carried byte for byte.
- [Inferred] The code, to follow:
  - the two packs in `shape-packs.ts`, with their JSON files;
  - format 2 in `shapePackRefusal`;
  - the two rules in `derive-rules.ts` and `derive.ts`;
  - the plan in `composeReaderStandards`;
  - the record members in `brief.ts`.
- [Inferred] The provider golden does not move: shape packs do not reach the provider mode.
