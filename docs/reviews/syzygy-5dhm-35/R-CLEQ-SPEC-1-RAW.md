# Review: syzygy-5dhm.35 claim-ledger equality (REQ-034 2.83)
Verdict: REVISE
Reviewed commit: f685d14a0f7c871d75698502b0d6baa48db18ad2
Spec sha256: abbc58c2876fe656d342cf92f66e1883bbce4effc6a0209928b4107136121edf

Reviewer: fresh-context CC-REV-4 reviewer, 2026-11-29. Read: `git show f685d14a0`, `claim-ledger.ts`, `claim-ledger.test.ts`,
`check-derive.ts` (collectBlocks, contentClaims, the quotation pairing at lines 232-257), `draft-schema.ts`, `render.ts` (the
`unresolved` and disposition projections), the proposed spec diffed against the 2.65 predecessor, `design.md`, the R6 section
of the pursuit, and the two wiring scripts diffed against 1f7f1cb43. Probes are under /home/orca/.tmp/w35/review/ (probe.ts,
probe2.ts, probe3.ts, mut/mk.py), run with vite-node or vitest through the `source` condition; no worktree file was touched
except this one.

## Findings

### 1. Blocking: the ledger cannot see the draft's cited Unknowns that are not claim blocks

[Observed] The ledger reads only `collectBlocks` claim blocks, records carrying `epistemic`, `diagrams`, the hero figure and
`kind: code` records (claim-ledger.ts:94-142). Three draft members carry citations and, in two cases, Unknown reasons, and
fall outside all of them:

- the top-level `unresolved` list, `{id, question, reason, citations}` (draft-schema.ts:544), rendered with its references
  (render.ts:1072);
- the `disposition` of each section and deep dive, `omitted` or `unresolved` with `reason` and `citations`
  (draft-schema.ts:362-366, 530, 543), rendered with its references (render.ts:982, 1071). A diagram's disposition is
  inside the diagram, so the `diagrams`-whole count covers it; a section's or deep dive's disposition is not inside any figure;
- `clarifications[].evidence` (draft-schema.ts:555).

Probe (probe.ts; base draft v8, each line one mutation compared with the base by `claimLedgerDifferences`):

```
section disposition unresolved -> omitted                    EQUAL
section disposition reason changed                           EQUAL
section disposition citation dropped                         EQUAL
top-level unresolved entry deleted                           EQUAL
top-level unresolved citation changed                        EQUAL
clarification evidence added                                 EQUAL
```

This conflicts with four statements:
- the bead's acceptance criterion 1, "Any change to a claim's evidence is reported";
- the R6 move ("Check refuses any change to a citation, label, quotation, judgement mark, figure or Unknown", pursuit
  line 374-375). An `unresolved` entry is an Unknown the dossier shows its reader;
- the proposed spec's line 3 summary: "every change to a citation, label, basis, judgement mark, Unknown reason, quotation,
  figure element or code excerpt is reported". [Observed] The normative paragraph (first new paragraph) lists what the
  ledger reads and matches the code, so the overclaim is in the summary line and in the second paragraph's "Every difference
  SHALL be reported", read against a reader's sense of "Unknown";
- design.md D5: "`worthKnowing` and other presentation members carry no evidence and are left out". These members do carry
  evidence.

[Inferred] For the R6 editor this is the cheapest way to change what the dossier claims without being detected: delete
an open question, or turn an `unresolved` figure notice into `omitted`. Repair: either add these members to the ledger
(section and deep-dive dispositions in their container, `unresolved` and `clarifications` as draft-level or their own
containers, each citation without `id`, each reason compared), with a mutation test for each; or narrow the summary line and
D5 to what is read, list these members as unseen, and file the gap. The first matches the bead.

### 2. Note: uncited atoms lose their count, so an Unknown or judgement block can disappear unreported

[Observed] Every uncited block of a container maps to the one key `uncited` with a set of markings (claim-ledger.ts:122-127).
probe.ts:

```
delete one of two Unknown blocks (same reason)               EQUAL
delete one of two judgement blocks                           EQUAL
```

