# Review: syzygy-3efd.63 state figures code
Verdict: CONFIRM WITH EXCEPTIONS
Reviewed commit: ed16a3661c66d29b71e852ba45affe364deebba5
Reviewer: fresh-context general-purpose agent, 2026-11-29

Subject: `origin/agent/syzygy-3efd.63` at the commit above, reviewed as the .63 commits alone: f52bde947, a0fc7ef10, 1b427a04b,
39790550b, 3e775c5e2, 490f38391 and ed16a3661 over merge base 0b42150e9 (agent/syzygy-3efd.54). The merge of main (fc6d0361d) was
ignored; its package delta is claim-ledger.ts/.test.ts, check.ts (+2) and cli.test.ts (1 line). Governing text: REQ-polaris-generation-034
2.67 (tag `polaris-dossier-state-figures-v2.67`, SEMANTIC-DELTA "Added" block) as corrected by errata 2.68
(`origin/agent/syzygy-3efd.63-errata-spec` at bd8ba161d, `dossier-state-figures-errata/SEMANTIC-DELTA.md`).

## What was run

- [Observed] `npm ci`, then `npm run check` in a detached worktree at the reviewed commit with TMPDIR set to a private directory: exit 0;
  typecheck clean (0 `error TS`); 264 test files, 6234 passed, 1 skipped, 0 failed.
- [Observed] Targeted run with `SYZYGY_POC_BROWSER` set to Playwright's chromium-1223: state-figures.test.ts, state-layout.test.ts,
  state.browser.test.ts, svg-inert.test.ts, brief.test.ts, draft-schema.test.ts and dossier-render-provider-golden.test.ts: 7 files,
  173 tests passed. The browser test ran (580 ms), so it was not skipped.
- [Observed] Provider golden: `git diff 0b42150e HEAD` and `git diff origin/main HEAD` are empty for both
  `dossier-render-provider-golden.test.ts` and `dossier-render-provider-golden.json`. `brief-v10-golden.json`: empty diff since 0b42150e.
- [Observed] The V266_OLD_NAMES and V266_SEQUENCE digests (state-figures.test.ts) were checked against the 2.66 code. I put the
  0b42150e versions of `packages/`, `apps/` and `vitest.tiers.ts` in the worktree, ran the same harness (with the one import that does not
  exist yet removed) and asserted both digest maps: it passed. I then restored the reviewed commit; `git status` was clean. So the stored v20
  draft renders the 2.66 bytes, every file, and so does the v22 sequence draft.
- [Observed] Scratch tests, added to state-figures.test.ts and then reverted with `git checkout`:
  - a `ghp_`-shaped token in a state's label and in a transition's label: no rendered file and no `machine.json` holds it. Both labels
    render as `[withheld: a secret detector matches this text]`.
  - the token as a state's `id` and as a transition's `to`: two `schema` findings, at `$.diagrams[0].states[2].id` and
    `$.diagrams[0].transitions[3].to`. Neither the check report nor any file at the top of the run directory holds the token.
  - a v22 `flow` diagram that carries `transitions`: exactly one `field-version` finding, at `$.diagrams[0].transitions`, with the stated
    detail, and no schema finding.
  - the v22 sequence draft written as v23: every file is byte-identical to the v22 render, so no file names the schema.
  - a state with `view`, and a state with `nodes`: one `figure-kind` finding each, with the stated detail, and no schema finding.

## Spec conformance (checked; no finding)

- [Observed] Schema v23 is added and issued (`draft-schema.ts` `LOCAL_DRAFT_SCHEMA_VERSION_V23`, `hasStateForm`). `hasExampleForm`
  includes v23, so depth, the example and the analogy carry over. Bounds: `states: [2, 12]`, `transitions: [1, 30]`. The v23 schema
  document has one `state` arm, members `id, title, home, relationship, kind, states, transitions, disposition`, and no `view`.
- [Observed] Brief v31 differs from v30 in five places only:
  - its version line and its draft-schema line;
  - the readability heading, now v6;
  - the rule-2 words;
  - `STATE_PARAGRAPH`, placed after `EXAMPLE_PARAGRAPH`.

  `STATE_PARAGRAPH` was compared by script with the 2.68 spec text: the code constant and the test literal are both byte-equal to it,
  ending "draw as a graph, as before.". `READABILITY_GUIDANCE_V5` is kept unchanged. The current brief is the only one rendered, and the
  v10 golden file is unchanged.
- [Observed] Findings:
  - the order is figure-kind, then unresolved-reference (each `from` before its `to`), then figure-unused (check-derive.ts
    `figureStructure`);
  - the details match the scenario literals, `takes \`view\`` included as 2.68 states;
  - the v22 `field-version` findings follow the HTML kinds' findings, kind before `states` before `transitions`, and their paths are added
    to the schema-suppressed set.
