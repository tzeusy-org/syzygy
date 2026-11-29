# Review: syzygy-3efd.54 running example spec (REQ-034 2.66)
Verdict: REVISE
Reviewed commit: 5d2e1c215e4a4d40a00bdd8188090c869d0bc11e
Reviewer: fresh-context general-purpose agent, 2026-11-29

Subject: branch `agent/syzygy-3efd.54-spec`, commits `2c2593be0` (spec) and `5d2e1c215` (adoption row A-359, status, census, index). Proposed spec sha256 `9ee27119361e4f11296dd6ef35a0bdde43123776662e86324d76f147e08a75a3`; predecessor (2.65) sha256 `7ba83873a0867594cae74564b28760e222a946d78a13b77a83d06f4e5789f06f`. Line numbers below are in `openspec/changes/dossier-running-example/proposed/polaris-generation/spec.md` ("spec") at the reviewed commit unless a different file is named. Main's code was read at `origin/main` `278efc22b`, which defines draft schema v19 only. The 2.64 and 2.65 code (v20, v21) has not landed, so some 2.65 behaviour is read from the 2.65 text.

## Findings

1. **Blocking**. spec:398 (the last sentence of the example findings paragraph), spec:404 (the brief sentence "give every page that holds a section at least one step") and design.md D3.
   - Problem: the rule says every page of the reading ledger that holds a produced section must carry a step. Three cases:
     - [Observed] Withheld and omitted sections are handled well. An `omitted` or `unresolved` section is not `produced`, so its page needs no step. A section withheld at render is unknown at check, and its step keeps its ribbon item.
     - [Observed] Deep dives are excluded. That is stated as a non-goal.
     - [Observed] A section never has subsections alone: own `paragraphs` has a minimum of 1 (`packages/polaris-dossier/src/draft-schema.ts:530`).
   - The case that fails is the fourth one in the brief.
     - [Inferred] Take a page whose produced sections the example does not honestly pass through: a licensing or build-tooling Pole, say. Or take a page whose sections' own and subsection paragraphs are all Unknown, non-normative or elements. Such a page has no eligible paragraph. The author must then do one of two things:
       - write a new cited Inferred paragraph that ties the example to that part, which is filler written to satisfy a check; or
       - drop `example` from the whole draft.
     - [Inferred] The fidelity review judges only whether the paragraph's citations support it. It never judges whether the example really passes there. The spec itself leaves that to "the authoring session's report and the fidelity and rendered-design reviews' judgement, never a check". So the filler passes.
     - [Inferred] On a page whose honest content is Unknown, the rule pushes the author to state an Inferred claim where the evidence supports only Unknown. That works against VIS-2 ("No evidence means Unknown, not success"). The brief's instruction adds to the pressure.
   - Repair: follow the precedent of 2.26's `worthKnowingNone`, a declared omission with a reason.
     - Add an optional `example.passes` (or a per-Pole member) naming the pages, or Poles, that the example does not pass through, each with a reason.
     - On such a page, render a Syzygy-written ribbon line, for example "The running example does not pass through this part (self-reported)". Render the author's reason on no page, as with `worthKnowingNone`.
     - Change the coverage finding to read "every page that holds a produced section carries a step or is declared passed over". Keep the forward-order rule.
     - Change the brief sentence to match.
     - A smaller alternative: require steps on at least two pages, keep the order rule, and drop coverage. The ribbon on stepped pages already shows the whole tour.

2. **Blocking**. spec:2773 (scenario "An analogy that does not cite where it stops holding is refused", THEN clause).
   - Problem: the scenario puts the `schema` finding for `a4`, which has no `limit`, at `$.sections[1].paragraphs[4]`.
     - [Observed] Main's `checkShape` validator reports a missing member at the member's path, `${at}.${missing}` with the detail `is required` (`packages/polaris-generation-core/src/closed-schema.ts:174`).
     - [Observed] Where a value's discriminator names exactly one arm of a `oneOf`, the validator reports that arm's failures (`closed-schema.ts:108`). `content` is a `oneOf` over `block` and the `kind`-discriminated elements (`draft-schema.ts:413`).
     - [Observed] Existing tests pin this form, for example `$.diagrams[0].sectionId` / `is required` (`packages/polaris-dossier/src/check.test.ts:310`) and `$.diagrams[0].edges` (`check.test.ts:1730`).
     - [Inferred] An object carrying `kind: "analogy"` names only the analogy arm. Its finding is therefore `$.sections[1].paragraphs[4].limit` with `is required`, and the literal as written cannot pass.
   - Repair: change the scenario to "a `schema` finding at `$.sections[1].paragraphs[4].limit` with the detail `is required`". Optionally add a sentence to spec:392 saying where a missing analogy member is reported.

