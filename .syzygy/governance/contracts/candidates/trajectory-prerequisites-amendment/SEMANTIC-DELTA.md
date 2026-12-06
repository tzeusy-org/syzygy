# Semantic delta — Trajectory's first-spec prerequisites, and "commission" for Syzygy's act

**Artifact(s):** the installed contracts under `contracts/rfcs/` and their
identical mirrors under `contracts/candidates/rfcs/`, RFC 0002 to 0009 (the
mirror alone also carries the candidate RFC 0010 and 0011, which take the
rename too); the candidate `TERM-REGISTRY.md` and
`SURFACE-CLAUSE-ROUTING-MATRIX.md`; context fixtures 5, 9 and 10, whose prose
names the act; regenerated views (listed under "Downstream impact").
RFC 0001 and `RFC-0003/manifests-and-namespace.md` are not edited: the
adopted CAP1 root adjudication v1.0 pins their exact bytes, and
`syzygy-oj20.5` renames them together with that pin.
**Stable IDs affected:** RFC8-7, RFC8-23 (one
added sentence), the RFC 0008 README §5 summary, §7 and §8 index, module 1 §5,
§7 and §8 q2, module 3 §8 q4, the RFC2-19(a) P-31 marker, and every clause
outside RFC 0001 and RFC 0003's manifests module whose prose names the act
now called commission (among them RFC2-18, RFC4-15 and RFC8-7 to RFC8-11; the
sweep below is the full population). No identifier is added, retired or
renumbered.
**Change class:** Normative (q2, q4, the §7 routes) and terminological (the
rename); the P-31 marker and the history paths are editorial.
**Author:** agent session, `syzygy-oj20.2`, from the Trajectory launch gate's
administration 1 (`docs/reviews/trajectory-launch-gate/LG-2026-11-29-60754c05-RAW.md`).
**Date:** 2026-12-06

## Current meaning

1. **"Materialization" names two events.** Doctrine (VIS-5) says
   "materialization is only ever a worker acting on scheduled work", and
   architecture.md says code changes "materialize only through workers
   executing scheduled work". The contracts used the same word for Syzygy's
   own act: "Materializing an approved execution-intent Proposal creates an
   immutable **Materialization record**" (RFC1-29), performed through the
   scheduler adapter's work-item creation (RFC4-15). The gate recorded this as
   C1, D3 and reopen item R7.
2. **q2 open.** RFC8-7 rendered `queued-for-materialization` as a work-plane
   fact; module 1 §5 read "**Foundation defect reported (not silently diverged
   from) — outstanding.** RFC1-28/31 omit the queued-for-materialization
   stage", and §8 q2 asked RFC 0001 to "Confirm queued-for-materialization as
   a work-plane fact on the approved Proposal, or direct RFC 0001 to add it as
   a kernel lifecycle state" (R1).
3. **q4 open.** Module 3 §8 q4 asked "Should the fleet-day account view pin it
   (always visible, never filtered out) … ? Proposed: yes for the account
   view; ordinary boards may filter with the count disclosed" (R3). RFC8-23
   said only "filterable, counted".
4. **The `work/` record schemas had no owner.** RFC 0008 README §7 and module
   1 §7 both read "Physical schemas for plan items, queue records,
   materialization records, and compaction records → RFC 0003", while RFC
   0003's manifests module §6 sends the internal schemas of `work/` to RFCs
   0007 to 0009 (R4, C2).
5. **The substrate statuses to map had no owner.** The mapping itself is
   homed: RFC3-16(a) makes it an owner-approved policy declaration under
   `policies/`, and RFC8-14 resolves an unmapped status by "amend the declared
   mapping, honored only under RFC3-16(a)". What no artifact stated is which
   substrate statuses a Trajectory adapter must map, or what mapping a project
   starts from (C2, D2).
6. **Default selection had two routes.** RFC 0008 §7 sent board presentation
   and saved views to presentation state, while the adopted POC-REQ-042 makes
   a default selection a requirement because the machine answer must equal it
   (RFC6-13; E4 candidate 3).
7. **Editorial:** RFC2-19(a) still read "[P-31 — drafted arm, awaiting an
   owner ruling.]"; SDR-34 ruled it. The installed copies cited
   `../../history/…`, which resolves only from the mirror.

## Proposed meaning

1. **Commission (A-398).** In every contract file but the two the CAP1 root
   adjudication binds (RFC 0001 and RFC 0003's manifests module, which keep
   the old word until `syzygy-oj20.5`, and which RFC 0008's README tells the
   reader to read as commission), Syzygy *commissions* work: commissioning an
   approved execution-intent Proposal creates an immutable **Commission
   record**, the Proposal's terminal state is `commissioned`, the RFC1-25
   relation is `commissions`, and the pre-commission stage is
   `queued-for-commission`. Workers *materialize* it, in doctrine's sense
   only. Every clause's obligations are unchanged; only the word for the act
   moves. The RFC 0008 module file keeps its path
   `identity-authority-materialization.md`, because performed wave manifests
   pin module paths.
