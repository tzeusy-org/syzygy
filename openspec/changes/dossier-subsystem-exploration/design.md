# Design — subsystem exploration (version 2.102)

## D1. Version and predecessor

- [Observed] The predecessor is REQ-polaris-generation-034 as the dossier computed-count basis amendment 2.101 states it (`openspec/changes/dossier-computed-count-basis/proposed/polaris-generation/spec.md`, A-415, tag `polaris-dossier-computed-count-basis-v2.101`), the newest effective REQ-034 on main.
- [Observed] This change was drafted and reviewed as 2.99 over the dossier review reports REQ-034 (2.97), reviewed bytes sha256 `a28903d5…3faf` at `29ac5870a`. Page chrome took 2.99 first, so the change is rebuilt as 2.100 over page chrome's REQ-034. `docs/evidence/syzygy-fnry-10/rebuild_proof.py` proves the rebuild changes nothing else: the predecessor block is page chrome's byte for byte, and the inserted runs equal the reviewed ones but for four listed substitutions (the version in two places and the two navigation clauses). Its `--selftest` holds five negative controls.
- [Observed] Profile flamegraphs then took 2.100 (A-414), so the change is composed as 2.101 over flamegraphs' REQ-034. `docs/evidence/syzygy-fnry-10/compose_proof.py` proves the composition: the predecessor block is flamegraphs' byte for byte, read from its tag; each of the three runs reviewed at `8266398d5` follows flamegraphs' own edit at the same junction (its three paragraphs before the first scenario, its rewritten falsifier bullet, its five closing scenarios); the runs are byte-identical but for the version in the case bullet and in the body's opening sentence; and one blank line separates the closing scenarios, since flamegraphs' block ends its spec. Its `--selftest` refuses a wrong position, an altered run byte, an unlisted substitution, a changed predecessor byte and a dropped substitution.
- [Observed] Computed-count basis then took 2.101 (A-415), so the change is composed as 2.102 over basis's REQ-034. Basis inserts at exactly the three junctions where the reviewed 2.101 runs sit (a paragraph before the first scenario, a case bullet after the falsifier, three closing scenarios), and `docs/evidence/syzygy-fnry-10/compose_proof_2102.py` proves the composition: the predecessor block is basis's byte for byte, read from its tag; each run reviewed at `33980dc52` follows basis's insertion at its junction; the head is the literal title, banner and heading; and the runs are byte-identical but for the version in the case bullet and in the body's opening sentence. No separator is owed. Its `--selftest` holds nine negative controls. `compose_proof.py` keeps proving 2.101 from `33980dc52`.
- [Observed] Every reader of these versions treats them as labels or as integer pairs, so 2.100, 2.101 and 2.102 are safe: the sweep is recorded with its denominator in the lane report and the rebuild review.
- [Observed] The lean rescope keeps this work. The A-384 backlog dispositions for syzygy-fnry.10 and syzygy-3efd.49 are `"disposition": "keep"` (`docs/evidence/syzygy-jcgd-10/dispositions-2026-12-03.json`, the rows with those ids), fnry.10's reason being "Preserve the bounded archetype inference, admitted subsystem exploration and coverage receipt on the originating issue. A skill may use supported results when selecting authored pages."
- [Observed] The owner gate syzygy-fj2q is closed, so syzygy-fnry.10 is runnable.

## D2. The partition is a check-time artifact, not part of the brief

The bead's design put the partition in the brief. At the current head the brief clause reads: "The brief SHALL carry no source body: its repository identity, full pinned revision, real clone read location, declared provider and eligible content classes, visibility, committed policy identity/version/digest and finite configuration are run metadata, labelled Inferred". The original wording at `openspec/changes/polaris-dossier-local-agent-mode/specs/polaris-generation/spec.md:230` was "no project content beyond the repository identity and the pinned revision". A list of subsystem paths is not a source body, but it is project content of a kind no brief carries today, and reading the amended clause as admitting it would be an interpretation, not a rule.

Two routes were open: amend the clause, or deliver the partition at check. This change takes the second.

- [Observed] The path-only census already set the precedent: `packages/polaris-dossier/src/census.ts` sends its paths to the inventory brief and to `syzygy dossier check`'s output, "never the authoring brief", by the lead's ruling (b).
- [Inferred] Check already lists the pinned tree for the derived structure and already holds the import facts the ranking needs, so the partition comes from the one listing that coverage is checked against. A partition in the brief would be a second derivation that check must reproduce.
- [Inferred] The brief stays a function of run metadata and Syzygy's fixed text, so no brief-clause delta is needed and the brief's digest still moves only by version.
- [Inferred] The cost is one extra check before the author knows the partition. A first draft may carry an empty `subsystems` member, and its check prints the partition and one `subsystem-uncovered` finding per subsystem. That is the existing first-draft pattern of `systemMapDeclarations`.

## D3. Scouts are subagents of the authoring session

