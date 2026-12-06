# Reconciliation R8, adoption row pins, code

## Patterns

- `syzygy-3efd-104/R104-REVIEW-RAW\.md`

## What was under review

[Observed] Predicate R8 of `scripts/check_spec_reconciliation.py` (each reviewed-version adoption row's pinned commit must hold its subject bytes; syzygy-3efd.104), its selftest mutants and its adoption row A-377, on branch `agent/syzygy-3efd.104` at `19aa22dc4`. The review establishes no adoption.

## Last verdict of record, and where the findings landed

[Observed] Code review 1 records `REVISE` (`syzygy-3efd-104/R104-REVIEW-RAW.md:2`) with one blocking finding (1) and eight notes (2 to 9). The repairs are in `ed3e90ee7` (findings 1, 2, 4, 5 and 8: calls found by `ast` in any form, so A-333 joins and the population is 46; bindings examined checked against calls found; rows outside the population counted, report only; unfetched blobs told from absent paths; one batched `git cat-file` and a parse of only the calling functions) and in the A-377 row and the evidence record that follow it (findings 8 and 9: the isolated cost figure, the count at the pinned commit, the commit per mutant). Findings 3, 6 and 7 confirm behaviour and need no repair. No confirmation round is run (one non-gating review under D10).
