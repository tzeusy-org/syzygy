# `openspec/` — where this project's specifications live

> **Navigation only. Never authority, and nothing here binds.** This page
> says which change is in force and under which owner act; it restates no
> requirement, no digest and no verdict. Where it and the act record
> disagree, the act record wins. Current state is
> [`PROJECT-STATUS.md`](../PROJECT-STATUS.md); the acts themselves are in
> [`.syzygy/governance/decisions/`](../.syzygy/governance/decisions/).
>
> Written 2026-09-07 on the owner's P-57 ruling, arm (a), which authorized
> an agent to add a navigation page here and reserved the owner's review of
> its text — see
> [`DOCUMENTATION-ESTATE-OWNER-RULINGS-DECISION.md`](../.syzygy/governance/decisions/DOCUMENTATION-ESTATE-OWNER-RULINGS-DECISION.md).
> It is the governed plane's only agent-authored page and it holds no
> obligations, by design. **The owner approved this text 2026-09-08**; the
> reservation is discharged and this banner is not edited further to say so
> again.

## Promoted specifications (`specs/`) and active changes (`changes/`)

*(Updated 2026-12-11 under `COMPACT-04`, superseding pre-D10 ruling `P-55` arm (b).)* The three shipped capability specifications live canonically under `specs/` (with `cap1-trusted-bootstrap-consent` folded into Capability 1); their original >30d change directories sit under `changes/archive/2026-12-11-*`. Active proposals stay under `changes/`.

| Path | What it specifies | State | First act · latest binding outcome |
|---|---|---|---|
| [`specs/project-registration-and-honest-shape-visibility`](specs/project-registration-and-honest-shape-visibility/spec.md) | Capability 1 — project registration and honest shape visibility (with `cap1-trusted-bootstrap-consent` P-109 v1.0 folded into CAP1-REQ-011 and CAP1-REQ-046) | **Adopted and implemented** (promoted to `specs/` under `COMPACT-04`; archived change at [`changes/archive/2026-12-11-project-registration-and-honest-shape-visibility`](changes/archive/2026-12-11-project-registration-and-honest-shape-visibility)) | [`CAPABILITY-1-SPECIFICATION-ADOPTION-ACT.md`](../.syzygy/governance/decisions/CAPABILITY-1-SPECIFICATION-ADOPTION-ACT.md) · [`CAPABILITY-1-READABILITY-SUCCESSOR-ACT.md`](../.syzygy/governance/decisions/CAPABILITY-1-READABILITY-SUCCESSOR-ACT.md) · [`CAP1-TRUSTED-BOOTSTRAP-CONSENT-SIGNOFF-v1.0.md`](../.syzygy/governance/decisions/CAP1-TRUSTED-BOOTSTRAP-CONSENT-SIGNOFF-v1.0.md) |
| [`specs/three-surface-poc-experience`](specs/three-surface-poc-experience/spec.md) | The bounded, non-release Three-Surface POC (Polaris, Trajectory, Orrery) | **Signed off 2026-08-30** (promoted to `specs/` under `COMPACT-04`; archived change at [`changes/archive/2026-12-11-three-surface-poc-experience`](changes/archive/2026-12-11-three-surface-poc-experience)) | [`THREE-SURFACE-POC-SPEC-SIGNOFF-ACT.md`](../.syzygy/governance/decisions/THREE-SURFACE-POC-SPEC-SIGNOFF-ACT.md) · [`THREE-SURFACE-POC-GOVERNEDBY-REFERENCE-AMENDMENT-SIGNOFF-v1.0.md`](../.syzygy/governance/decisions/THREE-SURFACE-POC-GOVERNEDBY-REFERENCE-AMENDMENT-SIGNOFF-v1.0.md) |
| [`specs/polaris-project-wide-butlers-model`](specs/polaris-project-wide-butlers-model/spec.md) | The project-wide Butlers slice of Polaris — one consented content class, behind the authority gate | **Signed off 2026-08-31** (promoted to `specs/` under `COMPACT-04`; archived change at [`changes/archive/2026-12-11-polaris-project-wide-butlers-model`](changes/archive/2026-12-11-polaris-project-wide-butlers-model)) | [`POLARIS-PROJECT-WIDE-SPEC-SIGNOFF-ACT.md`](../.syzygy/governance/decisions/POLARIS-PROJECT-WIDE-SPEC-SIGNOFF-ACT.md) · [`PWB-OPENING-INDEX-AMENDMENT-SIGNOFF-v1.0.md`](../.syzygy/governance/decisions/PWB-OPENING-INDEX-AMENDMENT-SIGNOFF-v1.0.md) |
| [`changes/polaris-explanation-rewrite`](changes/polaris-explanation-rewrite) | Clean-sheet Polaris explanation rewrite (`polaris-explanation` 0.2.13) | **Active** (implemented; human comprehension Unknown) | [`OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md`](../.syzygy/governance/decisions/OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md) · [`AGENT-ADOPTIONS.md`](../.syzygy/governance/decisions/AGENT-ADOPTIONS.md) |
| [`changes/cap1-consent-refusal-disclosure`](changes/cap1-consent-refusal-disclosure) | Draft P-109 v1.1 disclosure of the refused consent record and its independently evidenced safe artifact identity in both answers | **Candidate.** Adoption and implementation pending | [Draft semantic delta](changes/cap1-consent-refusal-disclosure/SEMANTIC-DELTA.md) |
| [`changes/cap1-root-adjudication`](changes/cap1-root-adjudication) | CAP1-REQ-006 adjudication route for multiple governance roots | **Conditional activation.** Version 1.0 binds only when `cap1-root-adjudication-v1.0` annotates the exact source of a protected adoption row. Served conformance remains Unknown. | [Semantic delta](changes/cap1-root-adjudication/SEMANTIC-DELTA.md) · [Agent adoptions](../.syzygy/governance/decisions/AGENT-ADOPTIONS.md) |
| [`changes/poc-marker-population-evidence`](changes/poc-marker-population-evidence) | Proposed evidence rule for the rendering-marker checks of POC-REQ-055 and POC-REQ-060 | **Candidate.** Adoption pending | [Draft semantic delta](changes/poc-marker-population-evidence/SEMANTIC-DELTA.md) |
| [`changes/trajectory-work-surface`](changes/trajectory-work-surface/proposal.md) | Choosing a next move from declared goals, recorded paths and alternatives | **Exploration only.** [Candidate scenarios](changes/trajectory-work-surface/specs/trajectory-work-surface/spec.md) · [study](changes/trajectory-work-surface/tasks.md) | No specification adopted |

