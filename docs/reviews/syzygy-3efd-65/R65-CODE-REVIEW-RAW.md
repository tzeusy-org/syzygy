# Review: syzygy-3efd.65 figure readability tool
Verdict: CONFIRM WITH EXCEPTIONS
Reviewed commit: 53777c9575fd0cbbca4ed80a231257b930499c83
Reviewer: fresh-context general-purpose agent, 2026-12-01

Subject: origin/agent/syzygy-3efd.65 at 53777c9575fd0cbbca4ed80a231257b930499c83, diffed against merge base
a88d38c3262c1e98a6bd539bfac922ab1021a92a (19 files, +2311/-1). Detached worktree at /home/orca/.tmp/rv65; guard
escapes tried in a separate local clone (/home/orca/.tmp/rv65t/scr) so the reviewed worktree was not mutated.
No PNG was opened or viewed; the one PNG rendered was checked by byte signature, IHDR dimensions and SHA-256 only.

## Findings

1. **note** — `scripts/figure_fixture_guard.mjs:28-37` with `scripts/render_figure_pngs.mjs:40-47`: time-of-check /
   time-of-use window. [Observed] The guard resolves and checks the path, then `render()` awaits three dynamic
   imports and `findBrowserExecutable()` before `readBounded(inputFile)` (`:33-36`) does `statSync` + `readFileSync`
   on the same path *name*, both of which follow symlinks. A probe mirroring that sequence (check -> await -> swap the
   fixture for a symlink to an out-of-tree file -> read) got `check: ACCEPTED` and then read the out-of-tree file
   (`read after check came from canary.env: true`). [Inferred] Exploiting it needs a concurrent local writer, so the
   practical risk is low, but the guard's stated property ("nothing else is read") does not hold across the window.
   Repair: do not re-open the worktree path. After the check, read the bytes from the object store
   (`git cat-file blob HEAD:<lexical>`), or open once with `O_NOFOLLOW`, `fstat` the fd, compare dev/ino with the
   checked path and read from the fd. The `git cat-file` form also closes finding 2.

2. **note** — `scripts/figure_fixture_guard.mjs:36`: "unmodified" relies on `git status --porcelain`, which is blind
   to index flags. [Observed] With `git update-index --assume-unchanged <fixture>` and the fixture overwritten with
   other bytes, the guard returned `ACCEPTED`. The same happened with `--skip-worktree`. A staged edit, an unstaged
   edit, a staged new file and an untracked file were all correctly refused. Repair: compare the worktree bytes'
   blob hash with `git rev-parse HEAD:<path>` (`git hash-object`), or read from git as in finding 1.

3. **note** — `docs/polaris-generation/FIGURE-READABILITY-PROTOCOL.md:60-65`, `scripts/figure_fixture_guard.mjs:4,27`:
   the claims are stronger than the mechanism.
   (a) [Observed] "refuses any other path ... before it reads a byte": for a tracked path, `git status` itself reads
   and hashes the file's bytes when its stat data is stale. That is harmless, but the guard comment says "This module
   reads none of the file's bytes".
   (b) [Inferred] "unmodified from HEAD" accepts any bytes a session commits locally to the fixture directory, so
   "cannot read ... a file a session wrote" holds only for uncommitted files.
   Repair: state both limits in the protocol and the guard header, or pin the admissible fixtures by blob id.

4. **note** — `scripts/render_figure_pngs.mjs:77-79` (`readBounded` `:33-36`): `--grade` takes two arbitrary paths,
   unguarded, and echoes file content. [Observed] `--grade <non-JSON file> <t.json>` exits 2 and prints V8's
   `JSON.parse` message to stderr, which quotes the file's first bytes
   (`Unexpected token 'T', "TOKEN=not-"... is not valid JSON`; my canary file, not a real secret). A well-formed
   model or transcription also has its labels printed in `extra`/`missing`. The protocol (`:91-95`) does not say that
   `--grade` reads any path. [Inferred] It is local and operator-run, so this is not egress, but an agent operator
   pointed at the wrong file would pull a fragment of it into its context, against the spirit of SEC-5's "never
   rendered". Repair: catch the parse error and report `<file>: not JSON` without the engine message. Either confine
   `--grade` inputs to a declared output directory or say in the protocol that it is unguarded.

