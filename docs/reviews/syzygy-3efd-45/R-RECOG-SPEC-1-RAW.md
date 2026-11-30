# Review: syzygy-3efd.45 declarative recognizers spec 2.72
Verdict: REVISE
Reviewed commit: cd26daa86b790c7cd39b7c59e44e47440bef4e57
Reviewer: fresh-context general-purpose agent, 2026-11-30

Scope: the spec commit `cd26daa86` alone (the only commit on `origin/agent/syzygy-3efd.45` past `origin/main` at review time), package `openspec/changes/dossier-declarative-recognizers/` (README, proposal, design D1-D9, SEMANTIC-DELTA, tasks, GOVERNING-DEPENDENCIES, proposed spec), the three build scripts in `docs/evidence/syzygy-3efd-45/`, and the wiring in `scripts/check_spec_reconciliation.py` and `scripts/count_polaris_effective_scenarios.py`. Paths below are relative to the package unless given in full; `spec.md` means `proposed/polaris-generation/spec.md`.

Summary: 3 blocking, 9 notes. No finding is owner-class: nothing in the text weakens secret detection or SEC-5's fail-closed rule (finding 12). The three blocking findings are gaps in outcomes or reachability, each repairable by one or two clauses.

## Findings

1. **Blocking. The YAML reader's refused forms (alias, anchor, explicit tag, merge key) and "the parser runs no code" are not stated for declarative recognizers.** `spec.md:74`.
   - [Observed] The new text says only that a body is parsed "by the reader the recognizers of versions 2.7 and 2.14 use for that format: ... one YAML 1.2 document under the core schema, a second document being `beyond-reader`", and that `beyond-reader` applies "where the reader met a form it does not read".
   - [Observed] The inherited rule at `spec.md:192` says a reader "MAY refuse an alias, an anchor, an explicit tag, a merge key or a second document as `beyond-reader`; which forms a recognizer's reader refuses is part of its rule". The 2.14 refusal at `spec.md:188` ("it refuses an alias, an anchor, an explicit tag and a merge key as `beyond-reader` for these recognizers as for a workflow") is scoped to `compose-file`, `kubernetes-manifest` and the workflow.
   - [Inferred] So for a declarative YAML recognizer the refused set is part of "its rule", and its rule does not state it. Whether aliases are expanded (the billion-laughs case, bounded only by the 1 MiB input, not by the expanded size) and whether an explicit tag such as `!!python/object` or a custom tag is refused are therefore unspecified. The text also says "a recognizer is data: a pack carries no code" (`spec.md:72`), which is about the pack, not about the parser. No sentence says that parsing constructs no typed object and runs no code (SEC-3).
   - [Inferred] A mutation that expands aliases or accepts a tag would not be falsified by any scenario or by the Falsifier line (`spec.md:2380`).
   - Repair: in paragraph 2, state that a declarative YAML recognizer refuses an alias, an anchor, an explicit tag (any `!` tag, core-schema ones included) and a merge key as `beyond-reader`, as the 2.14 recognizers do. State that a reader of any of the three formats yields only strings, numbers, booleans, nulls, dates (TOML), sequences and mappings, and constructs no other type and runs no code. Add one clause to scenario 2 (`spec.md:857`) or 3: a YAML candidate with `&a`/`*a` and one with `!!python/object` are each Unknown `unparsed`, `beyond-reader`. Add the matching Falsifier clause ("an alias is expanded or a tagged value is read").

2. **Blocking. `referenceTables` has no Unknown form for a pinned tree that cannot be listed.** `spec.md:76`.
   - [Observed] Every sibling derived member gives an outcome for that case: `manifestFacts` (`spec.md:194`, `{"format", "state": "unknown", "why": "the pinned tree could not be listed (<reason>)"}`), `importFacts` (`spec.md:206`), and the members at `spec.md:244, 250, 256, 262, 268`. `referenceTables` has no `state` member and no such arm. It is "derived from the tree listing check takes for its census" (`spec.md:74`).
   - [Inferred] Where the listing fails, the text gives no outcome. An implementation can omit the member, which reads exactly as "no selected pack declares a recognizer", or emit empty tables, which read as complete. Either way the result is not Unknown (VIS-2). The selection also depends on the structure record's traits, and the text does not say what a format-3 pack selected without a trait rule gets when there is no record.
   - Repair: give the member `"state": "derived"` and an arm `{"format": "polaris-dossier-reference-tables/1", "state": "unknown", "why": "the pinned tree could not be listed (<reason>)"}`, present wherever a selected pack declares a recognizer. Also state what selection is used when the structure record is not derived. Add a THEN clause for it in scenario 2 or 4.

