# Review: syzygy-3efd.99 corpus v2 traits
Verdict: REVISE
Reviewed commit: e09a34f682dec1bd6211f53a01eac039550224f6
Reviewer: fresh-context general-purpose agent, 2026-11-30

Subject: `origin/agent/syzygy-3efd.99` at `e09a34f682dec1bd6211f53a01eac039550224f6`, diffed against merge base
`2f469ec2fec594c92bc940e93e7d6a33f566062f` (= `origin/main` at review time). Two commits: `704ef37ac` (the change) and
`e09a34f68` (row A-367). Eight files changed. Worktree `/home/orca/.tmp/rv99`, `npm ci` exit 0.

## Findings

1. **Blocking.** `.syzygy/governance/decisions/AGENT-ADOPTIONS.md:164` (row A-367, "What" cell). The stated revert,
   `git revert 704ef37ac9e50e403837bb6f2feb469f480c555f`, leaves the canonical governance check red.
   [Observed] In the worktree, `git revert --no-commit 704ef37ac` applied cleanly. The resulting tree equals the merge base in
   every path except the ledger (`git diff --cached --quiet 2f469ec2f -- . ':!…AGENT-ADOPTIONS.md'` succeeded). But
   `python3 scripts/check_governance.py` then reports `21 OK, 17 WARN, 1 FAIL`, where the head reports `22 OK, 17 WARN, 0 FAIL`.
   The failure is `FAIL CG-1a markdown links resolve … .syzygy/governance/decisions/AGENT-ADOPTIONS.md -> ../../../docs/polaris-generation/dossier-corpus-v2.json`.
   The row's relative link points at the file the revert deletes. The ledger is append-only, so a withdrawal row cannot repair a
   link inside A-367. Once this merges, the only fixes are a check failure or an edit to an adopted row.
   [Inferred] A-212 (line 94) uses the same relative-link form for v1, so the pattern is old. It does not fire there only
   because v1 was never withdrawn.
   Repair, before merge: make the link commit-pinned, as A-363, A-364 and A-365 do. Use
   `https://github.com/tzeusy-org/syzygy/blob/704ef37ac9e50e403837bb6f2feb469f480c555f/docs/polaris-generation/dossier-corpus-v2.json`.
   Alternatively, have the revert text name the link edit. Then repeat the revert trial with `check_governance.py`.

2. **Note.** `docs/polaris-generation/dossier-corpus-v2.json:16` (surveyNote) and `packages/polaris-dossier/src/corpus.ts:168-171`.
   Every entry that holds cli-entry also holds server-entry. [Observed] cli-entry holds for C04, C06 and C12, and all three are
   in the server-entry set {C01, C04, C06, C12, C13}. So no planned pass sees `cli@1` selected without `server@1` composed beside
   it. The format-2 rule is per trait ("held by one and lacked by another"), so it passes; it does not test composition. By
   contrast, library-entry holds alone for C02 and C03.
   [Inferred] A pass cannot tell `cli@1`'s page plan apart from its composition with the server pack. Repair: state this in
   surveyNote, or carry it as a v3 candidate: a CLI-only entry whose binary matches one of the six cli-entry forms.

3. **Note.** `packages/polaris-dossier/src/corpus.ts:151-160` and `packages/polaris-dossier/src/corpus.test.ts:166`.
   [Observed] The rule "an entry carries a trait stratum exactly where its trait holds" is checked only by the corpus test over
   the committed file. `corpusRefusals` does not check it: `grep -n "trait:" corpus.ts` returns nothing. So
   `dossier_corpus.mjs --check` would accept a v3 whose `trait:cli-entry` stratum disagrees with its survey. v1 had the same gap
   for `trait:server-entry`. Repair (optional): move the stratum/survey agreement into `corpusRefusals` for format 2, with a
   mutant case.

4. **Note.** `packages/polaris-dossier/src/corpus.ts:97`. [Observed] The survey key comes from the trait id through `camel(...)`.
   `shape-packs.ts:160` already holds the authoritative map `TRAIT_OF` (`'cli-entry': 'cliEntry'`, …), but does not export it.
   The two agree for all three traits today. [Inferred] A future trait id whose PackTraits key is not its plain camel case would
   make the corpus demand a key the structure record never emits. Repair (optional): export `TRAIT_OF` and use it, or assert
   that `camel(trait) === TRAIT_OF[trait]` in a test.

## Checks that held

- **Seal (check 1).** [Observed] `git diff --quiet 2f469ec2f HEAD -- docs/polaris-generation/dossier-corpus-v1.json` succeeded,
  so v1 is byte-unchanged. My own script hashed the sealed members of each file. The rule is SHA-256 of the sorted-key canonical
  JSON of `{entries, tiers, mechanismVersion, passBudget, passRule}` (`corpus.ts:36,90-91`), computed with Python
  `json.dumps(sort_keys=True, separators=(',',':'), ensure_ascii=False)`. It gave `b68e7826af426bf8e60d8e6f0b23b5aa41f8a88d46a44fe29217add160cc4f10`
  for v1 and `69f579d00afa05db95a76a7d153408c1c74a504060927f2b6eab1c69b6d2a255` for v2, equal to both files' `seal.sha256` and to
  `SEAL_V1` / `SEAL_V2` in `corpus.test.ts`.
  v1's goalposts read: "Changing a sealed member is a new corpus file (dossier-corpus-v2.json) with its own adoption row,
  applying to passes that start after it lands; this file is never edited in place". The branch follows that: a new file, row
  A-367, v1 untouched. v2's goalposts (line 478) name `dossier-corpus-v3.json`.
  Diff of v1 against v2: the top-level keys differ only by the added `supersedes` and `surveyNote` and the changed
  format/version/writtenOn/bead/status/basis/entries/passRule/seal. Within passRule, only `goalposts` differs. Within entries,
  the only changes are the added `cliEntry`/`libraryEntry` survey keys and the `trait:cli-entry`/`trait:library-entry` strata.
  `files`, `bytes`, `serverEntry`, `docsTree`, `rootReadme` and `packages` are identical for all 13 surveyed entries.
