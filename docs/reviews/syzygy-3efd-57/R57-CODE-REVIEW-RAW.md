# Review: syzygy-3efd.57 live scorecard tooling
Verdict: REVISE
Reviewed commit: 013efe9acb0d204b27a78c7330f47ec97fe92e46
Reviewer: fresh-context general-purpose agent, 2026-12-06

Diff base: `git merge-base origin/main 013efe9a` = 5c361c8b091f4c5ffed7d5c35d34c18916015a7e. 17 files, +1914/-1, three commits
(632663daf, 9c3919b9c, 013efe9ac). Worktree detached at the reviewed commit; `npm ci` and `npm run build` run there; probes run in a
scratch directory (/home/orca/.tmp/rv57/s) against copies of the fixtures, through `node scripts/dossier_live_scorecard.mjs`, with
`strace -e openat` where the question was whether a file was opened.

## Probe results (check 1)

| Probe | Result | Opened? |
|---|---|---|
| `--record p/run-x.agents/<run>/record.json` | refused `path-through-private-directory`, exit 1 | no openat of the path (strace, 0 hits) |
| leaf symlink `l1/<run>/record.json -> ...` | refused `NotARegularFileError` (O_NOFOLLOW) | opened with O_NOFOLLOW, ELOOP |
| directory-component symlink `l2/<run> -> ../fx/runs/<run>` | **read and scored**, exit 0 | yes |
| directory symlink into `run-x.agents`: `l3/<run> -> ../p/run-x.agents/<run>` | **read and scored**, exit 0 | yes, file inside run-x.agents |
| `..` plain: `fx/grades/../runs/<run>/record.json` | read and scored (not refused) | yes |
| `..` through a link: `d4/l/../<run>/record.json`, `d4/l -> p/run-x.agents/sub` | **read and scored** | yes: `openat("d4/l/../run-aaa.../record.json", O_NOFOLLOW)` = 20, a file inside run-x.agents |
| `--grade p/run-x.agents/g.json`, `--questions p/run-x.agents/q.json` | **read and scored**, exit 0 | yes, 2 openat hits in run-x.agents |
| non-UTF-8 record (`\xff`) | refused `TypeError` | read, then refused |
| 20 MB record (bound 16 MiB) | refused `BoundedJsonError` (PastBoundError subclass) | refused from fstat size: largest read() in the trace 108,636 bytes (module loading) |
| 70 KB grade (bound 65,536) | refused `BoundedJsonError` | refused from size |

Canary: all six fixture runs with three grades scored; the output was searched for `canary` (fixtures carry `CANARY-CLONE-PATH`,
`CANARY-COMMAND-TEXT`), `/fixture`, `.syzygy`, `github`, `How do`: 0 hits; and for the first 30 characters of every question text in the
frozen file: 0 of 20. A questions file with a non-slug shape key `CANARY SECRET-ish text from questions` was echoed verbatim in the
refusal (finding 4).

## Mutants (check 2, rule 6)

Each applied alone to the reviewed source, `npx vitest run packages/polaris-dossier/src/live-scorecard.test.ts`, source restored, tree
clean after (`git status --short` empty).

| Id | File | old -> new | Outcome |
|---|---|---|---|
| M1 | live-scorecard.ts:175 | `? { label: 'Unknown', why } : ...` -> `? { label: 'Inferred', value: 0 } as Share : ...` | killed, 3 failed / 18 |
| M2 | live-scorecard.ts:210 | drop `&& policy.sha256 === facts.policy.sha256` | killed, 1 failed |
| M3 | live-scorecard-read.ts:15 | `\.(?:agents\|sessions)$` -> `\.(?:agents)$` | killed, 1 failed |
| M4 | live-scorecard.ts:224 | `answered: mark === 'answered' ? 1 : 0` -> `answered: mark !== 'missed' ? 1 : 0` (credit partial) | killed, 2 failed |
| M5 | live-scorecard-read.ts:18 | `followLink: false` -> `followLink: true` | **survived**, 18/18 pass |
| M6 | live-scorecard-read.ts:20 | delete the strict-UTF-8 throw | survived, 18/18 (likely still refused downstream by parseBoundedJson(undefined); not confirmed) |
| M7 | live-scorecard-read.ts:33 | check only the parent directory name | killed, 1 failed |

Policy admission probed directly: records bound to v1 (path v1), to a v5 path at v4's digest, and to the v4 path/version at v3's
digest were all listed `policy-not-admitted`, 0 scored. The three admitted digests equal `sha256sum` of the v2, v3 and v4 files at the
reviewed commit and at origin/main.

## Checks

- `npm ci`: exit 0. `npm run check`: exit 0, 280 test files, 6627 passed, 1 skipped; the provider golden
  (`dossier-render-provider-golden.test.ts`) is in the unit population and passed.
