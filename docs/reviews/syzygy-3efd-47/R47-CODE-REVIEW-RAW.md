# Review: syzygy-3efd.47 size tiers and coverage code
Verdict: CONFIRM WITH EXCEPTIONS
Reviewed commit: 478d0410d3404df7630012958a94e2507c05d26e
Reviewer: fresh-context general-purpose agent, 2026-11-30

Subject: `origin/agent/syzygy-3efd.47` at `478d0410d3404df7630012958a94e2507c05d26e`, diffed against `git merge-base origin/main HEAD` = `9ea1105a7c9d788a2e553515115e0a3defd6d12b` (30 files, +5064/-76). Spec: `openspec/changes/dossier-size-coverage/` (design D1-D7, SEMANTIC-DELTA "Added" paragraphs), spec commit `6407f56b0` an ancestor of the subject. Worktree at `/home/orca/.tmp/review-47code`, `npm ci`, `TMPDIR=/home/orca/.tmp/r47`.

## What was run

- [Observed] `npm run check`: exit 0; 266 test files passed; 6269 tests passed, 1 skipped (6270).
- [Observed] Targeted: `size-coverage.test.ts`, `git-object-reader.test.ts`, `dossier-size-coverage.test.ts`, `render.test.ts`: 4 files, 253 tests passed. `dossier-render-provider-golden.test.ts`: 1 passed. `dossier-reading.test.ts` + `dossier-salience.test.ts`: 47 passed.
- [Observed] `git diff --stat 9ea1105a7 HEAD -- 'apps/three-surface-poc/src/polaris-generation/*golden*'` is empty: the provider golden test and its JSON are unchanged.
- [Observed] Private probe (a temporary `it` in `render.test.ts`, removed afterwards): the private fixture of "derives no size or object id for a private repository" rendered through a spy reader whose `blobSizes` records its argument and answers the sentinel 987654321 for every id. Result: `blobSizes` called once, with `[]`; the sentinel appears in no output file; `machine.json`'s `sizeMap` has every band, total and part `bytes: null` (bands 1/2/6 files, parts `(root files)` 4, `docs/` 2, `src/` 3), `tier.tier` null; `reference/coverage.html` reads `Tier: Unknown` and every Bytes/Share cell `Unknown`. A whole-word sweep of every output file for each fixture blob's size (192, 74, 22, 49, 10, 4, 14, 2, 4) found only coincidental figures; the one 192 in `machine.json` is a pre-existing evidence-anchor fragment `end: 192` (a quoted admitted file's span), and the 192 in `size-report.json` is `unlabelledWords`. Neither comes from this change.
- [Observed] Delta probe: a scratch repository (`seq 1 2000`, then `seq 1 2300`, `git gc --aggressive`) gave one OFS-delta blob `7972c09…` of 8893 bytes on a base `a61ac8a…` of 10393 bytes (`git verify-pack -v`, `git cat-file -s`). `blobSizes([7972c09…, a61ac8a…])` returned `[8893, 10393]`: the result size, not the base size.
- [Observed] Rule-6 spot mutations (script applied each, ran the named tests, restored; `git status` clean after):

| Mutant | Old -> new | Tests | Outcome |
|---|---|---|---|
| M1a private short-circuit in `deriveSizeMap` | `screen.visibility === 'public' ? sizes.get(entry.path) ?? null : null` -> `sizes.get(entry.path) ?? null` | size-coverage + page | killed (2 failed) |
| M1b private short-circuit in `sizedPaths` | `screen.visibility === 'public' ? entries.filter(firstParty) : []` -> `entries.filter(firstParty)` | + render | killed (1 failed) |
| M2a withheld out of part bytes | `sum + (file.withheld ? 0 : file.size ?? 0)` -> `sum + (file.size ?? 0)` | size-coverage + page | killed (2 failed) |
| M2b withheld out of part figure | `!file.withheld && file.size !== null` -> `file.size !== null` | size-coverage + page | killed (4 failed) |
| M3a naming guard, all-secret group | the `held.every((file) => file.secret)` drop removed | size-coverage + page | killed (3 failed) |
| M3b naming guard, directory test | ` \|\| secretOrUnder(file.segments.slice(0, depth + 1), isSecretPath)` removed | size-coverage + page | **survived** (equivalent; finding 2) |
| M4 half-up rounding | `(band.bytes * 2000 + total.bytes)` -> `(band.bytes * 2000)` | size-coverage + page | killed (2 failed) |
| M5 1,000,000 boundary | `<= SIZE_PARTITION.bound` -> `< SIZE_PARTITION.bound` | size-coverage + page | killed (1 failed) |
| M6 delta result size | `return sizes[1]!;` -> `return sizes[0]!;` | git-object-reader | **survived** (finding 1) |
| M7 tier floor | `floor: totalState === 'partial'` -> `floor: false` | size-coverage + page | killed (1 failed) |

All run at `478d0410d`. The author has written no mutation record yet.

## Security assessment (SEC-5-adjacent)

- [Observed] `blobSizes` (`git-object-reader.ts:119,246,341-349,582-636`) reads a loose object's header through the existing `looseHeader` prefix-inflate (stops at the header NUL, returns type and size only), a whole pack entry's size from its entry header with no inflate, and an OFS/REF delta's result size from the first two varints of its delta stream (at most 1024 stored bytes, 64 KiB per inflate step). No body is returned or retained; nothing is re-hashed; a non-blob, a missing object, a corrupt stream or a budget refusal gives null per id, never 0 (test at `git-object-reader.test.ts:1033-1037`). [Inferred] Like the existing `storedType` path, a prefix inflate may transiently hold a few body bytes in memory; none leaves the function.
- [Observed] Private: `sizedPaths` returns `[]` (`size-coverage.ts:77-79`), and `deriveSizeMap` ignores the map for a private screen (`size-coverage.ts:168`) so even a defective caller's sizes are not used (test `size-coverage.test.ts:153-172`). The only `blobSizes` caller in non-test code is `render.ts:722` (sweep `grep -rn "blobSizes\|headerSize\|sizedPaths\|deriveSizeMap"` over `packages apps scripts`, non-test: 1 caller of `blobSizes`, 1 of `headerSize`). The probe above confirms no size reaches any rendered file.
- [Observed] Public: a part's bytes exclude withheld files (`size-coverage.ts:103`, `:107-110`); an all-withheld part is `{bytes: null, state: unknown}` (`render.test.ts` public test: `['(root files)', null]`); the withheld band's sum is the only place a withheld size contributes (`:166-172`, `:180-181`), and the total, which the spec defines as the band sum.
- [Observed] Part naming: a directory is grouped only where neither it nor a leading directory matches (`:116`) and it holds a file that is not secret (`:120`); `conf/` and `src/keys` cases tested and killed under M3a.
- [Observed] Symlinks (`120000`) and submodules (`160000`) are counted apart before any sizing (`:162-163`) and `sizedPaths` passes only modes `100644`/`100755`; nothing follows either.

## Findings

1. **Note** (test gap; code correct). `packages/polaris-dossier/src/git-object-reader.test.ts:1000-1031` (fixture `BIG` at `:21`). Mutant M6 (`sizes[1]` -> `sizes[0]` at `git-object-reader.ts:633`, the delta's base size instead of its result size) survives: `BIG(1)` and `BIG(2)` have the same length, so every delta in the fixture packs has base size equal to result size. The spec names "a deltified pack entry['s] ... result-size header" explicitly. [Observed] My scratch probe shows the code returns the result size (8893, base 10393), so the code is right and only its evidence is missing. Repair: add a fixture whose delta's base and result differ in length (for example a version line of different width, or appended lines) in both the OFS and REF packs, assert the literal result size, and confirm M6 is killed.

2. **Note** (equivalent mutant). `packages/polaris-dossier/src/size-coverage.ts:116`. The directory-level `secretOrUnder(file.segments.slice(0, depth + 1), …)` test is subsumed by the all-secret drop at `:120`: every file under a matched directory has `secret` true (`secretOrUnder` tests every leading prefix, `derive.ts:99-100`), so its group is always dropped anyway. M3b survives for that reason, not for a test gap. Repair: keep it as defence in depth but say so in a comment, and list M3b as equivalent in the mutation record.

3. **Note**. `packages/polaris-dossier/src/render.ts:719-723`. For a private repository `renderSizeMap` still calls `reader.blobSizes([])`, which opens the object store and reads nothing ([Observed] via the spy: one call, `[]`). It is harmless, but "nothing calls `blobSizes` for a private repository" does not hold literally. Repair: skip the call when `sized.length === 0`, or when `visibility !== 'public'`.

4. **Note**. `packages/polaris-dossier/src/render.test.ts:2198-2224`. The private render test checks the bands, total, tier and parts' `bytes`, but it does not show that no size is *read* (no `blobSizes` spy) or that no output file holds one. Repair: wrap the reader as in the probe above (record `blobSizes` arguments, answer a sentinel), then assert that no id was passed and that the sentinel appears in no file of `files`.

5. **Note**. `packages/polaris-dossier/src/size-coverage.ts:181-182,196`. A private repository with no first-party file gives `total: {bytes: 0, state: 'complete'}`, and `tier: 'whole'` where U <= 12. The spec allows a 0 only for "a band's or a part's `bytes` … holding no file", and its tier sentence makes the tier Unknown only "in every private repository holding a first-party file". So a 0 total is consistent with the total's own state rule but not named in the private-member sentence. [Inferred] It leaks nothing. Repair: either an errata clause that admits the total's 0 for a tree holding no first-party file, or make the private total follow the same rule.

6. **Note**. `apps/three-surface-poc/src/polaris-generation/dossier-size-coverage.ts:55,59`. On a private page the note says "Each size is the one the clone's object store records for the file's blob, read from its header; no file body was read." and then "no size is read or shown". The spec asks for both clauses, but together they read as a contradiction. Repair: word the first as conditional ("Where a size is shown, it is …"), or emit it only for a public repository and keep "no file body was read" for both.

7. **Note** (misplaced doc comments). `packages/polaris-dossier/src/derive.ts:110-113`: the new `vendoredPath` JSDoc is inserted under the existing JSDoc of `vendoredOrGeneratedPath`, so two blocks are stacked above `vendoredPath` and `vendoredOrGeneratedPath` (`:124`) has none. `packages/polaris-generation-core/src/local-render.ts:313-319`: the rough-edge JSDoc was already detached at the merge base (it sat directly above the salience JSDoc; the type is at `:405`); the new size types are inserted right under it, so it now heads `LocalSizeState`. Repair: move the `derive.ts` insertion above the preceding doc comment, and in `local-render.ts` insert the size block above the stray rough-edge doc (or move that doc to `:405`).

## Conformance checked with no finding

- [Observed] Three rules as pure functions over entries, sizes, screen, structure and inspected list (`size-coverage.ts`; no I/O imports). Tier bounds as stated constants with the exact words (`derive-rules.ts:65-74`; test `size-coverage.test.ts:53-56`), first tier whose two bounds hold, inclusive bounds tested.
- [Observed] `at least` on a partial total (`floor`, page `Tier: at least …`, bytes `at least n`), and Unknown never 0 for null bytes, null files, null tier and shares.
- [Observed] Partition: split only over 1,000,000 part bytes (M5 killed); recursive subdirectories and `<path>/ (own files)`; `(root files)` where any file is at the root or folds into it; full-name code-unit order before shortening (collision test); the first 500 listed, the rest counted.
- [Observed] Shares rounded half up in integers (`floor((b*2000 + T) / 2T)`; ties 12.5, 6.3, 0.1 tested; M4 killed).
- [Observed] `sizeMap` member fields and order as specified; `reference/coverage.html` after salience (or in its place), with the salience legend, nav item and `contents.html` item; `machine.json` `sizeMap` = `{page, …member}` and the page in `pages`; no `<script`; the Unknown page form. The design-verdict denominator moved 28 -> 29 (`render.test.ts:1679-1680`), consistent with one new page on every operator-agent render.
- [Observed] Conformance expected values are literals in all three new test files (the public render test also derives its 371 total by summing fixture bodies, but asserts it against the literal).

## Counts

0 blocking, 7 notes. Mutations: 10 run, 8 killed, 2 survived (M6 a test gap with the code verified correct by an independent probe; M3b equivalent).
