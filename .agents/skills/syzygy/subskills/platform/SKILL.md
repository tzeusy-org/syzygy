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
   the site leaves out, without executing repository filters or hooks. Then
   compare `HEAD` with the remote's default branch without fetching or running
   repository remote hooks (for example with a safe HTTPS comparison or
   `gh api …/compare`). If it is behind, ask whether to go on or wait for the
   user to update the checkout: the site would show old code beside current
   work. If nobody can answer, go on and say so on every page. Write
   `<out>/data/capture.json`.
3. For a plain folder, ask before anyone reads it: with no version control,
   nothing separates project files from private ones. Agent-orchestrated runs
   pass `--provider <model>` (and what is read may reach that model provider
   unscreened), while local deterministic `site run` runs without a model
   (`--provider none`) and still requires explicit user agreement before
   reading an unversioned folder. If nobody can answer, stop.
4. Write the shared offline page shell and stylesheet in `<out>/assets/`: an
   HTML skeleton and stylesheet the specialists share so all four pages open
   locally with zero network loads, accessible navigation and contrast, clear
   epistemic labels (`observed`, `inferred`, `unknown`), folded long link
   lists, keyboard-scrollable tables and figures, and readable 320 px layout.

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
| Link | orrery, trajectory | Both ends of every link exist; `orrery` and `trajectory` link stages are order-independent |
| Page | polaris, orrery, trajectory | The three pages exist |

Send a problem back to the specialist who owns the file. Do not repair its
facts yourself.

## Join

Write the front page from the data files:

- its own headline: the gap with the largest share of its total, and what that
  gap is about (or `unknown` when no contributing gap could be computed);
- the three headlines, each leading to its page;
- the four gap counts from the contract, each with its total and the items
  behind it (rendering `unknown` whenever any contributing surface lacked read
  sources, or when Trajectory lacked an open-work tracker);
- coverage: sources read, missing and withheld, across all three records;
- how it was made: the tool, the model provider that received the project's
  content, whether reads were screened or direct, and what the pinned revision
  leaves out (uncommitted files and commits only the remote has).

## Check

Test these with a short script over the finished files, not by eye. Print how
many of each were checked: a check that looked at nothing has not passed.

1. All four pages and four data files exist, share one revision and launch
   generation (`captureId`), and match the capture timestamp.
2. Every link in the data files has both ends in the data files, respects
   surface relation ownership, targets active goals for `realizes`/`serves`,
   and keeps closed work items observed-only.
3. Every link between surfaces appears on both of its pages pointing to the
   counterpart anchor, and every relative address and fragment in the HTML
   resolves inside the site directory.
4. Every entity in the data files is on its page once (not hidden or inside a
   closed disclosure), and every id of a goal, part or work item on a page is
   in the data files.
5. Every entity, link and headline has a valid epistemic label with what the
   contract requires, rendered on its page, and every source it names is
   declared in that record.
6. The gap counts shown on the front page equal those computed from the data
   files, preserving `unknown` when evidence is absent.
7. No page, stylesheet, inline script, or SVG loads anything from the network.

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
[site-contract.md](../../references/site-contract.md#surface-providers). Run the
registered adapter for any stage it covers (`launch`, `join`, `check`, `diff`
for two-capture comparison preserving `unknown` gaps, `run` for a one-command
deterministic end-to-end site build, and `providers` to inspect registry schema
and declared entry/source file presence without executing adapters); use
`--help` on the command declared in `providers.json` for current CLI flags.
Otherwise run those steps directly.