REQ-035 governs the inventory and the reviews, each in a separate top-level session the operator starts or an attended context REQ-048 starts. It says a subagent of the authoring session "SHALL NOT satisfy the inventory or a review". It says nothing against the authoring session using subagents for its own authoring, and the skill already says "Subagents you start follow the same rule".

- [Inferred] A scout is therefore part of the authoring session: its reads are the author's D11 raw reads, sent to the run's declared provider and covered by the disclosure those reads already carry. It adds no consent, no provider, no model and no read outside the pinned clone. The brief and the skill tell the author to start scouts with its own agent tool and to name its own model explicitly, never another, because an agent tool's subagent may default to a different model of the same provider (review R-SUBSYS-SPEC-1, note 9). Syzygy cannot observe that, so it is Inferred and unobservable, and a v31 render's appendix discloses that the authoring session may have used scouts whose model and tool Syzygy did not observe.
- [Inferred] So REQ-035 is unchanged. `session-handover.ts` is unchanged too: it prints prompts for sessions the operator starts, and a scout prompt printed there would make the scout a Syzygy-issued role, which is a REQ-035 change. The hand-over to a scout is the brief's fixed paragraph and the skill's pointer to it. The author writes the subagent's instructions from them, and the author answers for every card.
- Not chosen: separate operator-started scout sessions. They would add a role to REQ-035, a launch-form record per scout and an operator action per subsystem, with no gain in independence. A card is the author's claim, checked like any other and reviewed for fidelity, never an independent verdict.

## D4. Partition thresholds

| Basis | Applies when | Subsystems |
| --- | --- | --- |
| `manifest` | 2 to 500 outer unit directories | each outer unit directory, plus `.` for the rest |
| `top-level` | otherwise, more than 2000 blobs and 2 to 500 top-level directories | each top-level directory, plus `.` for root files |
| `whole` | otherwise | `.` alone |

- [Observed] Manifest units reuse rule `atlas-cards` version 1's definition: the candidates of the four package recognizers, found by path alone, not set apart, with secret-matched units left out and counted. No blob is read.
- [Inferred] A nested unit joins its outer unit. A Sentry-sized tree has hundreds of nested packages, and a flat list of every manifest would bury the few that organize the tree. The atlas cards still list every unit.
- [Observed] The edges are fixed by the words: 2 and 500 directories take a basis and 1 and 501 do not; 2001 blobs can take `top-level` and 2000 cannot. The blob count is every blob entry of the listing (modes `100644`, `100755`, `120000`), screened or not, gitlinks excluded, since a count names nothing. The directory counts are admitted directories alone, since a directory the screen leaves out is no subsystem and cannot make up the two to 500 (note 4).
- [Inferred] The bounds 2, 500 and 2000 are judgements, Inferred until measured. With two directories, one subsystem would be no division. Past 500 subsystems no draft can card a useful share of the tree. 2000 blobs is roughly twice the atlas's 1,000-fact list and far past what one context reads whole. A later version may move them.

## D4a. Screening a directory name (review finding 2)

A subsystem's path is printed in the check report, written to the check record and published on the subsystems page and in `machine.json`, so a directory may name a subsystem only where the run's screen admits its name. The test is never narrower than the existing precedent, rule `size-partition` version 1's candidate test ("no secret detector of the run's screen matches its path or any of its leading directories, and it holds at least one first-party file whose path, and each of whose leading directories, no secret detector matches"), and is stricter in two ways:

