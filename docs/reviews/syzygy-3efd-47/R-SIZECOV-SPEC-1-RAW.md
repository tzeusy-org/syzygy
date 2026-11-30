# Review: syzygy-3efd.47 size tiers and coverage spec (REQ-034 2.70)
Verdict: REVISE
Reviewed commit: 9fdb70f1849c7613de2f993b6b41501562206304
Reviewer: fresh-context general-purpose agent, 2026-11-29

Paths are relative to the repository root. `SPEC` is
`openspec/changes/dossier-size-coverage/proposed/polaris-generation/spec.md`.
Line numbers are at 9fdb70f18.

## Checks run in a detached worktree at 9fdb70f18

- [Observed] `python3 scripts/check_spec_reconciliation.py --check`: "7 of 7 predicates without FAIL; PASS".
- [Observed] `python3 scripts/check_governance.py`: "22 OK, 17 WARN, 0 FAIL (39 checks)".
- [Observed] `python3 scripts/check_docs_review_campaign_partition.py --check`: "partition PASS: denominator=1126; assigned=1126; ... unmatched=0; overlaps=0".
- [Observed] `python3 scripts/count_polaris_effective_scenarios.py --check`: "TOTAL: 39 requirements, 772 scenarios ... CHECK PASS: recomputed total 772 matches expected 772."
- [Observed] Census, second method: `grep -c -F '#### Scenario:'` gives 442 in SPEC and 432 in the 2.68 errata spec. 762 + 10 = 772.
- [Observed] `size_coverage_build_spec.py . <tmp>` reproduces SPEC byte for byte (cmp). `size_coverage_delta.py .` rewrites `SEMANTIC-DELTA.md` with no diff. The sha256 values are 83d8d777…a68b for SPEC and 85c377d8…a6faa6 for the predecessor, both as `SEMANTIC-DELTA.md:11` states.
- [Observed] The version is free. Over 504 `refs/remotes/origin/*`, a row `| A-366 |` appears only on `agent/syzygy-3efd.47-spec`. `git grep -E 'version 2\.70|-v2\.70'` over `openspec` and `AGENT-ADOPTIONS.md` hits only that branch. No tag matches `*v2.70*` or `*size-coverage*`.
- [Observed] The delta is additions only. "2989 of 2989 lines kept, 0 amended, 0 removed, 63 inserted" (`SEMANTIC-DELTA.md:15`). There is no explicit amendment, and findings 1 and 2 depend on that.

## Findings

1. **Blocking.** At SPEC:718-721 vs SPEC:270, 274 and 276, a carried scenario contradicts the new text, and nothing amends it.
   - Problem: the scenario "No size or object id derived for a private repository" (SPEC:718) is carried unchanged. Its THEN reads "neither the record, `machine.json` nor any page carries a size or object identifier of any blob". Version 2.70 puts the sizes of deep-read blobs of a private repository into `machine.json`'s `sizeMap` and onto `reference/coverage.html`. The private scenario (SPEC:3021-3025) has a total of 4000, which is `src/a.ts`'s size.
   - Problem, second clause: SPEC:44 says of derived structural facts that "no rule reads a file body, a size or an object identifier". The new rules read sizes, and the member's `state` is `"derived"` (SPEC:274). Whether the new rules are derived structural facts is left unsaid. [Observed] The delta records 0 amended lines, so neither clause is amended explicitly. That answers criterion 1b: yes, the size read contradicts existing clauses, and neither is amended.
   - Repair: amend SPEC:718's THEN to scope it to the structure record and its facts. For example: "…carries a size or object identifier of any blob, but the `sizeMap` member's deep-read sizes of version 2.70". Better still, follow finding 2's repair, after which no private size appears at all. Add one sentence at SPEC:44 or SPEC:270 saying the size rules are not derived structural facts and are exempt from "no rule reads … a size". List both as amended lines in `SEMANTIC-DELTA.md`.

