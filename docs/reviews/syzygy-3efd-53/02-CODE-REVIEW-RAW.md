# Review: syzygy-3efd.53 newcomer depth code
Verdict: REVISE
Reviewed commit: 2cd8ecfc769d1c63c19ba96e3e460a605aa0bd7f
Reviewer: fresh-context general-purpose agent, 2026-12-06

Subject: `origin/agent/syzygy-3efd.53` at `2cd8ecfc769d1c63c19ba96e3e460a605aa0bd7f`, diffed against merge-base `5c361c8b091f4c5ffed7d5c35d34c18916015a7e` (29 files, +2253/-33). Spec under test: `openspec/changes/dossier-newcomer-depth/proposed/polaris-generation/spec.md` at `8a5d39a053192ab3ff5223fb9c6060d53a968ee5`. I re-derived its sha256 with `git show 8a5d39a…:<path> | sha256sum` as `84dd80664588271eb10fb015d9e72fc10f13562de6075cc4a8d85791c387860d`, which matches the brief, and the file is byte-identical at the reviewed commit (`sha256sum`, same digest). `8a5d39a05` is an ancestor of the reviewed commit. Only evidence files, the mutant script, `newcomer-depth.ts` and its test changed between the spec commit and the head. [Observed]

## Checks run (all at the reviewed commit, in a detached worktree)

- `npm ci`, then `npm run check`: typecheck passed; unit tier 280 files, 6630 passed, 1 skipped, exit 0. [Observed]
- The integration-tier dossier files that touch this change, run by name: design-review, newcomer-depth, newcomer-probe, newcomer-probe-run, reading-depth, render, review-reach, review, state-figures and status. 12 files and 503 tests passed. (The name filter matched two extra files.) [Observed]
- `apps/three-surface-poc/src/polaris-generation/dossier-render-provider-golden.test.ts`: 2 of 2 pass. `git diff --quiet 5c361c8b0 HEAD -- apps/` reports no change under `apps/`. [Observed]
- `python3 scripts/check_spec_reconciliation.py --check`: "8 of 8 predicates without FAIL; PASS". [Observed]
- `python3 scripts/check_governance.py`: "22 OK, 17 WARN, 0 FAIL (39 checks)". [Observed]
- Mutation records: I re-ran `docs/evidence/syzygy-3efd-53/newcomer_depth_mutants.py` at the head for M07, M26 and M29. All 3 were killed, as `newcomer-depth-mutants-r4.json` records. Each record stores `old`/`new`/`commit`/`command`. r4's `commit` is `d053e295b`. Between that commit and the head, only the evidence files and the script changed. The records are re-runnable. [Observed]

## Clause-by-clause map (rule 8)

