# Trajectory launch gate: remediation brief after administration 1

Administration 1 (`../../reviews/trajectory-launch-gate/LG-2026-11-29-60754c05-RAW.md`)
returned NOT READY: 18 questions Not met, F1 Unknown, and six items (R1, R3
to R7) that writing the first specification would force open. This brief
routes each finding by class (instrument §8). Nothing here is fixed inline;
each fix lands in its own change and the gate is re-administered in full at
a new commit.

## 1. The charter (cheap; this directory)

**Status:** repaired in `CHARTER.md` after administration 1. The owner chose
to split G3 (2026-11-30): the V0 goal ends when the dispatched item is
materialized, with its evidence and no verdict; the reconciliation verdict is
named and sequenced as V1, outside the first spec. Prerequisites 1 to 5 in the
charter are the §2 items below.

The charter itself causes B2, B3, B5, E2, P2, P3 and P5, and the E4 routing
of candidate 3.

- **B2.** Order the goals and give each a fallback. G3 needs G2's record.
- **B3, P3.** Acceptance for G2 and G3 rests on Butlers, the proving
  ground. Syzygy's own repository may be a second demonstration but never
  the only one (v1.md "Proving ground"; trust-and-evidence.md
  self-observation). This also removes R6.
- **B5.** Name the riskiest assumption and test it first. Candidate: real
  fleet work can carry a recorded warrant without the owner's daily effort.
- **E2.** List the prerequisites and close the base set. Add POC-REQ-010,
  012, 020 and 064, or state that the new spec references them. Say which
  POC requirements the spec supersedes and which it overlays (G1 proposal 3).
- **P2, R5.** The V0 work-axis slice ends when the dispatched item is
  materialized (v1.md). A reconciliation verdict is computed at V1
  (RFC2-19). G3 is re-staged, or the staging is amended by adoption. This
  changes a goal the owner approved, so it goes to the owner as a choice.
- **P5.** Name the agent workflow that consumes the endpoint in real use,
  for example the beads coordinator reading "what remains" before it ranks
  work.

## 2. Contract decisions (agent adoptions; feature-request amendment mode or an RFC delta)

- **R1.** The queue for approved intent that is not yet materialized (RFC8
  §8 q2, and the RFC1-28/RFC1-31 defect).
- **R3.** Whether Unknown-provenance items show by default (RFC8 §8 q4).
- **R4.** One owner for the `.syzygy/work/**` record schemas. RFC8 §7, RFC
  0003 and RFCs 0007 to 0009 point at each other.
- **R7, C1, D3.** "Materialize" means two events. Doctrine uses it for a
  worker acting on scheduled work; RFC1-29 uses it for Syzygy's record act.
  The contracts get a distinct word, and doctrine stays unchanged.
- **C2, D2.** Status columns: RFC8-12's thirteen values against
  POC-REQ-040's seven tracker statuses. One artifact owns the mapping.
- **E4 candidate 3.** Default grouping is presentation state (RFC8 §7), yet
  POC-REQ-042 makes it a SHALL. Decide the side and move it.

## 3. Hygiene (project-shape; default reading path)

- **C4.** RFC2-19(a) still says P-31 awaits an owner ruling; SDR-34 ruled it.
- **D1.** `PROJECT-STATUS.md`'s next lawful step and launch table are stale.
  Trajectory's next decision appears nowhere on the front door.
- **D4.** `OVERVIEW.md` says work runs inside an approved Mission. It also
  cites the withdrawn D3 and an owner act that does not exist.
- **F4.** Several stale items remain:
  - Withdrawn ADOPT and ACCEPT phrases in `OVERVIEW.md` and the topology
    README.
  - 14 dead `../../history/` links in the installed RFC-0008.
  - Stale text in the HOW-TO router.
  - The POC coverage banner still reads "Candidate … binds nothing".

## 4. Corpus proportion (tracked, not blocking a re-run)

- **F2.** `contracts/candidates/` holds about 25 times the words of the
  accepted contracts. A pruning pass is its own epic. The re-run records
  the ratio again.

## Order

1. The owner's choice on G3's stage (§1, P2/R5).
2. Charter repairs (§1).
3. Hygiene (§3), because it is cheap and D1 and D4 block READY.
4. Contract decisions (§2), as one RFC-0008 delta with adoption rows.
5. Full re-administration with a fresh reviewer at the new commit.
