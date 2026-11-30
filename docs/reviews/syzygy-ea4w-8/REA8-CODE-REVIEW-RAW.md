# Review: syzygy-ea4w.8 glossary terms code
Verdict: REVISE
Reviewed commit: 985c0ebcfd88e9f8d0558c98d0965737f87894c6
Reviewer: fresh-context general-purpose agent, 2026-11-30

Subject: `origin/agent/syzygy-ea4w.8` at the commit above, diffed against merge base `e8f3152b3d525c9e2a295f9c58da7f6edaf5b30e` (38 files, +5512/-112). Spec: `openspec/changes/dossier-glossary-terms/` (REQ-polaris-generation-034 version 2.76, design D1 to D8). Worktree `/home/orca/.tmp/rcea8`, TMPDIR `/home/orca/.tmp/rcea8t`.

Counts: 2 blocking, 8 notes.

## Findings

### 1. Blocking: a secret-shaped `term` or alias renders on four outputs; the statement beside it is withheld

- Where: `packages/polaris-dossier/src/render.ts:1215` (glossary entry: `title`, `term` and `aliases` copied raw) and `:1218` (`titledByTerm`, understanding page title copied raw). Compare `:1204`, where `statement` and `scope` go through `clean` (`screen.screenBody(...) === 'secret-detector-match' ? WITHHELD_TEXT : value`, `:795`).
- Spec clause (REQ-034 2.76, first new paragraph): "`term` and `aliases` are the item's own text, as its `statement` and `scope` are … every rule that screens, withholds or leaves out an understanding item's text holds for them". SEC-5 fail-closed.
- [Observed] Probe: I appended a temporary test to `glossary-terms-check.test.ts` (the branch's own check-and-render harness, live detectors) and reverted it afterwards. The draft was v25, item `aof` with `term` `ghp_SENTINELstateLABEL0123456789abcdefAB` and alias `x` plus the same token, and a second item whose statement holds the token. Check passed with no findings. The rendered site holds the token in `glossary.html` (2), `name-index.html` (2), `machine.json` (2) and `understanding.html` (1). The `<dfn>` reads `<dfn>ghp_SENTINEL…AB</dfn> <span class="term-aliases">(also xghp_SENTINEL…AB)</span>`. The statement that holds the same token was withheld, as expected.
- [Inferred] It also reaches every packet built from these pages (the design review). Every prose use of the term links to it, so it is also a link form.
- Repair:
  - Screen `term` and each alias with `screen.screenBody`, failing closed, at the point where `render.ts` builds the glossary entry and the understanding title.
  - Where any of them matches, withhold the item, or at least show `WITHHELD_LABEL` as its title. Give the withheld value no link form and no Index name.
  - Add a test that uses a detector-matching term and alias, and asserts that no file of the site and no `machine.json` holds the token.
  - Consider whether check should also report it, since a schema `pattern` cannot see secrets.

### 2. Blocking: the longest-form-first clause is untested; my mutant survives every polaris test

- Where: `apps/three-surface-poc/src/polaris-generation/dossier-site.ts:589`, where `[...glossaryByForm.keys()].sort((a, b) => b.length - a.length)` orders the alternation.
- [Observed] Mutant M4 removes the `.sort(...)`. It survived:
  - the four glossary and reading test files (67/67 passed);
  - the whole `apps/three-surface-poc/src/polaris-generation` and `packages/polaris-dossier/src` suites (181 files passed, 16 skipped; 5346 tests passed).
- [Observed] The behaviour does differ. With entries `append-only` then `append-only file`, and prose "The append-only file grows.":
  - HEAD links `append-only file -> aof`;
  - the mutant links `append-only -> ao`.
- [Inferred] Why the spec's and the tests' "prefix pair" misses it: `file` against `append-only file` is a suffix pair. The shorter form never starts at the same position, so the alternation order is never consulted. D4 says "a conformance test in the code pins them", and for this clause it does not.
- Repair:
  - Add the `append-only` / `append-only file` case, with the shorter entry first in draft order, to `dossier-glossary-terms.test.ts`. Expect `['append-only file -> aof']`.
  - Add a tie case (equal UTF-16 length, the order given decides).
  - Optionally amend the spec scenario so it exercises a true prefix pair.

### 3. Note: a term that holds an entity-like literal never links

- Where: `dossier-site.ts:598`.
- [Observed] The match is decoded by chained replaces, with `&amp;` first. So the escaped text `x&amp;lt;y` decodes to `x&lt;y` and then to `x<y`. The lookup then misses, and the match stays plain text.
- [Observed] Probe: an entry with `term` `x&lt;y`, and prose "We write x&lt;y here.", linked nothing (`[]`). The clause says a form "itself escaped, matches".
- [Inferred] Earlier ids could not hold `&`, so only v25 terms reach this. It fails safe: no link, no injection.
- Repair: decode in one pass (`/&(amp|lt|gt|quot|#39);/g`), or key the map by the escaped form.

### 4. Note: landing order (D8) is not met by this branch as it stands

- [Observed] The branch sits on `e8f3152b3`, which is `origin/main`'s head. Version 2.74 (schema v24, brief v32) has not landed there. `draft-schema.ts:115-117` builds v25 on v23 ("Until syzygy-3efd.41's v24 lands"). `AGENT-ADOPTIONS.md` has no `A-374` row (0 hits).
- D8 (team lead ruling): "This change's code never lands before 2.74."
- Repair: hold the merge until 2.74 and 2.75 land. Then rebuild schema v25 and brief v33 over them, with the script-derived proof D8 names, and add the adoption row and tag.

### 5. Note: `ownPieces` re-implements check's lead-in scanner instead of calling it

- Where: `packages/polaris-dossier/src/glossary-terms.ts:137-152` against `packages/polaris-generation-core/src/quote-locate.ts:136-151` (`scanLeadIns`).
- D6: "taken out by the lead-in rule check already uses (`leadInQuotations`)".
- [Observed] The two are line-for-line equivalent today. Nothing ties them together, so a later change to the check rule would silently re-open quoted repository text to `glossaryAdvice`.
- [Observed] Mutants M1 (no strip) and M1b (an unterminated quote leaks past its opening quote) were both killed, but only by `glossary-terms.test.ts`.
- Repair: derive the pieces from `leadInQuotationSpans`, extended to report where an unterminated quote opens. Or add a differential test of `ownPieces` against `leadInQuotations` over generated texts.

### 6. Note: some scenario or clause parts are tested only as units, or not at all

All [Observed]:
- "A failed computation is Unknown": the unit test throws from a getter. No check-level test shows that findings, outcome and exit code are unchanged while the state is `unknown`.
- "No provider-mode byte changes": the provider golden test is unchanged and passes. No test asserts that the provider stages' closed schema carries neither `term` nor `aliases`. [Observed] No provider schema file is in the diff.
- `contentPages` is never tested with a Pole, though the spec counts Poles.
- Repair: add the three tests, with literal expected values.

### 7. Note: the escaping tests check `<R&D>` but not the Index's escaped term

- [Observed] Both escape tests assert the `<dfn>`, the aliases' span and the link's `aria-label`, plus the absence of a raw `<R&D>`.
- A raw `R&D` written by the Index would pass them. `renderNameIndex` does escape it (`dossier-finding.ts:196`, `escape(name)`), so the code is right today.
- Repair: assert `<span class="index-name">R&amp;D</span>` and `data-index-name="R&amp;D"`.

### 8. Note: `glossaryAdvice` states for a parseable draft of an unknown schema version

- [Observed] `computeAdvice` (`glossary-terms.ts:191`) returns `termless` or `empty` for any version that is not v25, unknown versions included.
- The spec defines these states only for "a draft of an earlier schema", and requires the member for "every draft that parses".
- Repair: state it in the spec, or return `unknown` for a version outside `LOCAL_DRAFT_SCHEMA_VERSIONS`.

### 9. Note: the spec's "as version 2.5 writes a participant's identity" does not match the code or the spec's own scenarios

- [Observed] `glossaryTermFindings` writes `<term>`, `<form>` and `<declared>` with `JSON.stringify` (`glossary-terms.ts:41`, `words`).
- [Observed] The check today writes a participant's identity with `identityWords` (`check-derive.ts:522`), which gives `named here` for a value that is not a handle.
- [Observed] The scenarios require `"Append-only file"` and `"fsync policy"`, which are not handles. So the code follows the scenarios, and the clause's cross-reference is wrong or ambiguous.
- [Inferred] The `screenFindingDetails` backstop still withholds a detector match, so this is not a leak.
- Repair: amend the clause to "written as a JSON string".

### 10. Note: Index block matching for a v25 entry is unstated

- [Observed] `dossier-finding.ts:137` still finds the blocks that name a term by the case-insensitive title plus its hyphen-as-space spelling, with no aliases. This holds for v25 entries too.
- D4 drops the hyphen-as-space spelling for linking under v25. The spec says nothing about Index matching for v25.
- Repair: state it in the spec, or align it (use the term and aliases, with no hyphen spelling).

## Verified

- [Observed] `npm ci` succeeded.
- [Observed] `npm run check` passed: 272 test files, 6452 tests passed, 1 skipped, exit 0.
- [Observed] `python3 scripts/check_spec_reconciliation.py --check` gave "7 of 7 predicates without FAIL; PASS". R6 warns on 2 pins from before this change.
- [Observed] `python3 scripts/check_governance.py` gave "22 OK, 17 WARN, 0 FAIL (39 checks)".
- [Observed] `apps/three-surface-poc/src/polaris-generation/dossier-render-provider-golden.test.ts` has an empty diff against the merge base. No provider-schema file is in the diff.
- [Observed] Earlier-schema bytes:
  - Draft: a v23 draft with the terminology items `append-only_file`, `AOF` and an Unknown `event-loop`, and prose that names them.
  - Method: rendered through the branch's check-and-render harness twice, once with the four render files (`dossier-site.ts`, `dossier-finding.ts`, `render.ts`, `local-render.ts`) at the merge base and once at HEAD, every other file at HEAD.
  - Result: all 29 output files, `machine.json` among them, are byte-identical by sha256.
- [Observed] The pins that moved:
  - the schema enum list (v25 added);
  - the `cli.test.ts` source-file list (`glossary-terms.ts` added);
  - brief v31 to v33 and the schema v23 to v25 `$id`;
  - the report's last-key order (`glossaryAdvice` appended);
  - `agent-texts.test.ts`'s member count (23 to 24) and its anchor.

  Each falls within the population the spec states (new schema, new brief, new report member). No digest pin of a stored output moved.
- [Observed] `agent-texts.test.ts` classes `glossaryAdvice` as `own`. The member's only inputs are `text` strings under `introduction`, `sections`, `deepDives` and `taskRoutes`, with lead-in quotations taken out. No blob body, path list or tree fact is passed in (`glossary-terms.ts:183-218`). The claim holds as the class defines it. Note 5 is the drift risk.
- [Observed] Names are screened before the cap, with `admitOf(screen)` (secret path or body detector; a throw counts as `unavailable`). A withheld or undecided name is counted and never listed. The cap and the `undefinedNotListed` count apply to the admitted names only.
- [Observed] Term grammar:
  - pattern `[^`*\p{Cc}\p{Cf}\p{Zl}\p{Zp}]`, with White_Space excluded at both ends;
  - length 1 to 80 code points, 1 to 5 aliases;
  - `[i].term` `is required` on both arms.

  `draft-schema.test.ts` tests each class, including U+202E, U+200B, U+2028, U+2029, U+00A0 at an edge, and 80 against 81 astral code points.
- [Observed] The duplicate and clash rules:
  - term before aliases;
  - an item's own id where the earlier member is its own;
  - at most one bold-declared finding, the statement read before the scope;
  - the four line breaks end a span;
  - findings placed after the premise findings and before the identity screen;
  - `field-version` findings right after the state kind's, in both branches of `figureStructure`, with their paths added to the reported set.
- [Observed] Coverage tokenisation matches the clause in every point:
  - code spans `/`([^`\n]+)`/`, the same as the render's `prose`;
  - code-name grammar and stop list;
  - ASCII word runs separated by exactly one space;
  - sentence-initial drop (start of a piece, or `.!?:` before it past any white space);
  - leading stop words dropped, then 2 to 4 words kept;
  - exact-string counting;
  - plural-`s` definition;
  - ordering.
