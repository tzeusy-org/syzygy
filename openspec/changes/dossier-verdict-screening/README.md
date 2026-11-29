# dossier-verdict-screening

[Inferred] Candidate version 2.63 of the dossier specification line, for bead syzygy-3efd.96 (code review R96, note 8): one MODIFIED requirement, REQ-polaris-generation-035, after its version 2.28 text. Review-check screens every string and every member name of a fidelity or design verdict, or its whole text where it is not one bounded JSON object, with the run's secret detectors before it freezes the verdict, and await screens a verdict it writes from standard input; a verdict carrying one a detector matches, or one screening cannot decide, never counts, and Syzygy freezes a fixed document in its place. It binds nothing until its row in [AGENT-ADOPTIONS.md](../../../.syzygy/governance/decisions/AGENT-ADOPTIONS.md) and the tag `polaris-dossier-verdict-screening-v2.63`; adoption state is read from that ledger and from `PROJECT-STATUS.md`, never from this page.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | Decisions, what the code changes, residuals |
| `SEMANTIC-DELTA.md` | Exactly what changes against the effective 035 (version 2.28) |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4), the predecessor's 035 warrants unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes it after version 2.28 only once one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert, while coverage hold 2.28 is effective (otherwise its binding records "verdict screening: prior v2.28 coverage hold adoption is unavailable", a case the selftest exercises) and the spec still hashes to the reviewed bytes; until then it is pending. The census composes it after the REQ-034 chain for ordering alone.

## Rollback after a veto

Keep the adoption row as history and apply its recorded revert. The source contribution includes the census, status and index changes. Append a new row recording the veto. With that row in place, version 2.28 supplies the effective REQ-polaris-generation-035. A new adoption after a veto requires the owner.
