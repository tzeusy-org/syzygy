# Review: syzygy-3efd.48 atlas pages code
Verdict: CONFIRM WITH EXCEPTIONS
Reviewed commit: 0e9cfc77cfeca5f43d0261741e4db413346ad677
Reviewer: fresh-context general-purpose agent, 2026-11-30

Subject: origin/agent/syzygy-3efd.48 at 0e9cfc77cfeca5f43d0261741e4db413346ad677, diffed against merge-base 753943173656a6990937742498425a8f772d8e4b (34 files, +7824/-91). Worktree: detached clone at the subject, `npm ci`, TMPDIR set to a scratch dir.

## Counts

Blocking: 0. Notes: 4.

## What was run

- [Observed] `npm run check`: typecheck passed; unit tier 269 files, 6368 passed, 1 skipped, exit 0.
- [Observed] Integration tier, `packages/polaris-dossier/src/render.test.ts` and `state-figures.test.ts`: 2 files, 175 passed.
- [Observed] Unit tier, `atlas.test.ts`, `dossier-atlas.test.ts`, `dossier-render-provider-golden.test.ts`: 3 files, 47 passed.
- [Observed] Provider golden: `git diff <merge-base> <subject>` over `dossier-render-provider-golden.test.ts` and `dossier-render-provider-golden.json` is empty, and its test passes.
- [Observed] Conformance literals: `atlas.test.ts` imports only `deriveAtlas`, `importEdgesOfRecord` and types from the code under test; `dossier-atlas.test.ts` imports only `renderLocalDossier` and the reading testkit. It imports no `ATLAS_*` constant, sentence or word string; every expected value is a literal (`WORDS`, `SPLIT`, counts, pages).
- [Observed] Pages hold no script: the probe below found no `<script` in any `atlas/*.html`.

## Security probe (SEC-5 adjacent)

[Observed] I wrote a scratch test (deleted with the worktree) that runs `deriveAtlas` with the real screen (`buildDossierScreen` over `POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json`, `secretPathOf`) and feeds the member to `renderLocalDossier`, writing every output file. It renders two variants:
- clean: the 320-package scenario (`libs/p001`..`libs/p320`, 250 names listed, `libs/p001/src/index.ts` inspected);
- planted: the same plus a detector-matching top-level directory (a fake `ghp_` token shape) holding `a/package.json`, `b/Cargo.toml` and a root `package.json`; a detector-matching directory under `libs/` holding a `package.json` and a `go.mod`; `libs/x<fake AKIA key>/pyproject.toml`; a planted name equal to a fake `ghp_` token on `libs/p003`; a fake AKIA key as the name of the read-in-depth `libs/p001`; names `leak1`/`leak2` on the secret units; inspected files under both secret directories; import edges from and to a secret-directory `package.json`. The derived structure was also made to list the secret top-level directory, which the real structure never does, to test the domain exclusion on its own.

Results, planted variant: [Observed] every planted string passed `isSecretPath` (asserted). `counts` = `{units: 326, leftOut: 6, readInDepth: 1, cards: 319, namesUnknown: 70, namesWithheld: 1}`; domains = `libs/` alone; `libs/p003` card `nameState: withheld`, name null; `libs/p001` read-in-depth row `withheld`. A fixed-string grep for `ghp_`, `AKIA` and `leak` over all 25 output files (every page, `atlas/*`, `machine.json`, `dossier.json`, `size-report.*`, `derived-structure.json`) returned no file. The coverage page's line read `Atlas: published, by the manifest condition of rule atlas-trigger version 1.` Navigation links only `atlas/index.html` (contents.html 3, index.html 2); domain pages 1-2 onward are linked only from atlas pages and listed in `dossier.json`/`machine.json`/size report.

Private no-size: [Observed] `deriveAtlas` takes no size input other than the `sizeMap` member (`atlas.ts` `AtlasInputs`), and the render's one size read is `renderSizeMap`'s `blobSizes` over `sizedPaths`, which returns `[]` for a private screen (`size-coverage.ts`); mutation M6 below shows a test pins that.

## Conformance (clauses quoted from the proposed spec.md, paragraph at lines 286-292)

