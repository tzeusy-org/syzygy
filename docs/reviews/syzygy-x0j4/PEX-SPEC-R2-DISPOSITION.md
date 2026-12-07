# Disposition of review R2 — specification `polaris-explanation` 0.2.0

- **Raw:** [`PEX-SPEC-R2-RAW.md`](PEX-SPEC-R2-RAW.md), stored unchanged
  (sha256 `86aa78ab99b4874d7733e869795bd3356db688cab2e689d1c2690c7e1304978d`).
  Verdict, copied from its line 4: `REVISE`. Its line 25 counts 5
  blocking, 11 should-fix and 4 notes.
- **Reviewed commit:** `763555677`.
- **Repair commit:** the commit that adds this file, the next on the
  branch `agent/polaris-explanation-spec` after `520b0b50d`.
- **Beside it:** commit `520b0b50d`, made by the lead session after the
  review and before the repair, brings topology page 03 up to date. It
  answers part of F11 and is not part of the repair commit.
- **One review, one repair.** No confirmation round follows (D10). This
  file adopts nothing; the adoption is row A-443, which the lead session
  writes.

`[Observed]` At the repair commit,
`python3 scripts/check_polaris_explanation_spec.py` prints 24
requirements and 39 scenarios, as at the reviewed commit; Part A has 51
rows, 45 covered and 6 not applicable; 34 obligations, 31 covered and 3
out of scope. A second count by Python `re` over the specification
agrees on 24 and 39. No requirement is added, retired or renumbered.
Requirements amended in place: PEX-REQ-001, 003, 004, 005, 013, 032,
042, 050, 051 and 052; warrants only: PEX-REQ-002 and 020.

Paths below are under `openspec/changes/polaris-explanation-rewrite/`;
"spec" is `specs/polaris-explanation/spec.md`. The decisions marked
"lead" were made by the lead session as agent adoptions and are recorded
here as received.