[Observed] The [Trajectory predecessor](specs/three-surface-poc-experience/CONTRACT-COVERAGE.md)
covers raw tracker state and snapshot eligibility. The [RFC8-13 amendment](../docs/launch-gate/trajectory/E2-E3-NORMALIZED-STATE-DELTA.md)
resolves a covered claim coinciding with a joined merge. The draft explores that choice. Adopted successor
coverage and paired human and machine evidence remain `[Unknown]` under CC-IMPACT-6 (`syzygy-oj20.4`).

The PWB chain between its first and latest outcome, and every other bound
digest, is listed in
[`ACCEPTANCE-ACT-RECORD.md`](../.syzygy/governance/decisions/ACCEPTANCE-ACT-RECORD.md).
The 2026-10-02 reconciliation of all five is
[`docs/evidence/spec-readability-reconciliation-2026-10-02/`](../docs/evidence/spec-readability-reconciliation-2026-10-02/README.md),
and `scripts/check_spec_reconciliation.py --check` re-derives it.

**Read the act column, never a file's head.** Since the readability
successors no proposal carries a pre-adoption candidate banner (the POC's
carries no status line at all), but three `spec.md` files still open with
the candidate banner they were signed with: the POC's, the generator base's
and the understanding amendment's. The banner is not a
mistake anyone may repair in place, because the act bound the bytes that
carry it; only a signed successor can replace it.

## Archived: Polaris v1

[Observed] On 2026-12-07 the owner directed that the first-generation
Polaris generation and dossier estate be archived and Polaris be rewritten
from scratch. Its 128 changes (the `polaris-generation` capability: the
generator base, the understanding amendment, the narrative profile, the
dossier and Lean changes) moved, unedited, to
[`changes/archive/polaris-v1/`](changes/archive/polaris-v1/README.md).
They are superseded, bind nothing, and are kept only for reference; the
code they specified is at tag `polaris-v1-final`. The adoption is row A-442
of [AGENT-ADOPTIONS.md](../.syzygy/governance/decisions/AGENT-ADOPTIONS.md).
A new Polaris is to be specified separately. The Three-Surface POC and the
project-wide Butlers model share the codename and are not part of the
archive.

## `specs/` and `changes/archive/`

`specs/` holds the three promoted capability specifications and their active
companion files (superseding pre-D10 ruling `P-55` arm (b) on 2026-12-11 under
`COMPACT-04`, adoption row `A-485`). `changes/archive/` holds the archived
Polaris v1 estate (`polaris-v1/`) and the four archived >30d change
directories (`2026-12-11-*`).

## Adding a change

The bar and the ceremony are elsewhere, and this page does not summarize
them: see
[`HOW-TO-AUTHOR-A-SYZYGY-SPEC.md`](../docs/launch-gate/HOW-TO-AUTHOR-A-SYZYGY-SPEC.md).
One coherent category per change, overlapping no other change. Only the
owner's sign-off binds it (VIS-4); until then it binds nothing, whatever
its head says.

`config.yaml` holds one live setting, `schema: spec-driven`. Its `context:`
block is deliberately absent — an authoring agent's standing instruction
lives in [`AGENTS.md`](../AGENTS.md), not in tool config (owner's P-54
ruling, 2026-09-07, arm (b)).