1. Trigger and its Unknown arm. "The trigger holds where any condition holds; it is false where all three are false; and otherwise it is Unknown, never false (VIS-2)". [Observed] `atlas.ts` `weigh` and `derive`: `holds` is the OR of the three; `not-triggered` only when none holds and `undecided` is empty; otherwise `atlasUnknown(trigger, undecided.join('; '))`. Tier: "holds where the `sizeMap` tier is `atlas`, with or without `floor`, is false where the tier is another and `floor` is false, and is undecided otherwise" matches `t === 'atlas' ? 'holds' : t !== null && !floor ? 'false' : 'undecided'`. Units: "holds where the `sizeMap` member's `tier.units` exceeds 300 ... undecided where the member is `unknown`" matches. Manifest: "holds where the manifest units number more than 300 ... undecided where the pinned tree cannot be listed. Its count is every manifest unit, those a secret detector matches included" matches (`units.length` counts left-out units). A condition holding with the tree unlistable returns the Unknown form, tested.
2. Path-only population. "Units are found by path alone, from the tree listing, never from the facts the manifest member lists, so neither the 250 files a recognizer reads nor the 1,000 facts the member lists bounds them". [Observed] `manifestUnits` iterates `entries` over the first four `MANIFEST_RECOGNIZERS` (npm, cargo, python, go, in that order at `manifest-facts.ts:117-120`), the same blob modes as `BLOB_MODES`, secret test before set-apart as the recognizer does (`manifest-facts.ts:167-168`). The 320 scenario carries 70 Unknown names past 250.
3. Name Unknown. "where the member lists no such fact ... the name is Unknown, null and never a guess". [Observed] `namesOf`/`named`; the card renders `Name: Unknown.` marked `unknown`/`missing-evidence`; the count is `counts.namesUnknown` and is printed in the index coverage line.
4. Dependents. "the number of distinct `from` values among the listed entries of the `importFacts` member's `edges` whose `to` equals the unit's path and whose `from` does not ... a floor, written `at least <n>`, `at least 0` included ... Unknown, null and never 0 (VIS-2), for a unit of any other rule ... and for every unit where the record holds no `importFacts` member, where that member is `unknown` or where its `scanned` is 0". [Observed] `dependentsOf` returns null for unknown or `scanned === 0`; self edges skipped; distinct via Set; non-npm null; rendered `Dependents: at least <n>.` or `Dependents: Unknown.`
5. readInDepth null. "where `split` is `unknown`, `readInDepth` is null, never 0 (VIS-2)". [Observed] `counts.readInDepth: deepRead === null ? null : readCount`; M3 killed.
6. Grouping and paging. "The first 2,000 cards in that order are listed and the rest counted in `cardsNotListed`, and in their domain's own count, so a domain whose every card lies past the bound is still a domain, with no page ... 50 to a page ... every listed card is on exactly one page". [Observed] `room = max(0, 2000 - cards.length)`; every domain row pushed even when `listed` is empty (`pages: []`, rendered `None`); page = `atlas/<k>-<floor(i/50)+1>.html`. The 320 scenario test asserts 50×6 + 19 and 319 distinct paths.
7. Domain rows kept. Tested in "lists 2000 cards and keeps a domain the bound empties" and its page-level twin.
8. D4 split disclosure. "where the split is `unknown`, the split sentence, marked as on the index". [Observed] `atlasDomainPages` puts `SPLIT_SENTENCE` on every domain page and the index; tested over all 7 pages.
9. Coverage-page atlas line. Three forms ("Atlas: published, by the <conditions> ...", "Atlas: not published, since every condition ...", "Atlas: Unknown, so not published: <why>." marked `unknown`/`missing-evidence`). [Observed] `atlasLine` writes exactly these; the line is present in both the derived and Unknown size-map forms of the page; tests cover all three.
10. Ordering total. [Observed] Units sorted by code unit over unique tree paths; domains ranked root, listed segments by code unit, then the not-listed group; read-in-depth list in unit order. No tie is possible.

## Pin recapture

[Observed] `atlas-pages-pin-moves-2026-11-30.json` names base `8619bba54`, reverted merge `53914010a`, two runs, identical. `git diff 8619bba54 <subject> -- packages apps` touches only three test files, so the base's code is the subject's code. I rebuilt it independently: a fresh worktree at `8619bba54`, `git revert --no-commit -m 1 53914010a`, `cli.test.ts`, `state-layout.test.ts`, `state.browser.test.ts` and `vitest.tiers.ts` restored from the base, the subject's `state-figures.test.ts` (with the new pins) dropped in, `npm ci`. The two pinned byte-identity tests ("renders the v20 old-names draft as version 2.66 does, every file"; "renders a v22 sequence draft as version 2.66 does ...") passed on two separate runs. The two v23 tests in that describe fail there, as expected with the 2.66/2.67 code reverted. The pin diff moves exactly `machine.json`, `reference/coverage.html`, `size-report.html` and `size-report.json` in each map, all inside 2.73's stated population ("`machine.json`'s `atlas` member and `reference/coverage.html`'s note and atlas line, with the size report's measures of them").

## Rule 6 spot mutations (each applied alone, then restored)