- [Observed] Layout coordinates, recomputed by hand from the 2.67 constants:
  - scenario 1: boxes at y 24, 128 and 232; t1 runs 80→128 with badge (112, 104); t4 runs 184→232 with badge (112, 208); t2 is on lane 0
    at 148→164 with badge (224, 156); t3 is on lane 1 at 148→60 with badge (244, 104); K = 264; the key badges are at (273, 34, 74, 114,
    154); W = 504, H = max(312, 200) = 312;
  - scenario 4: lanes at 224, 244 and 264; K = 284; W = 524; H = max(416, 240) = 416; u4 runs 356→60 with its badge at (264, 208);
  - scenario 11: the key label starts at x = 290;
  - the general formula: a lane badge sits at (leave + enter) / 2 = 52 + 52(a + b).

  All of these equal the literals in state-layout.test.ts and state-figures.test.ts.
- [Observed] W = K + 26 + 214 = 464 + 20L (diagram-layout.ts `STATE_KEY_ROOM`). A key line wraps at 22 characters (`MESSAGE_CHARS`) and
  then takes ` ?`, so it holds at most 24 characters, 190 px at 7.9 px each, within the 214 px.
- [Observed] Each box and each key row carries a `<title>`; the badge numbers are k + 1; the drawing order is lines, then boxes, then the
  key.
- [Observed] Width rules (dossier-site.ts `stateFigureCss`):
  - one rule per distinct W, sorted numerically ascending, placed after the stepper's rules and the containment's;
  - emitted only where `stateWidths` holds the page;
  - `figureKindsCss(stepper, containment)` with no state widths returns the 2.66 strings, so sequence and containment pages keep their
    bytes, as the V266_SEQUENCE digests confirm.
- [Observed] Phone form, tally and machine entry:
  - the phone form is the sequence's, with the states' labels in its head;
  - the tally reads `{S} states and {T} transitions` through `counted`;
  - `figureStructures` holds `{diagram, kind: "state", page, laidOutPx, states, transitions}` in diagram order.
- [Observed] Epistemic marking:
  - an Unknown transition keeps ` ?` on its key row, its badges are dashed by `.unknown>circle.badge`, and its phone-form item keeps the
    mark;
  - a figure that holds an Unknown is promoted to `data-depth="1"` (2.65);
  - a path-withheld state shows `Withheld item ?`;
  - a figure whose every part is withheld withholds its title, and one with an open transition keeps it.
- [Observed] The old names:
  - `lifecycle` and `state-machine` stay in `DIAGRAM_KINDS`;
  - a v23 `state-machine` that carries `states` takes the graph kind's `figure-kind` finding ("takes `view`");
  - the v23 copy of the v20 old-names draft differs only in `index.html`, `size-report.html` and `size-report.json`, as 2.68 states,
    and each figure's own bytes are equal.
- [Observed] The inert-SVG allowlist adds the element `circle` and the attributes `cx`, `cy` and `r`. They are safe:
  - the `on*`, `style`, `href` and `*:href` gate runs before the allowlist and is unchanged;
  - the values still pass `VALUE` (`^[A-Za-z0-9 #().,_-]*$`) and the URL/scheme tests;
  - `circle` admits no child the list lacks, and `animate` and `set` stay refused;
  - none of the three attributes is URL-bearing or event-bearing.

  svg-inert.test.ts:94 refuses `onclick`, `style`, `href`, a `javascript:` value, `fill` and a child `animate`. The badge number is an
  integer that `stateBadge` interpolates; every label goes through `escape`.
- [Observed] Conformance values are literals throughout (THEN_STEPPER, WIDTH_RULE, TRANSITION, the finding details, the V266 digests). The
  one exception is state-layout.test.ts, which imports `FIGURE_KINDS_CSS`. It uses it only as a prefix and asserts the state rules
  against a literal.

## Findings

1. **Note** — apps/three-surface-poc/src/polaris-generation/diagram-layout.ts:848; state-layout.test.ts:37.
   - [Observed] Problem: a mutant on the step predicate survives the six test files the mutation script names (I ran the four most
     relevant: 419 tests pass): `b === a + 1 && !stepped.has(a)` changed to `b >= a + 1 && !stepped.has(a)`. Under it a forward skip is
     drawn as a step arrow into the wrong box. It survives because the one skip in the fixtures, scenario 4's `u2` a→c, comes after `u1`
     a→b has already taken a's step. No fixture has a skip from a state before its step. The code itself is correct.
   - Repair: add a layout case such as states a, b, c with transitions [a→c, a→b, b→c]. Expect a→c on lane 0 at x = 224, and a→b and b→c
     as steps. Add the mutant to `state_figure_mutation.py`.
2. **Note** — packages/polaris-dossier/src/state-figures.ts:36; state-figures.test.ts:306.
   - [Observed] Problem: a mutant restricting the member `field-version` findings to diagrams of kind `state` survives:
     `Object.hasOwn(diagram, member)` changed to `diagram['kind'] === STATE_KIND && Object.hasOwn(...)`. 2.67 requires a finding "for each
     of `states` and `transitions` that a diagram carries", whatever its kind. The scratch test shows the code does this, but no test
     pins it.
   - Repair: add a v22 case with a graph (`flow`) diagram that carries `transitions`. Expect exactly the one `field-version` finding at
     `$.diagrams[i].transitions` and no `schema` finding there. Add the mutant to the script.
