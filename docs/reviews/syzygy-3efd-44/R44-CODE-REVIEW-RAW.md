# Review: syzygy-3efd.44 CLI and library packs code
Verdict: CONFIRM WITH EXCEPTIONS
Reviewed commit: 75c684a3e6f2c46cc0c282fd83258b7522ee39b2
Reviewer: fresh-context general-purpose agent, 2026-11-29

Scope: the code of `origin/agent/syzygy-3efd.44` against the repaired REQ-polaris-generation-034 version 2.69
(`openspec/changes/dossier-cli-library-packs/`, SEMANTIC-DELTA.md "Added" paragraphs and six scenarios), diffed against
merge-base `d67ec1b0da7980b77b84256a26c9b5001ebe71f5`. Worktree at the reviewed commit, `npm ci`, TMPDIR outside /tmp.

## Findings

1. **note** — `packages/polaris-dossier/src/shape-packs.ts:180` (with `:100` and `:151`).
   Problem: `composePagePlan` takes `pack.pagePlan ?? []` without looking at the format. The spec says "a pack of format
   `polaris-dossier-shape-pack/1` contributing no entry", and lists "a composed plan ... takes an entry from a pack of format 1"
   as a falsifier. [Observed] A probe built `{ ...SERVER_PACK, id: 'sneaky', pagePlan: CLI_PACK.pagePlan }`: its encoding
   passes `shapePackRefusal`, because `encodeShapePack` drops `pagePlan` for format 1, so the `SHIPPED_PACKS` load check
   accepts it. `composePagePlan([DEFAULT_PACK, sneaky])` then returned 3 entries, and the pack digest would not cover them.
   [Inferred] No shipped pack can reach this today, because `default@1` and `server@1` carry no `pagePlan`, and the design
   packet only reads `SHIPPED_PACKS`. So this is a latent gap, not a wrong output.
   Repair: compose `pack.format === SHAPE_PACK_FORMAT_V2 ? pack.pagePlan ?? [] : []`, or have the `SHIPPED_PACKS` load refuse a
   format-1 pack object that carries `pagePlan`. Add a test with this fixture.

2. **note** — `packages/polaris-dossier/src/derive-rules.ts:81-90`, `packages/polaris-dossier/src/derive.ts:89-104`.
   Problem: `CLI_ENTRY` and `LIBRARY_ENTRY` carry only `id` and `version`. Their literal names (`main.rs`, `bin`, `src`,
   `__main__.py`, `main.go`, `cmd`, `lib.rs`, `__init__.py`) live inline in the predicates. Every other rule in
   `derive-rules.ts`, `SERVER_ENTRY` among them, declares its literals as data. [Observed] The predicates match the spec's
   forms exactly (see the confirmations below), so this is about form, not behaviour. [Inferred] The PR body defers
   declarative recognizers to syzygy-3efd.45.
   Repair: none needed for this PR. Optionally hoist the names into the two rule constants, as `SERVER_ENTRY` does.

3. **note** — `packages/polaris-dossier/src/derive.ts:89-104` (probe, not a spec deviation).
   Problem: [Observed] `.venv/lib/python3.12/site-packages/pip/__main__.py` holds `cli-entry`, because `.venv` is not a
   vendored-path segment. `src/bin/.rs` also holds it, because its name "ends in `.rs`". Both follow the spec's literal text
   and the population `server-entry` reads, so they are consistent, not errors. [Observed] The other probe trees gave these
   results:
   - Flask flat app (`app.py`, `wsgi.py`, `myapp/__init__.py`): no trait.
   - Django (`manage.py`, `mysite/__init__.py`, `polls/__init__.py`): no trait.
   - Notebook flat package (`pipeline/__init__.py`, `notebooks/*.ipynb`, `src/notebooks/x.ipynb`): no trait.
   - Crate with bin and lib: `cli-entry` on `src/main.rs`, `src/bin/a.rs` and `src/bin/b/main.rs` (not
     `src/bin/b/util.rs`); `library-entry` on `src/lib.rs`.
   - Go service: `cli-entry` on `main.go` and `cmd/api/main.go` (not `cmd/main.go` or `pkg/main.go`); `server-entry` on
     `internal/server/server.go`.
   - Excluded paths (vendor, third_party, node_modules, build, target, deps, examples, demo, src/examples, test): no trait.
   - Case variants (`SRC/main.rs`, `src/MAIN.rs`, `Main.go`, `CMD/a/main.go`, `x.RS`, `__init__.PY`): no trait.
   Repair: none required. If a committed virtualenv matters, it belongs to a later vendored-path version, not this rule.