| Id | File | Mutation | Result |
|---|---|---|---|
| M1 | atlas.ts | `return screen.isSecretPath(name) ? {` -> `return false ? {` (secret-name withhold) | killed (1 failed) |
| M2 | atlas.ts:104 | `secretOrUnder(entry.path.split('/'), isSecretPath)` -> `isSecretPath(entry.path)` (prefix and domain-secret exclusion) | killed (2 failed) |
| M3 | atlas.ts | `readInDepth: deepRead === null ? null : readCount` -> `readInDepth: readCount` | killed (1 failed) |
| M4 | atlas.ts | manifest `> ATLAS_TRIGGER.bound` -> `>=` | killed (1 failed) |
| M4b | atlas.ts | unit `sizeMap.tier.units > ATLAS_TRIGGER.bound` -> `>=` | killed (1 failed) |
| M5 | atlas.ts | `ATLAS_CARDS.listed - cards.length` -> `ATLAS_CARDS.listed + 1 - cards.length` (2,000 cap) | killed (1 failed) |
| M6 | size-coverage.ts | `screen.visibility === 'public' ? entries.filter(firstParty) : []` -> `entries.filter(firstParty)` (private no-size) | killed (2 failed, unit+integration) |
| M8 | derive-rules.ts | `bound: 300` -> `bound: 299` | killed (2 failed) |
| M9 | atlas.ts | drop `|| imports.scanned === 0` | killed (1 failed) |
| M7 | atlas.ts:197 | `if (deepRead !== null && unit.read)` -> `if (unit.read)` | survived (46 passed) |

[Observed] M7 survives, and [Inferred] it is equivalent, as the author claims. `unit.read` starts `false` in `manifestUnits` and only `markRead` sets it. `derive` calls `markRead` only under `if (deepRead !== null)`, so when `deepRead === null` every `unit.read` is false and the guard is redundant. It is a defensive duplicate and needs no test.

## Findings

1. Note. [Observed] `packages/polaris-dossier/src/render.test.ts:2257`: the only `renderRun`-level test of the atlas covers the `not-triggered` state. No test renders a run whose atlas is `derived`, so the render wiring at `render.ts` (passing `sized.entries`, the real `secretPathOf` screen, the real derived structure's `top-level-unit` facts and `importEdgesOfRecord` into `deriveAtlas`; the size report's measures and the rendered-design packet carrying `atlas/*`) is pinned only by type checks and by the site-level tests built from hand-made members. [Inferred] A wiring slip, such as passing the wrong screen or a structure whose fact kinds differ, would pass every current test. Repair: add one integration case that renders a run whose tree holds more than 300 `package.json` files and asserts the member's counts, one card, `atlas/index.html` in `size-report.json` and the packet.
2. Note. [Observed] `apps/three-surface-poc/src/polaris-generation/dossier-atlas.ts:41-43`: where the split is `unknown`, the index drops the read-in-depth sentence from `<p class="atlas-coverage" data-epistemic="inferred">` and writes the split sentence as a separate `<p class="atlas-split">` after it. The spec says "in place of the read-in-depth sentence, the split sentence ... marked `data-epistemic="unknown"`". [Inferred] A separate element is the only way to carry its own Unknown marking, and the scenario at spec.md:3165 asks only that the page "hold the sentence", so this conforms, but the "in place of" wording reads as same-position. Repair: none needed in code. Optionally, a later amendment could say "after the coverage line".
3. Note. [Observed] `packages/polaris-dossier/src/render.ts:484-496`: `importEdgesOfRecord` accepts any edge whose `from` and `to` are strings. It checks neither the edge's other closed-form field (`statements`, a positive integer in `ImportEdgeEntry`) nor that the paths are `package.json` paths of the tree. The doc comment says "every edge must hold its closed form". The check record is within the agent sessions' write reach, so [Inferred] a planted record can inflate a card's `at least <n>` floor. It cannot name anything, because dependents are a count only, which the probe confirmed with edges from a secret path. Repair: validate `statements` and require `from`/`to` to end in `package.json` (or to be tree paths), returning `unknown` otherwise, as `importFactOf` does for facts; or narrow the comment.
4. Note. [Observed] `packages/polaris-dossier/src/atlas.ts:104`: a unit is left out only by a secret-detector match. A unit under a policy-denied directory (`deniedDirectoryNames`: `.ssh`, `.aws`, `.kube`, `.docker`, `.terraform`, `.gnupg`) or with a denied basename prefix in its path, which no detector matches, is carded with its path shown. This conforms to the clause ("left out where its path or any of its directory prefixes ... is matched by a secret detector"), and [Observed] the manifest member already lists such candidates by path as `denied-path` Unknown files (`manifest-facts.ts:172-173`), so the atlas adds no new exposure. Recorded so the owner-class boundary is visible: widening the leave-out to denied paths is a stricter choice open to agents; nothing here weakens SEC-5. Repair: none required.

## Not verified

- `npm run check:all` (e2e tier, governance battery) was not run. Neither was `python3 scripts/check_governance.py`, nor the other changes in `scripts/check_spec_reconciliation.py` and `scripts/count_polaris_effective_scenarios.py`.
- The spec, design, SEMANTIC-DELTA and the spec review raw were taken as already reviewed (per brief). I read only the 2.73 paragraphs and the scenarios cited above.
- The author's mutation evidence files (`atlas-pages-mutation-r1/r2-2026-11-30.json`) were not re-run mutant by mutant. Only the nine spot mutations above were run.
- No live `syzygy` render on a real repository. The probe composed `deriveAtlas` with `renderLocalDossier`, not `renderRun` (see finding 1).
- The rendered-design packet's contents for atlas pages, and the content security policy meta on atlas pages, were not inspected byte by byte. They come from the shared `add()` path.
