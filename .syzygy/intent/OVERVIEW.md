# Syzygy — what it is, in one reading

> **Presentation, never authority.** This page explains and decides nothing;
> any clause it summarizes overrides it. Current state lives in
> [`PROJECT-STATUS.md`](../../PROJECT-STATUS.md). The governance
> simplification amendment withdrew the owner act prepared for this page.
> This page follows the ordinary presentation editing process.

*(Syzygy, Polaris, Trajectory, Orrery, and Mission Control are working
codenames; each poetic name always comes with a literal subtitle.)*

---

## The thesis, in 30 seconds

**Humans define what should be true. Evidence shows what is true. Agents do
work to close the difference. Syzygy explains all three — honestly, including
when it does not know.**

Two rules everything else follows from:

- **Comprehensible truth, never comprehensible fiction** (doctrine
  **VIS-1**) — a simpler presentation is never bought with a less true one.
- **No evidence means Unknown** (**VIS-2**) — never green, never zero.

Doing the work is never proof the intent was satisfied: scheduled,
completed, and merged are facts about *activity*, not about *intent*. That is
doctrine's opening premise, not a third numbered rule.

## The problem this exists to solve

One owner runs fleets of AI agents across a portfolio of projects. Before
dispatch, the owner needs to see where each project is headed, which paths
are open and what a change of direction would affect. After dispatch, the owner gets back
oversized diffs and scattered completions, with no evidence-linked account of
what changed, under whose authority, or whether any of it met the intent.
Underspecification surfaces at the most expensive moment, after deployment,
and project knowledge lives in READMEs and ad-hoc investigation.

## Three kinds of state, kept apart

This is the whole idea. Most tools blur these three together; Syzygy keeps
them apart.

| | What it is | Where it comes from |
|---|---|---|
| **Desired state** | what should be true | owner-adopted doctrine and specifications agents adopt within it (VIS-4) |
| **Observed state** | what is true | code, tests, CI, runtime — captured as **evidence** |
| **Execution state** | what work was scheduled or carried out | work lifecycle and execution runs |

Execution state never stands in for either of the others. The computed
**difference** between desired and observed state — gaps, contradictions, and
Unknowns — is what generates work, and agent fleets do that work.

```mermaid
flowchart LR
    Desired["Desired state<br/>(specs, declarations)"]
    Observed["Observed state<br/>(code + captured evidence)"]
    Exec["Execution state<br/>(runs, work lifecycle)"]
    Diff["Difference<br/>gaps · contradictions · Unknowns"]
    Fleet["Agent fleets"]
    Desired --> Diff
    Observed --> Diff
    Diff -->|"work, once approved"| Fleet
    Fleet -->|recorded as| Exec
    Fleet -->|"changes code, observed again"| Observed
```

## One shared project model, and what looks at it

A single **shared project model** (the *kernel*, in the technical contracts)
computes every truth exactly once: a project graph that remembers time, plus
the rules that compare declared intent with captured evidence. Everything else
is a rebuildable view of it, and no view is authoritative on its own.

Doctrine commits Syzygy to **two first-class consumers from day one**:

- **the owner**, served spatially and visually through three project
  **surfaces**;
- **agents**, served through machine-queryable endpoints — a co-equal plane,
  not an export. Scraping a human-rendered table is never a conforming
  integration.

The three project surfaces:

| Surface | Literal subtitle | Answers |
|---|---|---|
| **Polaris** | the intent surface | What is this project supposed to be? |
| **Trajectory** | the work surface | Where is this project headed, what could we advance next, and why? |
| **Orrery** | the map surface | Where does everything live, and in what state? Unknown is a first-class colour |

**Mission Control** is *not* a fourth project surface. It is a
**workspace-level operator domain** — a *workspace* being the owner's whole
portfolio rather than one project — that shows which bounded, delegated
missions are running across it. It creates no project truth. It rests on a
candidate contract (RFC-0010), and the governance simplification amendment
records its deferral by agent decision (D10
F-10); the doctrine amendment once proposed for it (D3) is withdrawn.

## What understanding a project looks like

**Polaris, the intent surface,** starts with what a project promises and
why. The test for a reader is whether they can use that understanding.
For example, if a cache promises fresh results, what happens to a request
just after an entry expires? Which condition decides the outcome? Where
would you change it, and what would you need to verify afterwards?

