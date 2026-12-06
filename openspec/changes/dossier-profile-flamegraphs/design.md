# Rendering committed-profile flamegraphs

Syzygy derives committed-profile flamegraphs directly at render time for editorial-draft operator-agent dossiers with accounted pillars (schema v28 and later), without adding any draft schema or brief fields and without executing any observed code.

## Candidate selection and SEC-5 screening

Rule `committed-profile` version 1 scans the pinned tree's regular blobs (mode `100644` or `100755`, never symlinks or submodules) within the citable path limit, excluding set-apart vendored, generated, and test paths. Recognized profile filename forms are collapsed stacks (`*.folded`, `*.folded.txt`, `*.collapsed`, `*.collapsed.txt`, `*.stacks`, `*.stacks.txt`), pprof text (`*.pprof.txt`, `*.pprof`), and speedscope JSON (`*.speedscope.json`).

Every path is screened through the run's existing bound screening policy unchanged:
- A path or directory prefix matching a secret detector is counted once in `secretPathsLeftOut` and never read or named.
- A path excluded by path screening or lacking an admitted content class is withheld unread.
- No blob read session is opened when no readable candidate exists.
- Admitted candidates (up to 50 reads per render, object byte cap 524,288 bytes) are strictly UTF-8 decoded and screened whole by `screenTargetBody`; both `excluded` and `redacted` bodies are withheld with zero bytes retained.
- Every parsed frame name and module name is re-screened via `screenBody` with no path; any match or screening error withholds the profile whole (SEC-5 fail closed).

## Bounded parsing and layout

Pure parsers enforce hard caps: 524,288 bytes, 10,000 lines, 32 stack levels, 200 rendered frames, 200 code-point labels, and at most 6 figures per render. Oversize inputs refuse with `refused-oversize`; malformed lines or JSON structure refuse with `refused-malformed` and a non-empty detail naming the failing line where applicable. Valid stacks are merged into a deterministic left-heavy icicle layout (`720` CSS px nominal width).

Colour has one meaning — module — using up to 6 Pole-token palette slots (top 5 modules by total weight plus slot 6 `Other modules`), paired with an explicit module colour key. Every SVG passes `assertInertSvg` with zero scripts.

## Home, omission, responsive fit, and parity

Flamegraphs home on the `performance-and-cost` pillar: the first produced section covering the `performance-and-cost` pillar, else the first produced `performance-and-cost` page-type section, else the `performance-and-cost` pillar entry itself. Each drawn figure carries the caption `Flamegraph: profile as committed in <path>`, the epistemic label `Inferred` for current behaviour, a container query switching at 720 px between the unscaled 13 px SVG icicle and a wrapping 13 px text list of every frame (depth, module, weight, share), and `aria-labelledby`/`aria-describedby` resolving uniquely inside the figure.

When no admitted profile figure is drawn, the home renders a static omission notice naming the exact reason (`no-profile-data`, `withheld-by-screening`, `refused-oversize`, `refused-malformed`, or `read-unavailable`). `machine.json`'s `profileFlamegraphs` member and `scripts/dossier_site_to_text.py` carry the same safe projection. Drafts before schema v28, withheld draft layers, and provider mode keep their exact predecessor bytes.
