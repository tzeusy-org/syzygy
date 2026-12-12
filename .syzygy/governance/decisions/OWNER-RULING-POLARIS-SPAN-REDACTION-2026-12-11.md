# Owner ruling — Polaris may span-redact source files under the declared screening policy

Date: 2026-12-11

Owner: Tzeusy

Decision ID: `OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11`

An owner-class decision (VIS-4, class 2: secrets), recorded as the owner's
words with the commit that adds this file. It binds no artifact digest,
adds no row to `ACCEPTANCE-ACT-RECORD.md` and registers nothing in
`scripts/check_governance.py`. It edits no doctrine file.

## The question

Owner decision item `syzygy-08i9`, as put to the owner on 2026-12-11 after
M1-F, M3-C and M4 observed that whole-file withholding under
`credential-assignment` excluded core `psf/requests` transport and session
modules (`psf/requests:src/requests/sessions.py`, `psf/requests:src/requests/adapters.py`,
`psf/requests:src/requests/auth.py`) from the admitted set and prevented citations into
them from resolving:

1. How should `polaris-explanation` handle detector matches in source
   files (`syzygy-08i9`):
   - **(a)** keep whole-file withholding;
   - **(b)** narrow `credential-assignment` to literal right-hand sides;
   - **(c)** allow span-level redaction (`redacted-span`, RFC5-17) instead
     of whole-item withholding for source files.
2. Whether to run a new paired-draft round after landing the change, then
   review it and close `syzygy-x0j4`.

## The owner's words

> "1. (c). 2. Yes a new paired-draft round please, then review it and close x0j4."

## What it decides

- Option `(c)` of `syzygy-08i9` is chosen: span-level redaction
  (`redacted-span`, RFC5-17) is allowed for source files — including
  `code-content` and `project-documentation` — under the declared screening
  policy's `secretRedaction` rules.
- A new paired-draft round is to run after this change lands, be reviewed,
  and close `syzygy-x0j4`.

## What it does not decide

`[Inferred]` The implementing session's reading, open to the owner's
correction:

- It does not weaken or narrow any secret detector (options `(a)` and `(b)`
  were not chosen): all eight declared detectors run unchanged over every
  byte, including overlapping matches and inert code contexts.
- It does not allow span-level redaction for matches from
  `wholeArtifactDetectors` (`private-key-material`, `known-token-formats`,
  `private-key-header`, `known-token-formats-extended`), lines matching
  `wholeArtifactLinePattern`, bodies holding `wholeArtifactFragments`,
  denied paths (`.env`, `.pem`, `.key`, `id_rsa`, etc.), detector matches
  on file paths, binary/NUL/non-UTF-8/unclassifiable files, classes outside
  `redactedClasses`, unplaceable matches, or bodies whose retained text
  still matches a detector on re-screen: every one of those remains
  withheld whole (`excluded-artifact` or `unclassifiable-excluded`, fail
  closed).
- It does not allow span-level redaction for generated content: author,
  repair, coach and escalation outputs, titles, labels, file names, link
  text and run-built files remain withheld whole on any detector match
  (PEX-REQ-002).
- It does not change the PWB policy
  (`.syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json`),
  `PWB_SECRET_POLICY`, or the Three-Surface POC `/polaris` surface.
- It edits no doctrine file: SEC-5's fail-closed rule and D11's disclosure
  remain unchanged.
