REVISE

Subject: `openspec/changes/dossier-newcomer-probe/proposed/polaris-generation/spec.md` and the implementation, at `d6dbb9fa788b9bbb70e9ac24034378dd55fafd20`, spec SHA-256 `03e326a7781e0b19b4b50fe6889280c30615c541a2f72d644dd27e0e4bc29218`.

1. **The spec says the packet holds none of the clone, the drafts, the understanding record, the verdict or the read account, but the packet holds all of them in rendered form. Criteria (a) and (f) fail at the letter, and the spec's own falsifier is triggered.**
   - [Observed] spec.md:35 says the packet holds "nothing else of the render: … no clone or source span, draft, understanding record, inventory, brief, verdict, transcript or read account". Scenario spec.md:278 says "nothing of the clone, the drafts, the understanding record …". The falsifier at spec.md:313 says "A packet holding a byte of the clone, the drafts or the machine view … falsifies it".
   - [Observed] `buildNewcomerPacket` (packages/polaris-dossier/src/newcomer-probe.ts:110) keeps every `.html` file outside the region. The site holds these pages:
     - `understanding.html`, which renders the agent's understanding record (render.ts:1242–1250, included at render.ts:1429 for editorial drafts);
     - `discovery.html`, the agent's read and selection account plus the objects this render read (render.ts:1281–1306);
     - `executions.html` and `clarifications.html`, both draft accounts;
     - `review.html`, which states the fidelity verdict, the reviewer session identifiers and its basis (render.ts:1339–1369);
     - `sources/<digest>.html`, which holds "exact admitted text" of clone blobs (dossier-site.ts:82–83).
   - [Inferred] Beyond the wording, the probe asks for purpose, thesis, architectural choice and limits while the reader is given `understanding.html`, the agent's own record of exactly those. design.md D4 warns that this measures self-consistency rather than comprehension.
   - Repair, one of two:
     - (i) Exclude the account and report pages (understanding, discovery, clarifications, executions, review, how-this-dossier-was-made, appendix, size-report) and keep the reading pages plus `sources/*`. Then restate the spec as "no run record other than the rendered pages" and disclose that source pages quote admitted clone text.
     - (ii) Keep every page, and reword spec.md:35, the scenario at :278 and the falsifier at :313. Say the packet carries no run record (clone file, draft, understanding record, inventory, brief, verdict file, transcript) beyond what the rendered pages themselves show. Name the pages that render the draft, the verdict and source text, and test the reworded claim.

2. **The spec says citation resolution is Observed, but the review-check report says it is Inferred.**
   - [Observed] spec.md:35: "That Syzygy built the packet, its digest, that the answers name it and that each citation resolves are Observed … and the review-check report SHALL say so."
   - [Observed] review.ts:135 says "the rebuilt packet, its digest and whether the answers name it are Observed. Everything else about the probe is Inferred". The report's `observed` member (review.ts:262) carries only `packetSha256` and `verdictNamesPacket`. `NEWCOMER_INFERRED[0]` places "that each cited location is a section of a packet page" inside an Inferred item.
   - Repair: add an Observed member for newcomer checks (for example `citationsResolve: true|false`, from the absence of `unresolved-reference` problems), name it in the disclosure, and add a test asserting it.

3. **The newcomer session-identity rule excludes only the authoring session, not the sessions that saw the project.**
   - [Observed] `validateNewcomerAnswers` refuses only identifiers in `authoringSessionIds(run)` (newcomer-probe.ts:149–150; review.ts:182, 439). `distinctFrom` names only the authoring session (review.ts:185). Answers declaring the inventory session's identifier, or a counted fidelity or design reviewer's, validate and count.
   - [Inferred] The spec's "the same session-identity … rules" (spec.md:35) is ambiguous: design excludes the authoring session only, while fidelity also excludes the inventory session. For a reader defined as "a reader who has never seen the project", the inventory session and the review sessions are exactly the collisions that matter.
   - Repair: refuse identifiers declared by the authoring session, by any frozen inventory revision, and by any checked fidelity or design verdict. State that list in the spec sentence and in `distinctFrom`, and add a collision test for each.

4. **Grades are not carried as a typed value on any surface.**
   - [Observed] `NewcomerAnswerOfRecord.grade` (newcomer-probe.ts:201, 215) is built and then dropped. The machine view items are only `{id, text, label}`.
   - [Observed] The literal `not-graded` appears only in the summary line (newcomer-probe.ts:234). Answered items say "ungraded, grade Unknown" (newcomer-probe.ts:250), and cannot-answer items say nothing about a grade (:251).
   - [Inferred] The spec's "every grade SHALL be Unknown with the reason `not-graded`" (spec.md:35) and the falsifier "any grade other than Unknown" cannot be checked per question from the machine view.
   - Repair: emit the grade with reason `not-graded` in every per-question item text (or as a typed machine-view member), and pin it in newcomer-probe-run.test.ts.

5. **The render screens the reader's words differently from other agent strings.**
   - [Observed] The newcomer path withholds on any non-undefined `screenBody` outcome (render.ts:375). Other agent strings use `clean`, which withholds only on `'secret-detector-match'` (render.ts:752). The spec says "as it screens every agent string" (spec.md:35).
   - [Observed] No test exercises the review-check verdict screening (version 2.63) on a newcomer document. newcomer-probe.test.ts covers only render-side screening (:137).
   - Repair: either reuse `clean`, or state the stricter rule in the spec. Add a review-check test in which a detector match in `text` or `reason` yields a `schema` problem, the frozen bytes are `WITHHELD_VERDICT_BYTES`, and the answers do not count.

