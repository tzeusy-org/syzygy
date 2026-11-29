# Design — example premise (version 2.71)

[Inferred] This is version 2.71 of REQ-polaris-generation-034, for syzygy-3efd.55 (pursuit 2026-11-21, Q14 slice 2). It is drafted on `agent/syzygy-3efd.55` over main's newest REQ-034, the CLI and library packs 2.69. The specification and the code are separate commits on that one branch.

## D1. The version label, the predecessor and the numbers

- [Observed] Sweep of 2026-11-30, over the `origin` tags matching `*-v2.*`, main, and every `origin/agent/*` branch's proposed specifications:
  - tagged: 2.80, 2.83 and 2.84, the highest tag;
  - given to other lanes: 2.81 and 2.82 (row A-361's note);
  - claimed: 2.70, by `agent/syzygy-3efd.47` (`dossier-size-coverage`);
  - no ref names 2.71, so this change takes 2.71 and the tag `polaris-dossier-example-premise-v2.71`.
- [Observed] On the same sweep, A-366 is held on the `agent/syzygy-3efd.47` branches, A-367 on `agent/syzygy-3efd.99`, and A-368 is given to syzygy-3efd.100, so this change takes A-369.
- [Observed] The predecessor is 2.69 (row A-365, tag `polaris-dossier-cli-library-packs-v2.69`), the effective text on main. If 2.70 lands first, this version is rebuilt over it by the build script's four predecessor constants. Its anchors are:
  - 2.66's deferral sentence;
  - the first line of 2.66's example-findings paragraph;
  - the first running-example scenario's WHEN wording;
  - the scenario heading it inserts before;
  - the ends of the Case, Oracle and Falsifier lines.

  2.70 would have to change one of them to break the build.
- [Observed] REQ-034 goes from 438 to 440 scenarios.

## D2. What a premise file is

- [Inferred] A premise file is judged from the cited path alone, under rules the structure record (version 2.3) already names: `vendored-path`, `generated-path`, `tests-path`, `docs-tree` and `language-by-extension`, plus the example segments rule `server-entry` excludes (`example`, `examples`, `sample`, `samples`, `demo`, `demos`). Reusing them means a reader can check any citation's class against the record's own rules, and no rule's bytes or version moves. The record's `rules` list is unchanged.
- [Inferred] Vendored and generated paths are set apart first, as the record sets them apart first. A test under `vendor/` belongs to someone else's project, and a file under `build/` was made by a tool, so neither is the project's own.
- [Inferred] Documentation covers two cases:
  - a path under a `docs-tree` top-level directory;
  - a Markdown, reStructuredText or AsciiDoc file anywhere, which admits the README, where most projects show their first example.

  Plain text is left out, because a `.txt` file is as often data as prose.
- [Inferred] The rule asks that at least one citation names a premise file, not all of them. A premise may also cite the source the example exercises.
- [Inferred] Rejected alternatives:
  - Reading the cited body to see whether it holds a test. That needs a body read the structure record was built never to make, and it would still not show the test is the case the premise states.
  - A new derive rule. A new rule would put another entry in the record's `rules` list, and every structure record's bytes would move.

## D3. When the finding is reported, and where

- [Inferred] The rule reads `steps[0]` only when it names a step's paragraph and drew none of 2.66's step findings at `$.example.steps[0]`: an unresolved reference, an uncited step or a step on no page. A step that already fails is not reported twice, and an uncited first step has no citation to classify.
- [Inferred] The finding follows every finding of 2.66's example paragraph, the coverage findings among them, and precedes 2.57's identity screening, which stays last. The order of every earlier finding is unchanged, so a draft that draws no premise finding gets exactly the findings it got before.
- [Inferred] Its detail names the block as 2.56 lets a detail name it: `` <block>: the premise, the running example's first step, cites a test, an example or a documentation file of the project ``.

## D4. Check's alone: the render's re-check and the bytes

- [Inferred] Decision: a stored draft that passed check keeps rendering byte-identically under this version, and only a new check reports the premise finding. Each case has its scenario:
  - a check of a fresh draft whose premise cites only ordinary source reports the finding and the draft does not proceed: "The premise cites a test, an example or a documentation file";
  - the render of a stored draft that passed check under 2.69 with such a premise is unchanged, page and `machine.json` byte for byte, while a new check of the same draft reports the finding: "A stored draft whose premise cites ordinary source still renders".
- [Observed] The render re-checks a draft that passed check and renders nothing if that re-check finds any finding (`render.ts`, refusal stage `rederive`). It re-derives 2.66's example findings there.
- [Inferred] If the render re-checked the premise too, a stored v22 or v23 draft that passed check under 2.66 to 2.69 with an ordinary-source premise would stop rendering. So the finding is check's alone. [Observed] Version 2.67's sentence "every stored draft, of any schema, that passed check before still passes it and renders the same bytes" speaks of its own change, the state kinds, and is carried unchanged. [Inferred] This version keeps the rendering half of that for its own change, and states the exception to the checking half: a new check reports the finding.
- [Inferred] Leaving the finding out of the render loses no protection. The rule reads the draft alone, so a draft checked under 2.71 cannot gain it between its check and its render.
- [Inferred] A new check of a stored draft does report the finding. That is the intended tightening: 2.66 deferred the rule to this version by name, and brief v30 has asked for this premise since 2.66.
- [Observed] Nothing else moves:
  - no draft schema, brief, check record member, `machine.json`, `dossier.json`, `derived-structure.json` or page byte;
  - the provider mode, which renders no running example; its golden is unchanged.

## D5. Scenarios

- [Observed] The first running-example scenario now says that `e1` and `e2` cite `README.md`, a documentation file. Its draft and the drafts built from it still pass. Without that, its third scenario, whose steps are `["e2", "e1"]`, would gain the new finding. The code's fixtures already cite `README.md`.
- [Inferred] Two scenarios are added:
  - "The premise cites a test, an example or a documentation file" covers a refused ordinary-source premise, each premise class, each set-apart ground, a premise citing both kinds, and an unresolved first step;
  - "A stored draft whose premise cites ordinary source still renders" states D4.
