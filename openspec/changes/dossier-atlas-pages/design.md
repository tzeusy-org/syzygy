# Design — atlas pages (version 2.73)

[Inferred] This is version 2.73 of REQ-polaris-generation-034, for syzygy-3efd.48 (pursuit 2026-11-21 wave 4, Q10 slice 2). It is drafted on `agent/syzygy-3efd.48` over size and coverage 2.70 (`dossier-size-coverage`, row A-366, tag `polaris-dossier-size-coverage-v2.70`), the newest effective REQ-034 version on main at `753943173` (#1096), and repaired after review R-ATLAS-SPEC-1 (Review, below). Since 2.71 and 2.72 landed first, it is rebuilt over declarative recognizers 2.72 (D10).

## D1. The version label, the predecessor and the numbers

- [Observed] A sweep on 2026-11-30 of every ref under `refs/remotes/origin` and `refs/tags` then fetched (672 refs) for the literal `version 2.73` under `openspec/` found none. The review swept 929 locally present objects of 1,809 advertised refs and found only this change; 438 `refs/pull/N` heads were absent locally and not swept. Row A-369 is on `agent/syzygy-3efd.55` alone (2.71); the team lead holds 2.72 and A-370 for syzygy-3efd.45, A-371 for this change and A-372 for syzygy-3efd.41 (2.74). So this change takes 2.73, row A-371 and tag `polaris-dossier-atlas-pages-v2.73`.
- [Inferred] The landing order is 2.71, 2.72, then 2.73 (team lead, 2026-11-30). This text is built over 2.70 and will be rebuilt over 2.72 by the build script's predecessor constants alone once 2.71 and 2.72 land, with a script-derived proof that the rebuild moves no sentence this version adds or amends. Its anchors are the first words of 2.70's page paragraph and the four amended lines (D2, D3, D6, D8); a predecessor would have to change one of them to break the build. [Observed, 2026-11-30] Done: D10.
- [Observed] REQ-034 goes from 457 to 469 scenarios over 2.72; Polaris from 787 to 799 once adopted (over 2.70 it went from 448 to 460, and Polaris from 778 to 790; D10). No draft schema or brief version is taken (the team lead reserved schema v24 and brief v32 for syzygy-3efd.41).

## D2. What a card is, and why it is not a derived structural fact

- [Inferred] The bead asks for "derived-only cards". Here "derived" means derived by Syzygy's own versioned rules at that render, never written by the draft, a model or a session. A card's path is a tree entry's path; its rule is the recognizer whose path rule names it; its name is a declared manifest fact (version 2.7); its dependents count `importFacts` edges (version 2.39). Names and dependents are Inferred, so every card is marked `inferred`, and every card element carries `data-provenance="derived"`.
- [Inferred] "No authored prose" is exact only with a qualification (review note 14): a card's name is a value written in a manifest body, bounded by the value checks of version 2.7. It is no word of the session or the draft. The spec says "no prose but its declared name", and the README and proposal say the same.
- [Observed] The derived-structure paragraph lists what is not a derived structural fact. That line is amended in place to add the atlas cards.
- [Inferred] Rejected: cards built from the derived structure's top-level directories. A 300-package monorepo is usually one top-level directory, so such cards would say nothing.

## D3. The trigger

- [Inferred] Rule `atlas-trigger` v1 weighs three conditions: the size tier is `atlas`, with or without `floor`; more than 300 top-level units; more than 300 manifest units (D4). Each condition holds, is false or is undecided. The trigger holds where any condition holds, is false where all three are false, and is otherwise Unknown (VIS-2). No page is published while it is Unknown.
- [Observed] For a public repository whose sizes are all known, more than 300 top-level units already forces the tier `atlas`, since ranked needs U <= 300 (review note 16). So the unit condition decides anything only where the tier is null or a floor, chiefly private and partial trees. The spec says so.
- [Inferred] A private repository's tier is Unknown (2.70), so its tier condition is undecided and its trigger holds only by a count, being otherwise Unknown. No size is read to decide it.
- [Observed] Rule `size-tier` v1 says "At this version a tier chooses nothing", and the coverage page prints "The tier chooses nothing yet". Both become false once the tier decides whether atlas pages are published, so both are amended in place.
- [Inferred] The 300s reuse 2.70's ranked bound and are Inferred until measured.

## D4. The population: manifest units, found by path alone

- [Observed] Review findings 1 and 2: each manifest recognizer reads at most 250 files and the member lists at most 1,000 facts, every kind together. A population of listed `package` facts therefore never exceeds 1,000. It falls below 300 in any monorepo whose packages declare dependencies, so the 300 trigger and the 2,000 cap could not be reached.
- [Inferred] Ruling (team lead, 2026-11-30, an agent decision): derive the population from paths alone, apply the same screens, count those paths for the trigger, and show a name only where a manifest body was read. The derived structure itself lists only top-level directories, so the paths come from the tree listing the render already holds for its `sizeMap` member. That listing is path-only, as the derived structure is, and neither cap applies to it.
- [Inferred] A manifest unit is one candidate of `npm-package-manifest`, `cargo-manifest`, `python-project-manifest` or `go-module-manifest` v1 (a blob entry whose path that rule's path rule names, version 2.7) that the rule does not set apart. Each candidate is one unit. The 2,000 cap is reachable: a tree of 2,105 `package.json` files has 2,105 units, and no stated bound caps the candidates of a listed tree below that. The scenario "Past two thousand cards" states exactly that tree.
- [Inferred] The 320-package scenario is reachable by arithmetic. With 320 units, 320 > 300 and the manifest condition holds. `npm-package-manifest` reads files 1 to 250 in path order (`p001` to `p250`) and counts 70 as `over-read-limit`. Each file declares only its name, so 250 `package` facts are listed, within the 1,000. The 319 carded units (all but `p001`) show 249 names, and 70 read `Name: Unknown.`.
- [Inferred] Rejected: a floor from the recognizers' named-file counts. That decides "holds" but cannot give a card's path past the 250th file. The path population gives both the count and every card.

## D5. Read in depth, names and dependents

- [Inferred] A unit is read in depth where some file of 2.70's `deep-read` band belongs to it. A file belongs to the unit whose directory is the longest that holds it, and to each unit sharing that directory. Since units come from the tree listing, a file is never given to a shallower unit because a nearer unit's facts are unlisted (review note 10).
- [Inferred] Where the draft holds no readable discovery account, the split is Unknown. Every unit not left out takes a card, and `readInDepth` is null, never 0 (review finding 4). The split sentence is on the index and on every domain page (review note 7).
- [Inferred] A name is the first listed `package` or `module` fact of the unit's rule and path. Otherwise the name is Unknown: the file was not read, is Unknown, declares no name, or its facts are unlisted. Unknown names are counted and disclosed on the index.
- [Inferred] Dependents (review note 11): for an npm unit, the number of distinct `from` values among listed `edges` entries whose `to` is the unit's path and whose `from` is not. Each `from` is any `package.json` the import rules made a unit, whether carded, listed or not. A count is a floor, written `at least <n>`, since the import rules read TypeScript alone. A non-npm unit, or any unit without usable import facts, has dependents Unknown, never 0.
- [Inferred] Card order is by path, and each path is one unit's, so the order is total. No further tie-break is needed (review note 15).

## D6. No size, and the screen

- [Inferred] A card holds no size, line count or object identifier in either visibility. The private no-size scenario is amended in place to name the member and pages.
- [Inferred] A unit whose path or directory prefix a secret detector matches, read as a path or as text, is left out: counted in `leftOut` and in the trigger's count, and named nowhere. This mirrors the recognizer's own `secretPathsLeftOut` test. Counting it in the trigger leaks a number, never a name, and keeps the manifest condition's false arm exact (review finding 5, D8).
- [Inferred] A name has passed the value checks read as text (review finding 3), so the only further test that can fire is the name read as a path. A match there withholds the name: the card shows its path and rule, and the name is counted in `namesWithheld`. Rejected: leaving such a unit out entirely, which would hide a unit whose path is safe to show.
- [Inferred] A top-level directory a secret detector matches has no `top-level-unit` fact, and every unit under it is left out by the prefix test. So it is never a domain; a scenario now states this (review note 6).
- [Inferred] None of this relaxes anything near SEC-5: it adds tests and relaxes none.

## D7. Domains and pages

- [Inferred] A domain is `Repository root`, a top-level directory the derived structure lists, or `Top-level directories not listed`. That makes at most 252 domains (the root, 250 listed directories and the group). Rejected: deeper domains, which would need a second listing rule and its own screen.
- [Inferred] Each page holds 50 cards, and 2,000 cards are listed in all. Each domain's last page may be partial, so the listed cards fill at most 40 full pages and at most 291 domain pages in all, 40 + 252 − 1 (review note 9).
- [Inferred] The bound cuts in domain order, so a later domain can lose every card. Every domain holding a card, listed or not, keeps its `domains` row with its total and not-listed counts and its pages (none, if every card is past the bound). The index table shows such a domain with `None`.
- [Inferred] No atlas page holds a figure, so check's figure fit, the reading ledger and the fidelity verdict take nothing from it. That is how the bead's "pass the figure lint" is met.
- [Inferred] Page paths cannot collide (review note 13). Syzygy names a draft's pages itself: deep dives as `deep-dives/<id>.html`, the identity's characters outside `[A-Za-z0-9_.-]` (a `/` among them) replaced. Poles are numbered (`poles/<n>.html`), and its other pages sit at fixed paths; none is under `atlas/`. So no draft page can take an atlas path, and no check is added.

## D8. The member, and the state a reader sees

- [Inferred] `machine.json` carries `atlas` on every operator-agent render, whatever its state, so a machine reader never takes an absence for "no atlas needed". `units = leftOut + readInDepth + cards`; where the split is Unknown, `units = leftOut + cards`.
- [Inferred] The manifest condition's false arm (review finding 5; this construction confirmed by the team lead, 2026-11-30, an agent decision). The ruling (team lead) asked that it require `secretPathsLeftOut` and `valuesLeftOut` zero, so that a negative is never stated where a unit may lie unlisted. With the path population, that purpose is met by construction, and the literal test is not needed:
  - every candidate not set apart is counted, those a secret detector matches included, so no unit lies outside the count;
  - `valuesLeftOut` removes facts, not files, so it moves no unit and no count;
  - the arm is undecided only where the tree cannot be listed.
  - The scenario "Units a secret detector hides still count toward the trigger" is the boundary case the review asked for.
- [Inferred] The size and coverage page states the atlas in an atlas line, in all three states (review note 8), and also in its `Not established.` form. So a private repository below both counts shows `Atlas: Unknown, so not published: ...` to a human reader, not only in `machine.json`.

## D9. Composition and bytes

- [Observed] Every predecessor line is carried byte for byte except four (`SEMANTIC-DELTA.md`, generated).
- [Inferred] On every operator-agent render, these bytes move: `machine.json` (the `atlas` member), `reference/coverage.html` (its note and atlas line), the size report's measures of them, and, through them, the rendered-design packet (review note 12).
- [Inferred] Where the trigger holds, these also move: the atlas pages, one navigation item on every page, the index's item on `contents.html`, the `pages` lists of `machine.json` and `dossier.json`, the size report, and the rendered-design packet.
- [Inferred] No finding, check record, brief, schema or provider-mode byte moves, and the provider golden is unchanged.
- [Inferred] Pins of operator-agent renders that move are recaptured under the lead's rule: in a scratch worktree with the landing merge of the code reverted, twice, with every moved file in the population above.

## D10. Rebuilt over declarative recognizers 2.72

- [Observed] Example premise 2.71 (A-369, #1097) and declarative recognizers 2.72 (A-370, #1098) landed, so this version is rebuilt over 2.72, as D1 planned. The build script changes only its four predecessor constants; the delta script names 2.72, its row and its tag. The added and amended text is unchanged.
- [Observed] The rebuild proof (`docs/evidence/syzygy-3efd-48/atlas_pages_rebuild_proof.py`) reads git objects alone. A three-way merge of 2.73-over-2.70 and 2.72 over 2.70 is clean and equals the rebuilt 2.73 once the header lines are taken from the rebuild. No line 2.73 amends is one 2.71 or 2.72 amends, and every rebuilt line that differs from 2.72 is one of this version's 78 added or amended lines or a header line. Its negative control is refused.
  - Each "version 2.70" in a line this version adds names 2.70's own size and coverage rules, so none is renamed; the build script reads the predecessor's version only in its header.
- [Observed] The reconciliation and the counter are rewired by replaying 2.72's wiring over 2.71 one version on (`atlas_pages_wire_over_2_72.py`), in place of `atlas_pages_wire_reconciliation.py`'s wiring over 2.70. The census is derived by `scripts/count_polaris_effective_scenarios.py`: REQ-034 457 to 469, Polaris 787 to 799.
- [Observed] Over 2.72 one more pin moved: 2.71's stored-draft render pin in `running-example.test.ts`. It is recaptured in a scratch worktree at `3b0b64cc9` with 2.71's landing merge `92d17e615` reverted, run twice, identical. Its four moved files (`machine.json`, `reference/coverage.html`, `size-report.html` and `size-report.json`) all lie in this version's stated changed-bytes population, and a negative control is refused (`atlas-pages-premise-pin-moves-2026-11-30.json`).

## Review

[Observed] One fresh-context review, R-ATLAS-SPEC-1, recorded `REVISE`, with 5 blocking findings and 11 notes, over `ba78ce648` (spec sha256 `565c296ac9704bdb819c8b46bd6b7e7d6e7ccae0a4590f0e9ed699110ff77688`). The raw is retained byte for byte as `docs/reviews/syzygy-3efd-48/R-ATLAS-SPEC-1-RAW.md`. The team lead ruled on every finding (2026-11-30, agent decisions, not the owner's). Each repair:

- Finding 1, blocking (the read and fact caps make the 320-package trigger unreachable): the population is path-only (D4). The 320-package scenario now states its arithmetic: 70 names are Unknown because those files are `over-read-limit`.
- Finding 2, blocking (the 2,000 cap is unreachable): made reachable by the same change. The overflow scenario is a tree of 2,105 manifests, and it also keeps a domain whose every card is past the bound (D4, D7).
- Finding 3, blocking (the secret-name scenario is unreachable): rewritten to its reachable outcome. A name kept by the text checks but matched as a path is withheld. A scenario for a secret-matching top-level directory is added (D6).
- Finding 4, blocking (`readInDepth` is 0 when the split is Unknown): it is now null, with the invariant restated (D5, D8).
- Finding 5, blocking (the false arm misses `secretPathsLeftOut` and `valuesLeftOut`): met by construction, with the reason and a boundary scenario in D8. This departs from the literal ruling and is reported to the team lead as such.
- Note 6 (the security sweep; no scenario for a secret domain): the scenario is added.
- Note 7 (the Unknown split is undisclosed on domain pages): the split sentence is now on every domain page.
- Note 8 (an Unknown trigger has no human-visible form): the coverage page's atlas line now shows it.
- Note 9 (the page bound and per-domain overflow): the bound is corrected to 291 pages, and every domain keeps its row.
- Note 10 (read-in-depth assignment uses listed facts only): assignment now follows the nearest unit in the tree listing.
- Note 11 (what a dependent is): defined exactly, as distinct `from` paths of any import unit.
- Note 12 (the changed-bytes sentence omits the rendered-design packet): the packet is named.
- Note 13 (a reserved path has no outcome): no collision can arise, for the reason in D7.
- Note 14 ("no authored prose" needs qualifying): it now reads "no prose but its declared name", in the spec, README and proposal.
- Note 15 (no final tie-break for card order): one unit per path, so the order is total.
- Note 16 (the unit condition matters only for null or floor tiers): this is stated in the spec and in D3.

## Residuals

- [Inferred] A private repository below both counts always reads the trigger Unknown and gets no atlas, which its size and coverage page states.
- [Inferred] Dependents are TypeScript floors, so a Rust or Python monorepo's cards read `Dependents: Unknown.` throughout.
- [Inferred] Past a recognizer's 250 read files, names are Unknown. A large monorepo's atlas shows most of its units by path and rule alone. The atlas index states how many.
