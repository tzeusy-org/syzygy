# Owner ruling — a Syzygy site session may read tracked files unscreened

Date: 2026-12-25

Owner: Tzeusy

Decision ID: `OWNER-RULING-SYZYGY-SKILL-TRACKED-READS-2026-12-25`

An owner-class decision (VIS-4, class 2: secrets), recorded as the owner's
words with the commit that adds this file. It edits no doctrine file.

## The question

As put to the owner in the Claude Code CLI on 2026-12-25, about the sessions
of the [`syzygy` skill](../../../.agents/skills/syzygy/SKILL.md):

> "One question remains: may these sessions read projects without secret
> screening?"

The message added that the security rules allow this only for Polaris dossier
sessions, if disclosed (SEC-2's exception, D11), that the skill discloses it on
the site's front page, and that a "no" would add a screening step.

## The owner's words

> "yes, dont care about secret screening from version-controlled files"

## What it decides

- A session of the `syzygy` skill, specialists included, may read a project's
  version-controlled files without secret screening. What it reads may reach
  the run's declared model provider.

## What it does not decide

`[Inferred]` The lead session's reading, open to the owner's correction:

- **Other files.** The words name version-controlled files. Untracked and
  ignored files, and a folder without version control, are not covered. The
  skill reads no untracked file, and asks its user before reading a plain
  folder.
- **Tracker text.** Neither the question nor the answer mentions issues and
  pull requests. The skill reads them through tools already signed in.
- **Other sessions and features.** The question was about this skill only.
- **Output.** SEC-5 still holds for what is written: a secret found in a
  source never appears on the site or in its data files.
- **Disclosure and provider.** Both conditions of D11 stay: the site names the
  provider and says the files were read unscreened.
- **Doctrine text.** SEC-2 still says its exception "covers no other session or
  feature". Changing that sentence is the owner's.
