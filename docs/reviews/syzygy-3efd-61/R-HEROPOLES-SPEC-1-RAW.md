# Review: syzygy-3efd.61 hero Poles spec (REQ-034 2.59)
Verdict: REVISE
Reviewed commit: 5d8770921e242c656b46085c15038bcaea8f0426
Reviewer: fresh-context general-purpose agent, 2026-11-29

Subject: `openspec/changes/dossier-hero-poles/proposed/polaris-generation/spec.md` (sha256 `2b94624f82b6f7b188110d38c55499f98434bc405c93d52288103a808409d0a5`), its package, row A-353 and the wiring, on a detached worktree at the commit above. Below, `spec.md` means that file. Code references are to main's code as carried at that commit.

## What was checked and held

- [Observed] Delta is additions only. `diff` of the 2.58 spec (sha256 `2164887046e4b9dfb5124315869c20f3e500bd54615ec8c7cccd98c9a6cde5d4`, matching the predecessor digest in SEMANTIC-DELTA.md and design D1) against 2.59 changes lines 1 and 3 (the title and preamble) and inserts lines 346–355 and 2452–2475. That is 34 inserted lines, with 0 amended or removed in the requirement.
- [Observed] Reproduction. `hero_poles_build_spec.py . <scratch>` rebuilt the spec byte-identical (`cmp` silent). `hero_poles_delta.py .` rewrote SEMANTIC-DELTA.md, and `git status --porcelain` was empty afterwards.
- [Observed] Census, counted two ways:
  - `#### Scenario:` count: 353 in 2.58 and 357 in 2.59. The diff of the scenario-heading lists shows exactly the four new names.
  - `count_polaris_effective_scenarios.py`: 357 for "Agent brief and mechanically checked draft", and a total of 39 requirements and 681 scenarios, equal to PROJECT-STATUS.md.
  - 677 + 4 = 681.
- [Observed] Checks in the worktree:
  - `check_spec_reconciliation.py --check`: 7 of 7 without FAIL. The R6 WARN is an unrelated PWB pin.
  - `check_governance.py`: 22 OK, 17 WARN, 0 FAIL. No warning names this package.
  - `check_docs_review_campaign_partition.py --check`: PASS, with unmatched=0.
- [Observed] Version numbers are free. Across every `origin/*` ref except the merge queue:
  - `polaris-dossier-local-draft-v19` appears in `openspec/` only on this branch. Main's tests use it only as an unknown version (finding 13).
  - `brief-v27` / "brief v27" appears only on this branch.
  - Rows `A-353`+ appear only on this branch.
  - `git ls-remote --tags` shows no `polaris-dossier-hero-poles-*` tag.
  - 2.60 and 2.61 sit on `agent/syzygy-5dhm.116` and `agent/syzygy-5dhm.47`. Neither mentions schema v19 or brief v27.
- [Observed] The `field-version` detail `` `hero.regions` needs draft schema polaris-dossier-local-draft-v19 `` follows the existing pattern (check-derive.ts:732, 385, 189).
- [Observed] Row, wiring, routes and revert are consistent:
  - A-353 names `22a211ded`, and the spec at that commit is the bound digest (5d8770921 does not touch the spec). `HPOLE_SUBJECTS` carries the same digest (check_spec_reconciliation.py:3900–3901).
  - The status block and the index row follow the 2.58 pattern.
  - The revert works. Merge `63e6bb33c` reset both scripts to 2.58's bytes and `22a211ded` re-added the wiring, so `git revert 22a211ded…` followed by `git rm -r` of the package and evidence returns to 2.58's tree. The row's own commit is undone by step 3 of the README rollback.
- [Observed] The design is buildable on main:
  - A hero is always a graph diagram homed on the overview (spec.md:112), and a walk's figure is homed where its walk is (spec.md:300), so "a hero never has a walk" holds.
  - `walkOf` (dossier-site.ts:837–853) already builds the `zoom-only` wrapper and layer, and needs a third trigger.
  - Pole hues are `index < HUES ? index + 1 : null` with `HUES = 6` (dossier-site.ts:408, 1752).
  - The Pole map's link is `poles/<n>.html` or `#section-<why>` (dossier-site.ts:1348).
  - The hero precedes the Pole map on the landing page (dossier-site.ts:1383).
  - `zoom-text` is appended after a list item's content (dossier-site.ts:943), so `pole-text` after it is placeable.
- [Inferred] Naming Poles by label is sound. A Pole has no identity (draft-schema.ts:557–559: `{label, sections}`), and main does not require labels to be unique (check-derive.ts:1023–1045 has no such rule). That is why the shared-label refusal is needed, and it is present.
  - A rename fails closed: the old label then names no Pole, which draws an `unresolved-reference`.
  - A withheld draft layer drops the Poles (`poleSpec = withheld ? undefined`, dossier-site.ts:406), and a withheld layer renders no hero (spec.md:116), so no link is left without its Pole.
  - `pole` is not an identity member under 2.57 (no draft schema types a member `pole` as a handle), and no detail quotes a label. So a label is shown only where the Pole map already shows it.
