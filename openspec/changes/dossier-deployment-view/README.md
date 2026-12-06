# dossier-deployment-view

[Inferred] Version 2.77 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.42 (pursuit 2026-11-21, Q12 slice 3). For a draft of schema v26, Syzygy draws the deployment view the repository declares:

- rule `deployment-view` version 1 projects the Compose, Kubernetes and Terraform facts of version 2.14 into one figure: boxes for services, objects, resources and modules, and arrows for a Compose `depends_on`, every element derived and Inferred;
- the figure is drawn on the infrastructure map, and on each produced page of `pageType` `deployment` that draws no placement of its own;
- page-view table `polaris-dossier-page-views-v2` is table v1 with one derived view on its `deployment` row, so such a page has its view. Table v1 stays in force for schema v25 and earlier;
- where nothing is declared, the map says so and draws nothing, but only where every candidate file was read and every fact recorded; otherwise the view is Unknown with one of six named reasons, and a drawn view resting on such a file says it may be incomplete; over 25 boxes, they are listed;
- `computedMaps.deploymentView` carries the state, reason and counts; brief v34 says where the view comes from;
- a draft of schema v25 or earlier keeps its findings and bytes, and the provider mode is unchanged.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each decision with its alternatives, bytes, residuals |
| `SEMANTIC-DELTA.md` | Exactly what changes against the predecessor text, generated from the bytes |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4), the predecessor's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after its predecessor only once two conditions hold:
- one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert;
- the spec still hashes to the bytes the row binds.

Until then the version is pending, and the effective REQ-034 is the predecessor's.

## Rollback after a veto

1. Keep the adoption row as history.
2. First revert the row's own commits: their census, status, index and `tasks.md` changes. Keep the row's text as history.
3. Then revert the commits the row names, with its recorded command.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the predecessor text as effective again.
