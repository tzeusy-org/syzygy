# Owner direction — answers to the Orrery Round-2 questionnaire of 2026-12-15

Date: 2026-12-15

Owner: Tzeusy

Decision ID: `OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-12-15-R2`

This is an owner direction under doctrine VIS-4 as amended by D10
(2026-11-18). It records the owner's answers on the three Orrery operational,
V0-walkthrough, and `SEC-5` binary-PNG items tracked under `syzygy-ebpy`,
`syzygy-ebpy.4`, and `syzygy-p7je`.

- It binds no artifact digest and adds no row to `ACCEPTANCE-ACT-RECORD.md`.
- It changes no doctrine byte yet (`governance/doctrine/security.md` amendment D18 routes separately through the canonical doctrine-amendment workflow for owner adoption / PR merge).
- It does not edit `OWNED-REPOSITORIES.md`.
- It records no comprehension walkthrough `pass` verdict (`RFC9-45`), waives no V0 gate, and authorizes no Syzygy V0 release (`NG-10`, `v1.md:90-92`).
- It starts no daemon, mints or stores no auth/bootstrap tokens, runs no `tailscale serve` command, touches no sibling Tailscale mount, edits no code, and sends no external LLM payload.

## How the answer was given

[Observed by the coordinating session.] An Antigravity session prepared a local
questionnaire of three items over commit `a4d2457c941693d5e4040e2617b273dc03eb32f2`
(`Tzeusy/orrery`). Independent read-only adversarial reviewers vetted it across
three rounds plus a narrow verification pass (`3b72f6fe-23b7-4d48-9e35-8e5073556b26`,
`9e3617ef-f003-4d2b-82ce-0ed404d27b72`, and `3ba96b03-a6d6-4164-953b-860b7524e849`),
passing Header/Preface and all three items on both Scope and Recommendation with
zero remaining material corrections, and `validate_questionnaire.py --require-review-ready`
passed. The session served the packet as a token-gated web form on the tailnet
and ingested the owner's submission via `questionnaire_web.py watch --ingest`.

- Submitted: `2026-12-15T15:53:32+00:00` (seq `1`), by `"owner via questionnaire web form (token-gated, from 100.87.181.125)"`, as recorded by the form.
- Item timestamps: `orrery-tailnet-daemon-launch` at `2026-12-15T15:52:55+00:00`, `orrery-v0-walkthrough-subject-and-sitting` at `2026-12-15T15:53:08+00:00`, `sec5-screened-pixel-capture-egress` at `2026-12-15T15:53:22+00:00`.
- Choices: **B** (with owner note), **A**, **A**, and `apply_now: true`.
- [Inferred] That the operator of the token-gated tailnet form is the owner.
- The local packet (out-of-repo ephemeral /home/orca/.tmp/user-questionnaire/syzygy-orrery-2026-12-15-r2/packet.md, outside this repository and not authority) had SHA-256 `119e1530ff9e353aa16fbe02d79185776fe404eaf13e0f88f46ac64da9eecbb3` immediately after ingestion of seq `1`.
- Two picks matched the packet's recommendations (`orrery-tailnet-daemon-launch` B and `orrery-v0-walkthrough-subject-and-sitting` A); `sec5-screened-pixel-capture-egress` picked **A** (the packet recommended B).

## The answers

### `orrery-tailnet-daemon-launch` — answer B (with owner note)

Picked: **"B. After agents land the `source-excerpt.ts` cross-user `git safe.directory` fix (or using a `tze`-owned `ORRERY_TARGET_REPO`), launch the hardened consolidated Orrery daemon on `127.0.0.1:4174` as owner user `tze` via `/user-run` (`systemd --user` service with explicit resolved Node 20+/24 path, or a `tze`-owned detached daemon with log file if `systemd --user`/linger is unavailable on `ms-a2-dev`) using the full tailnet env contract and a `tze`-owned `0700` `ORRERY_STATE_DIR` outside `.syzygy/`/`openspec/`, run live HTTPS + `Secure`-cookie verification inside that `tze` `/user-run` step, and close `syzygy-ebpy.4`"**

Owner note (verbatim):

> Don't worry so hard about authentication while we are in the development phase; the eventual shape will be k3s behind an envoy with Authentik based Authn. You shouldn't need to worry about the staging of orrery, focus on the feature richness and usability please.