- [Observed] Each path and leading directory is read as a path and as text, as `secretPathOf` reads one (the path detectors, then the body detectors over the path's own text).
- [Observed] The file that lets a directory be named must also be admitted by path: no denied path, no secret detector match and a content class that admits it. A directory whose every file is a denied path, or admitted by no content class, names nothing.

A directory the screen does not admit is left out, counted in `leftOut` and named nowhere, and its blobs belong to the subsystem that holds it. The screen has no undecided outcome: its detectors compile at load, and a screen that cannot load refuses check at its screen stage, as it does for every draft, so no partition is written. Code review R10-CODE (notes 1 and 5) tightened it twice more: a directory that a denied-path rule denies, or one under such a directory, read as a file path, is left out even where it holds admitted files (a directory named `secrets.json` or `x.pem`); and a directory whose path holds a C0 or C1 control character or DEL is left out, fail closed. Rule `size-partition` version 1 is left as it is and differs from this test on both points: it names such directories where they hold a first-party file.

If any part of this were ever narrower than the precedent, it would be an owner-class weakening of SEC-5 and would go to the owner; as written it is stricter.

## D5. Centrality and scout assignment

- [Observed] The import facts (version 2.39) give unit-level edges between `package.json` paths, read from TypeScript files alone. Rule `atlas-cards` version 1 already counts dependents from them as a floor.
- [Inferred] A subsystem's centrality is the number of distinct other subsystems that import it, a floor, and Unknown without import facts (VIS-2). Ranking by in-degree is the simplest measure a reader can recompute, and a subsystem many others import is the one a newcomer most needs explained.
- [Observed] Check takes the edges from the `importFacts` member it derives in the same run, in memory: no record and no `edges` list is read, so the relation-witness rule's sentence that the `edges` list is not read stays true, and no malformed member can reach the rule. The render reads no edge for this rule; it reads check's partition (D6a). An edge with an end under a left-out directory is not counted (note 10).
- The assignment rule is mechanical where it can be: the brief tells the author to read the most central subsystems first and to give up the least central first, and check refuses a deferral of a subsystem more central than one the draft carded. The order of entries within either list is free and never checked (note 8). Where the ranking is Unknown, check refuses nothing on order and the author chooses.

## D6. Cards in draft schema v31

A card is `{subsystem, summary, responsibilities}`, whose blocks have the paragraph claim form. They therefore get every existing claim rule, enter the fidelity packet's claim-block denominator and are reviewed like any other claim. A deferral is `{subsystem, reason: "deferred-by-budget"}`. A card's citations must belong to its subsystem, which keeps a card about the subsystem it names. The coverage rule, unknown and duplicate ids, deferral order and card scope are repair findings.

Counting (review finding 1): check reads `cards`, then `deferred`, each in array order. The first entry naming a subsystem decides it. A later entry naming the same subsystem is a `subsystem-duplicate`, and an entry naming no subsystem is a `subsystem-unknown`. Neither takes part in any other subsystem rule, so a carded subsystem's duplicate deferral raises no order finding; this was chosen so that one mistake gives one finding. The receipt `subsystemCoverage` counts subsystems, not entries: `carded` and `deferred` count subsystems by their first naming entry and `uncovered` counts the rest, so the three sum to `subsystems`. A duplicate card's blocks are still claim blocks, since they are in the draft and in the fidelity packet.

An Unknown partition decides no coverage finding, so a draft may pass with it. Its coverage is never shown as complete (VIS-2, note 7): the receipt is the text `Unknown (<why>)` with the partition's why, never null (code review R10-CODE note 6), and the subsystems page reads `Coverage: Unknown`. A bounded check record holds neither member, and the report says so; a bounded revision never passes, so it never renders (note 6).

A draft is checked as its own schema checks it, so a run issued brief v39 may submit a v30 draft and pass with no subsystem coverage. Check keeps that long-standing rule and adds one advice line to the report, `subsystem coverage not checked: draft schema v30`, with no change of outcome (R10-CODE note 3).

Stated limit (R10-CODE note 4, Inferred): the render reads check's partition and does not derive it again or repeat the card-scope rule, so an edit of the record and the draft together that keeps the closed form and the screen (two rows' paths exchanged, say) renders as written. The page labels the partition Inferred.

## D6a. The render reads check's partition (review note 5)

The render reads the partition from the rendered revision's check record and derives none, so the cards that check decided coverage over are the cards the page shows against the same partition. The member lies within the agent sessions' write reach, so the render reads it under the record read bound and a closed form, and re-screens every path against its own listing and the run's screen with the partition rule's test. A member that is absent, Unknown, malformed or naming a withheld path, or one the draft's entries do not match, makes the render's partition Unknown with its why. The page is still published in its Unknown form, so every card that reached the fidelity packet renders, under its identity, with `Path: Unknown.`. No card is dropped silently.

## D7. The subsystems page and the lean rescope

- [Observed] The lean rescope retires automatic map and atlas routes for the lean form, and keeps the retained forms' automatic routes ("The predecessor's automatic default production ... applies to the retained forms"). This version changes only the retained quantitative-figures form, through brief v39 and schema v31. The lean form's issued schema carries no `subsystems` member and its render publishes no subsystems page. A later lean version may admit the cards as evidence for authored pages, as the keep disposition allows.
- [Inferred] Tension, recorded for the adoption row (review note 11): the change adds a new automatic page route, the subsystems page, to the retained quantitative-figures form, the form the A-384 direction is moving away from, and not to the lean form. The choice is deliberate: the default non-lean run is still the quantitative-figures form, so that is where a large-tree run needs the coverage receipt now, and lean admission of the cards waits for a later lean version, as the keep disposition foresees. The adoption row states this choice.
- [Inferred] One page, `atlas/subsystems.html`, sits in the persistent navigation after the atlas index where the atlas is published and after the size and coverage page otherwise. Page chrome 2.99 removed `contents.html` from operator-agent renders, so the navigation, not a contents page, carries the link. The derived atlas cards remain the population view; the subsystems page is the read view, in rank order, with each card or its deferral.

## D8. Bytes

Only v31 renders change, including one run-disclosure item in the appendix. A v30 or earlier draft, the lean form and provider mode render the same bytes, and the provider golden does not move. No consent, provider, model, read scope or egress changes, and no screening rule is relaxed: the directory-name test of D4a only withholds more.
