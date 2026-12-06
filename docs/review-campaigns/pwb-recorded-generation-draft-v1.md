# PWB recorded generation draft v1.0

## Patterns

- `syzygy-dov-7-3/PWB-RECORDED-DRAFT-V1-(NORMATIVE-REVIEW|NORMATIVE-RECHECK|ORIGIN-RECHECK)-RAW\.md`

## What was under review

[Observed] The independent reviews cover the versioned specification and dedicated registry extension for syzygy-dov.7.3. The scope includes PWB-REQ-006, PWB-REQ-020 and the signed October 20 editorial limits. The route and durable run evidence belong to syzygy-dov.7.2 and syzygy-dov.7.4. The design predecessor is the [recorded draft view proposal](../design/pwb-recorded-generation-draft-view.md).

## Last verdict of record, and where the findings landed

[Observed] The initial raw returned `REVISE` at `syzygy-dov-7-3/PWB-RECORDED-DRAFT-V1-NORMATIVE-REVIEW-RAW.md:3`, SHA-256 `a8dd7dd68920276a094018a5bc7c1ec75b3bce15aec17d8a7a801c5d43e87c69`. Its three findings concerned protected adoption provenance, exact paired registry binding, and refusal of unknown fields in the supported run record and final draft.

[Observed] The normative recheck closed those three findings over its reviewed bytes and returned `REVISE` on canonical origin verification at `syzygy-dov-7-3/PWB-RECORDED-DRAFT-V1-NORMATIVE-RECHECK-RAW.md:3`, SHA-256 `7beeb24d838660a1771e74a06e8433671802c9deb0ab9c937dba251abe89b815`. It reproduced a local Git URL rewrite that let a private fixture masquerade as canonical origin.

[Observed] The [origin recheck](../reviews/syzygy-dov-7-3/PWB-RECORDED-DRAFT-V1-ORIGIN-RECHECK-RAW.md) closed the URL-rewrite finding over its reviewed bytes, SHA-256 `a65a5b81f0e7702e5b21cb1539a8c9e7c1a3a198469acf0605ba0b12973ff4df`. Its scope was the HTTPS lookup boundary. The [adoption verifier](../design/pwb-recorded-generation-draft-adoption.md) distinguishes offline historical receipt replay from the protected commit, adoption row and exact version-tag verification.

[Inferred] The versioned specification composition meets the signed dedicated editorial ceiling by making the extension part of the same registry entry's editorial envelope. The in-place declaration in the reviewed design would invalidate the exact whole-file registry that PWB-REQ-005 still checks. The extension has one editorial ceiling, preserves the signed registry and screening bytes, and binds both authoritative sources in A-417. The author follow-up scopes the scenario census to the proposed package so the historical P115 replay continues to use its original count. That follow-up preserves the normative and transport bytes covered by the independent raw reviews.
