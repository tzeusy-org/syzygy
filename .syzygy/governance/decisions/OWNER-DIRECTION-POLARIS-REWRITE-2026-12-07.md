# Owner direction — rewrite Polaris; archive the first generation

Date: 2026-12-07

Owner: Tzeusy

Decision ID: `OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07`

This is a plain owner direction in the shape of
`OWNER-DIRECTION-VERSIONED-SIGNOFF-SCOPE-A-2026-10-02.md`.
- It binds no artifact digest.
- It adds no row to `ACCEPTANCE-ACT-RECORD.md`.
- It registers nothing in `scripts/check_governance.py`.
- It changes no doctrine and decides none of the four owner classes
  (VIS-4). What follows from it is adopted by agents, one row each in
  `AGENT-ADOPTIONS.md`, and stays open to the owner's veto.

## The owner's words

On 2026-12-07, in the Claude Code CLI, the owner wrote:

> "Can you internalize our notes in Obsidian
> `personal-projects/syzygy/polaris/rewrite-proposal/` and (1) propagate
> this into our project-shape (heart-and-soul etc.), then (2) come back to
> me with an implementation plan beginning with specifications drafting and
> closing outstanding incompatible beads?
>
> For all intents and purposes, treat our existing Polaris code as
> disposable; in fact, start by archiving it and only keeping it for
> reference (use a subagent for that; try to avoid letting it bias your
> context). Do the same for specs, but keep the core heart-and-soul. OK for
> you to keep a fair amount of specs, per your discretion.
>
> Gist: I think Polaris has gone off the deep end, with a lot of our work
> amounting in what seems to be an inferior product to a generic low-effort
> visualization super-skill. Instead of trying to rescue it, we want to
> rethink our approach, starting from a high baseline and taking off from
> it with an updated vision."

The notes the owner names are seven drafts in the owner's private vault,
dated 2026-12-07. They are proposals, not adopted text, and they are not
copied here. The direction they develop is stated, in this repository's own
words, in
[the rewrite proposal](../../../openspec/changes/polaris-explanation-rewrite/proposal.md).

## The direction

1. **The first generation is archived, for reference only.** The Polaris
   generation and dossier code and the specifications of the
   `polaris-generation` capability bind nothing from the archive commit on.
   The code is kept at the tag `polaris-v1-final`; the specifications are
   kept under `openspec/changes/archive/polaris-v1/`.
2. **Doctrine is kept as it is.** The owner asked to "keep the core
   heart-and-soul". No doctrine file is edited by this direction.
   [Inferred: the lead's reading] VIS-1's order (truth, then comprehension,
   then momentum, then breadth and fidelity of presentation), VIS-2, SEC-5
   and the D11 disclosure apply to the rewrite unchanged.
3. **The rewrite starts from a high baseline.** [Inferred: the lead's
   reading of "starting from a high baseline and taking off from it"] The
   starting point is what one capable agent session with a general
   visualization skill produces for a repository. Polaris adds to that
   baseline only what the baseline cannot give, and each addition has to
   show a reader benefit.
4. **Specifications come first.** The owner asked for "an implementation
   plan beginning with specifications drafting and closing outstanding
   incompatible beads". No rewrite code is written before its specification
   is adopted by an agent row (VIS-4, CC-SPEC-10).

## What this direction does not decide

- It does not adopt the architecture, rubric, budgets or evaluation design
  in the owner's notes. Those are recommendations the specification stage
  weighs.
- It does not touch Capability 1, the Three-Surface POC or the project-wide
  Butlers model, which share only the codename.
- It does not weaken secret detection or SEC-5, widen provider egress, or
  expose anything beyond the tailnet.