- [Observed] No fragment target is placed inside a `<details>`:
  - The `pole-text` links sit inside the figure's `<details>` list (dossier-site.ts:1041). They are links, not targets.
  - Their targets are other pages or `#section-<why>`, a section outside any `<details>`.
- [Observed] The SVG stays byte for byte and no script is added.
- [Observed] Colour is not the only carrier: the Pole name is on the box, in the accessible name and in the list.

## Findings

1. **Blocking.** spec.md:348, against spec.md:2463, spec.md:2468 and design.md D3.
   - Problem: the paragraph opens "each of kind `hero` unless another kind is named". It then writes "a finding of kind `unresolved-reference` at … `.element` where … names no element …, and, where it names one that an earlier region names, one at the same path". The Pole check is worded the same way ("… `unresolved-reference` at … `.pole` where no Pole …, and one at the same path where two or more Poles have that `label`").
   - Read naturally, "one" is "a finding of kind `unresolved-reference`". The scenarios (2463, 2468) and D3 say `hero` for the duplicate element and the shared label. So the normative text and its scenarios disagree on a `kind` byte of the check record. [Observed]
   - Repair: write each of the four findings with its kind stated explicitly, e.g. "and, where it names one that an earlier region names, a finding of kind `hero` at the same path …" and "a finding of kind `hero` at the same path where two or more Poles …".

2. **Blocking.** spec.md:348.
   - Problem: the order of the findings is ambiguous. The text reads "For a well-formed list, for each region in order: [element findings] …; where `figure` names no such diagram … Then, whatever `figure` names, a finding … at `$.hero.regions[<k>].pole` …", followed by "in the order stated here". [Inferred]
   - It can be read as per region (`[0].element`, `[0].pole`, `[1].element`, …) or as all element findings first and then all Pole findings. The order is a byte of the check record and the report, so two conforming implementations can differ.
   - Repair: say which, e.g. "for each region in order, its `element` finding, if any, then its `pole` finding, if any". Add one scenario line with two regions that each draw a finding, pinning the order.

3. **Blocking.** spec.md:348, against spec.md:284.
   - Problem: 2.57 places its identity-screening `schema` findings "after every other finding". 2.59 says its region findings "follow every finding version 2.58 reports for the draft", and 2.58's findings include those screening findings. The two clauses place a screening finding (for example one at `$.hero.regions[0].element`, which D2 says 2.57 screens) on opposite sides of the region findings. [Observed]
   - Repair: "These findings follow every finding version 2.58 reports for the draft but the screening findings of version 2.57, which stay last." Or state explicitly that the 2.57 order rule governs.

4. **Blocking.** spec.md:350, against spec.md:316 and apps/three-surface-poc/src/polaris-generation/dossier-walk.ts:24.
   - Problem: 2.50 sets each `zoom-link` "at the top right of its box" (CSS `position:absolute;right:0;top:0` with an opaque `background:var(--panel)`). 2.59 requires the `hero-pole-name` text "visibly on the box, at its top right". The spec explicitly allows one box to hold both ("each box holding what both give it"; the Pole link "precedes any zoom link").
   - In such a box the two opaque labels occupy the same corner, so one hides the other. The Pole name cannot then be "visibly on the box", and the zoom link's `+` may be covered. [Observed: both rules; Inferred: the overlap]
   - Repair: give the Pole name a corner the zoom link does not use. The top left is free on a hero, since a hero has no walk badge. Or state that, in a box with a zoom link, the name sits immediately left of or below it. Add that box to a scenario (see finding 8).

5. **Note.** spec.md:350; dossier-walk.ts:31–32.
   - Problem: inside `zoom-only`, the 2.50 pass-through rules set `.zoom-only .walk-layer, .zoom-only .walk-node{pointer-events:none}` and `.zoom-only .walk-node:hover{outline:none}`, and give the pointer only to `.zoom-link`. 2.59 wants a `hero-pole` link to "take the pointer over its box" and the box outlined while its link is under the pointer or focused.
   - This is buildable (e.g. `.zoom-only .hero-pole{pointer-events:auto}` and `.walk-node:has(.hero-pole:hover)`, as 2.58 uses `:has()`). But the text does not say that these rules must override the 2.50 pass-through rules, which otherwise win on specificity. [Inferred]
   - Repair: add one clause: "the `hero-pole` link takes the pointer inside a `zoom-only` wrapper, overriding the pass-through rules of version 2.50 for that link and its box's outline".

6. **Note.** spec.md:2455–2457.
   - Problem: the scenario asserts that the focus reaches "the `log` link and then the `replica` link" and that the boxes are over `log`, `replica` and `client`. But boxes and links follow "the order the drawing draws its nodes", which is the layout's order (`diagramNodeBoxes`, dossier-site.ts:847), not the draft's.
   - A `boundary` layout with edges may draw `replica` first. The scenario does not fix the edges or the drawn order, so the expected order is not determined by the WHEN. [Inferred]
   - Repair: state in the WHEN that the drawing draws the nodes in the order `log`, `replica`, `client` (or give the diagram no edges). Alternatively, assert "in the drawing's node order" rather than a literal order.

