# Trajectory prerequisites specification impact correction

[Observed] PR #1139 landed at `5c361c8b091f4c5ffed7d5c35d34c18916015a7e`
with the tree reviewed at `ab200f36ab55d0f7d841fa38847afae5cc756d10`.
Review `syzygy-ouus` returned `REVISE`. At landing, A-398 recorded the
Three-Surface POC terminology lag and A-395 recorded the visibility
decision. The requirement sweep, the fleet-day coverage gap, and the
affected Polaris requirements were unrecorded. This corrective sweep
postdates that landing. [Original semantic delta](SEMANTIC-DELTA.md) ·
[Canonical raw review](../../../../../docs/reviews/R-OJ20-2-PREREQUISITES-2-RAW.md).

## Population and method

[Observed] The starting contract tree is
`e0484d6029d44f741c64c337cd327a9d3f093f70`. The adopted specification
population was read at `5c361c8b091f4c5ffed7d5c35d34c18916015a7e`.
The sweep also uses the proposed RFC 0001, RFC 0003 and RFC 0008 companion
text at `57fd7be6bf43185dfa3fc1a2625a91a64d994830`. No OpenSpec path differs
between the three Git subjects. The companion is a review subject here.

[Observed] The tracked OpenSpec corpus contains 108 `spec.md` files and
269 requirement-block occurrences, including repeats and historical
versions. Nine `specs/` files contain 138 occurrences and 99 `proposed/`
files contain 131. A Git path inventory and both a line-by-line requirement
heading scan and a `git grep` heading count reproduced that population.
The two parsers in `check_spec_reconciliation.py --census` compose 132
effective requirement identities across four families, using the recorded
adoptions and version bindings. Reconciliation census SHA-256
`caf1e30f84852e42a15725f53f3110370a688e695ba1e2530b512ad8993a5de2`.
[Composition verifier](../../../../../scripts/check_spec_reconciliation.py).

| Effective family | Requirement identities | Scenarios |
| --- | ---: | ---: |
| Capability 1 | 42 | 57 |
| Three-Surface POC | 32 | 61 |
| Project-wide Butlers Polaris | 17 | 63 |
| Polaris manifesto generator | 41 | 937 |
| **Total** | **132** | **1118** |

[Observed] The contract pass compared the same 30 installed RFC modules.
It split literal clause definitions at the next definition or Markdown
section, then compared each scoped passage. PR #1139 changed 16 literal
clause passages and the companion changed 12 more. The scoped pass also
read the RFC 0008 §7 assignments and the RFC1-25 relation table in full.
The declaration pass checked primary and contract warrants and inline
citations against those clause identities and the existing RFC3-16(a),
RFC3-19, RFC3-22, RFC3-24, RFC6-13, RFC8-14 and RFC8-32 boundaries. The
vocabulary pass searched case-insensitively for commission and
materialization forms, Unknown-provenance and governing intent, fleet-day
and tracker windows, default/grouped views, and the four record types and
status mapping. Together those passes flagged 159 physical occurrences.
A citation or word hit triggered reading the requirement's subject,
operative text, scope and examples against the actual changed passage.
Names in coverage maps and historical text served as pointers. Current
requirements and their adoption records supplied authority.

[Observed] The protected delta's 16 literal clause identities are RFC2-18,
RFC2-19(a), RFC4-15, RFC4-16, RFC4-17, RFC4-19, RFC8-4, RFC8-7, RFC8-8,
RFC8-9, RFC8-10, RFC8-13, RFC8-21, RFC8-23, RFC8-26 and RFC8-27. The
companion identities are RFC1-5, RFC1-6, RFC1-9, RFC1-22, RFC1-25, RFC1-28,
RFC1-29, RFC1-30, RFC1-31, RFC1-33, RFC3-19 and RFC3-24. Routine
replacements often changed a token within a larger clause, such as an
informative execution reference in a retention clause. The new §7
routing and RFC3-24 delegation were also checked for semantics.
[Installed RFC 0008](../../rfcs/RFC-0008/README.md) ·
[Installed RFC 0003](../../rfcs/RFC-0003/manifests-and-namespace.md) ·
[Installed RFC 0001](../../rfcs/RFC-0001-project-graph-identity-state-planes.md).

## Affected requirements

[Inferred] Twelve effective requirement identities have a written impact.
Their signed predecessor bytes stay as recorded. The affected work below
is a specification and coverage handoff. The correction supplies no
runtime rollout or acceptance.

