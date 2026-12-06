# Disposition: R-SUBSYS-COMPOSE-1 (syzygy-fnry.10 composed as 2.101 over profile flamegraphs 2.100)

Raw: `R-SUBSYS-COMPOSE-1-RAW.md` in this directory, retained verbatim
(CC-REV-6). The raw's verdict, copied from its line 2: `Verdict: CONFIRM WITH EXCEPTIONS`.
It reviewed commit `33980dc52a5969d19b8c6450a852100197c3d2fc`, spec sha256
`d1cbdd1ad2108ce1c7602f5dedca739f1bc7aa634e8bbf443ca243b0ea81546f`.

The repair below changes the proof script only. The spec's bytes are
unchanged, so the digest the review confirmed is the one pinned in
`scripts/check_spec_reconciliation.py` (`SUBEXP_SUBJECTS`). Under D10 a
review is one round and gates nothing.

The raw holds ten notes and no blocking finding. Two need a disposition:

| # | Disposition |
| --- | --- |
| 2 | Repaired. `docs/evidence/syzygy-fnry-10/compose_proof.py` now asserts that the head before the REQ-034 block (the six lines of title, candidate banner and `## MODIFIED Requirements`) is the literal `HEAD`, in both the reviewed and the composed spec. `--selftest` gains a ninth negative control, a changed head byte, which the head assertion refuses by name; all nine are refused and the positive case holds. |
| 6 | Recorded, not repaired here. Flamegraphs' rewritten falsifier labels its own clauses "For version 2.99" where it means 2.100. Those are predecessor bytes, which this composition keeps; the correction belongs to a profile flamegraphs follow-up and is not edited in this delta. |

The other eight notes need no action. Notes 1, 3, 4, 5, 7, 8 and 9 agree with the composition. Note 10, a duplicated scenario title, is inherited from both predecessor tags.
