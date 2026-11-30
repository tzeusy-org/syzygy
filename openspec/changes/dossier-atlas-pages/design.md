# Design — atlas pages (version 2.73)

[Inferred] This is version 2.73 of REQ-polaris-generation-034, for syzygy-3efd.48 (pursuit 2026-11-21 wave 4, Q10 slice 2). It is drafted on `agent/syzygy-3efd.48` over size and coverage 2.70 (`dossier-size-coverage`, row A-366, tag `polaris-dossier-size-coverage-v2.70`), the newest effective REQ-034 version on main at `753943173` (#1096).

## D1. The version label, the predecessor and the numbers

- [Observed] A sweep on 2026-11-30 of every ref under `refs/remotes/origin` and `refs/tags` (672 refs) for the literal `version 2.73` under `openspec/` found none. Row A-369 is on `agent/syzygy-3efd.55` alone (2.71); the team lead holds 2.72 and A-370 for syzygy-3efd.45, whose row is not yet written. So this change takes 2.73, row A-371 and tag `polaris-dossier-atlas-pages-v2.73`.
- [Inferred] The landing order is 2.71, 2.72, then 2.73 (team lead, 2026-11-30). This text is built over 2.70, the newest effective version on main, and will be rebuilt over 2.72 by the build script's predecessor constants alone once 2.71 and 2.72 land, with a script-derived proof that the rebuild moves no sentence this version adds or amends. Its anchors are the first words of 2.70's page paragraph and the four amended lines (D2, D3, D8); a predecessor would have to change one of them to break the build.
- [Observed] REQ-034 goes from 448 to 458 scenarios over 2.70. No draft schema or brief version is taken.

## D2. The atlas cards are not derived structural facts

- [Inferred] The bead asks for "derived-only cards". Here "derived" means derived by Syzygy's own versioned rules at that render, never written by the draft, a model or a session: the card's name is a declared manifest fact (version 2.7), its path is that fact's path, and its dependents count `importFacts` edges (version 2.39). Declared manifest facts and import facts are Inferred, so every card is marked `inferred`, and every card element carries `data-provenance="derived"`.
- [Observed] The derived-structure paragraph lists what is not a derived structural fact (the manifest facts of 2.7, the size rules of 2.70). That line is amended in place to add the atlas cards, so no reader takes a card for an Observed tree fact.
- [Inferred] Rejected: cards built from the derived structure alone (top-level directories). A 300-package monorepo is usually one top-level directory, `packages/`, so such cards would say nothing; the bead's "name, path, dependents" names a package, which a manifest declares.

## D3. The trigger, and why it can be Unknown

- [Inferred] Rule `atlas-trigger` v1 weighs three conditions: the size tier is `atlas` (with or without `floor`, since `at least atlas` is atlas); more than 300 top-level units (the ranked tier's unit bound, so no total could give a lower tier); more than 300 declared units. The third is the one a monorepo meets: its bytes may be modest and its top-level units few. Each condition holds, is false or is undecided; the trigger holds where any holds, is false where all are false, and is otherwise Unknown (VIS-2), and no page is published while it is Unknown.
- [Inferred] A private repository's tier is Unknown (2.70), so its tier condition is undecided and its trigger holds only by a count, being otherwise Unknown. This is deliberate: "private repositories get the same rules as 2.70" (team lead), and no size is read to decide it. Rejected: treating an Unknown tier as "not atlas", which would state the tree small without evidence.
- [Observed] Rule `size-tier` v1 says "At this version a tier chooses nothing: no session, scout, brief, page or finding depends on it", and the coverage page prints "The tier chooses nothing yet". Both become false once the tier decides whether atlas pages are published, so both are amended in place: the rule's sentence is scoped to 2.70, and the page's note says the tier chooses nothing but that. The page's words change on every operator-agent render (D9).
- [Inferred] The 300s reuse 2.70's ranked bound and are Inferred until measured.

## D4. Declared units, and which are read in depth

- [Inferred] A declared unit is one listed `package` fact of `npm-package-manifest`, `cargo-manifest` or `python-project-manifest`, or one listed `module` fact of `go-module-manifest`: the facts the unit map already places. One fact is one unit, so the unit map and the atlas count the same population.
- [Inferred] A unit is read in depth where some file of 2.70's `deep-read` band belongs to it, a file belonging to the declared unit whose directory is the longest that holds it (as the import rules give a file to its nearest `package.json`), and to each unit sharing that directory. The split is Inferred: it rests on the session's report of what it inspected.
- [Inferred] Where the draft holds no readable discovery account the split is Unknown, and every unit takes a card. Rejected: carding none, which would hide the whole population behind an absence of evidence.
- [Inferred] A unit read in depth is named once, on the atlas index, and carded nowhere; a carded unit is on exactly one domain page. So every listed declared unit is on exactly one page (acceptance criterion 1).

## D5. Dependents

- [Inferred] A card's dependents are the units some listed `importFacts` edge joins to it, each counted once. The import rules read TypeScript alone, so a count is always a floor, `at least <n>`, `at least 0` included, mirroring salience's `inbound`, which is never `complete` at this version.
- [Inferred] A non-npm unit's dependents are Unknown, never 0, since no import rule reads its language; so is every unit's where the record holds no usable `importFacts`. Rejected: counting manifest dependency declarations whose name matches a package, which version 2.9 refuses as a claim that a declaration resolves.
- [Inferred] A card names no other unit, so a dependents count can leak no name.

## D6. No size, and the screen

- [Inferred] A card holds no size, line count or object identifier in either visibility. The bead forbids a withheld blob's size in a private repository; a card has no use for any size, so the rule is the simplest that cannot fail open. The private no-size scenario is amended in place to name the member and pages (D8).
- [Inferred] The manifest member already leaves out every file a secret detector matches by path. A card adds one more test: its name, read as a path and as text, and its path and each directory prefix are tested against every secret detector; a match is counted in `leftOut` and named nowhere. This is a second screen over values the value checks already passed, so it relaxes nothing near SEC-5.

## D7. Domains and pages

- [Inferred] A domain is a top-level directory the derived structure lists, `Repository root`, or `Top-level directories not listed`. A domain is never named by a directory the derived structure would not name, as 2.70's parts are not. Rejected: deeper domains (`libs/a/`), which would need a second listing rule and its own screen; the cards' paths already show the depth.
- [Inferred] 50 cards to a page keeps a page short enough to scan and within the size report's budgets; 2,000 listed cards bound the member and the site at 40 domain pages, the rest counted.
- [Inferred] No atlas page holds a figure, so check's figure fit, the reading ledger and the fidelity verdict take nothing from it; the bead's "pass the figure lint" is met by having nothing for it to judge.

## D8. The member

- [Inferred] `machine.json` carries `atlas` on every operator-agent render, whatever its state (`derived`, `not-triggered`, `unknown`), so a machine reader never takes an absence for "no atlas needed". The member counts `declared = readInDepth + cards + leftOut`, so no unit disappears from the denominator.

## D9. Composition and bytes

- [Observed] Carried byte for byte: every predecessor line but four (`SEMANTIC-DELTA.md`, generated).
- [Inferred] The bytes that move on every operator-agent render: `machine.json` (the `atlas` member) and `reference/coverage.html` (its note), with the size report's measures. Where the trigger holds: the atlas pages, one navigation item on every page, the index's item on `contents.html`, the `pages` lists of `machine.json` and `dossier.json`, and the size report. No finding, check record, brief, schema or provider-mode byte moves; the provider golden is unchanged.
- [Inferred] Pins of operator-agent renders that move are recaptured by the lead's rule: in a scratch worktree with the landing merge of the code reverted, twice, every moved file in the population above.

## Residuals

- [Inferred] A private repository below both counts always reads the trigger Unknown and gets no atlas.
- [Inferred] Dependents are TypeScript floors; a Rust or Python monorepo's cards read `Dependents: Unknown.` throughout.
- [Inferred] A unit that the session read only through a file of a nested unit is carded: the nearest-directory rule gives that file to the nested unit.
