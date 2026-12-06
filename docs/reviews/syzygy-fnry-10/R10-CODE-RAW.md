# Review: syzygy-fnry.10 subsystem exploration code
Verdict: CONFIRM WITH EXCEPTIONS
Reviewed commit: 16769e7f8e492e966cb12d061610c627ef909383
Reviewer: fresh-context general-purpose agent, 2026-12-06

Subject: origin/agent/syzygy-fnry.10 at 16769e7f8e, diffed against merge-base 7ad2b3e2ec0461bcdf2bcc256cbcdbccde0047a7 (51 files).
Spec: openspec/changes/dossier-subsystem-exploration/proposed/polaris-generation/spec.md, sha256 re-derived as
6c0a292955160e30702fc0294f9bcfb6bdcbe0e7f4d7aacc5ed16cb1d663201a (matches expected 6c0a2929…201a). [Observed]
Version 2.99 body read from docs/evidence/syzygy-fnry-10/body-v2.99.txt; prior review R-SUBSYS-SPEC-1 DISPOSITION read.

## Checks run (worktree at the subject commit, after `npm ci`)

- `npm run check`: typecheck plus unit tier, 289 files, 6748 passed, 1 skipped, exit 0. [Observed]
- `python3 scripts/check_spec_reconciliation.py --check`: 8 of 8 predicates without FAIL, PASS. [Observed]
- `python3 scripts/check_governance.py`: 22 OK, 17 WARN, 0 FAIL (39 checks). [Observed]
- Golden and render tests: dossier-render-provider-golden.test.ts, polaris-dossier render.test.ts, brief.test.ts, check.test.ts,
  subsystem-*.test.ts, dossier-subsystems.test.ts: 9 files, 628 passed. [Observed]
- `git diff --stat` over the range: dossier-render-provider-golden.test.ts, dossier-render-provider-golden.json and
  session-handover.ts are unchanged. [Observed]
- The brief's subsystem paragraph (`SUBSYSTEM_PARAGRAPH`, brief.ts:92) and the scout disclosure (`SCOUT_DISCLOSURE`, render.ts) equal
  the spec's backticked texts byte for byte (Python comparison). [Observed]

## Clause trace (rule 8)

- "2 and 500 outer unit directories take `manifest` and 1 and 501 do not; 2001 blobs can take `top-level` and 2000 cannot; and 2 and
  500 top-level directories take `top-level` and 1 and 501 do not": subsystem-partition.ts:122 (`>= minimum && <= maximum`), :129
  (`blobs.length > 2000`); tests subsystem-partition.test.ts:73-93 with literals 1/2/500/501 and 2000/2001. [Observed]
- "The blobs it counts are every blob entry of the listing (mode 100644, 100755 or 120000), screened or not, and never a gitlink":
  subsystem-partition.ts:117 (`BLOB_MODES` = 100644/100755/120000, git-object-reader.ts:95); test :96-100 (link counts, gitlink does
  not, a denied file still counts). [Observed]
- "The directories it counts are the admitted ones alone": :112 and :128; probe below. [Observed]
- "`subsystem-duplicate` for an entry naming a subsystem that an earlier entry in that reading order names, in either list ... takes
  part in no other subsystem rule": subsystem-coverage.ts:37-60 (cards then deferred, `seen` set, early return); tests
  subsystem-coverage.test.ts:36-80. [Observed]
- "`carded` the number whose first naming entry is a card ... so the last three sum to the first": subsystem-coverage.ts:74. [Observed]
- "where the ranking is `derived`, `subsystem-deferral-order` for each deferred subsystem whose centrality exceeds the centrality of
  some carded subsystem, naming it and the carded subsystem of greatest rank number": subsystem-coverage.ts:64-73. [Observed]
- "It is Unknown, null and never 0 (VIS-2), for every subsystem where the check derived no `importFacts` member, where that member is
  `unknown` or where its `scanned` is 0": subsystem-partition.ts:152; check.ts:504 maps an absent or unknown member to `unknown`;
  test subsystem-partition.test.ts:168-169. Edges come from the in-memory member, so a malformed member cannot reach the rule. [Observed]
- "An edge either of whose ends lies under a directory the partition left out is not counted": subsystem-partition.ts:156-158;
  probe below. [Observed]
