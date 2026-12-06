# Polaris benchmark full-reach plain arm (R1 slice 6)

Additive procedure and tooling for pursuit 2026-11-21b R1 slice 6
(`syzygy-5dhm.100`). It implements the `full-reach` plain-session arm named in
`docs/polaris-generation/BENCHMARK.md` and `docs/polaris-generation/BENCHMARK-v4.md`
without altering any frozen version 3 or version 4 protocol part. It is an
experiment's procedure, not a specification: it changes no adopted requirement
and binds no dossier render or run.

## Basis

- **Owner decision (2026-11-21):** recorded in
  `docs/pursuits/2026-11-21b-vision-pursuit.md` and
  `docs/polaris-generation/BENCHMARK.md` ("Arms"): *"Everything except detector
  matches"* — the plain-session `full-reach` arm reads the whole pinned commit
  of a **public corpus repository** minus only the files matched by the
  unchanged secret detectors.
- **SEC-5 boundary:** no secret detector is weakened, and dossier runs keep
  their full declared-source screening (`POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json`).
  All unchanged secret detectors of that policy — base policy detectors,
  `scopeDetectors`, and `configurationDetectors` — run over every repository
  path and every blob body.

## What the full-reach copy keeps and omits

Built by `scripts/benchmark_full_reach_clone.mjs` backed by
`packages/polaris-dossier/src/benchmark-full-reach.ts`:

1. **Public corpus repositories only (fail-closed):** the builder validates the
   sealed corpus file (`docs/polaris-generation/dossier-corpus-v2.json` by
   default, verified against committed `HEAD` bytes and checked with
   `corpusRefusals` and `corpusSeal`) and requires an exact match on repository
   URL and 40-character pinned commit with `visibility: "public"`. Any
   non-corpus, `private`, `synthetic` (such as `C14`), or unpinned repository
   is refused before a single blob is read.
2. **Retained files:** every regular UTF-8 file (`100644` or `100755`, no NUL
   bytes) whose path and body match no secret detector is copied byte-for-byte
   (mode `0644`), **including** files that `equal-reach` omits for
   `denied-path`, `unknown-extraction-class`, or `active-content`.
3. **Omitted files:**
   - `.git` metadata (the output copy is a clean directory tree with no `.git`
     directory, and any `.git` path component in the tree is refused);
   - every file whose path or body matches ANY unchanged secret detector
     (`secret-detector-match`, omitted whole — never redacted-span);
   - non-UTF-8 or NUL-byte (binary-ambiguous, including UTF-16) blobs
     (`not-utf8-or-binary`), because UTF-8 secret detectors cannot reliably
     attest binary encodings clean under SEC-5;
   - non-regular entries (`not-a-regular-file`: symbolic links `120000`,
     submodules `160000`).
4. **Fail-closed safety:** refuses pre-existing `--out` or `.building` staging
   directories (never deletes an existing directory), refuses `--out` inside
   any Git work tree or `.git` directory, refuses policies missing base, scope,
   or configuration detectors, refuses detector compilation or runtime errors,
   writes `--manifest-out` before renaming the staging directory into `--out`,
   and never prints secret content or raw paths of secret-flagged files
   (manifests record only sorted SHA-256 digests of omitted secret paths).

## Commands

Build a verified full-reach copy and write its manifest (`polaris-benchmark-full-reach-manifest/1`):

```sh
node scripts/benchmark_full_reach_clone.mjs \
  --clone /path/to/local/clone \
  --subject https://github.com/psf/requests \
  --commit 6e83187b8feb273ed4c6cdab5efd8d54901dfab3 \
  --out /tmp/requests-full-reach \
  --manifest-out /tmp/requests-full-reach-manifest.json
```

Run the self-test:

```sh
node scripts/benchmark_full_reach_clone.mjs --selftest
```

## Publishing results per arm

Every published benchmark result explicitly names its arm (`equal-reach`,
`full-reach`, or `budget-matched`, matching `BenchmarkVerdictV4.opponent`) and
never conflates `equal-reach` and `full-reach` results.

`publishedResultsRefusals` and `publishResultsByArm` in
`packages/polaris-dossier/src/benchmark-full-reach.ts` (and
`node scripts/benchmark_full_reach_clone.mjs --validate-published <results.json>`)
enforce:

- every published result carries an explicit, valid opponent arm matching both
  its `byArm` bucket, `verdict.opponent`, and `verdict.terms.truth.against` /
  `verdict.terms.cost.against` (with `answer-economy`, `comprehension`, and
  `depth` bound to `source-reader`, and `verdict`/`lost`/`open` consistent with
  `terms`);
- missing, unknown, or mixed arms (such as placing an `equal-reach` verdict
  under `full-reach` or vice versa) are refused;
- every `full-reach` result carries a verified
  `polaris-benchmark-full-reach-manifest/1` bound to the same public corpus
  subject and pinned commit, checked against the committed default corpus
  (`docs/polaris-generation/dossier-corpus-v2.json`) unless `--corpus` is
  supplied;
- non-`full-reach` results cannot carry a `fullReachManifest`.