5. **note** — `packages/polaris-dossier/src/figure-readability.ts:62` (`pair`), `:137`: the arrow key is the string
   `${from} -> ${to}`, and labels may contain ` -> `. [Observed] A model with boxes `a`, `b -> c`, `a -> b`, `c` and
   the two distinct arrows `a`->`b -> c` and `a -> b`->`c` scores a transcription holding only one of them at arrow
   precision 1/1 and recall 1/1: the two model arrows collapse into one key. A reader's arrow can likewise match the
   wrong model arrow. Repair: key each arrow by `JSON.stringify([fold(from), fold(to)])` (keep the arrow form only
   for display), or refuse a model whose folded label contains the separator. Add a literal test.

6. **note** — `figure-readability.ts:100-103, 137`; protocol `:118`: the model side is also a set, and this is not
   documented. [Observed] Two parallel model arrows with the same ends but different labels or ids count as one
   drawn arrow (`selfloop+parallel` probe: arrow `of: 2` for three model arrows). Duplicate arrow ids are accepted
   with no refusal (unlike box ids, `:97`). Self-loops grade correctly (`a -> a` matched). Repair: say in the
   protocol that the figure's arrows are compared as a set of ordered label pairs, so parallel arrows count once.
   Refuse duplicate arrow ids as box ids are refused.

7. **note** — `figure-readability.ts:61` (`fold`): the brief and bead describe "case folding", but the code uses
   `toLowerCase()`. [Observed] Model `Straße` against transcription `STRASSE` scores 0/1: `straße` != `strasse`.
   The protocol (`:116-117`) accurately says "lower-casing", so only the summary wording is off. Repair: keep
   lower-casing and correct the wording elsewhere, or document that it is not Unicode full case folding.

8. **note** — `figure-readability.ts:81` (`isLabel`, `value.length <= LABEL_MAX`): the 300-character bound is
   untested. [Observed] My mutant `rv-label-max-dropped` (deleting ` && value.length <= LABEL_MAX`) **survived**: all
   15 tests in `figure-readability.test.ts` passed. It is not among the 43 r1, 12 r2 or 1 r3 recorded mutants. The
   protocol lists this as a refusal (`:129`). Repair: add a literal test with a 301-character label refused and a
   300-character label admitted.

9. **note** — test coverage of verified behaviour.
   - [Observed] `figure-fixture-guard.test.ts` and `figure-fixture-guard.integration.test.ts` cover only a leaf
     symlink. A symlinked directory component (`scripts/fixtures/fr-link/…`, or an out-of-tree link to `scripts/`)
     is refused correctly by the realpath/lexical comparison (`figure_fixture_guard.mjs:16`), but no test pins it.
   - The integration test covers an unstaged edit, not a staged-only edit. Both are refused today.
   - Duplicates are tested only through `setScore` with pre-built `Set`s (test `:113-117`), never through
     `gradeTranscription` with repeated or case-variant labels.
   Repair: add the three cases.

10. **note** — `apps/three-surface-poc/src/polaris-generation/figure-snapshot.ts:50`: `x`/`y` are clamped at 0, but
    `width`/`height` are not reduced by the clamped amount, so a figure within 16 px of the document's left or top
    edge gets an asymmetric clip. [Inferred] This is cosmetic; it does not affect the model or the SHA-256 binding.
    Repair: subtract the clamped overshoot from the width and height.

## Checks requested

### 1. Guard
[Observed]: real commands in a scratch clone, `fixtureRefusal(fixtureFacts(...))`.
- `../` escape (`../scr/package.json`): refused.
- Absolute path outside the tree (`/etc/passwd`): refused.
- Absolute path to the fixture itself: accepted, which is correct, since it is the same file.
- `..` paths that resolve back onto the fixture: accepted, also correct.
- Symlinked directory component, both in-tree and out-of-tree: refused ("resolves through a symbolic link").
- Case variants (`RUST-CLI-RENDER-INPUT.json`, `Scripts/…`): refused as "no such file" on this case-sensitive
  filesystem. [Inferred] On a case-insensitive filesystem the JS `realpathSync` keeps the given casing, which then
  fails the `tracked.includes` test, so it would still be refused. Not run.
- Staged-modified: refused. Unstaged-modified: refused. Staged new file: refused. Untracked: refused.
- Hardlink to the fixture from outside the tree: accepted while the bytes are equal, refused once the shared inode
  changed. Harmless.
- `assume-unchanged` and `skip-worktree`: **accepted with foreign bytes** (finding 2).
- TOCTOU: open window (finding 1).
- Nothing is read before refusal for a non-fixture path; a tracked fixture path is hashed by git (finding 3a).
- `--grade` takes arbitrary paths and is unguarded (finding 4).

