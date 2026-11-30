# Review: syzygy-ea4w.8 glossary terms spec 2.76
Verdict: REVISE
Reviewed commit: 8ff27c756b314600e37191d3a0166ad3f31a2175
Reviewer: fresh-context general-purpose agent, 2026-11-30

Subject: `origin/agent/syzygy-ea4w.8` at 8ff27c756b314600e37191d3a0166ad3f31a2175, diffed against merge-base e8f3152b3d525c9e2a295f9c58da7f6edaf5b30e (13 files). Spec abbreviated S = `openspec/changes/dossier-glossary-terms/proposed/polaris-generation/spec.md` (sha256 90d6dfd235dd1241b6007b99e3bd381998236beb93d7e785ea16168e07135ffd). The five new paragraphs are S:464 (schema v25), S:466 (findings), S:468 (render), S:470 (`glossaryAdvice`) and S:472 (brief v33).

## Mechanical results

- [Observed] `glossary_terms_build_spec.py <worktree> <out>` reproduces S byte for byte (cmp equal).
- [Observed] `glossary_terms_delta.py <worktree>` rewrites `SEMANTIC-DELTA.md` with no change (`git status` clean; it printed "changed 0 kept 3238 scenarios 8").
- [Observed] `glossary_terms_wire_reconciliation.py`, run on a scratch root holding both scripts at e8f3152b3, with F0 at 72bd2086c and F1 at e8f3152b3 (the only commit between them that touches either script is 1de87a1d2, as its docstring says) and the subject digest 90d6dfd2…, produces `scripts/check_spec_reconciliation.py` and `scripts/count_polaris_effective_scenarios.py` byte-identical to the branch.
- [Observed] Census: 469 `#### Scenario:` headings in the 2.73 spec and 477 in S, with 1 requirement. `count_polaris_effective_scenarios.py` prints 39 requirements and 799 scenarios, which matches PROJECT-STATUS while 2.76 is pending. [Inferred] The figure 807 after adoption is 799 + 8. I did not run it with an adoption row.
- [Observed] `check_spec_reconciliation.py --check`: 7 of 7 predicates without FAIL, PASS, exit 0. R6 warns twice; both warnings are unrelated pre-existing PWB pins. `--selftest`: SELFTEST PASS, 919 of 919 mutants killed, 324 of 324 controls held, exit 0.
- [Observed] `check_governance.py`: 22 OK, 17 WARN, 0 FAIL (39 checks), exit 0.
- [Observed] Uniqueness: `git ls-remote origin` lists 1819 lines. I fetched every head, tag and `refs/pull/*` into a scratch bare repo, which gave 1243 distinct trees, and ran `git grep -F` on each for `version 2.76`, `A-374`, `local-draft-v25`, `brief-v33` and `glossary-terms-v2.76` under openspec, .syzygy, packages, scripts, docs and apps. All 11 hits are files of the subject branch itself. No `ls-remote` ref name contains `2.76`, `A-374`, `v25` (other than the unrelated `agent/tier4-dov25`) or `glossary-terms`.
- [Observed] Stored bytes: the diff touches no file under `packages/`, `apps/` or any fixture, so the provider golden and stored drafts are unchanged by this commit. The 13 moved files are the 3 evidence scripts, the 7 package files, the `openspec/README.md` row and the 2 rewired scripts. All of them are named by `tasks.md`, the package README, or the README's rollback steps.

## Findings

1. **blocking**: S:468. Link matching is incorporated by citing a bead, not by stating it.
   - Problem: "under the rules of syzygy-pdja.1 (an Inferred entry only, its first use in each section, never inside inline code, a quotation or a table)". [Observed] No version of REQ-034 states the pdja.1 rules: `grep pdja.1` over `openspec/` finds them only in this package. They exist only as code, at `apps/three-surface-poc/src/polaris-generation/dossier-site.ts:569-598`.
   - What is left unspecified: the word boundary (the code uses `(?<![\p{L}\p{N}_&;/.-])` and a lookahead), case sensitivity (exact forms), longest-first alternation for overlapping or prefix terms ("file" against "append-only file"), whether a heading or figure label is linked, what "section" means for the introduction and task routes, and that matching runs over HTML-escaped text.
   - For a term with punctuation (`I/O`, `C++`, `.NET`) these rules decide whether it links at all. A fresh reader cannot restate them (CC-SPEC-9 / CC-REV-4), and a bead is not a clause (AGENTS "Cite by identifier").
   - Repair: state the boundary class, case rule, longest-match and overlap rule, and the excluded contexts (code, quotation, table, heading) in S:468 itself. Add a scenario with a prefix pair and a punctuated term.