3. **Blocking**. spec:394 ("The fidelity review SHALL judge the limit as read with its likeness") and design.md D10.
   - Problem: [Observed] this SHALL has no mechanism and no scenario.
     - The review packet's support instruction (`packages/polaris-dossier/src/review-packet.ts:37`) lists the element claims it covers: "a table cell, a block in a callout or a collapsible section, a step, a definition or a card's body". It has a joint-reading rule only for table cells ("Judge a table cell as it reads with its row's and its column's labels").
     - D10 lists the files the 2.66 code changes: `draft-schema.ts`, `brief.ts`, `check.ts`, `dossier-site.ts`. `review-packet.ts` is not among them.
     - No scenario checks that the packet tells the reviewer to read the limit with its likeness, or to judge the likeness's non-normative label.
   - [Inferred] Without a packet change, the reviewer judges the limit alone. It then supports any true sentence about the code, whether or not that sentence says where this comparison breaks. The CC-SPEC-4 test, a producible case and an observable response, is unmet for this clause.
   - Repair: in spec:394, state the packet sentence 2.66 adds. For example: "Judge an analogy's limit as it reads with its likeness: supported only where its spans show where that comparison stops holding; judge the likeness as any non-normative block." Name `review-packet.ts` in D10. Add an AND clause to the analogy render or findings scenario that pins the packet's words.

4. **Note**. spec:394 and spec:396 (is "non-normative" checkable?).
   - [Observed] Yes, mechanically. The non-normative form is a distinct paragraph arm (`label: 'non-normative'`, no citations; `draft-schema.ts:358`), so the `analogy` finding at `<e>.likeness` is a label test.
   - [Observed] It is also checked semantically by the existing review: the packet already tells the reviewer to answer `anchor-does-not-support` for a non-normative block whose label does not fit (`review-packet.ts:37`). A likeness that asserts something about the code can therefore be refused by the counted review.
   - Repair: say this in spec:394, so that both halves of "checkable" are anchored to clauses. Finding 3's packet sentence can carry it.

