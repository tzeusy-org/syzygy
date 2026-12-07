# Operator-agent newcomer reader probe

The predecessor for REQ-polaris-generation-035 is its complete effective text in the dossier review reports amendment, version 2.97. [Exact wording diff](REQUIREMENTS.diff). [Replacement requirement](proposed/polaris-generation/spec.md).

| Requirement | Change |
| --- | --- |
| REQ-polaris-generation-035 | Adds one paragraph, six scenarios and one case for version 2.82. The paragraph adds the `newcomer` review kind, with its packet of reading pages (the run's account and report pages excluded), its answer schema with page-location citations, its validation and counting rule (a session that has seen the project is refused), and its region, review-page and machine-view lines. Every grade is Unknown (`not-graded`), and the probe is advice that never blocks or readies a run. No inherited sentence or scenario changes. |

REQ-polaris-generation-006 still requires the same fidelity and rendered-design reviews. The probe satisfies neither and is not one of the reviews still required. The question file and its digest (REQ-polaris-generation-033 version 2.27) are read, never changed. The scripted benchmark path of version 2.30 keeps its own custody and grader. The probe sends nothing to a provider beyond what the run's declared sessions already send.

A revert removes the kind. The commands then refuse `--kind newcomer`, and a later render drops the probe lines from the region. Sites that are already stored keep their bytes.
