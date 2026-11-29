# Review: syzygy-3efd.63 state figures spec (REQ-034 2.67)
Verdict: REVISE
Reviewed commit: f28b1c4467383ecc59857ff314d9b17dcb375ff6
Reviewer: fresh-context general-purpose agent, 2026-11-29

Subject bytes: `openspec/changes/dossier-state-figures/proposed/polaris-generation/spec.md`, sha256 `0c0f6a5e744f166221d7bd794dfa5efbd8b17e350e4e0529e5c3fda1de3d4f46` [Observed, sha256sum in a detached worktree at the reviewed commit]. The code it must fit was read on `origin/main` at `5e9cc5672`. Spec line numbers below are lines of that file. "S" stands for that path.

## What was checked, and with what result

- [Observed] Additions only. A `difflib` line diff of the predecessor (2.66, sha256 `f4f5a281…4251`, matching the delta's stated digest) against S gives four opcodes: two one-line replaces, which are the title (line 1) and the preamble (line 3); 16 lines inserted after predecessor line 412 (new 413–428); and 54 lines inserted after predecessor line 2837 (new 2853–2906). That is 70 lines inserted, with 0 amended and 0 removed in the requirement, matching the delta's "2831 … 0 … 0 … 70".
  - Scenario headings: 409 in the predecessor, 418 in S.
  - Inserted lines with non-ASCII characters other than `→` and `…`: 0.
  - `GOVERNING-DEPENDENCIES.json` is byte-identical to 2.66's (`cmp`).
- [Observed] The scripts reproduce.
  - `state_figure_build_spec.py . <scratch>` printed `ok 2837 2907 26052`, and `cmp` against S was equal.
  - `state_figure_delta.py .` printed `changed 0 kept 2831 scenarios 9`, and `git status --porcelain` was empty afterwards, so the regenerated SEMANTIC-DELTA.md is byte-identical.
- [Observed] Census, by two methods.
  - `count_polaris_effective_scenarios.py` printed `TOTAL: 39 requirements, 748 scenarios` and `PROJECT-STATUS.md asserts: 39 requirements, 748 scenarios`.
  - Independently: `origin/main` PROJECT-STATUS states 739; my own heading count for REQ-034 is 409 → 418; and 739 − 409 + 418 = 748.
- [Observed] The identifiers are free on every origin ref. The sweep covered all 486 `refs/remotes/origin/*` refs, `HEAD` excluded, minus the subject branch, for these patterns:
  - over `openspec/`, `packages/` and `AGENT-ADOPTIONS.md`: `Candidate version 2\.67`, `polaris-dossier-local-draft-v23`, `polaris-dossier-brief-v31` and `\| A-362 `;
  - over `apps/` and `scripts/`: `polaris-dossier-local-draft-v23` and `brief-v31`;
  - over `openspec/` and `AGENT-ADOPTIONS.md`: `version 2\.67\b` and `v2\.67\b`.

  Every sweep returned 0 hits; the subject branch itself hits, as a control. `git ls-remote --tags origin 'polaris-dossier-state*'` returned nothing. The last row on `origin/main` is `A-360`.
- [Observed] The batteries, run in the worktree:
  - `check_spec_reconciliation.py --check`: "7 of 7 predicates without FAIL; PASS".
  - `check_governance.py`: "22 OK, 17 WARN, 0 FAIL (39 checks)", with no output line naming `state-figures`, `3efd-63` or `A-362`.
  - `check_docs_review_campaign_partition.py --check`: "partition PASS: denominator=1118; … unmatched=0".
- [Observed] Literal coordinates, recomputed from the stated rules at S:420.
  - Scenario 1: boxes at y = 24, 128 and 232. t1 and t4 are steps, from 80 to 128 and from 184 to 232, with badges at (112, 104) and (112, 208). t2 takes lane 0 at x = 224, leaving at 148 and entering at 164, badge (224, 156). t3 takes lane 1 at x = 244, from 148 to 60, badge (244, 104). K = 264, key badges at x = 273 and y = 34, 74, 114 and 154. W = 474, and H = max(312, 200) = 312. Every literal matches.
  - Scenario 4: u2 is a skip and u3 a second a→b, so both take lanes; u4 d→a is a back edge; u1 and u5 are steps. L = 3, K = 284, W = 494, H = max(416, 240) = 416. u4's badge is at (264, (356 + 60) / 2 = 208). Every literal matches.
  - Tally: 3 + 4 = 7 inferred. Correct.
- [Observed] W at the limits. At most 11 steps exist (n − 1), so with 30 transitions 19 ≤ L ≤ 30, and L can reach 30 (for example 30 self-loops on 2 states, every state used). W runs from 434 to 1034, and H is at most 1248. The 1440 claim checks out: 434 + 20·26 = 954 ≤ 966 and 434 + 20·27 = 974 > 966, so "L at most 26" is exact. The column widths 966 and 261 agree with S:42 and S:76. No two state widths 434 + 20L equal a sequence width (408, 592, 776, 960) or a containment width (224 plus those).

## Findings

1. **Blocking.** S:422, the sentence beginning "The rules that display one of the two forms, and the stepper's other rules, SHALL be carried by a page on which a produced state figure renders…".
   - Problem: on main the container query is enumerated per width, not generic.
     - `FIGURE_KINDS_CSS` emits one `@container (width < Wpx){.figure-forms[data-figure-width="W"]…}` rule per entry of `tokens.figureFormWidths = [408, 592, 776, 960]` (`apps/three-surface-poc/src/polaris-generation/dossier-site.ts:1909`, `dossier-style-tokens.ts:204`).
     - The containment has its own list for exactly this reason (`containmentFormWidths`, `CONTAINMENT_QUERY_CSS`, dossier-site.ts:1925).
     - For any W outside the list, no rule exists, so the drawing stays displayed and the stepper stays `display:none` at 390 px. The spec's "a state figure shows its phone form at 390 px" is therefore true only if 31 new width rules (W = 434…1034) are added somewhere [Observed].
   - The sentence leaves open where they go. The reading "as by one on which a produced sequence, swimlane or containment figure renders them" means "the same rules":
     - It would put the state widths on every sequence and swimlane page, and every v22-or-earlier page with such a figure would move bytes. That contradicts S:428 and the delta's "no stored draft's … bytes change".
     - It would also put the stepper's rules on a containment-only page. On main such a page carries none of them (dossier-site.ts:1922–1931: "A page with a containment and no sequence or swimlane carries … none of the stepper's rules") [Observed].
   - Suggested repair: state that a page on which a produced state figure renders its two forms carries the stepper's rules that a sequence page carries, plus one width rule for each state width W = 434 + 20L, L from 0 to 30 (or for each W it renders). State that no other page carries those width rules, so the sequence, swimlane and containment rule sets and their pages keep their bytes. Drop "or containment" from the "as by" clause. Add a scenario literal (for example, a v22 page with a sequence figure carries no `data-figure-width="474"` rule).

2. **Blocking.** S:420, the key geometry: "its label from x = K + 26" and "W = 434 + 20 x L".
   - Problem: the room for a key label is W − (K + 26) = 184 px. The code's own estimate of figure text is 7.9 px a character (`FIGURE_LABEL_CHAR`, `diagram-layout.ts:655`).
     - A full 22-character line takes 173.8 px, which fits.
     - The drawn label of an Unknown element ends ` ?` (`shownLabel` and `figureLines`, diagram-layout.ts:455 and 747), and the spec says a state figure is drawn "as a graph figure's" is. So a 22-character line, or a truncated 21 + `…` line, of an Unknown transition is 24 characters, 189.6 px. It ends at K + 215.6, past W = K + 210 [Inferred from the code's constant].
     - An inline SVG clips at its viewport, so the ` ?`, the one mark that says the transition is Unknown, may be cut off. Figure fit cannot see it, because for a state figure it takes D = W by construction (S:424).
     - This is an epistemic-encoding loss (VIS-2), not cosmetics.
   - Suggested repair: widen the key, for example W = 464 + 20L (K + 26 + 24 × 7.9 plus a 24 px margin, rounded up), and recompute the scenario literals (474 → 504, 494 → 524). The 1440 bound then becomes L ≤ 25. Alternatively, state that a key label wraps at 20 characters, so the ` ?` always fits. Either way, add a scenario with an Unknown transition whose label is 22 characters long.

3. **Blocking.** S:424 against S:2864.
   - Problem: the source rule says "one statement to a line, each line indented two spaces". The scenario's lines are `stateDiagram-v2` unindented, followed by two-space-indented lines.
   - The precedent wording, at S:78 and S:132, is "indented two spaces for each level it is nested", under which the header is at level 0. 2.67 dropped "for each level it is nested", so the rule now indents the header line too, and no implementation can satisfy both the rule and the scenario [Observed].
   - Suggested repair: write "each statement after the first indented two spaces", or reuse the precedent's "for each level it is nested". Make the `classDef` lines' indentation explicit.

4. **Blocking.** S:426, brief v31's change to "its rule that diagrams lead".
   - Problem: that rule is item 2 of `READABILITY_GUIDANCE` (`packages/polaris-dossier/src/brief.ts:166`). The brief prints that guidance under the heading "## Readability (`polaris-dossier-readability-v5`)" (brief.ts:341). S names only `polaris-dossier-readability-v5`, and this is the first change to that guidance's text in the requirement [Observed: the only readability identifier in S is v5].
   - Brief v31 as specified would print a changed rule under the unchanged identifier, so one versioned identity would name two texts.
   - The shared constant also feeds every earlier brief version's text. `brief-v10-golden.json` pins the old phrase, so the code must fork the guidance per brief version. The spec says nothing about earlier briefs keeping their bytes.
   - Suggested repair: either issue `polaris-dossier-readability-v6` for brief v31 and list the readability heading as a fifth difference in S:426 and in the scenario at S:2904; or state that readability v5 changes text at brief v31, and why. In both cases, state that briefs v10 to v30 keep their readability text byte for byte.

5. **Blocking** (an epistemic error, cheap to fix). `openspec/changes/dossier-state-figures/proposal.md:7`.
   - Problem: the line is labelled `[Observed]` and quotes the bead's exclusion as "aliases map old names to records with no change to how old drafts render".
   - The bead (`bd show syzygy-3efd.63`) reads "aliases map old names to **new** records". The dropped word is exactly the one the design argues against (design.md:28 quotes it correctly).
   - The misquote hides the package's one deliberate divergence from its bead.
   - Suggested repair: quote the bead exactly, and say in the same bullet that the package departs from it, citing D3.

6. **Note** (acceptance criterion 1, judged). S:416, "Two of these names are aliases…".
   - For "honest alias":
     - The bead's purpose ("so every stored draft keeps validating") and its acceptance criterion 2 ("Every stored draft validates and renders the same") are both met.
     - Mapping `lifecycle` or `state-machine` to the state record would refuse or redraw every stored diagram of those kinds, which breaks the bead's own "no change to how old drafts render". The bead's exclusion is internally inconsistent unless there is a migration, and the bead forbids none but the spec rules one out.
     - The spec says plainly which record the names resolve to, and the brief now steers new drafts to `state`. In practice that makes the two names legacy names.
   - For "no-op labelled an alias":
     - On main the two names are already ordinary members of `DIAGRAM_KINDS` (`packages/polaris-generation-core/src/draft-model.ts:17`) and of `DIAGRAM_GRAPH_KINDS` (`packages/polaris-dossier/src/check-derive.ts:457`), with no special treatment anywhere outside tests [Observed: `git grep "'lifecycle'|'state-machine'"`, 2 hits].
     - Under 2.67 an "alias" name differs from `flow` in no check, layout, byte, advisory or machine field. No scenario can tell the spec with the alias sentences from the spec without them, so calling them aliases is not falsifiable (CC-SPEC-4).
     - "Alias" usually means a second name for another name, and here the "target" is a record that four non-alias names also name.
   - Judgement: the substantive outcome is met, and the label is honest only because the spec defines it, as resolving to the graph record and never to `state`. It is a relabelling with no behaviour, not an alias in the bead's sense ("map old names to new records"), and the divergence must be owned openly (finding 5).
   - Suggested repair: either describe the two names as "kept unchanged as graph kinds, now marked as the old names for a figure of states" and keep "alias" only in quotation of the bead; or give the alias an observable meaning, for example a kind-table field the machine form or the brief record exposes. Record in the A-362 row's why-column that the bead's "new records" wording was deliberately not followed.

7. **Note.** S:416, "The kind table is the code's single source for which members a kind takes and which layout draws it".
   - Problem: this prescribes code structure (CC-SPEC-7) rather than behaviour.
   - On main the kind list lives in `polaris-generation-core/src/draft-model.ts:17`, which is not `draft-schema.ts` as the bead's design says, and it is duplicated at `check-derive.ts:457`. So conforming forces a refactor, and touches a package the provider path also imports; the spec separately requires that the provider's closed schema gain no kind.
   - Suggested repair: keep the table's contents normative and move the "single source" sentence to design.md. If it is kept, state that the provider schema's kind list is not the table.

8. **Note.** S:420, badge placement relative to lines.
   - Problem: a lane badge's centre is y = 52 + 52(a + b).
     - When a + b is even (= 2m), its 18 px circle spans y from 43 + 104m to 61 + 104m, which covers both horizontal legs of state m (44 and 60 + 104m).
     - Every lane transition of a higher lane that leaves or enters state m then passes under that badge.
     - A self-loop's whole 16 px lane run is hidden under its own badge, leaving two stubs entering a circle.
     - Scenario 1 shows this: t3's leg at y = 148 passes x = 224 under badge 2 at (224, 156) [Inferred from the stated geometry].
   - The spec states that lines may cross, but not that a badge may occlude another transition's line.
   - Suggested repair: either state the occlusion as a residual (CC-SPEC-5), or offset lane badges, for example to the lane's midpoint plus 0 or 52 px so they sit in the gap between boxes.

9. **Note** (epistemic encoding and accessibility). S:420–422.
   - Problem: the key is a new carrier, and the spec does not say what an Unknown transition's key label shows (the ` ?` of a graph label) or what a withheld one shows. The sequence precedent says this explicitly ("as in the drawing and the list", S:76). The spec states only the phone form: "followed by ` ?` … replaced by the same Syzygy words".
   - It does not say whether both badges of a transition, the one on its arrow and the one in its key, take its marking's line style.
   - It does not give each state and transition a `<title>`, as `figureBox` does at diagram-layout.ts:754, so an accessible name can reach the SVG.
   - Inheritance through "as a node or an edge is" (S:414) probably covers the box labels, but not the key [Inferred].
   - What is already sound: the text alternative exists (the phone form, and the collapsed list, whose `claim('li', …)` items carry the marking, so 2.65's promotion to depth 1 works for an Unknown state or transition by inheritance), and no information is carried by colour alone (line styles, numbers).
   - Suggested repair: one sentence stating that the key row of an Unknown transition ends ` ?`, that a withheld state or transition shows the Syzygy words in its box, key row and stepper head, and that both of its badges and its key row take its marking's line style. Add one scenario with one Unknown transition and one withheld state, giving literals for the key, the stepper, the tally and `data-depth="1"`.

10. **Note.** S:2878–2882 against the order rule at S:418.
    - Problem: the rule gives the order: state findings among 2.5's sequence findings, transitions in order with `from` before `to`, then states. The scenario lists three findings but does not say "in this order", so it does not pin the order. The precedent scenarios at S:2803 and S:2839 say "in this order".
    - Suggested repair: add "in this order" with the full expected sequence, the flow's `figure-kind` included.

11. **Note.** S:2856. The scenario asserts `"page": "index.html"` for a figure homed on section `s1`. That holds only when the draft has no `poles` (S, the page-set rule: "index.html, holding … every section whose disposition is `produced` when the draft has no `poles`"). The WHEN clause does not say so. Suggested repair: add "and no `poles`".

12. **Note.** S:2894 and S:2898. The paths "that diagram's `states`" and "`run`'s `view`" are not literal, though the other refusal scenarios give `$.diagrams[<i>]…` paths. Suggested repair: give the index and literal path, for example `$.diagrams[1].states`, and the detail strings.

13. **Note.** Print is unspecified.
    - Main has no `@media print` rule in `apps/three-surface-poc/src/polaris-generation/` (non-test sources, grep) [Observed].
    - A printed page's column decides by the same container query. A typical A4 column of about 700 CSS px shows the drawing only for L ≤ 13 or so, and the stepper otherwise. Either form fits, so nothing breaks, but which one prints is unstated.
    - Suggested repair: one sentence saying print follows the container query as on screen, or listing it as a residual.

14. **Note.** Composition and landing risk.
    - S:428 and design D1 bind the predecessor as 2.66, composed after 2.80. 2.83 is claimed on `agent/syzygy-5dhm.35`, and A-361 is taken there. If that lands first, this package must be rebound in the five places D1 lists.
    - Separately, the A-362 row and its link pin `9dd45ab65`. A rebase-merge re-hashes it, leaving the link to a commit no ref reaches.
    - The revert column already prescribes `git revert -m 1` of a landing merge, so landing must be a true merge.
    - Suggested repair: say "land by merge commit" in the package README's rollback steps, and re-run the identifier sweep at landing.

## Criteria summary

- C1: met in substance; the "alias" is a relabelling with no behaviour (finding 6), and the divergence from the bead is misquoted (finding 5).
- C2: the coordinates are self-consistent, and the W formula and the L ≤ 26 bound are exact. But the stepper claim depends on per-width CSS the spec does not place (finding 1), and the key width clips an Unknown mark (finding 2). Badges, key and line styles mean nothing rests on colour alone; the key's epistemic carriage is unstated (finding 9).
- C3: consistent with 2.65 promotion through the list items, and with the 2.64 HTML-kind member lists (the `figure-kind` member enumeration at S:418 matches `FIGURE_MEMBERS`, `GROUPS_FIELD`, `VIEW_FIELD` and `HTML_FIGURE_MEMBERS` on main); the gaps are in the key (finding 9).
- C4: the literals are testable apart from findings 3, 10, 11 and 12. The version identifiers are free. The census is confirmed two ways. The delta is additions only. The scripts reproduce. The row and the revert are consistent. Brief versioning has the readability gap (finding 4).
- C5: all three batteries PASS, as recorded above.

Counts: 14 findings, 5 blocking (1–5) and 9 notes (6–14).
