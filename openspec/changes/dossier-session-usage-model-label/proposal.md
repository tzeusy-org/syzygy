# Record closed per-session model agreement in launched-run sessionUsage

Launched dossier runs record only one declared `model` in `run.json`. `sessionUsage` (REQ-polaris-generation-033 version 2.45) records per-role token counts, response counts and span from each launched role's transcripts, but does not state whether a role's responses actually ran on the declared model.

Amend REQ-polaris-generation-033 as version 2.103 so each `Inferred` role row of `sessionUsage` and `sessionUsage.total` carry a closed `model` agreement label: `{state: all-on-declared-model}`, `{state: some-differ}`, or `{state: unknown, why: <fixed reason>}`.

Under SEC-5, no free-text model string from `run.json` or any transcript is ever copied, echoed or serialized into `sessionUsage`, `costLine`, rendered HTML or status output. Under VIS-2, missing or unreadable `run.json`, zero counted non-synthetic responses, any counted response lacking a nonempty string `message.model`, or an `Unknown` role row yields `unknown` with its fixed reason and never claims `all-on-declared-model`. Pre-version-2.103 stored `polaris-dossier-session-usage/1` records remain accepted by `status` and the cost ledger.