- "Where the check record is written in its bounded form ... carries neither ... `subsystemPartition` in its Unknown form, why `the
  check record was written in its bounded form`, and `subsystemCoverage` null, and the revision does not pass": check.ts:614-615;
  test render.test.ts ("states the partition Unknown and the receipt null where the check record is written in its bounded form"). [Observed]
- "Where the partition is Unknown, check reports none of these findings, `subsystemCoverage` is null": subsystem-coverage.ts:31. [Observed]
- Render closed form ("exactly the members above ... 1 to 501 rows, the kth of identity subsystem-<k> ... `.` only first ... ranks 1
  to n each once"): subsystem-record.ts:53-84; re-screen against the render's own listing at :78-80; draft match at :82-84. [Observed]

## Screening probes (real dossier screen, policy v3, loaded from the worktree)

Fixture dirs, each holding `package.json` and/or a `.ts` file:
- AWS-key-shaped dir and `pkg-ghp_…` dir: not admitted, named nowhere in the partition. [Observed]
- `.ssh/` (a denied directory name): not admitted. [Observed]
- `<img src=x onerror=1>`, `a&b"c`, `nl\nname`, `ctl\u0007x`: admitted and named (not secret). The page escapes `<>&"'`
  (`&lt;img src=x onerror=1&gt;`, `a&amp;b&quot;c`). [Observed]
- `secrets.json/` and `x.pem/` (directory names matching a denied basename or suffix rule): admitted and named. See finding 1. [Observed]
- Top-level basis (2001 blobs under `ok/`): `onlyenv/` (only `.env` files), `onlybin/` (only an unclassed `.bin`), `onlylink/` (only a
  symlink), the AWS dir and `.ssh/` were left out (`leftOut: 5`), their blobs fell to `.`, and an edge into the AWS dir was not counted
  (every centrality 0). A gitlink top dir was not a candidate. [Observed]

## Mutants (rule 6; each typechecked, then subsystem-*.test.ts and render.test.ts filtered to subsystem|v31)

Fragments, all at 16769e7f8e:
- M1 subsystem-partition.ts:67, old `    if (secretOrUnder(segments, screen.isSecretPath)) continue;\n`, new `` (deleted): typecheck OK,
  40 passed, SURVIVED. See finding 2.
- M2 subsystem-partition.ts:65, old `if (!REGULAR_MODES.has(entry.mode) || screen.screenPath(entry.path) !== undefined) continue;`,
  new `if (!REGULAR_MODES.has(entry.mode)) continue;`: KILLED, 3 tests failed.
- M3 subsystem-coverage.ts:59-60, old `read('cards', carded);\n  read('deferred', deferred);`, new the two lines swapped: KILLED, 2 failed.
- M4 subsystem-record.ts:80, the re-screen line deleted: KILLED, 1 failed.
- M5 subsystem-coverage.ts:74, old `uncovered: partition.subsystems.length - seen.size`, new `... - carded.length`: KILLED, 4 failed.

## Findings

