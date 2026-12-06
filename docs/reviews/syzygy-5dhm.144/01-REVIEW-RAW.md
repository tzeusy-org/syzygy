# Review: Polaris benchmark protocol v4 (syzygy-5dhm.144)
Reviewed commit: 9a5e01d09
Verdict: REVISE
Reviewer: fresh-context subagent

Scope: `git diff origin/main...9a5e01d09` (21 files, +2165/-1), each v4 part compared with its v3 sibling, against
acceptance criteria A-F of the brief. Adversarial inputs and mutants were run in
`/home/orca/.tmp/w-syzygy-5dhm.144/rev/`; every mutated file was restored and checked by digest and `git status`.

## Findings

### 1. blocking: the derived-shown scope boundaries are untested, and the scope reaches tables the scope note did not compute

Evidence:
- `scripts/benchmark_claim_sample_v4.py:207-208` closes a scope at a heading of its level or above, and `:188-191`
  clears scopes at a page break. [Observed] Mutant M4 (`scopes[-1][0] >= level` changed to `>`) and mutant M5 (page
  break no longer clears `scopes`) both **survive** `--selftest`, and the integration test only runs that selftest plus
  one case with no scope end in it. The selftest's "a scope crossed a page break" check
  (`:433-434`) tests a prose sentence, and prose never takes a scope basis, so it cannot fail for this reason. The table
  row after the page break (`:435-436`) is checked for its text only, never for its basis.
- `:170` records a scope at the level of the nearest heading *above* the note. [Observed] Under `# Page`, a scope note
  followed by `## Author section` and an author-written table gives that table's row the scope basis
  (`Table under "Author section": ...` with basis `Computed by Syzygy ... revision ...`). Real dossier pages put the
  note directly under the page's `h1` (`apps/three-surface-poc/src/polaris-generation/dossier-atlas.ts:36,46`), so on
  such a page every later table row of the page carries the exemption, whatever produced it.
- [Observed] A scope note before any heading is level 0, and no heading closes it (`0 >= level` is never true). It lasts
  until the page ends, past every heading. BENCHMARK-v4.md:112 says "to the next heading at its level or above", which
  does not cover this case.

Why it matters (criterion B, rule 6): these two predicates set how far the exemption reaches, and the exemption is the one
v4 change that moves the truth term. They are frozen with no test that fails when either one changes.

Repair: add selftest cases that fail under M4 and M5: a table row after a same-level heading, and a table row after a
page break, each asserting `basis == []`. Then narrow the scope to the tables that follow the note within the same
section (close it at the *next heading of any level*), or bind it to the table the renderer emits right after the note.
Decide and write down what a level-0 scope does.

### 2. should-fix: the note cutter is broader than the protocol says, and removes plain-arm prose from the population

- Protocol, BENCHMARK-v4.md:111: "a derivation note (`Evidence:`, with `Derived by Syzygy` or a bracketed label before
  it, to the first `revision <commit>.`)".
- Code, `scripts/benchmark_claim_sample_v4.py:84`: `NOTE_START = re.compile(r'(?:Derived by Syzygy\s+)?(?:\[(?:Inferred|Observed|Unknown)\]\s*)?Evidence:\s*')`.
  Both prefixes are optional and there is no word boundary. `:129-130`: with no `revision <hex>`, the note runs to
  the end of the line. (The docstring at `:12-13` says this; the protocol does not.)
- [Observed] `Evidence: the tests in tests/test_api.py show the client retries twice. The pool holds at most ten
  connections by default.` gives v3 two sentences and v4 **none**. A Markdown paragraph is usually one line, so one bare
  `Evidence:` (or `**Evidence:**`) in a plain text removes the rest of that paragraph from the population without any
  signal. [Observed] A table row whose first cell has such a note loses all its later cells, and the row drops below six
  words.

Repair: make the protocol text match the code, or (better) require the `Derived by Syzygy` / bracketed-label prefix, as
the protocol says. Count the notes cut and the words they remove, per arm, and report both. A note with no
`revision` should not swallow later sentences: end it at the first sentence end.

