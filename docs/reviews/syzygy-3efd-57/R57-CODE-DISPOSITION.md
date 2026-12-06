# R57-CODE disposition: live scorecard tooling (syzygy-3efd.57)

[Observed] The raw review is `R57-CODE-REVIEW-RAW.md` in this directory, kept byte-identical (SHA-256
`20de3bceaf03721378818a53f229723540362f28e16a3b794a16517fa27a62dd`). Its verdict is `REVISE` (line 2), over commit
`013efe9acb0d204b27a78c7330f47ec97fe92e46` (line 3). It has two blocking findings and eight notes. Each was repaired in commit `0aead85c`
unless another commit is named below. The coordinator's rulings of 2026-12-06 chose the form of the repair. A review is one round and
gates nothing, so no confirmation round follows.

| Finding | Repair |
|---|---|
| 1, blocking: the private-directory refusal applied to records only | `guardedPath` in `live-scorecard-read.ts` stands before every open: questions, records and grades. Tests refuse questions and grades inside `run-x.agents` and grades inside `run-y.sessions`. |
| 2, blocking: the check was lexical, so a directory link or a `..` after a link escaped it | Any `..` segment is refused. The directory is resolved with `realpathSync` and checked again. The leaf is opened under that real directory with O_NOFOLLOW. Tests cover a directory link into `run-x.agents`, the `d4/l/../` case and plain `..` in a record, a grade and the questions path. A path through a private directory that does not exist is refused as written (`dc829621`). |
| 3, note: runs at another pin were pooled into the shares | Such runs are listed in `otherPin` and counted as `otherPinRuns` per entry and for the corpus. They are left out of every share and every tally. |
| 4, note: a shape key was echoed | Every questions fault names its position (`shapes key 5 is not a slug`). Every read refusal is a fixed reason. Run refusals name record or grade positions only. A test checks that no refusal prints a path. |
| 5, note: no test covered the link, UTF-8 and size refusals; M5 and M6 survived | Scratch-tree tests cover a leaf link (`not-a-regular-file`), non-UTF-8 bytes (`not-strict-utf8`), an over-bound file (`over-byte-bound`) and malformed JSON. The reviewer's M5 and M6 are rounds 3 and 4's R04 and R05, both killed. The M6 trace is in `docs/evidence/syzygy-3efd-57/mutation-2026-12-06.json`. |
| 6, note: counts stood beside an Unknown share | An entry, kind or corpus row whose share is Unknown carries no question or mark count. |
| 7, note: the question file and these questions did not name each other | `question-file.ts` now says it is the one place for the questions that reach authoring, reader and comparison roles. It names this grader-only instrument and says why the two are separate. The questions file's `status` and the module doc name `question-file.ts`. A test checks both directions. |
| 8, note: `--check` promised question counts it did not print | It prints `questionsPerShape`. |
| 9, note: grades for unscored runs were unused without a trace | `gradesUnused` gives their count and run ids. |
| 10, note: a future record format refused the whole score | A record of an unread format with a readable run id is listed in `notScored` as `record-format-not-read`. |

[Observed] The repair changed the questions file, so its SHA-256 is now
`c48232561be257f564a7821c8b94ab4a77132f50e86c502815f2fa9f18bf6b95`. The fixture grades were rewritten to name it. No real grade existed,
so no series is broken.
