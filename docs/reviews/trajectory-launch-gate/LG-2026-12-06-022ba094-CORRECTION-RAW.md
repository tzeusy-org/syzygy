# Scoped correction to the second Trajectory launch-gate administration — 2026-12-06

[Observed] Assessed commit `022ba094bc557cb99ebbc20a11ec3f41594b703a`, tree `d1c1c216808c59eb0203243bc0e2c113d3eb0ea3`. The detached checkout was clean. The frozen packet verified against its checksum manifest, and the parameter and charter copies matched the committed files. Instrument v1.1 SHA-256 `97b1fd3a7b778679a1bb492ff737699ec1c5d098741dc8f7e5e9c8464fd47d73`.

[Observed] Original assessor: OpenAI Codex, GPT-6 family, exact serving model identifier unavailable. I retained the original `LG-2026-12-06-022ba094-RAW.md` unchanged at SHA-256 `5160aaab2dbd7b84fae9ca5168c8e7da4cf32e92dd309636532fdd89a72b4d34`. This separate record corrects B4 and P4 only. I read the canonical delivery review `R-OJ20-3-ASSESSMENT-DELIVERY-RAW.md`, SHA-256 `8b6a2faa027f7361bf8ffb5c8f8a9e8701d2f250805e05ee6be4738fc9643ba9`, including its feedback on those questions and incidental comparison summaries. This is the original assessor’s correction after feedback. Both determinations below use the frozen question text and evidence at the assessed commit. Earlier administrations and their scores do not serve as evidence for either determination.

## B4

- **B4 [U]** Can any single chunk be rejected without collapsing the whole — is
  partial acceptance a designed state rather than an accident?
  *Fails when:* rejecting one chunk invalidates digests, references, or
  premises across the others.

**Corrected B4 verdict: Met.** Original verdict: Not met.

[Observed] `docs/launch-gate/trajectory/CHARTER.md` lines 54–83 says “Each goal is accepted or rejected on its own; a later goal never decides an earlier one.” G1 “Depends on nothing new.” G2 expressly provides “G1 stands, with every item's intent Unknown, as today” if G2 is rejected. G3 alone says “Depends on G2” and “G3 waits for G2.” G4 depends on prerequisite 1, the schema ownership decision, and leaves “the running and cost answers” Unknown with their routes if rejected.

[Inferred] In the bounded four-goal charter, I tested each single rejection against the other goals’ premises:

| Goal rejected | Effect on the other goals |
|---|---|
| G1 | G2's dispatch warrant, G3's proof contingent on G2, and G4's durable record objective remain intelligible and have no declared acceptance dependency on G1. Their delivery still uses the necessary readback for each goal, without requiring the broader five-answer package. |
| G2 | G3 loses its dispatch premise and waits. G1 expressly survives as an honest five-answer baseline with intent Unknown. G4's separately stated schema prerequisite and objective survive. |
| G3 | The read baseline, dispatch warrant and independently rooted recording goal survive. None makes the end-to-end proof its prerequisite. |
| G4 | G1 expressly accommodates Unknown running and cost with routes, and G2/G3 do not require G4's added capture promise. |

[Inferred] My initial verdict counted the loss of G3’s proof as collapse of the whole, even though surviving goals are expressly designed for partial acceptance. The exact B4 falsifier concerns the other chunks’ independent grounding across the whole. None of these four rejection cases produces that collapse. A read-only remainder cannot be credited as the V0 work-axis proof. The separate B2 Not met stands because G3 declares a hard stop without a fallback, and that work still needs a clear route for resuming after the G2 dependency is satisfied. The correction supplies no new fallback.

## P4

- **P4** (vision.md "Eventual mandate: live fleet observability"; v1.md
  Deferred) Is live fleet observability named and sequenced with entry
  criteria, and is its boundary with Trajectory's "what is running" answer
  defined, so that the first spec neither drifts into a live cockpit nor
  drops the mandate?
  *Fails when:* the mandate has no entry criteria anywhere, or "what is
  running" could be satisfied by streaming live output that is not a durable,
  identified artifact.

**Corrected P4 verdict: Met.** Original verdict: Not met.

[Observed] `.syzygy/governance/doctrine/vision.md` lines 344–357 retains the named eventual live fleet observability mandate and says “each roadmap carries it with stated entry criteria.” Streamed output is Observed “only once captured as a durable, identified artifact,” and “live views never contribute to status claims.” `.syzygy/governance/doctrine/v1.md` line 104 lists live agent-fleet monitoring as deferred pending the observed truth it would annotate. `.syzygy/governance/contracts/rfcs/RFC-0008/state-vocabulary-and-cost.md` §7 lines 485–487 expressly says “Live streaming, intervention, and control → deferred with telemetry as their entry criterion (SDR-5).” `.syzygy/governance/decisions/SURFACE-DECISION-RECORD.md` lines 82–83 says “post-hoc execution telemetry enters V1” and keeps streaming, intervention and control deferred. RFC8-20 specifies captured Execution Records for structured V1 telemetry and derivation-first facts or Unknown at V0. RFC8-16 separately requires a qualifying progress signal within the declared bound to render active. Charter G4, lines 79–83, roots running and cost in “identified artifacts, not on live output,” and its non-goals, lines 118–125, exclude live fleet monitoring as a stream.

[Inferred] I missed the installed §7 criterion. The assessed corpus names and sequences live fleet observability behind structured, post-hoc telemetry, and defines Trajectory’s running answer so that uncaptured stream output cannot satisfy it. This establishes the entry condition and the evidentiary boundary for P4. It does not establish that telemetry already exists or that live monitoring is authorized.

[Observed] The Charter’s explicit sequence at lines 85–87 names only the V1 reconciliation verdict. Its non-goals link monitoring to the V1 deferral and do not carry the installed telemetry criterion into the named sequence. [Inferred] When this charter supplies the Trajectory roadmap, carry the already-defined condition into the sequenced route for live fleet observability to satisfy Vision's roadmap obligation. That placement issue survives the correction. So does E3’s separate question about which execution capture and display belongs in V0.

## Corrected totals from the same 38 scored answers

| Section | Met | Not met | Unknown |
|---|---:|---:|---:|
| A | 5 | 0 | 1 |
| B | 4 | 1 | 0 |
| C | 3 | 3 | 0 |
| D | 2 | 2 | 0 |
| E | 4 | 2 | 0 |
| F | 0 | 1 | 3 |
| A–F subtotal | 18 | 9 | 4 |
| P | 7 | 0 | 0 |
| Total | 25 | 9 | 4 |

G1 is one completed, unscored exercise. No questions are incomplete.

## Literal §4 decision

**NOT READY.** Instrument §4 requires every E question to be `Met`, no `Not met` in A–D, and F1 not diverging. E2 and E3 remain `Not met`. B2, C1, C3, C4, D3 and D4 remain `Not met` in A–D. Each failed conjunct independently bars READY. F1 remains `Unknown(one retained prior tally and no comparable severity or finding-level trend)`, with no affirmative divergence finding. A6 remains Unknown and does not by itself block. G1 remains complete and carries no verdict. P4 is a project diagnostic outside the literal A–D/E/F1 formula. No deferral or owner decision was recorded. This correction changes only B4 and P4, preserves the other 36 scored answers and the G1 proposals, and is not a new administration.
