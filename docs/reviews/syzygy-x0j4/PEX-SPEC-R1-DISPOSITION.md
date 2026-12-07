# Disposition of review R1 — candidate specification `polaris-explanation`

- **Raw:** [`PEX-SPEC-R1-RAW.md`](PEX-SPEC-R1-RAW.md), stored unchanged
  (sha256 `45daef83534224956b67616a6a11636e3ee1c1d957e69eb97335fb1adcbef80b`).
  Verdict, copied from its line 4: `REVISE`.
- **Reviewed commit:** `09ec1444b`. The branch was rebased onto `main`
  after the review; the same tree is commit `fd7ec28bf` there, and
  `09ec1444b` is no longer on the branch.
- **Repair commit:** `dac930bfd`, the next commit on the branch.
- **One review, one repair.** No confirmation round follows (D10). The
  specification is still a candidate; this file adopts nothing.

Every repair amends text in place. `[Observed]` at the repair commit,
`python3 scripts/check_polaris_explanation_spec.py` prints 24 requirements
and 38 scenarios, as before the review.

Paths below are under `openspec/changes/polaris-explanation-rewrite/`;
"spec" is `specs/polaris-explanation/spec.md`.

| Finding | Severity | Disposition | Where |
|---|---|---|---|
| F1 | blocking | Repaired. A trust failure is a closed list of eight results on a candidate, (a) to (h), including a failed opening or journey check; it is one even when recorded and marked correctly; a correctly rendered Unknown is not one | spec, reader note "Trust failure" |
| F2 | blocking | Repaired. PEX-REQ-051 says when the loop ends and gives each of the five stop reasons a condition in one table, taken by the first row that applies; two rounds used and not ready is *plateau*; an invalid assessment of the kept candidate is *recipe defect*. *Ready* needs a valid assessment whose scope includes every stop of the primary reading route, no trust failure anywhere in the kept candidate, and no check left unrun. Fixture cases (e) to (h) added; no scenario added | spec, PEX-REQ-051, PEX-REQ-040, PEX-REQ-050 |
| F3 | blocking | Repaired. Reader notes define authored content, block, kind, framing, statement of fact and shell mark. A shell mark sits inside the block it qualifies, is identifiable as the shell's, and is left out of PEX-REQ-011's comparison, whose falsifier is now any change to authored text or shell content not identifiable as such | spec, reader notes; PEX-REQ-011, PEX-REQ-022, PEX-REQ-033, PEX-REQ-034 |
| F4 | blocking | Repaired. The capability never removes an edge. An edge drawn with no reference or a failing one is kept, marked and a trust failure. Leaving an edge out is the author's act, with a gap statement the capability only checks for its place. Two fixture candidates; the second scenario of PEX-REQ-032 is rewritten | spec, PEX-REQ-032, PEX-REQ-011 |
| F5 | should-fix | Repaired. The keep rule is ordered: trust, then coverage as a set, then dimensions with a score counting above null. The run's list of required relationships is the union of every valid assessment's list and is Unknown until one exists | spec, PEX-REQ-051; reader note "Required relationship" |
| F6 | should-fix | Repaired. All four referenced kinds are Inferred in the doctrine's sense and none is labelled Observed; *observed* joins the wording sweep. An inference carries a reference to what it rests on, or is Unknown. The authorship statement names the recipe identity and the provider | spec, reader note "Doctrine labels"; PEX-REQ-033, PEX-REQ-022 |
| F7 | should-fix | Repaired. PEX-REQ-030 is the structural check and its third-fixture falsifier is gone. A disagreement is a marked pair; one side missing is a failed check. PEX-REQ-001's "nothing derived" is narrowed to content; paraphrase is U-7 and the matrix row is N/A with that reason | spec, PEX-REQ-030, PEX-REQ-033, PEX-REQ-001, U-2, U-7; `CONTRACT-COVERAGE.md`, RFC6-27 |
| F8 | should-fix | Repaired. Publication admits only a closed list in the recipe and refuses anything else; a harmless unlisted element joins the fixture. The scenario now speaks of a resource to be loaded, so an external link is PEX-REQ-021's | spec, PEX-REQ-010 |
| F9 | should-fix | Repaired. The policy is the one declared under SEC-5; its identity is in every run record and the checker compares it with the declared file's digest. A match in generated content is redacted in place with a marker. Which declared file is used is U-8 | spec, PEX-REQ-002, PEX-REQ-001, U-8 |
| F10 | should-fix | Repaired in part. PEX-REQ-003 no longer states the read as a fact; O-5 reads "wherever one occurs"; PEX-REQ-004 is triggered by the run's recorded configuration, grants no read and says doctrine and the owner decide; PEX-REQ-001 says whose reads it binds. **Declined:** a requirement that a run start an author session only when its record cites the owner's answer. The team lead's instruction for this repair was to presuppose neither answer and to keep the hold in `tasks.md` (1.4), which now holds back a real author session on a subject that is not public | spec, PEX-REQ-001, PEX-REQ-003, PEX-REQ-004, O-5, Q-1; `tasks.md` 1.4 |
| F11 | should-fix | Repaired. Every Part A row is covered or N/A with a reason; the check script fails on any other. Covered by one phrase each: the seven content classes and the composite rule, the three redaction classes, the `excluded-content` reason, no combined usage figure, the session attempt on a send record, the declared providers shown in the site, the classification policy's identity, and the provider-withdrawal sentence. Nine rows are N/A with a reason and were not read by R1. The five phase rules are listed as discharged by the matrix | `CONTRACT-COVERAGE.md`; spec, PEX-REQ-001, PEX-REQ-003, PEX-REQ-020, PEX-REQ-052 |
| F12 | should-fix | Repaired. NG-11 states the capability is kernel-free; the head banner says it is not the intent surface of RFC 0007; Q-3 names PEX-REQ-033 and says what reopens the family | spec, head banner, NG-11, Q-3 |
| F13 | should-fix | Repaired. A location is a line range; quotation equality allows whitespace runs only; the elision mark is named; the work kind cites only records in the admitted set; the machine-readable form and a figure are defined | spec, reader notes; PEX-REQ-020, PEX-REQ-033, PEX-REQ-012 |
| F14 | should-fix | Repaired. The budget has a unit; a step starts only if its recorded ceiling fits; unreported usage is charged at the ceiling; an overrun ends the run *budget exhausted* and is recorded | spec, PEX-REQ-050 |
| F15 | should-fix | Repaired. The ceiling covers requirements and scenarios; a retired requirement keeps its heading with `(retired)` and is not counted; the script knows the marker and a selftest mutation covers it; task 5.3 says O-32 and O-33 can only arrive by amendment in place | spec, reader note "The ceiling"; `scripts/check_polaris_explanation_spec.py`; `tasks.md` 5.3 |
| F16 | should-fix | Repaired. Branches and limits follow the journey; the recipe holds the coach's fixed reader tasks; this version reads declared intent from the admitted set only (NG-12), a decision for the adoption row, and O-33 is out of scope; NG-3 names what it does not exclude | spec, PEX-REQ-031, reader note "Candidate, lineage, recipe", NG-1, NG-3, NG-12; `CAPABILITY-COVERAGE.md` |
| F17 | note | Agreed in part. `tasks.md` 0.7 asks the adoption row to say the bounds are an agent's design choice. **Declined:** citing CC-VIZ-1 and CC-VIZ-4. Read at the repair commit, both bind map encodings and the non-3D paths of a 3D scene, which this capability does not have (NG-4) | `tasks.md` 0.7 |
| F18 | note | Repaired. PEX-REQ-051 carries SHALL | spec, PEX-REQ-051 |
| F19 | note | Repaired, all six: provider and model per attempt; the not-applicable rule limited to the run's own assessments; PEX-REQ-004 tied to recorded configuration; a planted match in coach output; a computed-style test for focus; the note on a check mark beside the first mark on each page | spec, PEX-REQ-052, PEX-REQ-040, PEX-REQ-004, PEX-REQ-002, PEX-REQ-013, PEX-REQ-022 |
| F20 | note | Agreed. The markup conventions are part of the recipe, kept in one named place and counted there | spec, reader note "Candidate, lineage, recipe" |
| F21 | note | Repaired. RFC1-3 and RFC1-22 have Part A rows, the second flagged for the adopting agent; RFC2-11 and RFC8-30 point to the requirements with the same behavior | `CONTRACT-COVERAGE.md`; spec, PEX-REQ-005, PEX-REQ-033 warrants |

## What the adopting agent should still read

- `[Observed]` Nine N/A rows of Part A were written after the review: one
  each under RFC1-3, RFC1-22, RFC3-8, RFC5-11, RFC5-13, RFC5-15 and
  RFC6-27, and two under RFC5-25. The adoption row adopts them with the
  rest.
- Q-1 is the owner's and is open. No requirement depends on the answer.
- The stop-reason table and the ordered keep rule are the author's design,
  written to the review's outline; no reader has checked them since.
