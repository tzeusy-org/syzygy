# Recorded generation draft adoption verification

PWB-REQ-020 binds the recorded draft specification and the project-specific
adapter-registry extension as one version. The reviewed design in
[pwb-recorded-generation-draft-view.md](pwb-recorded-generation-draft-view.md)
proposed adding the ceiling in place. An in-place edit would invalidate the
whole-file registry binding that PWB-REQ-005 still verifies. The extension
supplies the editorial member's ceiling while preserving those canonical
registry and screening policy bytes for existing admission.

## Verify a proposed change

Run the static binding and reconciliation checks in a full checkout.

```sh
python3 scripts/check_pwb_recorded_generation_draft.py --check
python3 scripts/check_pwb_recorded_generation_draft.py --selftest
python3 scripts/test_pwb_recorded_draft_provenance.py
python3 scripts/check_spec_reconciliation.py --check
```

The governance workflow's full checkout supplies
`refs/remotes/origin/main` and the frozen predecessor objects. Reconciliation
validates the exact prospective package then rechecks the pre-existing signed
receipts against the predecessor's immutable specification and dependency union.
The static and historical checks assign no effective authority to the successor.

## Verify an effective version

```sh
python3 scripts/check_pwb_recorded_generation_draft.py --effective
```

The effective check reads the exact protected main and version tag refs
advertised by the canonical public origin over HTTPS. It uses an isolated
Git configuration, verifies TLS and disallows redirects. The corresponding
objects must be available in the checkout. The tag must directly identify the
single-parent commit introducing the exact successor and extension together. The one
protected adoption row names that full commit, links both source files at it
and supplies the exact revert command and version tag. The row must match
the checked-out commit and working copy. The source commit must be an
ancestor of protected main and the checkout. The same adopted subject bytes
must be present in protected main and the checkout. A local tag, an
uncommitted row or an unlanded branch cannot establish effective adoption.
This check does not activate the route.
