# Proposal: raw-read disclosure delivery and declared-source policy 6.0.0 (version 2.113)

## Why

[Observed] Doctrine D11 (SEC-2's accepted exception) lets a dossier authoring session read the raw clone unscreened on condition that the run discloses, on every run, that the session read the raw clone unscreened and that a secret in it may have reached the declared provider. REQ-polaris-generation-033 version 2.17 specifies that disclosure: a `polaris-dossier-raw-read-disclosure/1` companion beside the run record, written at init and updated at the authoring handoff, carried into the appendix and every rendered page's machine form. Until this change the runtime did not emit it (`PROJECT-STATUS.md`, "The disclosure and policy binding require runtime delivery in F-3").

[Observed] Version 2.112 (REQ-polaris-generation-046) requires that "The policy version that lands with the F-3 delivery of the raw-read disclosure SHALL combine version 4.0.0's D11 texts with version 5.0.0's decision-record lists."

## What changes

- Runtime (implementation plane, `packages/polaris-dossier/`): init writes the companion with `authorHandoff` `not-reached`; the brief, which is the authoring handoff, records `unknown` before it writes and `reached` after; brief and render refuse a missing, malformed or mismatched companion with REQ-polaris-generation-033's refusal and change no file; render carries the disclosure in every page's machine form and the appendix; status reports it, or Unknown with D11 as current policy for a run initialised before the companion existed. This delivers version 2.17 as written and changes no requirement text of REQ-polaris-generation-033 or -036.
- A new committed policy, `POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v6.json` (`dossier-declared-source/6.0.0`): version 5.0.0's bytes with `agentSessions` and `rawBodyHandling.rule` replaced by version 4.0.0's. Versions 1.0.0 to 5.0.0 are not edited.
- REQ-polaris-generation-046 version 2.113: new runs bind 6.0.0; 5.0.0 stays an exact binding; a run record naming 4.0.0, which no init bound, is refused with a restart explanation. Two new scenarios cover the differential and the 4.0.0 record.
- The source-visibility screen accepts version 4.0.0's `agentSessions` text beside the two-stage class decision only.

## What does not change

No secret detector, configuration or scope detector, denied path, active-content rule or exemption, redaction, unclassifiable exclusion, classification list or private-metadata rule changes, and no fail-closed rule is relaxed. The pinned screen texts other than `agentSessions` keep their one reading.
