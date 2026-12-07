#!/usr/bin/env node
// Replay (c) and (d) of pursuit 2026-11-21b move R27 slice 2 (syzygy-5dhm.128) using the real shipped
// coverage pre-check (R4 S1) and unchanged-packet / changed-block fidelity packet (R5 S1 + R5 S2) code.
//
// Read only. Opens only directories matching `^run-[0-9a-f]{32}$` under the state root (never symlinks,
// never `run-*.agents/` or `run-*.sessions/`). Prints counts, byte totals, run/revision/round identities,
// and SHA-256 digests only — never observed repository paths, claim text, entry identifiers, or secrets.
//
// Usage:
//   node scripts/dossier_stored_run_replays.mjs [--state-root <dir>] [--pinned <runId,...> | --no-pinned]
//                                               [--write | --out <file> | --check [--record <file>]]
// Requires `npm run build` (imports packages/polaris-dossier/dist/stored-run-replays.js).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_RECORD = path.join(ROOT, 'docs/evidence/syzygy-5dhm-128/stored-run-replays.json');
const SUBJECT_MODULES = [
  'packages/polaris-dossier/src/inventory-coverage.ts',
  'packages/polaris-dossier/src/fidelity-delta.ts',
  'packages/polaris-dossier/src/review-packet.ts',
  'packages/polaris-dossier/src/review.ts',
  'packages/polaris-dossier/src/stored-run-replays.ts',
  'scripts/dossier_stored_run_replays.mjs',
];

const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(name);
const option = (name) => {
  const idx = args.indexOf(name);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : undefined;
};

const defaultStateRoot = path.join(os.homedir(), '.local/state/syzygy-dossier');
const stateRootArg = option('--state-root');
const stateRoot = path.resolve(stateRootArg ?? defaultStateRoot);
const writeDefault = hasFlag('--write');
const checkMode = hasFlag('--check');
const outFile = option('--out') ?? (writeDefault ? DEFAULT_RECORD : undefined);
const recordFile = path.resolve(option('--record') ?? DEFAULT_RECORD);

const modUrl = pathToFileURL(path.join(ROOT, 'packages/polaris-dossier/dist/stored-run-replays.js')).href;
const { R27_PINNED_SIX_RUNS, runStoredRunReplays } = await import(modUrl);

const pinnedArg = option('--pinned');
const pinnedRunIds = hasFlag('--no-pinned')
  ? []
  : pinnedArg !== undefined
    ? pinnedArg.split(',').filter((id) => id !== '')
    : stateRootArg === undefined
      ? [...R27_PINNED_SIX_RUNS]
      : [];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const git = (...argv) => execFileSync('git', ['-C', ROOT, ...argv], { encoding: 'utf8' }).trim();

const replay = runStoredRunReplays(stateRoot, { pinnedRunIds });
const modules = SUBJECT_MODULES.map((relPath) => {
  const bytes = fs.readFileSync(path.join(ROOT, relPath));
  return { path: relPath, sha256: sha256(bytes), bytes: bytes.byteLength };
});

const record = {
  format: replay.format,
  bead: replay.bead,
  label: replay.label,
  status: 'Not authority. A read-only replay measurement over stored dossier runs using the shipped R4 S1 and R5 S1/S2 code; no session, no dossier run, no provider call.',
  subject: 'stored operator-agent dossier runs under the dossier state directory, read only',
  stateRootDescription: 'the operator dossier state directory (default ~/.local/state/syzygy-dossier); only ^run-[0-9a-f]{32}$ directories opened, run-*.agents and run-*.sessions never opened or listed',
  script: 'scripts/dossier_stored_run_replays.mjs',
  commit: git('rev-parse', 'HEAD'),
  modules,
  coverageRule: replay.coverageRule,
  fullReviewCadence: replay.fullReviewCadence,
  predicates: {
    run: 'a regular directory (lstat, no symlinks) of the state root whose name matches ^run-[0-9a-f]{32}$',
    c_firstValidatedVerdict: 'lowest integer number among steps.jsonl rows with step=review-check, kind=fidelity, outcome=validated; reviews/fidelity-verdict-<number>.json',
    c_listed: 'entries returned by compareInventoryCoverage(packet.draft.document, packet.inventory.document, () => false).uncovered from packages/polaris-dossier/src/inventory-coverage.ts',
    c_recall: 'listedBy.unsupported / reviewer.unsupported',
    c_noiseRepresented: 'listedBy.represented / listed (share of pre-check listings the reviewer accepted as represented)',
    c_noiseNonUnsupported: '(listed - listedBy.unsupported) / listed (share of pre-check listings not marked unsupported by the reviewer)',
    d_roundSequence: 'fidelity-session-<S>.delivery-<R>.json ordered by (session, round), or validated fidelity verdicts when no delivery records exist',
    d_unchangedPacketStop: 'deliveryIndex > 1 where packetSha256 equals the immediately previous delivery packetSha256 AND a validated verdict stands for that packetSha256 (matching unchangedPacketVerdict in review.ts)',
    d_deltaScope: 'selectFidelityDelta / fullReviewScope / isForcedFullRound from packages/polaris-dossier/src/fidelity-delta.ts following buildFidelityPacket precedence in review-packet.ts (first-round, third-round-full every 3rd effective validated round, prior-verdict-unavailable, inventory-changed, else changed-blocks). Historical verdicts were judged on full v1 packets and carry no prior carried provenance rows.',
    d_packetBytes: 'UTF-8 byte lengths of JSON.stringify(..., null, 2) + "\\n" (file bytes) and encodeCanonicalJson(...) (canonical bytes) produced by assembleFidelityDeltaPacket and assembleFidelityFullPacket in review-packet.ts, compared against both rebuilt full packets and stored v1 packet.json bytes',
    unknownDisclosure: 'any run or round with missing/unreadable/corrupted steps, verdict, delivery record, or packet (or non-v1 packet format) is reported as state="unknown" with its reason and excluded from numeric numerators/denominators (VIS-2)',
  },
  populations: {
    pooled: 'every ^run-[0-9a-f]{32}$ directory present under the state root (with unreplayable runs counted in unknownRuns)',
    pinned: 'the six original Redis runs fixed by R27 (syzygy-5dhm.110), so figures stay directly comparable to measure-now.json and syzygy-5dhm.28',
  },
  c_r4_replay: replay.c_r4_replay,
  d_r5_replay: replay.d_r5_replay,
  inputs: replay.inputs,
};

