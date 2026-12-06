# Review: syzygy-3efd.46 decision-record harvest code
Verdict: REVISE
Reviewed commit: e4ba6e4aebda3035a9e0c7963037214b30a35270
Reviewer: fresh-context general-purpose agent, 2026-11-30

Merge base: `e8f3152b3d525c9e2a295f9c58da7f6edaf5b30e` (`git merge-base origin/main e4ba6e4ae`). Worktree at the reviewed commit, `npm ci` run inside it.

## Checks run

- [Observed] `npm run check`: 271 test files passed, 6451 tests passed, 1 skipped, exit 0.
- [Observed] `python3 scripts/check_spec_reconciliation.py --check`: "7 of 7 predicates without FAIL; PASS". R6 has 2 pre-existing WARN rows (PWB pins, syzygy-2g0d), unrelated to this branch.
- [Observed] `python3 scripts/check_governance.py`: "22 OK, 17 WARN, 0 FAIL (39 checks)".
- [Observed] `scripts/count_polaris_effective_scenarios.py`: 39 requirements, 799 scenarios, equal to PROJECT-STATUS.md. 2.75 is still pending (no adoption row), so 2.73 is the effective text.
- [Observed] `git diff --quiet <base> HEAD -- apps/three-surface-poc/src/polaris-generation/dossier-render-provider-golden.test.ts` reports no change, and `git diff --name-only <base> HEAD -- apps` lists 0 files.
- [Observed] No shipped pack is of format 4: `shape-packs.ts` uses `SHAPE_PACK_FORMAT_V4` only in the type, the encoder, the refusal and the constant. So `declaresHarvester` is false for every shipped pack and `check.ts:342` returns undefined, so no member is added.

## Clause-by-clause (security first)

- [Observed] Gate position. `manifest-facts.ts:241-247` applies the secret-path test, then set-apart, then `rule.gate`, then path-not-citable, symbolic link, the path screen, consent and the read limit. So the gate sits right after set-apart and before every disposition that names a path. The `harvests.ts:230-234` gate returns `withheld` for `denied-path` and `unknown-extraction-class` (indeterminate and unplaced; `screen.ts:242-244`). It returns `otherClass` for any non-`.md`/`.mdx` final segment and any class other than `governance-text`. Gated candidates go to counts only and are never pushed to `unread`/`toRead`.
- [Observed] `complete` is `clean && disposed.withheld === 0` for decision records (`harvests.ts:292`), and `clean` is secretPathsLeftOut, unknown and valuesLeftOut all 0 (`:289`). `otherClass` does not affect it. This matches the text.
- [Observed] Bodies are read only through `readAdmittedText` (`manifest-facts.ts:263-283`). It returns Unknown for an excluded body (`secret-detector-match`, `active-content`) and for `redacted-body`.
- [Observed] Value checks are `valueRefusedBy` (`reference-tables.ts:151-152`): over 256 code units, a control character, a lone surrogate, or `screenBody(value) === 'secret-detector-match'`. They apply to the title, the status and the seed name (`harvests.ts:256-263, 274`).
- [Observed] Harvested strings appear only in `title.text`, `status.text` (cards) and `name.text` (seeds). Each sits in a member with `role: 'quoted-data'`. No `why`, fault or header interpolates body text; `harvestsUnknown` interpolates only the listing refusal reason.
- [Observed] Read order. `check.ts:338-342` runs `deriveReferenceTablesCounted` to completion, then `deriveHarvests(selected, packInputs, derivedTables.reads)`. Inside, `readLimit = max(0, min(100, 400 - reads))` and `reads` accumulates per harvest (`harvests.ts:236-243`).
- [Observed] Bounds: 8 harvests (`slice`, the rest go to `harvestsNotListed`); 100 files listed (the rest go to `filesNotListed`); 64 seeds (the rest go to `seedsNotListed`). There is no silent truncation: every slice has a count.
- [Observed] Headings: the `atxHeading` regexes (`harvests.ts:110-122`) implement the closing-sequence rule, so `# Use C#` gives `Use C#` and `## Status ##` gives `Status`. An empty first H1 gives `no-title` (`:157`). Fences come from `recognizeCodeContexts`/`isFencedAt`. Front matter and HTML comments are hidden (`:137-150`). A status that is a heading, a fence opener or a hidden line gives null (`:162-166`). Lines end at CRLF/CR/LF, the same model as `quote-locate.ts:67-79`, so the card line numbers agree with quotation verification.
- [Observed] Navigation: faults come in the order duplicate-key (on the way only), syntax, field-type, beyond-reader (`harvests.ts:178-210`), using the shared `READERS`, `DUPLICATES_INVALID` and `tooDeep`. A string entry is counted `untitled`, a nested list is never read, and each seed carries the file's class.
- [Observed] Unknown form: `check.ts:312` gives `harvestsUnknown(cause.reason)` where the listing is refused and the pack set declares a harvester. This mirrors 2.72's `referenceTables`.

## Mutation runs (rule 6), at e4ba6e4ae

Each mutant replaced one fragment once, ran `npx vitest run packages/polaris-dossier/src/harvests.test.ts packages/polaris-dossier/src/check.test.ts -t harvest`, then restored the file. `git status` was clean afterwards.

