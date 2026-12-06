# Rendering committed-profile flamegraphs

Syzygy derives committed-profile flamegraphs directly at render time for editorial-draft operator-agent dossiers with accounted pillars (schema v28 and later), without adding any draft schema or brief fields and without executing any observed code.

## Candidate selection and SEC-5 screening

Rule `committed-profile` version 1 scans the pinned tree's regular blobs (mode `100644` or `100755`, never symlinks or submodules) within the citable path limit, excluding set-apart vendored, generated, and test paths via `setApartPath`. Recognized profile filename forms are collapsed stacks (`*.folded`, `*.folded.txt`, `*.collapsed`, `*.collapsed.txt`, `*.stacks`, `*.stacks.txt`), pprof text (`*.pprof.txt`, `*.pprof`), and speedscope JSON (`*.speedscope.json`).

Every path is screened through the run's existing bound screening policy unchanged:
- A path or directory prefix matching a secret detector is counted once in `secretPathsLeftOut` and never read or named.
- A path excluded by path screening or lacking an admitted content class is withheld unread.
- No blob read session is opened when no readable candidate exists.
- Admitted candidates (up to 50 reads per render, object byte cap 524,288 bytes) are strictly UTF-8 decoded (non-UTF-8 blobs are withheld as `not-utf8-text`) and screened whole by `screenTargetBody`; both `excluded` and `redacted` bodies are withheld with zero bytes retained.
- Every parsed frame name and module name is re-screened via `screenBody` with no path; any match or screening error withholds the profile whole (SEC-5 fail closed).

## Bounded parsing and layout

Pure parsers enforce hard caps: 524,288 bytes, 10,000 lines, 32 stack levels, 200 rendered frames, 200 Unicode code points per frame label, bounded JSON limits (50,000 nodes, nesting depth 16), and at most 6 figures per render. Inputs past any byte, line, depth, frame, JSON node, or JSON depth cap refuse with `oversize-input` (`refused-oversize`); malformed lines, headers, non-positive or sub-microsecond weights that quantize to zero at 6 decimal places, or invalid JSON structure refuse with `malformed-input` (`refused-malformed`) and a non-empty detail naming the failing line where applicable. Valid stacks merge into a deterministic left-heavy icicle layout (`720` CSS px nominal width).

Colour has one meaning — module — using up to 6 Pole-token palette slots: top 5 modules ranked by `selfWeight` (tie-broken by maximum inclusive frame weight, then code-unit order) plus slot 6 `Other modules`, paired with an explicit module colour key displaying each module's `selfWeight` and share of total profile weight. Every SVG passes `assertInertSvg` with zero scripts.

## Home, omission, responsive fit, and parity

Flamegraphs home on the `performance-and-cost` pillar (`section` or `pillar` home): the first produced section covering the `performance-and-cost` pillar, else the first produced `performance-and-cost` page-type section, else the `performance-and-cost` pillar entry itself. Each drawn figure carries the caption `Flamegraph: profile as committed in <path>`, the epistemic label `Inferred` for current behaviour, a container query switching at 720 px between the unscaled 13 px SVG icicle and a wrapping 13 px text list of every frame (depth, module, weight, share), and `aria-labelledby`/`aria-describedby` resolving uniquely inside the figure.

When no admitted profile figure is drawn, the home renders a static omission notice carrying one closed reason from the deterministic precedence order: `no-profile-data` (zero non-set-apart candidates), else `withheld-by-screening` (any secret path or withheld candidate, including non-UTF-8), else `refused-oversize` (any byte/line/depth/frame/JSON cap breach), else `refused-malformed` (any parse fault), else `read-unavailable` (unreadable tree or read refusal). `machine.json`'s `profileFlamegraphs` member and `scripts/dossier_site_to_text.py` carry the same safe projection. Drafts before schema v28, withheld draft layers, and provider mode keep their exact predecessor bytes.