2. **Blocking, near owner-class SEC-5.** At SPEC:270 (the private sentence: "there a size is read … only for a `deep-read` file, whose path the screen admits and whose body the authoring session reports it read") and `design.md:28`, the private fail-closed rule does not close.
   - Problem: the bound policy's code-structure rule (`.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v1.json:89`, also `POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json:89`) withholds from rendering, for a private repository, "the object id and size of a blob that is excluded or withheld on any ground (… a detector match on its path or its body, active content, a strict-UTF-8, NUL or resource-limit failure, or any other exclusion)". The policy's `privateSourceRules` (v1 line 39) adds "No detector, exclusion or private metadata rule is relaxed."
   - [Observed] Being deep-read does not show that a body was admitted. The `inspected` list is a free self-report. Check tests only that each path exists (`packages/polaris-dossier/src/check-derive.ts:367-368`). Doctrine D11 (`security.md`, SEC-5 bullet) says a dossier session's own raw reads are not screened.
   - [Inferred] So a private file whose body a detector matches, or that is active content or fails NUL or UTF-8, can be listed as inspected, and its size is then read, recorded and rendered. SPEC:270's last sentence admits this: "A body this rule does not read may still be withheld later … that later exclusion moves no file between bands". That is the case the policy forbids, and D4's rationale ("its path is admitted, and the authoring session reports reading its body") does not exclude it.
   - Plainly: rendering such a size relaxes the policy's private metadata rule. Under VIS-4 and AGENTS.md ("When unsure whether a change is owner-class, treat it as owner-class") it is near SEC-5, owner-class.
   - Problem, second sentence: SPEC:270's sentence "A blob's size is not secret-bearing: it is code structure under the policy's code-structure rule" restates the policy's classification more broadly than the policy does. For a private withheld blob, the policy says the size is *not* code structure.
   - Repair, option (a): in a private repository, size a deep-read file only where its body has been screened and admitted at this revision by Syzygy's own screen (for example, an admitted source in a check record), and otherwise count it with null bytes.
   - Repair, option (b): in a private repository, count every band by files alone, with null bytes. The total and tier are then always Unknown or "at least" nothing.
   - Repair, either option: delete or scope the "not secret-bearing" sentence to public repositories. Add a scenario: a private deep-read file whose body a detector matches has its size neither read nor shown.

3. **Blocking.** At SPEC:270 ("No size is ever shown for a withheld path, in either visibility, but as the withheld band's sum in a public repository") vs SPEC:272 (partition) and SPEC:3043-3047, the spec contradicts itself in a public repository.
   - Problem: in a public repository, a part's bytes include a withheld file's size. In the vendored-code tree, the `(root files)` part holds only `.env`, so its bytes are 50, which is `.env`'s size. The page scenario (SPEC:3043-3047) requires a partition row `(root files)`. [Observed] The policy permits this for a public repository, so this is not a security fault. But the spec's own sentence is false for its own scenario, and a test of that sentence over the page fails.
   - Repair, option (a): reword the sentence to "…but as the withheld band's sum, or within a part's bytes, in a public repository".
   - Repair, option (b): leave withheld bytes out of part bytes in both visibilities, so the part becomes `partial`.

4. **Blocking.** At SPEC:3037-3041 ("A part never names a directory a secret detector matches"), the scenario omits the repository's visibility and the bands, so its literals cannot be tested.
   - Problem: "marked over" needs `src/`'s known bytes of 1,100,000 to exceed 1,000,000. In a private repository with no discovery account, `src/a.ts` is derived-only and `src/keys/b.ts` withheld. The part's bytes would then be null or `unknown`, and the part would not be over. The literal holds only for a public repository, and only if `src/keys/b.ts`'s size counts. [Inferred] That file's path is under a detector-matched directory, so it is withheld.
   - Repair: begin the WHEN with "a public repository's pinned tree", and state the expected `bytes` (1100000) and `state` of the row.