2. **q2 answered (A-394).** `queued-for-commission` is a recorded work-plane
   fact on the approved Proposal under `.syzygy/work/**`, and RFC 0001 adds no
   kernel state: RFC1-28/31 stand as written, so the reported foundation
   defect is closed. RFC 0008 says so in module 1 §5 and §8 q2; RFC1-28 gains
   the same sentence with `syzygy-oj20.5`.
3. **q4 answered (A-395).** RFC8-23 now says the fleet-day account view pins
   Unknown-provenance work, always visible and never filtered out, and any
   other view that filters it discloses the count it hides. The orphaned-work
   Contradiction stays unfilterable.
4. **Schemas (A-396).** README §7 and module 1 §7 both send the physical
   schemas of plan items, queue records, commission records and compaction
   records to the OpenSpec specification of record for Trajectory, within
   RFC 0003's namespace rules and its versioning and migration rule (RFC3-22).
5. **Statuses to map (A-396).** The same specification states the substrate
   statuses each adapter must map and the mapping it ships as each project's
   starting declaration. The mapping stays an RFC3-16(a) policy declaration
   under `policies/`, which a project extends with its own custom statuses.
   A board whose columns follow raw substrate status carries the off-ladder
   obligation, keeps the normalized state queryable beside each item, and
   never renders closure as done (RFC2-20).
6. **Default selection (A-396).** A default selection that an answer's
   machine form must equal (RFC6-13) is specification material; other layout,
   filters and saved views remain presentation state. README §7 and module 1
   §7 both say so.
7. **Editorial (A-397).** The P-31 marker reads "ruled, SDR-34"; history paths
   are written from the repository root, so both copies resolve them.

## What explicitly does NOT change

- Doctrine. Its uses of "materialize" are the meaning the contracts now
  leave to it.
- Any clause's obligations, states, relations or authority under the rename:
  it is token for token, and RFC1-29's one-way door, pinned intent revision
  and sequencing of authority stand.
- RFC3-16(a), RFC8-14 and RFC2-1 item 7: the mapping's home, provenance and
  snapshot entry are as they were.