2. **blocking**: S:470 against design.md D6. "Reads no quotation" is false, and repository text reaches `glossaryAdvice`.
   - The rule reads "every string at a member named `text`, at any depth" of introduction, sections, deep dives and task routes. [Observed] A block's quotations are written inline in that same `text` member: `draft-schema.ts:395` says "`quotations` lists … the citation each `The project states: "…"` span in `text` is taken from". The same holds for `routeStep` at :469.
   - So the reader scans repository bytes. Design D6 ("It reads no quotation (repository text, not the author's names)") and S:470 ("a name listed is the author's own text") are both wrong as written.
   - Security consequence, under the .103 rule: `agent-texts.test.ts:181-198` makes every report member be classed `body`, `paths` or `own`. A member carrying blob-body strings is `body` and must be named in the brief's quoted-data sentence. As specified, `glossaryAdvice` would be wrongly classed `own`.
   - Repair, either way:
     - (a) Read only the text outside each `The project states: "…"` span, using the same span recognizer the quotation check uses, and say so.
     - (b) Keep reading the spans, class `glossaryAdvice` as repository text under .103, require the check-step sentence of brief v33 to name it, and drop "the author's own text".
   - In both cases, add a scenario: a capitalised run inside a quotation, used three times, is not advised, or is advised as quoted data.

3. **blocking**: S:470. The cap and withholding have no order, so the overflow outcome cannot be tested.
   - "the first 20 are listed and the rest counted in `undefinedNotListed`" and "a name that a secret detector … matches … is listed nowhere and counted in `undefinedWithheld`" leave three questions open:
     - whether withheld names are removed before the 20-cap, so the list is still 20 when more than 20 remain;
     - whether a withheld name past the cap is counted in `undefinedNotListed`, in `undefinedWithheld`, or in both;
     - whether the screen runs on all candidates or only on the listed prefix.
   - Repair: state the order (for example: screen every undefined name, withhold matches into `undefinedWithheld`, then order the rest and list the first 20, `undefinedNotListed` = remainder), state that the three counts partition the undefined names, and add a scenario with 21 or more names and one withheld inside the top 20.

4. **blocking**: S:470, last sentence. Failure is a silent absence, never Unknown.
   - "where computing the member fails, the report carries no `glossaryAdvice`". Then an author cannot tell "rule failed" from "not applicable".
   - CC-SPEC-5 says "what is not yet known renders Unknown with its reason, never silently omitted (VIS-2…)". The rule has no Unknown form at all.
   - Repair: on failure emit `{"rule": {...}, "state": "unknown", "reason": <one of a listed set>}`, and keep absence only for drafts that do not parse. Add a scenario.

5. **blocking**: S:468. Escaping of aliases is not stated.
   - The term is "exactly as the draft writes it, escaped", but the alias template `(also <alias>, <alias>)` says nothing about escaping.
   - An alias may legally hold `<`, `&` and `"`: S:464 forbids only backtick, asterisk and code points below U+0020. A conforming render could therefore splice raw markup into `<dt>`. [Inferred] The current code escapes everything through `escape()`, so this is a spec gap, not a code defect.
   - Repair: say each alias is escaped the same way as the term, and that the term-link `aria-label` and the Index carry the same escaped forms. Add an alias with `<` and `&` to scenario 1 or a new scenario.

6. **note**: S:464. The term and alias grammar is under-specified.
   - "1 to 80 characters" does not name its unit (code points or UTF-16 units).
   - "no character below U+0020" lets through U+007F, C1 controls (U+0080–U+009F), U+2028/U+2029 line and paragraph separators, and bidi overrides (U+202A–U+202E, U+2066–U+2069). D2 promised "line breaks and control characters" are excluded. Bidi overrides in a `<dfn>` can visually reorder a glossary title.
   - "neither begins nor ends with a space" covers U+0020 only, so NBSP can lead.
   - The folding rule's "each run of white space" does not name which white-space set.
   - Repair: name the unit (code points), forbid general categories Cc and Cf and Zl/Zp (or list ranges), and name the white-space set (Unicode `White_Space`).

7. **note**: S:466. The `<entry>` of a clash inside one item is undefined.
   - A finding fires for an alias equal to "an earlier member of its own item", but `<entry>` is "the earlier item's `id`", and in that case there is no earlier item.
   - Repair: say `<entry>` is the item's own id in that case, and add one scenario (term `AOF`, aliases [`aof`]).

8. **note**: S:466. "Bold-declared" reads `statement` only.
   - A bold span in `scope` declares nothing and goes unchecked, although `scope` renders beside the statement.
   - "line break" in the span grammar is not enumerated (LF only, or CR, CRLF and U+2028 too).
   - Repair: say `scope` is not read and why (or read it), and list the line-break code points.