3. **Blocking. The text names no means by which a format-3 pack is selected, so scenarios 1 to 3 have no reachable case under CC-SPEC-4.** `spec.md:72`, `spec.md:851-867`, `spec.md:2376`.
   - [Observed] The text states that no pack this Syzygy ships is of format 3 (`spec.md:72`), and the proposal's non-goals exclude "a pack read from a file at run time, or written by an operator" (`proposal.md:56`). The words "fixture pack" occur 0 times in `spec.md` (Python count). The fixture-pack proof lives only in `design.md:139` (D7), which is not the requirement.
   - [Observed] CC-SPEC-4 requires a "reachable/producible case ... using means the requirement names" (`SPECIFICATION-ACCEPTANCE-POLICY-CANDIDATE.md:197-199`).
   - [Inferred] As written, the selection in scenarios 1 to 3 ("a selected pack of format `polaris-dossier-shape-pack/3`") cannot be produced by any means the requirement names.
   - Repair: add to the Case line (and one sentence in paragraph 1) that the pack set check selects from is injectable under test. A fixture pack of format 3, validated by the same refusal rules as a shipped pack and given its own trait rule, is supplied with the Redis-shaped synthetic fixture plus the added command files. State that no product path accepts such a pack.

4. **Note. No nesting-depth bound or outcome is given for any of the three formats.** `spec.md:74`.
   - [Observed] The inherited readers bound a body at 1,048,576 bytes (`spec.md:194`) and state nothing about nesting depth for JSON, TOML or YAML. Only the HCL reader has a depth statement (`spec.md:188`, "at least 256 levels"), and the check-record reader has one (16 levels, `spec.md:194`, about records, not bodies).
   - [Inferred] Version 2.7 read only fixed basenames (`package.json`, `Cargo.toml`, workflows). A pack-declared pattern widens which files are parsed, so a 1 MiB body of nested `[` is now easier to reach. Whether it is `beyond-reader`, `syntax`, or a crash of check is not stated.
   - Repair: state a depth (for example, a value nested deeper than N levels below the root is `beyond-reader`), or state that the reader reads any depth within the 1 MiB bound without failing check. Add it to the Case line's variations.

5. **Note. An explicit `null` column value is a `field-type` fault for the whole file, which design D3 does not say.** `spec.md:74`, `design.md:88`.
   - [Observed] The spec says a cell is "null where the row's mapping has no such member", and that it is `field-type` "where a column's member is present and is not a string". D3 says "A cell is a string or null".
   - [Inferred] A JSON `"since": null` or YAML `since: ~` is therefore present and not a string, so the whole file is Unknown. That is plausibly intended (fail closed), but D3 reads as though null is admitted, and no scenario fixes the outcome.
   - Repair: say it in the text ("a member present with the value null is not a string and is `field-type`") and in D3's cost bullet, or admit null as an absent cell. Add one clause to scenario 2 either way.

6. **Note. "An empty table means that no file matched" is false under the text's own rules.** `spec.md:76`, `design.md:117`.
   - [Observed] `complete` is true exactly when `secretPathsLeftOut`, `unknown` and `valuesLeftOut` are all 0 (`spec.md:76`), and set-apart paths do not count (`design.md:115`).
   - [Inferred] So a complete table with no row also arises in two cases where files matched: every candidate is set apart, or every file parses with an empty rows mapping (`{}`), which yields Inferred files with 0 rows. In both, `candidates` > 0.
   - Repair: replace the sentence with "a complete table with no row means that no file read declares a row under the named field, never that a file failed", and keep `candidates` 0 as the no-match signal.

7. **Note. No byte bound is given for `referenceTables` or for the report it enlarges.** `spec.md:76`.
   - [Observed] Rows are capped at 1,000 per table and files at 100. A row holds up to 9 strings of up to 256 code units each, plus a path of up to 512. A pack holds up to 8 recognizers, and several packs may be selected. The import-facts and manifest-facts members state byte bounds (`spec.md:206`: "fewer than 2,000,000 bytes"; "fewer than 15,000,000 bytes").
   - [Inferred] By arithmetic, one table can reach roughly 1,000 × (9 × 256 × up to 6 bytes escaped + 512) ≈ 14 MB. The text gives no bound, and no outcome when the report would pass one.
   - Repair: state a per-member byte bound and its spill rule (entries past it counted in `rowsNotListed`), as `importFacts` does, or state the derived worst case and why it is acceptable.

8. **Note. Overlapping candidates are not addressed, and aggregate reads are unbounded.** `spec.md:74`.
   - [Observed] Version 2.14 states "No path is a candidate of two recognizers" (`spec.md:186`) for the manifest recognizers. The new text says nothing about a path that two declarative recognizers match, or that a declarative and a manifest recognizer both match.
   - [Inferred] The text allows both, so a file can be read and parsed once per recognizer. Each pack's reads are bounded by 8 × 100 files × 1 MiB, but the total across packs is not stated.
   - Repair: state that overlap is allowed and each recognizer reads independently, or forbid it. Optionally give a run-level read bound.