### 3. should-fix: `derivedShown` acts exactly like `supported` in the truth term; the protocol words understate this

- BENCHMARK-v4.md:124-126: "`derivedShown` counts among the 80 sampled claims and is neither supported nor an error, so a
  text that leans on it has fewer claims checked against the tree".
- `packages/polaris-dossier/src/benchmark-win-rule.ts:71-72`: `claimErrors = contradicted + notFound` and
  `claimErrorRate = claimErrors / sampled`. `benchmark-win-rule-v4.ts:127-131` feeds the same `sampled` (which
  includes `derivedShown`) to Fisher and Newcombe.
- So each `notFound` that becomes `derivedShown` lowers the error numerator by one and leaves the denominator at 80,
  exactly as a `supported` verdict would. For the rule this is not "neither": it is "not an error, counted in n". It is
  reported, so it is not hidden, but it does raise Polaris's truth term one-for-one.
- [Inferred] Replayed on v3's Redis tallies (`docs/evidence/syzygy-5dhm-143/redis-calibration/tallies.json`,
  `notfound-breakdown.json`), with every table-row and derived-block not-found treated as exempt: r1 goes from 8/80
  (loss, p 0.0033) to 2/80 against 0/80 (one-sided Fisher p about 0.25, no loss). r2 goes from 15/80 to 5/80 (p about
  0.029, still a loss). The rule was written after seeing which claims lost v3.

Repair: say plainly in the protocol that a derived-shown claim counts as a non-error inside n = 80. Or exclude it from n
and draw on until 80 checked claims are counted, which matches "fewer claims checked" and keeps the test's power honest.
Add a sentence disclosing that the rule was designed after the v3 errors it exempts were seen.

### 4. should-fix: "names only paths that exist" is passed by a basis that names no path the code recognizes

- BENCHMARK-v4.md:121: "3. names only paths that exist in the shared clone."
- `scripts/benchmark_claim_sample_v4.py:91-92,250-254`: only five fixed phrasings are checked (`source path X;`,
  `declared in X,`, `file text of X at`, `line N of X,`, `lists a file at X;`). [Observed] `shows_derivation`
  returns True for `Evidence: path src/absent.c; by rule foo version 1 at revision <rev>.` (the path is not in a listed
  phrasing) and for a basis that names no path at all. Every scope basis names none, so condition 3 is empty for every
  table row.
- [Observed] `.git/config` passes, because `--tree` is the shared clone's work tree with `.git` in it. Absolute paths,
  `../` and a symlink out of the tree are refused correctly.
- [Observed] `DERIVATION` (`:90`) matches ordinary prose: `As a rule of thumb version 2 is used; see revision <rev>.`
  is True.
- [Observed] Mutant M12 (check only `PATHS[:1]`) is killed, but no fixture uses `declared in`, `file text of` or
  `lists a file at`, so dropping those three patterns would survive.

Repair: state condition 3 exactly as the code applies it ("every path named in one of these five phrasings"). Exclude
`.git/`. Add one selftest fixture for each phrasing.

### 5. should-fix: the exemption is a text pattern with no provenance, so in practice only the Polaris arm can earn it

- [Observed] Model-written prose `The retry count is seven for every client call. Evidence: label Observed; derived by
  rule made-up version 9 at revision <rev>.` gets a basis that passes `shows_derivation`. Nothing ties a note to
  Syzygy's renderer (the renderer's notes are in `dossier-atlas.ts:36`, `dossier-salience.ts:57,72` and others), so a
  dossier author's prose or an author-written table under a scope note (finding 1) is exempt too.
- BENCHMARK-v4.md:126-127 says "The rule is the same for every arm: a plain text that wrote such a note would earn it
  too." That is true of the rule as written. In practice the plain arm's prompts (`benchmark-v4/plain-author.txt`,
  `plain-revise.txt`) never tell it the form or the shared clone's 40-hex commit, so only one arm can earn the
  exemption. The protocol does not disclose this.

