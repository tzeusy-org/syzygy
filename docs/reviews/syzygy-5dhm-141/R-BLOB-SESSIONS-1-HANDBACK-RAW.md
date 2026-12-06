Reviewed commits: 91277459f3efe4a8803c45533fc13311a894c22d..bdeb2c5492a157a620d86d0633787eaa06331f0a
Verdict: CONFIRM WITH EXCEPTIONS

No observable behaviour change, so no spec amendment is needed. The one exception is a missing test for closing sessions when a read fails. (A copy was also sent by message to worker-5dhm141, at its request.)

What holds:
- A session read matches `readBlobs([path])` (git-object-reader.ts:199–226): same `failure()` error mapping, a fresh per-call budget (`resetCall`), a new `Walk` from the pinned commit each read, and the store dropped on failure and reopened on the next read.
- Reads are sequential in every reader (manifest-facts.ts:267, import-facts.ts:244, test-names.ts:202, rough-edges.ts:175, doc-references.ts:157, changelog-timeline.ts:166, and reference tables and harvests via `readAdmittedText`); no `Promise.all` or `map(async)`. This matters because one session shares one budget counter.
- The bounds stay apart: imports use their own 256 KiB session (check.ts:816), and each reader re-checks its own limit on the returned bytes. Read order is unchanged in check and render.
- Sessions close in `finally` blocks (check.ts:351–353, render.ts:540–550, body-reads.ts:37).
- With no session, each read falls back to one `readBlobs([path])` call, as before (body-reads.ts:27). The forged double's `openBlobSession: undefined` (check.test.ts:1443) is correct.
- Tests: body-reads.test.ts plus check.test.ts at bdeb2c549 gave 344 passed, matching the mutation record's baseline.
- Evidence: only evidence files changed between 3eea61066 and bdeb2c549, so the mutation record ran on the reviewed code. All 15 mutants were killed, and each stores its old and new text. Before and after digests match for all 5 render and 3 check members.

Findings:
1. should-fix (body-reads.ts:37, check.ts:351, render.ts:548): no test covers closing a session when a read fails. M2, M6 and M15 only delete the close; a mutant that keeps the close but moves it out of the `finally` would survive. Repair: add a test whose reader double throws a plain `Error` for one path, and assert that the call rejects and that the closed count equals the sessions count. Add that mutant to the harness.
2. note (body-reads.ts:13): the `BodyReads.read` comment does not say reads must be awaited one at a time, which the shared `resetCall` budget and `drop` require. Add that sentence.
3. note (render.ts:531 and body-reads.ts:16): two exported functions are both named `openBodyReads`, with different signatures. Rename the render.ts wrapper or drop it.
4. note (render.ts:270): render opens two 1 MiB sessions, because `renderManifestFacts` does not share `renderBodyMembers`' session. Output is unaffected. Share it or add a comment saying why not.
5. note (check.ts:809–813): only tests and the measure script omit the optional `read` on `deriveCheckBodyFacts`. Make it required or say in its comment who omits it.
6. note (body-reads-timing-2026-12-06.json, `before.check`): the before check timing ran body_reads_measure.mts's copy of the old inline readers, not `checkSubject`. Say so in `before.reads`.