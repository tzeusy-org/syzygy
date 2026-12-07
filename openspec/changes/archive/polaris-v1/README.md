# `openspec/changes/archive/polaris-v1/` — archived, binds nothing

> **Archived 2026-12-07 by owner direction. Superseded. Nothing here binds.
> Read only for reference.**

These are the 128 changes of the first-generation `polaris-generation`
capability: the generalized Polaris manifesto generator, its understanding
amendment, the non-governed narrative profile, the dossier and Lean dossier
changes. On 2026-12-07 the owner directed that Polaris be rewritten from
scratch and that the existing estate be archived and kept only for
reference:

> "For all intents and purposes, treat our existing Polaris code as
> disposable; in fact, start by archiving it and only keeping it for
> reference. Do the same for specs, but keep the core heart-and-soul."

What that means for a reader:

- **No requirement here is in force.** No `REQ-polaris-generation-*`
  identifier binds an implementation, and none is a baseline that a new
  specification must amend. A new Polaris is specified separately.
- **The code these changes specified is not in the tree.** It is at the
  annotated tag `polaris-v1-final` (`git show polaris-v1-final`), the last
  commit of `main` before the archive. `docs/archive/polaris-v1-removed-paths.txt`
  lists every path the archive removed from the tree, so
  `git show polaris-v1-final:<path>` recovers any of them.
- **Each directory is byte-for-byte what it was** under
  `openspec/changes/<same-name>/` at that tag; only its location changed.
  A relative link or a path written inside one of these files therefore
  still reads from its original location (two levels shallower) and may
  not resolve from here. The files are not edited to repair that: several
  are bound at an exact digest by acts that remain recorded as history.
- **Decision records, evidence and retained reviews stay where they were**
  (`.syzygy/governance/decisions/`, `docs/evidence/`, `docs/reviews/`).
  They describe the estate as it stood and name its old paths.
- **Not archived:** the Three-Surface POC and the project-wide Butlers
  model (`three-surface-poc-experience`,
  `polaris-project-wide-butlers-model`, `poc-marker-population-evidence`)
  and Capability 1. They share the codename and are a different product
  line; they stay under `openspec/changes/`.

The adoption that recorded the mechanics of the archive is row A-442 of
[`AGENT-ADOPTIONS.md`](../../../../.syzygy/governance/decisions/AGENT-ADOPTIONS.md).
