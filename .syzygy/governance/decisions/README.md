# Decisions

Navigation only. The linked records govern. Start with
[VIS-4](../doctrine/vision.md) for who decides and
[project status](../../../PROJECT-STATUS.md) for what is in effect.

## Find a decision

| Question | Where to look |
|---|---|
| What needs the owner now? | [Pending owner decisions](PENDING-OWNER-DECISIONS.md). Follow the row to its packet. A packet alone does not establish that a question is open. |
| What did the owner decide? | [Standing surface rulings](SURFACE-DECISION-RECORD.md) for SDR identifiers, [decision history](DECISION-HISTORY.md) for resolved P identifiers and their records. |
| What changed under D10? | [Governance simplification](GOVERNANCE-SIMPLIFICATION-D10-ACT.md) and [agent adoptions](AGENT-ADOPTIONS.md). Search by adoption identifier, commit or issue for the decision, reason and reversal. |
| Was a formal act performed? | [Acceptance acts](ACCEPTANCE-ACT-RECORD.md) and the linked records for the exact scope and historical bytes. |
| Which repositories are owned? | [Owned repositories](OWNED-REPOSITORIES.md) under SEC-4. |

## Polaris

For the offline explanation, start with the [rewrite direction](OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md)
and [source redaction ruling](OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11.md).
The [active specification](../../../openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md)
links to its amendments. The [Butlers observer](../../../openspec/specs/polaris-project-wide-butlers-model/spec.md)
has its own [evaluation direction](POLARIS-PROJECT-WIDE-POC-EVALUATION-DIRECTION.md).
Archived dossier decisions do not define the rewrite.

For the `syzygy` site skill, the [tracked-reads ruling](OWNER-RULING-SYZYGY-SKILL-TRACKED-READS-2026-12-25.md)
says which project files its sessions may read unscreened.

## Trace an incident

Use [process lessons](PROCESS-LESSONS.md) for verification failures and
[launch history](launch-gate/HISTORY.md) for earlier administrations.
To locate a record by identifier, run `git grep -nF 'P-55' -- .syzygy/governance/decisions`
from the repository root, substituting the identifier you need. Check the
exact identifier and later dispositions before relying on a match.

## A note on this file's own lawfulness

This README sits in tension with accepted clause RFC3-15 and stays here only
on explicit owner instruction, as navigation and never authority.

Accepted clause **RFC3-15**, bound at its current module bytes by the
2026-09-01 contract-amendment manifest, says the `decisions/` category holds
*"Recorded owner decisions: adoptions, dismissals (reason + expiry),
adjudications, consent records (RFC3-7), overrules"* — **exclusively**. This
README is navigation, not a recorded owner decision, so under a strict reading
it remains in tension with the binding clause.

The file remains here on explicit owner instruction, and the tension is
recorded rather than hidden. Neither its location nor the existence of sibling
navigation files is treated as an inferred exception to RFC3-15. A durable
resolution requires an owner amendment or owner direction to move this page;
until then this router remains navigation only and never authority.
