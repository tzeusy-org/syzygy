# Proposal: decision records as governance text (version 2.110)

## Why

[Observed] The declared-source policy versions 3.0.0 and 4.0.0 withhold every path carrying the word `decision` or `decisions` (second-stage `withheldTokens`) or the stem `decision` (`withheldStems`). So `docs/decisions/` (MADR's default directory) and Nygard-named records such as `docs/adr/0001-record-architecture-decisions.md` are indeterminate, and the decision-record harvester of REQ-polaris-generation-034 version 2.75 counts them withheld and yields no card (R-HARVEST-SPEC-1, `syzygy-3efd.46`).

[Observed] On 2026-12-07 the owner was asked whether such paths should stay withheld and chose "Stop withholding them" (bead `syzygy-3efd.102`, comment of 2026-12-07). The ruling: drop the decision words from the withheld lists so ADR folders are read as governance text; an agent adopts it as a new policy version; secret detection is unchanged.

## What changes

- A new committed policy, `POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json` (`dossier-declared-source/5.0.0`). `decision` and `decisions` join `governanceTextTokens` and leave `withheldTokens`, and `decision` leaves `withheldStems`. `docExcludedTokens` keeps both words. Versions 1.0.0 to 4.0.0 are not edited.
- REQ-polaris-generation-046 version 2.110: new runs bind 5.0.0. A new paragraph states the decision-record classification and its bounds, and two new scenarios cover the admission and the differential. The inherited withheld-words scenario names the version it holds under.
- Runtime: `packages/polaris-dossier/src/policy-snapshot.ts` binds 5.0.0 for new runs. Runs bound to 1.0.0, 2.0.0 or 3.0.0 keep their binding and get the restart explanation, which names 5.0.0.

## What does not change

No secret detector, configuration or scope detector, denied path, active-content rule or exemption, redaction, unclassifiable exclusion, strict-UTF-8, NUL or resource-limit rule, or private-metadata rule changes. Every other withheld word and stem, every evidence word, vendored directory, notebook and two-match refusal stays. No first-stage outcome changes.
