# Size and coverage code review 1: dispositions

Review: `R47-CODE-REVIEW-RAW.md` in this directory, verdict `CONFIRM WITH EXCEPTIONS` (line 2), over `478d0410d`, with no blocking finding and seven notes. One round; no confirmation review follows (D10).
The repairs are in `8f752709d` on `agent/syzygy-3efd.47`, and one more test in `953cd9596`. The mutation records are in `docs/evidence/syzygy-3efd-47/`: round 1, `size-coverage-mutation-r1-2026-11-30.json`, run at `478d0410d` (53 mutants, 43 killed), and round 2, `size-coverage-mutation-r2-2026-11-30.json`, run at `a77988467` (56 mutants, 54 killed, 52 of them by an assertion; one equivalent, `sc-secret-dir-named`; one survivor, `sc-private-total-zero`), and round 3, `size-coverage-mutation-r3-2026-11-30.json`, run at `953cd9596` after a test for that survivor (1 mutant, 1 killed).

## 1. Note: no delta in the fixture has a base of a different size

Repaired. `git-object-reader.test.ts` "gives a delta its result size where its base is a different size, in an offset-delta and a reference-delta pack" commits a third `big.txt` of 14,301 bytes over the 10,701-byte ones, repacks it both ways, requires at least one deltified `big.txt` whose base differs in size, and expects each such delta and its base at their literal sizes. "gives a hand-built reference delta its 12-byte result size, not its loose 10-byte base's" adds a second, hand-built case. Round 2 kills `gor-delta-base-size` (the reviewer's M6) and `gor-ref-id-unskipped`, which survived round 1.

## 2. Note: the directory test in the naming guard is subsumed

Answered, with a comment. The test at `size-coverage.ts` (`groupNamed`) is kept as defence in depth, and a comment now says the all-secret drop already removes every group under a matched directory. The mutation record lists `sc-secret-dir-named` (the reviewer's M3b) as equivalent, with that reason.

## 3. Note: a private render still calls `blobSizes([])`

Repaired. `renderSizeMap` calls `blobSizes` only where the list of files to size is not empty, which it always is in a private repository, so the object store is not opened for sizes there. Round 2 adds `rd-empty-list-read`, which restores the empty call.

## 4. Note: the private render test does not show that no size is read

Repaired. The private render test now opens every reader through a wrapper that records each `blobSizes` argument and answers 987654321 for every id. It expects no call, and no output file holding that figure. It kills `rd-all-entries-sized`, which survived round 1.

## 5. Note: a private tree with no first-party file gives a total of 0 and tier `whole`

Repaired, per the team lead's ruling (an agent decision, not the owner's): a private repository's total is always `{bytes: null, state: "unknown"}` and its tier Unknown, even with no first-party file. This follows the spec's sentence that a private member holds no byte figure "in any field but a band's or a part's `bytes` of 0 for one holding no file". `size-coverage.test.ts` "gives a private tree with no first-party file an Unknown total and tier, never 0 or whole" pins it. A public tree with no first-party file stays complete at 0. Round 2 adds `sc-private-empty-total-zero`.

## 6. Note: the private note says how each size is read, then that none is

Repaired. The clause naming the header read is emitted only for a public repository. A private page says "No file body was read." and that no size is read or shown. The page tests pin both wordings and the clause's absence on the private page. Round 2 adds `pg-header-clause-always`.

## 7. Note: two doc comments are misplaced

Repaired. In `derive.ts` the test-name sentence is back above `vendoredOrGeneratedPath`, and in `local-render.ts` the rough-edge comment is back above `LocalRoughEdges`. The size block's comment now says that a private repository's files are counted and none is sized, replacing the stale "withheld file is counted and never sized".

## Mutation round 1: further survivors

Round 1 left six more survivors beyond notes 1, 2 and 4 above. Each is repaired in `8f752709d` with a test, and round 2 re-runs every mutant:
- `sc-links-sized`: `sizedPaths` is pinned to leave out a link, a submodule, a vendored and a generated file in a public repository;
- `sc-partial-as-complete`: a band with one known and one unknown size is pinned `partial`, with its known sum, and so is its part;
- `rd-refusal-throws`: a render whose size read refuses gives every band, the total and the tier Unknown;
- `pg-floor-unmarked`, `pg-share-of-partial` and `pg-tier-floor-unmarked`: a page test with a partial total shows `at least` on the total, the partial band, the partial part and the tier, and no share over a partial total.

## Mutation round 2: one survivor

`sc-private-total-zero` drops the rule that a total is Unknown where no band holding a file has a known size. Since note 5 a private total is Unknown by its visibility alone, so only a public tree reaches that rule, and no test had a public tree whose bands with files were all Unknown beside an empty band at 0. `size-coverage.test.ts` "gives a public total Unknown, never 0, where every band holding a file has no known size and an empty band holds 0" pins it, in `953cd9596`, and round 3 kills the mutant.
