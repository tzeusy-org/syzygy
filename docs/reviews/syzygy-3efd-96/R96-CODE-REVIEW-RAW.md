# Review: syzygy-3efd.96 review-check verdict screening
Verdict: REVISE
Reviewed commit: f9d1a248ced0f86f2bc0fe35eb7ed2a66ea65f5e
Reviewer: fresh-context general-purpose agent, 2026-11-29

Subject: the diff `64c0ed9b4776d3a50cb67f9346f1aa3b182597ef..f9d1a248ced0f86f2bc0fe35eb7ed2a66ea65f5e`, which has five commits.
Governing text: AGENTS.md ("never let a secret be indexed, rendered or sent"), SEC-5 in
`.syzygy/governance/doctrine/security.md`, and REQ-polaris-generation-034 and -035 in
`openspec/changes/polaris-dossier-local-agent-mode/specs/polaris-generation/spec.md` on main.

## What I ran (detached worktree at f9d1a248c, after `npm ci`)

- [Observed] `vitest run` over `verdict-screen.test.ts` and `review.test.ts`: 2 files, 91 tests passed.
- [Observed] `vitest run render.test.ts -t design`: 30 passed, 117 skipped.
- [Observed] `npm run typecheck`: exit 0.
- [Observed] `dossier-render-provider-golden.test.ts`: 1 passed. The diff touches no file under `apps/`, so the golden test is unchanged.
- [Observed] Probes: I copied `review.test.ts` to a scratch `probe96.test.ts`, listed it in the worktree's `vitest.tiers.ts` and appended probes.
  - Every token was built in pieces at run time, for example `['gh','p_'].join('') + '0001' + 'q'.repeat(32)`.
  - I committed nothing and removed the worktree.

## Member list, re-derived from both issued schemas

I re-derived it from `localVerdictSchema` (draft-schema.ts:727-745) and `localDesignVerdictSchema` (draft-schema.ts:757-768).

- [Observed] String-valued members:
  - schemaVersion, pinnedRevision, packetSha256 and sessionId;
  - entryId, disposition, blockIds, reason and quotations;
  - accuracy, spanIds, blockId and verdict;
  - severity, subject, target, message and readiness;
  - page.
- [Observed] Screened: blockId, blockIds, entryId, packetSha256, page, quotations, sessionId, spanIds and target.
- [Observed] Free strings left out: `reason` and `message`. The test excludes them on purpose (verdict-screen.test.ts:33).
- [Observed] Enum or const members left out: schemaVersion, pinnedRevision, disposition, accuracy, verdict, severity, subject and readiness.
  - The schema refuses any value they do not allow, and schema details never quote a value (closed-schema.ts:96-180).
  - But the frozen verdict still holds the value as written (finding 2).
- [Observed] A member the schema does not know is not screened either, at any name (finding 2).

## Findings

1. **Blocking.** The unscreened prose of a verdict reaches a store and a send. The change's stated reason for leaving it out is false.
   - Where:
     - packages/polaris-dossier/src/verdict-screen.ts:10-11 says: "A `reason` or `message` is the review session's prose: no output carries it, so it is not screened here".
     - A-350 repeats the same scope (AGENT-ADOPTIONS.md row A-350).
     - The outputs that carry it are review.ts:199 (frozen bytes), and polaris.ts:653 and polaris.ts:667-673 (the inventory repair message).
   - Scenario: [Observed, probe A] a verdict that otherwise validates has a token in `inventoryAccuracy[2].reason` and another in `findings[0].message`. Then:
     - review-check records `outcome: validated` with `blocking: true`;
     - `reviews/fidelity-verdict-0.json` holds both tokens verbatim;
     - `inventoryRepairMessage(1, repairSides(readVerdict(run,'fidelity',0)).inventory)` contains the reason token. The `polaris` loop types that message into the inventory session (polaris.ts:900), so its provider receives it.
     - The author session is told to read the frozen verdict too (polaris.ts:896).
     - The report and the check record do not carry the tokens.
   - Why it matters:
     - SEC-5 says "A secret reproduced in any Syzygy surface, store, or endpoint breaks the trust floor", and AGENTS.md forbids a secret being "sent".
     - So acceptance criterion 1 ("no secret-shaped verdict value reaches ... reviews/ ... or anything later stages read") is not met.
     - This leak existed before the change. But the change claims to close the class, and its comment and adoption row state the opposite of what the code does.
   - On criterion 2:
     - [Inferred] A verdict can bring in new text. A quotation that verifies is located in an admitted span, which screening has already passed, so it adds nothing.
     - But the prose around it, and any quotation that fails to verify, is the review agent's own text. Freezing happens whatever the outcome.
     - The spec labels the session's freshness and confinement Inferred, and a local agent can read the clone. So "the prose quotes only screened draft text" is not a guarantee.
   - Repair:
     - Screen every string of the verdict, prose and enum members included, with `detectorsOnly`. The screened-member set then stops mattering for safety.
     - On a match, the verdict is refused, and the frozen bytes and every output carry fixed words. A matched prose string equals itself, so it is replaced whole.
     - A clean verdict stays byte-identical.
     - Then correct the comment at verdict-screen.ts:10-11, the test at verdict-screen.test.ts:29-34 and the A-350 row.
     - Alternatively, if prose stays unscreened by choice, the comment and A-350 must say so, and polaris.ts must screen `reason` before typing it into another session. As it stands, the statement is false.