5. **Note**. spec:400 (the ribbon's stylesheet sentence) and spec:2760 (browser scenario).
   - Problem: the spec marks the page's own steps "by weight and an underline". [Observed] Main's site CSS never resets `a` decoration: the only `text-decoration` rules are for `a.cite`, `a.term` and one other selector (`apps/three-surface-poc/src/polaris-generation/dossier-site.ts:152,153,237,308`). So every ribbon link is underlined by the user-agent default, and the underline tells the page's own steps from the rest of nothing. The scenario only asserts that `example-here` links are bold and underlined; it would pass with every link underlined.
   - Repair: require the other ribbon items to carry no underline, for example `.example-ribbon a{text-decoration:none}` and `.example-here a{font-weight:600;text-decoration:underline}`. Add to the scenario that a non-`example-here` link's computed `text-decoration-line` is `none`. Alternatively, drop "underline" and name a second non-colour cue.

6. **Note**. spec:402 (the depth sentence of the analogy's render).
   - Problem: the sentence says an analogy is "promoted to depth 1 where its limit renders Unknown". 2.65's rule (spec:382) promotes any part whose render "holds an element carrying `data-epistemic="unknown"`", a withheld item among them. [Inferred] A likeness rendered as a withheld item, or one a secret detector matches, also promotes the analogy under 2.65. The narrower 2.66 wording reads as an exception, though design D8 says "by 2.65's rule unchanged".
   - Repair: change it to "promoted to depth 1, by version 2.65's rule unchanged, where anything it renders is Unknown, its limit or a withheld likeness among them".

7. **Note**. spec:392 (the 2.57 `steps` sentence) against spec:406 (the earlier-schemas paragraph).
   - Problem: [Observed] the identity screen descends into arrays with the member flag of their key and resets it at each object key (`packages/polaris-dossier/src/identity-screen.ts:57-60`). Adding `steps` to `IDENTITY_MEMBERS` therefore screens every string item directly in any `steps` list.
     - [Observed] Every existing `steps` list holds objects: walks, task routes (`draft-schema.ts:422`) and swimlane steps (`draft-schema.ts:498`). The `steps` presentation element keeps its items under `items` (`draft-schema.ts:405`). No inventory member is named `steps`.
     - So no draft or inventory that passes check changes, and the change only strengthens screening: it does not weaken SEC-5 and is not owner-class.
   - [Inferred] However, a failing v21-or-earlier draft with a secret-shaped string in a walk's or route's `steps` would now gain a second `schema` finding. It would also have that value scrubbed from its check record and report. spec:406 says such a draft is checked "exactly as version 2.65 checks … it, the same findings and the same bytes … of every record check writes", which then becomes false in that corner.
   - Repair: in spec:406, add "except the identity-screening findings and scrubbing of version 2.57 at a `steps` list, which this version extends to every draft". In the code, add a unit fixture pinning the extra finding on a v21 draft.

8. **Note**. spec:2736 (scenario 1) and spec:2742 (scenario 2).
   - Scenario 1: "`store` holds the paragraph `e2` and a subsection whose one paragraph is `e3`". [Observed] Subsections number 2 to 12 (`draft-schema.ts:198`; spec:80), so the draft as described fails check. The same shorthand is in 2.65's depth scenario, so it is inherited.
     - Repair: name a second subsection, for example "two subsections, the first of whose one paragraph is `e3`".
   - Scenario 2: the per-step findings add up, but `o1`'s label and citations are not stated. If `o1` cited nothing, it would also take the "Inferred claim that cites its sources" finding before the page finding, and the stated literal sequence would be wrong.
     - Repair: state that `o1` is Inferred, resting on sources and citing one file.

9. **Note**. spec:400 ("immediately after the page's reading legend and before the rest of its main content"); keyboard order.
   - [Observed] On main, the reading legend is prepended to `main` ahead of the page's `<header>` or `<section id="pole">` and its `h1` (`dossier-site.ts:1300`, `1423`, `1484`). So the ribbon renders before the page's title.
   - Tab order is: skip link, contents navigation, the legend's view-switch and depth-switch links, the ribbon's links, then the content. [Inferred] That is workable, and the `<nav>` has its own label. But a reader meets "Running example: … Step 1 …" before learning which page they are on.
   - Repair: either accept this and state it in D5, or place the ribbon as the first child after the page's header or pole heading.

10. **Note**. spec:400 ("since a step's paragraph lies directly in a section's or subsection's `paragraphs` and so carries its `id`"); fragment targets.
   - Verified on main, for criterion 3:
     - [Observed] Direct paragraphs always carry `id="block-<id>"`. `blockTarget` returns the id whenever `fold` is `null` (`dossier-site.ts:646`).
     - [Observed] `fold` is set only inside `folded()`, which is used for collapsible sections and repeated lists (`:635-638`, `:688`, `:723`), and is restored in `finally`.
     - [Observed] Section and subsection paragraphs render with `fold` null (`:1350`, `:1353`).
     - [Observed] A withheld item renders through the same path and keeps its id (`:641-646`).
     - [Observed] The ribbon links a `#block-<id>`. That changes `:target` away from `#depth-1` and `#depth-2`, so under 2.65's `main:has(#depth-1:target)` rules (spec:384) the depth resets to everything. The scenario at spec:2760 tests this correctly.
   - One gap in the sentence: [Observed] a step that 2.26 lifts into the worth-knowing callout renders there and not in its section (`dossier-site.ts:1350`, `:1364-1368`). The ribbon link then lands on the callout copy. It is still on the same page and outside any `<details>`, so the link works.
   - Repair: add "or, for a block version 2.26 lifts into the page's worth-knowing callout, in that callout".

11. **Note**. design.md D5, spec:400 ("the ribbon renders nowhere and no byte of any page moves for it").
   - [Inferred] Failing closed is safe, but it is silent. If one step's section is not generated, for example a stopped run's deferred section (`dossier-site.ts:1342`), every page loses its ribbon, and nothing tells the reader why. The example is presentation, so no claim is falsified and the walk precedent holds.
   - Repair: optional. Either state this as a residual in Non-goals (CC-SPEC-5), or render one Syzygy sentence in the ribbon's place.

12. **Note**. `PROJECT-STATUS.md:472`.
   - Problem: "an analogy element whose non-normative comparison cites where it stops holding". The likeness, the non-normative comparison, cites nothing; it is the limit that cites.
   - Repair: "an analogy element pairing a non-normative comparison with a cited limit saying where it stops holding".

## Criteria checked with no finding

- [Observed] Analogy as hero, walk step or example step:
  - none is possible;
  - the hero is a figure or an omission paragraph (spec:112);
  - walk steps exclude blocks inside a presentation element (spec:312);
  - example steps exclude them (spec:398);
  - worth-knowing refuses an element's claim (spec:152).
- [Observed] Analogy rendering and encoding:
  - its render template's non-normative markup matches main's reading-view output for a non-normative block (`dossier-site.ts:652-656`);
  - no draft form carries Observed;
  - screening of both blocks is the general rule.
- [Observed] The identifiers are free:
  - 482 origin refs were swept;
  - `| A-359 |` occurs only on this branch;
  - "Candidate version 2.66", a `LOCAL_DRAFT_SCHEMA_VERSION_V22` constant and `brief-v30` occur on no other ref;
  - no `polaris-dossier-running-example*` tag exists.
- [Observed] Census 716 → 725, confirmed two ways:
  - `scripts/count_polaris_effective_scenarios.py` prints "TOTAL: 39 requirements, 725 scenarios" and the matching PROJECT-STATUS assertion;
  - `grep -c '^#### Scenario:'` gives 401 in the 2.66 spec against 392 in 2.65's (+9);
  - main's `PROJECT-STATUS.md:467` says 716.
- [Observed] The delta is additions only:
  - `diff` of predecessor against proposed shows exactly 2 removed lines, the title and the preamble (file head);
  - the delta script reports "changed 0 kept 2711 scenarios 9";
  - `GOVERNING-DEPENDENCIES.json` is byte-identical to 2.65's (`cmp`).
- [Observed] Reproduction:
  - `running_example_build_spec.py . <scratch>` writes bytes `cmp`-identical to the committed spec;
  - `running_example_delta.py .` rewrites `SEMANTIC-DELTA.md` with `git status` clean afterwards.
- [Observed] Row A-359 is consistent:
  - it names `2c2593be0da5a99cfdabd016a01f35d0c3c2e2f5`, links the spec at that commit and gives 392 → 401 and 716 → 725;
  - its revert is `git revert 2c2593be0…`, plus the status, census and index lines, plus `-m 1` once landed;
  - its tag is `polaris-dossier-running-example-v2.66`;
  - this matches the README's rollback steps.
- [Observed] The checker diffs in `scripts/check_spec_reconciliation.py` and `scripts/count_polaris_effective_scenarios.py` only extend the existing row-kind and subject chains by one link each.
- [Observed] Commands run in the worktree at the reviewed commit:
  - `python3 scripts/check_spec_reconciliation.py --check`: "7 of 7 predicates without FAIL; PASS". R6 WARN, 2 pre-existing stale behaviour-contract pins, unrelated (syzygy-2g0d).
  - `python3 scripts/check_governance.py`: "22 OK, 17 WARN, 0 FAIL (39 checks)".
  - `python3 scripts/check_docs_review_campaign_partition.py --check`: "partition PASS: denominator=1112; assigned=1112; raw=1054; other=58; unmatched=0; overlaps=0; campaigns=273".
  - No `--selftest` was run.

Counts: 3 blocking, 9 notes.
