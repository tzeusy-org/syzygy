#!/usr/bin/env node
/**
 * Deterministic 10,000-file portfolio-scale latency benchmark for Orrery (`U-2` / `CC-PERF-3`;
 * `REQ-orrery-map-surface-014`, `RFC9-49`).
 *
 * Synthesizes a 10,000-file, 25-capability repository snapshot pair (A -> B) in memory
 * with zero observed code execution (`SEC-3`) and measures exact wall-clock timings for:
 *   1. Full Home Geography projection (10,000 files)
 *   2. Analytical Lines-of-Code projection (10,000 files)
 *   3. Declared RFC9-49 narrowing (`capability-district-subset` & `top-k-ranked-parcels-with-remainder-aggregate`)
 *   4. Deterministic A -> B historical diff over 10,000 files
 *   5. Non-truth-bearing multi-match search + RFC6-3 personal highlight evaluation
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import {
  MAP_SNAPSHOT_SCHEMA,
  MAP_SURFACE_API_NAME,
  applyDeclaredNarrowingToProjection,
  computeHistoricalDiff,
  evaluatePersonalHighlightState,
  projectCity,
} from '../../packages/orrery-core/dist/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, 'benchmarks/u2-10k-benchmark.json');

function makeSynthetic10kSnapshot(rev, deltaMutated = false) {
  const capCount = 25;
  const fileCount = 10_000;
  const capabilities = [];
  for (let c = 0; c < capCount; c += 1) {
    capabilities.push({
      id: `cap-${String(c + 1).padStart(2, '0')}`,
      name: `Capability ${c + 1}`,
      declaredBy: `openspec/specs/cap-${String(c + 1).padStart(2, '0')}/spec.md`,
      adoptionRef: 'A-522',
      ...(c > 0 && c % 4 === 0 ? { dependsOn: [`cap-${String(c).padStart(2, '0')}`] } : {}),
    });
  }

  const files = [];
  const languages = ['rust', 'typescript', 'python', 'javascript'];
  for (let i = 0; i < fileCount; i += 1) {
    const capIdx = i % capCount;
    const isUnmapped = i % 20 === 19; // 5% unmapped
    const baseLoc = 25 + ((i * 37) % 980);
    const mutatedLoc = deltaMutated && i % 50 === 0 ? baseLoc + 40 : deltaMutated && i % 75 === 0 ? Math.max(10, baseLoc - 15) : baseLoc;
    if (deltaMutated && i >= fileCount - 20) continue; // 20 deleted in B
    const capId = `cap-${String(capIdx + 1).padStart(2, '0')}`;
    files.push({
      id: `f-${i}`,
      path: `packages/pkg-${String(capIdx + 1).padStart(2, '0')}/src/mod_${String(i).padStart(5, '0')}.ts`,
      resourceKind: 'code',
      language: languages[i % languages.length],
      lineCount: mutatedLoc,
      sizeBytes: mutatedLoc * 32,
      commitCount: 1 + (i % 24) + (deltaMutated && i % 50 === 0 ? 1 : 0),
      lastCommitDaysAgo: i % 30,
      hasPairedTest: i % 3 !== 0,
      testFileCount: i % 3 !== 0 ? 1 : 0,
      testLinkage: i % 3 !== 0 ? 'stem-paired' : 'none',
      imports: i > 0 && i % 7 === 0 ? [`packages/pkg-${String(((i - 1) % capCount) + 1).padStart(2, '0')}/src/mod_${String(i - 1).padStart(5, '0')}.ts`] : [],
      capabilityIds: isUnmapped ? [] : [capId],
      crateOrGroup: `packages/pkg-${String(capIdx + 1).padStart(2, '0')}`,
    });
  }
  if (deltaMutated) {
    for (let k = 0; k < 25; k += 1) {
      files.push({
        id: `f-new-${k}`,
        path: `packages/pkg-01/src/added_${k}.ts`,
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 120 + k * 5,
        sizeBytes: 3600,
        commitCount: 1,
        lastCommitDaysAgo: 0,
        hasPairedTest: true,
        testFileCount: 1,
        testLinkage: 'stem-paired',
        imports: [],
        capabilityIds: ['cap-01'],
        crateOrGroup: 'packages/pkg-01',
      });
    }
  }

  return {
    schemaVersion: MAP_SNAPSHOT_SCHEMA,
    surfaceName: MAP_SURFACE_API_NAME,
    projectId: 'benchmark-10k',
    projectName: 'U-2 10k Synthetic Portfolio Fixture',
    selfObservation: false,
    evaluation: {
      snapshotRevision: rev,
      capturedAt: deltaMutated ? '2026-12-15T12:00:00Z' : '2026-12-14T12:00:00Z',
      asOfInstant: deltaMutated ? '2026-12-15T12:00:00Z' : '2026-12-14T12:00:00Z',
      sourceLabel: 'u2-benchmark-fixture',
      freshness: deltaMutated ? 'fresh' : 'superseded',
    },
    capabilities,
    files,
    secretExclusions: {
      sealedZoneCount: 0,
      minimumAggregationThreshold: 3,
      suppressedBelowThreshold: false,
      excludedPathDigests: [],
    },
  };
}

function measure(fn) {
  const t0 = performance.now();
  const value = fn();
  const ms = Math.round((performance.now() - t0) * 100) / 100;
  return { ms, value };
}

function main() {
  const snapA = makeSynthetic10kSnapshot('bench-rev-a', false);
  const snapB = makeSynthetic10kSnapshot('bench-rev-b', true);

  const homeFull = measure(() => projectCity(snapA, { viewId: 'home-capability', includeDocs: true, includeVaults: true }));
  const homeB = measure(() => projectCity(snapB, { viewId: 'home-capability', includeDocs: true, includeVaults: true }));
  const locAnalytical = measure(() => projectCity(snapA, { viewId: 'lines-of-code', includeDocs: true, includeVaults: true }));

  const homeNarrowed = measure(() =>
    applyDeclaredNarrowingToProjection(homeFull.value, {
      sceneClass: 'home-geography',
      narrowingKind: 'capability-district-subset',
      capabilityIds: ['cap-01', 'cap-02', 'cap-03'],
    }),
  );
  const analyticalTopK = measure(() =>
    applyDeclaredNarrowingToProjection(locAnalytical.value, {
      sceneClass: 'multi-topology-analytical',
      narrowingKind: 'top-k-ranked-parcels-with-remainder-aggregate',
      topK: 250,
    }),
  );
  const diffAB = measure(() =>
    computeHistoricalDiff(homeFull.value, homeB.value, {
      baseCommitNumber: 1,
      targetCommitNumber: 2,
      supersededBy: null,
    }),
  );
  const personalHl = measure(() =>
    evaluatePersonalHighlightState(homeFull.value, {
      selectedEntityIds: ['district:cap:cap-01'],
      searchQuery: 'mod_0042',
      crossSurfaceHighlights: [{ sourceSurface: 'polaris', entityId: 'bldg:f-42' }],
    }),
  );

  const report = {
    schemaVersion: 'map-benchmark-u2/1.0',
    epistemicStatus: 'Observed',
    purpose: 'Retained 10,000-file synthetic Node CPU latency baseline for U-2 / CC-PERF-3 (REQ-orrery-map-surface-014, RFC9-49; agent-decidable under VIS-4).',
    recordedAt: new Date().toISOString(),
    runtime: {
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
    },
    fixture: {
      filesA: snapA.files.length,
      filesB: snapB.files.length,
      capabilities: snapA.capabilities.length,
      zeroObservedCodeExecution: true,
    },
    timingsMs: {
      homeGeographyFull10kMs: homeFull.ms,
      homeGeographySecondRev10kMs: homeB.ms,
      analyticalLoc10kMs: locAnalytical.ms,
      narrowedHomeSubsetMs: homeNarrowed.ms,
      narrowedAnalyticalTop250Ms: analyticalTopK.ms,
      historicalDiffAB10kMs: diffAB.ms,
      personalHighlightSearch10kMs: personalHl.ms,
    },
    outputs: {
      fullHomeBuildings: homeFull.value.buildings.length,
      fullHomeDistricts: homeFull.value.districts.length,
      fullHomeEdges: homeFull.value.edges.length,
      narrowedHomeRetained: homeNarrowed.value.ok ? homeNarrowed.value.envelope.retainedCount : 0,
      narrowedHomeOmitted: homeNarrowed.value.ok ? homeNarrowed.value.envelope.omittedCount : 0,
      narrowedAnalyticalRemainderCount: analyticalTopK.value.ok ? (analyticalTopK.value.remainderAggregate?.count ?? 0) : 0,
      diffStats: diffAB.value.stats,
      searchHits: personalHl.value.searchMatchBuildingIds.length,
    },
  };

  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(report, null, 2));
}

main();
