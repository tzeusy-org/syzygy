# Review: syzygy-3efd.48 atlas pages spec 2.73
Verdict: REVISE
Reviewed commit: ba78ce648f9b28a4102f8b59f1e59c959ab05f09
Reviewer: fresh-context general-purpose agent, 2026-11-30

Subject: `origin/agent/syzygy-3efd.48` at `ba78ce648f9b28a4102f8b59f1e59c959ab05f09`, diffed against merge-base `753943173656a6990937742498425a8f772d8e4b`. Package: `openspec/changes/dossier-atlas-pages/`. Spec digest: sha256 `565c296ac9704bdb819c8b46bd6b7e7d6e7ccae0a4590f0e9ed699110ff77688`. Predecessor (2.70) digest: `8be643e4eb9bff3f2a3fc0307136e8f3cffd4310c0db46ad4d404dd717a34119`. In the findings, "spec.md" means `openspec/changes/dossier-atlas-pages/proposed/polaris-generation/spec.md`.

Counts: 5 blocking, 11 notes.

## Mechanical checks (all [Observed] at the reviewed commit, in the worktree)

- `python3 docs/evidence/syzygy-3efd-48/atlas_pages_build_spec.py . <tmp>` printed 458 scenarios, and `cmp` matched the committed spec.md byte for byte.
- `atlas_pages_delta.py .` regenerated SEMANTIC-DELTA.md with identical bytes ("changed 4 kept 3098 scenarios 10"). The delta shows the 7 word-level edits over the 4 amended lines (spec.md:44, 278, 284, 737) and quotes every inserted paragraph and scenario.
- The sha256 digests of both specs equal those named in SEMANTIC-DELTA.md and `ATLAS_SUBJECTS`.
- `GOVERNING-DEPENDENCIES.json` is byte-identical to 2.70's.
- Each requirement has scenarios: REQ-034 goes from 448 to 458 (`#### Scenario:` count in both texts).
- `check_spec_reconciliation.py --check`: "7 of 7 predicates without FAIL; PASS", exit 0. `--selftest`: "SELFTEST PASS ... 901 of 901 mutants killed ... 312 of 312 controls held (commit ba78ce648f9b)".
- `check_governance.py`: "22 OK, 17 WARN, 0 FAIL (39 checks)", exit 0.
- `count_polaris_effective_scenarios.py`: "TOTAL: 39 requirements, 778 scenarios", which matches PROJECT-STATUS, exit 0. This is the pending state. [Inferred] Once composed: 458 for REQ-034 by direct count, and 778 + 10 = 788 for Polaris. I did not run the composed census, because that needs an adoption row.
- 2.73 uniqueness: `git ls-remote origin` returned 1,809 refs over 1,367 distinct objects. I ran `git grep -l -F 'version 2.73' <obj> -- openspec` over each object present locally (929): one hit, the subject. 438 objects were absent, all of them `refs/pull/N` heads, so those were not swept. No ref or tag name contains `2.73`, `2-73` or `atlas`. The 707 non-pull refs (444 heads, 262 tags, HEAD) differ from D1's "672 refs", which was presumably taken earlier; that is a dated figure, not a defect.

## Findings