9. **note**: S:464 against scenario S:"A term in an earlier schema". A missing term is a finding "at that member" or "at that item".
   - S:464 says "any other value is a `schema` finding at that member, and so is an item … without `term`". The scenario says "at that item". Neither states the path (`[i]` or `[i].term`).
   - Repair: state the path literally.

10. **note**: S:470. The capitalised-name rule has three more gaps beyond its stated literals.
    - (a) A sentence-initial word that is not a stop word is absorbed: "Running Fidelity Review …" yields the 3-word name "Running Fidelity Review", distinct from "Fidelity Review". So design D6's claim that the drop keeps "a sentence's first word" from making a candidate holds only for the 37 listed stop words.
    - (b) Whether names are counted exactly or folded is unstated (`Fidelity Review` against `Fidelity review` cannot both be runs, but `derive_rules` against `Derive_Rules` can both be code names).
    - (c) The code-span recognizer is a new, fourth reader beside the profile recognizer and the render's `prose()`. "text holding no backtick" admits an empty span, so ``` ``foo`` ``` reads as two empty spans with `foo` outside them, which differs from the render.
    - Repair: state exact-string counting (or folding), say what an empty span is, and either say the sentence-initial absorption is accepted (in design, residuals) or drop a run's first word at the start of a sentence.

11. **note**: S:470. A v23-or-earlier draft with zero terminology items gets no advice.
    - The member exists only "wherever the draft is of schema v25 or holds at least one terminology item". A pre-v25 draft with an empty glossary, the worst case, gets neither `termless` nor any advice.
    - Repair: emit `termless` with `entries: 0` for every earlier-schema draft that parses, or state the exclusion as a residual.

12. **note**: S:468 against design D8. "Every byte" is overstated for a v23 draft that carries `term`.
    - S:468 says such a draft keeps "the same bytes … of every record check writes", but the `field-version` findings replace `schema` findings. [Observed] `findings` is a member of `CheckRecord` (`agent-texts.test.ts:190`), so that draft's check record moves.
    - Repair: scope the byte claim to drafts that carry neither member.

13. **note**: design D8. Redefining v25 at the rebuild could reinterpret stored v25 drafts.
    - v25 is "a schema-v23 draft in every respect but one" until syzygy-3efd.41 lands. If the code lands first and v25 drafts are stored, rebuilding v25 as "v24 + term" changes what those stored drafts mean, and possibly their findings and bytes. D8 does not address it.
    - Repair: state that the code does not land before 2.74, or that the rebuild keeps a stored v25 draft valid and byte-stable (with a check).

14. **note**: design D5 and the bead's acceptance. [Inferred] The departure is justified and stated.
    - Bead criterion: "old drafts render with the id and an advisory (test both)". D5 keeps the id-derived rendering byte for byte and moves the advisory to check's report (`state: "termless"`).
    - The departure is stated in design D5 with its alternative and reason (a page sentence would move every stored draft's bytes), and scenario S:3278 tests both halves. That satisfies the intent: the author is told, and stored bytes are kept.
    - Gaps:
      - the advisory reaches only a session that runs check, so a stored dossier re-rendered without check carries none;
      - drafts with zero items get nothing (finding 11);
      - the bead's acceptance text still says "render".
    - Repair: comment on syzygy-ea4w.8 recording that D5 replaces "render … an advisory" with the check-report state, so the criterion is not read as unmet at close.

15. **note**: residuals in design and S:466 against S:472. Readers see literal asterisks.
    - Scenario 2's passing statement "The **AOF**, or **Append-Only File**, logs writes." renders `**` literally, because prose renders no bold (design Residuals). Brief v33 does not ask authors to bold, so the residual's sentence "the brief says bold declares a term" is not quite what S:472 says either.
    - Repair: have brief v33 say not to bold anything, or that bold is shown literally, and correct the residual's wording.

16. **note**: S:470. The secret screen of advice names is fail-closed as required (SEC-5: "screening cannot decide" → withheld). The page carries no new script (only `<dt>`, `<dfn>` and `<span>`). The member is written into no record or page.
    - Repair, after finding 2 is settled: state the agent-texts class of `glossaryAdvice` (`own` or `body`) in design, so the .103 sweep at code time has a stated target.

## Not verified

- I did not read the code of `check-model.ts` or `draft-schema.ts` to confirm that 2.73 reports the `schema` finding at the member path `[i].term`, which S:466 says the `field-version` finding replaces.
- Whether the five forms in S:468 equal the pdja.1 code forms exactly. The code builds them from `glossaryNameForms(name)`, which may give more than one base; I did not trace it.
- The figure 807 after adoption (not run with a row).
- The brief v31 baseline text that S:472 replaces.
- Doctrine VIS-2 and SEC-5 read via CC-SPEC-5's citation and the spec's own wording, not opened directly.
- No implementation tests run: the subject is specification only.
