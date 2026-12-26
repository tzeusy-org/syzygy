---
name: platform
description: Use to launch a Syzygy site, or refresh one of its pages, by pinning the project, dispatching the Polaris, Orrery and Trajectory specialists, and joining, checking and handing over their work.
metadata:
  owner: tze
  authors:
    - tze
    - Claude Opus 5.6
  status: draft
  last_reviewed: "2026-12-26"
---

# Platform

**Goal.** Three specialists' work reads as one site about one moment, and every
link between their pages works.

Platform launches the run and owns what the pages share. It adds no facts about
the project. Read the [site contract](../../references/site-contract.md) first.
It defines the stages, who writes which file, and the rules for everyone.

## Launch

1. Resolve the project root. Check that the output directory is outside it and
   outside any other repository. If the directory has files, go on only if its
   capture shows a Syzygy site for this project.
2. For Git, pin the full commit id of `HEAD` and count uncommitted files, which
   the site leaves out. Then compare `HEAD` with the remote's default branch
   without fetching, for example with `git ls-remote` or `gh api …/compare`. If
   it is behind, ask whether to go on or wait for the user to update the
   checkout: the site would show old code beside current work. If nobody can
   answer, go on and say so on every page. Write `<out>/data/capture.json`.
3. For a plain folder, ask before anyone reads it: with no version control,
   nothing separates project files from private ones, and what is read goes to
   the model provider unscreened. If nobody can answer, stop.
4. Write the page shell and stylesheet in `<out>/assets/`: an HTML skeleton the
   specialists copy, with the header, navigation and label key, and styles for
   an entity, a label, a link list, a table and a figure, using the contract's
   markup. If a design skill is
   available, use it. Doing this first is what makes three separately written
   pages look like one product.

## Dispatch

Give each specialist one subagent, and run a stage's subagents at the same
time. Keep the same subagent through all its stages if the tool allows. If not,
a new one continues from its data file. Without subagents, do the same stages
in order yourself, loading each specialist's subskill when its turn comes.

Brief each with:

- the absolute paths of its subskill, the site contract, and
  `references/providers.json`, to read in full;
- the project path, the pinned revision and the output directory;
- the stage to do, and to stop after it;
- anything the user asked to emphasize;
- the reply wanted: under 150 words, with counts, what it could not read, and
  anything it needs from another specialist. The facts go in its files.

| Stage | Send to | Before moving on |
|---|---|---|
| Record | polaris, orrery, trajectory | All three data files parse, and share the revision |
| Link | orrery, trajectory | Both ends of every link exist |
| Page | polaris, orrery, trajectory | The three pages exist |

Send a problem back to the specialist who owns the file. Do not repair its
facts yourself.

## Join

Write the front page from the data files:

- its own headline: the gap with the largest share of its total, and what that
  gap is about;
- the three headlines, each leading to its page;
- the four gap counts from the contract, each with its total and the items
  behind it;
- coverage: sources read, missing and withheld, across all three records;
- how it was made: the tool, the model provider that received the project's
  content, that sessions read the project's files directly without secret
  screening, and what the pinned revision leaves out: uncommitted
  files, and commits only the remote has.

## Check

Test these with a short script over the finished files, not by eye. Print how
many of each were checked: a check that looked at nothing has not passed.

1. All four pages and four data files exist, and share one revision.
2. Every link in the data files has both ends in the data files.
3. Every link between surfaces appears on both of its pages, and every relative
   address and fragment in the HTML resolves.
4. Every entity in the data files is on its page once, and every id of a goal,
   part or work item on a page is in the data files.
5. Every entity, link and headline has a label with what the contract says it
   needs, and every source it names is in that record's list.
6. The gap counts equal those computed from the data files.
7. No page loads anything from the network.

Then open the pages in a browser, if one is available, at a wide and a narrow
window. Follow one path from a goal to its work to a part and back.

## Refresh one page

If the project has moved since the capture, run the whole site instead: all
pages describe one revision. Otherwise take that one specialist through its
stages. If ids it owned are gone, send the specialists whose links pointed to
them back to the link stage, and have every page that shows a changed link
rewritten. Then join and check.

If there is no site yet, launch one, run that specialist, and write the other
two pages as "Not generated". Links and gaps that depend on them are Unknown.

## Hand over

Give the path of `index.html`, the three headlines, the front page's gap, and
what could not be read. Say which checks ran and which did not.

## Provider

Check `surfaces.platform` in [providers.json](../../references/providers.json)
and follow the provider rules in
[site-contract.md](../../references/site-contract.md#surface-providers). Run an
`adapter` for any `launch`, `join`, or `check` stages it covers; otherwise run
those steps directly.

## Shared visual system

`syzygy site launch` materializes `<out>/assets/style.css` and
`<out>/assets/shell.html` so all four pages (`index.html`, `polaris/index.html`,
`trajectory/index.html`, and `orrery/index.html`) share one offline visual
system:

- **Zero network requests:** local stylesheet and inline SVGs only, opening
  directly from disk and verified by Check 7 (`no-network-loads`).
- **Accessible chrome:** skip link, sticky `.site-nav` highlighting
  `aria-current="page"`, revision/capture metadata bar, stale/plain-folder
  status banner, and an epistemic label key distinguishing `observed`,
  `inferred`, and `unknown` by text, border style, and WCAG 2.2 AA (>= 4.5:1)
  color tokens.
- **Shared primitives:** consistent styles for `[data-headline]` panels,
  `.entity` articles, `.link-list` and `.folded-links` (`> 10` items),
  horizontally scrollable `.table-wrap` tables, and `<figure>` captions down to
  320 px viewports with `prefers-reduced-motion` support.

## Comparing two captures

`syzygy site diff <outA> <outB> [--json]` resolves both output directories
fail-closed, validates `capture.json` and all three surface records inside each
capture (verifying matching revisions within each site), and reports:

- capture metadata (`sameProject`, `projectA`/`projectB`, `revisionA`/`revisionB`,
  `capturedAtA`/`capturedAtB`, `uncommittedDelta`, and `behindRemote` delta);
- per-surface entity deltas (`added`, `removed`, `changed` with exact title,
  label, and fact diffs) and link deltas (`addedLinks`, `removedLinks`) across
  `polaris`, `orrery`, and `trajectory`;
- all four contract gap deltas (`beforeCount`/`beforeTotal`,
  `afterCount`/`afterTotal`, `countDelta`), preserving `"unknown"` whenever a
  contributing surface was unread and never collapsing `"unknown"` into `0`.

## One-command deterministic run

`syzygy site run <project> --out <dir> [options]` runs the full deterministic
pipeline end-to-end without invoking a model:

1. `launch` (honoring `--allow-behind`, `--allow-folder`, `--no-remote`,
   `--tool`, `--provider`)
2. `record`: `polaris record`, `orrery record` (`--snapshot`), and
   `trajectory record` (`--beads-file`, `--gh-issues-file`, `--gh-prs-file`,
   `--no-live-trackers`, `--closed-days`)
3. `link`: `orrery link` (`--snapshot`), then `trajectory link`
4. `page`: `polaris page` (including the five reader-question checks),
   `orrery page`, and `trajectory page`
5. `join`: `<out>/index.html` and the four contract gaps
6. `check`: all seven contract checks

The command fails fast with the exact failing stage name, non-zero exit code,
and full diagnostics if any stage, reader question, or contract check fails.
