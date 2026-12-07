# Computed-count basis acceptance coverage

| Behavior | Verification |
| --- | --- |
| Each note names rules, versions, revision and a fixed population; each marker links to it | `dossier-basis.test.ts`, literal notes, cells and marks for every population |
| Every computed row or item carries its marker | `dossier-size-coverage.test.ts`, `dossier-salience.test.ts`, `dossier-docs-and-code.test.ts`, `dossier-rough-edges.test.ts`, `dossier-cliffs.test.ts`, `dossier-test-names.test.ts`, `dossier-derived-region.test.ts`, `dossier-computed-maps.test.ts`, `dossier-infrastructure-map.test.ts`, each row's literal bytes |
| A count over withheld files says so | `dossier-basis.test.ts`, the withheld wording for each population |
| Nothing else moves on an earlier schema's pages | `state-figures.test.ts` and `running-example.test.ts`, earlier digests compared once the notes and markers are removed; the size report re-pinned |
| Provider mode unchanged | `dossier-render-provider-golden.test.ts`, unchanged |