7. **Note.** spec.md:2463.
   - Problem: the shared-label case has a placeholder detail (`` `hero.regions[<k>].pole` names more than one Pole ``, "`<k>` the region's index") and a non-literal location ("at that region's `pole`"). Every other refusal case gives a literal path and detail. [Observed]
   - Repair: give the region list literally (e.g. `[{"element": "log", "pole": "Storage"}]`) and assert `$.hero.regions[0].pole` with the literal detail `` `hero.regions[0].pole` names more than one Pole ``.

8. **Note.** spec.md:2453–2475.
   - Problem: several stated branches have no scenario [Observed]:
     - a why-only Pole's `href="#section-<why>"`;
     - a Pole after the sixth (no `data-hue`, neutral border);
     - a box holding both a Pole link and a zoom link (order and placement, see finding 4);
     - a hero not drawn as a drawing (not produced, or 1048 px), where only the list carries `pole-text`.
   - The first two are the edges of the href and hue rules the bead names.
   - Repair: extend scenario 1's AND, or add a scenario. A new scenario moves the census, so update REQ-034's count, the status line and the checker's count together.

9. **Note.** spec.md:352 (compare spec.md:2209–2213).
   - Problem: every earlier brief bump has its own scenario (for example "Brief v26 asks for code excerpts …"). Brief v27 has none, so the "version line, draft-schema line and one paragraph" difference and "the success report and the brief record SHALL name brief v27" are stated without a scenario. [Observed]
   - Repair: add "Brief v27 asks for hero regions" in the v26 form. This moves the census to 682 if added alone.

10. **Note.** spec.md:348.
    - Problem: the detail `` `hero.regions[<k>].element` names no element drawn in <identity> `` quotes the diagram's identity without saying it is written "as version 2.56 writes a draft identity in a detail". The very next detail states that rule for `<element>`. 2.56 governs it globally (spec.md:282), but the asymmetry invites a raw interpolation of the hero `figure` string. [Inferred]
    - Repair: add "`<identity>` being the diagram's identity, written as version 2.56 writes a draft identity in a detail".

11. **Note.** spec.md:354.
    - Problem: "a hero of the figure form that carries `regions`" is undefined for a v10–v18 hero. In those schemas the figure form admits no further member, so a hero such as `{"figure", "omitted", "regions"}` or `{"figure", "regions", "x"}` could be read either way. It is then unclear whether the `field-version` finding replaces the `hero` finding at `$.hero` or both stand. [Inferred]
    - Repair: state the predicate: "a `hero` object whose members are exactly `figure` and `regions`". Say that any other shape keeps the 2.20 `hero` finding.

12. **Note.** spec.md:350; draft-schema.ts:308 and 559.
    - Problem: a Pole label is a `presentationLabel` of up to 120 characters. The spec requires it shown "visibly on the box" at a corner in text of at least 12 px, but says nothing of wrapping, a maximum width or overflow over neighbouring boxes and the drawing. A long label over a small node box would cover other nodes. [Inferred]
    - Repair: state the overflow behaviour (e.g. at most the box's width, wrapping within it), or state that the name may extend beyond the box and that the rendered-design review judges it.

13. **Note.** design.md D7 (CC-IMPACT).
    - Problem: on main, six tests use `polaris-dossier-local-draft-v19` as an unknown version:
      - packages/polaris-dossier/src/check.test.ts:2315–2316 and 2542;
      - code-marks.test.ts:341;
      - system-model.test.ts:858;
      - view-level.test.ts:396;
      - walk.test.ts:542.
    - All six change when v19 becomes known. D7's byte and code impact does not name them. [Observed]
    - Repair: list them in D7 or tasks.md as moving to v20.

14. **Note.** .syzygy/governance/decisions/AGENT-ADOPTIONS.md:147; design.md:5; SEMANTIC-DELTA.md:70.
    - Problem: these say "the code is on `agent/syzygy-3efd.61`". `git ls-remote origin 'refs/heads/agent/syzygy-3efd.61*'` lists only `agent/syzygy-3efd.61-spec`. [Observed]
    - Repair: write "the code will be on `agent/syzygy-3efd.61`" (or similar) until that branch exists. Correcting a row is itself an adoption, so make the change in the package prose and leave the row's text as history if it is not repaired before landing.

15. **Note.** spec.md:346 and 348.
    - Problem: a label match is "written exactly as that Pole writes it" and "equal to `pole`", without saying whether equality is code-unit or normalized. Two labels that differ only in Unicode normalization (NFC/NFD) look identical but would draw "names no Pole", or would escape the shared-label refusal. [Inferred]
    - Repair: state "equal code unit for code unit" so the behaviour is deliberate and testable.