The standalone [Polaris explanation](../../docs/polaris-explanation/README.md)
pursues that goal for one pinned commit. A reader can follow the argument
from a diagram to the cited lines and back. A stated promise, a branch in
the code and a ticket to fix it are three different things. If the source
leaves the freshness guarantee open, recognizing that limit is part of
understanding the project. The explanation has no authority to settle it.

## What steering a project looks like

**Trajectory, the work surface,** should help the owner decide what to
advance. Suppose a project promises unattended operation. Its plan calls
for recovery after a failed job. Two pieces of work depend on recovery,
and one also needs a decision about retries. Resolving the shared blocker
would leave the retry decision open. That is a reason to inspect the
decision before sending another agent.

Follow the promise to Polaris to reconsider it, or the implementation to
Orrery to inspect the evidence. Trajectory should show which route has
authority, which is a proposal, and what remains Unknown. Even if the
queue empties, the promise is still there. The owner and the coordinator
should be able to inspect the same explanation without reconstructing it
from a day's activity.

The strategic atlas is the starting point. From a destination, open the
roadmap to follow dependencies or the workbench to compare a possible
change. Return to the atlas with the same work selected.

This is the [product goal](../governance/decisions/TRAJECTORY-DIRECTION.md).
[Project status](../../PROJECT-STATUS.md) distinguishes the shipped POC.

## What the owner actually approves

The owner adopts doctrine and decides four classes of change: doctrine,
secrets, writes to repositories the owner does not own, and exposure beyond
the tailnet or any release. Agents decide everything else — specifications,
contracts, review practice, when implementation starts — and record each
adoption as one row in the adoption log, with the command that reverts it.
The owner vetoes any of it afterwards by saying so (VIS-4).

The loop stays human-triggered: a person or an agent session starts work,
never Syzygy by itself.

## The north star, honestly labelled

The long-range ideal: a project's **complete normative definition** —
everything that would have to survive deletion of the code — could regenerate
the codebase, making code a replaceable realization. (Doctrine names that
corpus; Drawer 2 says where.)

Doctrine calls this a **north star, not present doctrine**, and forbids any
artifact from presenting it as a current capability. It sets direction, not
obligation, with one operative rule: **a decision that materially forecloses
the ideal must record that foreclosure — the unrecorded foreclosure is the
violation.**

## What exists today

What is implemented, and which owner gates remain open, is stated once, in
[`PROJECT-STATUS.md`](../../PROJECT-STATUS.md), and deliberately not restated
here: anything this page said about current capability would go quietly
false the first time that capability moved. This page describes intended
shape.

## Where to read next

| You want | Go to |
|---|---|
| Current state and open gates | [`PROJECT-STATUS.md`](../../PROJECT-STATUS.md) |
| The non-negotiable rules | [`doctrine/vision.md`](../governance/doctrine/vision.md) |
| What the words mean | [`doctrine/README.md`](../governance/doctrine/README.md) — the glossary, read first |
| Scope: what V0 ships vs V1 | [`doctrine/v1.md`](../governance/doctrine/v1.md) |
| The technical model | the two drawers below |

---

That is the whole argument. **Everything below is optional drill-down** —
open a drawer when you need it; nothing in them changes anything above.

<details>
<summary><b>Drawer 1 — the technical model</b> (typed authority; evidence and
Unknown; reconciliation; write boundaries)</summary>

### Typed authority

There is no single universal source of truth. Each question has one owning
authority:

| Question | Authority |
|---|---|
| Why? | doctrine |
| Load-bearing how? | accepted contracts |
| Required observable behavior? | `openspec/**` |
| Intended placement? | topology |
| The engineering and evidence bar? | craft-and-care |
| What exists? | code and captured evidence |
| Work lifecycle? | the work scheduler |

Syzygy itself only displays rebuildable projections of these.

When applicable authorities cannot both be satisfied, the **contradiction**
renders Unknown and goes to adjudication. The owner decides cases in the
four classes reserved by VIS-4. An agent resolves other cases through a
recorded adoption open to veto. A **gap** identifies something missing and
has its own resolution path.

### Evidence, claims, and Unknown

Every claim carries one of three labels: **Observed**, **Inferred**, or
**Unknown**. Evidence is a durable, identified, integrity-verifiable artifact;
no evidence means Unknown *with a reason*. Inference (AI) may **challenge** a
positive claim but never **establish** one.

Every status is computed at an identified **evaluation**: a (source snapshot,
as-of instant) pair. Between evaluations a claim can only degrade; improving
it takes new evidence, a decision, or an adopted change, through a new
evaluation.

### Reconciliation