| Clause (quoted from the 2.98 paragraph) | Code | Test |
|---|---|---|
| "each question of the newcomer reader probe SHALL carry a reading depth … 30-second read for purpose, beneficiary, central thesis and an uncertainty …; the 5-minute read for important capabilities and a limit; and everything for one architectural choice" | `newcomer-depth.ts:19-27`; `newcomer-probe.ts` `newcomerQuestions` (throws on a missing depth) | `newcomer-depth.test.ts:40` |
| "The packet's format SHALL be `polaris-dossier-newcomer-packet/2`. Each of its questions SHALL carry `depth` … and `read`" | `newcomer-probe.ts:30`, `newcomerQuestions` | `newcomer-depth.test.ts:53`, `newcomer-probe.test.ts:42` |
| "A depth wrapper is a `div` element whose `class` attribute holds the token `depth` or that carries a `data-depth` attribute" | `newcomer-depth.ts:30-46` (`TOKEN`, `attribute`, `wrapperOf`) | `newcomer-depth.test.ts:80,100,109` — see finding 1 |
| "`readingDepth` holding `marked` … and `copies`, a list of two entries in the order depth 1, depth 2, each holding `depth`, `read` and `files`" | `newcomer-probe.ts` `buildNewcomerPacket` (`readingDepth` member; `SHORTER_DEPTHS` order) | `newcomer-depth.test.ts:121,145,152` |
| "one copy of each packet page that holds a wrapper of a deeper depth … in the packet's page order … `path`, `sha256` and `content`: the page with each such wrapper removed" | `depthView` (`newcomer-depth.ts:62-90`); `view.removed > 0` gate | `newcomer-depth.test.ts:68,74,85,121` |
| "absent or is not 1, 2 or 3 … does not close, or … a `div` end tag closes no open `div`, SHALL leave the packet unbuilt, with why, at `review-packet`, `review-check` and render alike" | `depthView:71,81,86-87`; `stage: 'depth'` in `buildNewcomerPacket`; callers `review-packet.ts:399`, `review.ts:83`, `render.ts:371-373` | `newcomer-depth.test.ts:91,100,157,165` (builder level only — finding 5) |
| "The criteria SHALL also tell the reader to answer each question from its own read alone …" | `newcomerCriteria`, the third string | `newcomer-depth.test.ts:53`; M21 |
| "Syzygy SHALL refuse, as an unresolved reference, a citation of a question set at the 30-second or the 5-minute read whose section is not a section of that read's copy of the page" | `newcomer-probe.ts:226-234` | `newcomer-depth.test.ts:186,194,199` — 5-minute arm untested, finding 2 |
| "`(by read: ` … `, and no page marks a reading depth, so every read was the whole page` … `)`" | `newcomerStatusItem`; `readResultWords`/`newcomerReadResults` | `newcomer-depth.test.ts:213,228`; `newcomer-probe-run.test.ts:84` |
| "each per-question item … SHALL follow its question's label with `(read for ` and its read's string and `)`" | `newcomerAnswerItems` | `newcomer-depth.test.ts:238`; `newcomer-probe.test.ts:131-132` |
| "`syzygy dossier status` SHALL state the same figures by read, Inferred" | `status.ts:145-149` | `newcomer-probe-run.test.ts:101` |
| "While no newcomer answers count, the region, review-page and machine-view lines SHALL be those of version 2.82, unchanged" | unchanged non-counting branches of `newcomerStatusItem`/`newcomerAnswerItems` | `newcomer-depth.test.ts:251`; golden files unchanged and passing |
| "Grading is unchanged: every grade stays Unknown" | `GRADE_WORDS`/`not-graded` unchanged | `newcomer-probe.test.ts:128` |
| "that the reader answered each question from its own read … is Inferred, and the review-check report SHALL say so" | `review.ts:131` (`NEWCOMER_INFERRED`), emitted at `review.ts:296` | none — finding 4 |

Egress: every copy's `content` is `parts.join('')` of `html.slice(...)` ranges of a packet page (`newcomer-depth.ts:74,88`). The only new prose is the fixed criteria string and the fixed `read` words. The copies are byte-subsets of pages the packet already carries, so nothing new leaves the machine. [Observed by reading the code]

Determinism: pages are sorted by code unit, the copies iterate `SHORTER_DEPTHS` and that page order, and the bytes are `JSON.stringify(…, null, 2)` with no clock or random input. `newcomer-depth.test.ts:174` and the literal-byte tests pin it. [Observed by reading; Inferred for byte equality across platforms]

Rendered pages: the change adds no script or element to any rendered page. The copies live only in the packet. [Observed: no file under `apps/` and no renderer changed]

## Parser probe (scratch harness, `depthView(html, 1)`, run with node 24 `--experimental-strip-types`)

Handled correctly [Observed]: double-quoted, single-quoted (`<div data-depth='2'>`) and unquoted values; whitespace and newlines around `=` and in `</div >`; uppercase tag name with a lowercase attribute (`<DIV data-depth="2">`); nested wrappers (2 in 1, 3 in 2); a wrapper in a comment; an HTML-escaped wrapper in `<pre><code>&lt;div …&gt;`; `</div>` inside `<script>` and `<textarea>`; an entity value (`&#50;`, refused); a stray `</div>` (refused); an unclosed wrapper (refused); and duplicate `data-depth` (the first wins, as in HTML).