1. **Blocking. The declared condition cannot hold for an npm monorepo, and the flagship scenario cannot be reached.**
   - Where: spec.md:286 (declared condition), spec.md:3117 (the 320-package scenario), and the scenarios built on that tree (3134, 3140, 3145, 3151).
   - [Observed] Each manifest recognizer "reads and lists at most 250 files" (spec.md:188, "the first 250 entries ... so every file read is listed, since no recognizer reads more files than it lists"). The code agrees: `packages/polaris-dossier/src/manifest-facts.ts:44` has `MANIFEST_READ_LIMIT = 250`.
   - [Observed] The member also lists only "the first 1,000 facts", ordered by path across every kind, dependencies included (spec.md:188; `MANIFEST_FACTS_LISTED = 1_000`, manifest-facts.ts:46).
   - [Inferred] With 320 `package.json` files, `npm-package-manifest` yields at most 250 `package` facts and counts 70 files in `filesNotListed`. So the declared units number 250 or fewer and the declared condition is *undecided*, not *holds*. With tier `partitioned` and 1 top-level unit, the trigger is Unknown and no atlas is published. That contradicts 3117, which expects `derived` with `declared: 320`.
   - [Inferred] In a real monorepo, each package's dependency facts take places in the same 1,000-fact list, so the listed `package` facts fall well below 300 long before 250 files. The condition the design calls "the one a monorepo meets" (D3) is in practice never met, and the atlas falls back to the tier alone.
   - Repair: base the declared condition on a population the predecessor does not bound below 300. For example, decide *holds* by a floor from the recognizers' named-file counts (`inferred` + `unknown`, which count files past `filesNotListed`). Or state in this version a dedicated unit listing with its own bound, and name the bytes it moves. Then rewrite 3117 and its dependents so they are reachable under the stated bounds, for example by spreading the 320 units over several recognizers, each at 250 files or fewer, with no other facts.

2. **Blocking. The 2,000-card cap and its overflow scenario cannot be reached.**
   - Where: spec.md:288 ("The first 2,000 cards ..."), spec.md:3161 ("declares 2100 units in one domain"), design.md D7.
   - [Inferred] Declared units are listed facts, which number at most 1,000 (and at most 4 × 250 files). So `cards` can never exceed 1,000, `cardsNotListed` is always 0, and 3161 is unsatisfiable.
   - Repair: set the cap at or below the input's real bound and restate the overflow scenario within it, or change the input as in finding 1. Either way, the "never silent truncation" property should be tested on a reachable state: the units the manifest member does not list are the real overflow, and only the coverage line's "a unit may lack a card" sentence states them.

3. **Blocking. The secret-name scenario contradicts the predecessor's value checks.**
   - Where: spec.md:3140, spec.md:288 (the "read as a path and as text" test), design.md D6.
   - [Observed] spec.md:186: a fact one of whose strings "is matched by any secret detector the bound screen runs over text given with no path ... is not recorded and is counted in its file's and its recognizer's `valuesLeftOut`."
   - [Inferred] A `p321` whose name a detector matches "read as text" is never a `package` fact, so the atlas never sees it. The reachable state is `declared: 320, leftOut: 0`, not `leftOut: 1` with `cards: 319` (which implies `declared: 321`).
   - [Inferred] The path test is redundant for the same reason, because a matched manifest path is already in `secretPathsLeftOut`. The only test the atlas adds that can ever fire is the name read *as a path*.
   - [Observed] For SEC-5 the outcome is still safe: the name is never shown.
   - Repair: rewrite 3140 to use a name matched only when read as a path, or a prefix match the manifest screen did not apply (if one exists). Also say whether the units the value checks removed count toward `declared` (see finding 5).

4. **Blocking. VIS-2: `counts.readInDepth` is 0 where the split is Unknown.**
   - Where: spec.md:290 ("those read in depth (0 where the split is `unknown`)"), spec.md:3151 (`counts.readInDepth` is 0).
   - [Observed] Doctrine VIS-2 and AGENTS.md: "No evidence yields Unknown — never green, never zero". With no discovery account there is no evidence of what was read, yet the machine member states the number of units read in depth as 0. The `split: unknown` sibling field does not stop a reader that sums or compares `counts` from taking it for a measured zero.
   - Repair: make `readInDepth` null where `split` is `unknown`, state the invariant as `declared = cards + leftOut` for that state, and update 3151.

