# Owner direction — answers to the Orrery V0 questionnaire of 2026-12-15

Date: 2026-12-15

Owner: Tzeusy

Decision ID: `OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-12-15`

This is an owner direction under doctrine VIS-4 as amended by D10
(2026-11-18). It records the owner's answers on the three VIS-4 Owner-Class 4
Orrery V0 items tracked under `syzygy-ebpy`.

- It binds no artifact digest and adds no row to `ACCEPTANCE-ACT-RECORD.md`.
- It changes no doctrine byte (`governance/doctrine/` stays untouched).
- It does not edit `OWNED-REPOSITORIES.md` (`ontological` remains read-only under SEC-4).
- It records no comprehension walkthrough `pass` verdict (`RFC9-45`), waives no V0 gate, and authorizes no Syzygy V0 release (`NG-10`, `v1.md:90-92`).
- It stops no running daemon (`PID 954913` / `PID 1705966`), runs no `tailscale serve` command, touches no sibling Tailscale mount, edits no code, and mints or stores no auth/bootstrap tokens.

## How the answer was given

[Observed by the coordinating session.] An Antigravity session prepared a local
questionnaire of three items over commit `c5191fd862bb16855744d0932b4d88950f9e6c30`
(`Tzeusy/orrery`). Independent read-only adversarial reviewers vetted it across
four rounds (plus a narrow verification pass); the final independent reviewer
(`4087a3ac-8e26-422b-816e-ba469145c735`) passed Header/Preface and all three
items on both Scope and Recommendation with zero material corrections, and
`validate_questionnaire.py --require-review-ready` passed. The session served
the packet as a token-gated web form on the tailnet and ingested the owner's
submission via `questionnaire_web.py watch --ingest`.

- Submitted: `2026-12-15T06:07:09+00:00` (seq `1`), by `"owner via questionnaire web form (token-gated, from 100.104.190.27)"`, as recorded by the form.
- Item timestamps: `orrery-walkthrough-release-policy` at `2026-12-15T06:06:11+00:00`, `orrery-v0-walkthrough-execution` at `2026-12-15T06:06:24+00:00`, `orrery-tailnet-exposure-cutover` at `2026-12-15T06:07:00+00:00`.
- Choices: **A**, **A**, **C**, with no edits or notes, and `apply_now: true`.
- [Inferred] That the operator of the token-gated tailnet form is the owner.
- The local packet (out-of-repo ephemeral /home/orca/.tmp/user-questionnaire/syzygy-orrery-2026-12-15/packet.md, outside this repository and not authority) had SHA-256 `819d3840f189ce0e52aa83aab7092ce1c1519ebe82847ee79b74d52d005899ad` immediately after ingestion of seq `1`.
- Two picks matched the packet's recommendations (`orrery-walkthrough-release-policy` A and `orrery-v0-walkthrough-execution` A); `orrery-tailnet-exposure-cutover` picked **C** (the packet recommended A).

## The answers

### `orrery-walkthrough-release-policy` — answer A

Picked: **"A. Retain the strict `RFC9-45` standing default through V0 (no new policy file now; revisit once real post-V0 patch cadence exists): every release milestone requires a fresh owner-judged lawful walkthrough pass bound to that release's evaluation, with zero delegation and zero waiver class."**

- **What it records:** Confirms `U-6` (`RFC9-45` item 3) for Orrery V0 by retaining the strict `RFC9-45` standing default with no new policy override under `.syzygy/governance/policies/`. Non-release walkthrough checks remain agent-adopted (`RFC-0009/README.md:93-94`).
- **What follows:** Agents fix the independent `packages/orrery-core/src/walkthrough-gate.ts` defects (`ownerAuthorizedRelease` self-authorization at lines `149,293-298`, self-asserted `judgeRole`/`owner` check at line `227`, and unverified `ownerAdoptionRef` string check at lines `231,297`). Any tiered or delegated release policy waits for a future dated owner act once real post-V0 patch cadence exists.
- **Excluded:** Does not record any walkthrough `pass` verdict (`U-1`), does not waive any V0 gate, and does not authorize any Syzygy release or deployment (`NG-10`, `RFC9-45:276`).

### `orrery-v0-walkthrough-execution` — answer A

Picked: **"A. Pursue V0 via one post-consolidation two-subject walkthrough preserving `v1.md:163` verbatim — a genuinely fresh human reader walks the map owner-attended on the owner's own device (loopback, owner's tailnet device, or owner-hosted screen share; never via guest credentials or external links) over proving-ground repos (`ontological` + `butlers` or `tze-hud`, observed generically at `>= 90%` Unknown) while the owner serves as the `RFC9-45` attributed judge (`decisions/`), strictly after agents finish all four prerequisites."**