Leaks, where deeper content stays in the 30-second copy with no refusal [Observed]:
- `<DIV DATA-DEPTH="2">DEEP</DIV>`: copy unchanged, `removed: 0`, `marksDepth` false.
- `<div CLASS="depth">DEEP</div>` with no data-depth: not refused, though it is a wrapper with an absent depth.
- `<div/data-depth="2">` and `<div class="x"data-depth="2">`: not recognised.
- `<div><div data-depth="2"><xmp></div></xmp>DEEP</div>`: the content `</xmp>DEEP` is kept.
- `<div><div><div data-depth="2"><span title="</div>">DEEP</span></div></div>`: `DEEP` is kept. A `</div>` inside a non-`div` attribute value closes the wrapper early.
- `<div title="a data-depth=1 " data-depth="3">DEEP</div>`: depth read as 1 from inside the title value.

Over-removal, fail-safe for leakage but a fidelity loss [Observed]:
- `<div data-depth="2">DEEP</div x>SHALLOW</div>` removes `SHALLOW`.
- `<p title="<div data-depth='3'>">` is refused as an unclosed wrapper.

The only emitter today is `apps/three-surface-poc/src/polaris-generation/dossier-site.ts:1627`, `<div class="depth" data-depth="${depth}">`, which uses none of these forms. So current renders are not affected. [Inferred]

## Findings

1. **blocking** — `packages/polaris-dossier/src/newcomer-depth.ts:31` (`attribute`, flag `'u'` only, and `(?:^|\s)` before the name).
   - Problem: HTML attribute names are ASCII case-insensitive, and the browser's own `[data-depth="2"]` selector (`dossier-site.ts:2400`) matches `DATA-DEPTH`. A `div` carrying `DATA-DEPTH="2"` or `CLASS="depth"` is a depth wrapper under the clause "a `div` element whose `class` attribute holds the token `depth` or that carries a `data-depth` attribute". The walker treats it as a plain `div`, so a deeper part reaches the 30-second copy and nothing is refused. A `CLASS="depth"` wrapper with no depth is likewise not refused, which breaks the clause "a depth wrapper's `data-depth` is absent … SHALL leave the packet unbuilt". The same miss occurs when the name follows `/` or a closing quote with no whitespace (`<div/data-depth="2">`, `class="x"data-depth="2"`).
   - Repair:
     - Compile `attribute` with `'iu'`.
     - Allow `^`, whitespace, `/` or a closing quote before the name.
     - Better: tokenize the attribute list properly (name, then optional `=`, then value), so that a name inside another attribute's quoted value is never read. That also fixes the `title="a data-depth=1 "` case.
     - Add literal tests for the uppercase, slash and no-space forms.
   - [Observed] (probe output above)

2. **blocking** — `packages/polaris-dossier/src/newcomer-probe.ts:230`; tests in `packages/polaris-dossier/src/newcomer-depth.test.ts:179-205`.
   - Problem: the spec makes the citation check cover "a question set at the 30-second or the 5-minute read", and its falsifier names "a citation outside its question's read that counts". No test has a 5-minute question cite a section that only the everything read shows. My mutant R1 (`depth === 3 ? undefined` → `depth >= 2 ? undefined`, which switches the check off for every 5-minute question) survived: 91 of 91 tests passed.
   - Repair: put a section inside a `data-depth="3"` wrapper in the fixture. Assert that `limit` (or `important-capabilities`) citing it is refused, with the literal detail naming `5 minutes`, and that `architectural-choice` citing it is admitted.
   - [Observed]

3. **note** — `packages/polaris-dossier/src/newcomer-depth.ts:30` (`TOKEN` raw-text alternation).
   - Problem: only `script|style|textarea|title` are skipped as raw text. In `xmp`, `iframe`, `noembed`, `noframes` and `noscript`, and in any non-`div` attribute value, a `</div>` or `<div …>` is read as a tag. A `</div>` there closes a wrapper early, and deeper content leaks into the shorter copy without refusal when the page also leaves an ordinary `div` open; HTML allows that, and the spec refuses only unclosed *depth* wrappers. The design scopes the walk to the renderer's emitted form (design.md D3), so this is a hardening note, not a current defect.
   - Also: no test pins the `textarea`/`title` arms. My mutant R2 (drop `|textarea|title`) survived, 91 of 91.
   - Repair, either of:
     - skip every start tag whole (`<[a-z][^>]*>` with quoted values) before matching `</div>`, and add the remaining raw-text elements; or
     - refuse a page holding any raw-text element other than script and style, and a `<`/`>` inside an attribute value.
   - Then add a test for each arm.
   - [Observed] (probe and R2)

