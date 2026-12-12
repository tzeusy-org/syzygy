# Contract coverage — polaris-explanation

> **Travels with the specification it covers, version 0.2.14**, adopted
> with it by agent adoption A-444 at 0.2.0 (VIS-4, CC-SPEC-10); 0.2.1
> (A-456) changed the design profile's version and no row here.
> 0.2.2 (A-458) amended PEX-REQ-012 and the trust failure (c) note, and
> changed no row here. 0.2.3 (A-459) changed PEX-REQ-005 and two
> stop-table rows and no row here. 0.2.4 (A-463) changed the
> design profile's version and no row here. 0.2.5 (A-461) amended
> PEX-REQ-030, 031, 032, PEX-REQ-040's second scenario and the trust
> failure (a) note, and changed no row here. 0.2.6 (A-465) changed
> PEX-REQ-005 and one stop-table row and no row here. 0.2.7 (A-467)
> amended thirteen requirements and four reader notes; one row here
> changed: RFC5-17's redacted span is N/A, as the capability redacts no span.
> 0.2.8 (A-472) changed the design profile's version and U-4, and no row
> here. 0.2.9 (A-474) changed U-4 alone, and no row here. 0.2.10
> (A-475) gave an author attempt the author's view, and split
> one row here: RFC6-27's derived-content limb stays covered for every
> session but an author given the view, and is N/A for that author.
> 0.2.11 (A-477) amended PEX-REQ-003 and one stop-table row to admit
> safe in-tree tracked symbolic links in the author's view, and changed
> no row here. 0.2.12 (A-478) changed the design profile's version (to 6)
> and U-4, and changed no row here. 0.2.13 (A-481, under
> `OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11`) amended PEX-REQ-001,
> PEX-REQ-002, PEX-REQ-020 and U-8 to allow span-level redaction
> (`redacted-span`) for source files in `secretRedaction.redactedClasses`,
> restoring RFC5-17's redacted-span row to `covered`.
> 0.2.14 (A-487) keeps the same contract warrants and coverage.
> **CC-SPEC-8 coverage matrix.** Rows of Part A are per observable
> consequence, not per clause. A row label is for mapping only: the clause
> text is the authority, and nothing here restates a clause normatively.
>
> **Every N/A below is a judgment the adoption row adopts.** Under CC-SPEC-8 as amended
> on 2026-11-22, the specification's own adoption row is the record for
> each N/A row stated here with a one-line reason, once the
> specification's fresh-reader review has read this matrix. Review R1 read
> it at commit `09ec1444b` and upheld the reading the N/A rows rest on
> (`docs/reviews/syzygy-x0j4/PEX-SPEC-R1-RAW.md`, F12 and F21). The N/A
> rows of Part A were written after that review. Review R2 read all of
> them at commit `763555677`
> (`docs/reviews/syzygy-x0j4/PEX-SPEC-R2-RAW.md`, its closing table): it
> upheld six and did not uphold three (the choke point of RFC5-15, the
> integrity and write-reach limb of RFC5-25, the derived-content limb of
> RFC6-27). The six it upheld are the N/A rows below. The three are now
> covered rows, four in all since one was split; as of 2026-12-08 no
> review has read those four, nor the requirement limbs they cite. RFC5-17's
> redacted span was N/A from 0.2.7 (A-467) until 0.2.13 (A-481, under
> `OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11`) restored it to `covered`
> for source files in `secretRedaction.redactedClasses`. The seventh
> remaining N/A row, RFC6-27's derived-content limb for an author given
> the view, was split from a covered row at 0.2.10 (A-475), and no review
> has read it.

## The reading every N/A rests on

`[Inferred]` The capability reads one repository at one commit, sends
screened content to a declared provider, and writes a static site and a
run record. It reads nothing from the shared kernel and writes nothing to
it: no project graph, no identified evaluation, no claim instance, no
registered observer, no selection or query plane, and none of the three
projection surfaces. So a clause is judged applicable where it governs a
boundary the capability crosses whatever the kernel does: egress, secret
screening, the trust placed in observed code, usage accounting, and what
counts as a status claim. A clause that governs kernel entities, the
adapter registry, the governed plane's layout or a projection surface is
judged not applicable.