6. **Status reports stale answers as validated, does not check the frozen bytes, and now counts newcomer files as review packets and verdicts. None of this is in the spec.**
   - [Observed] `newcomerProbeLine` (status.ts:122–137):
     - it prints "newcomer answers N validated; the reader answered X of 7" from the frozen file without comparing it to the check record's sha256;
     - it does not say whether those answers still count (retired answers read the same);
     - it carries no Inferred label for a count taken from the reader's file.
   - [Observed] `REVIEW_PACKET_DIR` and `REVIEW_VERDICT_FILE` (state-directory.ts:38–39) now admit newcomer entries, so `steps.reviewPackets` and `steps.reviewVerdicts` (status.ts:174–175) include them, and a newcomer packet alone moves `state` to `reviewing`. This is observable behaviour the spec omits.
   - Repair:
     - check the frozen digest against the check record;
     - label the count Inferred and say it may be retired at the next render;
     - either exclude newcomer entries from the review counts, or add a sentence to the spec saying they are counted.

7. **Waiting sessions and `await` take kind `newcomer` in code but are unspecified and unreachable.**
   - [Observed] Waiting-session code accepts `newcomer` in three places: the `await` directory regex (waiting-sessions.ts:558), `deliverReview` (session-handover.ts:478–479) and `waitingReviewPrompt` through `sessionNoun` (session-handover.ts:270, 340).
   - [Observed] `start all` starts only fidelity and design (session-handover.ts:405), so no newcomer session ever waits, and `await` on a `newcomer-N` directory refuses with "was not started to wait".
   - [Inferred] A reader that continued across revisions would no longer be a newcomer, so this outcome is right, but the spec does not say it.
   - Repair: add to spec.md:35 "a newcomer session is never started to wait and is never delivered a later round". Make `deliverReview` and `waitingReviewPrompt` refuse kind `newcomer` explicitly, with a test.

8. **The Lean form is unaddressed.**
   - [Observed] No `polaris-dossier-local-lean` code exists in packages/ or apps/ (no grep hit in non-test sources), and the amendment is silent on forms.
   - [Inferred] Citations are resolved by `scanDossierPage` section ids (newcomer-probe.ts:111). A Lean site's ordered pages may not use `<section id>`, which would make every citation unresolvable.
   - Repair: state that the probe's location rule applies to forms whose pages carry section identifiers, or define the Lean location, before the Lean renderer lands.

9. **Smaller precision nits.**
   - [Observed] spec.md:35 "Its session SHALL be started, launched and recorded as a review session that the operator starts from its printed prompt is under this requirement" is ungrammatical. Repair: "… recorded as a review session that the operator starts from its printed prompt is recorded under this requirement".
   - [Observed] The 50-path bound is enforced on `cannot-answer` too (newcomer-probe.ts:164), but the spec states it only for `answered`.
   - [Observed] Blank (whitespace-only) text is refused (newcomer-probe.ts:133), but the spec says only "1 to 2,000 characters".
   - [Observed] Cannot-answer items render ".." when the reason ends in a period (newcomer-probe.ts:251; the test pins it at newcomer-probe-run.test.ts:76).
   - [Observed] On the review page, long hex runs inside the reader's text are regrouped by `regionMarkup` (dossier-render-local.ts:40–44), so the text shown is not byte-for-byte "the reader's words".
   - [Observed] `SESSION_ROLES` (session-usage.ts:24) omits `newcomer`, so a newcomer session's usage never enters the cost line.
   - Repair: tighten the spec's bounds sentence, strip a trailing period before appending, and either note the regrouping or exempt newcomer items from it.

[Observed] What I verified and how:
- At HEAD `d6dbb9fa7` I confirmed the spec digest with `sha256sum`.
- I diffed the predecessor REQ-035 block (from "### Requirement: Fresh-context review in the operator-agent mode" to the end of dossier-review-reports' spec.md) against the proposed file. There are zero deleted lines: only the 2.98 paragraph, five scenarios and one case are added, in order, so the inherited text is unchanged.
- I read the full implementation diff `91277459f..f8f4e9215` for packages/apps/vitest.tiers.ts and the evidence directory, and checked claims against these sources:
  - `newcomer-probe.ts`;
  - review.ts (packet, check, counting, `latestCheckedVerdict`), review-packet.ts, render.ts (the pending-draw, decide, redraw path and the page set at 1242–1429);
  - session-handover.ts (prompt, `start all`, delivery), waiting-sessions.ts (`await`), status.ts, state-directory.ts, step-measures.ts, session-usage.ts;
  - local-render.ts `reviewPageOnly`, dossier-render-local.ts `regionMarkup`, and dossier-site.ts's page list.
- Confirmed as correct:
  - no answers, retired answers and a missing site all render the summary line and all seven questions Unknown with a reason, on the review page and in the machine view;
  - stale or unresolved answers are recorded and never counted;
  - the probe never enters `reviewsStillRequired`, never blocks (`newcomerBlocking` is false), and does not change readiness;
  - the newcomer packet is excluded from the design packet's region comparison (it is built from `pending`, whose outside-region equality the design check enforces);
  - the stand-in run in newcomer-probe-run.test.ts exercises session-prompt → review-check → launch-form → render, and also a retirement case.
- I did not run the test suites. Running vitest would write caches into the read-only worktree, so the test claims rest on reading the tests and the evidence script and record under docs/evidence/syzygy-fnry-7/.