4. **note** — `packages/polaris-dossier/src/review.ts:131`.
   - Problem: the clause "the review-check report SHALL say so" is implemented as a new `NEWCOMER_INFERRED` entry, but no test pins it. `grep -rlF "from its own read (30 seconds"` over `packages/` and `apps/` finds only `review.ts`. Deleting the line would pass every test. [Inferred survival; Observed absence by that one fixed-string sweep]
   - Repair: assert the review-check report's `inferred.basis` holds the line, in `review.test.ts` or `newcomer-probe-run.test.ts`.

5. **note** — Refusal "at `review-packet`, `review-check` and render alike".
   - Problem: the tests cover the refusal at `buildNewcomerPacket` (`newcomer-depth.test.ts:157,165`). No CLI-level or render-level test drives an unbuilt-by-depth packet through `review-packet`, `review-check` or `render` and reads the "why". All three call the same builder (`review-packet.ts:399`, `review.ts:83`, `render.ts:371`), so this is Inferred to hold.
   - The spec's exception — "where the packet is left unbuilt by a depth wrapper the why the region states names that wrapper" — is likewise unpinned at render.
   - Repair: add one render test with an unclosed wrapper that asserts the region line `none counts (the newcomer packet is not built: … depth … wrapper …)`, and one `review-packet` refusal test.
   - [Inferred]

6. **note** — `packages/polaris-dossier/src/status.ts:145-149`.
   - Problem: the status line's by-read figures drop any frozen answer whose `questionId` is not a known question, while `answered of list.length` still counts it. A tampered or older answers file could therefore show by-read totals that disagree with the headline count. The answers were validated when checked, so this is defensive only.
   - Repair: state the by-read figures only when the seven known ids are present exactly once; otherwise say Unknown.
   - [Inferred]

7. **note** — `docs/evidence/syzygy-3efd-53/newcomer_depth_mutants.py:44-48`.
   - Problem: `outcome` is `killed` for any non-zero vitest exit, including a transform or syntax error that the mutant introduces. M27 is the closest case (`wrapper === undefined && typeof wrapper === 'object'`). It is valid TypeScript, and I re-ran 3 records and saw only assertion failures, so the records I checked are sound.
   - Repair: record a kill only when the vitest summary shows a failed test (`Failed Tests` or `Tests … failed`), not merely a non-zero exit.
   - [Observed for M07, M26, M29; Inferred for the rest]

## Own mutants (rule 6)

| Id | Fragment (old → new) | Outcome |
|---|---|---|
| R1 | `newcomer-probe.ts`: `const shown = depth === 3 ? undefined :` → `const shown = depth >= 2 ? undefined :` | SURVIVED, 91/91 pass (finding 2) |
| R2 | `newcomer-depth.ts`: `<(script\|style\|textarea\|title)\b` → `<(script\|style)\b` | SURVIVED, 91/91 pass (finding 3) |
| R3 | `newcomer-depth.ts`: `cursor = at + match[0].length;` (in the cut branch) → `cursor = at;` | killed, 3 failed |
| R4 | `newcomer-depth.ts`: `if (depth === null) return classed ?` → `if (depth === null \|\| depth.index > 0) return classed ?` | killed, 12 failed |

Command: `npx vitest run` over the four test files the evidence script names, at the reviewed commit. Two of four were killed.

## Not verified

- The integration and e2e tiers as a whole (`npm run check:all`), and the PROJECT-STATUS battery. Only the named dossier files and the provider golden were run outside the unit tier.
- Byte determinism of packet `/2` across two independent processes or platforms. It was read from the code and from the in-process digest tests only.
- The 27 recorded mutants other than M07, M26 and M29, and rounds r1 to r3.
- That the review-check JSON actually emits the new Inferred line (read from the code, not run).
- The prior spec review's disposition, beyond its subject digest and finding list.
- Whether any operator path feeds hand-edited HTML into the packet. That would turn findings 1 and 3 from latent into live; I read `render.ts` and `review-packet.ts` only far enough to see that they pass rendered or stored site files.
