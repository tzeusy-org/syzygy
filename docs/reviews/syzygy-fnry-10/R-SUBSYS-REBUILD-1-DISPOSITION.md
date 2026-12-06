# Disposition: R-SUBSYS-REBUILD-1 (syzygy-fnry.10 rebuilt as 2.100 over page chrome 2.99)

Raw: `R-SUBSYS-REBUILD-1-RAW.md` in this directory, retained verbatim
(CC-REV-6). The raw's verdict, copied from its line 2: `Verdict: CONFIRM`.
It reviewed commit `ee73aede997625473a820b9ecdefa6cf8516398a`, spec sha256
`73fc44f966344117fe6b1db31cbd887d5a9315b549c139eeacec9ae2f297ea9c`.

The repairs below change code, tests and the proof script only. The spec's
bytes are unchanged, so the spec digest the review confirmed is the digest
pinned in `scripts/check_spec_reconciliation.py` (`SUBEXP_SUBJECTS`) and
asserted by `docs/evidence/syzygy-fnry-10/rebuild_proof.py`. Under D10 a
review is one round and gates nothing.

Finding numbers are the raw's. Every note is a `note`; none is blocking.

| # | Disposition |
| --- | --- |
| 1 | No change to the claim. The proof now reads page chrome's REQ-034 from the adopted tag `polaris-dossier-page-chrome-v2.99` through `git show`, never from the working tree, and asserts the rebuilt spec's digest (`REBUILT_SHA`, the digest above). `--selftest` gains a sixth negative control, a rebuilt spec of another digest; all six are refused and the positive case holds. |
| 2 | No action; the reviewer's independent comparison agrees with the proof. |
| 3 | Recorded, not repaired here. "Persistent navigation" is never defined against the two navigation elements, and the positions of `atlas/index.html` and `reference/coverage.html` in the navigation are fixed by the code's `referenceLinks` order rather than by a sentence of page chrome. Both gaps are in page chrome 2.99 as adopted (A-413) and predate this branch; closing them is a change to page chrome's text, outside this change. The new clause anchors to those positions without depending on how they are worded. |
| 4 | Repaired. The render test's v31 block (`packages/polaris-dossier/src/render.test.ts`) now asserts that `contents.html` is absent, that `glossary.html` carries the coverage-then-subsystems adjacency in both navigation elements (two occurrences), and that the subsystems page itself, one directory down, carries it twice with the relative hrefs and `aria-current="page"`. `dossier-subsystems.test.ts` asserts the two occurrences on `find-by-task.html`. |
| 5 | No action; the provider golden and its JSON are unchanged by these repairs too. |
| 6 | No action. |
| 7 | Repaired. [Observed] At the reviewed bytes the link could not dangle: `dossier-site.ts:1468` already defined the partition only where size coverage was defined, so the second test at `:2009` was redundant rather than divergent. The two are now one condition: `subsystemPages` is defined only with size coverage, the partition and the cards, and carries the revision the page needs, and both the navigation item and the page are decided by it alone. A new test renders a partition and cards with no size and coverage page and asserts no `atlas/subsystems.html`, no page naming it and no `subsystemPartition` member. Rule 6: the mutant that links whenever the local input holds a partition fails that test (1 of 11 failed), and the file was restored. |