5. **Blocking.** At `.syzygy/governance/decisions/AGENT-ADOPTIONS.md:163` (the revert column) and `README.md:25`, the revert command does not do what the row says it does.
   - Problem: the row says "`git revert 6bc89eb2f…` removes the version and unwires it". [Observed] 6bc89eb2f is the third spec commit. It changes 70 and removes 46 lines over 8 files, and 2 lines of `check_spec_reconciliation.py`. The package, the 3046-line spec, the scripts and the wiring were added by a1c3de08b and amended by 90d63a0ce. Reverting 6bc89eb2f alone leaves the version wired. The same holds at d8da33135, where the row names be2146ebd.
   - Repair: name every spec commit in the revert, newest first, after the row's own commits. At d8da33135 that is `git revert be2146ebd 6bc89eb2f 90d63a0ce a1c3de08b`. Alternatively, squash the spec commits into one installing commit before the merge.

6. **Note.** At SPEC:276 ("Every page's navigation gains the page's item … and no other byte of any other page changes") and `design.md:46`, the population whose bytes change is misstated.
   - (a) `contents.html` gains a list item beyond its navigation.
   - (b) [Inferred] `machine.json`'s `pages` list, which REQ-034 mentions at SPEC:204, would presumably gain the page. The text does not say whether it does.
   - (c) D7 says the change reaches renders "that hold the derived structure". But the member is `{"state": "unknown"}` when the derived structure is not `derived` (SPEC:274), and the page is then still published with `Not established.` (SPEC:3049). So every operator-agent render gains the page, and the class "an operator-agent render without the member" (SPEC:3054-3056, `design.md:46`) is empty.
   - Repair: name `contents.html` and the `pages` list, and say "every operator-agent render".

7. **Note.** At SPEC:272 (the partition), these points remain open.
   - The 500-row cap does not say *which* parts. "in order" implies the first 500 in code-unit order; say so.
   - Shortened names may collide. Say how colliding rows are ordered or disambiguated.
   - Say whether a folded-in directory's files create a `<path>/ (own files)` candidate where the parent holds no direct file. This matters in the src/keys case when `src/` also has an admissible subdirectory.
   - Say whether `(root files)` exists where no file sits at the root but files fold into it. Its creation condition is "where there are any" root files, but d8da33135's `conf/` case needs it.
   - [Observed] Everything else is fully specified: replacement is confluent, the bound is strict ("exceed"), "over" uses known bytes, and order is by code unit.

8. **Note.** At SPEC:276 (Share), the rounding mode is unstated.
   - [Observed] The literals recompute as 4000/10050 = 39.80%, 6000/10050 = 59.70% and 50/10050 = 0.4975%. The scenario's `0.5%` holds under both half-up and half-even.
   - A future literal at an exact .x5 would not. State "rounded half up" (or half-even).

9. **Note.** At SPEC:3021-3025 and 3027-3030, the private scenarios do not cover the leak in finding 2. Add the scenario finding 2 proposes.

10. **Note.** At `design.md:28`, the fail-closed choice is recorded as "decided by the lead, 2026-11-29". [Observed] It is not labelled as the owner's, which criterion 6 requires. Say "an agent decision (lead session), adopted by A-366" so that no reader takes "lead" for the owner.

## Recomputed literals

- [Observed] Tiers: (600000, 5) gives whole. (3000000, 20) gives partitioned. (900000, 61) fails whole (U > 12) and partitioned (U > 60) and gives ranked. (45000000, 10) gives atlas. All four match SPEC:3004-3007.
- [Observed] Partition: 600000 + 400000 = 1000000, which is not over (the rule needs strictly greater), so one part. 400001 gives 1000001, which splits into `src/a/` and `src/b/`, with no own-files part. Both match.
- [Observed] Vendored, public: bands 4000, 6000 and 50, total 10050, matches.
- [Observed] Private: the total of 4000 is `partial` and the tier "at least whole". Parts are `(root files)` with null bytes (only `.env`, withheld) and `src/` with 4000 `partial`. These match, and no subtraction yields 6000 or 50, because every known figure is a deep-read sum.
- [Observed] Nothing deep-read: the total is `unknown` and the tier null, matches. Store failure: 4000 + 50 = 4050 `partial`, matches.