- `python3 scripts/check_governance.py`: exit 0, "22 OK, 17 WARN, 0 FAIL (39 checks)".
- Product surface: `git diff --quiet 5c361c8b 013efe9a -- apps/ openspec/ .syzygy/ packages/polaris-dossier/package.json` is clean;
  every changed path is under `packages/polaris-dossier/src/`, `scripts/dossier_live_scorecard.*` or
  `docs/evidence/syzygy-3efd-57/`. The only edit to an existing file is the `cli.test.ts` source census gaining the two new modules,
  which also puts them under its no-network import sweep.
- No `child_process`, `spawn`, `exec`, `fetch`, `homedir`, `process.env` or `http` in the two modules or the script.

## Findings

1. **blocking** — `packages/polaris-dossier/src/live-scorecard-read.ts:30` and `:47`; claim at `scripts/dossier_live_scorecard.mjs:14`.
   The private-directory refusal is applied to `--record` paths only. `--questions` and `--grade` paths through `run-x.agents/` were
   opened and scored (strace: 2 openat hits inside `run-x.agents`). The script header says it "opens no run-*.agents or run-*.sessions
   directory", and the bead's shared rule is "never open a run-*.agents/ directory". Repair: apply the same check (one helper) to every
   path the reader opens, questions and grades included, and add a refusal test for each. [Observed]

2. **blocking** — `packages/polaris-dossier/src/live-scorecard-read.ts:33-34`. The check is lexical (`path.resolve(...).split`), and only
   the leaf is opened with O_NOFOLLOW, so a symlinked directory component or a `..` after a link reaches a file inside a `run-*.agents`
   directory: `l3/<run> -> ../p/run-x.agents/<run>` and `d4/l/../<run>/record.json` with `d4/l -> p/run-x.agents/sub` were both read and
   scored. Plain `..` is not refused either (harmless alone, but it is what lets the lexical and kernel paths diverge). Repair: refuse
   any `..` segment, then resolve the parent directory with `fs.realpathSync` and run the private-directory test over the real path
   (and keep O_NOFOLLOW on the leaf); or refuse any path whose `realpath` of the parent differs from its lexical resolve. Test with a
   directory link into a `run-*.agents` fixture. [Observed]

3. **note** — `packages/polaris-dossier/src/live-scorecard.ts:242-243`, `:250`, `:267-273`, and the per-kind totals at `:246-249`. A run
   whose pin differs from the corpus commit is scored and pooled into its entry's `answeredShare`, the per-kind shares and the corpus
   share. The fixture output shows it: L1 has `scoredRuns: 2, pinMatchingRuns: 1`, both graded, share 0.75 over both. The per-run
   `pinMatchesCorpus` and per-entry `pinMatchingRuns` disclose it, but the corpus block and `byKind` carry no pin count at all, so a
   reader of the corpus share cannot tell it mixes commits. This bites the first real case: syzygy-fnry.22 pinned ripgrep at
   `178cc027...` while L1 freezes `4e588dd8...`, so those runs (if their policy is admitted) would pool under L1 silently at corpus level.
   Repair: compute the entry, kind and corpus shares over pin-matching runs only and report pin-differing runs as a separate tally (or
   at least add `pinMatchingRuns` / `pinDifferingGradedRuns` to the corpus and kind rows). [Observed]

