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

## The changes in force, and what state each is in

Each row names the act or record that adopted the change and the latest act
or sign-off that binds its current bytes. Every live change sits directly
under `changes/`, and none of the directory names says which is which, so
this table does — one row per directory, each act named, never quoted.

*(Marked 2026-12-07: until this date the section was titled "The five
changes, and what state each is in" and also listed the first-generation
Polaris generation and dossier changes. Those rows left this table when the
changes were archived by owner direction; see "Archived: Polaris v1"
below.)*


| Directory | What it specifies | State | First act · latest binding outcome |
|---|---|---|---|
| [`project-registration-and-honest-shape-visibility`](changes/project-registration-and-honest-shape-visibility) | Capability 1 — project registration and honest shape visibility | **Adopted 2026-08-20, and implemented.** Amend only through CC-REV-2. *(Marked 2026-10-15: CAP1-REQ-011 and CAP1-REQ-046 are fully replaced by the adopted overlay `cap1-trusted-bootstrap-consent` v1.0, row below; their amended text is not yet implemented.)* | [`CAPABILITY-1-SPECIFICATION-ADOPTION-ACT.md`](../.syzygy/governance/decisions/CAPABILITY-1-SPECIFICATION-ADOPTION-ACT.md) · [`CAPABILITY-1-READABILITY-SUCCESSOR-ACT.md`](../.syzygy/governance/decisions/CAPABILITY-1-READABILITY-SUCCESSOR-ACT.md) (2026-09-29) |
| [`three-surface-poc-experience`](changes/three-surface-poc-experience) | The bounded, non-release Three-Surface POC (Polaris, Trajectory, Orrery) | **Signed off 2026-08-30.** A bounded experiment, never a release | [`THREE-SURFACE-POC-SPEC-SIGNOFF-ACT.md`](../.syzygy/governance/decisions/THREE-SURFACE-POC-SPEC-SIGNOFF-ACT.md) · [`THREE-SURFACE-POC-READABILITY-SUCCESSOR-ACT.md`](../.syzygy/governance/decisions/THREE-SURFACE-POC-READABILITY-SUCCESSOR-ACT.md) (2026-09-29) · [`THREE-SURFACE-POC-BLOCK-PROVENANCE-AMENDMENT-SIGNOFF-v1.0.md`](../.syzygy/governance/decisions/THREE-SURFACE-POC-BLOCK-PROVENANCE-AMENDMENT-SIGNOFF-v1.0.md) (2026-10-14) · [`THREE-SURFACE-POC-GOVERNING-INTENT-AMENDMENT-SIGNOFF-v1.0.md`](../.syzygy/governance/decisions/THREE-SURFACE-POC-GOVERNING-INTENT-AMENDMENT-SIGNOFF-v1.0.md) (2026-10-14) · [`THREE-SURFACE-POC-VOCABULARY-EPISTEMIC-AMENDMENT-SIGNOFF-v1.0.md`](../.syzygy/governance/decisions/THREE-SURFACE-POC-VOCABULARY-EPISTEMIC-AMENDMENT-SIGNOFF-v1.0.md) (2026-10-15) · [`THREE-SURFACE-POC-GOVERNEDBY-REFERENCE-AMENDMENT-SIGNOFF-v1.0.md`](../.syzygy/governance/decisions/THREE-SURFACE-POC-GOVERNEDBY-REFERENCE-AMENDMENT-SIGNOFF-v1.0.md) (2026-10-27) |
| [`polaris-project-wide-butlers-model`](changes/polaris-project-wide-butlers-model) | The project-wide Butlers slice of Polaris — one consented content class, behind the authority gate | **Signed off 2026-08-31, amended since by a chain of acts and version-tagged sign-offs.** Every byte is bound at an exact digest | [`POLARIS-PROJECT-WIDE-SPEC-SIGNOFF-ACT.md`](../.syzygy/governance/decisions/POLARIS-PROJECT-WIDE-SPEC-SIGNOFF-ACT.md) · [`PWB-READABILITY-SUCCESSOR-SIGNOFF-v1.0.md`](../.syzygy/governance/decisions/PWB-READABILITY-SUCCESSOR-SIGNOFF-v1.0.md) (2026-10-02) · [`PWB-TREE-FRAMING-AMENDMENT-SIGNOFF-v1.0.md`](../.syzygy/governance/decisions/PWB-TREE-FRAMING-AMENDMENT-SIGNOFF-v1.0.md) (2026-10-03) · [`PWB-ANCHOR-RESOLUTION-AMENDMENT-SIGNOFF-v1.0.md`](../.syzygy/governance/decisions/PWB-ANCHOR-RESOLUTION-AMENDMENT-SIGNOFF-v1.0.md) (2026-10-14) · [`PWB-CLASS-GRANULAR-EXTRACTION-AMENDMENT-SIGNOFF-v1.0.md`](../.syzygy/governance/decisions/PWB-CLASS-GRANULAR-EXTRACTION-AMENDMENT-SIGNOFF-v1.0.md) (2026-10-14) · [`PWB-ACCESSIBLE-NAME-AMENDMENT-SIGNOFF-v1.0.md`](../.syzygy/governance/decisions/PWB-ACCESSIBLE-NAME-AMENDMENT-SIGNOFF-v1.0.md) (2026-10-15) · [`PWB-OPENING-INDEX-AMENDMENT-SIGNOFF-v1.0.md`](../.syzygy/governance/decisions/PWB-OPENING-INDEX-AMENDMENT-SIGNOFF-v1.0.md) (2026-10-15) |
| [`cap1-trusted-bootstrap-consent`](changes/cap1-trusted-bootstrap-consent) | A Capability 1 amendment that fully replaces CAP1-REQ-011 and CAP1-REQ-046. An explicit owner state-(1) act may admit repository-observation consent without an audit service, every invalid act state fails closed, and both channels disclose the provenance (register row P-109) | **Adopted v1.0 2026-10-15** by version tag (`cap1-trusted-bootstrap-consent-v1.0`), as an overlay: the bound Capability 1 bytes are unedited and its `ADOPTION.md` states the effective composition and the superseded coverage surfaces. Bounded implementation authorized the same day | [`CAP1-TRUSTED-BOOTSTRAP-CONSENT-SIGNOFF-v1.0.md`](../.syzygy/governance/decisions/CAP1-TRUSTED-BOOTSTRAP-CONSENT-SIGNOFF-v1.0.md) (2026-10-15) · [`OWNER-DIRECTION-CAP1-CONSENT-IMPLEMENTATION-2026-10-15.md`](../.syzygy/governance/decisions/OWNER-DIRECTION-CAP1-CONSENT-IMPLEMENTATION-2026-10-15.md) |
| [`cap1-consent-refusal-disclosure`](changes/cap1-consent-refusal-disclosure) | Draft P-109 v1.1 disclosure of the refused consent record and its independently evidenced safe artifact identity in both answers | **Candidate.** Adoption and implementation pending | [Draft semantic delta](changes/cap1-consent-refusal-disclosure/SEMANTIC-DELTA.md) |
| [`cap1-root-adjudication`](changes/cap1-root-adjudication) | CAP1-REQ-006 adjudication route for multiple governance roots | **Conditional activation.** Version 1.0 binds only when `cap1-root-adjudication-v1.0` annotates the exact source of a protected adoption row. Served conformance remains Unknown. | [Semantic delta](changes/cap1-root-adjudication/SEMANTIC-DELTA.md) · [Agent adoptions](../.syzygy/governance/decisions/AGENT-ADOPTIONS.md) |
| [`poc-marker-population-evidence`](changes/poc-marker-population-evidence) | Proposed evidence rule for the rendering-marker checks of POC-REQ-055 and POC-REQ-060 | **Candidate.** Adoption pending | [Draft semantic delta](changes/poc-marker-population-evidence/SEMANTIC-DELTA.md) |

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