The specification states this as non-goal NG-11. Review R1 tested the
reading on 35 Part B2 clauses read in full and overturned none; it asked
for RFC1-3 and RFC1-22 to be given rows, which Part A now has. Rows the
author is least sure of still carry **Flagged for review**.

**Family note for RFC 0007.** That contract governs Polaris as the intent
surface: a projection over the shared kernel whose narrative artifacts
live in the governed intent namespace. This capability shares the
codename. It projects nothing from the kernel and no requirement stores
anything in that namespace; `design.md` leaves rebuilding the intent
surface on this capability out of scope (NG-7). The author therefore
reads the whole family as not applicable, and the specification says so
as non-goal NG-14. That holds because PEX-REQ-005 keeps a run's output
out of every repository, so no explanation is stored in the governed
intent namespace; NG-14 names the three changes that would bring the
family into force as a whole. Six of its clauses describe
behavior this specification requires on its own, under doctrine; their
rows say where.

## Population and denominator

`[Observed]` The population is the accepted clauses of RFC 0001 to 0009:
**325 clause identifiers**, taken from the clause rows of the generated
`05-CONTRACT-INDEX.yaml`, leaving out its RFC 0010 and RFC 0011 rows
(candidates, not accepted). Second method: a Python `re` sweep of the
installed module files under `contracts/rfcs/` for bold clause
identifiers (`\*\*(RFC\d+-\d+(?:\([a-z]\))?)`) finds 325 distinct
identifiers for those nine contracts; 0 are in the index only and
0 in the sweep only.

Every clause was judged once and is in exactly one part. `[Observed]`
How closely each was read differs: the author read at length the Part A
clauses, RFC5-18, and the Part B2 clauses RFC1-26, RFC2-7, RFC2-23 to
RFC2-25, RFC3-16(d), RFC4-18, RFC4-19, RFC5-24, RFC6-14, RFC7-1 to
RFC7-3, RFC7-20, RFC7-28, RFC7-34 and RFC7-39: the whole clause, or its
first 1,300 characters or more where it is longer. RFC1-3 and RFC1-22
were re-read in full after review R1. Every other Part B2 row was judged
from the first 230 to 250 characters of the clause and the subject of
its module; review R1 read 35 of those in full.
`python3 scripts/check_polaris_explanation_spec.py` re-derives the
population and fails if a clause is missing, repeated or in two parts.

| Family | Accepted clauses | Part A (mapped) | Part B1 (phase rules) | Part B2 (believed not applicable) |
|---|---|---|---|---|
| RFC1 | 39 | 3 | 1 | 35 |
| RFC2 | 27 | 0 | 0 | 27 |
| RFC3 | 39 | 1 | 1 | 37 |
| RFC4 | 32 | 1 | 1 | 30 |
| RFC5 | 27 | 8 | 1 | 18 |
| RFC6 | 28 | 1 | 1 | 26 |
| RFC7 | 41 | 0 | 0 | 41 |
| RFC8 | 32 | 0 | 0 | 32 |
| RFC9 | 60 | 0 | 0 | 60 |
| **Total** | **325** | **14** | **5** | **306** |

## Part A — mapped clauses, per observable consequence

`[Inferred]` One row per obligation limb of the clause that the
capability touches, as the author read the accepted text: 52 rows over
14 clauses, 45 covered and 7 N/A with a reason. No row is left
Unknown. A limb the capability does not touch has no row; no method
shows the limb set is complete. The clause
set of this part is exactly the `contracts` union in the generated
`GOVERNING-DEPENDENCIES.md`.

