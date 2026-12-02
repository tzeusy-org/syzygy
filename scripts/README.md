# Repository scripts

The Python governance tools use the standard library and support Python 3.10
and later. This lets operators check the same records and generated views from
a clean checkout without installing Python packages. PyYAML is used only by
test fixtures. Shared mechanisms live in `syzygy_gov/`; commands keep their
existing paths under `scripts/`.

## Dossier cited-source reach

After the owner-started successor run has rendered and closed, build the local
dossier package and compare its retained render with the newest earlier closed
render of the same repository under the baseline policy.

```sh
node scripts/clean_build.mjs packages/polaris-dossier
node scripts/dossier_cited_source_reach.mjs \
  --state-root /path/to/dossier-state \
  --successor-run run-0123456789abcdef0123456789abcdef \
  --baseline-policy /path/to/exact-baseline-policy.json \
  --successor-policy /path/to/exact-successor-policy.json
```

Pass the exact policy bytes bound to each run. Save the successful JSON under
the bead's evidence directory when the run closes. The comparison counts
distinct repository paths in the retained source-anchor list, classifies them
under each run's policy, and includes the run IDs, pinned revisions and
artifact digests. A path the classifier cannot place is counted separately.
A missing or mismatched artifact yields Unknown and exits without a report.
Run records are writable by agent sessions, so the report labels the counts
Inferred. Read the two revisions alongside the delta. Differences between runs
can reflect the source tree and the authoring choices as well as the policy.

The tool reads only stored run artifacts and the two supplied policy files.
It requires Linux with procfs descriptor access and refuses symlinks along input paths.
It does not start runs, read source bodies or session logs, or include source
paths or text in its output. Run the synthetic fixtures after building with
`node --test scripts/dossier_cited_source_reach.test.mjs`.