| Finding | Severity | Disposition | Where |
|---|---|---|---|
| F1 | blocking | Repaired in the files; the row is the lead's. Every page now says "0.2.0, adopted by agent adoption A-443" with the tag `polaris-explanation-v0.2.0`: the spec header, `tasks.md`, both coverage banners, `FUNNEL-SUMMARY.md`. The header says 0.2.0 is the first adopted version, which is the sentence on the number. **Declined as written:** the review asked for a new row that supersedes A-443. Lead: A-443 has not reached `main`, so it is rewritten for 0.2.0, not superseded, and the lead writes it and creates the tag after this commit. This commit does not touch `AGENT-ADOPTIONS.md`, so until that row lands the pages run ahead of it | spec header; `tasks.md` head; `CAPABILITY-COVERAGE.md`, `CONTRACT-COVERAGE.md` banners; `FUNNEL-SUMMARY.md` "Baseline" |
| F2 | blocking | Repaired by the lead's design, which is the review's form (a) made general. The carve-out for a subject that is not public is gone from all four places. In 0.2.0 every session, author and coach alike, reads a working directory that holds only the admitted set; no input of the command gives a session the unscreened clone, for any subject, so Q-1 does not arise for a builder. PEX-REQ-003 states the working directory and records the hand-over as a send; PEX-REQ-004 stays the conditional it was and says its configured fixtures use a stand-in author. The proposal's sentence is rewritten, with the withdrawn wording quoted and dated beside it | spec PEX-REQ-001, 003, 004, U-7, Q-1 row; `design.md` "The sessions", "Open, and whose it is"; `tasks.md` 0.6, 1.4; `proposal.md` last list item; `FUNNEL-SUMMARY.md` Gate 2 and "Open questions" |
| F3 | blocking | Repaired (lead). "Achieved" is three conditions: (A) the conformance suite passes for all 24 on fixtures, every falsifier exercised by a mutation, PEX-REQ-053 on a fixture with two commits; (B) one real run on the reference subject ends with exactly one stop reason, any of the five, a published site and a complete record, and the checker finds no falsifier on it; (C) both retained as evidence. The three contradictions are answered: B does not need every requirement exercised and lists each as *no falsifier observed* or *not exercised*; a run that publishes nothing does not meet B and is tried again; PEX-REQ-053 needs no real session. The review's named minimum set was not adopted: A is where a requirement passes | `tasks.md` "What 0.2.0 achieved means" |
| F4 | blocking | Repaired (lead: design and tasks, not requirements). `design.md` gains "The command" (inputs, exit, no clone-access input), "The recipe" (author, repair and coach instructions, the five fixed reader tasks, the markup conventions in one named place, constructs, profile version, settings) and "The sessions" (the agent tool, the working directory, the tools a session has and lacks, what each returns, where usage is read, what a stalled or expired session does, stand-in mode). `tasks.md` gains 1.15 to 1.18, 2.6 and 2.7. `[Inferred]` The tool's exact options are not verified; task 1.18 confirms them | `design.md`; `tasks.md` |
| F5 | blocking | Repaired. (a) The loop also ends when the kept candidate has no valid assessment, and the diagram has that exit. (b) A new first step: a later candidate with no valid assessment is not kept, so a missing assessment cannot win on trust. (c) Trust is compared by the number of failures in each class, and the reader note says no identity links failures across candidates. Fixture (i) and two falsifiers added; the scenario count is unchanged | spec PEX-REQ-051, reader note "Trust failure"; `design.md` "A run's states" |
| F6 | should-fix | Repaired, all five. The detection rule is stated on the resolved real path; the fixture has six refused starts, the git directory, a path not yet existing and a symbolic link among them; every file the capability's processes create is under the output directory, which must be absent or empty; the falsifiers are bounded to the checked area and a session tool's own state is named as not the run's output; a refused start is not a run and sits outside *Prepare*. The reader note on observation points names the further points a requirement's own line may add. The existing scenario was widened, not a new one added | spec PEX-REQ-005, reader notes "Output directory", "Run, subject, pin", "Checker and observation points" |
| F7 | should-fix | Repaired, and further than asked. Write reach: PEX-REQ-052 says no session can write the run record, the manifest or the site, with a stand-in author that tries. Integrity: the review asked for an Unknown; lead asked for a covering limb or a reviewed N/A. PEX-REQ-052 now has the record hold the digest of every published file and the command print the closed record's digest. What that does not give (nothing signs it) is U-9. The row is split in two, both covered | spec PEX-REQ-052, U-9; `CONTRACT-COVERAGE.md` RFC5-25 |
| F8 | should-fix | Repaired. RFC5-15's choke point is covered by PEX-REQ-003: no send and no session attempt without its record; AC-7 and the design guard carry the structural part. RFC6-27's derived-content limb is covered by PEX-REQ-001 and 003, since a session reads only a working directory with no excluded content; U-7 is restated as a residual of a configuration this version does not define | `CONTRACT-COVERAGE.md`; spec PEX-REQ-003, U-7 |
| F9 | should-fix | Repaired. `design.md` states the VIS-6 reading and why an explanation is read as neither authored governance content nor a fact Syzygy holds, labelled Inferred and open to the owner; VIS-6 is in the Gate 2 table; Q-2 is marked as the agents' reading | `design.md` "Where an explanation is kept"; `FUNNEL-SUMMARY.md` Gate 2; spec questions section |
| F10 | should-fix | Repaired (lead). The reference subject is `psf/requests` at `76dfda3dbbe33933fa68700320ad889a3b97aa6a` everywhere it is named, and the evidence record names the baseline's usage beside the run's as an observation. `[Observed]` The baseline directory is on the branch `agent/polaris-explanation-evaluation`, not in this tree, and `tasks.md` says so. **Declined:** keeping `v2.32.5` as the second commit for PEX-REQ-053; lead decided a fixture with two commits | `tasks.md` "What 0.2.0 achieved means"; `FUNNEL-SUMMARY.md` Gate 1 |
| F11 | should-fix | Repaired. Item 1: `main.ts` becomes a dispatcher, named as the one module that may know both. Items 2 and 3: commit `520b0b50d` rewrote the topology section to place this capability and to say the dossier placement is archived; `tasks.md` 0.10 cites it, and `design.md` and the funnel no longer call the page stale | `design.md` "Where it lives"; `tasks.md` 0.10, 1.0; `FUNNEL-SUMMARY.md` Gate 3 |
| F12 | should-fix | Repaired by the second option. Authored markup can break either property, so PEX-REQ-013 records a failed load or stop, and trust-failure class (i) is a failed offline or keyboard check | spec PEX-REQ-013, reader note "Trust failure" |
| F13 | should-fix | Repaired, all three. A third disposition, Unknown with the reason *not assessed for this candidate*, which is not drawn; an interrupted run's record reads as incomplete and holds no stop reason; an assessment's list is the coach's, the capability's check results travel beside it, and an omission does not invalidate | spec PEX-REQ-032, 042, 051, 052, reader note "Run, subject, pin" |
| F14 | should-fix | Repaired, both. The profile scores the no-declared-purpose opening followed by a marked inference on the same anchors. A figure is in the inspected scope by its markup and text equivalent; captures limit only what the visual score rests on; a candidate has one assessment | `docs/polaris-explanation/DESIGN-PROFILE.md` dimensions 1 and 5; `design.md` "The sessions" |
| F15 | should-fix | Repaired, all six. AC-3 follows the requirement's own Observable line; AC-8 forbids real secrets and allows marked synthetic ones; the allow-list test is per refusal class the record names; the CC-SEC-1 citation is dropped; PEX-REQ-013's test is placed in the e2e tier; the head says task numbers are not an order and 1.0 comes first | `tasks.md` |
| F16 | should-fix | Repaired, all twelve. 1, 2, 3, 5, 6, 10, 11 in `design.md` ("The command", "The sessions", the output directory's layout); 2 and 3 also in PEX-REQ-001 and the "Output directory" note; 4 in PEX-REQ-003 (the declaration is read before every send and a withdrawal recorded with its instant); 5 and 6 as reader-note definitions of escalation, session attempt and step; 7 and 6's retry rule in PEX-REQ-050; 8 in U-8; 9 as the reader note "Fixed forms and required sentences"; 12 in PEX-REQ-051 | spec; `design.md` |
| F17 | note | Repaired. RFC1-3 is in PEX-REQ-003's warrant, RFC5-25 in PEX-REQ-002's and RFC6-27 in PEX-REQ-020's; the dependency union is regenerated | spec; `GOVERNING-DEPENDENCIES.md` |
| F18 | note | Repaired. The proposal says a task names a recovered piece; `design.md` is headed "Decided" and says "per run"; both coverage banners date what review read which rows. **Not touched:** the proposal's head still calls itself a candidate direction; no finding named it and it is the lead's page | `proposal.md`; `design.md`; coverage banners |
| F19 | note | Taken. The addition asked for under RFC1-22 is in U-3: no check compares a block's kind with what its cited source is. The gate table's "in part" entries are answered by F2, F3, F9 and F15 | spec U-3 |
| F20 | note | No change needed. The counts are re-derived above | — |

## The nine N/A rows

Six upheld by the review stand as N/A: RFC1-3 (consent), RFC1-22, RFC3-8,
RFC5-11, RFC5-13, and RFC5-25 (credential or session identity and
exposure mode). Three not upheld are now four covered rows: RFC5-15
(choke point), RFC5-25 (write reach; integrity), RFC6-27 (derived
content). `[Observed]` No review has read those four rows or the
requirement limbs they cite.

## What this repair wrote that no review has read

The limbs added to PEX-REQ-003, 005, 013, 032, 042, 050, 051 and 052;
`design.md` "The command", "The recipe", "The sessions" and the VIS-6
reading; the definition of "achieved". `[Unknown]` Whether the agent
tool can be confined as "The sessions" says; task 1.18 settles it.
