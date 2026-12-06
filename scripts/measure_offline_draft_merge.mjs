#!/usr/bin/env node
/**
 * Offline merge measurement over stored Redis dossier drafts (syzygy-5dhm.130, R28 S1).
 *
 * Strictly read-only over `~/.local/state/syzygy-dossier/run-<32 hex>/{drafts,inventory,reviews}/`.
 * Never opens or lists `run-*.agents` or `run-*.sessions`, starts no session or dossier run,
 * and records only counts, ratios, digests, and structural IDs (never repository prose).
 *
 * Computes population-matched 6-run pooled ceilings across the full stored Redis cohort
 * (`2ecdcab0`, `36df95fa`, `4465d22f`, `658f2f90`, `d9411d26`, `ffe579c7`) and projects each
 * merged pair onto the true 6-run union-find cluster partition (matching R27's `cluster` rule).
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  countCitedCoverage,
  extractCitedBlocks,
  mergeDrafts,
  projectRunsOntoPooledClusters,
} from '../packages/polaris-dossier/dist/draft-merge.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_STATE = path.join(os.homedir(), '.local', 'state', 'syzygy-dossier');
const R27_RECORD = path.join(REPO, 'docs', 'evidence', 'syzygy-5dhm-127', 'stored-run-measures.json');
const DEFAULT_OUT = path.join(REPO, 'docs', 'evidence', 'syzygy-5dhm-130', 'offline-merge-measurement-2026-12-06.json');

const sha256Bytes = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function readJsonWithDigest(filePath, inputDigests, label) {
  const bytes = fs.readFileSync(filePath);
  inputDigests[label] = sha256Bytes(bytes);
  return JSON.parse(bytes.toString('utf8'));
}

function supportedIdsFromVerdict(verdict) {
  const out = new Set();
  if (verdict && Array.isArray(verdict.blockSupport)) {
    for (const row of verdict.blockSupport) {
      if (row && typeof row.blockId === 'string' && row.verdict === 'supported') {
        out.add(row.blockId);
      }
    }
  }
  return out;
}

const COHORT_RUNS = [
  {
    dir: 'run-2ecdcab0c77e228f6ad9d3e0acfa1414',
    shortId: '2ecdcab0',
    draftFile: 'drafts/rev-2.json',
    verdictFile: 'reviews/fidelity-verdict-2.json',
    briefVersion: 'polaris-dossier-brief-v2',
    draftSchema: 'polaris-dossier-local-draft-v4',
  },
  {
    dir: 'run-36df95faf04a4c98eabbb32a18a4e833',
    shortId: '36df95fa',
    draftFile: 'drafts/rev-3.json',
    inventoryFile: 'inventory/rev-1.json',
    verdictFile: 'reviews/fidelity-verdict-3.json',
    briefVersion: 'polaris-dossier-brief-v1',
    draftSchema: 'polaris-dossier-local-draft-v2',
  },
  {
    dir: 'run-4465d22f5ce1829ca49059a5b8451bb0',
    shortId: '4465d22f',
    draftFile: 'drafts/rev-3.json',
    verdictFile: 'reviews/fidelity-verdict-2.json',
    briefVersion: 'polaris-dossier-brief-v1',
    draftSchema: 'polaris-dossier-local-draft-v2',
  },
  {
    dir: 'run-658f2f90470f73eea1dc1d90209c5ef7',
    shortId: '658f2f90',
    draftFile: 'drafts/rev-4.json',
    inventoryFile: 'inventory/rev-1.json',
    verdictFile: 'reviews/fidelity-verdict-3.json',
    briefVersion: 'polaris-dossier-brief-v7',
    draftSchema: 'polaris-dossier-local-draft-v4',
  },
  {
    dir: 'run-d9411d26ca55ebe0250e2e9b94dc0e32',
    shortId: 'd9411d26',
    draftFile: 'drafts/rev-4.json',
    verdictFile: 'reviews/fidelity-verdict-5.json',
    briefVersion: 'polaris-dossier-brief-v1',
    draftSchema: 'polaris-dossier-local-draft-v3',
  },
  {
    dir: 'run-ffe579c77dc21d9f6dd87ca6e2bc9301',
    shortId: 'ffe579c7',
    draftFile: 'drafts/rev-6.json',
    verdictFile: 'reviews/fidelity-verdict-6.json',
    briefVersion: 'polaris-dossier-brief-v4',
    draftSchema: 'polaris-dossier-local-draft-v4',
  },
];

const PAIRS = [
  {
    name: 'v4-latest-pair',
    description: 'Latest stored draft-v4 Redis runs (brief-v7 vs brief-v4, same Redis commit)',
    runAId: '658f2f90',
    runBId: 'ffe579c7',
    outlineInventoryRunId: '658f2f90',
  },
  {
    name: 'v2-same-brief-pair',
    description: 'Same-brief, same-schema stored Redis runs (both brief-v1, draft-v2, same Redis commit)',
    runAId: '36df95fa',
    runBId: '4465d22f',
    outlineInventoryRunId: '36df95fa',
  },
];

function assertConservation(res, label) {
  if (!res.ok) throw new Error(`${label}: merge failed: ${res.reason}`);
  const b = res.coverage.blocks;
  const accountedSecondary = b.secondaryOnly + b.conflictingPairs + b.identicalDeduplicated;
  if (accountedSecondary !== b.secondary) {
    throw new Error(`${label}: secondary conservation failed (${accountedSecondary} !== ${b.secondary})`);
  }
  const expectedMerged = b.primary + b.secondaryOnly + b.conflictingPairs;
  if (expectedMerged !== b.totalMergedBlocks) {
    throw new Error(`${label}: totalMergedBlocks conservation failed (${expectedMerged} !== ${b.totalMergedBlocks})`);
  }
}

function summarizeResult(res, cohortBlocksByRun, runAId, runBId) {
  if (!res.ok) return { ok: false, reason: res.reason };
  const primaryRunId = res.outlineChoice.chosen === 'A' ? runAId : runBId;
  const secondaryRunId = res.outlineChoice.chosen === 'A' ? runBId : runAId;
  const sixRunAny = projectRunsOntoPooledClusters(cohortBlocksByRun, primaryRunId, secondaryRunId, 'any');
  const sixRunStrict = projectRunsOntoPooledClusters(cohortBlocksByRun, primaryRunId, secondaryRunId, 0.5);
  return {
    ok: true,
    commit: res.commit,
    outlineChoice: res.outlineChoice,
    outlineSections: res.outline.map((s) => ({
      id: s.id,
      origin: s.origin,
      blockCount: s.blocks.length,
    })),
    conflictSummary: {
      total: res.conflicts.length,
      sameSpanDivergentClaim: res.conflicts.filter((c) => c.kind === 'same-span-divergent-claim').length,
      overlappingSpanDifferentEvidence: res.conflicts.filter((c) => c.kind === 'overlapping-span-different-evidence').length,
      meanOverlapJaccard:
        res.conflicts.length === 0
          ? null
          : Math.round((res.conflicts.reduce((sum, c) => sum + c.overlap.jaccard, 0) / res.conflicts.length) * 1000) / 1000,
    },
    coverage: res.coverage,
    sixRunPoolClusterProjection: {
      any: sixRunAny,
      strict: sixRunStrict,
    },
  };
}

function main() {
  const write = process.argv.includes('--write');
  const stateRoot = DEFAULT_STATE;
  const inputDigests = {};

  const r27 = readJsonWithDigest(R27_RECORD, inputDigests, 'docs/evidence/syzygy-5dhm-127/stored-run-measures.json');

  // Load the full 6-run Redis cohort read-only for population-matched ceilings and cluster projections.
  const loadedRuns = new Map();
  const allCitedCohortBlocks = {};
  const fidelitySupportedCohortBlocks = {};
  const allCitedFlat = [];
  const fidelitySupportedFlat = [];

  for (const run of COHORT_RUNS) {
    const draft = readJsonWithDigest(
      path.join(stateRoot, run.dir, run.draftFile),
      inputDigests,
      `${run.shortId}/${run.draftFile}`,
    );
    const verdict = readJsonWithDigest(
      path.join(stateRoot, run.dir, run.verdictFile),
      inputDigests,
      `${run.shortId}/${run.verdictFile}`,
    );
    const packetRel = `reviews/fidelity-packet-${verdict.packetSha256}/packet.json`;
    const packet = readJsonWithDigest(
      path.join(stateRoot, run.dir, packetRel),
      inputDigests,
      `${run.shortId}/${packetRel}`,
    );
    const packetDraft = packet.draft.document;
    const supportedIds = supportedIdsFromVerdict(verdict);

    let inventory = null;
    if (run.inventoryFile) {
      inventory = readJsonWithDigest(
        path.join(stateRoot, run.dir, run.inventoryFile),
        inputDigests,
        `${run.shortId}/${run.inventoryFile}`,
      );
    }

    const allBlocks = extractCitedBlocks(draft, 'A');
    const supportedBlocks = extractCitedBlocks(packetDraft, 'A', supportedIds);
    allCitedCohortBlocks[run.shortId] = allBlocks;
    fidelitySupportedCohortBlocks[run.shortId] = supportedBlocks;
    for (const b of allBlocks) allCitedFlat.push(b);
    for (const b of supportedBlocks) fidelitySupportedFlat.push(b);

    loadedRuns.set(run.shortId, {
      meta: run,
      draft,
      packetDraft,
      supportedIds,
      inventory,
    });
  }

  const allCitedSixRunCeiling = countCitedCoverage(allCitedFlat);
  const fidelitySupportedSixRunCeiling = countCitedCoverage(fidelitySupportedFlat);

  // Cross-check our 6-run fidelity-supported partition directly against R27's committed record.
  const r27SupportedLines = r27.figures.b_pooled_ceiling.supportedCitedLines.union;
  const r27AllPaths = r27.figures.a_author_variance.pathLevel.union;
  const r27SupportedClustersAny = r27.figures.b_pooled_ceiling.supportedClaims.byThreshold.any.unionClusters;
  const r27SupportedClustersStrict = r27.figures.b_pooled_ceiling.supportedClaims.byThreshold['0.5'].unionClusters;
  const checkAny = projectRunsOntoPooledClusters(fidelitySupportedCohortBlocks, '658f2f90', 'ffe579c7', 'any');
  const checkStrict = projectRunsOntoPooledClusters(fidelitySupportedCohortBlocks, '658f2f90', 'ffe579c7', 0.5);

  if (allCitedSixRunCeiling.distinctPaths !== r27AllPaths) {
    throw new Error(`6-run all-cited distinctPaths mismatch with R27 (${allCitedSixRunCeiling.distinctPaths} !== ${r27AllPaths})`);
  }
  if (fidelitySupportedSixRunCeiling.distinctCitedLines !== r27SupportedLines) {
    throw new Error(`6-run supported distinctCitedLines mismatch with R27 (${fidelitySupportedSixRunCeiling.distinctCitedLines} !== ${r27SupportedLines})`);
  }
  if (checkAny.pooledCeilingClusters !== r27SupportedClustersAny) {
    throw new Error(`6-run supported clusters(any) mismatch with R27 (${checkAny.pooledCeilingClusters} !== ${r27SupportedClustersAny})`);
  }
  if (checkStrict.pooledCeilingClusters !== r27SupportedClustersStrict) {
    throw new Error(`6-run supported clusters(0.5) mismatch with R27 (${checkStrict.pooledCeilingClusters} !== ${r27SupportedClustersStrict})`);
  }

  const allCitedAnyTotal = projectRunsOntoPooledClusters(allCitedCohortBlocks, '658f2f90', 'ffe579c7', 'any').pooledCeilingClusters;
  const allCitedStrictTotal = projectRunsOntoPooledClusters(allCitedCohortBlocks, '658f2f90', 'ffe579c7', 0.5).pooledCeilingClusters;

  const pairs = {};
  for (const pair of PAIRS) {
    const runA = loadedRuns.get(pair.runAId);
    const runB = loadedRuns.get(pair.runBId);
    const invRun = loadedRuns.get(pair.outlineInventoryRunId);

    const allBlocksMerge = mergeDrafts(runA.draft, runB.draft, {
      inventory: invRun.inventory,
      pooledCeiling: allCitedSixRunCeiling,
    });
    assertConservation(allBlocksMerge, `${pair.name}/allCitedBlocks`);

    const supportedOnlyMerge = mergeDrafts(runA.packetDraft, runB.packetDraft, {
      inventory: invRun.inventory,
      supportedBlockIdsA: runA.supportedIds,
      supportedBlockIdsB: runB.supportedIds,
      pooledCeiling: fidelitySupportedSixRunCeiling,
    });
    assertConservation(supportedOnlyMerge, `${pair.name}/fidelitySupportedBlocks`);

    // Determinism check: second invocation must be byte-identical.
    const determinismAll = JSON.stringify(allBlocksMerge) === JSON.stringify(mergeDrafts(runA.draft, runB.draft, {
      inventory: invRun.inventory,
      pooledCeiling: allCitedSixRunCeiling,
    }));
    const determinismSupported = JSON.stringify(supportedOnlyMerge) === JSON.stringify(mergeDrafts(runA.packetDraft, runB.packetDraft, {
      inventory: invRun.inventory,
      supportedBlockIdsA: runA.supportedIds,
      supportedBlockIdsB: runB.supportedIds,
      pooledCeiling: fidelitySupportedSixRunCeiling,
    }));

    pairs[pair.name] = {
      description: pair.description,
      outlineInventory: `${invRun.meta.shortId}/${invRun.meta.inventoryFile}`,
      runA: { id: runA.meta.shortId, briefVersion: runA.meta.briefVersion, draftSchema: runA.meta.draftSchema },
      runB: { id: runB.meta.shortId, briefVersion: runB.meta.briefVersion, draftSchema: runB.meta.draftSchema },
      deterministic: determinismAll && determinismSupported,
      allCitedBlocks: summarizeResult(allBlocksMerge, allCitedCohortBlocks, runA.meta.shortId, runB.meta.shortId),
      fidelitySupportedBlocks: summarizeResult(supportedOnlyMerge, fidelitySupportedCohortBlocks, runA.meta.shortId, runB.meta.shortId),
    };
  }

  const sortedDigests = Object.fromEntries(Object.entries(inputDigests).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  const record = {
    format: 'syzygy-dossier-offline-draft-merge-measurement/1',
    bead: 'syzygy-5dhm.130',
    status: 'Not authority. Offline deterministic merge measurement over stored Redis drafts; no session, no dossier run, no provider call.',
    script: 'scripts/measure_offline_draft_merge.mjs',
    module: 'packages/polaris-dossier/src/draft-merge.ts',
    sixRunCohortCeilings: {
      cohortRuns: COHORT_RUNS.map((r) => r.shortId),
      allCitedBlocks: {
        distinctPaths: allCitedSixRunCeiling.distinctPaths,
        distinctCitedLines: allCitedSixRunCeiling.distinctCitedLines,
        clustersAny: allCitedAnyTotal,
        clustersStrict: allCitedStrictTotal,
      },
      fidelitySupportedBlocks: {
        distinctPaths: fidelitySupportedSixRunCeiling.distinctPaths,
        distinctCitedLines: fidelitySupportedSixRunCeiling.distinctCitedLines,
        clustersAny: r27SupportedClustersAny,
        clustersStrict: r27SupportedClustersStrict,
      },
    },
    inputDigests: sortedDigests,
    pairs,
  };

  const json = `${JSON.stringify(record, null, 2)}\n`;
  if (write) {
    fs.mkdirSync(path.dirname(DEFAULT_OUT), { recursive: true });
    fs.writeFileSync(DEFAULT_OUT, json, 'utf8');
    console.log(`Wrote ${path.relative(REPO, DEFAULT_OUT)} (${Buffer.byteLength(json)} bytes)`);
  } else {
    process.stdout.write(json);
  }
}

main();