- RFC 0004 §7's deferral of the adapter registry, envelope, coverage-record
  and label schemas to RFC 0003. Those are not `work/` records, and gate item
  R4 concerns only the `work/` schemas (raw record, P6 row: "The schema of
  those records is unowned (C2, E3 R4)").
- The orphan predicate and its adjudication route (U2, `syzygy-659o.2`).
- Code identifiers and specification text. The Three-Surface POC code and
  specification still say "materialization"; the Trajectory specification of
  record restates the superseded requirements in the new word, and its
  implementation renames identifiers (`syzygy-oj20.4`). Until then a reader
  maps the old word to "commission" by this delta.
- Historical records, reviews, performed manifests and act packages, which
  keep their bytes.

## Warrant

VIS-4 leaves contracts to agents. The Trajectory charter's prerequisites 1 to
5 (`docs/launch-gate/trajectory/CHARTER.md`) and the gate's findings R1, R3,
R4, R7, C1, C2, D2, D3, E4 and F4. The word "commission" was the owner's
answer to a choice put in the session that filed `syzygy-oj20.2`, on
2026-12-06; the bead's comment records it. "Dispatch" was not offered as the
word because the contracts already use "dispatch-eligible" for work a worker
may pick up.

## Evidence or decision basis

- Sweep, by Python `re` `materializ\w*` with case folded, over every file
  under `contracts/candidates/rfcs/` at the base commit: 164 matches on 145
  lines, in 9 case-sensitive forms (6 ignoring case); 160 outside the module
  path `identity-authority-materialization`. After the change the matches
  outside that path are RFC 0001 (42) and `RFC-0003/manifests-and-namespace.md`
  (7), left for `syzygy-oj20.5`, and the one RFC 0008 README sentence that
  names the old word. One use was a third, ordinary
  sense (RFC 0007 violation case 7, "A drafting queue materializes under
  `.syzygy/intent/**`") and now reads "is stored under".
- Installed and mirrored copies are byte-identical for RFC 0001 to 0009
  (`diff -rq`; only RFC 0010 and 0011 exist in the mirror alone).
- Finding the clauses that cite a §7 decision: `DIRECTIVE-REGISTER.md` for the
  identifiers named above, and a search of both trees for "→ RFC 0003",
  "declared mapping" and "saved views". Each hit is either changed here or
  listed under "What explicitly does NOT change".

## Terms introduced / retired

- Introduced in the contracts: **commission** (verb and noun), **Commission
  record**, `commissioned`, `commissions` (relation), `queued-for-commission`,
  uncommissioned.
- Retired from the contracts: materialize, Materialization record,
  `materialized`, `materializes`, `queued-for-materialization`. Doctrine keeps
  "materialize" for the worker's act.

## Downstream impact

- Regenerated: `ACTIVE-CONTRACT-MANIFEST.txt`, the WAVE-D1 and WAVE-D2
  manifests, `05-CONTRACT-INDEX.yaml`, `CONTEXT-BUDGET-REPORT.md`, the ten
  CG-18 context fixtures' anchors, `DIRECTIVE-REGISTER.md`.
  `TASK-ROUTER.md` regenerates unchanged.
- Edited to follow the rename: `TERM-REGISTRY.md` (four uses), the RFC 0008
  rows of `SURFACE-CLAUSE-ROUTING-MATRIX.md`, and the prose of context
  fixtures 5, 9 and 10.
- `check_spec_reconciliation.py` R3 and R4 bind RFC 0001 and RFC 0003's
  manifests module byte for byte to the CAP1 root adjudication v1.0 source;
  editing either made both checks fail, so they are left for `syzygy-oj20.5`.
- Specifications lag under CC-REV-2's recorded exception (CC-IMPACT-6): the
  POC specification and its coverage file still use the old word, and
  `syzygy-oj20.4` restates them.

## Migration / supersession plan

None needed for stored data: no record schema exists yet (item 4 hands it to
the Trajectory specification).

## Review

One fresh-context review over commit `c82c03044db046dd310c3771642e64e4b4d59ed5`,
retained verbatim at `docs/reviews/R-OJ20-2-PREREQUISITES-1-RAW.md`
(sha256 `696897114a357fada2231ac9a9c30d4bd06f7c72dc57322c77cbe0f52fd5349b`):
`Verdict: REVISE`, twelve findings. It gates nothing (D10); repaired once, no
confirmation round.

### Dispositions

1. *Blocking — module 1 §7 still sent the schemas to RFC 0003.* Repaired:
   module 1 §7 carries the same bullet as README §7.
2. *Blocking — "one table per substrate" contradicted RFC3-16(a), RFC2-1
   item 7 and RFC8-14.* Accepted. The bullet no longer moves the mapping; the
   specification states the statuses to map and a starting declaration, and
   the mapping stays an RFC3-16(a) policy declaration (Current meaning 5
   restated).
3. *R4's RFC 0004 half untouched.* Not changed: RFC 0004 §7 defers adapter
   registry and envelope schemas, which are not `work/` records; R4 is the
   `work/` schema gap (see "What explicitly does NOT change").
4. *Wrong section and clause cited.* Repaired: RFC 0003's manifests module §6
   and RFC3-22.
5. *147 does not re-derive.* Repaired with the scripted figures above.
6. *Downstream list incomplete; fixtures 5, 9, 10, the budget report and the
   matrix rows still used the old word.* Repaired in both.
7. *Default-selection limb nested under the non-deferring obligation; module
   1 §7 lacked it; RFC6-14 is label parity.* Repaired: its own §7 bullet,
   repeated in module 1 §7, anchored to RFC6-13 alone.
8. *Raw-status columns need the off-ladder and closure obligations.*
   Repaired in README §7.
9. *The revert command conflicts.* Repaired: the change lands as one commit
   and the adoption rows follow in their own, so the rows' `git revert`
   names a commit no later commit on the branch edits.
10. *q4 answered only in §8.* Repaired: RFC8-23 carries the answer.
11. *Old text not quoted; no citer method.* Repaired: Current meaning quotes
    the old text, and Evidence states the method.
12. *The owner's choice cites no record.* Repaired: recorded as a comment on
    `syzygy-oj20.2`, cited in Warrant.

## Exact text

The decision passages, as they read after this change (installed copies):

- RFC8-23, added: "The fleet-day account view pins it, always visible and
  never filtered out; any other view that filters it discloses the count it
  hides (§8 q4)."
- RFC 0008 README §7 and module 1 §7, the schema bullet: "Physical schemas for
  plan items, queue records, commission records and compaction records → the
  OpenSpec specification of record for Trajectory, within RFC 0003's
  namespace rules and its schema versioning and migration rule (RFC3-22).
  RFC 0003 sends the internal schemas of `work/` to this package
  (`manifests-and-namespace.md` §6), and this package sends them to that
  specification; no contract fixes them."
- README §7, the mapping bullet: "The substrate statuses each adapter must
  map, and the mapping the specification ships as each project's starting
  declaration → the same specification. The mapping itself stays what
  RFC3-16(a) makes it: a policy declaration under `policies/`, amended only
  under RFC3-16(a) (RFC8-14), which a project extends with its own custom
  statuses."
- README §7, the default-selection bullet: "A default selection that an
  answer's machine form must equal (RFC6-13) → the same specification: it is
  not presentation, and the deferral below does not reach it."
- README §7, the layout obligation's added limb: "a board whose columns
  follow raw substrate status (RFC8-14) carries the same obligation, keeps
  the normalized state queryable beside each item, and never renders closure
  as done (RFC2-20)."
- Module 1 §8 q2 and module 3 §8 q4: as answered above, each naming its
  adoption row.

The full byte diff is the commit the adoption rows name.