4. **note** — `packages/polaris-dossier/src/live-scorecard.ts:76` against `scripts/dossier_live_scorecard.mjs:11` ("the reasons are
   printed, never an input's text"). A non-slug shape key in the questions file is echoed with `JSON.stringify(shape)`; probed with
   `CANARY SECRET-ish text from questions`, printed verbatim. Low risk (the questions file is repository-owned), but the stated rule is
   broken. Repair: name the shape by index (`shapes key 3 is not a slug`). [Observed]

5. **note** — `packages/polaris-dossier/src/live-scorecard.test.ts:167-190` and the mutation record
   `docs/evidence/syzygy-3efd-57/mutation-2026-12-06.json`. Nothing pins the reader's no-link, strict-UTF-8 or size refusals: M5
   (`followLink: true`) survives all 18 tests, and the record's two reader mutants (M06, M07) cover only the directory regex and the
   run-directory check. Repair: add a leaf-symlink, a non-UTF-8 and an over-bound fixture to the refusal tests (built in `beforeAll` in
   a temp directory), and add the M5/M6 mutants to the record. [Observed]

6. **note** — `packages/polaris-dossier/src/live-scorecard.ts:241-243`. An entry with no graded run prints `questions: 0, answered: 0,
   partial: 0, missed: 0` beside `answeredShare: {label: 'Unknown'}`. The share is correctly Unknown, but a consumer reading `answered`
   reads a zero. Repair: emit the tallies only when `gradedRuns > 0`, or set them Unknown with the same reason. [Inferred: misread risk,
   not observed in a consumer]

7. **note** — duplication with syzygy-5dhm.21. `packages/polaris-generation-core/src/question-file.ts:5` describes itself as "the one
   place the reader questions of a Polaris dossier are written", and the run record already carries a `questionFile` binding
   (`run-record.ts:66`, REQ-polaris-generation-033 v2.27, A-225). This change adds a second, separately digested set of per-shape reader
   questions and a separate grading protocol, and the scorecard neither reads nor reports the run's `questionFile` binding. They serve
   different purposes (5dhm.21: author-facing public topics plus held-out comparison keys per subject; here: grader-only per-shape
   questions), and no code is duplicated, but neither file mentions the other. syzygy-fnry.22 is a run-and-audit task with no tooling;
   no overlap beyond the shared ripgrep repository (finding 3). Repair: one sentence in `scripts/dossier_live_scorecard.json`'s
   `status` (and the module doc) saying how this instrument relates to the question file, and optionally carry the run's
   `questionFile.sha256` into each scored run row. [Observed: files read; Inferred: that the relation is undisclosed rather than
   recorded elsewhere, from a search of the two files only]

8. **note** — `scripts/dossier_live_scorecard.mjs:7` promises `--check` prints "corpus entries and question counts"; the output
   (`:51-54`) gives the entry count and the kind list, no question counts. Repair: print per-shape question counts, or fix the
   comment. [Observed]

9. **note** — `packages/polaris-dossier/src/live-scorecard.ts:198` and `:208-211`. A grade for a run that is then not scored (policy
   not admitted, repository not in corpus) is accepted and silently unused; it counts only in `supplied.grades`. Repair: list such grades
   in `notScored` or a `gradesUnused` count. [Observed by reading; not probed]

10. **note** — `packages/polaris-dossier/src/live-scorecard.ts:24`, `:123`, `:188`, `:201`. A record of an unlisted execution-record
    format (a future `/3`) refuses the whole score rather than being listed as not scored. Fail-closed, so acceptable; a stated choice
    would help the next format bump. [Observed by reading; the test at live-scorecard.test.ts:204 pins the refusal]

## Correctness (check 2), confirmed

- Unknown versus zero: an entry with no scored run is Unknown `no-scored-run`, with scored but ungraded runs Unknown `no-graded-run`,
  a kind with no graded question Unknown; an all-missed grade gives Inferred 0. M1 killed. [Observed]
- Policy admission is fail-closed on exact path, version and digest: v1, a v5 path, and a v4 path at the wrong digest all not scored.
  M2 killed. [Observed]
- `projectCostLedgerRow` is called with `runId`, `closedAt` and only the `stepMeasures` / `sessionUsage` members the record owns
  (`Object.hasOwn`), so absent members keep the ledger's own `not-recorded` reasons; elapsed, tokens and paired review rounds come
  from the projection, not a second reading. [Observed: live-scorecard.ts:139, cost-ledger.ts:69-87]
- Share: `Math.round(answered * 10000 / questions) / 10000`, partial counted and never credited (M4 killed). [Observed]

## A-384 consistency (check 3)

[Inferred] Consistent. The change adds no page family, brief text, render path, schema or specification; the design's page and
component disposition tables (origin/main `openspec/changes/polaris-lean-rescope/design.md`, "Page families and component
disposition") are untouched, the questions never reach an authoring brief, and the A-384 bead comment ("Keep the distinct pursuit,
calibration, replay or comprehension evidence. Any public corpus or provider run retains its current authorization and recorded
measurement gate") is honoured: the tool starts no run. The questions are worded per reader task, not per page, so they survive the
rescope's page retirements.

## Never (check 5)

[Observed] No consent command run; no network; the owner's state root was not read (no real run record was opened; only fixture copies
in the scratch directory). The new modules import no network or process module (grep, and the `cli.test.ts` sweep passed).

## Not verified

- `npm run check:all` (integration, e2e and the governance battery from PROJECT-STATUS.md) was not run.
- No real Execution Record was scored; field paths are checked against `run-record.ts` and the fixtures only.
- M6's survival was not traced to whether a non-UTF-8 file is still refused downstream (the end-to-end probe was refused as `TypeError`
  with the check present).
- The fixture records (244 and 44 lines) were spot-read, not read in full; `check-record-read.ts` was read only along the read path.
- Whether this tooling needs its own `AGENT-ADOPTIONS.md` row was not checked (brief: agent ruling, local tool).
- Windows path separators and case-insensitive file systems were not considered.