[Observed] The spec discloses this ("the removal of a block whose every atom another block of the same container
carries ... compare equal"). [Inferred] For an uncited Unknown, the text is the whole claim, and `missing-evidence` is the
common reason. So once a section holds one Unknown, deleting any other Unknown with the same reason goes unreported, even
though R6 names Unknown explicitly. Counting uncited Unknown atoms as a multiset would report a merge of two Unknowns. That is
arguably right, since each Unknown names a distinct gap, and it does not touch cited merges and splits. This is a trade-off
for the author to state, not a defect against the spec as written.

### 3. Note: the field mutations are all tested, but containers, pairing and the excerpt and figure exclusions are not

[Observed] `claim-ledger.test.ts` passes, 19/19 (`npx vitest run packages/polaris-dossier/src/claim-ledger.test.ts`).
Criterion 2 is met: citation, label, basis, judgement, unknown, quotation, marking, figure and excerpt each have their own
mutation test with literal expectations. Rule 6 was run against a scratch copy (mut/mk.py rewrites one fragment and runs the
unchanged tests). Two canaries were killed, so the harness works:

| mutant | old -> new | result |
|---|---|---|
| canary | `filter(([key]) => key !== 'id')` -> `filter(() => true)` | 11 failed |
| canary | `judgement: value['judgement'] === true` -> `judgement: false` | 2 failed |
| language | `key !== 'id' && key !== 'language'` -> `key !== 'id'` | survived (19 passed) |
| excerptid | same fragment -> `key !== 'language'` | survived |
| route | `member === 'taskRoutes' ? TASK_ROUTE_FIELD : member` -> `... ? 'sections' : member` | survived |
| hero | `return 'hero';` -> `return 'introduction';` | survived |
| understanding | `` return `understanding/${understanding[1]}`; `` -> `return 'understanding';` | survived |
| bare | `filter((span) => span.terminated \|\| span.kind !== 'lead-in-without-quote')` -> `filter(() => true)` | survived |
| herofig | `bump(figures, canonical(['hero', doc['hero']['figure']]))` -> `void 0` | survived |
| unterm | `span.terminated ? span.inner : { unterminated: index }` -> `... : null` | survived |

[Inferred] The tests pin none of the following: "pairs quotations as the quotation rule does" (the `bare` mutant), the
hero, task-route and understanding containers, the excerpt's `id` and `language` exclusion, the hero figure, or the
unterminated form. The figure and excerpt tests assert only the field name (test.ts:128-134), not the values reported.
[Observed] probe2.ts shows that the unmutated code assigns containers as the spec says: hero, `taskRoutes/r1`,
`understanding/purpose`, `deepDives/dd1`, and subsection answers and paragraphs under `sections/s1`. Moves between task
routes and between understanding items are reported, and moves between subsections compare equal.

### 4. Note: code excerpts are counted over the whole draft, so moving one to another section is not reported

[Observed] probe.ts gives `code excerpt moved s1 -> s2  EQUAL`. design.md D3 gives the reason for counting over the draft:
"a figure's home is a member of the figure, so moving one is already a change to it". That holds for diagrams. A code excerpt
has no home member, though, and its place in a section's `paragraphs` is its only placement. The spec's "a claim moved to
another container ... reported" is therefore true of blocks and false of excerpts. The spec does say "for the whole draft", so
the code matches the spec. Repair: key excerpts by container, or state the exception.

### 5. Note: citations inside figure elements and excerpts keep their `id`, so renaming one is reported

[Observed] probe.ts reports `code excerpt citation id renamed [["draft","excerpt","changed"]]`, `figure node citation id
renamed [["draft","figure","changed"]]` and `diagram title reworded [["draft","figure","changed"]]`. The spec's sentence "a
renamed block or citation identity ... compare equal" holds only for claim-block citations. This errs safe, since it reports
too much rather than too little, but a sentence that holds only in part should be qualified (rule 8). Rewording a diagram
title or node label is likewise reported as a figure change. That follows "any change to a figure element", but it differs
from how block prose is treated, and an editor would hit it.

### 6. Note: the report order in the spec is not the order the code produces

[Observed] The spec says differences come "in order of container, then citation, then field". The code emits each
container's `quotation` difference after all of that container's citation differences (claim-ledger.ts:175-181), and it
emits `figure` and `excerpt` under container `draft` after every container (183-195). By sort order they would fall between
`deepDives/...` and `hero`. Also undocumented: a section, deep dive or route with no `id` is keyed `#<index>`
(claim-ledger.ts:67). [Observed] check refuses duplicate ids (check-derive.ts:165), and [Inferred] the schema requires `id`,
so the fallback and key collisions are moot for drafts that pass check.

### 7. Note: some content that bounds a claim is left out, and an unclosed quotation is keyed by its position only

[Observed] probe.ts gives `unterminated quotation text altered  EQUAL`. The spec states that an unclosed quotation is keyed
by "the place of a quotation never closed", and [Inferred] check refuses an unterminated quotation, so slice 4 should
require the second revision to pass check as well as compare equal. probe2.ts gives `understanding scope reworded  EQUAL`. An
understanding item's `scope` bounds its claim, so this is rewording that changes meaning, which the spec names. The
block-level worth-knowing mark is also outside the marking (design D5). Neither is in the bead's list.

### 8. Observed and correct

- [Observed] The spec diff against `dossier-reading-depth/proposed/polaris-generation/spec.md` (2.65) touches only the title
  line, the line-3 summary, the two new paragraphs after line 391, and four scenarios appended at the end.
  `sha256sum` = abbc58c2…121edf, the bound digest.
- [Observed] Wiring: both script diffs have the same line counts as 1f7f1cb43 (reconciliation 35 removed and 240 added, both
  commits; scenario counter 20 removed and 45 added, both commits). After removing the CLEQ tokens, each removed line equals
  one added line, except lines that are structurally identical between the two commits (wirecheck.py). The counter's tail
  chain extends `rdep -> cleq` exactly as 1f7f1cb43 extended `hfig -> rdep`. Constants: `CLEQ_SPEC` pins abbc58c2…, the tag
  is `polaris-dossier-claim-ledger-equality-v2.83`, and the predecessor is `rdep_binding`.
- [Observed] Purity: the module imports only `encodeCanonicalJson`, `leadInQuotations`, `isRecord`, `collectBlocks`,
  `list`/`text` and `TASK_ROUTE_FIELD`, and performs no I/O. Order comes from default code-unit `sort()`, so it is
  deterministic. probe3.ts showed no throw on a lone surrogate inside a quotation or on an `epistemic` record nested 40 deep.
- [Observed] Quotation pairing reproduces check-derive.ts:240-251: same filter, n-th span to n-th `quotations` entry,
  citation looked up by `id` among the block's record citations. The ledger pairs in every block regardless of label, which
  is stricter than check.
- [Observed] The commit touches no file under `apps/`, so the provider golden test file is unchanged. Whether
  `npm run check:all` passes is [Unknown]: not run by this reviewer.
