# Orrery V0 Two-Subject Walkthrough Sitting Runbook

Concise operator runbook for the attended human V0 comprehension walkthrough gate (`v1.md:163`, `RFC9-45`, `REQ-orrery-map-surface-009`), paired per owner decision `orrery-v0-walkthrough-subject-and-sitting` Choice A ([OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-12-15-R2.md](../.syzygy/governance/decisions/OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-12-15-R2.md)).

> **Authority boundary:** `record-walkthrough.mjs` captures kernel-recorded execution artifacts (`records/`) and validates an owner-authored judgment bundle (`decisions/`). Running these commands does **not** substitute for an attended human sitting, does **not** record a `pass` verdict on the owner's behalf, and does **not** authorize V0 release (`NG-10`).

---

## 1. Pinned Subjects (`[Observed]`)

| Subject | Pinned Revision | Snapshot Path | Classifier | Expected Home Unknown | Vacant Capabilities |
|---|---|---|---|---|---|
| `ontological` (high-structure) | `2c6711f2a7b8` | `apps/orrery-study/snapshots/ontological.json` | `apps/orrery-study/classifiers/ontological.classifier.json` | `0.0974` (`30/308` buildings) | `3` |
| `tze-hud` (sparse / high-Unknown) | `0dabf781147f` | .syzygy/cache/orrery-snapshots/tze-hud.json *(git-ignored, generated on demand)* | none (header-only) | `0.9564` (`329/344` buildings; `100%` code Unknown) | `0` declared |

*(If the git-ignored snapshot .syzygy/cache/orrery-snapshots/tze-hud.json is absent in a fresh checkout, regenerate it read-only via `node apps/orrery-study/observe.mjs /path/to/tze-hud .syzygy/cache/orrery-snapshots/tze-hud.json tze-hud "tze-hud"`.)*

---

## 2. Serving Either Subject Cleanly

### Subject 1 — `ontological` (default study bundle)

```bash
ORRERY_PORT=4174 \
ORRERY_TARGET_REPO=/path/to/ontological \
node apps/orrery-study/server.mjs
```

### Subject 2 — `tze-hud` (clean startup with zero Ontological timelapse/preset/source bleed)

```bash
ORRERY_PORT=4175 \
ORRERY_SNAPSHOT_PATH=.syzygy/cache/orrery-snapshots/tze-hud.json \
ORRERY_TARGET_REPO=/path/to/tze-hud \
node apps/orrery-study/server.mjs
```

*(Alternatively, an authenticated session can switch a running daemon from `ontological` to `tze-hud` via `POST /api/snapshots`, which resets timelapse, presets, annotations, and source-excerpt bindings cleanly.)*

---

## 3. Recording the Attended Sitting (`records/`)

During the attended sitting, inspect both the 3D map and co-equal tabular surface (`Home`, `Lines of Code`, `Code Maturity`, `Dependency Cluster`, `Directory Anatomy`, `Component Architecture`, plus Unknown/vacant/freshness plates) and note any false beliefs supported by the map (`--false-belief "..."`, repeatable).

### Step 3a — Capture Subject 1 (`ontological`, classified)

```bash
node apps/orrery-study/record-walkthrough.mjs \
  --snapshot apps/orrery-study/snapshots/ontological.json \
  --classifier apps/orrery-study/classifiers/ontological.classifier.json \
  --base-dir .syzygy/map/walkthroughs/v0-sitting \
  --artifact-path records/v0-ontological-2c6711f2a7b8.json \
  --record-id wt-v0-ontological-1 \
  --surface map-3d+tabular \
  --participant owner:tze:judge:familiar \
  --capture-id cap-v0-ontological-1
```

Verify the emitted record shows `"unknownFraction": 0.0974` and `"evaluatedSnapshotRevision": "2c6711f2a7b8"`.

### Step 3b — Capture Subject 2 (`tze-hud`, sparse / high-Unknown)

```bash
node apps/orrery-study/record-walkthrough.mjs \
  --snapshot .syzygy/cache/orrery-snapshots/tze-hud.json \
  --base-dir .syzygy/map/walkthroughs/v0-sitting \
  --artifact-path records/v0-tze-hud-0dabf781147f.json \
  --record-id wt-v0-tze-hud-1 \
  --surface map-3d+tabular \
  --participant owner:tze:judge:familiar \
  --capture-id cap-v0-tze-hud-1
```

Verify the emitted record shows `"unknownFraction": 0.9564` and `"evaluatedSnapshotRevision": "0dabf781147f"`.

---

## 4. Validating the Owner-Authored Judgment Bundle (`decisions/`)

After the owner creates the judgment file under `decisions/` in the sitting base directory (for example `decisions/<sitting>-judgment.json`, conforming to `WalkthroughJudgmentDecision` in `packages/orrery-core/src/walkthrough-gate.ts`) — required fields:

- `judgmentId` (e.g. `"jdg-v0-2026-12-15"`)
- `artifactPath` (relative path under `decisions/`, e.g. `"decisions/<sitting>-judgment.json"`)
- `verdict` (`"pass" | "fail" | "insufficient-to-judge"`)
- `attributedJudge` (e.g. `"owner:tze"`)
- `rationale` (owner's concise rationale)
- `executionRecordRefs` (`["wt-v0-ontological-1", "wt-v0-tze-hud-1"]`)
- `scope` (e.g. `"v0-two-subject-walkthrough: ontological@2c6711f2a7b8 + tze-hud@0dabf781147f"`)
- `instant` (ISO-8601 timestamp)
- `renderedAsProjectObservedEvidence`: `false`

validate the full RFC9-45 gate read-only using `--validate-only` (which never overwrites `records/` or alters recorded `--false-belief` entries):

```bash
node apps/orrery-study/record-walkthrough.mjs \
  --validate-only \
  --record .syzygy/map/walkthroughs/v0-sitting/records/v0-ontological-2c6711f2a7b8.json \
  --extra-record .syzygy/map/walkthroughs/v0-sitting/records/v0-tze-hud-0dabf781147f.json \
  --judgment .syzygy/map/walkthroughs/v0-sitting/decisions/v0-walkthrough-judgment.json \
  --verified-owner owner:tze
```

A passing `gateVerdict.ok === true` satisfies the comprehension walkthrough evidence gate (`U-1`), while V0 release authorization remains a separate explicit owner decision (`VIS-4` Owner-Class 4 / `NG-10`; any release policy artifact under `policies/` carries its own committed `ownerAdoptionRef`).
