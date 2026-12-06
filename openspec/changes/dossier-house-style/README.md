# dossier-house-style

[Inferred] Version 2.104 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-5dhm.36 (pursuit 2026-11-21b, R6 slice 3). The brief teaches how a dossier reads by example: a versioned house style of twelve pairs, a weak paragraph and a strong one over a made-up project, each tagged with the habit it fixes, takes the place of the voice rules and of the readability rules they overlap, and the brief gets shorter.

- House style `polaris-dossier-house-style-v1`: a data record pinned by its digest (`2c24593d612f5fc088b6c249ff51b17d7e2f21415f01dd018a0b3b885a38e8f4`), twelve pairs about a job runner that does not exist, written from the brief's own rules; no pair names a real project or comes from a stored run.
- Brief v40 (`polaris-dossier-brief-v40`) issues schema v31 (`polaris-dossier-local-draft-v31`) and is brief v39 with the house style in place of its voice section, readability guidance v7 (`polaris-dossier-readability-v7`) in place of v6 (v6 less its rules on the reader, lists and code and its sentence on titles, with the list remedy moved into its rule on few words and the remaining four rules numbered 1 to 4), and its audience sentence updated to name readability guidance and house style. For the standard fixture run, brief v40 is 10,125 words vs 10,156 for brief v39 (31 words shorter).
- Historical v1/unmarked runs continue on brief v35 and schema v27, retained brief v39 and v38 runs stay valid, no finding, record, page or `machine.json` byte changes, and the provider mode is unchanged.

REQ-034 gains three scenarios (607 to 610; Polaris 962 to 965).

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each choice the paragraphs make, the measurement, composition and bytes, the review |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.102 text (subsystem exploration) (generated from the bytes) |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.102's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.102 only once two conditions hold. First, one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert. Second, the spec still hashes to the bytes the row binds. Until then the version is pending and the effective REQ-034 is version 2.102's.

## Rollback after a veto

1. Keep the adoption row as history.
2. Revert the commit the row names, with its recorded command.
3. Revert the census, status and index changes of the row's own commit.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.102 text as effective again.
