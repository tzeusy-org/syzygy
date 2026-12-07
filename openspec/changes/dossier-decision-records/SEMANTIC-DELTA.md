# Decision records 2.111 semantic delta

[Inferred] Normative change. It applies the owner's ruling of 2026-12-07 ("Stop withholding them", bead syzygy-3efd.102) as an agent-adopted declared-source policy version, and changes no secret detector or fail-closed rule.

## Specification

[Observed] Successor specification SHA-256 is `d134cb7fab22869cd6770d1bc02471e01fe7fe5da76befb5dab120e63e6a95ab`. It carries one MODIFIED requirement, REQ-polaris-generation-046.

[Observed] The predecessor is version 2.17's REQ-polaris-generation-046, read from tag `polaris-dossier-raw-read-disclosure-v2.17` at `openspec/changes/dossier-raw-read-disclosure/proposed/polaris-generation/spec.md` (file SHA-256 `a53432d787d857185b76193aa614c47d42eca39b3f9c22857935b61127ff5517`). Its scenario count goes from 14 to 16; every predecessor scenario keeps its title and order, and two are added after them.

[Observed] The exact line diff is [REQUIREMENTS.diff](REQUIREMENTS.diff) (SHA-256 `8579ccc8ff4725a159a7f8bf6f42f23f96efd876519b72babd4f41ef23f9e40d`), built by `docs/evidence/syzygy-3efd-102/build_spec.py`. It changes the binding paragraph to version 5.0.0 and adds a paragraph on 5.0.0's provenance. The URL overlay is read over the bound base. It adds the decision-record paragraph, names 5.0.0 in the no-narrowing, class-statement and authority paragraphs, and scopes the inherited withheld-words scenario to 3.0.0 and 4.0.0. It updates the restart and successor scenarios, adds two scenarios, and extends the case, oracle and falsifier.

## Policy

[Observed] `.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json` has SHA-256 `081742295753aff165e13246cd7ce479e6825042dda80792f2f34162557458da`. It is built by `docs/evidence/syzygy-3efd-102/build_policy_v5.py` from version 3.0.0's bytes (SHA-256 `1b9726884376922805fc8ebd973bdb4dc25ff54464264cdb995662806117a16e`), and its predecessor record names version 4.0.0 (SHA-256 `d3abcb31c98bfd303c2bf477cc461787cacf26811cb640d925da1de347246da9`). It differs from 3.0.0 in `policyVersion`, `successor.predecessor`, the new `successor.decisionRecords`, `governanceTextTokens` (adds `decision`, `decisions`), `withheldTokens` (removes them), `withheldStems` (removes `decision`) and the descriptive `indeterminate` text. Versions 1.0.0 to 4.0.0 are not edited.
