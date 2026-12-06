# Review: syzygy-3efd.53 newcomer depth spec (REQ-035 2.98)
Verdict: REVISE
Reviewed commit: 306a438ac75112e57a9308ab3257fa4918a4a563
Reviewer: fresh-context general-purpose agent, 2026-12-06

Subject: `openspec/changes/dossier-newcomer-depth/proposed/polaris-generation/spec.md`, sha256 `bbe61e988ba8c2ccf24a81692a443cf818df16921a1a0413de3eba399a71fff6`. I re-derived it with `sha256sum` at the reviewed commit, and it matches. [Observed]

Paths below are relative to `openspec/changes/dossier-newcomer-depth/` unless they are given in full. `spec.md` means `proposed/polaris-generation/spec.md`. Line 37 is the 2.98 paragraph.

## What I checked, and what I found

- **Mechanical rebuild (check 5).** There is no build script. I diffed the subject against the predecessor, `openspec/changes/dossier-newcomer-probe/proposed/polaris-generation/spec.md` (sha256 `95beea61…594c`, the A-399 subject), with Python difflib. Four things differ:
  - the title line;
  - one paragraph inserted after the 2.82 paragraph;
  - three scenarios appended after the last 2.82 scenario;
  - one Case line appended after the 2.82 Case.

  No inherited byte changed. `REQUIREMENTS.diff` carries the same added lines. Its hunk offsets are one line later, and its last hunk shows the Case as `-blank +case +blank` instead of a pure insertion. The two diffs are equivalent. [Observed]
- **A-384 (check 4).** The A-384 `design.md` on origin/main does not remove the reading depths or the newcomer probe. The `keep` disposition for syzygy-3efd.53 is real, but it sits elsewhere (see finding 6). [Observed]
- **Goldens (check 6).** The rendered text of the probe line while nothing counts comes from `newcomerStatusItem` in `packages/polaris-dossier/src/newcomer-probe.ts:241-242`. That text does not name the packet digest. So a `/2` packet alone does not move a no-probe golden. The one exception is finding 2. [Observed: code read; tests not run]
- **Egress (check 3).** The packet adds two things:
  - copies that are byte-subsets of packet pages already in the packet;
  - fixed criteria text.

  No new class of content reaches a reader session, and no new provider call is specified. This change runs no session. Nothing here widens egress, and nothing is owner-class. [Inferred from the clause text and `newcomer-probe.ts`]
- **Check runs (check 7).**
  - `python3 scripts/check_spec_reconciliation.py --check` exits 1: 7 of 8 predicates pass without FAIL. R5 fails (finding 1). R6 warns twice; those warnings predate this change (syzygy-2g0d pins). [Observed]
  - `python3 scripts/check_governance.py` exits 0: 22 OK, 17 WARN, 0 FAIL out of 39 checks. [Observed]

## Findings