- **What it records:** Confirms `tze`-owned standing daemon launch via `/user-run` for `syzygy-ebpy.4` once the cross-user `source-excerpt.ts` `safe.directory` fix lands, AND records explicit owner prioritization guidance for the development phase: eventual production authentication/ingress will live in k3s behind Envoy + Authentik AuthN, so agents should not over-invest in dev-phase authentication or staging mechanics and should prioritize Orrery feature richness and usability.
- **What follows:** Agents file and execute the small `source-excerpt.ts` `git safe.directory` prerequisite (bundled with walkthrough/serving prerequisites), update `syzygy-ebpy.4` to reflect Choice B + the owner's note + supersession of the earlier `10:56` `(no further /user-run needed)` comment, and keep live `/user-run` execution of `syzygy-ebpy.4` as a separate explicit operational step.
- **Excluded:** Does not start any daemon, does not mint or store tokens, does not run `tailscale serve`, does not alter any of the `7` sibling Tailscale mounts (`/butlers-syzygy` PID `1705966`, etc.), does not authorize exposure beyond the tailnet (`0.0.0.0`, Funnel, public tunnel, or multi-user access), does not weaken `SEC-1` doctrine without a separate Owner-Class 1 amendment, and does not authorize V0 release (`NG-10`).

### `orrery-v0-walkthrough-subject-and-sitting` — answer A

Picked: **"A. Pair `ontological@2c6711f2a7b8` + `tze-hud@0dabf781147f` for the two-subject V0 walkthrough sitting (after agents land `record-walkthrough.mjs --classifier` and clean snapshot switching)"**

- **What it records:** Locks the second proving-ground subject for the formal two-subject owner-attended V0 comprehension walkthrough (`U-1`, `syzygy-ebpy`) to `tze-hud@0dabf781147f` (`95.64%` all-building / `100%` code Unknown) paired with `ontological@2c6711f2a7b8` (`30` declared capabilities, `3` vacant, `9.74%` all-building Unknown with classifier).
- **What follows:** Agents land the two non-owner engineering prerequisites (`record-walkthrough.mjs --classifier` support and clean `ORRERY_SNAPSHOT_PATH`/`ORRERY_CLASSIFIER_PATH`/`ORRERY_TIMELAPSE_PATH` + `POST /api/snapshots` state isolation in `server.mjs`/`surface.ts`) and prepare the two-subject sitting runbook; actual `records/` capture and attributed owner `decisions/` judgment occur only during/after the live owner-attended sitting.
- **Excluded:** Does not record any walkthrough `pass` verdict (`RFC9-45`), does not amend `v1.md:163`, does not authorize guest credentials or non-tailnet sharing (`SEC-1`, `NG-6`), and does not authorize V0 release (`NG-10`, `v1.md:90-92`).

### `sec5-screened-pixel-capture-egress` — answer A

Picked: **"A. Amend `governance/doctrine/security.md` (`VIS-4` Owner-Class 1 + 2) to permit headless-Chrome PNG captures to declared external providers for both Polaris (`syzygy-p7je`) and Orrery (`syzygy-ebpy.5`), strictly gated on (1) complete `SEC-5` screening of every rendered input before Chrome starts, (2) enforced offline/loopback-only CDP network confinement, and (3) mandatory run-record disclosure that pixels are derived from screened inputs without separate pixel screening"**

- **What it records:** Owner direction to pursue Doctrine Amendment **D18** (`governance/doctrine/security.md` `SEC-2`/`SEC-5`, `VIS-4` Owner-Class 1 + 2) enabling offline/loopback headless-Chrome PNG pixel captures derived strictly from `SEC-5`-screened inputs to reach declared external providers (`SEC-2`) for both Polaris (`syzygy-p7je`) and Orrery (`syzygy-ebpy.5`), subject to all three mandatory preconditions.
- **What follows:** Two separate tracked items route from this direction: (1) an owner-gated doctrine-amendment bead/PR to draft, independently review, and present exact `governance/doctrine/security.md` D18 bytes for owner adoption/merge (linked to `syzygy-p7je`), and (2) an immediately runnable engineering hardening bead to implement Orrery's three preconditions (full load-path `SEC-5` screening in `surface.ts:384-393,627-635` and `observe.mjs:33-34,756-757`, enforced offline/loopback-only CDP network confinement in `run-comprehension-benchmark.mjs:350-467`, and mandatory run-record pixel-derivation disclosure) plus a pre-D18 fail-closed non-local PNG refusal guard until D18 is adopted.
- **Excluded:** Does not itself edit `governance/doctrine/security.md` (exact D18 text routes through the canonical doctrine-amendment workflow for owner adoption), does not authorize sending unscreened source or unscreened clone renders, does not declare or configure any LLM provider API key or spend, and does not expand D11.
