# Review: syzygy-3efd.42 deployment view spec 2.77
Verdict: REVISE
Reviewed commit: d2ad2a76d16f6c5466db8d0832f8f4687abc335e
Reviewer: fresh-context general-purpose agent, 2026-11-30

Subject: origin/agent/syzygy-3efd.42-spec at d2ad2a76d, diffed against merge-base 46aa4aaa247697eee75f530b8fc600b3b792d04b. Package: openspec/changes/dossier-deployment-view/. Spec paths below are relative to that package. `spec.md` means proposed/polaris-generation/spec.md (sha256 7a12968281de826637a474b655b7d6a44a9ca5f4792150d4ef888676ed26d42e). Inserted paragraphs are spec.md:478-490; scenarios start at spec.md:3335.

The head was first a60e0508e91c53bebd3f7dad83b8e918ac92c4dc. [Observed] The diff from a60e0508e to d2ad2a76d touches only scripts/check_spec_reconciliation.py, at two lines in `depview_cases`. One fixes a docstring typo ("deployment view'" becomes "deployment view's"). The other changes the selftest mutant label prefix from `page-views-` to `deployment-view-`. Nothing else changed.

## Findings

1. **blocking**: a false zero through `valuesLeftOut` (VIS-2). spec.md:480.
   - [Observed] Version 2.7 (spec.md:192) says a fact is not recorded, and is counted in `valuesLeftOut`, when it is too long, holds control characters, or is matched by a secret detector. For example, a Compose service whose key matches a secret detector yields no `service` fact.
   - [Observed] The `none-declared` condition is: member established, every candidate read for facts and listed, and `factsNotListed` zero. It does not require `valuesLeftOut` to be zero.
   - [Inferred] So a compose.yaml whose only service is dropped by the value check gives `none-declared`. The page then prints "no Compose file ... declares a service". That is a false absence, and it is exactly the guess the bead forbids.
   - [Observed] The sibling rule at spec.md:204 (import targets) enumerates `secretPathsLeftOut`, `setApart`, `unknown`, `valuesLeftOut` and `filesNotListed` all zero, plus `factsNotListed` zero.
   - Repair:
     - State `none-declared` as an explicit predicate over the three recognizer entries: `secretPathsLeftOut`, `setApart`, `unknown`, `valuesLeftOut` and `filesNotListed` all zero, and the member's `factsNotListed` zero.
     - Give a reason literal for `valuesLeftOut`, or fold it into an enumerated reason.
     - Add a scenario: a Compose service dropped by the value check gives `unknown`, not `none-declared`.

2. **blocking**: the `unknown` reasons do not cover every way `none-declared` can fail. spec.md:480 and spec.md:484.
   - [Observed] `candidates` = `secretPathsLeftOut` + `setApart` + `inferred` + `unknown` (spec.md:194). A secret-path candidate or a set-apart candidate (for example a docker-compose.yml under a tests directory) is never "read for facts", so `none-declared` fails.
   - [Observed] But the reasons are only these: `manifests`; `unread`, "a candidate file ... is Unknown or is counted and not listed"; and `not-listed`.
   - [Inferred] "Counted and not listed" naturally reads as `filesNotListed`. A secret-path or set-apart candidate is neither an Unknown file entry nor in `filesNotListed`, so no reason is defined for it. An implementer could also wrongly treat such a candidate as not a "candidate file" and emit `none-declared`.
   - [Observed] The rendered `unread` sentence ("was not read for facts or is not listed") reads as a fit, but the rule text and design D4 ("Unknown or not listed") do not name these members.
   - Repair: map each failing member to a reason by name, in order. Add a scenario with a set-apart or secret-path Compose candidate and no other declaration, showing its literal sentence.

