# Design — example premise (version 2.71)

[Inferred] This is version 2.71 of REQ-polaris-generation-034, for syzygy-3efd.55 (pursuit 2026-11-21, Q14 slice 2). It is drafted on `agent/syzygy-3efd.55` over main's newest REQ-034, first the CLI and library packs 2.69 and, since #1096 landed it first, the size and coverage 2.70 (D7). The specification and the code are separate commits on that one branch.

## D1. The version label, the predecessor and the numbers

- [Observed] Sweep of 2026-11-30, over the `origin` tags matching `*-v2.*`, main, and every `origin/agent/*` branch's proposed specifications:
  - tagged: 2.80, 2.83 and 2.84, the highest tag;
  - given to other lanes: 2.81 and 2.82 (row A-361's note);
  - claimed: 2.70, by `agent/syzygy-3efd.47` (`dossier-size-coverage`);
  - no ref names 2.71, so this change takes 2.71 and the tag `polaris-dossier-example-premise-v2.71`.
- [Observed] On the same sweep, A-366 is held on the `agent/syzygy-3efd.47` branches, A-367 on `agent/syzygy-3efd.99`, and A-368 is given to syzygy-3efd.100, so this change takes A-369.
- [Observed] The predecessor is 2.70 (row A-366, tag `polaris-dossier-size-coverage-v2.70`), the effective text on main. This version was first drafted over 2.69 (row A-365) and rebuilt over 2.70 by the build script's four predecessor constants (D7). Its anchors are:
  - 2.66's deferral sentence;
  - the first line of 2.66's example-findings paragraph;
  - the first running-example scenario's WHEN wording;
  - the scenario heading it inserts before;
  - the ends of the Case, Oracle and Falsifier lines.

  2.70 would have to change one of them to break the build.
- [Observed] REQ-034 goes from 448 to 451 scenarios (two added at first, a third by D6); over 2.69 it went from 438 to 441.

## D2. What a premise file is

- [Inferred] A premise file's class is read from the cited path alone, under rules the structure record (version 2.3) already names, each at version 1, and only for a path the record holds (D6): `vendored-path`, `generated-path`, `tests-path`, `docs-tree` and `language-by-extension`, plus the example segments rule `server-entry` excludes (`example`, `examples`, `sample`, `samples`, `demo`, `demos`). Reusing them means a reader can check any citation's class against the record's own rules, and no rule's bytes or version moves. The record's `rules` list is unchanged.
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
  - the render of a stored draft that passed check under 2.70 with such a premise is unchanged, page and `machine.json` byte for byte, while a new check of the same draft reports the finding: "A stored draft whose premise cites ordinary source still renders".
- [Observed] The render re-checks a draft that passed check and renders nothing if that re-check finds any finding (`render.ts`, refusal stage `rederive`). It re-derives 2.66's example findings there.
- [Inferred] If the render re-checked the premise too, a stored v22 or v23 draft that passed check under 2.66 to 2.70 with an ordinary-source premise would stop rendering. So the finding is check's alone. [Observed] Version 2.67's sentence "every stored draft, of any schema, that passed check before still passes it and renders the same bytes" speaks of its own change, the state kinds, and is carried unchanged. [Inferred] This version keeps the rendering half of that for its own change, and states the exception to the checking half: a new check reports the finding.
- [Inferred] Leaving the finding out of the render loses no protection. The rule reads only the draft and the screening outcomes of its cited blobs at the pinned revision, so a draft checked under 2.71 cannot gain it between its check and its render.
- [Inferred] A new check of a stored draft does report the finding. That is the intended tightening: 2.66 deferred the rule to this version by name, and brief v30 has asked for this premise since 2.66.
- [Observed] Nothing else moves:
  - no draft schema, brief, check record member, `machine.json`, `dossier.json`, `derived-structure.json` or page byte;
  - the provider mode, which renders no running example; its golden is unchanged.

## D5. Scenarios

- [Observed] The first running-example scenario now says that `e1` and `e2` cite `README.md`, a documentation file. Its draft and the drafts built from it still pass. Without that, its third scenario, whose steps are `["e2", "e1"]`, would gain the new finding. The code's fixtures already cite `README.md`.
- [Inferred] Three scenarios are added:
  - "The premise cites a test, an example or a documentation file" covers a refused ordinary-source premise, each premise class, each set-apart ground, a premise citing both kinds, and an unresolved first step;
  - "A premise whose path the structure record leaves out" states D6;
  - "A stored draft whose premise cites ordinary source still renders" states D4. Its test compares every rendered file's SHA-256 with literals written from a render of the same stored draft by the code at main `753943173`, version 2.70, before this version's code (D7).

## D6. A path the record leaves out (the lead's agent ruling, review finding 2)

- [Observed] Review 1 (`docs/reviews/syzygy-3efd-55/R-EXPREM-1-RAW.md`, finding 2) found that the text classed a cited path by its name even where the structure record never classes it: a path a secret detector matches, which the record counts and leaves out first, or a path screening excludes.
- [Inferred] Ruling of the team lead, an agent decision under VIS-4 and not the owner's: fail closed. A premise counts only where the structure record holds the cited path and its rules class it a test, an example or a documentation file. A path the record leaves out never names a premise file on its name alone:
  - a path that names no file at the pinned revision (check's `path-absent` finding already reports it);
  - a path screening excludes, by a denied path, its content class or its content;
  - a path a secret detector matches, at the path or at a directory above it.

  A citation with no string `path` names none either; its `schema` finding stands outside `$.example`, so the premise finding is still reported beside it.
- [Inferred] Decision of this lane, an agent decision under VIS-4, which the lead accepted: the record holds a blob that screening admitted with some lines withheld. The path itself is admitted and named, and the check reads only the path's class, never the withheld lines; a premise may well be a test with one redacted line. The ruling names exclusions, and a redaction is not one of them.
- [Inferred] The class still reads no body. The rule takes each cited path's outcome from the citation check (`citedBlobs`: `admitted` or the screening exclusion, its name null where a secret detector matched it), so it adds no read.
- [Observed] Code: `premiseHeldPaths` in `derive.ts` builds the held set; `isPremisePath(path, held)` is false for any path outside it; `check.ts` passes it to `premiseFindings`.
- [Inferred] A third scenario states it: "A premise whose path the structure record leaves out".

## D7. Rebuilt over size and coverage 2.70

- [Observed] Size and coverage 2.70 (A-366, #1096) landed first, so this version is rebuilt over it. The build script changes only its four predecessor constants, and the three sentences that name the predecessor's version now read it from the version constant. Its opening paragraph also drops "judged by the cited path alone", which D6 made false, for the held-path rule.
- [Observed] The rebuild proof (`docs/evidence/syzygy-3efd-55/example_premise_rebuild_proof.py`) reads git objects alone. A three-way merge of 2.71-over-2.69 and 2.70 over 2.69 is clean and equals the rebuilt 2.71, once the header lines and the predecessor's version number are taken from the rebuild. Every rebuilt line that differs from 2.70 is a line this version adds, a header line or one of the version-name lines. Its negative control alters one carried line of the rebuild and must be refused.
- [Observed] The reconciliation and the counter are rewired by replaying 2.70's own wiring one version on (`example_premise_wire_over_2_70.py`). The census is derived by `scripts/count_polaris_effective_scenarios.py`: REQ-034 448 to 451, Polaris 778 to 781.
- [Observed] The stored-draft render pin moved, because 2.70 changes every operator-agent render; this version's code moves no rendered byte. It is recaptured at main `753943173`, without this version's code, run twice, identical. Every one of the 30 moved or added files lies in 2.70's stated changed-bytes population, and only `derived-structure.json` is unmoved (`example-premise-pin-moves-2026-11-30.json`, with its negative control).

## Review

[Observed] One fresh-context review, R-EXPREM-1, at `4becf7e82`, recorded `REVISE`: findings 1 and 2 blocking, 3 to 8 notes. The raw is byte-identical in `docs/reviews/syzygy-3efd-55/R-EXPREM-1-RAW.md`. Each disposition:

1. Repaired. Row A-369 now cites the mutation evidence by a commit-pinned link. Its revert names a command that applies at the branch head: every specification and code commit, newest first. The withdrawal was trial-run with `check_governance.py` at 0 FAIL.
2. Repaired by the lead's agent ruling (D6): fail closed. The specification states it in the 2.71 paragraph and in the scenario "A premise whose path the structure record leaves out". `isPremisePath` reads the held set `premiseHeldPaths` builds from check's cited blobs.
3. Repaired. The paragraph states that a path naming no file at the pinned revision is not held, which check's `path-absent` finding already reports, and the premise finding is reported beside it. The new scenario and a literal test pin both findings.
4. Repaired. A test whose `e1` citation carries no `path` expects the `schema` finding and the premise finding. The re-run mutation round kills the reviewer's M4.
5. Repaired. Every rule is named at version 1, and the documentation extensions are listed (`.md`, `.markdown`, `.rst`, `.adoc`).
6. Repaired. The stored-draft render test compares each rendered file's (30 then, 31 over 2.70) SHA-256, `machine.json` among them, with literals. The literals were written from a render of the same stored draft by the code at merge base `2f469ec2f` (version 2.69), run in a separate worktree.
7. Repaired. `isPremisePath` calls `vendoredOrGeneratedPath`.
8. Left as written, at the lead's direction. The package's "Candidate … No adoption is claimed" head sentence is the house template that versions 2.69 and 2.70's packages carry too. The adoption is read from row A-369, never from a package banner.