1. **Blocking.** `openspec/README.md` (no line; the row is absent). The reconciliation check fails R5 at the reviewed commit: "`openspec/README.md`: 0 rows for tracked change `dossier-newcomer-depth`, expected 1". The brief requires this check. (Its predecessor's spec commit, 7d0a55ae2, also added no README row.) **Repair:** add the one not-yet-adopted index row for `dossier-newcomer-depth`, with no "Agent adoption" cell until the A-row exists, then re-run `--check`. [Observed]

2. **Blocking (fail-closed).** `spec.md:37`, the sentences on the depth wrapper. A wrapper whose depth is not 1, 2 or 3 is left unspecified, and so is a `class="depth"` div with no `data-depth`. Either case could keep deeper content in a shorter copy. A shorter-read answer would then count against bytes that read does not show: a false "answered at 30 seconds". The brief asks that a missing depth never pass. Only unclosed and stray-close wrappers are refused. **Repair:** add a sentence of this form: "A depth wrapper whose `data-depth` is absent or is not 1, 2 or 3 SHALL leave the packet unbuilt, with why, at `review-packet`, `review-check` and render alike." Add that wrapper to the Case's controlled render files and to its falsifier list. [Observed: clause text; Inferred: consequence]

3. **Note.** `spec.md:37` says "While no newcomer answers count, the region, review-page and machine-view lines SHALL be those of version 2.82, unchanged". The same paragraph adds a new way for the packet to stay unbuilt: an unclosed or stray-close wrapper "at render". Today render turns an unbuilt packet into "none counts (the newcomer packet is not built: <reason>)" (`packages/polaris-dossier/src/render.ts:373`, `newcomer-probe.ts:242`). So that case renders a reason 2.82 never rendered, while no answers count. Read literally, the two sentences conflict. **Repair:** add the exception "except that the why of an unbuilt packet may name the depth wrapper". [Observed]

4. **Note.** `spec.md:37` says "A page whose deeper depth wrapper does not close, or that closes an element it never opened". The clause is ambiguous in two ways:
   - "an element" may mean any element, or a `div`. `design.md` D3 says the check is a token walk over `div` tags only. HTML allows some end tags without a matching start tag, such as a stray `</p>`, and those would refuse a well-formed page if "an element" means any element.
   - "deeper" is relative to a read, so it is unclear whether an unclosed depth-1 wrapper is refused.

   **Repair:** say "a page in which any depth wrapper does not close, or in which a `div` end tag closes no open `div`". [Observed]

5. **Note.** `spec.md:37` and `spec.md:311-316`: "the name of its read" has no literal. 2.65 names the depths "depth 1, read in 30 seconds; depth 2, read in 5 minutes; and depth 3, everything". The 2.98 text uses three wordings for the reads: "30-second", "5-minute" and "everything". The packet `/2` field values, and how each copy is keyed (packet page path plus read), are left to the test literals. Two conforming implementations could emit different packet bytes, and so different digests. **Repair:** state the field values and the copy key literally, for example `depth: 1|2|3` and `read: "30 seconds"|"5 minutes"|"everything"`, with each copy keyed by its packet page path and depth. [Observed]

6. **Note.** `design.md:7` cites A-384 `openspec/changes/polaris-lean-rescope/design.md`, "Page families and component disposition", for "its backlog disposition for syzygy-3efd.53 is 'keep'". That section (origin/main, `design.md:99-125`) lists page families and components, not beads, and does not name syzygy-3efd.53. The `keep` disposition is in `docs/evidence/syzygy-jcgd-10/dispositions-2026-12-03.json:187-193` (`"disposition": "keep"`, adoption A-384). **Repair:** cite that evidence file and its line. [Observed]

7. **Note.** `spec.md:37` sets the per-question read items on the review page and the machine view. The clause "each per-question item … SHALL name its question's read" comes after a semicolon inside the "Where newcomer answers count" sentence. The next sentence ("While no newcomer answers count … unchanged") settles the meaning, but only by inference. **Repair:** begin the clause with "where answers count," as well. [Observed]

8. **Note.** `spec.md:37`. The packet now carries up to two extra copies of every page that has deeper parts. No packet byte bound is stated, and `newcomer-probe.ts` has none. This does not widen egress, because the copies are subsets of pages already sent. A reader session's context cost, however, can roughly triple without any spec sentence saying so. **Repair (optional):** state it in `design.md` D3, or bound it. [Inferred]

9. **Note.** `design.md` D4 says, and I take this from the design without confirming it, that today no section sits inside a depth wrapper. If so, the one Observed check, a citation on its read's copy, cannot fire on current renders. The packet can still hand a 30-second reader a copy whose cited section is present but whose deeper paragraphs are gone. The spec labels "answered from its own read" Inferred, which is honest. **Repair (optional):** state in the spec that the check is section-granular. [Inferred]

## Testability against the brief's check 1

- **Depths per question.** Literal, at line 37 and scenario 311. [Observed]
- **Packet format.** The literal `polaris-dossier-newcomer-packet/2` is given. The field values are not (finding 5). [Observed]
- **Copies.** The rule is literal: the wrapper is removed with everything inside it, and a page with no deeper part has no copy. The rule for unbalanced wrappers is ambiguous, and an unknown depth is open (findings 2 and 4). [Observed]
- **Citation-on-copy.** Literal. Scenario: a 30-second question cites a section absent from the 30-second copy, `citationsResolve` is false, and the answers are not counted. [Observed]
- **Counts per read.** Literal order, with "answered out of set" in each read. The scenario gives 3 of 4, 2 of 2 and 1 of 1, which matches the frozen 4/2/1 split. The exact wording of the line is left to test literals. [Observed]
- **Grades.** Unknown with `not-graded` throughout. The probe stays advice, and readiness is unchanged. [Observed]

CC-SPEC-2: the warrants in GOVERNING-DEPENDENCIES are unchanged in kind. REQ-polaris-generation-034 is already a parent, and R7 passes. CC-SPEC-4: the new Case names its case, oracle and falsifier under the "lifecycle transition" form. CC-SPEC-5: the Inferred reader-discipline claim is explicit. [Observed]

## Not verified

- I ran no unit or golden test (`npm run check` / `check:all`). "Goldens don't move" rests on reading `newcomer-probe.ts` and `render.ts`, not on running the golden digests. There is no implementation at this commit to run against, so the claim describes the future implementation.
- I did not identify which REQ-034 version is effective on main, nor confirm that the 2.65 depth paragraph survives in it word for word. 25 later `proposed/polaris-generation/spec.md` files carry "From version 2.65" and "promoted to depth 1"; 15 that mention REQ-034 do not.
- I did not re-run `scripts/build_polaris_dependency_unions.py`; I relied on R7 OK.
- I did not read `contracts/candidates/HOW-TO-AUTHOR-A-SYZYGY-SPEC.md` in full. I checked the CC-SPEC and CC-IMPACT clauses by title from `DIRECTIVE-REGISTER.md`, and did not read each clause body.
- I read the selftest additions to `scripts/check_spec_reconciliation.py` and `scripts/count_polaris_effective_scenarios.py` but did not run them with `--selftest`.
- I did not check whether the R6 warnings or the 17 governance WARNs differ from origin/main.
