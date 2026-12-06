#!/usr/bin/env node
/**
 * Offline merge measurement over stored Redis dossier drafts (syzygy-5dhm.130, R28 S1).
 *
 * Strictly read-only over `~/.local/state/syzygy-dossier/run-<32 hex>/{drafts,inventory,reviews}/`.
 * Never opens or lists `run-*.agents` or `run-*.sessions`, starts no session or dossier run,
 * and records only counts, ratios, digests, and structural IDs (never repository prose).
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeDrafts } from '../packages/polaris-dossier/dist/draft-merge.js';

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

const PAIRS = [
  {
    name: 'v4-latest-pair',
    description: 'Latest stored draft-v4 Redis runs (brief-v7 vs brief-v4, same Redis commit)',
    runA: {
      dir: 'run-658f2f90470f73eea1dc1d90209c5ef7',
      shortId: '658f2f90',
      draftFile: 'drafts/rev-4.json',
      inventoryFile: 'inventory/rev-1.json',
      verdictFile: 'reviews/fidelity-verdict-3.json',
      briefVersion: 'polaris-dossier-brief-v7',
      draftSchema: 'polaris-dossier-local-draft-v4',
    },
    runB: {
      dir: 'run-ffe579c77dc21d9f6dd87ca6e2bc9301',
      shortId: 'ffe579c7',
      draftFile: 'drafts/rev-6.json',
      inventoryFile: 'inventory/rev-2.json',
      verdictFile: 'reviews/fidelity-verdict-6.json',
      briefVersion: 'polaris-dossier-brief-v4',
      draftSchema: 'polaris-dossier-local-draft-v4',
    },
  },
  {
    name: 'v2-same-brief-pair',
    description: 'Same-brief, same-schema stored Redis runs (both brief-v1, draft-v2, same Redis commit)',
    runA: {
      dir: 'run-36df95faf04a4c98eabbb32a18a4e833',
      shortId: '36df95fa',
      draftFile: 'drafts/rev-3.json',
      inventoryFile: 'inventory/rev-1.json',
      verdictFile: 'reviews/fidelity-verdict-3.json',
      briefVersion: 'polaris-dossier-brief-v1',
      draftSchema: 'polaris-dossier-local-draft-v2',
    },
    runB: {
      dir: 'run-4465d22f5ce1829ca49059a5b8451bb0',
      shortId: '4465d22f',
      draftFile: 'drafts/rev-3.json',
      inventoryFile: 'inventory/rev-2.json',
      verdictFile: 'reviews/fidelity-verdict-2.json',
      briefVersion: 'polaris-dossier-brief-v1',
      draftSchema: 'polaris-dossier-local-draft-v2',
    },
  },
];

function summarizeResult(res) {
  if (!res.ok) return { ok: false, reason: res.reason };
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
  };
}

function main() {
  const write = process.argv.includes('--write');
  const stateRoot = DEFAULT_STATE;
  const inputDigests = {};

  const r27 = readJsonWithDigest(R27_RECORD, inputDigests, 'docs/evidence/syzygy-5dhm-127/stored-run-measures.json');
  const pooledCeiling = {
    distinctPaths: r27.figures.a_author_variance.pathLevel.union,
    distinctCitedLines: r27.figures.b_pooled_ceiling.supportedCitedLines.union,
    clustersAny: r27.figures.b_pooled_ceiling.supportedClaims.byThreshold.any.unionClusters,
    clustersStrict: r27.figures.b_pooled_ceiling.supportedClaims.byThreshold['0.5'].unionClusters,
  };

  const pairs = {};
  for (const pair of PAIRS) {
    const draftA = readJsonWithDigest(
      path.join(stateRoot, pair.runA.dir, pair.runA.draftFile),
      inputDigests,
      `${pair.runA.shortId}/${pair.runA.draftFile}`,
    );
    const draftB = readJsonWithDigest(
      path.join(stateRoot, pair.runB.dir, pair.runB.draftFile),
      inputDigests,
      `${pair.runB.shortId}/${pair.runB.draftFile}`,
    );
    const inventoryA = readJsonWithDigest(
      path.join(stateRoot, pair.runA.dir, pair.runA.inventoryFile),
      inputDigests,
      `${pair.runA.shortId}/${pair.runA.inventoryFile}`,
    );
    const verdictA = readJsonWithDigest(
      path.join(stateRoot, pair.runA.dir, pair.runA.verdictFile),
      inputDigests,
      `${pair.runA.shortId}/${pair.runA.verdictFile}`,
    );
    const verdictB = readJsonWithDigest(
      path.join(stateRoot, pair.runB.dir, pair.runB.verdictFile),
      inputDigests,
      `${pair.runB.shortId}/${pair.runB.verdictFile}`,
    );

    const allBlocksMerge = mergeDrafts(draftA, draftB, {
      inventory: inventoryA,
      pooledCeiling,
    });
    const supportedOnlyMerge = mergeDrafts(draftA, draftB, {
      inventory: inventoryA,
      supportedBlockIdsA: supportedIdsFromVerdict(verdictA),
      supportedBlockIdsB: supportedIdsFromVerdict(verdictB),
      pooledCeiling,
    });

    // Determinism check: second invocation must be byte-identical.
    const determinismAll = JSON.stringify(allBlocksMerge) === JSON.stringify(mergeDrafts(draftA, draftB, { inventory: inventoryA, pooledCeiling }));
    const determinismSupported = JSON.stringify(supportedOnlyMerge) === JSON.stringify(mergeDrafts(draftA, draftB, {
      inventory: inventoryA,
      supportedBlockIdsA: supportedIdsFromVerdict(verdictA),
      supportedBlockIdsB: supportedIdsFromVerdict(verdictB),
      pooledCeiling,
    }));

    pairs[pair.name] = {
      description: pair.description,
      runA: { id: pair.runA.shortId, briefVersion: pair.runA.briefVersion, draftSchema: pair.runA.draftSchema },
      runB: { id: pair.runB.shortId, briefVersion: pair.runB.briefVersion, draftSchema: pair.runB.draftSchema },
      deterministic: determinismAll && determinismSupported,
      allCitedBlocks: summarizeResult(allBlocksMerge),
      fidelitySupportedBlocks: summarizeResult(supportedOnlyMerge),
    };
  }

  const sortedDigests = Object.fromEntries(Object.entries(inputDigests).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  const record = {
    format: 'syzygy-dossier-offline-draft-merge-measurement/1',
    bead: 'syzygy-5dhm.130',
    status: 'Not authority. Offline deterministic merge measurement over stored Redis drafts; no session, no dossier run, no provider call.',
    script: 'scripts/measure_offline_draft_merge.mjs',
    module: 'packages/polaris-dossier/src/draft-merge.ts',
    r27PooledCeilingReference: pooledCeiling,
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