5. **Blocking. The declared condition's *false* arm does not achieve "no unit can lie unlisted".**
   - Where: spec.md:286 ("false where they number 300 or fewer and the render's member is `derived` with `factsNotListed` zero and, for each of the four rules above, `unknown` and `filesNotListed` zero").
   - [Observed] The arm omits `secretPathsLeftOut` and `valuesLeftOut`. Both count manifests or facts that may declare a unit and are absent from the listed facts. The predecessor's own completeness test for the same question (spec.md:198, import target undecidable) requires `secretPathsLeftOut`, `setApart`, `unknown`, `valuesLeftOut` and `filesNotListed` all zero.
   - [Inferred] Example: 295 listed units, plus 10 manifests left out for a secret-matching path, gives *false*, so the member is `not-triggered`: a negative stated without evidence, where VIS-2 asks for *undecided*.
   - Repair: add `secretPathsLeftOut` zero and `valuesLeftOut` zero to the false arm (leaving `setApart` out deliberately, since vendored manifests are not first-party), and add a scenario at the boundary.

6. **Note. Security sweep result, and a scenario gap.**
   - [Inferred] Card names, card paths, read-in-depth items, domain headings, page titles, nav items and `machine.json` cannot name a secret path or a unit under a secret-matching directory:
     - every unit's path and each of its directory prefixes is tested before it is carded or listed (spec.md:288);
     - a domain appears only as `<segment>/` of a listed `top-level-unit` fact, and the `domains` table holds only domains that hold a listed card (spec.md:290);
     - page paths are numeric (`atlas/<k>-<p>.html`), and the one nav item is `Atlas`.
   - [Inferred] A top-level directory whose name a detector matches therefore never becomes a domain: every unit under it fails the prefix test, so the domain holds no card. This is handled, but only by implication, and no scenario exercises it.
   - Repair: add a scenario with units under a secret-matching top-level directory, asserting that no domain row, heading, title or `domains` entry names it.
   - [Observed] Private repositories: the trigger reads only `tier.units` (a count) and the declared count, and every size-bearing field is excluded from the member and the pages (spec.md:286, 290, 737).

7. **Note. D4 judged fail-safe for SEC-5 but undisclosed where the cards are shown (VIS-2).**
   - Where: spec.md:288 ("every declared unit takes a card"), spec.md:292 (domain-page content).
   - [Inferred] Carding every unit exposes nothing new, since the unit map already places every listed `package`/`module` fact, so it is safe near SEC-5. It is better than carding none (design D4).
   - [Inferred] But the Unknown split is disclosed only on `atlas/index.html`. A domain page holds only its heading, a link line and cards, while the change presents cards as the units "no session read in depth" (spec.md file head line 1, proposal). A reader who reaches a domain page from the index, or one page from another, sees an Unknown split presented as a known one.
   - Repair: when `split` is `unknown`, carry the `Read in depth: Unknown ...` sentence (marked `unknown`, `missing-evidence`) on every domain page too, or mark each card's read-status as Unknown.

8. **Note. An Unknown trigger has no human-visible rendering.**
   - Where: spec.md:286, 290, 292.
   - [Inferred] Where the trigger is Unknown (every private repository below both counts, per design Residuals), the only trace is `machine.json`'s `atlas.state: unknown`. No page tells the reader that whether the tree needed an atlas is not established.
   - Repair: consider a line on `reference/coverage.html` stating the atlas state and its `why`. That page's bytes move on every operator-agent render already (D9).

9. **Note. Pagination bound and per-domain overflow.**
   - Where: design.md D7 ("2,000 listed cards bound the member and the site at 40 domain pages"), spec.md:288, 290.
   - [Inferred] Each domain's last page may be partial, so 2,000 cards over d domains can need up to 40 + d − 1 pages. The bound of 40 holds only for one domain.
   - [Inferred] The global cut takes cards in domain order, so whole later domains (alphabetically late ones, or `Top-level directories not listed`) can lose every card. Such a domain then vanishes from the `Domains` table, which only has rows for domains "holding a listed card". `cardsNotListed` is global, and a `domains` row's `cards` is not stated to be listed-only or total.
   - Repair: give every domain a row with its listed and not-listed counts, and correct D7's bound. This becomes live only once finding 2 makes the cap reachable.