- **Survey truth (check 2).** I read `gh api repos/<o>/<r>/git/trees/<sha>?recursive=1` at each pinned commit, for all 13
  public entries. None was truncated. My own matcher (`traits.py`) is not the repository's code. It applies the 2.69 clause in
  `openspec/changes/dossier-cli-library-packs/proposed/polaris-generation/spec.md:68`: "`cli-entry`, version 1, matches … a file
  named `main.rs` whose parent directory is named `src`; a file whose name ends in `.rs` and whose parent directory is named
  `bin` and lies directly inside a directory named `src`; a file named `main.rs` whose parent directory lies directly inside a
  directory named `bin` that lies directly inside a directory named `src`; a file named `__main__.py`; a file named `main.go` at
  the top level of the tree; or a file named `main.go` whose parent directory lies directly inside a directory named `cmd`.
  `library-entry`, version 1, matches such a path that is a file named `lib.rs` whose parent directory is named `src`, or a file
  named `__init__.py` whose parent directory lies directly inside a directory named `src`." It also excludes the example
  segments. I judged the vendored, generated and tests exclusions by eye over every listed hit. [Observed] Results:
  - C01 redis: cli 0, lib 0.
  - C02 requests: lib `src/requests/__init__.py`.
  - C03 ripgrep: cli 0, lib 9 (`crates/*/src/lib.rs`).
  - C04 caddy: cli `cmd/caddy/main.go`, lib 0.
  - C05 excalidraw: 0 / 0.
  - C06 kubernetes: cli 18 (for example `cmd/cloud-controller-manager/main.go`, none under `vendor/`), lib 0.
  - C07 terraform-aws-vpc, C08 gitignore, C09 rust-lang/rfcs: 0 / 0 each.
  - C10 hutool: 0 / 0.
  - C11 pesconvert: 0 / 0.
  - C12 butlers: cli `src/butlers/connectors/live_listener/__main__.py` and `whatsapp-bridge/cmd/bridge/main.go`; lib
    `src/butlers/__init__.py`.
  - C13 syzygy: 0 / 0.

  Every recorded `cliEntry`/`libraryEntry` matches, and my files/bytes totals equal each survey's. The counts are server 5,
  cli 3, library 3, none 6, as claimed. Running the repository's own `dossier_corpus.mjs --survey` for C03 and C12 reproduced
  their survey objects exactly. The server-entry values were not re-derived independently; they equal v1's.
- **Format-2 rule (check 3).** [Observed] `surveyedTraits` (`corpus.ts:99-102`) reads `SHIPPED_PACKS[*].selectedBy.trait`,
  skipping `null` (the default pack). For format 2 that gives server-entry, cli-entry and library-entry, and the corpus then
  requires each to be both held and lacked (`:168-171`). Rule-6 mutants, each run on `corpus.test.ts` and restored, all killed
  (exit 1); tree clean afterwards:
  - M1: v2 branch never taken.
  - M2: lacks-check removed.
  - M3: holds-check removed.
  - M4: packs filtered to server.
  - M5: survey keys hard-coded.
  - M6: `cli@1` `selectedBy` renamed to `cli-main` in `shape-packs.ts`. The v2 file then refuses, which shows the rule is
    derived from the selectors rather than restated.
  - M7: trait values not recorded.

  The rule is sound for what it claims, marginal per-trait coverage; see finding 2 for what it does not claim.
- **A-367 (check 4).** [Observed] The row has 7 cells, like the header: Id, Date, Commit, What, Why, Revert, Tag (`—`). Its
  commit `704ef37ac9e50e403837bb6f2feb469f480c555f` is on the branch (`git log 2f469ec2f..e09a34f68`). A-367 appears on no
  other fetched origin ref, and A-366 is held by `agent/syzygy-3efd.47` and `-spec`, as the row says. The revert restores
  code and data exactly, but see finding 1.
- **Reader inventory (check 5).** [Observed] `sha256sum` gives `5ef4fb4f…3568` for `corpus.test.ts` and `79122a25…d613` for
  `corpus.ts`, equal to the new `REVIEWED_SOURCES` entries. The file holds exactly two 64-hex pins, and the diff moves exactly
  those two (4 `±` lines); no other pin moved.
- **Tests (check 6).** [Observed] `corpus.test.ts` + `ci-selection.test.ts`: 72 passed. `npm run check`: exit 0, 265 files,
  6279 passed, 1 skipped. After `npm run build`, `node scripts/dossier_corpus.mjs --check` prints "dossier-corpus-v2.json:
  valid (14 entries, 0 refusal(s))", and `--check --file …-v1.json` likewise. `check_governance.py` at head: 0 FAIL.
