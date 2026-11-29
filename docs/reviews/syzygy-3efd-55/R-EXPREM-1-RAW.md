# Review: syzygy-3efd.55 example premise 2.71 and code
Verdict: REVISE
Reviewed commit: 4becf7e82b3a249149f39234f2a9539cccbacba0
Reviewer: fresh-context general-purpose agent, 2026-11-30

Subject: origin/agent/syzygy-3efd.55 at 4becf7e82b3a249149f39234f2a9539cccbacba0, diffed against merge-base 2f469ec2fec594c92bc940e93e7d6a33f566062f (7 commits, 23 files). Worktree /home/orca/.tmp/rv55, TMPDIR /home/orca/.tmp/r55t.

## Runs

- [Observed] `npm ci`: exit 0. `npm run check`: exit 0, 265 test files passed, 6292 tests passed, 1 skipped.
- [Observed] `npm run check` runs the unit tier only. `packages/polaris-dossier/src/running-example.test.ts` is in the integration tier (`vitest.tiers.ts:121`), so I ran it separately with review.test.ts: `npx vitest run --project integration` on both files gave 2 files and 128 tests passed.
- [Observed] `python3 scripts/check_spec_reconciliation.py --check`: "7 of 7 predicates without FAIL; PASS".
- [Observed] `python3 scripts/check_governance.py`: "22 OK, 17 WARN, 0 FAIL (39 checks)".
- [Observed] Census: `scripts/count_polaris_effective_scenarios.py` derives "39 requirements, 770 scenarios", which matches PROJECT-STATUS.md. Counting `^#### Scenario:` gives 440 in the 2.71 proposed spec and 438 in the 2.69 predecessor, which matches D1 and the A-369 row (438 to 440, 768 to 770).
- [Observed] Uniqueness: I swept all 512 `refs/remotes/origin/*` other than the subject branch for `| A-369 |` in AGENT-ADOPTIONS.md and for `version 2.71` in any `openspec/changes/*/proposed/polaris-generation/spec.md`. There were 0 hits. The same predicate on the subject branch finds both, so the sweep works. `git ls-remote --tags origin` has no tag containing `v2.71`, and no local tag matches either.
- [Observed] Provider golden: `git diff --stat 2f469ec2f 4becf7e82 -- apps/three-surface-poc/src/polaris-generation/` is empty, so the golden test and its JSON are unchanged.
- [Observed] Rule-6 mutations: 5 mutants, each applied and then restored by `/tmp/claude-999/-home-orca-orca-projects-syzygy/3d4cd646-c290-41a4-85c0-46de9eaad6be/scratchpad/mut55.py`. Each was run against running-example.test.ts (integration project). M1 and M2 were also run against derive.test.ts (unit).
  - M1, class: `underExample` dropped from `isPremisePath`. Killed (unit: 3 failed; integration: 1 failed).
  - M2, class: the `vendored-path` exclusion dropped. Killed (unit: 2 failed; integration: 1 failed).
  - M3, check-only gating: render.ts:232's re-check also pushes `premiseFindings`. Killed (integration: 1 failed, the stored-draft render test).
  - M4, missing path: `typeof cited === 'string' && isPremisePath(cited)` changed to `typeof cited !== 'string' || isPremisePath(cited)`, so a citation with no string path counts as a premise file. **Survived** (32 of 32 passed). See finding 4.
  - M5, an unresolved or uncited first step is no longer skipped. Killed (integration: 4 failed).
- [Observed] Trial revert of A-369. Both forms named in the row fail to reach 0 FAIL. See finding 1.

## Findings

1. **Blocking.** `.syzygy/governance/decisions/AGENT-ADOPTIONS.md:164` (A-369, revert column).
   - [Observed] The row's first command, `git revert fad672560c89edd439fa14dfd6de7834c725e054`, does not apply at the branch head. It conflicts on `docs/evidence/syzygy-3efd-55/example_premise_delta.py`, `openspec/README.md`, `SEMANTIC-DELTA.md` and `design.md`, because the later commit 4becf7e82 edits them. A rebase-merge carries 4becf7e82 along, so the conflict follows it [Inferred].
   - [Observed] I simulated the row's withdrawal form: the tree restored to the merge-base, files added by the branch removed, and AGENT-ADOPTIONS.md kept as at the head. `check_governance.py` then gives "21 OK, 17 WARN, 1 FAIL". The FAIL is CG-1b: `AGENT-ADOPTIONS.md -> docs/evidence/syzygy-3efd-55/premise-mutation-2026-11-30.json`. The row cites the mutation evidence as a code-span path, and the revert deletes that file. The spec link survives because it is a commit-pinned URL.
   - [Inferred] Other rows cite `docs/evidence/` by code span too (41 occurrences in the ledger), so this may be an inherited pattern. It still fails the stated criterion.
   - Repair: cite the evidence file by a commit-pinned URL, as the spec link already is. Alternatively, make the withdrawal recipe keep the evidence file. Name a revert command that applies, for example the merge revert alone, or a revert of the full commit range. Then re-run the trial and confirm 0 FAIL.