| Effective requirement | Exact consumption and follow-up |
| --- | --- |
| POC-REQ-014 | Counts governing-intent Unknown over served items, marks rendered items and lets the reader narrow the ordinary board. Keep those obligations. Extend the successor's coverage to distinguish hidden Unknown-provenance on ordinary views from always-visible Unknown-provenance in the fleet-day account. |
| POC-REQ-040 | Projects a fixed mapping of the Beads statuses. The successor that introduces the Trajectory adapter mapping must state required substrate statuses and the starting declaration, preserving RFC3-16(a) ownership of a project's effective policy. |
| POC-REQ-042 | Governs a paginated, non-closed, parent-grouped default with machine parity and separate narrowed views. Carry the same parity decision into the successor and state where it applies. For ordinary filters that hide Unknown-provenance, specify which value counts the hidden work, with fixture coverage over mixed provenance. |
| POC-REQ-044 | The day window is a selected tracker's revision-to-revision change answer. The fifth answer counts Unknown-provenance over the POC served set and uses legacy commission terms for the separate merge-chain input. Carry its coverage and updated terminology into the successor. The target fleet-day account needs its own pinned-population and all-filter cases. |
| POC-REQ-064 | Its observation timing says the operator “materializes” the work item. That is the POC's human-triggered creation action and reread. Amend the retained requirement or name an exact successor for that clause, preserving its revision and exact-token join. A reference alone leaves the term in the effective predecessor. |
| REQ-polaris-generation-008 | Dispatch admission validates the legacy-named materialization join and execution warrant. Use the commission term and keep the exact fresh admission, budget and refusal gates. |
| REQ-polaris-generation-011 | The protected retention set names materialization mappings. Use the commission term and preserve the byte-bound predecessor and retention meaning. |
| REQ-polaris-generation-013 | Shared drafting lifecycle uses the immutable materialization join and record, and names subsequent re-materialization in the orphan route. Carry stable identity, sequencing and stronger unfilterable orphan adjudication through the new terminology. |
| REQ-polaris-generation-020 | “Guided start and materialization” is the act whose immutable record transfers lifecycle authority. Use the commission term. A recorded queued fact stays within the approved Proposal. Preserve no-effect preparation, exact scheduler-record binding, and provider-dispatch refusal. |
| REQ-polaris-generation-028 | A live profile lacking a derivation refuses before materialization or provider dispatch. Use the commission term and preserve the refusal, work-state separation and effective status-mapping policy. |
| REQ-polaris-generation-029 | Its chain still says materialization; its RFC8-23 requirement directly says Unknown-provenance work, run and change are visible, counted, filterable and separate. The successor must state the fleet-day pinning and ordinary-view hidden-count distinction wherever this consumer exposes those views; route unresolved applicability as Unknown and preserve the unfilterable orphan distinction. |
| REQ-polaris-generation-033 | The effective local-mode requirement under A-390 still says “no Proposal/approval/scheduler/materialization effect.” Use the commission term in a successor while retaining the exact no-effect boundary. Historical copies keep their recorded text. |

[Observed] The five POC blocks are in the adopted POC aggregate. The six
base generator blocks are in the adopted generator base. A-390's
`dossier-close-cost-ledger` overlay supplies the current REQ-033 wording;
its offline-ledger scenario is present in the effective census.
[POC requirements](../../../../../openspec/changes/three-surface-poc-experience/specs/three-surface-poc-experience/spec.md) ·
[Generator requirements](../../../../../openspec/changes/polaris-manifesto-generation/specs/polaris-generation/spec.md) ·
[A-390 requirement](../../../../../openspec/changes/dossier-close-cost-ledger/proposed/polaris-generation/spec.md).

### RFC8-23 coverage correction

[Observed] RFC8-23 states that “The fleet-day account view pins it, always
visible and never filtered out” and requires any other view that filters
Unknown-provenance to disclose the count it hides. The POC coverage map
rows for RFC8-23 describe served counts, filterability and Unknown marks.
Its RFC8-2 change-window row covers one tracker's named Dolt revisions,
and the neighboring cost and authority limb remains Unknown. POC-REQ-042
keeps the board selection when `changed=day` is selected; that parameter
changes the time window of the answer alone. In the checked-in renderer,
the governing-intent notice gives the served, inside and outside counts,
using the rendered position set deduplicated by item identifier. The POC
oracle does not exercise a broader mixed-warrant fleet account. The
legacy coverage file remains fixed. This addendum supplies the current
coverage disposition for the new limbs. [RFC8-23](../../rfcs/RFC-0008/accounting-reconciliation-and-release.md) ·
[POC contract coverage](../../../../../openspec/changes/three-surface-poc-experience/CONTRACT-COVERAGE.md) ·
[Trajectory renderer](../../../../../apps/three-surface-poc/src/trajectory.ts).

| RFC8-23 consequence | Effective evidence and disposition |
| --- | --- |
| Fleet-day always pins Unknown-provenance | **Unknown** for the fleet-day account. POC-REQ-044 specifies a selected-tracker window, whose filtered/paginated board is specified independently. Settle in `syzygy-oj20.4` with a named fleet-account input and evaluation, the complete Unknown-provenance population, and matching human and machine views retaining it under every fleet-account filter. |
| Other views disclose hidden Unknown-provenance count | [Observed] POC-REQ-014/042 disclose the outside count for the POC's served work-item population and preserve normal filtering. **Unknown** for the new finite mixed-provenance fleet and auxiliary view populations. Settle in `syzygy-oj20.4` with a mixed fixture across pagination, status and grouping or their specified successors, verifying included, hidden and total counts with the same declared scope. |
| Generated accounts and shared aggregates | **Unknown** which future generator selection is the fleet account. The scope and parity contract in REQ-027 still applies. The amendment in `syzygy-oj20.6` must identify any scoped generator consumer explicitly and carry forward the REQ-029 distinction. |
| Orphaned work still routes to adjudication | Existing POC coverage records the detection gap. The contract retains its precedence and unfilterable status. The amendment has no new inference about work creation or adjudication. |

