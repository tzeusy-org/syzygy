# Design — size and coverage (version 2.70)

[Inferred] This is version 2.70 of REQ-polaris-generation-034, for syzygy-3efd.47 (pursuit 2026-11-21 wave 4, Q10 slice 1). It is drafted on `agent/syzygy-3efd.47-spec` over state figure errata 2.68 (`dossier-state-figures-errata`, row A-364, tag `polaris-dossier-state-figures-errata-v2.68`), the newest REQ-034 version on main at `9ea1105a7`.

## D1. The version label, the predecessor and the numbers

- [Observed] A sweep of main and all 499 `origin` branches on 2026-11-29 found REQ-034 versions up to 2.84 on main, 2.69 claimed by the CLI and library packs change (`dossier-cli-library-packs`, syzygy-3efd.44, rows up to A-365 on `agent/syzygy-3efd.44-spec`), and 2.81 and 2.82 given to other lanes (row A-361's note). No ref names 2.70. So this change takes 2.70, row A-366 and tag `polaris-dossier-size-coverage-v2.70`.
- [Observed] Built over 2.68, the effective text on main. If 2.69 lands first, this version is rebuilt over it by the build script's four predecessor constants; its one anchor is the first sentence of 2.84's review-page paragraph, which 2.69 would have to change to break.
- [Observed] REQ-034 goes from 432 to 442 scenarios. No draft schema or brief version is taken.

## D2. First-party bytes: what is counted, and how a size is read

- [Inferred] A file is first-party where it is a regular blob (mode `100644` or `100755`) that rules `vendored-path` v1 and `generated-path` v1 do not set apart. The derived structure already sets those two apart by path alone, so the coverage reuses the rules every other derived fact uses, and a reader can check any file's place by its path. Symbolic links and submodules hold no first-party code of their own and are counted apart with the vendored and generated entries, so nothing set apart ever adds to a band, a tier or a part.
- [Inferred] A size is the inflated size the clone's object store records, read from the object's header (or a deltified pack entry's result-size header) with no body read or retained. The alternatives were rejected: reading each body to count its bytes reads every first-party file, which the derived structure was built never to do, and a line count needs the body too. `git ls-tree -l` gives the same figure from the same headers; Syzygy's own object reader reads them, so no process is started.
- [Inferred] The size is not re-hashed, so it is as the store records it. A store that cannot give a size within the reader's bounds yields Unknown for that file, never 0, and its band becomes `partial` or `unknown`.

## D3. The three bands

- [Inferred] Each first-party file is in exactly one band, in the order `withheld`, `deep-read` and `derived-only`. Withheld comes first so that a path the screen excludes is never counted as read, even where the discovery account lists it.
- [Inferred] `withheld` is what the run's screen excludes by path before any read: a denied path, a path a secret detector matches, a path no content class admits. A body read later may be excluded too; the band places files by path alone, so such a later exclusion moves nothing between bands. The spec states this.
- [Inferred] `deep-read` is the draft's discovery account's `inspected` list, matched exactly. It is the authoring session's own report and is labelled Inferred, as the Discovery page already labels it ("Self-reported; Inferred."). Citations, excerpts and quotations were considered as further evidence and left for a later version: they show a file was cited, not that it was read.
- [Inferred] A band with no files is `complete` with 0 bytes, which is evidence of none. A band whose sizes are all Unknown, a private repository's withheld band, and the two reading bands where the draft has no readable `inspected` list, are `unknown` with null bytes, never 0 (VIS-2). The bands' bytes sum to the first-party total by construction; where any band is not `complete` the total is a floor.

## D4. A private repository: fail closed

- [Observed] The policy's code-structure rule (`POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json`, its `contentClassification` code-structure rule) counts the paths, object ids and sizes of admitted snapshot entries as code structure, and for a private repository withholds "the object id and size of a blob that is excluded or withheld on any ground". The bead repeats it: count such paths, not their bytes.
- [Inferred] A blob's size is not secret-bearing: it is one number from the object header and carries no byte of the body. The spec says so, and says no size is ever shown for a withheld path except as the withheld band's sum in a public repository.
- [Inferred] Even so, a private repository fails closed (decided by the lead, 2026-11-29). A path-only rule cannot know whether screening would withhold a body it never read, and anything near SEC-5 is treated as owner-class when unsure. So there a size is read only for a deep-read file: its path is admitted, and the authoring session reports reading its body. Derived-only and withheld files count files only, with null bytes. The total is the deep-read bytes, a floor, so the tier reads `at least <tier>`. Where no file is deep-read, the total and the tier are Unknown, never a tier of 0. No field holds a figure from which an unread size could be subtracted out.
- [Inferred] The alternative was rejected. The first draft sized every admitted path in a private repository, so a file whose body screening would withhold if read still had its size counted.
- [Inferred] A public repository keeps the path rule: every first-party file is sized, the withheld band included.

## D5. The tiers

- [Inferred] Four tiers follow Q10's ladder: `whole`, `partitioned`, `ranked` and `atlas`. Each has two bounds, one on first-party bytes and one on the unit count, so a wide tree of small units is not read as `whole`. The first tier whose two bounds both hold is picked.
- [Inferred] The bounds are 1,000,000 / 8,000,000 / 40,000,000 bytes and 12 / 60 / 300 units. They are stated constants, printed on the page and Inferred until measured. The byte bounds are about the first-party code an authoring session can read in one sitting, in eight parts, and in a ranked selection; the unit bounds are about the Poles a dossier holds. No measurement backs them yet.
- [Inferred] A tier over a floor total is itself a floor (`at least`). A tier over a null total is Unknown, never `whole`. At this version the tier chooses nothing.

## D6. The partition

- [Inferred] Parts follow the tree: one per top-level unit, plus the root files. A part over 1,000,000 known bytes is split into its immediate subdirectories and its own files, recursively. A directory that cannot be split further stays one part and is marked over. A directory is a candidate only where the derived structure would name it: no secret detector matches it or a leading directory, and it holds at least one file whose path no detector matches. Otherwise its files stay in the part above it. The second condition came from check:all: a directory holding only a secret-path file (`conf/` in the render fixture) would otherwise have named a part. Part names are shortened as the census shortens a path. The bound equals the `whole` tier's byte bound, so each part is a size a session could read whole. Parts are named by path so a reader can find each one. Every first-party file lies in exactly one part.
- [Inferred] At most 500 parts are listed, with a count of the rest, so the member stays bounded.

## D7. The member, the page and the bytes

- [Inferred] The render computes the member `sizeMap` itself from the clone it already reads, as the salience ranking does. Check does not write it, so no check record changes. The page `reference/coverage.html` follows the salience page and repeats its legend. It shows the tier and bounds, a coverage table (with shares only where both figures are complete), the counts set apart, and a partition table. It holds no script and no link but the view switch. `machine.json` gains the member.
- [Inferred] Bytes: every operator-agent render that holds the derived structure gains the page, its navigation item on every page, and the machine member. A render without the member, and every provider-mode render, is byte-identical to the replaced version's, and the provider golden must not change.
- [Inferred] Code, on `agent/syzygy-3efd.47` after the review:
  - a size read on the pinned object reader (`git-object-reader.ts`): a header-only size for a blob, loose or packed, including a deltified entry's result size;
  - `size-coverage.ts` in `packages/polaris-dossier/src/`: the three rules as pure functions over entries, sizes, the derived structure's sets, the screen's `screenPath` and visibility, and the discovery account's `inspected` list;
  - the render's member and machine member;
  - the page in `apps/three-surface-poc/src/polaris-generation/dossier-site.ts`.

  Tests:
  - literal tiers for the four scenario trees;
  - the 1,000,000 / 1,000,001 partition;
  - the private fixture, where no withheld size appears in any file;
  - a store that cannot give a size;
  - the provider golden.