Repair: disclose the practical asymmetry in Limits. Better, keep the HTML provenance through conversion
(`derived-mark` / `map-note` / `ev` classes in `dossier_site_to_text.py`) and exempt only notes Syzygy rendered.
Either way, report `derivedShown` split by note kind (own note against scope basis).

### 6. should-fix: tables are bounded by blank-line runs, so adjacent tables merge and their cells are mislabeled

- `scripts/benchmark_claim_sample_v4.py:212-224`, docstring `:18-19`: "A table is a run of `|` lines with only blank
  lines between them". `dossier_site_to_text.page_text` writes every row as its own line with a blank line between
  rows, so in the Polaris text a table has no visible end.
- [Observed] Two tables separated only by blank lines (` | A | B`, a row, ` | C | D`, a row) give
  `Table under "": A: C; B: D` (the second header drawn as a claim) and `A: p six seven; B: q eight nine ten` (the
  second table's cells under the first table's column names). A mislabeled row can come back `contradicted` or
  `not-found`, and the Polaris text has more tables than the plain one.

Repair: have the converter mark a table's end (for example, one non-`|` line after `</table>`, which is part of the
frozen set anyway), or detect the header by `<th scope="col">`. Add the adjacent-table case to the selftest.

### 7. should-fix: bead item 4 (model ids per session) is left Unknown for the dossier's sessions, though they can be read

- BENCHMARK-v4.md:86-94 says the per-session model of a dossier run is Unknown (`no-per-session-model`), and that
  recording it "needs an amendment of the session-usage requirement".
- `packages/polaris-dossier/src/session-usage.ts:119` already reads `message['model']` from every transcript entry
  of a launched run's sessions, in the run's agent homes. A benchmark script, which no dossier requirement binds,
  could list the distinct model ids per role from the same transcripts without changing the close record. Marking it
  Unknown is honest (VIS-2), but the bead asked for the ids to be recorded, and they can be.

Repair: add a frozen helper that lists the model ids per role from the run's transcripts (ids only, no text) and
feeds `models.polaris`. Otherwise say why the operator may not read them.

### 8. should-fix: two statements are labeled [Observed] without an observation