2. **Blocking.** `openspec/changes/dossier-example-premise/proposed/polaris-generation/spec.md:416` (the 2.71 paragraph) does not say what happens to an excluded or secret cited path.
   - [Observed] The structure record leaves secret paths out first, before any rule runs (`derive.ts` `deriveStructure`: `if (secretOrUnder(segments, isSecretPath)) { secretPathsLeftOut++; continue; }`). `isPremisePath` (`derive.ts:129`) consults no secret detector and no screening outcome.
   - [Observed] The paragraph says a premise file is judged "by the path alone under the rules of the structure record". It says nothing about a cited path that a secret detector matches or that screening excludes. Those are exactly the paths the record itself never classifies.
   - [Inferred] Today a premise that cites, say, a screening-excluded `tests/…` file passes the premise rule on its name, and nothing in the clause states that outcome.
   - Repair: add one sentence, and a scenario clause, that states the outcome for a cited path that screening excludes or a secret detector matches. Either it is still classed by its path alone, or it never names a premise file. Pin the chosen outcome with literal tests.

3. **Note.** Same paragraph, spec.md:416: a cited path that is absent from the record or the tree gets no outcome in this clause.
   - [Observed] check.ts:67 already reports "every cited path a blob at the pinned revision". So an absent path draws an earlier finding and the draft does not pass. It is not a silent pass.
   - [Observed] Even so, the 2.71 paragraph classes the absent path by name and may report no premise finding beside that earlier finding.
   - Repair: add one sentence that the class is read from the path whether or not the path is in the tree, and that a path that is not a blob is reported by the earlier citation finding.

4. **Note.** `packages/polaris-dossier/src/running-example.ts:186`: mutant M4 survived.
   - [Observed] A citation whose `path` is missing or is not a string is skipped. That matches the clause ("where no citation of that paragraph names a premise file"). But no test pins it: inverting the guard passes all 32 integration tests.
   - [Inferred] Such a draft already draws a `schema` finding at the citation's path, outside `$.example`, so the overall outcome is "findings" either way. The premise finding is still present or absent depending on the guard.
   - Repair: add a literal test where `e1`'s only citation lacks `path`. Expect the schema finding plus the premise finding, or whatever the clause is amended to say.

5. **Note.** The class literals are only partly enumerated. Spec.md:416 enumerates:
   - the example segments (`example`, `examples`, `sample`, `samples`, `demo`, `demos`);
   - the `docs-tree` names (`docs`, `doc`, `documentation`);
   - the three language names.

   It defines `tests-path`, `vendored-path`, `generated-path` and the language extensions (`.md`, `.markdown`, `.rst`, `.adoc`) by reference to rules "at their versions", without naming the version (v1 in `derive-rules.ts`).
   - [Inferred] The reference is exact enough to test, because the rules are versioned records.
   - [Observed] The criterion "every literal enumerated" is not literally met.
   - Repair: name each rule's version (v1), or list the extensions that count as documentation.

6. **Note.** `packages/polaris-dossier/src/running-example.test.ts:551`: the render scenario says the render "writes every page and `machine.json` byte for byte as version 2.69 writes them" (spec.md:2880). The test asserts only that the render returns `rendered`, plus the new check's finding.
   - [Inferred] Byte identity holds structurally, because render.ts never calls `premiseFindings` (M3 confirms the gating is tested). But the byte clause itself is not asserted.
   - Repair: compare the rendered pages' and `machine.json`'s digests against a literal digest set, or against a render of the unmutated `README.md` run. Alternatively, narrow the scenario's wording.

7. **Note.** `packages/polaris-dossier/src/derive.ts:132-133` duplicates `vendoredOrGeneratedPath` (`derive.ts:157-162`) line for line. Repair: call `vendoredOrGeneratedPath(path)`. [Observed]

8. **Note.** `openspec/changes/dossier-example-premise/SEMANTIC-DELTA.md:3` and `proposal.md:3` still say "Candidate … No adoption is claimed", while the same branch adds row A-369 and `tasks.md:7` marks the row done.
   - [Observed] The 2.69 package carries the identical sentence, so this is the house template.
   - Repair (optional): mark the sentence as written at fad672560, before the adoption commit, or route the reader to A-369.

## Clause conformance (quoted)

- "set apart by neither `vendored-path` nor `generated-path`": derive.ts:132-133 returns false on a vendored or generated segment and on a generated basename or suffix. Killed by M2. [Observed]
- "matches `tests-path`; has a directory segment, its basename aside, that is `example` … `demos`": `isTest || underExample`, where `underExample` reads `segments.slice(0, -1)`. Killed by M1. [Observed]
- "has more than one segment and a first segment that rule `docs-tree` names": `segments.length > 1 && DOCS_TREE.topLevel.includes(segments[0])`. Unit cases `docs` → false and `src/docs/x.go` → false. [Observed]
- "an extension that rule `language-by-extension` names Markdown, reStructuredText or AsciiDoc": `PREMISE_DOCUMENT_LANGUAGES`. Unit cases `notes.txt` → false and `GUIDE.adoc` → true. [Observed]
- "draws none of the findings the paragraph above reports at `$.example.steps[0]`": the guards `found === undefined || !citedInferred || sectionPage === null`. Killed by M5. [Observed]
- "It follows every finding of the paragraph above and precedes the identity-screening findings of version 2.57": check.ts pushes it after `exampleFindings` and before `withheldIdentityFindings`. Tested by the coverage-then-premise ordering assertion. [Observed]
- "It is check's alone: the render's re-check … never this one": render.ts:232 does not call it. Killed by M3. [Observed]
- The literal detail string matches the spec. Conformance values in both test files are hand-written literals, and the derive.test.ts table carries every path the spec scenario names. [Observed]
- SEMANTIC-DELTA shows 2.66's sentence before and after, as an amendment ("Version 2.66's deferral, amended"). D4 states the check-only decision with one scenario per case. [Observed]
