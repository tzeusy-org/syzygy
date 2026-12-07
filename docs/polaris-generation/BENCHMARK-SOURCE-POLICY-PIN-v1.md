# Polaris benchmark source-policy pin, version 1

Protocol addendum `polaris-benchmark-source-policy-pin/1`, for bead
`syzygy-ycnt`. It corrects one stale clause of protocol version 4 beside it,
because version 4 cannot be edited without becoming another version.

This addendum binds over `docs/polaris-generation/BENCHMARK-v4.md` (protocol
`polaris-benchmark-protocol/4`, SHA-256
`1b5d29ef3733a25f7091c7f07a06f9c09d4e8498d8f6503a359d9da97885693b`, frozen by
`docs/evidence/syzygy-5dhm-147/protocol-freeze-v4-r5.json`, SHA-256
`0fb0a498ce51cb3686a8403b152fa1fd95220048e680bdf4e55becbcf6e63b34`). It is an
experiment's procedure addendum, not a specification: it changes no adopted
requirement, binds no render or run, and modifies no file frozen by
`protocol-freeze-v3.json` or `protocol-freeze-v4-r5.json`.

## The stale clause

Step 1 of "Arms and the shared clone" in `BENCHMARK-v4.md` says, verbatim:

> the dossier run's own screening policy (`.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json`, `dossier-declared-source/3.0.0`, the policy `packages/polaris-dossier/src/policy-snapshot.ts` binds)

*Stale since 2026-12-07 (A-429, then A-431).* [Observed] When version 4 was
first frozen (commit `807071712`, `protocol-freeze-v4.json`) and when A-416
adopted its fourth freeze (commit `477bfe09`), `policy-snapshot.ts` bound
3.0.0, so the three descriptions named one policy. Since A-429 (commit `45776b57`) new
dossier runs bind 5.0.0, and since A-431 they bind 6.0.0
(`POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v6.json`). The clause's path and
version are still exact; its last description, "the policy
`policy-snapshot.ts` binds", is false for any run started now, and "the
dossier run's own screening policy" is false for a dossier run started now.

`BENCHMARK-v4.md` is not edited to say so. Its bytes are the digest the
scorer (`scripts/score_benchmark_v4.mjs`) compares before it scores, and the
digest three frozen addenda name as their parent; an edit there would make
every version 4 score refuse and, by version 4's own rule ("a change to any
part is a new version"), would be a new protocol version.

## The pin

For every subject of every pass scored under protocol version 4:

1. The screened tree and the shared clone are built under
   `.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json`,
   `dossier-declared-source/3.0.0`, SHA-256
   `1b9726884376922805fc8ebd973bdb4dc25ff54464264cdb995662806117a16e`, exactly
   as step 1 names it. That policy file is committed and unedited, and
   `scripts/dossier_pilot_screened_tree.mjs` takes the policy bytes from the
   manifest (`policyBlob` or `--policy-file`), refusing bytes that do not hash
   to the manifest's digest, so the policy a run under version 4 screened
   with stays reproducible. The counts also depend on the screen code
   (`packages/polaris-dossier/src/screen.ts`, loaded from `dist`), which is
   not a version 4 frozen part: a later change there is caught only by the
   rebuild's fail-closed comparison of counts with the manifest, not by this
   pin. [Observed] Since `477bfe09` that file has changed only in a comment.
2. The `polaris` arm's dossier run binds whatever policy the runtime binds when
   it starts (6.0.0 today). Its `run.json` names that policy
   (`screeningPolicy`: path, version, SHA-256); the pass's report states that
   version and digest for each run, beside the run's own screen counts.
3. One pass pools only subjects whose dossier runs bound the same policy. A
   subject whose dossier run bound another policy is reported on its own,
   with that policy, and is not counted in the pass's pooled figures; a pass
   is not complete until every subject has a run under the pass's one
   policy. [Observed] The frozen scorer and tally read no `screeningPolicy`,
   so this is checked by reading each run's `run.json`, not by them.
4. Nothing else in version 4 changes. Every arm still reads the one shared
   clone, so reach stays equal: the dossier run re-screens a tree already
   screened under 3.0.0 and may see fewer files than the plain arm, never more.
   Step 1's premise that the clone is screened under "the dossier run's own
   screening policy" no longer holds for a run started now; equal reach rests
   on the one shared clone, not on that premise.

Why pin 3.0.0 rather than follow the runtime. [Inferred] Version 4 compares
the arms of one subject over one shared clone, and a pass pools subjects;
moving the clone's policy partway through version 4 would change what every
arm of later subjects reads, which version 4 permits only as a new version.
Keeping 3.0.0 keeps version 4's calibration and passes on one clone policy. A
protocol that builds its clone under 6.0.0 is a new protocol version, with its
own freeze.

What this does not claim. [Inferred, not measured] 5.0.0 admits MADR
`docs/decisions/` records and decision-named ADRs that 3.0.0 withholds, and
6.0.0 delivers the D11 raw-read disclosure; a dossier run under 6.0.0 over a
3.0.0 clone sees none of those records, and its pages carry the disclosure.
No measurement here says how far either moves a score, which is why item 3
keeps one dossier policy per pooled pass.

## Freeze commitment

This file is frozen by its SHA-256 in
`docs/evidence/syzygy-ycnt/source-policy-pin-freeze-v1.json`; the commit that
adds that record is the freeze. A change to this file is a new version with a
new freeze record. `packages/polaris-dossier/src/benchmark-source-policy-pin.test.ts`
checks the parent protocol, its freeze record, the pinned policy and this
file (on disk and in the freeze record) against literal digests, and that the
quoted clause above is still the parent's text.