4. **note** — `packages/polaris-dossier/src/synthetic-shapes.test.ts:235-238`.
   Problem: [Observed] The new `describe('the shape packs each synthetic shape selects ...')` sits between the comment
   "REQ-polaris-generation-034 version 2.4 (syzygy-3efd.56, acceptance 3): the no-README shape's thesis..." and the block
   that comment heads, `describe('the no-README shape: a code-read thesis')` at line 272. The comment now heads the wrong
   block.
   Repair: move the new describe above that comment, or move the comment down to line 272.

5. **note** — `docs/evidence/syzygy-3efd-44/packs-mutation-r3-2026-11-29.json` (`subject`), with r1 and r2.
   Problem: round 3 ran over the repaired code, and its `subject` names seven files. It omits `reader-standards.ts`,
   `brief.ts` and `derive-rules.ts`, so those files' mutants (`rs-*`, `br-*`, `drr-*`) are recorded only in round 1, at
   `d67e6086a`, and round 2, at `e9c15bba0`, against test bytes that the repair later changed.
   [Observed] The other checks on the records:
   - The sha256 of `reader-standards.ts` and `brief.ts` at HEAD equals round 1's and round 2's subject digests, so their
     `old` fragments still occur exactly once at HEAD.
   - Round 3's subject digests match its `ranAt` (`1d1d1d736`). At HEAD they all match except `derive.test.ts`, which
     round 4's test change moved.
   - Round 4's subject digests all match both its `ranAt` (`fbedea2cf`) and HEAD.
   - Every round 3 and round 4 `old` fragment occurs exactly once in HEAD's files.
   - Round 3 recorded 21 of 22 killed, with survivor `dr-cli-bin-direct-main`. Round 4 kills that survivor with
     `src/bin/main.rs` now in the candidate list.
   My spot mutants M7 to M9 below re-kill the reader-standards predicates against HEAD's tests.
   Repair: in the PR body or the round 3 record, say that the round 1 and 2 mutants of `reader-standards.ts` and `brief.ts`
   stand for HEAD because those files' bytes are unchanged (give the digests). Or re-run those mutants at HEAD's tests.