### 2. Grader
[Observed]
- The set semantics, the Unknown forms (`nothing-transcribed`, `nothing-drawn`, both on an empty model) and
  direction are as documented. Exceptions: findings 5–8.
- The literal tests are literal; no expected value is imported from the module under test.
- Own mutants (rule 6), each run against `figure-readability.test.ts`, source restored and verified afterwards:

  | Mutant | Fragment | Result |
  |---|---|---|
  | `rv-model-arrow-reversed` | `pair(label.get(arrow.from)!, label.get(arrow.to)!)` -> `pair(label.get(arrow.to)!, label.get(arrow.from)!)` | KILLED, 4 failed |
  | `rv-session-pairing-dropped` | ` \|\| (session['reader'] === 'human') !== (session['model'] === null)` -> `` | KILLED, 1 failed |
  | `rv-image-mismatch-ignored` | `(model as FigureModel).image !== (transcription as FigureTranscription).image` -> `false` | KILLED, 1 failed |
  | `rv-label-max-dropped` (a fourth) | ` && value.length <= LABEL_MAX;` -> `;` | **SURVIVED** (finding 8) |

### 3. No-REQ claim
[Observed]
- The changed file list is the 19 files above. No renderer, brief, schema, `machine.json`, check, page or
  `openspec/**` / `.syzygy/**` file changed.
- `dossier-render-provider-golden.test.ts` is unchanged against the merge base, and it passed in `npm run check`.
- No non-test module imports `figure-snapshot.ts` or `figure-readability.ts`; only the script loads them from `dist`.
- `BrowserPage.screenshot` is additive. The only implementer is `CdpPage`. The two object-literal `BrowserPage`s in
  `polaris-accessible-names.browser.test.ts` were extended, and the other uses are `as unknown as BrowserPage` stubs
  or `newPage()`. Existing callers are unaffected, and the typecheck passed.

### 4. Egress
[Observed]
- No `fetch`, `http`/`https`/`net`/`tls`/`dns`, provider or SDK reference appears in the four new code files or in
  the mutation script.
- The PNG travels only over the pre-existing CDP WebSocket from the local browser.
- The protocol says plainly, at `:132-150`, that the reader step is "not performed by this bead", and it names the
  owner question (`:174-185`). The bead comment of 2026-11-30 carries the same question.
- The REQ-035 quotation at `:163-167` matches byte for byte
  `openspec/changes/dossier-url-declared-source-run/proposed/polaris-generation/spec.md:275` (`grep -F` on the full
  quoted span). That spec line sits under "Requirement: Fresh-context review in the operator-agent mode".
  [Inferred] That is REQ-polaris-generation-035, per the
  `.syzygy/.../polaris-dossier-local-agent-mode-v1-6/proposed/spec.md.patch:31` ID line.

### 5. Battery
[Observed]
- `npm ci`: exit 0.
- `npm run check`: exit 0, 278 files, 6562 passed, 1 skipped.
- `python3 scripts/check_governance.py`: exit 0, "22 OK, 17 WARN, 0 FAIL (39 checks)".
- Also run:
  - the integration tier `figure-fixture-guard.integration.test.ts`: 5/5 passed;
  - the e2e `figure-snapshot.browser.test.ts`: skipped without a browser on PATH, then 1/1 passed with
    `SYZYGY_POC_BROWSER` set to Playwright's chromium-1223;
  - `npm run build`, then a real `--render` of the committed fixture: exit 0, one figure `main`. The PNG has a valid
    signature and IHDR, is 280x558 and 18,796 bytes, and its SHA-256 equals the model's `image`. The model has 4
    boxes and 4 arrows.
  - `--grade` with a transcription built from the model: 4/4 recall on boxes and arrows.

## Not verified
- `npm run check:all` (the full integration and e2e tiers plus the governance battery from `PROJECT-STATUS.md`) was
  not run; only the two new non-unit test files were.
- Case-insensitive filesystem behaviour of the guard (macOS/Windows): inferred only.
- Whether a rendered page loads any remote resource when opened from `file://` (it relies on the page's own CSP):
  not checked.
- Whether the 43+12+1 recorded mutants in `docs/evidence/syzygy-3efd-65/` reproduce at their recorded commits: the
  records were read, not re-run.
- The PNG's visual content: deliberately not inspected (SEC-5 open question).
- The fixture's claimed byte equality with the rust-cli synthetic shape: relied on the passing unit test, not
  re-derived.
