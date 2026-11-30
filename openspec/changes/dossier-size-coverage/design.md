# Design — size and coverage (version 2.70)

[Inferred] This is version 2.70 of REQ-polaris-generation-034, for syzygy-3efd.47 (pursuit 2026-11-21 wave 4, Q10 slice 1). It is drafted on `agent/syzygy-3efd.47-spec` over state figure errata 2.68 (`dossier-state-figures-errata`, row A-364, tag `polaris-dossier-state-figures-errata-v2.68`), the newest REQ-034 version on main at `9ea1105a7`, and rebuilt on 2026-11-30 over CLI and library packs 2.69 (`dossier-cli-library-packs`, row A-365, tag `polaris-dossier-cli-library-packs-v2.69`) once that landed on main (#1092).

## D1. The version label, the predecessor and the numbers

- [Observed] A sweep of main and all 499 `origin` branches on 2026-11-29 found REQ-034 versions up to 2.84 on main, 2.69 claimed by the CLI and library packs change (`dossier-cli-library-packs`, syzygy-3efd.44, rows up to A-365 on `agent/syzygy-3efd.44-spec`), and 2.81 and 2.82 given to other lanes (row A-361's note). No ref names 2.70. So this change takes 2.70, row A-366 and tag `polaris-dossier-size-coverage-v2.70`. The review re-ran the sweep over 504 refs and found the same.
- [Observed] Built over 2.68, the effective text on main when drafted and reviewed. 2.69 landed first, so on 2026-11-30 this version was rebuilt over it by the build script's four predecessor constants alone. A line diff shows the rebuilt text differs from the reviewed one by exactly the lines 2.69 changes in 2.68, apart from the title and the opening paragraph, so no sentence this version adds or amends moved. Its anchors are the first sentence of 2.84's review-page paragraph and the two amended lines (D2, D4); 2.69 would have to change one of them to break the build.
- [Observed] REQ-034 goes from 438 to 448 scenarios (432 to 442 as reviewed over 2.68). No draft schema or brief version is taken.

## D2. First-party bytes: what is counted, and how a size is read

- [Inferred] A file is first-party where it is a regular blob (mode `100644` or `100755`) that rules `vendored-path` v1 and `generated-path` v1 do not set apart. The derived structure already sets those two apart by path alone, so the coverage reuses the rules every other derived fact uses, and a reader can check any file's place by its path. Symbolic links and submodules hold no first-party code of their own and are counted apart with the vendored and generated entries, so nothing set apart ever adds to a band, a tier or a part.
- [Inferred] In a public repository a size is the inflated size the clone's object store records, the figure `git ls-tree -l` gives. It is read from the object's header (or a deltified pack entry's result-size header) with no body read or retained, and it is not re-hashed. A store that cannot give a size within the reader's bounds yields Unknown for that file, never 0.
- [Inferred] Reading bodies was rejected. Counting each body's bytes reads every first-party file, which the derived structure was built never to do, and a line count needs the body too.
- [Observed] The size rules are not derived structural facts. The derived-structure paragraph said "no rule reads a file body, a size or an object identifier". That line is amended in place to say the size rules of version 2.70 read a public repository's sizes alone and no size of a private repository's blob (review finding 1).

## D3. The three bands

- [Inferred] Each first-party file is in exactly one band, in the order `withheld`, `deep-read`, `derived-only`. Withheld comes first so that a path the screen excludes is never counted as read, even where the discovery account lists it.
- [Inferred] `withheld` is what the run's screen excludes by path before any read: a denied path, a path a secret detector matches, a path no content class admits. A body read later may be excluded too. The band places files by path alone, so such a later exclusion moves nothing between bands.
- [Inferred] `deep-read` is the draft's discovery account's `inspected` list, matched exactly. It is the authoring session's own report and is labelled Inferred, as the Discovery page already labels it ("Self-reported; Inferred."). Citations, excerpts and quotations were considered as further evidence and left for a later version: they show a file was cited, not that it was read.
- [Inferred] A band with no files is `complete` with 0 bytes, which is evidence of none. Two cases are `unknown` with null bytes, never 0 (VIS-2):
  - a band that holds a file and has no known size, which is every band of a private repository that holds a file;
  - the two reading bands where the draft has no readable `inspected` list, their file counts null too.
- [Inferred] The bands' bytes sum to the first-party total by construction. Where any band is not `complete` the total is a floor; where no band holding a file has a known byte it is Unknown.

## D4. A private repository: no size at all

- [Observed] The declared-source policy's code-structure rule (`POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v1.json`, the same text as the Butlers candidate's line 89) withholds, for a private repository, "the object id and size of a blob that is excluded or withheld on any ground", a detector match on its body among the grounds. Its `privateSourceRules` add that no private metadata rule is relaxed.
- [Inferred] A path-only rule cannot tell whether screening would withhold a body it never read. The discovery account's `inspected` list is the session's own report and is not proof that Syzygy screened the body: check tests only that each path exists, and doctrine says a dossier session's own raw reads are not screened.
- [Inferred] So a private repository reads no size of any blob.
  - Every band and every part counts its files, with null bytes.
  - The total is `{null, unknown}`, and so is the tier.
  - The member and page hold no size and no byte figure but a 0 for a band holding no file.
  - The carried scenario "No size or object id derived for a private repository" stays true, and now names the `sizeMap` member and the page among what carries no size.
- [Inferred] This is an agent decision by the team lead (lead session, 2026-11-29), adopted with row A-366. It is not the owner's decision.
  - It stays strictly within the existing private rule and relaxes nothing near SEC-5.
  - It drops the draft's sentence that a size is not secret-bearing, which restated the policy more broadly than the policy does (review finding 2).
- [Inferred] Residual: a private repository's tier is always Unknown at this version, and its coverage is a count of files.
  - A later version could size a private file whose body Syzygy's own screen has read and admitted at that revision, an admitted source in a check record. Taking that up is its own adoption, reviewed for SEC-5.
- [Inferred] Two earlier drafts were rejected.
  - The first sized every admitted path, so a file whose body screening would withhold if read still had its size counted.
  - The second sized deep-read files alone. Review finding 2 showed that deep-read is self-reported and admits the same leak.

## D5. The tiers

- [Inferred] Four tiers follow Q10's ladder: `whole`, `partitioned`, `ranked` and `atlas`. Each has two bounds, one on first-party bytes and one on the unit count, so a wide tree of small units is not read as `whole`. The first tier whose two bounds both hold is picked.
- [Inferred] The bounds are 1,000,000 / 8,000,000 / 40,000,000 bytes and 12 / 60 / 300 units. They are stated constants, printed on the page and Inferred until measured. The byte bounds are about the first-party code an authoring session can read in one sitting, in eight parts, and in a ranked selection; the unit bounds are about the Poles a dossier holds. No measurement backs them yet.
- [Inferred] A tier over a floor total is itself a floor (`at least`). A tier over a null total is Unknown, never `whole`. At this version the tier chooses nothing.

## D6. The partition

- [Inferred] Parts follow the tree: one per top-level unit, plus `(root files)`. A part over 1,000,000 bytes is split into its immediate subdirectories and an `(own files)` part, recursively; a directory that cannot be split further stays one part and is marked over. The bound equals the `whole` tier's byte bound, so each part is a size a session could read whole. Parts are named by path so a reader can find each one, and every first-party file lies in exactly one part.
- [Inferred] A directory is a candidate only where the derived structure would name it: no secret detector matches it or a leading directory, and it holds at least one file whose path no detector matches. Otherwise its files stay in the part above it.
  - `(root files)` exists where any file is at the root or folds into it.
  - `<path>/ (own files)` exists where any file of a replaced candidate lies in none of its sub-candidates.
  - The second condition, a file no detector matches, was self-found by check:all on the code after the reviewed commit. A directory holding only a secret-path file (`conf/` in the render fixture) would otherwise have named a part.
- [Inferred] A part's bytes never include a withheld file's size, in either visibility. A part whose only files are withheld shows its file count and null bytes, so no part shows a withheld size (review finding 3).
- [Inferred] Ordering and listing:
  - Parts are ordered by their full names in code-unit order before shortening, so shortened names that collide keep a defined order.
  - The first 500 in that order are listed and the rest counted, so the member stays bounded.

## D7. The member, the page and the bytes

- [Inferred] The render computes the member `sizeMap` itself from the clone it already reads, as the salience ranking does, so no check record changes (check does not write it).
- [Inferred] The page `reference/coverage.html` follows the salience page and repeats its legend. It shows:
  - the tier and its bounds;
  - a coverage table, with shares rounded half up to one decimal, given only where both figures are complete;
  - the counts set apart;
  - a partition table.

  It holds no script and no link but the view switch. `machine.json` gains the member.
- [Inferred] Bytes: every operator-agent render changes, because the member is computed on each one, `unknown` where the structure is not derived. The changes are:
  - the new page;
  - one navigation item on every page;
  - the page's item on `contents.html`;
  - its path in `machine.json`'s `pages` list, beside the `sizeMap` member;
  - the page count and byte totals the size report states.

  Every provider-mode render is byte-identical to the replaced version's, and the provider golden must not change (review finding 6).
- [Inferred] Code, on `agent/syzygy-3efd.47`:
  - a header-only size read on the pinned object reader (`git-object-reader.ts`), for a loose or packed blob and a deltified entry's result size;
  - `size-coverage.ts` in `packages/polaris-dossier/src/`, the three rules as pure functions;
  - the render's member and machine member;
  - the page in `apps/three-surface-poc/src/polaris-generation/`.

## Review

[Observed] One fresh-context review, `R-SIZECOV-SPEC-1`, read the package at `9fdb70f18` (spec sha256 `83d8d777b81944fb041668461986991a21694c955e4d8ef9261e68cc3df5a68b`); its raw is byte-identical at `docs/reviews/syzygy-3efd-47/R-SIZECOV-SPEC-1-RAW.md`. It said `REVISE`: 5 blocking findings and 5 notes. It also judged the later delta `d8da33135` (the self-found naming fix), which it said closes the leak it targets and opens none, with two notes. The private rule follows the lead's ruling on finding 2. No confirmation round is run (one non-gating review under D10).

| # | Kind | Finding | Disposition |
|---|---|---|---|
| 1 | Blocking | The carried private no-size scenario and the derived-structure line "no rule reads … a size" contradict the size read, and neither is amended | Repaired: both lines amended in place and listed as amended in `SEMANTIC-DELTA.md`; the derived-structure line scopes the size read to public repositories, and the scenario names the `sizeMap` member and the page among what carries no size (D2, D4) |
| 2 | Blocking | The private rule sized self-reported deep-read files, which can include a body screening would withhold; "a size is not secret-bearing" overstates the policy | Repaired by the lead's ruling: a private repository reads no size at all; every band and part counts files, and the total and tier are Unknown; the "not secret-bearing" sentence is removed; D4 records it as an agent decision (team lead), not the owner's, and names the residual |
| 3 | Blocking | In a public repository a part's bytes showed a withheld file's size (`(root files)` = `.env`'s 50) against the sentence that no withheld size is shown but as the band's sum | Repaired: a part's bytes never include a withheld size, in either visibility; a part whose only files are withheld shows its count and null bytes; the vendored-code scenario states the parts (D6) |
| 4 | Blocking | The secret-directory scenario omits the visibility and the row's bytes and state | Repaired: the scenario is a public repository's, with `src/a.ts` 1100000 bytes, and states the row `{"part": "src/", "files": 2, "bytes": 1100000, "state": "partial", "over": true}` |
| 5 | Blocking | The row's revert named one spec commit; reverting it leaves the version wired | Repaired: the row's revert names every spec commit, newest first, after the row's own commits |
| 6 | Note | The bytes that change omit `contents.html`, `machine.json`'s `pages` list, and say "renders that hold the derived structure" | Repaired: the page paragraph and D7 name every operator-agent render, `contents.html`, the `pages` list and the size report; the provider-mode scenario no longer names an empty class |
| 7 | Note | The partition leaves the 500-cap selection, name collisions and when the own-files and root-files parts exist open | Repaired: the first 500 by full name in code-unit order; collisions keep that order; the two parts' existence conditions are stated (D6) |
| 8 | Note | Share rounding is unstated | Repaired: rounded half up to one decimal place |
| 9 | Note | No scenario covers a private inspected file whose body would be withheld | Repaired: scenario "A private inspected file whose body would be withheld shows no size" |
| 10 | Note | D4 says "decided by the lead", which a reader may take for the owner | Repaired: D4 names an agent decision by the team lead, adopted with A-366, not the owner's |
| D3 | Note (delta) | `(root files)` exists only where there are root files, yet the `conf/` case needs it | Repaired: it exists where any file is at the root or folds into it |
| D4 | Note (delta) | Testing the bare substring `conf` is fragile | Repaired: the scenario and the tests check the path segment `conf/` |

[Observed] The naming fix in `be2146ebd` (a directory names a part only where it holds a file no detector matches) was self-found by check:all on the code after the reviewed commit `9fdb70f18`. The review judged it in its delta section.

[Observed] After the rebuild over 2.69, a script compared the code's 2.66 byte-identity pins before and after 2.70 (`docs/evidence/syzygy-3efd-47/size-coverage-pin-moves-2026-11-30.json`). Every file that moved was in the sentence "The bytes that change are those of every operator-agent render: …" except `dossier.json`. Its page list gains the new page's entry, its path and reading depth, and that entry is its whole difference. That sentence now names it; this was self-found after the reviewed commit, and no other sentence or scenario changed.