Every merged change enters a reconciliation chain and stays visibly
**reconciliation-pending** until it is checked against the exact intent
revision that authorized it. Four answers must never share a rendering:

- *reconciled at E, with evidence*;
- *merged but not yet evaluated*;
- *evaluated and unsatisfied*;
- *evaluated, contradiction raised*.

At V0 the second is the honest answer for all merged work, and it renders as
Unknown with its reason. A wall of pending states on a fleet-built project is
*correct output*, not failure. Positive status flows only through gate-backed
evidence whose provenance is verified and captured in the snapshot's
identity.

```mermaid
flowchart LR
    Intent["Approved intent (warrant)"] --> Work["Materialized work (scheduler)"]
    Work --> Merged["Merged change — reconciliation-pending"]
    Merged --> Eval["Identified evaluation vs the exact intent revision"]
    Eval -->|gate-backed evidence| Rec["reconciled@E"]
    Eval -->|evidence insufficient| Unk["Unknown(reason)"]
    Eval -->|intent not satisfied| Unsat["unsatisfied"]
    Eval -->|authoritative conflict| Con["contradiction → VIS-4 adjudication"]
```

### Write and trust boundaries

Syzygy writes project content directly in exactly two namespaces,
`openspec/**` and `.syzygy/**`. Everything else is read-only, or reached
through typed, explicitly authorized adapters. Syzygy never writes
implementation code.

Fleet workers are untrusted **even inside** the writable plane. The
applicable authorization rule determines which record and evidence can
warrant an effect. The surface discloses provenance under RFC3-16. An
in-tree record alone cannot independently verify who wrote it.

</details>

<details>
<summary><b>Drawer 2 — exact sources</b> (which authority owns each claim
above)</summary>

VIS-4 governs how doctrine, contracts and other decisions take effect.
Contracts take effect through the applicable recorded decision or agent
adoption. [Project status](../../PROJECT-STATUS.md) identifies current
contracts and their recorded authority.

| Claim on this page | Owning authority |
|---|---|
| The two rules; Unknown never zero | `doctrine/vision.md` (VIS-1, VIS-2) |
| The owner's problem; the motivating day | `doctrine/vision.md` |
| Three-state thesis | `doctrine/vision.md` |
| Six-plane state model behind it | RFC-0001 (RFC1-22) |
| One kernel; surfaces are projections | `doctrine/architecture.md` |
| Two first-class consumers (owner, agents) | `doctrine/vision.md` |
| Machine/human answer parity | RFC-0006 (RFC6-13, RFC6-14) |
| Surface charter; Polaris/Trajectory/Orrery | `decisions/SURFACE-DECISION-RECORD.md` (SDR-1…2) |
| Polaris explanation and its limits | [Explanation specification](../../openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md) (PEX-REQ-030 through PEX-REQ-034, NG-6, NG-7, NG-11 through NG-14) |
| Orrery renders historical state | doctrine amendment D1 |
| Mission Control is not a fourth surface | RFC-0010 (RFC10-1) |
| Mission envelope; no self-widening | RFC-0010 (RFC10-7, RFC10-8) |
| Autonomy licensed only by doctrine's own mechanism | `doctrine/vision.md` (VIS-4) |
| North star; the unrecorded-foreclosure rule; the complete normative corpus doctrine calls the **Project Genome** | `doctrine/vision.md`; `doctrine/architecture.md` |
| Typed authority; contradictions vs gaps | `doctrine/architecture.md`; RFC-0001, RFC-0002 |
| Evidence, epistemic labels, staleness | `doctrine/trust-and-evidence.md`; RFC-0002 (RFC2-3, RFC2-4) |
| Reconciliation chain and its four answers | RFC-0002 (RFC2-17…21), RFC-0004, RFC-0008 |
| Two-namespace write boundary | `doctrine/vision.md` (VIS-5, VIS-6) |
| Untrusted workers and authorization provenance | `doctrine/security.md` (SEC-3); RFC-0003 (RFC3-3, RFC3-16), RFC-0005 (RFC5-25) |
| Engineering and evidence bar | `policies/craft-and-care/` (CC-*) |
| Vocabulary | `contracts/candidates/policy-candidates/TERM-REGISTRY.md` — a working registry, not a settled vocabulary |

Accepted contracts are installed under `.syzygy/governance/contracts/rfcs/`;
every contract module, accepted or not, is mirrored under
`.syzygy/governance/contracts/candidates/rfcs/`. Exact digests and act phrases
live in the acceptance records, not on this page.

</details>