if (checkMode) {
  const stored = JSON.parse(fs.readFileSync(recordFile, 'utf8'));
  const diffs = [];
  for (const key of ['format', 'bead', 'label', 'modules', 'coverageRule', 'fullReviewCadence', 'c_r4_replay', 'd_r5_replay', 'inputs']) {
    if (JSON.stringify(stored[key]) !== JSON.stringify(record[key])) {
      diffs.push(`mismatch in ${key}`);
    }
  }
  if (diffs.length > 0) {
    process.stderr.write(`CHECK FAILED against ${recordFile}:\n  - ${diffs.join('\n  - ')}\n`);
    process.exit(1);
  }
  process.stderr.write(`CHECK OK: ${recordFile} matches recomputed Replay (c) and Replay (d) across ${replay.inputs.length} digested inputs.\n`);
  process.exit(0);
}

const body = `${JSON.stringify(record, null, 2)}\n`;
if (outFile !== undefined) {
  fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
  fs.writeFileSync(path.resolve(outFile), body);
} else {
  process.stdout.write(body);
}

const cPool = replay.c_r4_replay.pooled;
const dPool = replay.d_r5_replay.pooled;
process.stderr.write(
  `[Replay (c) pooled] runs=${cPool.replayedRuns} replayed / ${cPool.unknownRuns} unknown | `
  + `recall=${cPool.recall.numerator}/${cPool.recall.denominator} (${cPool.recall.rate}) | `
  + `noise(represented)=${cPool.noiseRepresented.numerator}/${cPool.noiseRepresented.denominator} (${cPool.noiseRepresented.rate}) | `
  + `noise(non-unsupported)=${cPool.noiseNonUnsupported.numerator}/${cPool.noiseNonUnsupported.denominator} (${cPool.noiseNonUnsupported.rate})\n`,
);
process.stderr.write(
  `[Replay (d) pooled] runs=${dPool.replayedRuns} replayed (${dPool.multiRoundReplayedRuns} multi-round) / ${dPool.unknownRuns} unknown | `
  + `laterDeliveries=${dPool.fidelity.laterDeliveries} | unchangedStops=${dPool.fidelity.unchangedPacketStops.numerator}/${dPool.fidelity.unchangedPacketStops.denominator} | `
  + `allLater saved(rebuiltFull file)=${dPool.fidelity.allLaterRounds.fileBytes.savedVsRebuiltFull}/${dPool.fidelity.allLaterRounds.fileBytes.rebuiltFull} (${dPool.fidelity.allLaterRounds.fileBytes.savedVsRebuiltFullRate.rate}) | `
  + `changedBlocksOnly(${dPool.fidelity.changedBlocksRoundsOnly.rounds} rounds) saved=${dPool.fidelity.changedBlocksRoundsOnly.fileBytes.savedVsRebuiltFull}/${dPool.fidelity.changedBlocksRoundsOnly.fileBytes.rebuiltFull} (${dPool.fidelity.changedBlocksRoundsOnly.fileBytes.savedVsRebuiltFullRate.rate})\n`,
);