## Explicitly unaffected

[Inferred] The effective unaffected set contains 119 identities. This
uses the fixed corpus census and the method stated above, with reasons
grouped below. A future consumer that changes scope needs a fresh check.

| Population | Why the change leaves the requirement in scope as written |
| --- | --- |
| Capability 1, 42 requirements | Read the registration, observation, honest shape and write-scope requirement blocks and their effective 006/011/046 overlays. Their operative predicates have no Proposal commission, fleet-account view or physical work-record schema transition. The companion's CAP1 root collateral checker binding is handled separately in `syzygy-oj20.5`; the CAP1-REQ-006 block and the adjudication coverage remain pinned. |
| Project-wide Butlers Polaris, 17 requirements | Checked the PWB warrants and scope against the changed subjects. The bounded project-shape observer, declaration and render coverage, and PWB's two-channel claims do not use a fleet-account work ledger or the four delegated schemas. Generic coverage, selection, authority and provenance use their existing objects. |
| Three-Surface POC, 27 requirements | The census complement of 014/040/042/044/064. Checked all candidate warrants against their behavior and the mechanical dependencies. 010/012/013 keep revision-bound reads, passive-export refusal and unreadable-source Unknown; 020/022 keep parity/readability independent of the default's ownership; 043/045 keep activity separation and time-measure populations; 062 keeps revision-bound eligibility and parent links, and 063/065 keep titles and closure evidence. Orrery 050/052/055 match declared graph relationships rather than treating the contract-name rename as a new relation. The current POC's distinct `materializes-as` edge participates in the existing outside-closed-vocabulary behavior. Other POC blocks concern code structure, graph projection, prose or presentation. |
| Polaris manifesto generator, 33 requirements | The census complement of 008/011/013/020/027/028/029/033. The operator drafts, claims, records, views and authority predicates retain their own subjects. REQ-018's Execution Records are outside the named four-record delegation. REQ-019 keeps explicit, reviewed migration and stable identities for generator records and does not delegate a target migration. REQ-047's “materialize” refers to writing already-admitted worktree files. Other candidate occurrences usually carry execution-history anchors or read/privacy scope. The exact affected commission admissions and accounts are listed above. |

## Undecidable

[Unknown] The effective requirement set contains one undecidable identity,
REQ-polaris-generation-027. Its shared aggregate scope could include a
fleet-day projection through the shared fact set, or remain within a
separate generator selection. The requirement specifies identity, scope,
member counts and parity without naming such a consumer. A versioned
consumer/selection declaration and an independent paired rendering and
machine oracle settle this under `syzygy-oj20.6`. Related undecidable
runtime limbs for the already affected requirements are in the coverage
table and do not add requirement identities to this set.

## Propagation and confirmation

[Observed] Agent `coordinator:codex-20261202-0e551d85` owns the POC
amendment in `syzygy-oj20.4` and the Polaris manifesto-generation
amendment in `syzygy-oj20.6`. The two tracker records name that actor
and the corresponding affected and undecidable coverage. Their ordinary
admission and the POC's launch-gate prerequisite govern when implementation
starts. The spec impact sweep and the two spec amendments have recorded
accountability under CC-IMPACT-5.

- [Observed] `syzygy-oj20.4` already sequences the Trajectory first
  specification after the launch-gate re-administration. It names the POC
  supersession. Include the RFC8-23 coverage limbs, the status-mapping home,
  and the retained POC-REQ-064 wording through a bound amendment or an
  explicit replacement in that change. Preserve the current valid board
  filters and the old coverage bytes. [Trajectory charter](../../../../../docs/launch-gate/trajectory/CHARTER.md).
- [Observed] `syzygy-oj20.6` owns the separate versioned Polaris wording and
  coverage successor. Keep the existing scheduler, record and consent
  authority, the no-effect local-run rule and historical interfaces.
- [Observed] The most recent administered verdict in the published trend
  is `NOT READY` at `60754c05`. [Trajectory launch-gate trend](../../../../../docs/launch-gate/trajectory/TREND.md).
- [Inferred] Author and accountable adoption actor for the corrective
  packet is `coordinator:codex-20261202-0e551d85`, with the census prepared
  by its delegated implementation session. CC-IMPACT-5 requires an
  independent confirmer for the new subject. The existing `REVISE`
  reviewed its predecessor and remains recorded verbatim. At adoption,
  record the two lagging specification families and both follow-ups in
  their decision rows, and keep their gaps visible in status until the
  binding amendments land. [CC-IMPACT-2–6](../policy-candidates/SHAPE-TO-SPEC-IMPACT-POLICY-CANDIDATE.md) ·
  [Project status](../../../../../PROJECT-STATUS.md).
