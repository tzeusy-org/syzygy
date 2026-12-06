# Per-session closed model agreement in launched-run sessionUsage

The predecessor for REQ-polaris-generation-033 is its complete effective text in the ordinary-close cost ledger amendment, version 2.95. [Exact wording diff](REQUIREMENTS.diff). [Replacement requirement](proposed/polaris-generation/spec.md).

| Requirement | Change |
| --- | --- |
| REQ-polaris-generation-033 | Adds one paragraph, three scenarios and one case for version 2.103. Each `Inferred` role row of `sessionUsage` and `sessionUsage.total` carry a closed `model` agreement label (`all-on-declared-model`, `some-differ`, or `unknown` with a fixed reason) comparing every counted non-synthetic assistant response's `message.model` against `run.json`'s declared model read under the version 2.18 reader rule. No free-text model string enters `sessionUsage`, `costLine`, `status`'s cost line or the review-status cost item in rendered HTML, and no transcript model string appears anywhere in rendered HTML or status output, while `run.json`'s existing declared-model disclosure in `status` configuration and rendered pages remains unchanged (SEC-5). Missing or unreadable evidence yields `unknown` with its fixed reason (VIS-2). Pre-version-2.103 stored records without `model` stay accepted by `status` and the cost ledger while mixed or malformed shapes are refused. No inherited sentence or scenario changes. |

No other requirement changes. `costLine`, rendered pages, provider mode and the provider golden do not move.

A revert removes the `model` member from new `sessionUsage` records and restores version 2.95's REQ-polaris-generation-033 text. Stored Execution Records keep their bytes.