| Id | File | old -> new | Result |
|---|---|---|---|
| A gate-after-symlink | manifest-facts.ts | moved the three gate lines from after set-apart to after the `path-not-citable` and `symbolic-link` lines | SURVIVED (19 passed) |
| B indeterminate-as-otherClass | harvests.ts | `if (excluded === 'denied-path' \|\| excluded === 'unknown-extraction-class') return 'withheld';` -> `if (excluded === 'denied-path') return 'withheld';` | killed (4 tests) |
| C seed-name-outside-quoted | harvests.ts | seed `class: contentClass` -> `` class: `${contentClass} (${item.name})` `` | killed (2 tests, one in check.test.ts) |
| D readsUsed-ignored | harvests.ts | `let reads = readsUsed;` -> `let reads = 0;` | killed (3 tests) |

[Observed] The branch's own `cards-unsorted` equivalence claim is sound:
- `blobs` is sorted by the same `byCodeUnit`;
- `candidates` filters it in order, and `disposeCandidates` pushes `toRead` in that order;
- reads happen in `toRead` order and each read file yields at most one card, and only read outcomes carry cards;
- so the concatenation is already in path order (tree paths are unique).

## Findings

1. **blocking** — `packages/polaris-dossier/src/harvests.test.ts:90-107` (the gate fixtures), against `manifest-facts.ts:243-247`. [Observed] Mutant A survived. The gate can move after the `path-not-citable` and `symbolic-link` dispositions and no test fails. The code is correct today, but the security clause is unpinned. The Falsifier says no path outside governance-text is named "under any disposition", and the Case line asks to "vary each disposition ground against a decision-record candidate, including one the gate counts before it". The r1/r2 mutation records test only the set-apart side of the gate's position. [Inferred] A regression would name a non-governance symbolic link, or an over-long or control-character path, as Unknown on the report. That is the exact leak review finding 3 closed. Repair: add a candidate under the harvester's pattern that is a non-governance path of mode `120000`, and one whose path exceeds 512 code units or holds a control character. Assert they are counted (`otherClass`/`withheld`) and never named. Re-run mutant A and record it.
2. **note** — Scenario 1, third bullet (a draft quoting `Use PostgreSQL` from line 1 passes quotation verification). [Observed] No test exercises it: the strings `Use PostgreSQL`/`0002-use-postgres` occur only in `harvests.test.ts`, and no check-level test quotes a card. [Inferred] It holds by construction: `harvests.ts:96-108` and `polaris-generation-core/src/quote-locate.ts:67-79` share the CRLF/CR/LF line model. Repair: add a `check.test.ts` case that quotes a card's title text with its line and path and expects `quotation-verified`.
3. **note** — Scenario 3, second bullet ("the report, the check record and every finding are otherwise the bytes they are without that record"). [Observed] `harvests.test.ts:109-116` checks only the harvest JSON. `check.test.ts:1553-1557` compares the record's key set and the absence of the instruction text, not its bytes, and compares no findings. Repair: compare the report and record bytes with the member removed (instant and revision normalised), and compare the findings list.
4. **note** — `harvests.test.ts:95` against spec scenario 2. [Observed] The spec puts `token=placeholder1` on line 7 of `0006-keys.md`. The fixture `# Keys\n\n## Status\n\nAccepted\n\nnotes\n${PLANTED}\n` puts it on line 8. The outcome is the same (excluded whole), but conformance fixtures should follow the scenario literally. Repair: drop one line or amend the scenario.
5. **note** — Stale prose after the rebuild over 2.73 (`d333fff3b`). [Observed] The following still say the change is built over 2.72, and give the census as 457 to 463 (REQ-034) and 787 to 793 (Polaris):
   - `openspec/changes/dossier-decision-harvest/proposal.md:3,13,19`;
   - `README.md:9,15,21,23,26,31,40`;
   - `design.md:12-13,182`.

   The generated `SEMANTIC-DELTA.md` names predecessor 2.73 (row A-371) and carries "All 469 predecessor scenarios", so [Inferred] REQ-034 becomes 475 once the row lands. The Polaris total would then be the counter's figure at that time, not 793. Repair: update those lines to name 2.73, and re-derive the census with the counter.
6. **note** — `harvests.ts:134-142`. [Inferred, not exercised] `recognizeCodeContexts(text)` runs over the whole body, front matter included. A fence-opening line inside a front-matter block would therefore open a fence after the block that hides the rest of the record, which gives `no-title`. This is fail-closed (an Unknown, never a wrong card), and the text does not say whether front matter is excluded from fence recognition. Repair: state it in the text or the docstring, or run the recognizer from the end of the front matter, and pin the choice with a test.
7. **note** — `shape-packs.ts:134, 283-291`. [Observed] `injectedPacksRefusal` validates `encodeShapePack(pack)`, and the encoder emits only each kind's own members. So an in-memory `decision-records` harvester carrying an extra `format` is normalised and accepted on the injected route. Only `shapePackRefusal` over parsed JSON refuses it, as the test at `harvests.test.ts:305` does. This is inherited from 2.72's recognizers and the route exists only under test, so it is not a defect of this change. Recorded so the "refused in eight ways" claim is read as a claim about the parsed form.

## Not verified

- I did not run the full PROJECT-STATUS battery, `npm run check:all` (integration and e2e tiers) or the branch's own mutation driver. I re-ran only my four mutants.
- I did not re-run the build, delta or rebuild-proof scripts under `docs/evidence/syzygy-3efd-46/` to reproduce the spec bytes or the SEMANTIC-DELTA, and did not check its quoted digests.
- I did not check the spec text clause by clause against 2.73's carried lines, beyond reading the SEMANTIC-DELTA.
- I did not probe `readYaml`'s handling of `!!python/name:` beyond the passing test, or `walk.keyOf` for non-string keys.
- I did not compare the `.codex` and `.claude` SKILL.md files beyond confirming that both carry the same changed sentence. The files already differed in structure before this branch.