- BENCHMARK-v4.md:156: "[Observed] ... The dossier names the shared clone's commit as its revision." No v4 run exists,
  since every session starts after the freeze (`:147`). The claim follows from code (`packages/polaris-dossier/src/polaris.ts`
  `setUp`: `chosen = { label: \`clone-…\`, commit }` from the clone's HEAD), which makes it [Inferred].
- BENCHMARK-v4.md:158: "[Observed] File modes are not kept: every file of the shared clone is mode 100644". This comes
  from code (`benchmark_screened_clone_v4.py:103`); the selftest never checks a mode. "so the dossier cannot see which
  files were executable" is also an inference.
- The quantitative citations I checked do hold: 1,861 against 1,643 (v3 `calibration-result.json` disclosures),
  6 of 8 and 9 of 15 (`notfound-breakdown.json`), 61,425,872 and 45,842,536 (`subject.json`), benchmark sessions
  totalling 20,863,917 ("about 21M"), 129 files for C02 (`dossier-corpus-v2.json`), and 11 × 240M = 2.64B.
  "Cache reads dominate ... most of 61.4M and 45.8M" (`:98`) cites no source in the protocol. I did not trace it.

Repair: relabel both as [Inferred] with their code anchors, or observe them on the calibration and cite the record.
Give a source for the cache-read sentence.

### 9. should-fix: the clone builder's determinism test cannot fail on a wall-clock date, and the builder trusts its input tree

- [Observed] Mutant C5 (drop `GIT_COMMITTER_DATE`) **survives**. The selftest's two `make` calls (`:137-140`) run in
  the same second. Separately, I [Observed] the unmutated builder give the same commit id for two builds 2.1 s apart, so
  the code is deterministic, but no test pins it. C4 (rehash comparison removed) also survives. That check is only a
  defence and is not exercised. C1 (first hash without `--no-filters`) survives as an equivalent mutant, because
  `.git/info/attributes` already unsets every filter.
- [Observed] A file whose name starts with `"` makes `git hash-object --stdin-paths` fail ("line is badly quoted"),
  so the build is refused. That fails closed, but a legitimate subject with such a name cannot run.
- SEC-5: nothing in the builder weakens screening (the input is the screened tree, symlinks and `.git` are refused,
  nothing runs). But `--tree` is any directory, and `--policy-sha256` is only written into the commit message. Passing
  the raw clone by mistake would succeed, so the SEC-5 guarantee rests entirely on the operator.
- Empty directories are copied into the work tree but not the commit. Readers and the counts file see them; a
  Git-based reader does not.

Repair: pin a literal expected commit id for the selftest tree (rule: expected values are literals). Take the
screened-tree build output or manifest as an input, and refuse unless the tree's file count and bytes equal it. Use
`-z` index input, or refuse quoted paths explicitly. Leave out or refuse empty directories.

### 10. note: the budgets are still declarations with no counting mechanism

- BENCHMARK-v4.md:69,99-101. The dossier's brief states the budget as "N tokens" with no unit
  (`packages/polaris-dossier/src/brief.ts:422`), so the author is not told the counted unit. Nothing enforces the
  40M per-subject or the 2.64B corpus figure, and no script keeps the running total that "stops starting new subjects".
  The declared run budget rises from 30M to 100M without a stated reason. v3 lost cost at 19× and 14×, and a larger
  declared budget may change how much the author spends.

Repair: add a small frozen ledger script that sums the four kinds from the session logs and the run's `sessionUsage`
and says stop or continue. Give the reason for 100M.

### 11. note: blindness; headings now reach the checker with every row, and near-duplicate arms are interleaved

- `:221-223` prefixes every row with its heading. Headings are scrubbed for "Polaris"/"dossier" but not for "Syzygy",
  which the renderer uses in headings (`dossier-site.ts:2455` "Derived by Syzygy: top-level directories"). I found no
  table directly under such a heading, so this is a risk, not an observed leak. v3 already let the "Computed by Syzygy"
  sentences through, and v4 does not change that.
- The sensitivity arm and `equal-reach` are the same session's first and revised texts. In the checker input
  (`checker_input`, no cross-arm dedupe) and the grader input they appear as pairs of near-identical sentences and
  answers, which marks them as related arms. The basis never reaches the checker. [Observed] `checker_input` emits
  `{id, text}` only.

Repair: add `Syzygy` to the scrub or the leak list for headings. Disclose the pairing, or check the sensitivity arm
in its own checker session.

### 12. note: one validation predicate in the win rule is untested

- [Observed] Mutant T2 (drop the share check on `sensitivity.artifactAlone`,
  `benchmark-win-rule-v4.ts:237`) survives all 11 tests. T1, T3 and T4 are killed.

Repair: add a refusal case with `awarded > possible` in the sensitivity arm.

### 13. note: the exemption depends on renderer wording that is not frozen

- Whether a row is exempt depends on the exact note text the Syzygy renderer emits (`dossier-atlas.ts`,
  `dossier-salience.ts`, `dossier-rough-edges.ts`, ...). None of these is in the frozen set (BENCHMARK-v4.md:14-23).
  A renderer change between the calibration and the corpus pass, or within a pass, changes which claims are exempt.

Repair: record the Syzygy commit each dossier run used in the record, and refuse to compare or aggregate runs at
different renderer commits within a pass. Or add the note-emitting modules to the freeze.

### 14. note: smaller parser edge cases

- [Observed] The `fenced` state is not reset at a page break (`:188-197`). An unclosed fence on one page drops every
  later page, and that is not reported.
- [Observed] With several notes in one sentence, a later note can attach to a fragment under six words and be
  dropped (`... total Evidence: ... revision R. and Evidence: ... revision R.` keeps only the first note). The
  first note is usually enough.
- Setext headings (`Title\n=====`) are read as prose in both arms.
- The integration test's header comment (`benchmark-v4-scripts.test.ts:9`) says each selftest "holds its own fixtures and
  mutations". Only the screened-tree script's selftest runs mutations.

### 15. note: what holds

- A: items 2 (one shared clone, dossier started with `--clone`) and 5 (a bare "Polaris" scrub case, mutants M10 and
  M11 killed) are addressed mechanically, and the code matches the text. Items 1 and 3 match with the exceptions
  above, and item 4 with finding 7.
- The win-rule diff from v3 is only `derivedShown`, the sensitivity arm and the shared `tallyRefusals`. The terms,
  thresholds and weaker-run rule are byte-identical apart from the format strings.
- `benchmark_session_v4.mjs` differs from v3's runner only by the template directory and `--keep`, which refuses
  absolute and `..` paths and does not follow a symlink.
- `score_benchmark_v4.mjs` differs from v3's only by names and paths.
- `benchmark_v4_tally.py` differs from v3's only by the scrub import.
- Only `claim-checker.txt` changed among the prompts (counts file, the `Table under` form). The other eight are
  byte-identical to v3's.
- Follow-up asymmetry is now a stated design (BENCHMARK-v4.md:59-63), and the first-turn sensitivity arm is reported
  and never judged (`scoreBenchmarkV4` reads it only into `reported`).
- A loss is still a valid result. Nothing in v4 turns a loss into an exclusion.

## Commands run and results

All from the worktree at 9a5e01d09 unless noted; TMPDIR=/home/orca/.tmp/w-syzygy-5dhm.144.

- `python3 scripts/benchmark_claim_sample_v4.py --selftest` -> `selftest PASS`, exit 0
- `python3 scripts/benchmark_screened_clone_v4.py --selftest` -> `selftest PASS`, exit 0
- `python3 scripts/benchmark_tree_facts_v4.py --selftest` -> `selftest PASS`, exit 0
- `python3 scripts/benchmark_v4_tally.py --selftest` -> `selftest PASS`, exit 0
- `npx vitest run packages/polaris-dossier/src/benchmark-win-rule-v4.test.ts` -> 1 file, 11 tests passed
- `npx vitest run --project integration packages/polaris-dossier/src/benchmark-v4-scripts.test.ts` -> 1 file, 6 tests passed
- Adversarial population and derivation inputs (`rev/adv.py`, `rev/adv2.py`, `rev/adv3.py`), results quoted in
  findings 1, 2, 4, 5, 6 and 14.
- Sampler mutants (`rev/mut.py`, `rev/mut2.py`, each restored in a `finally`; file sha256
  `9ef29575591461c20938969e54b70ddc3f9dfef424f45a036664d54b70e98445` before and after):
  M1 path existence unchecked KILLED; M4 scope survives same-level heading SURVIVED; M5 page break keeps scopes
  SURVIVED; M6 contradicted may be derivedShown KILLED; M7 prose takes scope bases KILLED; M8 revision not required
  KILLED; M9 header row drawn KILLED; M10 bare-Polaris pattern removed KILLED; M11 always capitalize KILLED;
  M12 only first PATHS pattern KILLED.
- Win-rule mutants (`rev/mutts.py`, restored in a `finally`): T1 sensitivity claims unvalidated KILLED; T2 sensitivity
  shares unvalidated SURVIVED; T3 derivedShown counted as error KILLED; T4 reported derivedShown swapped KILLED.
- Clone-builder mutants (`rev/mutclone.py`, restored in a `finally`): C1 first hash with filters SURVIVED (equivalent);
  C2 no info/attributes KILLED; C3 symlink check dropped KILLED; C4 rehash comparison dropped SURVIVED; C5 committer
  date not fixed SURVIVED.
- Determinism across time (`rev/det.py`): two builds 2.1 s apart -> same commit
  `fc51af8ab8b8f80a1d633973a469b89198a9f0d6`. A path beginning with `"` -> refused (`line is badly quoted`).
- `git status --short` after every mutation run: empty (the tree was clean before this file was written).
- v3 figures re-derived from `docs/evidence/syzygy-5dhm-143/redis-calibration/{calibration-result,tallies,notfound-breakdown,subject}.json`
  and `docs/polaris-generation/dossier-corpus-v2.json`, as cited in finding 8.
