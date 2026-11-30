# Dossier deployment view — version 2.77

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10. It was drafted over page views 2.74, is rebuilt over the decision-record harvest 2.75, and will be rebuilt over 2.76 when it lands (design D1).

## Why

- [Observed] Bead syzygy-3efd.42 (pursuit 2026-11-21, Q12 slice 3) asks that, where a repository declares its deployment in Compose, Kubernetes or Terraform, Syzygy derive a deployment view from those declarations.
  - Exclusions: declared topology only. Where nothing is declared, the view is omitted with that reason, never guessed.
  - Acceptance:
    - a Compose fixture yields a deployment view whose elements are all marked derived;
    - a repository with no declaration yields the reasoned omission;
    - the provider golden is byte-identical, and check:all passes.
- [Observed] Version 2.14's infrastructure map lists every Compose, Kubernetes, Terraform, make and CMake fact, and holds no figure. Its text says: "a figure drawn from these facts is a later version's".
- [Observed] Version 2.74's page-view table makes a `deployment` page owe a `placement` figure. Only the author can draw one, so a repository whose files declare its services still sends the author to redraw them by hand.

## What changes

- [Observed] One MODIFIED requirement, REQ-polaris-generation-034, with its complete text in `proposed/polaris-generation/spec.md`. No line is amended in place; seven paragraphs and eleven scenarios are added (`SEMANTIC-DELTA.md`).
- [Inferred] For a draft of schema v26:
  - rule `deployment-view` version 1 draws one figure from the declared Compose services and their `depends_on`, the Kubernetes objects, and the Terraform resources and modules, every element derived and Inferred;
  - the figure appears on the infrastructure map, and on each deployment page that draws no placement of its own;
  - page-view table v2 counts that figure as such a page's view;
  - where nothing is declared, the map says so;
  - where a candidate file was not read, or a fact not recorded, and nothing else declares a box, the view is Unknown with its reason; where boxes are drawn regardless, the figure says it may be incomplete.
- [Inferred] Every acceptance criterion holds for a v26 draft:
  - criterion 1 is the first scenario;
  - criterion 2 is the third;
  - the provider golden is untouched, because the provider mode has neither maps nor page types.

## Non-goals

[Inferred] Left out of this version:
- any relation or field the recognizers do not read, such as a Kubernetes `Service` selecting a `Deployment`, a Terraform reference between resources, a Compose network or volume, or an environment value or env file;
- any member of a Kubernetes `Secret` but its kind and name, which version 2.14's list already shows; its data is never read;
- joining a box of one file to a box of another, or merging a Compose override into its base;
- a figure per file or per environment;
- Helm, Kustomize, Nomad, Pulumi, CloudFormation or any manifest no version-2.14 recognizer reads;
- `makefile` and `cmake-lists` facts, which say what is built, not where it runs;
- any change to a v24 or earlier draft, or to the provider mode.