1. note. packages/polaris-dossier/src/subsystem-partition.ts:62-71 (`admittedDirectories`). A directory whose own name matches a
   denied basename or suffix rule (`secrets.json/`, `x.pem/`, `credentials.json/`) is named as a subsystem when it holds an admitted file:
   the directory test checks only `isSecretPath` (detector match), and `screenPath(dir)` returning `denied-path` is never consulted.
   This meets the spec text ("no secret detector ... matches the directory's path ... and the directory holds at least one admitted
   file") and matches rule `size-partition` v1's precedent (size-coverage.ts `groupNamed`), so it is no weakening of today's screening;
   but it does not meet the review brief's condition that a named directory "is not denied". Repair, if the lead reads denial as
   applying to directory names: add `screen.screenPath(dir) !== 'denied-path'` for the directory and each leading directory, in both
   `admittedDirectories` and the render re-screen (they share it), with a test; that is a spec delta too. If not, say so in design D4a.
   [Observed] behaviour; [Inferred] that it is not SEC-5-relevant, since a denied rule guards a file body, not a directory name.
2. note. subsystem-partition.ts:67, mutant M1 survived. The clause "whose path and each of whose leading directories no secret detector
   matches, read as a path and as text" has no test that pins the file-level leg independently: every fixture that withholds a file also
   makes `screenPath(file)` non-undefined or the directory itself secret. [Inferred] the mutant is close to equivalent under the real
   screen, because `screenPath` runs the same detectors over the full file path; it differs only where a detector matches a leading
   directory or the path-as-text but not the full path. Repair: a fixture screen whose `isSecretPath` matches `a/s` while
   `screenPath('a/s/x.ts')` is undefined, asserting `a` is not admitted.
3. note. Brief v39 does not force schema v31. Under a run issued brief v39, a schema-v30 draft with no `subsystems` member passes check
   with no finding (probe added to render.test.ts in scratch: `ZPROBE passed []`), so the coverage rule and the subsystems page are
   skipped at the author's choice of schema. This follows the long-standing posture that a draft of an earlier schema is checked as its
   version checks it, and the spec does not say otherwise, so it is not a defect against the clause. Repair (optional): a spec sentence
   stating it, or an advisory on a v39 run checking a pre-v31 draft. [Observed]
4. note. Render integrity rests on the check record, which lies in the agent sessions' write reach. `subsystemPartitionOfRecord` checks
   form, re-screens each path, and requires that the draft name exactly the row identities. It does not re-derive the partition, so a
   coordinated edit that swaps two rows' paths, or collapses the partition to `.` alone with a matching draft, renders undetected (cards
   shown under another path; card scope not re-checked at render). The spec sanctions this ("deriving none of its own"; read back it is
   Inferred), and the page labels the partition derived and Inferred. Repair (optional): at render, re-run the card-scope test against
   the record's rows, or compare the rows with a fresh derivation and go Unknown on mismatch. [Inferred]
5. note. apps/three-surface-poc/src/polaris-generation/draft-preview.ts:23 (`escapeHtml`) escapes `&<>"'` only. A directory name with a
   C0 control (U+0007) or a newline is written raw inside `<code class="subsystem-path">`. Not an injection, since the markup is inert,
   but U+0007 is an HTML parse error and the path is not "one inert line" as it is in the human report (cli.ts `humanLeaf`). Repair:
   write control characters as visible escapes on the page, or state the choice. [Observed]
6. note. check.ts:503-508 and cli.ts `renderHuman`. Where the partition is Unknown, the report carries `subsystemPartition` (state
   unknown, with its why) and `subsystemCoverage: null`. The spec asks that "its report states the coverage Unknown with the partition's
   why". A null beside the partition's why is arguably that, but the human report line reads `subsystemCoverage: null`, never "Unknown".
   Repair (optional): a fixed Unknown statement in the report. [Observed]
7. note. Test coverage gap. No integration test runs a v31 draft with a carded subsystem through check and then render (the
   render.test.ts fixture is a whole-tree partition with one deferral). Card rendering is tested only at the site level
   (dossier-subsystems.test.ts, with a hand-built partition), and card-scope only at the unit level. Repair: one integration case with
   a card citing in scope and one out of scope. [Observed]
8. note. Governance, not code. Disposition row 12: no AGENT-ADOPTIONS.md row or version tag for 2.99 exists at this commit
   (`grep fnry.10` over AGENT-ADOPTIONS.md returns nothing). The HOLD gate syzygy-fj2q, which the bead description still calls blocking,
   is closed (owner answer 2026-11-21). [Observed]

## Scouts

SKILL.md (.claude and .codex add the same 8 lines) describes scouts as subagents of the authoring session, started with its own agent
tool and its own model named explicitly. It adds no Syzygy-started role, no consent, no new model and no egress. session-handover.ts is
unchanged, and REQ-035 is not touched in code. [Observed]

## Not verified

- Behaviour under a screen whose configuration (Stage-2) detectors would match a directory name: `secretPathOf` passes the path to
  `screenBody`, which uses the stage-1 detectors for a path that does not classify as stage 2. This is an existing precedent shared with
  the derived structure and size partition; not probed.
- The e2e and live tiers and `npm run check:all`; the CSP header on the new page (the shared `add` path was assumed).
- Whether a duplicate card could reach the render (assumed impossible, since check fails `subsystem-duplicate` and render reads a
  passed revision; not traced).
- The full brief v39 text beyond the paragraph, and the lean and v38 brief bytes beyond what brief.test.ts asserts.
- Fidelity-packet claim parity for card blocks, beyond the passing render tests.
