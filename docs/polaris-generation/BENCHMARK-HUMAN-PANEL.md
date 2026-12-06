# Polaris benchmark local human panel (R21 slice 1)

Additive local procedure and tooling for pursuit 2026-11-21b R21 slice 1
(`syzygy-5dhm.101`, moving `syzygy-5dhm.98`). It provides the local
tailnet-mounted answer page, deterministic arm blinding, and fail-closed
per-reader / per-arm disk store without altering any frozen protocol version 3,
version 4, or tightening-schedule part. It is an experiment's procedure, not a
specification: it changes no adopted requirement and binds no dossier render or
run.

## Governance and epistemic boundaries

- **Owner-alone default (VIS-4):** the panel operates in single-reader mode
  (`readerId: "owner"`, `readerMode: "owner-only"`). Any non-owner `readerId`
  or multi-user request is refused fail-closed. Inviting additional readers on
  the tailnet is an owner-class decision under VIS-4 and is not enabled here.
- **Tailnet-only reachability (VIS-4):** the HTTP server
  (`apps/three-surface-poc/src/polaris-panel.ts`) binds loopback `127.0.0.1`
  exclusively and refuses any non-loopback bind host before opening a socket.
  By default (`allowDirectLoopback: false`), requests are admitted only on the
  tailnet mount (`Host: tzeusy.parrot-hen.ts.net` behind
  `tailscale serve --set-path /butlers-syzygy`), at `/polaris/panel` and
  `/butlers-syzygy/polaris/panel`. Non-tailnet hosts, direct loopback requests,
  spoofed `X-Forwarded-Host` headers, and missing/mismatched `Origin` headers
  on `POST` are refused with HTTP `403`. Nothing leaves the tailnet.
- **Zero `<script>` and strict CSP:** the page is a server-rendered HTML form
  with inline CSS only (`Content-Security-Policy: default-src 'none';
  script-src 'none'; object-src 'none'; style-src 'unsafe-inline';
  form-action 'self'; frame-ancestors 'none'; base-uri 'none'`),
  `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer`, and `Cache-Control: no-store`.
- **Epistemic labels (VIS-2):** every human answer, first-screen rating, and
  preference stored by the panel is labeled `Observed` evidence of that reader.
  Model answers and grades remain `Inferred`.

## Blinding model

Implemented in `packages/polaris-dossier/src/benchmark-human-panel.ts`:

- The two compared benchmark arms (`polaris` dossier vs `full-reach` plain arm)
  are mapped deterministically to blind labels (`arm-a` / `arm-b`, displayed as
  `Arm A` / `Arm B`) from a SHA-256 seed over `(readerId, passId, repository,
  commit, questionFileSha256, optional blindingSalt)`.
- `buildBlindedSittingView` emits only blind labels and neutral arm summaries;
  it never exposes true arm names or the blinding seed to the rendered form or
  confirmation page.
- On submission, `buildPanelSittingRecord` validates every required field,
  maps `arm-a` and `arm-b` unambiguously back to `polaris` and `full-reach`,
  maps `preference` (`arm-a` | `arm-b` | `no-preference`) to `chosenArm`
  (`polaris` | `full-reach` | `no-preference`), and seals the record with a
  canonical SHA-256 digest (`recordSha256`).

## Stored record schema and layout

Records are stored locally under an explicit state directory (`panelDir`)
outside any Git worktree:

```text
<panelDir>/readers/<readerId>/sittings/<sittingId>/sitting.json
<panelDir>/readers/<readerId>/sittings/<sittingId>/arms/polaris.json
<panelDir>/readers/<readerId>/sittings/<sittingId>/arms/full-reach.json
```

Each sitting record (`polaris-benchmark-human-panel-sitting/1`) stores:

- `sittingId`, `readerId` (`"owner"`), `readerMode` (`"owner-only"`),
  `epistemicLabel` (`"Observed"`), `passId`, `repository`, pinned 40-hex
  `commit`, 64-hex `questionFileSha256`, and UTC `recordedAt`;
- `familiarity` on the closed 3-point scale:
  `unfamiliar` | `somewhat-familiar` | `familiar` (so downstream R21 agreement
  reporting can stratify with and without familiar samples via
  `summarizePanelSittings`);
- `panelMinutes`: non-negative finite number (`<= 1440`) for R3's cost line;
- `blinding`: `{ seedSha256, blindToTrue }`;
- `arms`: per-arm `polaris-benchmark-human-panel-arm/1` records for `polaris`
  and `full-reach`, each carrying `answers` keyed by frozen question id and
  bounded integer `firstScreen` ratings (`trust` and `clarity`, `1`–`5`);
- `preference`: `{ blindChoice, chosenArm, epistemicLabel: "Observed" }`;
- `recordSha256`: canonical SHA-256 seal over the sitting payload.

## Fail-closed storage and POST guards

- **Disk store:** refuses relative paths, NUL bytes, path traversal segments,
  symbolic links anywhere in the ancestor or leaf path (`lstatSync` +
  `realpathSync` + `O_NOFOLLOW`), directories inside a Git worktree, records
  exceeding `PANEL_MAX_RECORD_BYTES` (`2 MiB`, enforced via `readBoundedFile`),
  extra/unknown record keys, forged `sittingId` values, and duplicate sittings.
  Writes use random-nonce exclusive temporary files
  (`O_CREAT | O_EXCL | O_NOFOLLOW`, mode `0600`), `fsync`, and non-overwriting
  `linkSync` + `unlinkSync` so an existing sitting is never silently
  overwritten.
- **HTTP `POST`:** runs tailnet/loopback reachability before route/method
  dispatch, validates strict origin-form paths with no dot-segment
  normalization, requires exact `Origin` header, rejects `Sec-Fetch-Site:
  cross-site` and array-valued `Origin`/`X-Forwarded-Host`, requires
  `Content-Type: application/x-www-form-urlencoded`, enforces bounded body size
  upfront and while streaming (`413` with `Connection: close`), verifies a
  single sitting-bound HMAC-SHA256 CSRF token in constant time, and rejects
  duplicate or unexpected form fields via an exact allowlist.
