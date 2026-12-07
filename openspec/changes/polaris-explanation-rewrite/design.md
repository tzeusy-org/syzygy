# Polaris explanation rewrite — design boundaries

**Candidate. It binds nothing.** This page fixes the boundaries the
specification is drafted against, and separates what is settled by doctrine
or the owner from what the specification stage still has to decide. The
[proposal](proposal.md) says what a reader gets.

## What governs

| Layer | What it contributes | Where |
|---|---|---|
| Doctrine | Truth before comprehension before presentation; Unknown; three states; SEC-1…5 and D11 | `.syzygy/governance/doctrine/` |
| Owner direction | Archive the first generation; start from a high baseline; specifications first | `decisions/OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md` |
| This change | The capability `polaris-explanation`, written new | `openspec/changes/polaris-explanation-rewrite/` |
| Design bar | The owner's design skill, applied through one compact Polaris profile | named in the specification by version |

The archived `polaris-generation` capability is not a layer. Where the new
specification wants something the old one said, it says it again in its own
requirement.

## Components and what each must not become

| Component | Owns | Must not become |
|---|---|---|
| Source preparation | The pin, screening, the admitted set, source locators | A semantic inventory required before prose can exist |
| Author | The explanation, its figures, its evidence references | A filler of metadata fields and page templates |
| Publication adapter | Safe rendering, the trusted shell, navigation, evidence routes | A rewriter of what the author claimed |
| Quality coach | Relationship coverage, reader friction, at most three repairs | An authority on truth, or a completion certificate |
| Loop controller | Bounds, candidate identity, which candidate is kept, the stop reason | An agent that debates goals each round |
| Evaluation harness | Frozen-recipe comparisons on held-out reader tasks | A second author, or a source of feedback during a held-out run |

## The artifact boundary

A candidate is:

- authored pages and local static assets, each figure with its text
  equivalent;
- one local manifest: candidate, source and recipe identity; page and asset
  paths; evidence references;
- the rendered site;
- one run record: check results, assessments, sparse coverage dispositions,
  the kept candidate, the stop reason and the usage actually counted.

Stable identities for a page, block or figure exist where a repair or an
evidence route needs to point at one. They are local to the candidate. They
are not a knowledge graph.

An assessment belongs to one rendered candidate and one inspected scope. A
change to text, source, layout or rubric ends its validity for what changed.

## Invariants the thin core keeps

1. Pinned and admitted source, with exclusions recorded.
2. Secret screening unchanged, on generated text and publication metadata as
   well as on source reads (SEC-5).
3. References resolve to admitted source; a claimed quotation matches. A
   resolving reference does not show that the interpretation is right.
4. Declared intent, observed implementation, inference and missing evidence
   stay distinguishable where the reader consumes them (VIS-2).
5. Rendering preserves meaning, qualification and source association.
6. No score offsets a trust failure; a partial inspection claims only its
   scope.
7. A new source commit is a new candidate lineage.

## The quality vector

Six dimensions, each an integer 0 to 4 with written anchors, or `null` with
a reason (`unobserved` or `not-applicable`): orientation; explanation and
useful depth; information structure; navigation and evidence access; visual
explanation; accessible use. There is no weighted total. Deleting a required
explanation or figure never turns its dimension into not-applicable.

## Pilot settings, to be measured, not defended

| Setting | Starting value |
|---|---|
| Repair rounds | at most two per generation request |
| Repairs handed to the author | at most three per round |
| Escalation | at most one, for a named question, inside the same budget |
| Coach intake | about 8,000 text tokens and three viewport captures |
| Coach response | about 1,500 output tokens |
| Budget target | whole procedure within 1.5 times a paired plain session |

The capture count limits one assessment packet. It is not a limit on how
many figures an explanation may have, and it does not shrink the set of
relationships that need one.

## Decided for the specification stage

- **Publication contract.** The author writes static HTML, CSS and SVG. The
  adapter admits them through an inert allow-list written and tested for
  this capability. A first-generation module may be recovered from the tag
  for that purpose by a requirement that names it.
- **Screening and pinning.** The requirements are restated in the new
  specification. Which existing detector code is recovered is an
  implementation choice, and no recovered detector is weakened (SEC-5).
- **First subject.** One mechanism of one small public repository, shown
  with a static figure, prose, a text equivalent and evidence routes; then
  the connected whole-project account.
- **Milestones.** One mechanism end to end; calibrate one coach; paired
  unrepaired and looped drafts; reader confirmation; an unfamiliar
  repository and a source-change regeneration.

## Open, and whose it is

| Question | Whose |
|---|---|
| Which model is a good enough coach at what cost | Agents; settled by a calibration set |
| Whether guided steps beat a static figure for a given mechanism | Agents; one information-matched ablation when a decision needs it |
| Where the governed-project (three-state) account reads its declared intent | Agents; a requirement in the first specification |
| Whether the Three-Surface POC's own intent surface is rebuilt on this capability | Agents, later; out of scope here |
| Any change to the D11 exception or to what leaves the machine | The owner (classes 2 and 4) |

## Not established

[Unknown] Which coach model is calibrated; the real cost ratio in currency;
whether the loop improves reader outcomes; whether the recipe transfers
beyond repositories already studied; the accessibility of any generated
site.
