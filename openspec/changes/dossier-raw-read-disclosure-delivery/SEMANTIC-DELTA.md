# Raw-read disclosure delivery 2.114 semantic delta

[Inferred] Normative change. New runs bind the declared-source policy 6.0.0, the version 2.112 required to land with the runtime delivery of REQ-polaris-generation-033's D11 raw-read disclosure. It changes no secret detector, classification list or fail-closed rule.

## Specification

[Observed] Successor specification SHA-256 is `6a77450b94cb63c4342d8655440103786249f4833800721e4b08d82c140a3e1a`. It carries one MODIFIED requirement, REQ-polaris-generation-046.

[Observed] The predecessor is version 2.112's REQ-polaris-generation-046, read from tag `polaris-dossier-decision-records-v2.112` at `openspec/changes/dossier-decision-records/proposed/polaris-generation/spec.md` (file SHA-256 `10ee6340f09998b3cb343bb5257cf0f28aadf04083a4b9610ffbc845acd1b110`). Its scenario count goes from 16 to 18; every predecessor scenario keeps its title and order, and two are added after them.

[Observed] The exact line diff is [REQUIREMENTS.diff](REQUIREMENTS.diff) (SHA-256 `3f2881c7874729debe317efd2a39e290594b8cb09bb1002431b3fa950a014eb8`), built by `docs/evidence/syzygy-bvtl/build_spec.py`. It binds version 6.0.0 for new runs. It keeps version 5.0.0 as an exact binding. A record naming version 4.0.0, which no initialization bound, is refused with a restart explanation. A paragraph states what 6.0.0 is and how the screen reads its D11 text. The URL overlay base, the no-narrowing and class-statement paragraphs name 6.0.0. The restart and successor scenarios are updated, two scenarios are added, and the case, oracle and falsifier are extended.

[Inferred] REQ-polaris-generation-033 and REQ-polaris-generation-036 are unchanged: their version 2.17 text already requires the disclosure in the run record, the appendix and every rendered page's machine form, the bounded companion and its handoff states, and the refusal of a new handoff or render without a valid companion. This version adds no requirement to them.

## Policy

[Observed] `.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v6.json` has SHA-256 `2a8cf2214fe30a6989ad8cb7e7067f5c64773595e58b0cc63ba5dede31794acb`. It is built by `docs/evidence/syzygy-bvtl/build_policy_v6.py` from version 5.0.0's bytes (SHA-256 `0f52bfba629662a9d996fb996219c0a56ecca24c2d146a903a5f4509e8d3ad90`), and takes its two D11 texts from version 4.0.0 (SHA-256 `d3abcb31c98bfd303c2bf477cc461787cacf26811cb640d925da1de347246da9`). It differs from 5.0.0 in `policyVersion`, `successor.predecessor`, `publicSourceScope.sourceVisibility.agentSessions` and `publicSourceScope.rawBodyHandling.rule`. Versions 1.0.0 to 5.0.0 are not edited.