`specs/` and `changes/archive/` are the OpenSpec convention's homes for
settled material. `specs/` is unused, on the owner's P-55 ruling of
2026-09-07, arm (b): a live change stays where it was authored, and "what
is specified today" is answered by
[`PROJECT-STATUS.md`](../PROJECT-STATUS.md) and the governed plane.
`changes/archive/` holds one thing, the Polaris v1 archive above, moved
there by owner direction on 2026-12-07. *(Marked 2026-12-07: this section
was titled "The two empty directories" and said both were empty and that
archiving an adopted change "is an act — not a tidying step"; the owner's
direction is that act.)*

## Adding a change

The bar and the ceremony are elsewhere, and this page does not summarize
them: see
[`HOW-TO-AUTHOR-A-SYZYGY-SPEC.md`](../.syzygy/governance/contracts/candidates/HOW-TO-AUTHOR-A-SYZYGY-SPEC.md).
One coherent category per change, overlapping no other change. Only the
owner's sign-off binds it (VIS-4); until then it binds nothing, whatever
its head says.

`config.yaml` holds one live setting, `schema: spec-driven`. Its `context:`
block is deliberately absent — an authoring agent's standing instruction
lives in [`AGENTS.md`](../AGENTS.md), not in tool config (owner's P-54
ruling, 2026-09-07, arm (b)).