- [Observed] Linking:
  - five forms per name;
  - first entry wins a form;
  - case-exact matching;
  - boundary classes as stated;
  - pre-escape UTF-16 length ordering, with stable ties;
  - no linking inside `<code>`;
  - a v25 entry is never linked by its id.

  The longest-form rule has a gap in its tests (finding 2) and the decode has a gap (finding 3).
- [Observed] No script reaches a page through these members. Term, aliases, `aria-label` (the escaped match), Index name and `data-index-name` are all escaped. Mutant M3 (aliases unescaped) was killed by two tests.

## Mutants (rule 6), each reverted after its run

| Id | File | Old | New | Outcome |
|---|---|---|---|---|
| M1 | `packages/polaris-dossier/src/glossary-terms.ts` | `for (const piece of ownPieces(textValue)) {` | `for (const piece of [textValue]) {` | killed (1 test) |
| M1b | same | `from = last <= start ? limit : last + 1;` | `from = last <= start ? start + 1 : last + 1;` | killed (1 test) |
| M2 | same | `undefinedNames = [...].filter(...)` | the same, then sorted and `.slice(0, UNDEFINED_LIMIT)` before screening | killed (2 tests) |
| M3 | `apps/three-surface-poc/src/polaris-generation/dossier-site.ts` | `(also ${term.aliases.map(escape).join(', ')})` | `(also ${term.aliases.join(', ')})` | killed (2 tests) |
| M4 | same | `[...glossaryByForm.keys()].sort((a, b) => b.length - a.length)` | `[...glossaryByForm.keys()]` | **survived** (whole polaris suites) |

All ran at `985c0ebcf`.

## Not verified

- `npm run check:all`: the integration, e2e and browser tiers, and the PROJECT-STATUS battery.
- Whether brief v33 differs from brief v31 by only the three stated places. I relied on the branch's `brief.test.ts` reconstruction, which passes.
- The build, delta and reconciliation scripts under `docs/evidence/syzygy-ea4w-8/`, and the scenario counts (469 to 482). I re-ran none of them by hand, beyond the reconciliation `--check`.
- Collapsed-element scope, and heading and title exclusions, for v25 entries. These are pre-existing code paths, covered by `dossier-reading.test.ts`.
- What version 2.5 states about writing a participant's identity, read at its source (finding 9 is from the code and the scenarios).
- The bead comment on syzygy-fnry.18. [Observed] A hand-over line exists there, but I did not check that it fully meets the criterion.