2. **Blocking.** The frozen verdict copies, verbatim, the values at enum members and at members the schema does not know.
   - Where: review.ts:199, where `frozenBytes` is `bytes` whenever nothing at an identity member is withheld.
   - Scenario:
     - [Observed, probe C/D] The verdict carries `notes: <token>`, `readiness: <token>` and `schemaVersion: <token>`.
     - Outcome is `refused`, from schema problems at those paths with no value in the details. The record and the report are clean.
     - But `reviews/fidelity-verdict-0.json` holds all three tokens.
     - The verdict never counts, so no later stage reads it. It is still a Syzygy store holding a secret-shaped value Syzygy wrote there (SEC-5 "store").
     - [Inferred] The session's own `verdict.json` already holds the same bytes, but that file was written by the agent. The frozen copy is Syzygy's.
   - Repair: the same as finding 1. Screening every string closes this too.

3. **Note.** When the detectors cannot decide, the check record's own member names are replaced and collide, and the record no longer names the frozen bytes.
   - Where: review.ts:200-217 runs `withoutWithheldIdentities` over the whole record. identity-screen.ts:131 writes `out[words(key)] = copy(entry)`, so two keys that both become `withheld-identity` overwrite each other.
   - Scenario: [Observed, probe B] a screen whose `screenBody` throws once the packet has been built. Every verdict member name is then `undecided`, and an undecided name is replaced wherever it appears in full.
     - The record's own keys `verdict`, `sessionId` and `readiness` are verdict member names too, so they are replaced.
     - The record's top-level keys came out as `[format, runId, kind, number, checkedAt, outcome, withheld-identity, packet, session, problems, counts, label]`.
       - `verdict: {file, sha256, bytes, packetSha256Named}` is gone, overwritten by the readiness object.
       - `session.sessionId` is renamed.
     - The frozen verdict collapsed to one member, `{"withheld-identity": ...}`.
     - [Inferred] The same applies to an undecided identity value that equals a string Syzygy writes in the record, such as `fidelity`, `Inferred` or `refused`. That value is replaced inside the record too.
   - Effect:
     - Fail-closed holds: the outcome is `refused`, and `latestCheckedVerdict` stops at `outcome` (review.ts:272).
     - But criterion 5's binding is lost for this record: the record no longer names the frozen bytes' digest, and the frozen verdict is lossy.
   - Repair:
     - Apply the scrub to the values derived from the verdict (`problems`, `session.sessionId`, `verdict.packetSha256Named`), not to the record's skeleton.
     - Where member names collide, build the frozen verdict without merging them, for example with distinct numbered fixed words or a fixed placeholder document.
     - Add a test that runs review-check end to end with a screen that throws.

4. **Note.** The fixed words can be confused with a real identifier.
   - Where: waiting-sessions.ts:394-397 compares `check.session.sessionId` with the current verdict's sessionId to disclose a continuing reviewer.
   - Scenario: [Inferred] an earlier verdict's sessionId was withheld, so its record holds `withheld-identity`. A later verdict that declares the literal handle `withheld-identity` is then disclosed as continuing a reviewer it is not.
   - Effect: a value-equality reader cannot tell the fixed words from an identifier, and that is true of every record using them. The impact is small, since the disclosure only over-reports.
   - Repair: refuse the literal `withheld-identity` as an identity in the verdict schema, or make continuity skip records whose sessionId is the fixed words.

