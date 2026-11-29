# dossier-identity-screening

[Inferred] Version 2.57 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.95. It states the identity screen Syzygy ships since syzygy-3efd.95 (row A-349), with one added scenario:

- every string at an identity member of a submitted draft or inventory (a member whose name a draft schema types as a handle or a list of handles, wherever it occurs, and `scope` and `sessionId`), whatever its form, is screened by the secret detectors;
- a match, or a case screening cannot decide, is a `schema` finding at that path with a fixed detail that names no value, after every other finding, so the draft fails check and no such identity is rendered;
- no check record, run advice file or check report carries a withheld value: each occurrence reads `withheld-identity`;
- a finding's location reads `withheld-member` for a withheld member name, or `$`, and a `blockId` or `citationId` that a detector matches, or that screening cannot decide, is left out;
- the hero's identity keeps check's refusal at stage `screen`, now stated, and a review verdict's `blockIds` and `spanIds` stay unscreened (syzygy-3efd.96).

It extends the last sentence of version 2.56's finding-detail paragraph to point to the new paragraph. No draft schema or brief version moves, and a draft with no withheld identity and no withheld run in a finding's location writes the bytes it wrote before. REQ-034 gains one scenario.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each choice the paragraph makes, composition and bytes |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.56 text (code excerpts errata), with displaced text quoted (generated from the bytes) |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.56's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.56 only once two conditions hold. First, one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert. Second, the spec still hashes to the bytes the row binds. Until then the version is pending and the effective REQ-034 is version 2.56's.

## Rollback after a veto

1. Keep the adoption row as history.
2. Revert the commit the row names, with its recorded command.
3. Revert the census, status and index changes of the row's own commit.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.56 text as effective again.