3. **blocking**: the deployment figure on a deployment page contradicts version 2.9's map style rule. spec.md:484, against spec.md:226.
   - [Observed] Version 2.9 says a map figure's two forms are switched by a container size query, and "A map page carries that query for each W its figures take, and the style rules of the two forms, and no other page carries a map style rule."
   - [Observed] The code agrees: `MAP_FORMS_CSS` in apps/three-surface-poc/src/polaris-generation/dossier-site.ts:2239 is documented as "only a map page carries".
   - [Observed] The new paragraph draws "the same figure" on a section or deep-dive page and says "nowhere else in the page does anything change".
   - [Inferred] Without the map style rules, that page shows both forms at once, or shows them unstyled. With them, it breaks the 2.9 sentence, which this version does not amend.
   - Repair:
     - Amend the 2.9 sentence explicitly: a deployment page that shows the view carries `MAP_FORMS_CSS` and the width query for its W.
     - Drop "nowhere else in the page does anything change" in favour of an enumerated list of what changes (figure, style rules).
     - Add a THEN clause on the page's style to the deployment-page scenario (spec.md:3364).

4. **blocking**: the "index" of the figure is undefined, and the page figure's status in check is not stated. spec.md:484.
   - Index:
     - [Observed] The text gives the figure an "index" `map-infrastructure-1` or `deployment-<id>`. No predecessor clause defines a map figure's index: zero hits for `map-ci-`, `map-units-` or `map-directories` in spec.md.
     - [Observed] In code, the index becomes `id="diagram-title-<index>"` and `id="diagram-text-<index>"` (dossier-site.ts:2267-2268).
     - [Inferred] The bytes this index produces are therefore unspecified. `deployment-<id>` may also collide with an author diagram whose identity is `deployment-<id>`, because both feed `diagram-title-…` ids on the same page.
   - Status in check:
     - [Observed] Version 2.9 says "No map figure is a figure of the draft: check's figure fit does not list it, the reading ledger does not count it, and it takes no entry in the fidelity verdict" (spec.md:226).
     - [Inferred] The text does not say whether the copy on a deployment page is counted by that page's reading ledger, figure fit, size report or contents.
   - Repair:
     - State the attributes the index produces.
     - State that `deployment-<id>` cannot collide with a diagram identity (by grammar or by a reserved prefix), or choose a prefix the diagram grammar refuses.
     - State the copy's status under figure fit, the reading ledger, the size report, the name index and contents.

5. **note**: the head and README disagree with the requirement on which schemas keep their bytes. spec.md:3, spec.md:482, spec.md:490, README.md bullet 6, openspec/README.md row.
   - [Observed] The file head and README say "A draft of schema v25 or earlier keeps its findings and its bytes". Table paragraph spec.md:482 says table v1 "stays the table a draft of schema v24 or v25 is read against". Yet the requirement's own guard (spec.md:490) says "schema v24 or earlier".
   - [Observed] Over 2.74 no schema v25 exists: the build script's `PRED_SCHEMA = 'v24'`. The "v25" literals are hard-coded outside the predecessor constants.
   - [Inferred] The text names a schema its composition does not define. The design D1 claim that a rebuild over 2.76 "changes these constants alone" is also optimistic. For example, the v26 paragraph's "the schema-v24 schema" uses `PRED_SCHEMA`, but the "v24 or v25" sentence would need to change in a different way.
   - Repair:
     - Make the head and spec.md:482 consistent with the predecessor actually composed (v24 over 2.74).
     - Derive every schema literal from `PRED_SCHEMA`.
     - Say in D1 that a rebuild retires this review (rule 10).

6. **note**: a partial view counts as the page's view. spec.md:480, spec.md:486; design.md:63.
   - [Observed] Where at least one box exists, the state is `drawn` even if other candidates are Unknown, set apart, secret-path, value-dropped or unlisted. The page-view finding then treats the page as having its view.
   - [Inferred] Design D4 accepts this and relies on the map's coverage line. But the copy on the deployment page carries no coverage line, so a reader of that page sees the figure as complete.
   - Repair: give the figure a note on both placements when the view rests on incomplete reading, or record this as a stated residual in the spec text, not only in design.md.

7. **note**: Kubernetes Secret objects. spec.md:480.
   - [Observed] A `kubernetes-object` of kind `Secret` draws a box `Secret <name>`. Only `kind` and `metadata.name` are read (spec.md:186), and values pass the 2.7 value checks.
   - [Inferred] No secret value can reach the figure. But the brief's "Kubernetes Secret objects are never shown" is not met literally: the object is shown by kind and name, as 2.14's list already shows it.
   - Repair: either state explicitly that a Secret object contributes only its kind and name, already published by 2.14's list, and never its data; or omit boxes of kind `Secret`, with a count.