5. **Note (criterion 6).** Lines and behaviours without a test, or without a mutant in run 3 (24 of 24 killed):
   - review.ts:184, `placementSubjectOf(opened.subject)`:
     - Nothing tests that review-check refuses when the loaded screen differs from the run's bound policy or visibility (the screen.ts:135-141 branches).
     - A mutant passing `undefined` as the subject would survive [Inferred]. render.test.ts:805 covers render only.
   - verdict-screen.ts:15: run 3 drops 5 of the 9 members. The drops of `entryId`, `quotations` and `target` were never run. [Inferred] The end-to-end test would likely kill them.
   - `undecided` through review-check:
     - Only the unit test covers it (verdict-screen.test.ts:44-53).
     - No end-to-end test checks that an undecided value is replaced whole while its quoted form is replaced inside a sentence. I checked this by hand: probe E showed `intro` replaced in `blockIds` and `target`, with the prose kept.
   - review.ts:186 and 199, the `verdict === undefined` disjunct:
     - It is equivalent: `withheld` is empty whenever `verdict` is undefined.
     - No not-json verdict is run through review-check with the screen loaded. The `'not-json'` problem kind appears only in check.test.ts and rerender-measure.test.ts.
   - The key-collision case of finding 3 has no test.
   - Finding 1: a test pins that prose is not screened (verdict-screen.test.ts:33). Under the repair that test inverts.

6. **Note (criterion 3).** Fail-closed holds otherwise.
   - [Observed] `detectorsOnly` maps a throw to `undecided`. Both `undecided` and `matched` add a `schema` problem, so `blocking` is null and the outcome is `refused`.
   - [Observed] A screen that cannot be loaded refuses at stage `screen` before `nextVerdictNumber` and before any file under `reviews/` is written. The only file written is one `steps.jsonl` refusal line, which carries no value (review.ts:185).
   - [Observed] `screenBody` without a path also runs the active-content scan (screen.ts:275-276). An active-content answer is mapped to `admitted`, which is correct for detectors-only. If that scan throws, the value becomes `undecided`, which fails closed.
   - [Inferred] The split between the frozen-verdict write and the record write (review.ts:226-227) was there before the change and was not altered.

7. **Note (criterion 5).** Downstream digest bindings hold for every verdict that can count.
   - [Observed] Scrubbed bytes are frozen only when something is withheld, which always adds a `schema` problem, so the verdict is never `validated`.
   - [Observed] `latestCheckedVerdict` checks `outcome` before it compares `recorded.sha256` with the frozen bytes (review.ts:272-277). `reviewOfRecord` and `designReviewOfRecord` therefore only ever read byte-identical verdicts.
   - [Observed] `packet.sha256` is the rebuilt packet's digest, and `observed.verdictNamesPacket` compares against the raw value. Neither is affected.
   - [Observed] For a clean verdict, the frozen bytes equal the input (review.test.ts, "writes the verdict it was given byte for byte"), and the golden test passes unchanged (criterion 4).
   - The one exception is finding 3.

8. **Note (criterion 7).** A spec statement is needed, and none exists.
   - [Observed] Neither the .95 range nor this range changes `openspec/`.
   - The change adds a validation condition: a verdict naming a secret-shaped value never counts. It also changes what is frozen: not the bytes as written.
   - REQ-polaris-generation-035's validation list ("Syzygy SHALL validate the verdict before it counts: its schema; ...") does not state either.
   - Draft for REQ-polaris-generation-035, to follow "A verdict that fails validation SHALL be recorded and SHALL NOT count as a review.":
     > Syzygy SHALL screen every string of a verdict, and every member name, with the run's secret detectors before it records the verdict. A string or member name a detector matches, or that screening cannot decide, is a validation failure at its path, recorded in fixed words that name no value, and the verdict SHALL NOT count. The frozen verdict, its check record and every output of the check SHALL carry the Syzygy-written words `withheld-identity` in place of each such value, and the check record SHALL name the digest of the bytes it froze; a verdict with no such value SHALL be frozen byte for byte as written. Where the screen cannot be loaded, Syzygy SHALL refuse the check and freeze nothing. No text a verdict carries SHALL be sent to another session, or reach any page or store, unless it has passed this screen.
   - If finding 1 is resolved by keeping prose out of the screen instead, the first sentence names the identity members, and the last sentence still binds polaris.ts.
   - A spec version needs its own adoption row and tag (CC-SPEC-10).

## Counts

- Blocking: 2 (findings 1 and 2).
- Notes: 6 (findings 3-8).
- Probes run: 4 (A, B, C/D, E). All used tokens built at run time; none was committed. I did not probe the screen-load refusal myself; the existing render.test.ts design test covers it and passed.
