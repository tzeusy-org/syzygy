# Review: syzygy-3efd.44 CLI and library packs spec (REQ-034 2.69)
Verdict: REVISE
Reviewed commit: 8e5377b8db9350e4df8f8586289dd61f86cb31f3
Reviewer: fresh-context general-purpose agent, 2026-11-29

Subject: `openspec/changes/dossier-cli-library-packs/` and the two script changes on
`agent/syzygy-3efd.44-spec` (origin ref equals 8e5377b8d; origin/main 9eb6d8b13 is its
ancestor, 0 commits ahead). New spec sha256
`e590cf8b84029ca8a18aeef75aefc7de4f6fcf3831f3ddd7c6d1b4c9d45630f5`; predecessor (2.83)
sha256 `4096b72f8e793bbb5e85151a0f2ccce3187af7489acc3c10c05668044b35b2f1`.
Paths below are relative to the worktree; `spec.md` means
`openspec/changes/dossier-cli-library-packs/proposed/polaris-generation/spec.md`.

## Checks run in the worktree

- [Observed] `python3 scripts/check_spec_reconciliation.py --check`: exit 1. "6 of 7
  predicates without FAIL; FAIL". R5: "`openspec/README.md`: 0 rows for tracked change
  `dossier-cli-library-packs`, expected 1". R1-R4 and R7 OK; R6 WARN (2 pre-existing PWB pin
  findings, report only).
- [Observed] `python3 scripts/check_spec_reconciliation.py --selftest`: exit 1, "SELFTEST
  FAIL: the unmutated scratch copy does not pass" (the same R5 finding).
- [Observed] `python3 scripts/check_governance.py`: "22 OK, 17 WARN, 0 FAIL (39 checks)".
- [Observed] `python3 scripts/check_docs_review_campaign_partition.py --check`: PASS
  (denominator 1122, unmatched 0, overlaps 0).
- [Observed] `python3 scripts/count_polaris_effective_scenarios.py --check`: "CHECK PASS:
  recomputed total 755 matches expected 755" (the version is pending). `--selftest`: PASS.
- [Observed] `cli_library_packs_build_spec.py . <scratch>` reproduces `spec.md` byte for byte
  (`cmp` equal). `cli_library_packs_delta.py .` leaves `SEMANTIC-DELTA.md` unchanged
  (`git status` clean afterwards).
- [Observed] Additions only, by `difflib.SequenceMatcher` over lines, independent of the delta
  script: two preamble lines replaced (title, "Candidate version 2.69"), 6 lines inserted at
  predecessor line 64, 27 at line 793, nothing else. 33 inserted, matching the delta.
- [Observed] Census, two ways: `#### Scenario:` lines 425 in 2.83 and 429 in 2.69 (+4); the
  counter's current 755 plus 4 is 759, as proposal.md and design.md D1 state.
- [Observed] Version 2.69 is free: `git grep -E 'version 2\.69\b'` over `openspec/changes/*`
  on all 496 `refs/remotes/origin/*` finds only this branch's own files; no local or remote
  tag matches `*v2.69*`.
- [Observed] `GOVERNING-DEPENDENCIES.json` is byte-identical to 2.83's.

## Findings

1. **Blocking.** `openspec/README.md` (no row; R5 in `scripts/check_spec_reconciliation.py:9688`).
   [Observed] The package adds a tracked change directory with no route row, so the
   reconciliation check and its selftest both fail. [Observed] The predecessor added its row
   in its spec commit (`f685d14a0`, before its adoption commit `9f54ec216`).
   [Observed] As a probe, I copied the 2.83 row (the adoption cell included) for this
   change. R5 then failed with "`openspec/README.md` calls CLI and library packs v2.69
   adopted while it is not in force". So the row must state candidate or pending status.
   Repair: add one row for `dossier-cli-library-packs` that names it a candidate pending its
   agent adoption row. Re-run `--check` and `--selftest`.