3. **Note** — state-figures.test.ts:495–519.
   - [Observed] Problem: no test pins the 2.67 sentence "a v23 draft with no state figure SHALL be checked and rendered exactly as the
     same draft in schema v22, apart from any byte that names the draft's schema or digest". The old-names test compares v23 with v20,
     not with v22. The scratch comparison of the SEQ draft found every file byte-identical between v22 and v23.
   - Repair: add that comparison, with findings and files, to the byte-identity block.
4. **Note** — state-figures.test.ts:250.
   - [Observed] Problem: the second AND clause of scenario 11 is tested only through a path-withheld citation (`.env`), never through "a
     secret detector also matches the label of `done`". The label path takes a different mechanism (render.ts:710 `clean`, which writes
     `[withheld: a secret detector matches this text]` and keeps the element's marking). The scratch test shows it fails closed: no page
     and no `machine.json` holds the token. It is not pinned.
   - Repair: add a label-secret case for a state and a transition, asserting no file and no `machine.json` holds the token, and asserting
     the box, key row and phone-form head words.
5. **Note** — docs/evidence/syzygy-3efd-63/state-figure-mutation-r1-2026-11-29.json and -r2-.
   - [Observed] Problem: each record names its `ranAt`, and its subject digests are true at that commit (both commits are reachable from
     HEAD). The counts recompute: r1 52 of 53 killed, the survivor `rd-held-transitions-unread`; r2 1 of 1 killed, by the
     withheld-transition test. Every `old` fragment still occurs exactly once at HEAD. But r1 ran at 39790550b, before 3e775c5e2 changed
     `brief.ts` (the errata paragraph), `brief.test.ts` and `state-figures.test.ts`, and HEAD's `state-figures.test.ts` differs from both
     records' subjects (ed16a3661 changed a test title). So no record is bound to the final bytes of `brief.ts`.
   - Repair: re-run the four `br-*` mutants, plus the new mutants from findings 1 and 2, at the head that lands, as round 3. Or state in the
     evidence that the brief mutants ran against the pre-errata `brief.ts`.
6. **Note** — branch base (no file line).
   - [Observed] Problem: .63 forks from 0b42150e9, not from .54's current head adc29d3a6. That head carries R54 B1 and B2 (0dd70c032) in
     `check-derive.ts` and `review-packet.ts`. `git merge-tree adc29d3a6 ed16a3661` reports a content conflict in
     `packages/polaris-dossier/src/cli.test.ts`; `check-derive.ts` and `review-packet.ts` auto-merge. [Inferred] R54 B1 gates analogy
     claim blocks on `hasExampleForm`, which .63 extends to v23, so the composition looks right, but it is unverified on a combined
     tree. The V266 digests are bound to 0b42150e9's pages.
   - Repair: rebase onto the .54 head, resolve `cli.test.ts`, and re-run state-figures.test.ts and the byte-identity block there.
7. **Note** — packages/polaris-dossier/src/brief.test.ts:391.
   - [Observed] Problem: the v10-golden test's title lists the differences it reconstructs, but it omits the readability heading v6 and
     the rule-2 words that this branch now swaps in the body (it also omits the running-example and state paragraphs). The body is right;
     the title understates it.
   - Repair: add "readability heading and rule 2, running-example and state paragraphs" to the title.

## Rule 6 spot mutations (this review)

[Observed] Each mutant replaced one fragment exactly once and ran state-figures.test.ts, state-layout.test.ts, check.test.ts and
draft-schema.test.ts (419 tests); the file was restored after each, and `git status` was clean at the end.

| Predicate | File | old → new | Result |
|---|---|---|---|
| lane assignment | diagram-layout.ts | `if (b === a + 1 && !stepped.has(a)) {` → `if (b >= a + 1 && !stepped.has(a)) {` | **survived** (finding 1) |
| width-rule order | dossier-site.ts | `sort((a, b) => a - b).map(stateWidthQuery)` → `sort((a, b) => b - a).map(stateWidthQuery)` | killed (1 test) |
| field-version members | state-figures.ts | `...STATE_MEMBERS.flatMap((member) => (Object.hasOwn(diagram, member)` → `...STATE_MEMBERS.flatMap((member) => (diagram['kind'] === STATE_KIND && Object.hasOwn(diagram, member)` | **survived** (finding 2) |
| Unknown mark on the key row | diagram-layout.ts | `const text = figureLines(transition, MESSAGE_CHARS);` → `const text = figureLines({ ...transition, epistemic: 'inferred' }, MESSAGE_CHARS);` | killed (3 tests) |

The recorded run's `dl-lane-pitch-24`, `dl-second-step-steps` and `dl-back-edge-steps` do kill other forms of the lane predicate. The
recorded `sf-kind-unreported` kills the kind finding but not the members' generality.

## Counts

Blocking: 0. Notes: 7. Own mutants: 4 run, 2 killed, 2 survived (both non-equivalent; the code is correct and the tests are too weak).