- **What it records:** Sets the V0 proving-ground comprehension walkthrough trajectory (`U-1`) without weakening `v1.md:163` (*"reader new to the project"*) or `v1.md:95-97` (owner proving ground). No Owner-Class 1 doctrine amendment is requested, and no early pre-consolidation exploratory sitting is scheduled.
- **What follows:** Agents autonomously complete the four unmet engineering prerequisites tracked under `syzygy-ebpy`: (1) consolidate standalone `apps/orrery-study/` into the shared-kernel daemon with additive `@syzygy/http-host` session auth (`proposal.md:16`, `tasks.md:18-36`); (2) replace hardcoded `observe.mjs:200-220` and `observe-timelapse.mjs:129-149` with a repo-agnostic zero-exec Git observer (`SEC-3`); (3) complete `RFC9-45` items 1 & 2 fields in `walkthrough-gate.ts:124-144,227` and wire kernel-recorded `records/` capture; and (4) observe a real `>= 90%` Unknown proving-ground repo (`butlers` or `tze-hud`) read-only (`SEC-2`). Only after all four prerequisites land is the owner-attended sitting run to produce the `records/` execution record and `.syzygy/governance/decisions/` owner judgment.
- **Excluded:** Does not record a walkthrough `pass` verdict, does not amend `v1.md:163`, does not authorize multi-user access, guest session credentials, or network exposure beyond the owner's tailnet (`SEC-1`, `VIS-4` Owner-Class 4, `NG-6`), does not authorize V0 release (`NG-10`, `RFC9-45:276`, `v1.md:90-92`), and starts no server.

### `orrery-tailnet-exposure-cutover` — answer C

Picked: **"C. Authorize a standing `tailnet` deployment on `tzeusy.parrot-hen.ts.net` (dedicated Orrery mount for the owner's own tailnet devices only, owner-device Tailscale Serve TLS + full `RFC5-2/4/5/8..10` auth + fail-closed `OWNED-REPOSITORIES.md` + zero `GET /?bootstrap=...`/stdout leaks + `Host`-aware mount-scoped cookie `Path` on mint/revoke + `Secure` + fixing `boundaries.ts:326-333` + verified `X-Forwarded-Proto: https`; zero public ingress and zero disturbance to `/butlers-syzygy` or other sibling mounts), replacing pre-M3 `PID 954913` strictly after fixing all six `server.mjs` defects (if standalone) or on the hardened consolidated shared-kernel daemon."**

- **What it records:** Standing VIS-4 Owner-Class 4 deployment and `RFC5-8` non-loopback mode authorization (`mode: tailnet`, `hostname: tzeusy.parrot-hen.ts.net`, dedicated Orrery mount restricted strictly to the owner's own tailnet devices under `SEC-1` and `RFC5-9`, replacing obsolete pre-M3 `PID 954913` / `/orrery-poc`).
- **What follows:** Because Choice A on `orrery-v0-walkthrough-execution` already sequences shared-kernel consolidation ahead of the V0 walkthrough, the preferred zero-throwaway engineering path is to land full `RFC5-2/4/5/8..10` hardening once on the consolidated shared-kernel daemon (extending `@syzygy/http-host` additively with a `'browser-session'` route class plus `Set-Cookie`/custom header/body/SSE support while preserving shipped CAP1 and untouched Three-Surface POC `'human-open'` routes; enforcing fail-closed `OWNED-REPOSITORIES.md`, verified `RFC5-8` owner-act ref, zero `GET /?bootstrap=...`/stdout token leaks, `Host`-aware mount-scoped cookie `Path` on mint and revoke with `Secure` over HTTPS, `Host`-aware asset prefixing, and fixing `boundaries.ts:326-333`) — or, if an interim standalone cutover is ever requested separately, fixing all six standalone `server.mjs` defects first. Operational cutover (verifying live `tailscale serve` `X-Forwarded-Proto: https` forwarding, stopping pre-M3 `PID 954913`, and mounting the dedicated Orrery path on `tzeusy.parrot-hen.ts.net`) runs only as a separate verified operational step after hardening passes.
- **Excluded:** Does not authorize exposure beyond the tailnet (`0.0.0.0`, Funnel, public tunnel, or multi-user access), does not touch `/butlers-syzygy` (`PID 1705966`) or any of the other six sibling Tailscale mounts, does not stop `PID 954913`, does not run `tailscale serve`, does not edit code, and does not mint or store any auth/bootstrap tokens.

## Shared background the owner saw

The packet's shared background documented why the following items remain outside
owner decisions under D10 (`VIS-4`), open to owner veto via `AGENT-ADOPTIONS.md`:
`U-2` (`CC-PERF-3`/`RFC9-49` latency budgets), `U-3` (`RFC9-8(a)` workspace
governance store home, fail-closed for single-project V0), `U-4` (`RFC9-20` `q2`),
`U-5` (`RFC1-7`/`RFC1-26` profile-relation gate), `ontological` read-only `SEC-4`
posture (already the binding default; `apps/orrery-study/server.mjs` has no
disk/git writer), `POC-REQ-050..053` retirement and `apps/orrery-study/`
consolidation, repo-agnostic observer replacement, `walkthrough-gate.ts` /
`server.mjs` / `@syzygy/http-host` defect fixes, and actual V0 release
authorization (deferred until `U-1` and `v1.md:90-92` criteria are all met).
