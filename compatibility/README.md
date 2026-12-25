# Compatibility baselines

Each directory here holds what one version of Syzygy wrote or served, for one
synthetic project. The gate runs the current code on every one of them, so a
change that stops reading old data, or stops serving what a reader depends
on, fails before it lands.

No version has been released and every workspace is at `0.0.0`. `v0.0.0`
therefore records today's formats, and names no release.

| File | What it holds |
|---|---|
| `inputs/` | the project, and what a user or an earlier version left on disk: the daemon's state directory, the declaration, a recipe copy and a recorded author session |
| `outputs/` | what that version answered at `/api/project`, and the run record `explain` wrote |
| `promises.json` | the exact values a reader selects by; the check compares nothing else by value |
| `manifest.json` | the SHA-256 of every other file |

The credential in `state.json` is a counting pattern that opens nothing.

```sh
npm run build
node scripts/staging/compatibility.mjs
```

## What counts as compatible

- Every place in an old output still exists in the new one with the same type,
  and no list is shorter and no entry of a map is gone.
  New fields are fine. A changed value is fine unless `promises.json` names it.
- The current code accepts the old inputs: it reuses the stored credential and
  reads the stored records whole.
- The human pages are not a baseline. They are made for people, and nothing
  reads them back.

## Adding a baseline

Add one when a version is released, or when a stored or served format gains
something later versions must keep.

1. Create `compatibility/v<version>/inputs/` and `promises.json`. Start from
   the newest baseline and use synthetic data only.
2. Run `npm run build`, then
   `node scripts/staging/compatibility.mjs --record v<version>`. It writes
   `outputs/` and `manifest.json` from the code as it is now.
3. Read the outputs before committing them.

## Never change an old one

A baseline is evidence of what an old version did. Recording it again with
newer code would only prove that the code agrees with itself. `--record`
refuses a version that is already recorded, and the check fails when a
baseline file of the parent commit was changed or removed.

When the check fails, repair the code. If a format has to break, that is a new
major version with a migration tool, and the old baseline becomes the tool's
test input. Releasing any version is the owner's decision.