2. **Blocking.** `spec.md:66` (the `cli` pack's `interfaces` replacement) and `design.md`
   D3/D4. This is the interaction with `server@1`.
   - [Observed] `cli@1` replaces `default@1`'s `interfaces`. That bullet reads "how people
     and programs reach it (CLI, API, SDK, protocol) and which of these are stable". The new
     words cover commands, flags, standard streams and exit codes only.
   - [Observed] `server@1` does not carry `interfaces` (`spec.md:60`).
   - [Inferred] So a tree where `server-entry` and `cli-entry` both hold is asked only about
     command-line interfaces. It is never asked about its API or wire protocol. Examples: a
     Rust service with `src/main.rs` and `src/server.rs`, a workspace with one server crate
     and one CLI crate, or a Python service with a `__main__.py`.
   - [Inferred] This is common, because every Rust binary crate has `src/main.rs`.
   - [Inferred] D4 leaves out Go's `cmd/<name>/main.go` because "it names a binary as often
     for a service as for a tool". The same holds for Rust's `src/main.rs` and for
     `__main__.py`, so the rationale is applied inconsistently.
   - [Observed] No scenario selects `server@1` together with `cli@1` or `library@1`. Only
     the selection order for "all three hold" is stated (`spec.md:68`).
   Repair: have `cli@1` add a separate `command-line` dimension (for example at order 61) and
   keep the default `interfaces`, or state the server+cli outcome deliberately and justify
   it. Add a scenario for a tree holding `src/main.rs` and `src/server.rs` that pins the
   composed dimensions. Make D4's Go rationale consistent with the Rust and Python rules.

3. **Blocking.** `spec.md:2329-2333` (Case, Observable, Oracle, Oracle independence,
   Falsifier). [Observed] These lines are carried unchanged ("0 lines are amended"). They
   cover only version 2.4's shape-pack surface:
   - Case: "vary each `server-entry` basename and each exclusion ground";
   - Observable: "the structure record's `traits.serverEntry`";
   - Oracle: "the expected server-selection brief taken from the brief-v10 golden";
   - Falsifier: the v1 selection, the default-only selection and the server-only strings.
   Nothing names format 2, `pagePlan`, the two trait rules and their exclusions,
   `cliEntry`/`libraryEntry`, the plan's composition and insertion point, or the new
   `rules` entries. [Inferred] The new behaviour therefore has no stated falsifier. For
   example: a plan entry repeated after composition, a plan inserted for the selection
   `default@1`, `server@1`, a plan placed anywhere but before `- Source: REQ-002; REQ-004.`,
   or an excluded path that makes a trait hold.
   Repair: extend those lines in place, and let the delta script report them as amendments.

4. **Note.** `spec.md:62` against `spec.md:70`.
   - [Observed] The carried 2.4 sentence says that where the composed lines equal v1's, the
     standards "are byte for byte those of that version, and the pack mechanism changes no
     byte of the brief".
   - [Observed] The new sentence says the text is v1 "exactly when the composed dimensions'
     lines are that version's and the composed plan holds no entry".
   - [Inferred] For a pack whose dimensions leave v1's lines intact but which carries a plan,
     the two sentences disagree. No shipped pack does this today, so the case is
     unreachable, but the text is inconsistent.
   Repair: amend the 2.4 sentence in place to add "and no page plan is composed", or say
   that the 2.69 sentence governs.

5. **Note.** `spec.md:60`, `62` and `66`. [Observed] The carried sentences "This version ships
   two packs" and "This version adds one trait rule" now stand beside "From version 2.69 this
   Syzygy ships four shape packs" and "three trait rules". [Observed] Format 2 is said to be
   format 1 "in every respect but one", but its `format` string also differs.
   [Inferred] Both are readable in context, but as written they are inexact. Repair: qualify
   the 2.4 sentences ("version 2.4 shipped …"), or write "but its format string and one
   member".

6. **Note.** `spec.md:68` (the `library-entry` rule).
   - [Observed] The rule is exact: the path is `<top>/__init__.py`, or
     `src/<dir>/__init__.py` with `src` top-level.
   - [Observed] `src/__init__.py` itself matches, because `src` is a top-level directory.
   - [Inferred] Its false-positive rate is high. Any Python application with a top-level
     package holds it: Django's `mysite/__init__.py`, Flask's `app/__init__.py`, and the
     notebook pipeline's `pipeline/__init__.py`, which D4 concedes.
   - [Inferred] The rule is asymmetric with Rust, whose `lib.rs` counts under any directory
     named `src`. A Python monorepo's `packages/foo/foo/__init__.py` never counts.
   The rule says what it matched, and the plan is advice, so this is not blocking.
   Repair: consider requiring a `pyproject.toml`, `setup.py` or `setup.cfg` in the same
   top-level unit. Otherwise, state the asymmetry and the known false positives in D4.

7. **Note.** `spec.md:70` and scenario "Two packs compose …" (`spec.md:~815`).
   - [Observed] When both traits hold, `first-use` takes `library@1`'s words, because
     `library` sorts after `cli` in code-unit order.
   - [Inferred] Two common shapes hold both traits: a Rust CLI that has a `lib.rs` for
     testability, and a Python CLI package with `__init__.py` and `__main__.py`. Each
     would get "installing the library, then one call … with what it returns" and lose
     "one command … with what it prints".
   - [Inferred] The tie-break is lexical, not semantic. The rule is unambiguous and matches
     the bead's "no duplicated topic".
   Repair: consider distinct ids (`first-run` and `first-use`, so both appear), or a shared
   entry worded for both. Otherwise, state in D5 that the lexical winner is accepted.

8. **Note.** `spec.md:68` (the `cli-entry` rule). [Observed] Glob matching is not needed: the
   normative text spells `src/bin/*.rs` out literally ("ends in `.rs` and whose parent
   directory is named `bin` and lies directly inside a directory named `src`"). Only
   README.md and proposal.md use the glob, informally. [Observed] Cargo's multi-file binary
   form `src/bin/<name>/main.rs` does not match, unless the crate also has `src/main.rs`.
   [Observed] `__main__.py` matches at any depth, but `__init__.py` only at the top level.
   Repair: state that `src/bin/<name>/main.rs` is left out on purpose, or add it.

9. **Note.** Exclusions, `spec.md:68`. [Observed] Both rules list the same exclusion grounds
   as `server-entry`, the secret-path rule among them. That is consistent with
   `derive.ts:75`, `isServerEntry`, and `derive-rules.ts` (`VENDORED_PATH`,
   `GENERATED_PATH`, which includes `target` and `build`, `TESTS_PATH`, and
   `exampleSegments`). [Observed] Scenario 4's excluded paths each fall to one ground:
   `examples/demo/src/main.rs` to the example segment, `tests/fixtures/__main__.py` to
   the tests segment, and `vendor/lib/src/lib.rs` to the vendored segment. The scenario
   does not cover the generated ground (for example `target/…/src/main.rs`) or a
   secret-matching path. Repair: optional; add one generated-path case.

10. **Note.** Scenario "A command-line tool gets its pack and page plan", `spec.md:~802`.
    [Observed] It says the tree's paths "are `Cargo.toml`, `src/main.rs`, `src/args.rs`,
    `src/search.rs` and `tests/cli_test.rs`". The synthetic `RUST_CLI` shape also holds
    `README.md` (`apps/three-surface-poc/src/polaris-generation/synthetic-shapes.testkit.ts:27-36`).
    D6 says the first two scenarios "use the synthetic shapes' own paths". Repair: write
    "holds", or add `README.md`.

11. **Note.** Scenarios, `spec.md:~808-826`. The fixes are small, and literals are available
    for each:
    - [Observed] "Two packs compose …": the WHEN does not exclude a `server-entry` path,
      but the THEN requires exactly `default@1`, `cli@1`, `library@1`.
    - [Observed] "A library gets …": there is no `serverEntry.holds` false, and no assertion
      that `A first run:` and `Networking:` are absent (scenario 1 has the mirror check).
    - [Observed] "The server selection …": two trees share one WHEN, joined by "or holds …
      only beside it", where "it" refers to `src/server.c`.
    Repair: add "and no path `server-entry` matches" to the first. Add the two absence
    checks to the second. Split the last into two named trees, or two scenarios.

12. **Note.** `spec.md:70`. [Inferred] "Starting from no entry, each selected pack is applied"
    implies that a format-1 pack (`default@1`, `server@1`) contributes no plan entry, but the
    text never says so. Repair: add "a pack of format 1 contributes no entry".

13. **Note (byte discipline, confirmed).**
    - [Observed] `BRIEF_VERSION` stays `polaris-dossier-brief-v29` (`brief.ts:73`), and
      `BRIEF_RECORD_FORMAT` stays `polaris-dossier-brief/1` (`brief.ts:148`). This matches
      the 2.4 precedent: `f70d17e59` (syzygy-3efd.43) composed standards and added
      `shapePacks` without bumping either.
    - [Observed] The composed text is identified by its heading's pack identities and digest.
    - [Observed] `brief-v10-golden.json` pins only the `default@1`, `server@1` brief, which
      is unchanged. The default-only composed lines are also unchanged, because there is no
      plan.
    - [Observed] The changed-byte populations are stated in `design.md` D5 and in
      SEMANTIC-DELTA "Effect on bytes": briefs of trees where either trait holds; every
      derived brief record's `shapePacks.traits`; every check structure record, and its
      `rules`.
    - [Observed] The brief text never embeds the brief record or the structure record
      (`brief.ts:416-497`), so a tree where neither trait holds keeps identical brief bytes.
    - [Inferred] The spec does not say that `BRIEF_RECORD_FORMAT` stays `/1` although the
      record gains members. Stating it would close the question.

14. **Note.** [Observed] `corpus.ts:36` and `scripts/dossier_corpus.mjs:102` record
    `serverEntry` only, and the corpus asserts that it surveys both a true and a false
    `serverEntry` (`corpus.ts:147-148`). The package does not say whether the corpus gains
    the new traits. Repair: state that it is out of scope, or add it to the D7 code list.

15. **Note.** Page-plan content (acceptance criterion 4).
    - [Observed] Every topic and every line is given literally for both packs, and every
      line is at most 78 characters (checked by script over the inserted backticked lines).
    - [Observed] The lines fit the bullet grammar of `shape-packs.ts:64-65`.
    - [Observed] The insertion anchor `- Source: REQ-002; REQ-004.` occurs once in
      `reader-standards.ts:143`.
    - [Inferred] The plans suit the shapes, and they match the bead's outcome, "two more
      packs … each with a page plan suited to it". Finding 7 is the one weak point.

16. **Note.** Adoption row. [Observed] There is no row in `AGENT-ADOPTIONS.md` and no tag.
    The README states the version stays pending until both exist, and tasks.md leaves both
    open. [Observed] 2.83 followed the same two-commit pattern: spec `f685d14a0`, then
    adoption `9f54ec216`. [Inferred] The package is complete as a candidate without the
    row, except for finding 1. [Observed] The counter's `--selftest` has no case specific to
    this overlay (no "cli" or "library" in its output). The reconciliation selftest adds
    `clip_cases`, but could not run past the R5 failure.

Counts: 3 blocking, 13 notes.