9. **Note. Some literals are unbounded or unstated.** `spec.md:72`.
   - [Observed] `id` (and so `key`, which is "in `id`'s grammar") has a character grammar but no length bound. Member names and path patterns do have one (256 and 512 code units). `columns` is "at most eight", so zero columns are admitted but not said to be. `rows` entries are not said to be distinct, which may be intended.
   - Repair: give `id` a length bound (for example 1 to 64), and say that `columns` may be empty, giving a key-only table.

10. **Note. A row's lines are under-defined for TOML.** `spec.md:74`.
    - [Observed] A row's lines are "those of the entry's key and value, as a `job` fact's are". `job` is a YAML fact, and the 2.14 span list (`spec.md:190`) defines spans for its own facts only.
    - [Inferred] In TOML the rows mapping's entry may be defined by a `[t.GET]` header, by dotted keys, or across non-contiguous lines (`[t.GET]` with `[t.GET.sub]` later). In those cases "the entry's key and value" names no single contiguous range.
    - Repair: state the TOML span, for example from the entry's header or key line through the last line of any key under it, or `[first, last]` over all its lines, contiguous or not. Fix one case in the scenarios.

11. **Note. TOML, YAML and the path-pattern edge cases are covered only in the Validation lines.** `spec.md:851-873`, `spec.md:2376`, `spec.md:2380`.
    - [Observed] All four scenarios use JSON. None has a pattern case where `*` would need to match zero characters (`src/commands/.json`), a path one segment deeper (`src/commands/x/y.json`), over-read-limit, or `rowsNotListed`. The Case and Falsifier lines do name these.
    - [Inferred] That meets the bar formally, but the grammar's sharpest rule (`*` matches at least one character and never `/`) has no worked case.
    - Repair: add the two path cases to scenario 1's AND clause, and one TOML or YAML candidate to scenario 1 or 2.

12. **Note (positive, security). Secret screening is preserved, and nothing here is owner-class.** `spec.md:74`, `spec.md:863-867`.
    - [Observed] The text:
      - counts secret-matching paths (path or any directory prefix) first and never names, reads or parses them;
      - applies the set-apart rule;
      - reads through the pinned 1 MiB object reader;
      - refuses non-UTF-8 input (`not-utf8-text`);
      - runs the whole-body screen and parses "only a body the screen admits whole";
      - runs the 256-unit, control-character and text-detector checks over each row's key and every cell, leaving the row out and counting `valuesLeftOut`, and the value "appears nowhere on the report" (scenario 3);
      - makes such a table incomplete.
    - [Observed] Duplicate keys have outcomes (`duplicate-key` for read mappings, `syntax` for TOML/YAML elsewhere), and a U+FEFF lead is `syntax` by the inherited rule "As for every recognizer" (`spec.md:188`). Tables reach no check record, brief, page or provider byte.
    - [Inferred] So a cell can carry only a value from a body admitted whole, and it is itself detector-checked. This matches SEC-5 and does not weaken it.

13. **Note. Mechanical checks.**
    - [Observed] `declarative_recognizers_build_spec.py . <tmp>` reproduces `spec.md` byte for byte (`cmp` clean; sha256 `d4ba4d00...90cf3`, matching SEMANTIC-DELTA). `declarative_recognizers_delta.py .` regenerates `SEMANTIC-DELTA.md` byte for byte.
    - [Observed] `GOVERNING-DEPENDENCIES.json` is byte-identical to 2.69's.
    - [Observed] Scenario census, by two methods (Python prefix count and `grep -c -F`): the predecessor has 438 and the new text 442, with one requirement. `count_polaris_effective_scenarios.py` reports 768 with 2.72 pending, matching PROJECT-STATUS. [Inferred] 772 once the row lands, since only REQ-034 changes, by 4.
    - [Observed] `check_spec_reconciliation.py --check`: 7 of 7 without FAIL. R6 WARN names two PWB pins this commit does not touch. `check_governance.py`: 22 OK, 17 WARN, 0 FAIL (39 checks).
    - [Observed] Uniqueness, over all 443 origin heads (each fetched, 0 missing) and all tags from `git ls-remote origin` (1,805 refs):
      - no tag contains `2.72`;
      - `Candidate version 2.72`, `-v2.72` or `version 2.72` occur only on `agent/syzygy-3efd.45`;
      - no head's `AGENT-ADOPTIONS.md` holds a row `A-370` through `A-379`. `origin/main`'s last rows are A-364, A-365 and A-367.
    - [Observed] `check_spec_reconciliation.py --selftest` ends: `SELFTEST PASS: clean scratch copy and its signed- and adopted-addition variants pass; 895 of 895 mutants killed by their expected predicate; 308 of 308 controls held (commit cd26daa86b79)`.
    - [Observed] `drc_cases` (`scripts/check_spec_reconciliation.py:17488`) records four cases: `pending`, `prior-unavailable`, `modified-brief-sentence` and `vetoed`.
    - [Inferred] The selftest base cannot witness 2.72 effective; its docstring says so. The 772 figure is therefore not yet witnessed by the counter at this commit. Witness it with `count_polaris_effective_scenarios.py` at the adopting commit.
