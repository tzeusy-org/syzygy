---
name: syzygy
description: >
  Generate one local website that makes a project transparent, from an existing
  repository or project folder. It has three cross-linked pages: Polaris (the
  north star), Trajectory (the work in progress) and Orrery (the current
  state). Use for "/syzygy", "generate the Syzygy site for this repo", "show me
  where this project stands and where it is going", or to refresh its Polaris,
  Trajectory or Orrery page.
metadata:
  owner: tze
  authors:
    - tze
    - Claude Opus 5.6
  status: draft
  last_reviewed: "2026-12-26"
---

# Syzygy

One run reads one project at one revision and writes one static site:

| Page | Question it answers | State it shows |
|---|---|---|
| Front page | Where do the three disagree or fall silent? | The gaps between them |
| Polaris | What is this project meant to become? | Desired |
| Trajectory | What work is under way, and what does it lead to? | Execution |
| Orrery | What exists today, and where? | Observed |

The value over three separate reports is the links between them. A reader can
start at a goal, reach the work that serves it, and land on the code that
realizes it, or find out that no such link is recorded.

## Use

```text
/syzygy [project path] [--out <directory>]                       the whole site
/syzygy polaris|orrery|trajectory [project path] [--out <directory>]   one page
```

- **Project path** defaults to the repository or folder of the current
  directory. A folder without Git works, with less to say about history.
- **`--out`** defaults to `~/syzygy-sites/<project folder name>/`. It must lie
  outside the project and outside any other repository.

Take the defaults, and say which you took. Ask before proceeding when:

- the project is ambiguous;
- the output directory holds something other than a Syzygy site for this
  project;
- the project is a plain folder without Git (stop if nobody can answer);
- `HEAD` is behind the remote default branch (if nobody can answer, go on and
  disclose the drift on every page);
- an `optIn` supplement is offered (run it only if the user agrees).

## Subskills

`platform` launches the site. The other three are specialists: each is a
complete brief for a subagent that works on one domain and nothing else.

| Request | Load | Role |
|---|---|---|
| The whole site, or no page named | [platform](subskills/platform/SKILL.md) | Launches the run, dispatches the specialists, joins and checks their work |
| The purpose and goals, "the north star" | [polaris](subskills/polaris/SKILL.md), through platform | Specialist: goals |
| What exists, "the map", "the current state" | [orrery](subskills/orrery/SKILL.md), through platform | Specialist: parts of the project |
| What is under way, blocked or next | [trajectory](subskills/trajectory/SKILL.md), through platform | Specialist: work |

- **Launching a site, or one page of it:** load platform only. It hands each
  specialist its own subskill. Do not read the specialists' files yourself
  when subagents will.
- **Sent here as a specialist:** load your one subskill, the
  [site contract](references/site-contract.md), and your surface's entry in
  [providers.json](references/providers.json), and nothing else here.
- **A question that needs no site:** answer it directly.

The [site contract](references/site-contract.md) is the interface between all
four: files and their owners, identities, labels, links and the rules everyone
follows. Current reference implementations for each surface live in
[providers.json](references/providers.json); update that pointer rather than
the subskills when an implementation moves or adds adapter stages.