| Clause | Consequence (label only) | Disposition | Requirements |
|---|---|---|---|
| RFC1-3 | An observed-source repository is read-only to Syzygy | covered | PEX-REQ-005 |
| RFC1-3 | A recorded consent before a repository is observed | N/A — the consent limb was retired by D10; reading needs no record (VIS-4) | — |
| RFC1-3 | With no provider to send to, the inferred layer is not computed | covered | PEX-REQ-003 |
| RFC1-19 | A status claim needs current evidence; with none it is Unknown, never success | covered | PEX-REQ-033, PEX-REQ-051 |
| RFC1-19 | A narrative sentence doing a badge's work is judged as a badge | covered | PEX-REQ-022, PEX-REQ-051 |
| RFC1-22 | Statements about desired, observed and execution state are kept apart | covered | PEX-REQ-033 |
| RFC1-22 | Execution-plane state never satisfies a desired-state claim | N/A — the capability computes no satisfaction of a declared claim; whether an authored sentence implies one is a coach judgment (U-3). **Flagged for the adopting agent**, as review R1 asked | — |
| RFC3-8 | A provider withdrawn from a run's declaration is stopped at the next act, and history is not rewritten | covered | PEX-REQ-003 |
| RFC3-8 | Dependent claims render Unknown at the next evaluation, and served renders carry the withdrawal label | N/A — a run holds no claim instance and serves no render (NG-5, NG-11); a withdrawal ends or narrows the run | — |
| RFC4-21 | Usage values come only from runtime-reported or toolchain-recorded facts | covered | PEX-REQ-052 |
| RFC4-21 | A cost computed from counts and a rate table is Inferred and labelled with its derivation | covered | PEX-REQ-052 |
| RFC4-21 | An absent value is Unknown, never zero | covered | PEX-REQ-052 |
| RFC4-21 | A partial aggregate states its coverage and is never shown as a complete total | covered | PEX-REQ-052 |
| RFC4-21 | Cost measures stay independent; no composite effort number | covered | PEX-REQ-052 |
| RFC5-11 | An egress is judged at the instant it is attempted, so a withdrawal takes effect at the next send | covered | PEX-REQ-003 |
| RFC5-11 | Every later served render of a dependent claim carries the withdrawal label | N/A — the capability serves no render and holds no claim instance (NG-5, NG-11) | — |
| RFC5-13 | Withdrawal is prospective: it stops future sends and rewrites no record | covered | PEX-REQ-003 |
| RFC5-13 | A withdrawn provider's overlays are not recomputed and admit no new challenge | N/A — the capability holds no overlay and no challenge (NG-11) | — |
| RFC5-14 | Repository content leaves only for a provider declared for the run | covered | PEX-REQ-003 |
| RFC5-14 | The run's record names the provider and the content classes sent | covered | PEX-REQ-003 |
| RFC5-14 | Content whose class cannot be determined is not sent | covered | PEX-REQ-003 |
| RFC5-14 | The content-class vocabulary is the closed list of this clause | covered | PEX-REQ-003 |
| RFC5-14 | A composite takes the highest class of what it embeds | covered | PEX-REQ-003 |
| RFC5-14 | The classification policy is honored at its adopted bytes | covered | PEX-REQ-003 |
| RFC5-15 | A transmission is refused unless its provider is declared for the run | covered | PEX-REQ-003 |
| RFC5-15 | A transmission is refused unless its content passed secret screening | covered | PEX-REQ-002 |
| RFC5-15 | Each transmission emits a record | covered | PEX-REQ-003 |
| RFC5-15 | The authoring session's own reads are outside the check, and the run discloses them | covered | PEX-REQ-004 |
| RFC5-15 | No other session or feature gains that exception | covered | PEX-REQ-003 |
| RFC5-15 | Enforcement is one choke point: no send is observed, and no session attempt starts, without its record | covered | PEX-REQ-003 |
| RFC5-16 | The policy is applied before content enters any store or surface | covered | PEX-REQ-002 |
| RFC5-16 | Matching content and unclassifiable content are both excluded | covered | PEX-REQ-002 |
| RFC5-16 | A missing or unreadable policy blocks the ingest | covered | PEX-REQ-002 |
| RFC5-16 | The governing policy is the observing project's, never the observed source's | covered | PEX-REQ-002 |
| RFC5-16 | The policy version is part of what identifies the screening | covered | PEX-REQ-002 |
| RFC5-17 | An exclusion is recorded as digest, location, policy version and class, never as content | covered | PEX-REQ-001, PEX-REQ-002 |
| RFC5-17 | Exclusions render with counts | covered | PEX-REQ-001 |
| RFC5-17 | The redaction classes are the closed three of this clause | covered | PEX-REQ-001 |
| RFC5-17 | A claim that depended on a withheld artifact carries the excluded-content reason | covered | PEX-REQ-020 |
| RFC5-17 | A redacted span keeps the artifact, with a marker in place and the redaction counted | covered | PEX-REQ-001, PEX-REQ-002, PEX-REQ-020 |
| RFC5-19 | Observed-project code is untrusted whoever owns the project, and is not run | covered | PEX-REQ-005 |
| RFC5-25 | An egress emits a record naming act, subject, instant and outcome | covered | PEX-REQ-003 |
| RFC5-25 | The record names who the act was for | covered | PEX-REQ-003 |
| RFC5-25 | The record names a credential or session identity and an exposure mode | N/A — the capability admits no request, holds no credential and exposes nothing (NG-5); PEX-REQ-003 records the session attempt instead | — |
| RFC5-25 | A record holds no secret and no excluded body; a refused payload is named by digest | covered | PEX-REQ-002, PEX-REQ-003 |
| RFC5-25 | Records are kept outside the governed tree | covered | PEX-REQ-005 |
| RFC5-25 | Records are outside untrusted write reach: no session can write the run record | covered | PEX-REQ-052 |
| RFC5-25 | Records are integrity-verifiable: recorded digests of every published file, and a printed digest of the closed record | covered | PEX-REQ-052 |
| RFC6-27 | Excluded content renders as excluded with a count, never as absent | covered | PEX-REQ-001 |
| RFC6-27 | No excluded content appears on any surface, and a reference to it fails | covered | PEX-REQ-001, PEX-REQ-020 |
| RFC6-27 | Nothing derived from excluded content appears: a session not given the author's view (the coach, the escalation, an author under `--admitted-only`) reads only a working directory that holds none | covered | PEX-REQ-001, PEX-REQ-003 |
| RFC6-27 | Nothing derived from excluded content appears, for an author given the author's view | N/A — doctrine, which outranks this contract, excepts the authoring session's own reads (SEC-2's D11 exception, extended to this author by `OWNER-RULING-POLARIS-AUTHOR-RAW-READ-2026-12-08`) and binds what it writes back only as SEC-5 does: a secret reproduced breaks the trust floor. PEX-REQ-002 screens every page it returns, unchanged; a paraphrase the policy does not match is U-7's stated residual, not accepted. **Flagged for review** | — |

## Part B1 — phase rules, discharged by this matrix

These 5 clauses are the phase rules of the contracts that have an
applicable clause. Each asks that no implementation be scheduled without
a requirement mapping or a reviewed N/A for the contract's observable
consequences. The specification and this matrix are that mapping; no
requirement's oracle observes it, and none needs to.

| Clause | What discharges it |
|---|---|
| RFC1-33 | A requirement set and this matrix exist for the contract's applicable clauses (RFC1-3, RFC1-19, RFC1-22) |
| RFC3-33 | As above, for RFC3-8 |
| RFC4-30 | As above, for RFC4-21 |
| RFC5-27 | As above, for RFC5-11, RFC5-13 to RFC5-17, RFC5-19 and RFC5-25 |
| RFC6-28 | As above, for RFC6-27 |

## Part B2 — believed not applicable

`[Inferred]` 306 clauses, each with the author's one-line reason.

| Clause | Why the author reads it as not applicable |
|---|---|
| RFC1-1 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-2 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-4 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-5 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-6 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-7 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-8 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-9 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-10 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-11 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-12 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-13 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-14 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-15 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-16 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-17 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-18 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-18(a) | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-18(b) | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-20 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-21 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-23 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-24 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-25 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-25(a) | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-25(b) | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-25(c) | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-25(d) | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-26 | Edges the kernel emits. The capability emits none; its own links answer to VIS-7 through PEX-REQ-021 |
| RFC1-27 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-28 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-29 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-30 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-31 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC1-32 | Kernel graph: an entity, identity, relation, proposal or lifecycle of the shared project model, which the capability neither reads nor writes |
| RFC2-12 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-13 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-14 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-15 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-16 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-17 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-18 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-19 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-19(a) | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-20 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-21 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-22 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-23 | Closed degradation vocabulary for kernel observations. A run holds no observation record. **Flagged for review**: exclusions are shown with counts under RFC5-17 |
| RFC2-24 | Closed reason vocabulary for Unknown claim instances of the kernel. An explanation's Unknowns are not claim instances; PEX-REQ-033 requires a reason and binds no vocabulary. **Flagged for review** |
| RFC2-25 | Closed tier vocabulary for kernel claim instances. The explanation holds none. **Flagged for review** |
| RFC2-26 | Phase rule of a contract none of whose other clauses is applicable |
| RFC2-1 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-2 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-3 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-4 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-5 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-6 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-7 | Inference overlay over the kernel's base graph. An explanation is not an overlay; its run record names the recipe (PEX-REQ-052) |
| RFC2-8 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-9 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-10 | Kernel evaluation machinery: snapshots, evaluations, claim instances, challenges or reconciliation. A run is not an identified evaluation and holds no claim instance |
| RFC2-11 | Evidence bound to the revision it names, for kernel evaluations. PEX-REQ-053 gives the same behavior for assessments |
| RFC3-15 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-15(a) | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-16 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-16(a) | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-16(b) | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-16(c) | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-16(d) | Machine-credential data for the first-generation URL dossier. The capability issues and uses no machine credential |
| RFC3-17 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-17(a) | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-1 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-2 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-3 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-4 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-5 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-6 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-7 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-9 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-10 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-11 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-12 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-13 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-14 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-18 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-19 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-20 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-21 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-22 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-23 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-24 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-25 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-26 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-27 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-28 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-29 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-30 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-31 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC3-32 | Governed-plane layout, manifests, governance homes, migration or project nesting. No requirement places an artifact in a governed plane, and PEX-REQ-005 keeps output out of every repository (NG-13) |
| RFC4-18 | Execution Record of a work item's run, in the work plane. A run of this capability executes no commissioned work item; its record is PEX-REQ-052. **Flagged for review** |
| RFC4-19 | Run envelope of that Execution Record. Same reading as RFC4-18. **Flagged for review** |
| RFC4-20 | Optional enrichment of that Execution Record. Same reading as RFC4-18 |
| RFC4-22 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-23 | Worker liveness. This run reports session attempts and usage, without inferring a worker’s activity from a claim or heartbeat |
| RFC4-24 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-25 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-26 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-27 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-28 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-29 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-1 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-2 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-3 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-4 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-5 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-6 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-7 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-8 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-9 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-10 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-11 | The registered version-control adapter. Source preparation reads one commit and registers no adapter. **Flagged for review** |
| RFC4-12 | The registered code-structure observer. Same reading as RFC4-11; exclusions are counted under RFC5-17 (PEX-REQ-001). **Flagged for review** |
| RFC4-13 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-13(a) | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-13(b) | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-14 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-15 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-16 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC4-17 | A registered observer or adapter that feeds the kernel. The capability registers none and emits no kernel fact |
| RFC5-1 | Request admission, sessions, credentials or exposure modes. The capability serves nothing and admits no request (NG-5) |
| RFC5-2 | Request admission, sessions, credentials or exposure modes. The capability serves nothing and admits no request (NG-5) |
| RFC5-3 | Request admission, sessions, credentials or exposure modes. The capability serves nothing and admits no request (NG-5) |
| RFC5-4 | Request admission, sessions, credentials or exposure modes. The capability serves nothing and admits no request (NG-5) |
| RFC5-5 | Request admission, sessions, credentials or exposure modes. The capability serves nothing and admits no request (NG-5) |
| RFC5-6 | Request admission, sessions, credentials or exposure modes. The capability serves nothing and admits no request (NG-5) |
| RFC5-7 | Request admission, sessions, credentials or exposure modes. The capability serves nothing and admits no request (NG-5) |
| RFC5-8 | Request admission, sessions, credentials or exposure modes. The capability serves nothing and admits no request (NG-5) |
| RFC5-9 | Request admission, sessions, credentials or exposure modes. The capability serves nothing and admits no request (NG-5) |
| RFC5-10 | Request admission, sessions, credentials or exposure modes. The capability serves nothing and admits no request (NG-5) |
| RFC5-24 | Credentials Syzygy holds for its typed adapters. The capability holds none; the provider credential belongs to the operator's agent tool |
| RFC5-26 | Revocation of credentials, sessions, consents and profile approvals. The capability has none of them |
| RFC5-12 | Write consent for a repository the owner does not own. The capability never writes into a subject (PEX-REQ-005) |
| RFC5-18 | The launch gate and execution profiles for observed code. The capability never launches subject code (PEX-REQ-005) |
| RFC5-20 | The launch gate and execution profiles for observed code. The capability never launches subject code (PEX-REQ-005) |
| RFC5-21 | The launch gate and execution profiles for observed code. The capability never launches subject code (PEX-REQ-005) |
| RFC5-22 | The launch gate and execution profiles for observed code. The capability never launches subject code (PEX-REQ-005) |
| RFC5-23 | The launch gate and execution profiles for observed code. The capability never launches subject code (PEX-REQ-005) |
| RFC6-1 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-2 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-3 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-4 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-5 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-6 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-7 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-8 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-9 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-10 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-11 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-12 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-13 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-14 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-15 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-16 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-17 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-18 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-19 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-20 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-21 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-22 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-23 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-24 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-25 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC6-26 | Selection, URL, drawer or machine query plane over the kernel. The capability offers none |
| RFC7-1 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-2 | Claim discipline of curated narrative on the intent surface (see the family note). The analogous behavior here is PEX-REQ-033, under VIS-2 |
| RFC7-3 | Non-citability of intent-surface narrative (see the family note). NG-6 says an explanation is never authority |
| RFC7-4 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-5 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-6 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-7 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-8 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-9 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-10 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-11 | Broken anchors on the intent surface (see the family note). The analogous behavior here is PEX-REQ-022 |
| RFC7-11(a) | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-12 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-13 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-14 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-15 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-16 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-17 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-18 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-19 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-20 | The editorial-draft state of generated prose on the intent surface (see the family note). PEX-REQ-033 states on every page that a model session composed the account |
| RFC7-21 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-22 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-23 | Acts on the intent surface. The generated site offers no adoption action and writes no governed artifact |
| RFC7-24 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-25 | Review of material narrative changes. The site is outside the governed intent namespace (see the family note) |
| RFC7-26 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-27 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-28 | Curated diagrams on the intent surface (see the family note). The analogous behavior here is PEX-REQ-012 and PEX-REQ-032 |
| RFC7-29 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-30 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-31 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-32 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-33 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-34 | Non-visual recoverability on the intent surface (see the family note). The analogous behavior here is PEX-REQ-012, PEX-REQ-013 and PEX-REQ-033 |
| RFC7-35 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-36 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-37 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-38 | Phase rule of a contract none of whose other clauses is applicable |
| RFC7-39 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC7-40 | The intent surface over the shared kernel and its narrative artifacts (see the family note) |
| RFC8-21 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-22 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-23 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-24 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-25 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-26 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-27 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-28 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-29 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-30 | The closure fallacy on the work surface. PEX-REQ-022 and PEX-REQ-051 keep a sentence from doing a badge's work here |
| RFC8-31 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-32 | Phase rule of a contract none of whose other clauses is applicable |
| RFC8-1 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-2 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-3 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-4 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-5 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-6 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-7 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-8 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-9 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-10 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-11 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-12 | Trajectory work states. The five stop reasons describe the explanation run alone |
| RFC8-13 | Selection of normalized work state. The explanation joins no scheduler claim to a merge |
| RFC8-14 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-15 | Scheduler closure and merge evidence. The capability projects neither as a work state |
| RFC8-16 | Activity and staleness signals. No work item is assigned an activity state by the explanation |
| RFC8-17 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-18 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC8-19 | Cost rendering on the work surface. Absent usage is Unknown here under RFC4-21 (PEX-REQ-052) |
| RFC8-20 | The work surface. The capability renders no work item, plan, chain or cost view |
| RFC9-46 | The map surface. The capability renders no map (NG-4) |
| RFC9-47 | The map surface. The capability renders no map (NG-4) |
| RFC9-47(a) | The map surface. The capability renders no map (NG-4) |
| RFC9-48 | The map surface. The capability renders no map (NG-4) |
| RFC9-49 | The map surface. The capability renders no map (NG-4) |
| RFC9-50 | The map surface. The capability renders no map (NG-4) |
| RFC9-51 | The map surface. The capability renders no map (NG-4) |
| RFC9-52 | Phase rule of a contract none of whose other clauses is applicable |
| RFC9-1 | The map surface. The capability renders no map (NG-4) |
| RFC9-2 | The map surface. The capability renders no map (NG-4) |
| RFC9-3 | The map surface. The capability renders no map (NG-4) |
| RFC9-4 | The map surface. The capability renders no map (NG-4) |
| RFC9-5 | The map surface. The capability renders no map (NG-4) |
| RFC9-6 | The map surface. The capability renders no map (NG-4) |
| RFC9-7 | The map surface. The capability renders no map (NG-4) |
| RFC9-8 | The map surface. The capability renders no map (NG-4) |
| RFC9-8(a) | The map surface. The capability renders no map (NG-4) |
| RFC9-9 | The map surface. The capability renders no map (NG-4) |
| RFC9-9(a) | The map surface. The capability renders no map (NG-4) |
| RFC9-9(b) | The map surface. The capability renders no map (NG-4) |
| RFC9-10 | The map surface. The capability renders no map (NG-4) |
| RFC9-11 | The map surface. The capability renders no map (NG-4) |
| RFC9-12 | The map surface. The capability renders no map (NG-4) |
| RFC9-13 | The map surface. The capability renders no map (NG-4) |
| RFC9-13(a) | The map surface. The capability renders no map (NG-4) |
| RFC9-14 | The map surface. The capability renders no map (NG-4) |
| RFC9-14(a) | The map surface. The capability renders no map (NG-4) |
| RFC9-15 | The map surface. The capability renders no map (NG-4) |
| RFC9-16 | The map surface. The capability renders no map (NG-4) |
| RFC9-16(d) | The map surface. The capability renders no map (NG-4) |
| RFC9-15(b) | The map surface. The capability renders no map (NG-4) |
| RFC9-17 | The map surface. The capability renders no map (NG-4) |
| RFC9-18 | The map surface. The capability renders no map (NG-4) |
| RFC9-19 | The map surface. The capability renders no map (NG-4) |
| RFC9-20 | The map surface. The capability renders no map (NG-4) |
| RFC9-21 | The map surface. The capability renders no map (NG-4) |
| RFC9-22 | The map surface. The capability renders no map (NG-4) |
| RFC9-23 | The map surface. The capability renders no map (NG-4) |
| RFC9-24 | The map surface. The capability renders no map (NG-4) |
| RFC9-25 | The map surface. The capability renders no map (NG-4) |
| RFC9-26 | The map surface. The capability renders no map (NG-4) |
| RFC9-27 | The map surface. The capability renders no map (NG-4) |
| RFC9-28 | The map surface. The capability renders no map (NG-4) |
| RFC9-29 | The map surface. The capability renders no map (NG-4) |
| RFC9-30 | The map surface. The capability renders no map (NG-4) |
| RFC9-31 | The map surface. The capability renders no map (NG-4) |
| RFC9-32 | The map surface. The capability renders no map (NG-4) |
| RFC9-33 | The map surface. The capability renders no map (NG-4) |
| RFC9-34 | The map surface. The capability renders no map (NG-4) |
| RFC9-35 | The map surface. The capability renders no map (NG-4) |
| RFC9-36 | The map surface. The capability renders no map (NG-4) |
| RFC9-37 | The map surface. The capability renders no map (NG-4) |
| RFC9-38 | The map surface. The capability renders no map (NG-4) |
| RFC9-39 | The map surface. The capability renders no map (NG-4) |
| RFC9-40 | The map surface. The capability renders no map (NG-4) |
| RFC9-41 | The map surface. The capability renders no map (NG-4) |
| RFC9-42 | The map surface. The capability renders no map (NG-4) |
| RFC9-43 | The map surface. The capability renders no map (NG-4) |
| RFC9-44 | The map surface. The capability renders no map (NG-4) |
| RFC9-45 | The map surface. The capability renders no map (NG-4) |
