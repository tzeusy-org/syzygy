# Disposition: R10-CODE (syzygy-fnry.10 subsystem exploration code)

Raw: `R10-CODE-RAW.md` in this directory, retained verbatim (CC-REV-6).
The raw's verdict, copied from its line 2: `Verdict: CONFIRM WITH EXCEPTIONS`.
It reviewed commit `16769e7f8e492e966cb12d061610c627ef909383`, spec sha256
`6c0a292955160e30702fc0294f9bcfb6bdcbe0e7f4d7aacc5ed16cb1d663201a`.

The rulings below are the lead's, and each takes the stricter choice. The
repairs change the spec's bytes. The digest at the repair commit is printed
by `python3 docs/evidence/syzygy-fnry-10/build_spec.py --check` and pinned
in `scripts/check_spec_reconciliation.py` (`SUBEXP_SUBJECTS`). Under D10 a
review is one round and gates nothing.

Finding numbers are the raw's.

| # | Disposition |
| --- | --- |
| 1 | Repaired, tightening only. A directory that a denied-path rule denies, or one under such a directory, read as a file path, is left out and named nowhere even where it holds admitted files. Code: `deniedOrUnder` in `subsystem-partition.ts`, shared by check and the render re-screen. Tests: `subsystem-partition.test.ts`, and `screen.test.ts` under the real screen (`keys/server.pem/`, `config/.env/`). Rule `size-partition` v1 is unchanged; design D4a states the difference. |
| 2 | Repaired. A fixture whose detector matches only the leading directory `a/s`, while the screen admits `a/s/x.ts`, pins the file-level leg: `a` is not admitted. The mutant that deletes that line is in the mutation pass. |
| 3 | Repaired by advice. A draft is still checked as its own schema checks it. Under brief v39, a pre-v31 draft adds `subsystem coverage not checked: draft schema <v>` to the report's `disclosures`, with no change of outcome. Spec and `render.test.ts`. |
| 4 | Kept, and stated as a limit labelled Inferred in the spec and design D6. The render does not re-derive the partition or repeat card scope. |
| 5 | Repaired, fail closed. A directory whose path holds a C0 or C1 control character or DEL is left out and named nowhere, so no such name reaches the page. Spec, code (`CONTROL`) and test. |
| 6 | Repaired. Where the partition is Unknown, or the record is bounded, `subsystemCoverage` is the text `Unknown (<why>)`, never null, and the human report reads `subsystemCoverage: Unknown (<why>)`. Tests in `subsystem-coverage.test.ts` and `render.test.ts`. |
| 7 | Repaired. One integration case passes a carded subsystem through check and render, and its claim blocks appear on the subsystems page. With the fixture's whole-tree partition, the out-of-scope leg stays at the unit tier in `subsystem-coverage.test.ts`. |
| 8 | Adopted at the end of this lane: one `AGENT-ADOPTIONS.md` row pins the repaired commit. The lead pushes the tag after merge. |