8. **note**: the legend literal. spec.md:484, spec.md:3338.
   - [Observed] The text and the Compose scenario say "the legend `derived by Syzygy`". Version 2.9's legend lists the line styles the drawing uses, and `derived by Syzygy` is part of the tally sentence. The code passes it as `figureLegend`'s fourth argument (dossier-site.ts:2264).
   - Repair: say the tally reads `<b> boxes and <a> arrows, derived by Syzygy: …` and the legend lists the dashed style, or quote the exact legend bytes.

9. **note**: Compose networks and environment values are not read. [Observed] Version 2.14 reads only `services`, `image`, `ports` and `depends_on` (spec.md:186), so networks, `environment` and `env_file` are never read. The view adds no body read beyond 2.14's facts. The non-goals name Kubernetes selectors and Terraform references, but not Compose networks or volumes. Repair: add networks and volumes, and environment values, to the non-goals and to the rule's "no other recognizer or field" sentence.

10. **note**: the delta script docstring. docs/evidence/syzygy-3efd-42/deployment_view_delta.py:2 reads "Usage: page_views_delta.py <worktree>". Repair: name the script itself.

11. **note**: check's report and escaping. [Observed] The one new finding detail quotes only `<place>` (`section <id>` or `deep dive <id>`), so no repository string reaches check's report, and agent-texts.test.ts's quoted-data rule is not engaged. Labels are escaped by 2.9 ("each label ... escaped as HTML text", spec.md:226). No script is added, because map pages carry none (spec.md:224). The `too-many` count `<n>` is always 26 or more, so it is always plural. No repair needed. Recorded so a later reader need not re-derive it.

## Checks run

- [Observed] Build: `deployment_view_build_spec.py . <tmp>` reproduces spec.md byte for byte (`cmp` silent). `deployment_view_delta.py .` rewrites SEMANTIC-DELTA.md with no git diff.
- [Observed] The predecessor sha is 1cb50d86…062c7a, matching SEMANTIC-DELTA.md. GOVERNING-DEPENDENCIES.json is byte-identical to 2.74's.
- [Observed] Scenarios: `grep -c '^#### Scenario:'` gives 480 for 2.74 and 489 for 2.77, confirmed by a Python regex count, matching D1's +9.
- [Observed] `python3 scripts/check_spec_reconciliation.py --check`: "7 of 7 predicates without FAIL; PASS", exit 0.
- [Observed] `python3 scripts/check_governance.py`: "22 OK, 17 WARN, 0 FAIL (39 checks)", exit 0.
- [Observed] Uniqueness: over the 1,831 lines of `git ls-remote origin`, there are zero refs or tags matching `2\.77`, `A-375`, `v26\b`, `brief-v34|v34\b` or `deployment-view`. `git grep` for `A-375`, `local-draft-v26` and `brief-v34` finds nothing on origin/main (.syzygy, openspec, packages, apps). Searching for those three terms and `2\.77` on origin/agent/syzygy-3efd.46 and origin/agent/syzygy-ea4w.8 also finds nothing.
- [Observed] Literals checked against the predecessor: the 2.74 `page-view` detail literal and the `placement` kind for `deployment` (spec.md:470). The 2.14 alias refusal (`beyond-reader`, spec.md:188) makes the Unknown scenario reachable.
- [Observed] Bead syzygy-3efd.42: outcome and acceptance 1 to 3 map to scenarios 1 and 3 and to the stated golden invariance. Deferrals (Kubernetes selectors, Terraform references, per-file views, Helm and others) are declared in the proposal's non-goals and the design residuals, not silent.

## Not verified

- `check_spec_reconciliation.py --selftest`, including the new `depview_cases` mutants. Not run.
- The census and PROJECT-STATUS figures: no census change is in this diff (pending its row), so it was not derived here.
- Design D5's sweep claim for `page-views-v1` / `PAGE_VIEW_TABLE`. Not re-run.
- The provider golden and stored-draft bytes. This is a spec-only diff with no code; invariance is a stated requirement, not something tested.
- Scenarios 2 and 5-9 were read for coherence only. No implementation exists to run them against.