10. **Note. Read-in-depth assignment uses listed facts only.**
    - Where: spec.md:288 ("belongs to the declared unit whose directory is the longest that holds it").
    - [Inferred] Where the nearest manifest's fact is unlisted (past 1,000, or one of a recognizer's files past `filesNotListed`), a deep-read file is assigned to a shallower listed unit, for example a root `package.json`. That unit is then marked read in depth, and the shallower unit takes no card it might deserve.
    - Repair: assign by the nearest manifest entry in the tree listing, as the import rules do (spec.md:198). Or make the split `unknown` whenever the member does not list every unit-declaring file.

11. **Note. What a dependent is.**
    - Where: spec.md:288 ("the number of other units that some listed entry of the `importFacts` member's `edges` joins to it").
    - [Observed] Import units are every `package.json` the tree listing holds (spec.md:198), not the listed declared units.
    - Repair: say whether the count is distinct `from` paths, including import units that are not declared, listed or carded (for example, a nameless `package.json`), so that two implementations cannot differ.

12. **Note. The changed-bytes sentence omits the rendered-design packet.**
    - Where: spec.md:292 ("The bytes that change are ...").
    - [Observed] The same paragraph says each atlas page "is carried in the rendered-design packet as every file of the render is". Predecessor change sentences name "through them, the rendered-design packet" (for example, the derived-structure and computed-map paragraphs).
    - [Inferred] Against the 2.70 pin-move record (`docs/evidence/syzygy-3efd-47/size-coverage-pin-moves-2026-11-30.json`), a not-triggered render moves `reference/coverage.html`, `machine.json`, `size-report.html` and `size-report.json`. All four are named: the size report covers the last two.
    - Repair: add the rendered-design packet to the list, on every render and where the atlas is derived.

13. **Note. A reserved path has no stated outcome.**
    - Where: spec.md:292 ("no page of a draft may take its path").
    - [Unknown] Whether a draft's page path can ever be `atlas/...`. I did not establish how draft page paths are formed. No tracked fixture outside this package names `atlas/` (`git grep '"atlas/\|atlas/index'`, 0 files).
    - The clause states no outcome (refusal, finding, rename). If a collision is possible, check's outcome changes, which contradicts "No finding, check record ... byte moves" (spec.md:292).
    - Repair: state the outcome, or cite the clause that makes a collision impossible.

14. **Note. "No authored prose" needs qualifying.**
    - Where: spec.md:288, README, proposal, spec.md file head.
    - [Inferred] A card's name is a value authored in a manifest body (an npm name, a Python project name, a Go module path), bounded by the value checks to 256 code units with no control characters (spec.md:186). It is not session prose, but it is text from a file body.
    - Repair: say "no prose beyond the declared name value, which passed the value checks", so the claim is exact.

15. **Note. The card order has no final tie-break.**
    - Where: spec.md:288 ("ordered by path, then by name").
    - Two facts sharing a path and a name (one manifest declaring a duplicate) leave the order undefined.
    - Repair: add the fact `id` as the last key.

16. **Note. A trigger fact worth stating.**
    - Where: design.md D3.
    - [Inferred] For a public repository, more than 300 top-level units already forces tier `atlas` (ranked needs U <= 300). So the unit condition decides anything only where the tier is null or a floor, chiefly private and partial trees.
    - The three-valued enumeration of each condition is otherwise complete:
      - tier: `atlas` (any floor) holds; whole, partitioned or ranked with floor false is false; anything else is undecided;
      - units: undecided only where the member is `unknown`.
    - No repair needed beyond saying so in D3.

## Not verified

- The composed census (458 / 788) was not run through the counter, because no adoption row exists; it was derived by count and arithmetic.
- The 438 `refs/pull/N` objects absent locally were not swept for `version 2.73`.
- I did not re-read HOW-TO-AUTHOR-A-SYZYGY-SPEC.md or the CC-SPEC clauses line by line. The mechanical bar was checked through the scripts above and the scenario and delta structure.
- How draft page paths are formed (finding 13).
- Whether the code, which is not in this diff, meets any of this.