6. **note** — draft PR body (`pr44.md`, "Behaviour changes to note").
   Problem: "the notebook pipeline no longer selects `library@1`" compares against the pre-repair draft (`682c268ac`, whose
   `library-entry` also matched a top-level package's `__init__.py`). Main has no `library@1` at all.
   [Observed] The synthetic-shapes test comment at `synthetic-shapes.test.ts:140` gives the right reason.
   Repair: reword the sentence as relative to the first draft, or as "the notebook pipeline selects `default@1` alone: its
   package is not in the `src` layout".

7. **note** — `packages/polaris-dossier/src/corpus.ts:36,87,147-148`, `scripts/dossier_corpus.mjs:102`.
   Problem: [Observed] the corpus survey still records only `serverEntry`. The PR body lists "the corpus's survey of the new
   traits" as not included. [Inferred] Nothing in 2.69 requires the survey, so this is follow-on work, not a gap in this PR.
   Repair: make sure a bead tracks it.

## Checks that confirmed the claim under review

- [Observed] Format and bytes:
  - `shape-packs/default.json` and `server.json` are unchanged against the merge-base.
  - `DEFAULT_PACK` and `SERVER_PACK` have no removed lines in the diff.
  - `encodeShapePack` adds `pagePlan` only for format 2.
  - The literals `V1_SHA` (`ede073f1…`), `DEFAULT_PACK_SHA`, `SERVER_PACK_SHA` and `DEFAULT_COMPOSED_SHA` (`623c8b83…`) are
    unchanged lines in `brief.test.ts` and `shape-packs.test.ts`, and the branch passes them.
  - So the brief bytes for the `default@1` and the `default@1`+`server@1` selections are main's.
  - `BRIEF_VERSION` stays `polaris-dossier-brief-v29`, and `BRIEF_RECORD_FORMAT` stays `polaris-dossier-brief/1`.
- [Observed] Format-2 schema: a pack of format 2 must have its members in order, with `pagePlan` last. A pack of format 1
  must not have `pagePlan`. Each list's ids are unique, orders are positive and the lines are in bullet form. Tests cover
  missing, extra, empty and out-of-order members.
- [Observed] The trait predicates match the spec's forms exactly:
  - `cli-entry`: `src/main.rs`; `src/bin/*.rs`; `src/bin/<name>/main.rs`; `__main__.py`; top-level `main.go`;
    `cmd/<name>/main.go`.
  - `library-entry`: `src/lib.rs`, or `src/<pkg>/__init__.py`, at any depth.
  - Exclusions: the same vendored, generated, test, example and secret grounds as `server-entry`.
- [Observed] Pack data and composition:
  - `cli@1` and `library@1` replace no dimension. `command-line` is at order 61, `configuration` 65, `public-api` 62 and
    `embedding` 66.
  - Plan ids are distinct: `first-run` (10), `first-use` (15) and so on.
  - Composition takes packs in selection order, a later entry replaces one with the same id, and entries sort by order,
    then by id.
  - Selection order is by identity code unit: `default`, `cli`, `library`, `server`.
- [Observed] Placement and records:
  - The plan sits immediately before `- Source: REQ-002; REQ-004.` at the end of the Structure section, under the
    three-line head, and only where the plan is non-empty.
  - A non-empty plan never yields version 1's text (`plan.length === 0 &&` guard).
  - The design packet recomposes through `SHIPPED_PACKS` and `composeReaderStandards`, so the plan is covered by the
    digest; a test checks a two-pack recomposition and a digest mismatch.
  - Brief record: `traits` has `serverEntry`, `cliEntry` and `libraryEntry` in that order, each in `serverEntry`'s form.
    `because` reads `trait cli-entry holds` or `trait library-entry holds`.
  - Structure record: it has `cliEntry` and `libraryEntry` after `serverEntry`, and `rules` ends `server-entry@1`,
    `cli-entry@1`, `library-entry@1`.
- [Observed] The behaviour shifts are justified:
  - The Go service (`cmd/server/main.go`) now selects `cli@1`.
  - The notebook pipeline selects `default@1` alone.
  - Three brief tests moved from `src/main.rs` to `src/main.c`. They assert "no server entry, default@1 alone", and
    `src/main.rs` now holds `cli-entry`, so the move keeps what each test means.
- [Observed] Other checks:
  - `git diff --stat` over `apps/` is empty, so the provider golden and its JSON are unchanged.
  - No page, renderer or `<script` byte is touched.
  - Expected values in the new tests are literals: digests, lines and path lists.
- [Observed] `npm run check`: exit 0. 263 test files; 6238 passed and 1 skipped. The targeted pack, brief, derive,
  synthetic-shapes and check tests (477 tests) pass.
- [Observed] Rule 6 spot mutants. Each was applied at HEAD, run against `shape-packs`, `brief`, `derive`,
  `synthetic-shapes` and `check` tests, then restored. All were killed:
  - M1, top-level `main.go` at any depth (`segments.length === 1` → `>= 1`): 1 failed.
  - M2, `src/bin/<name>/main.rs` without the `src` check: 1 failed.
  - M3, library `__init__.py` rule inverted: 2 failed.
  - M4, composition sort without `order`: 20 failed.
  - M5, selection order reversed: 3 failed.
  - M6, `pagePlan` emitted for format 1: killed at module load (2 test files fail to load: "shape pack default@1: a shape
    pack has exactly the members ...").
  - M7, plan head inserted for an empty plan: 5 failed.
  - M8, plan placed after the source line: 9 failed.
  - M9, version 1 early return without the empty-plan guard: 1 failed.
  - M10, server+cli interface retention: `cli@1`'s `command-line` renamed `interfaces`, in both the TS and the JSON file
    so the byte test alone does not decide it. 8 failed, among them "keeps every server dimension and the default
    interfaces when the command-line pack is selected beside the server pack" and the service brief test.

## Summary

CONFIRM WITH EXCEPTIONS: 0 blocking, 7 notes. The code does what the repaired 2.69 text says. The notes are one latent
format-gate gap that no shipped pack reaches (1), a comment and two PR-body wording fixes (4, 6), a mutation-record coverage
statement (5), and form or follow-on remarks (2, 3, 7).
