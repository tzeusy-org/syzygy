# Semantic delta for E2/E3 — normalized work state at a joined merge

**Class** Normative. **Author** Codex. **Date** 2026-12-06.
**Subject** Protected base `30078ee133cef28a7950028e324c6042a69b10dd`.
**Stable clauses** RFC8-12, RFC8-13, RFC8-15, RFC8-16 and RFC4-23(3).
RFC8-14 retains the mapping rule. The mirrored contract modules carry the
same bytes as their installed counterparts. The charter cites the shape
choice as a specification prerequisite.

## Warrant and authority

[Observed] The retained assessment returned **NOT READY** for
`95c0938786ae7327626eb285c8dd91b41be015b1`. Its E2/E3 fixture gives one
commissioned item a covered in-progress status, an assignee, a commit
signal at 95, an evaluation at 100, a bound of 10 and an admitted same-item
merge. The predecessor's `active` and `merged` predicates both hold.
[Independent assessment, E2/E3](../../reviews/trajectory-launch-gate/LG-2026-12-06-95c09387-RAW.md#e2).

[Inferred] RFC8-13 owns selection for the normalized state field. In this
fixture the field should carry the joined integration fact, while the
tracker claim and its progress evidence remain independently readable.
The precedence applies to other mapped scheduler projections of the same
joined item, including `blocked` and `review`. RFC8-14 controls an uncovered
raw status. RFC8-12 permits a supported `reconciled` projection where its
separate chain evidence qualifies. Under VIS-4 and RFC3-16, this is an
agent-class contract amendment. The original Wave B act and A-411 supply
predecessor provenance. The default-branch adoption record supplies
successor authority. [Installed RFC8 state module](../../../.syzygy/governance/contracts/rfcs/RFC-0008/state-vocabulary-and-cost.md)
[Adoption ledger](../../../.syzygy/governance/decisions/AGENT-ADOPTIONS.md).

## Current and proposed meaning

The exact old and new passages are in the attached source diff. The active
and mirrored RFC4 and RFC8 paths are paired. For the author fixture, the
record pins the exact candidate subjects and the archived E2/E3 report by
SHA-256. [Source diff below](#source-diff) [Fixture record](evidence/E2-E3-NORMALIZED-STATE-FIXTURE.json).

- RFC2-2 and RFC4-11 require the answering snapshot to carry the adapter's
  merge fact. RFC4-22 admits a join to the same scheduler-issued work-item
  identity, qualified under RFC4-15. Both recorded identity and naming
  convention remain admissible under the adapter rule. Naming convention
  remains reduced fidelity. A broken join or unsupported basis renders
  Unknown.
- RFC8-12/13/15 use `closed-unmerged` for a mapped scheduler closure with
  no admitted merge at that evaluation. RFC4-27 governs any separate
  claim that no merge was found within the executed scope. The scheduler still supplies the closure fact.
  Incomplete or unavailable merge capture, coverage or join evidence
  yields Unknown merge status with its limitation and
  recovery route.
- RFC8-13 selects one supported normalized value. Where the merge applies,
  the same item may carry mapped open, blocked, review or closed status
  verbatim. RFC4-23 and RFC8-16 preserve the signal instant, effective
  bound and limitations of the activity evidence. An expired claim signal
  may coexist with normalized `merged`, and between-signal liveness is
  still Unknown.
- RFC2-18 derives the chain independently on the durable commissioned
  work-item identity. Reopening a scheduler item or separately identifying
  a run under RFC4-19/20 supplies neither a new work-item identity nor a
  new verdict. A distinct observed work item takes its own joins. The
  record leaves per-run state and additional identity or lineage modeling
  to their governing contracts.
- The closed vocabularies, effective mapping and bound authority, and
  thresholds for verification remain under their existing clauses.
  RFC6-13/14/17 apply the same normalized choice and field qualifications
  across human projection, machine answers and aggregates. V0 displays the
  evidence and chain absence under RFC8-29. The starting mapping
  and concrete acceptance scenarios belong to the first specification.
  **Terms introduced or retired** None.

## Downstream impact

[Observed] The tracked base census has 109 OpenSpec `spec.md` files and
270 physical requirement-block occurrences. A Python split on line-start
`### Requirement:` over the Git path inventory, checked against a separate
`rg` line count, gave the same denominator. Six requirement blocks cite
RFC4-23 or RFC8-12 through RFC8-16. A broader search for same-item merge,
worker liveness, the three named absence values, normalized state,
merge fact, staleness bound, work-item state and reopened returned 20
distinct matching blocks, including those six, in 14 files. A separate
`rg -l` pass agreed with the 14-file set. Historical, installed, candidate
and effective artifacts were classified by the specific behavior each uses.

[Observed] The dependency search separately covered 30 installed RFC
files, 30 tracked Wave A/B candidate RFC twins, 11 topology candidates,
the Trajectory launch-gate folder, and OpenSpec reading and coverage
companions. Git's tracked path list and the independent `rg --files`
inventory agreed on the installed RFC and topology sets. Exact clause
references and merge, activity and normalized-state phrases led back to
the governing paragraphs. The relevant changes and dispositions follow.

| Reliance | Same-change disposition or covered follow-up |
|---|---|
| RFC8-12/13/15/16 and RFC4-23(3) | The normalized field, closure and activity passages now point to the same decision. RFC8-15 preserves a covered negative only within executed coverage under RFC4-27 and requires Unknown merge status for unresolved evidence. The RFC4 clause keeps the expired-signal disclosure and sends normalized rendering to RFC8. The installed and candidate twin files carry this amendment. |
| RFC1-29, RFC2-2/18, RFC4-11/15/19/20/22, RFC8-14/28/29 and RFC6-13/14/17 | These govern commission, snapshot closure, separate facts and field parity. Their predicates are used directly. The selected state adds no join basis or verdict, and each field retains its own authority. RFC9-32 consumes both fields from their existing owners. |
| Trajectory charter and gate records | The charter adds the E2/E3 prerequisite and routes the first spec to both-channel cases. The historical parameters and assessments keep the subjects and outcomes each names. The new protected subject needs its own independent launch-gate result. |
| Three-Surface POC (POC-REQ-040/042/043/044/062 and CONTRACT-COVERAGE) | REQ-040/042 consume a fixed raw status population and selection. REQ-043 prohibits treating activity, closure or merge as satisfaction. REQ-044's activity answer is over raw claims without an effective bound, while its worker changes are separately observed. REQ-062 consumes the snapshot eligibility limb. The bounded POC reads no joined RFC4-11 merged history for this projection. Its coverage map already marks the remaining RFC8-13 PR/VCS/liveness arms Unknown. Add the overlap, negative joins and parity as explicit successor coverage in `syzygy-oj20.4`. [POC coverage](../../../openspec/changes/three-surface-poc-experience/CONTRACT-COVERAGE.md). |
| REQ-polaris-generation-028 and frozen WORK-STATE-CONTRACT | The adopted requirement expressly consumes RFC8-13's current predicates. Its missing-bound/expired-signal scenario needs an explicit same-item admitted-merge arm. Its frozen companion's sentence about an old signal yielding `stale-or-dead` is limited to the case where activity supplies the normalized value. The effective reading route carries that qualification. The existing `syzygy-oj20.6` lag carries the companion and scenario reconciliation under CC-IMPACT-6. Selected-live-profile support remains Unknown. [Current OpenSpec route](../../../openspec/README.md) [Previously identified impact](READINESS-REPAIR-IMPACT.md). |
| Other OpenSpec matches and topology | The 14 lexical-only blocks use generation session/grading work, shared drafting state or selection/reopening terminology. No matched clause supplies the disputed precedence. The topology candidates place adapters, evidence flow or work authority, all of which the repair uses at their existing seam. |
| Derived artifacts | Regenerate the active contract manifest, three anchored context-budget fixtures and their report after the source decision. Verify the performed manifests on their recorded historical bytes. The contract and dependency indexes match regeneration in the authoring tree. The combined change may add its own derived impacts. |

[Inferred] CC-REV-2 brings each invalidated authority into the same logical
change. RFC8 and its RFC4 pointer travel together. A retained specification
lag under CC-IMPACT-6 names the affected specification and follow-up in the
adoption row and remains a visible gap. The predecessor coverage remains
readable with its actual scope.

## Authority and reading routes

[Observed] The protected assessment at 95c0938786ae7327626eb285c8dd91b41be015b1
records C1 and D4 authority mismatches, C3’s stale inventory, D3 undefined
short forms, and F4’s stale authoring routes. The root presentation changes
carry these corrections over protected archive commit
30078ee133cef28a7950028e324c6042a69b10dd. The assessment and its verdict retain
their historical subject.

| Surface | Change | Governing fact or remaining work |
| --- | --- | --- |
| README | Route the specification inventory to OpenSpec and installed evidence to project status. Spell out project-wide Butlers and name the governance amendment. Present the old provenance acceptance as historical. | The acceptance record supplies historical acts. The current project status and requirement index carry current scope. |
| Overview | Route contradictions to VIS-4 adjudication, use the recorded contract authority, and describe RFC3-16 provenance. The Mermaid destination and source table agree with the prose. | Architecture’s “Typed authority” and RFC2-15/18 govern adjudication. RFC3-16 owns the trust premise. No historical record gains a stronger provenance label. |
| RFC7-23 | Replace the retired cross-artifact owner-signoff line with the target artifact’s VIS-4 adoption rule. | Applies the superior rule already in effect. The other RFC7-23 authoring acts and per-claim requirements are unchanged. |
| RFC7-25 | Apply VIS-3 repair before reliance and VIS-4 adoption for ordinary narrative edits. Route a disputed owner-class classification to VIS-4. | The deterministic materiality floor, target-drift review, formal walkthrough and owner-class release use their governing rules. The frozen REQ-024 wording is open under CC-IMPACT-6 in `syzygy-yjoq`. |
| Task router | Source both current authoring routes from the existing generator. The generic route loads project status, and the Capability 1 route keeps its two historical acts within their recorded scope. | The generated view passed the 13-route validation and 11 selftests. |
| OpenSpec entry navigation | Mark how the installed overlap rule narrows reading the frozen REQ-028 companion. | The companion and new scenario remain visible spec lag under CC-IMPACT-6 on existing syzygy-oj20.6. The effective live profile and implementation remain independently unverified. |

[Observed] Git’s tracked index search and a separate byte-level path sweep
each found 115 candidate references to RFC7-23/25 or their distinctive
materiality wording across 12,302 tracked paths in README, intent, governance,
OpenSpec, apps, packages, scripts, docs and workflow definitions. No matching
application, package, root-tool or workflow path occurred in this literal
sweep of the reviewed draft. The Polaris base REQ-024 constrains author
self-classification of materiality and records formal walkthrough and older
freeze behavior. Its frozen language retains the broader freeze. The
OpenSpec entry route identifies the difference and the `syzygy-yjoq`
follow-up under CC-IMPACT-6. PWB-REQ-021 and REQ-022 cover the concrete
reader walkthrough and its judgment. Their coverage already excludes a reusable
materiality classifier. Three-Surface POC coverage excludes the editing and
materiality workflows. These are behavioral dispositions reached by opening
the owning requirement and coverage texts, independent of the citation count.

[Unknown] The C4 provenance limitation requires independent evidence of the
human source of a decision. The current RFC3-16 trust premise remains explicit.
This package corrects misleading authority routes and supplies no new
evidence of human authorship.

## Directed fixture

[Observed] The author model compares 45 literal cases. The replay matches
the recorded disagreements for 50 exact one-fragment mutations. The cases
retain the 95/100/10 overlap, merge admission, activity bounds, and distinct
raw, normalized and closure evidence. The added boundaries are:

- **Mapping.** The same raw status has no mapping row, has a row in an
  ineffective declaration, or has an effective row. With an admitted merge,
  both uncovered cases stay `state-undetermined` and preserve the raw and
  joined facts. Their modeled recovery distinguishes amending the mapping
  from making an existing declaration effective. The model takes the
  RFC3-16(a) effectiveness decision as an input.
- **Eligibility.** An open item with either snapshot input missing has
  `eligibility-undetermined` without an admitted merge. With an admitted
  same-item merge it keeps normalized `merged`, including when both inputs
  are missing. The modeled eligibility answer names each uncaptured input
  and its capture route. These case outputs illustrate the eligibility
  question independently of the normalized state.
- **Verdict.** The normalized projection keeps the V1 gate-backed
  Observed verdict only with the chain's matching evaluation identity. A
  synthetic V0 verdict exercises the normalized-value guard. A supplied V0
  `reconciliation-pending` chain carries "reconciliation evidence absent /
  Unknown" beside the durable item, merge, warranted revision and recovery
  action. The literal disclosure keeps the absence chain-local and carries
  no RFC2-24 claim reason. The later same-ID reopening and separate-run case
  preserves the supplied pending chain and its disclosure.

In a trusted Syzygy checkout, run
`python3 scripts/check_trajectory_normalized_state_fixture.py` to compare
the literals and replay the mutations against the author model. The
checker binds the exact fixture bytes before evaluating the authored
model. It reads the five repository subjects from fixed checkout paths.
[Fixture record](evidence/E2-E3-NORMALIZED-STATE-FIXTURE.json).

[Unknown] The fixture supplies chain and verdict facts, mapping
effectiveness, scheduler and coverage facts, and snapshot eligibility
inputs. The first-specification evidence under `syzygy-oj20.4` covers
admission from declarations and snapshots, adapter capture and recovery
routes, chain derivation across evaluations and runs, and the rendered
chain-local counts, expansion and routing under RFC2-19(a). It also covers
actual eligibility responses, live dispatch, serve-time privacy and
human/machine parity. The fixture's structured descriptions leave served
encoding and behavior to that evidence. The protected administration
retains its historical verdict.

## Review and supersession

**Review class** Fresh normative review under CC-REV-1/4.
**Review disposition** The independent review returned `REVISE`. The
resolution below takes up each of its four findings. The original review
and launch assessment retain the subjects each names.

## Independent review disposition

[Observed] The fresh reviewer returned `REVISE` for source
`10f4f8aca3fd126e4710354974c34995e82e882b`, tree
`ca7d406da05e7b6bc0b07727b92816183ece407c`. The retained raw has SHA-256
`1047f8ebd2bb5134a45f27d8be75ede4748c0e511045928708cba085a3e8ebb0`.
[Exact independent review](../../reviews/trajectory-launch-gate/R-OJ20-7-ADMITTED-MERGE-DELTA-RAW.md).

| Finding | Disposition |
| --- | --- |
| 1. Terminal closure overstates absence when the merge join is broken | RFC8 distinguishes observed scheduler closure from the absence or uncertainty of an admitted merge. The terminal-row and closure definitions use answering-evaluation evidence consistently. The fixture includes closed items with a broken or uncaptured join. |
| 2. RFC7-25 carried the former owner-only autonomous adoption freeze | Current Syzygy review requires repair before reliance under VIS-3 and an agent adoption under VIS-4. Governed projects disclose failure and follow their own policy. Formal walkthrough judgments and owner-class release retain their separate governing requirements. RFC3-16's gate inventory already names the RFC7-25 owner judgment. Read that reference within its owner-class scope under amended RFC3-16 and VIS-4. The exact RFC3-16(b) wording used by the existing URL adoption check stays fixed. REQ-polaris-generation-024 still contains the older freeze in its frozen text. The default OpenSpec route identifies the scoped CC-IMPACT-6 lag through existing `syzygy-yjoq`, whose velocity work includes removing the surface freeze. |
| 3. Default routes combined current and historical scope | The OpenSpec no-signal case needs a covered raw status. The generic specification and readiness routes start at Project Status and let it identify the current scope's charter and assessment. The Capability 1-specific route keeps its own historical material. The root README dates the founding acts and points to the current installed contract inventory. |
| 4. The fixture's eligibility, join and verdict facts were insufficient | The directed fixture distinguishes a missing mapping row from an ineffective declaration, and a missing eligibility input with and without an admitted merge. It checks invalid joins, verdict tier and evaluation identity, and the V0 chain-local disclosure alongside normalized state. The model uses supplied declaration authority, snapshot and chain facts. The first-specification evidence under `syzygy-oj20.4` carries declaration admission, adapter capture, actual recovery routing and chain derivation and parity. |

[Observed] The reviewed draft described the former general owner-only
review freeze as preserved. The successor applies VIS-3 and VIS-4 to
the ordinary review disposition. Its materiality floor, target-drift
trigger, formal walkthrough predicates and release authority retain
their own governing scope. The correction does not add human-authorship
evidence for C4 or change a historical gate verdict.

## Delivery review of PR #1154

[Observed] The independent delivery reviewer returned `REVISE` for
`a9b0f0d5c523848a3ae1bdc8d0da88f9c03a12eb`, tree
`9939b830088913efd3dbb4e17ee51b73c9fa7a3d`, and found that finding 4
still credited three unexercised boundaries. The directed fixture above
adds the missing discriminators and states what evidence belongs to the
first specification. The retained delivery raw has SHA-256
`d6689e3b4db0c816581cc3b003d9f78f52d27677ed6f1f9fccbaa051df7c74b7`.
[Exact delivery review](../../reviews/trajectory-launch-gate/PR-1154-a9b0f0d5c-DELIVERY-RAW.md).

## Source diff

```diff
diff --git a/.syzygy/governance/contracts/rfcs/RFC-0004/fidelity-joins-and-mappings.md b/.syzygy/governance/contracts/rfcs/RFC-0004/fidelity-joins-and-mappings.md
index 72047677d..04b8d65da 100644
--- a/.syzygy/governance/contracts/rfcs/RFC-0004/fidelity-joins-and-mappings.md
+++ b/.syzygy/governance/contracts/rfcs/RFC-0004/fidelity-joins-and-mappings.md
@@ -110,3 +110,4 @@ existence outlive the processes they describe [Observed]. Therefore:
-3. Between signals, worker liveness renders **Unknown**; past the bound, the
-   item renders stale-or-dead with the last-signal instant shown — never
-   "active", never green.
+3. Between signals, worker liveness renders **Unknown**. Past the bound,
+   disclose the expired signal with its last-signal instant. RFC8-13 and
+   RFC8-16 govern when the normalized work state renders `stale-or-dead`.
+   The expired signal supplies no basis for `active` or a green claim.
diff --git a/.syzygy/governance/contracts/rfcs/RFC-0007/narrative-contract.md b/.syzygy/governance/contracts/rfcs/RFC-0007/narrative-contract.md
index 8218aa7c7..51a29070d 100644
--- a/.syzygy/governance/contracts/rfcs/RFC-0007/narrative-contract.md
+++ b/.syzygy/governance/contracts/rfcs/RFC-0007/narrative-contract.md
@@ -485 +485 @@ flowchart TD
-| **Author/adopt intent artifacts** | Doctrine drafts, spec deltas, capability/topology declarations — drafted, reviewed, **adopted in reading context** | The target artifact's own gate, unchanged: owner sign-off per VIS-4 for shape-level deltas; the spec-adoption gate stays closed absent the VIS-4 amendment event; Polaris confers nothing |
+| **Author/adopt intent artifacts** | Doctrine drafts, spec deltas, capability/topology declarations — drafted, reviewed, **adopted in reading context** | The target artifact follows its governing adoption rule under VIS-4. The owner decides changes in the four reserved classes. Agents record other adoptions under the applicable contract or specification rule |
@@ -511,3 +511,4 @@ stays open and contestable until an owner classification or contest resolution
-closes it. Self-declaration would leave the review decision with the party
-that has the incentive to avoid review, frequently an agent; VIS-4 states
-classification is never made by the agent performing the change.
+closes it. The materiality judgment is separate from deciding whether the
+edit falls in an owner class. Under VIS-4 the agent making the edit
+classifies it against the four owner classes. VIS-4 also governs who
+resolves a contest and records the decision.
@@ -520,31 +521,22 @@ every anchor resolving and no change ever becoming "material".
-A failed review is **recorded in `.syzygy/governance/decisions/`** — a
-recorded human judgment, not narrative content — and is **rendered** on the
-narrative's surface, machine-readably (RFC7-33), until a subsequent pass clears
-it. "On the narrative's surface" is a **rendering duty, never a storage
-location**: storing the record under `.syzygy/intent/**` would put a VIS-3
-review-failure record — whose effect is to freeze autonomous adoption — inside
-the tree RFC7-3 says may be deleted without changing any truth, status, work,
-consent, or normative fact.
-
-**The verdict is honored only through an effective owner act under
-RFC3-16(a).** The record's home makes it governance-plane content, and that
-plane is writable by the untrusted actor class (SEC-3's class, extended to
-committed artifacts by the premise RFC3-16(a) states), so a *pass* in
-`decisions/` is only a stored assertion until a real human owner act makes it
-effective. A valid state-(1) or state-(2) act may clear or hold the freeze as
-the verdict directs, with its exact provenance state rendered; state (1)
-remains visibly uncorrelated. The verdict is a warrant governing the review
-freeze, never project evidence. The stake: the verdict's effect under VIS-3 is
-to lift or hold the freeze on autonomous adoption, so a worker-committed pass
-would lift the freeze that exists to stop that same actor class from adopting
-its own prose. A verdict without an effective owner act **does not clear the
-freeze** — the failure stands rendered and the condition mints a contradiction
-(RFC3-16(a)'s effect rule), rather than the freeze quietly resolving in the
-author's favor.
-
-Agents may draft repairs freely (VIS-3's freeze reaches adoption, never
-authorship) — freely as to *permission*, never as to conformance: a drafted
-repair is an authoring act and crosses RFC7-2's per-claim check like every
-other (RFC7-2, RFC7-23). [Inferred: materiality, not a structure/prose split,
-is the gate axis — SDR-13's rejection of the split composed with SDR-14's
-review scope.]
+A failed review is **recorded in `.syzygy/governance/decisions/`** and
+**rendered** on the narrative's surface, machine-readably (RFC7-33), with
+its reason and disposition. The stored finding stays in governance as
+review evidence. The narrative shows whether the finding remains open or
+has been addressed and links to the record.
+
+In the Syzygy repository, VIS-3 requires repair before reliance on a failing
+artifact. Record the repair under VIS-4 and CC-REV-4. For a governed project,
+show the failure and follow the governing project's policy for disposition.
+A recorded finding, disposition or pass describes the review. Project
+claims need their own evidence.
+
+VIS-4 reserves release and other owner-class decisions to the owner. Where
+a decision authorizes an owner-class effect, RFC3-16(a) governs its
+effectiveness and the applicable provenance stays visible under RFC3-16(c).
+A missing or ineffective decision leaves that effect blocked. RFC7-31 owns
+the separate formal walkthrough judgment and its prerequisites.
+
+A drafted repair remains an authoring act and crosses RFC7-2's per-claim
+check and the applicable RFC7-23 gate.
+
+[Inferred] The materiality distinction comes from SDR-13 and SDR-14.
diff --git a/.syzygy/governance/contracts/rfcs/RFC-0008/state-vocabulary-and-cost.md b/.syzygy/governance/contracts/rfcs/RFC-0008/state-vocabulary-and-cost.md
index 271bf0aef..c5dff1c32 100644
--- a/.syzygy/governance/contracts/rfcs/RFC-0008/state-vocabulary-and-cost.md
+++ b/.syzygy/governance/contracts/rfcs/RFC-0008/state-vocabulary-and-cost.md
@@ -97,2 +97,3 @@ finished with, and not being determinable stays legible:
-  and no merge fact exists (RFC8-15). It is named here, in the contract,
-  precisely so that no implementer has to name it: it is **never** `done`,
+  and the answering evaluation has no admitted merge for it. RFC8-15
+  governs the separate disclosure of merge evidence. The terminal state is
+  **never** `done`,
@@ -192,3 +193,3 @@ in the observation record (RFC2-6).
-- Where the tier or the evaluation identity is not available, the normalized
-  field does not render `reconciled` — `merged` with the chain state beside
-  it is the honest answer, which is already V0's (RFC8-13; RFC8-29).
+- Where the tier or the evaluation identity is unavailable, RFC8-13's
+  admitted-merge branch renders `merged` with the chain state beside it.
+  V0 uses that branch for merged work with covered status (RFC8-29).
@@ -210,2 +211,38 @@ deterministic parsing configuration).
-**RFC8-13.** The derivations. Every value RFC8-12 enumerates has a row here,
-and every row states its honest-absence behavior. **Live states:**
+**RFC8-13.** Support a single normalized value for the work item from the
+answering evaluation's snapshot (RFC2-2). Apply these rules before considering
+the remaining derivations in the tables:
+
+1. An uncovered raw substrate status yields `state-undetermined` under
+   RFC8-14, including when a merge fact joins to that item. Keep the raw
+   status and mapping route, and render the joined VCS evidence and the
+   separate chain state under their own rules (RFC8-28).
+2. For a work item whose raw status is covered by the effective mapping, a
+   VCS merge fact captured by RFC4-11 and joined under RFC4-22 to the same
+   durable work-item identity (RFC4-15) selects `merged` ahead of any
+   scheduler-derived state. Where the chain supports normalized
+   `reconciled` with its required tier and evaluation identity, apply the
+   RFC8-12 projection. This choice applies to a mapped claim with current
+   progress, no effective bound, no admissible timed signal, or an expired
+   signal. It also applies when the same item meets the review or blocked
+   predicate. Chain state continues to derive under RFC2-18 on that durable
+   identity.
+3. Without a captured merge fact with an admitted join to the item, apply
+   the remaining derivations on their own evidence. A PR without a merge
+   fact, a fact outside the answering snapshot, a merge joined to a
+   different item, and a broken join cannot select `merged` for this item.
+   Carry each admitted join's basis and fidelity, including
+   `naming-convention`. A broken join or a join with an unsupported basis
+   renders Unknown (RFC4-22).
+
+Keep the raw status queryable under RFC8-14 and disclose the captured claim
+and applicable activity evidence or absence under RFC8-16 alongside the
+normalized selection. A merge fact supplies no worker liveness or verdict.
+
+A scheduler reopening on the same identity leaves an admitted merge for that
+item in effect at evaluations that capture it. A separately captured run
+remains a run of the same item under RFC4-19/20. A distinct work-item identity
+is evaluated on its own facts and joins. A reopen or later progress on an
+existing item supplies no new work-item identity or reconciliation verdict.
+
+Every value RFC8-12 enumerates has a row here, and every row states its
+honest-absence behavior. **Live states:**
@@ -221 +258 @@ and every row states its honest-absence behavior. **Live states:**
-| `merged` | The change reached the integration branch | **A VCS merge fact only** (RFC4-11) — never inferred from scheduler closure | Execution state: never done, never green; enters the RFC2-18 chain as `reconciliation-pending` at the evaluation that first captures the merge fact |
+| `merged` | The change reached the integration branch | The admitted-merge branch above uses a captured VCS merge fact and its join to this item (RFC4-11/22) | Execution state, never green. A commissioned item's chain enters `reconciliation-pending` at the first evaluation that captures its merge fact under RFC2-18 |
@@ -228 +265 @@ and every row states its honest-absence behavior. **Live states:**
-| `closed-unmerged` | The scheduler closed the item and no merge fact exists — abandoned, superseded, deduplicated, or unexplained | Scheduler read: item closed (RFC4-15) **and** no VCS merge fact joins to it (RFC4-11/RFC4-22). Closure alone never derives `merged`, and this state never derives `reconciled` | The substrate's closure reason renders **verbatim**; where the substrate recorded none, the reason renders Unknown citing the substrate's silence — never guessed. Never `done`, `complete`, or green (RFC8-15/8-30); the closure event stays queryable execution history, and a `closed-unmerged` item is never counted among satisfied, reconciled, or completed work |
+| `closed-unmerged` | The scheduler recorded closure; the answering evaluation has no admitted merge for this item | Covered scheduler status showing closure (RFC4-15) and no captured VCS merge fact with an admitted join to this item (RFC4-11/RFC4-22) | RFC8-15 distinguishes a covered negative from Unknown merge evidence. The closure reason renders **verbatim** or as Unknown citing the substrate's silence. The closure event stays queryable execution history and never counts as satisfied, reconciled, or completed work (RFC8-30) |
@@ -256,7 +293,14 @@ lens, never a replacement.
-- Scheduler closure without a merge fact (abandoned, superseded,
-  deduplicated, unexplained) renders as the terminal state
-  **`closed-unmerged`** (RFC8-12/8-13) with the substrate's reason verbatim —
-  never `merged`, never `reconciled`, never green (RFC2-20), and never under
-  any label meaning done, complete, finished, or resolved.
-- Closure *with* a merge fact renders `merged` and enters the reconciliation
-  chain; the closure event stays queryable execution history.
+- A mapped scheduler closure without an admitted merge at the answering
+  evaluation renders as the terminal state **`closed-unmerged`** (RFC8-12/8-13).
+  Show the substrate's closure reason verbatim or as Unknown if absent.
+  The closure remains an execution fact (RFC2-20), never green and never
+  under a label meaning done, complete, finished, or resolved.
+- With that state, say no merge was found only within the scope of executed
+  coverage sufficient to settle the item's merge status (RFC4-27). When
+  capture or coverage is missing or insufficient, or a necessary join is
+  broken or has an unsupported basis, show the item's merge status as
+  Unknown and include the actual limitation and the route to recover the
+  evidence (RFC4-11/22/27). The closure remains visible in either case.
+- For closure with an admitted merge, RFC8-13 governs the normalized field
+  and RFC2-18 governs the chain. The closure event stays queryable execution
+  history.
@@ -270,0 +315,6 @@ effective staleness bound. RFC4-23(2) governs the bound's declaration and adopti
+For a claimed item, the following activity cases supply the normalized
+value when the activity derivation applies under RFC8-13. When an admitted
+merge selects a different normalized state, both channels still disclose
+the captured claim, the effective bound and last-signal instant when
+available, and the applicable activity limitation and its resolution route.
+
@@ -293,4 +343,3 @@ effective staleness bound. RFC4-23(2) governs the bound's declaration and adopti
-*Diagram (non-normative; the clauses govern):* how a claimed item's liveness
-value is decided under RFC8-16 and the RFC8-13 rows for `active`,
-`activity-undetermined` and `stale-or-dead`; it shows only those rows, not
-RFC8-16's Unknown for worker liveness between signals.
+*Diagram (non-normative; the clauses govern):* the activity branch for a
+claimed item under RFC8-13, after checking its mapping and whether a merge
+joins to it. Worker liveness between signals remains Unknown.
```