## Criteria answers in brief

- 1 (security):
  - The only path to a withheld or unread private size is finding 2. Subtraction across fields, parts, `over` or the tier cannot leak one, because every private figure is a deep-read sum.
  - The no-size clauses are contradicted and not amended (finding 1).
  - Symlinks (mode 120000) and submodules (160000) are never sized or followed: they are not first-party and add to counts only (SPEC:270).
  - Near owner-class SEC-5: yes, finding 2.
- 2 (VIS-2): every band, total, part, share and tier has an Unknown path with null bytes, never 0. [Observed] An empty band at 0 is stated as evidence of none.
- 3 (determinism):
  - The tier bounds are constants labelled Inferred (SPEC:272).
  - The partition has gaps (finding 7).
  - One scenario cannot be tested as written (finding 4).
- 4 (bead outcome): the spec gives the tier, the partition and the three bands in first-party bytes, and vendored code is set apart (SPEC:3015-3019). It matches, apart from findings 2 and 3.
- 5 (placement and bytes):
  - The page follows salience, the last item after Sources (SPEC:260), with the same legend, a machine member outside `reviewStatus`, and the provider golden unchanged.
  - The population whose bytes change is misstated (finding 6).
- 6 (version discipline):
  - 2.70 and A-366 are free, and the census is 772 by two methods.
  - The delta is additions only, but it needs explicit amendments (finding 1).
  - The scripts reproduce.
  - The revert is wrong (finding 5).
  - D4 is not labelled as the owner's (finding 10).

## Delta d8da3313502cabe8fbe9bab6776651d02e400321 (judged against 9fdb70f18; head above unchanged)

The delta contains two commits:
- [Observed] be2146ebd changes the spec, the design, the delta, the build script and the reconciliation pin.
- [Observed] d8da33135 moves the row to name be2146ebd.

Checks at d8da33135:
- [Observed] The build script reproduces SPEC byte for byte.
- [Observed] The delta script leaves the tree clean.
- [Observed] `check_spec_reconciliation.py --check` passes.
- [Observed] `count_polaris_effective_scenarios.py --check` passes at 772. The `conf/` case is an AND clause, so the scenario count does not change.

D1. **The old leak is closed.** [Observed] Before the delta, a directory became a candidate unless a detector matched the directory itself or a leading directory. A directory like `conf/` holding only secret-path files (for example `conf/token=…txt`) was therefore named as a part, which the derived structure never names (SPEC:718's "a top-level directory holding only secret-matching paths has no fact"). The new rule makes a directory a candidate only where neither it nor any leading directory matches and it holds at least one first-party file whose path, and each of whose leading directories, no detector matches. A secret-only directory is now never named, and its files fold upward. [Inferred] This matches the derived structure's rule at the top level.

D2. **No new name leak was found.**
- [Inferred] Folding moves file *counts* into the parent or `(root files)`. A count of paths is permitted (bead: "count such paths, not their bytes").
- [Inferred] In a private repository the folded files are withheld and add no bytes.
- [Inferred] In a public repository they add bytes to the parent part, which is finding 3's contradiction again. It is not a new leak.

D3. **Note.** The rule's text has a gap the `conf/` case exposes. The `(root files)` candidate is created only "where there are any" first-party files at the root (SPEC:272). In the `conf/` case the tree may have no root file, yet the scenario puts the folded file in `(root files)`. Say that `(root files)` also exists where any file folds into it (finding 7).

D4. **Note.** The new AND clause asserts that "no field of the member, page or `machine.json` holds `conf`". As a substring test that is fragile: any page word containing "conf" ("confidence", "configuration", "confirm") would trip it (AGENTS.md copy-oracle lesson). Test for `conf/` as a token, or for the part name, rather than the bare substring.

D5. Findings 1–5 are unaffected by the delta. Finding 5 now applies to be2146ebd: the revert must also name be2146ebd, 6bc89eb2f, 90d63a0ce and a1c3de08b.

Delta verdict: the delta closes the leak it targets and opens no new one, with two notes (D3 and D4).
