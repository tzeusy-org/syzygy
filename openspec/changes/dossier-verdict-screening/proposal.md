# Dossier verdict screening: review-check screens every string and member name of a verdict — version 2.63

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10. It binds only once its row in `AGENT-ADOPTIONS.md` and its version tag exist; no owner adoption is claimed. It decides no owner class: it strengthens what screening withholds and weakens no detector or SEC-5's fail-closed rule; no doctrine edit, no foreign repository write, no exposure, release or multi-user use.

## Why

- [Observed] Code review R96 of syzygy-3efd.96 (its raw is retained as R96-CODE-REVIEW-RAW.md in the syzygy-3efd-96 review directory on `agent/syzygy-3efd.96`, and lands with that branch) found that a verdict's prose (`reason`, `message`), enumerated members and members the schema does not name were frozen under `reviews/` as written, and that an inventory `reason` could be typed into another session. SEC-5 counts a secret in any Syzygy store as a breach, and AGENTS.md forbids one being sent.
- [Observed] Spec review R-VERDICTSCR-SPEC-1 (raw retained in `docs/reviews/syzygy-3efd-96/`) found two more paths unscreened: a verdict that is not one bounded JSON object was frozen as written, and `await --submit --stdin` wrote a waiting session's verdict into its session directory as written. The code on `agent/syzygy-3efd.96` now screens both, and this version states it.
- [Observed] The same code review (note 8) found that REQ-polaris-generation-035's validation list states neither the screening of a verdict nor what is frozen when it fails, so the code's rule had no specification statement.

## What changes

One MODIFIED requirement, REQ-polaris-generation-035 ("Fresh-context review in the operator-agent mode"), complete text in `proposed/polaris-generation/spec.md`: one paragraph after the version 2.28 paragraph, six scenarios after the last scenario, and one case line after the version 2.28 case line. Every other sentence and scenario of 035 is carried unchanged (`SEMANTIC-DELTA.md`).

## Non-goals

No change to the verdict schemas, the packet, the detectors, the screening policy, the readiness rule or the counting of a validated verdict. No screening of a `verdict.json` the session writes itself into its session directory, which holds what the session wrote and which Syzygy neither publishes nor sends; the one Syzygy writes there on the `await --submit --stdin` path is screened. Provider mode is unaffected.
