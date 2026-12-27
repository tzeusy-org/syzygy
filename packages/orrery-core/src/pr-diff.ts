import { sha256Hex } from './hash.js';
import { scaleLocHeightValue } from './layout.js';
import {
  classifyObservedFileRole,
  deriveObservedCrateOrGroup,
  languageForObservedPath,
} from './observer-classify.js';
import { isSecretExcludedPath, normalizeRepoPath } from './resolver.js';
import {
  SEC5_WITHHELD_PLACEHOLDER,
  formatSealedSecretDisclosure,
  screenTextFailClosed,
} from './sec5-screen.js';
import {
  RESOURCE_KINDS,
  type CityBuilding,
  type CityDistrict,
  type CityProjection,
  type DomainClassifierSpec,
  type EpistemicLabel,
  type HomeLensId,
  type OrrerySnapshot,
  type ResourceKind,
  type TestLinkageKind,
  type UnknownReason,
} from './types.js';
import { matchPathGlob } from './classifier.js';

/**
 * Deterministic Pull Request Diff Rendering, Layered Test-Delta Analysis,
 * Optional LCOV/JSON Executed Diff-Line Coverage, and Lens-Aware PR Projection
 * (`REQ-orrery-map-surface-019`, `RFC9-24`, `RFC9-26`, `RFC9-27`, `RFC9-29`,
 * `RFC9-32`, `RFC9-33`, `RFC9-46`, `RFC9-57`, `VIS-2`, `VIS-6`, `SEC-3`, `SEC-5`).
 *
 * 100% browser-pure, zero I/O, zero observed code execution (`SEC-3`).
 */

export const MAP_PR_DIFF_SCHEMA = 'map-pr-diff/1.0' as const;

export type PrFileChangeStatus = 'added' | 'modified' | 'deleted' | 'renamed';

export type PrDiffVisualKind = 'added' | 'grew' | 'shrunk' | 'modified' | 'deleted';

export type PrStaticTestDeltaKind =
  | 'tested-in-pr-direct'
  | 'tested-in-pr-suite'
  | 'existing-test-only'
  | 'untested-in-pr'
  | 'test-file-delta'
  | 'non-code';

export type PrExecutedCoverageStatus =
  | 'covered-high'
  | 'covered-partial'
  | 'uncovered'
  | 'no-executable-lines'
  | 'unknown';

export interface PrFileCoverageRecord {
  readonly coveredLines: readonly number[];
  readonly uncoveredLines: readonly number[];
}

export interface PrCoverageArtifactInput {
  readonly format: 'lcov' | 'json';
  readonly rawLcov?: string;
  readonly files?: Readonly<Record<string, PrFileCoverageRecord>>;
  readonly sourceLabel?: string;
  readonly evidenceRef?: string;
  /** Optional commit SHA / snapshot revision the gate coverage run was bound to (`REQ-019`). */
  readonly boundRevision?: string;
  /**
   * Closed explicit provenance assertion that the coverage artifact was verified against
   * an authoritative gate/CI run (`REQ-019`, `RFC9-33`, `Claude ASR-R3 B4`, `Codex D1`).
   * Display text (`evidenceRef`) alone NEVER confers verification green `#3a7d5c`.
   */
  readonly gateVerified?: boolean;
}

export interface PrFileChangeInput {
  readonly path: string;
  readonly previousPath?: string;
  readonly status: PrFileChangeStatus;
  readonly additions: number;
  readonly deletions: number;
  readonly addedLines?: readonly number[];
  readonly lineCount?: number | null;
  readonly resourceKind?: ResourceKind;
  readonly language?: string;
  readonly imports?: readonly string[];
  readonly hasInlineTests?: boolean;
  readonly inlineTestsChanged?: boolean;
  readonly capabilityIds?: readonly string[];
  readonly patchExcerpt?: string;
}

export interface PrMetadataInput {
  readonly id?: string;
  readonly number?: number;
  readonly title: string;
  readonly author?: string;
  readonly baseRef: string;
  readonly headRef: string;
  readonly baseSha?: string;
  readonly headSha?: string;
  readonly mergeBaseSha?: string;
  readonly externalUrl?: string;
  readonly forgeProvider?: string;
  readonly state?: 'open' | 'merged' | 'closed' | 'draft';
  readonly createdAt?: string;
  readonly updatedAt?: string;
  readonly syntheticSample?: boolean;
}

export interface PullRequestInput {
  readonly metadata: PrMetadataInput;
  readonly files: readonly PrFileChangeInput[];
  readonly coverage?: PrCoverageArtifactInput;
  /** Optional count of secret-content or secret-path files withheld upstream before input construction (SEC-5). */
  readonly sec5ExcludedPathCount?: number;
  /** True when 1..2 secret paths were withheld upstream below minimum aggregation threshold 3 (RFC6-27 / RFC9-29). */
  readonly sec5ExcludedSuppressed?: boolean;
  /** Optional count of secret-matched metadata/patch fields already withheld upstream at ingest/CLI (`Claude R4 B1`, `Codex M1/M3`). */
  readonly sec5WithheldTextCount?: number;
  /** True when 1..2 secret-matched metadata/patch fields were withheld below RFC9-29 minimum aggregation threshold 3 (`Codex R5 M3`). */
  readonly sec5WithheldTextSuppressed?: boolean;
  /** Optional count of non-secret unscreenable blobs (binary images, >2 MiB oversize, budget overflow) excluded fail-closed (`RFC9-29`). */
  readonly unscreenedExcludedCount?: number;
  /** True when 1..2 unscreenable blobs were excluded below RFC9-29 minimum aggregation threshold 3 (`Codex M1`). */
  readonly unscreenedExcludedSuppressed?: boolean;
}

export interface PrExternalUrlRef {
  readonly url: string;
  readonly kind: 'external-forge-pr';
  readonly provider: string;
  readonly authoritative: false;
  readonly note: string;
}

export interface PrLensShading {
  readonly color: string;
  readonly band: string;
  readonly badge: string;
  readonly capKind:
    | 'none'
    | 'added-rise'
    | 'grown-cap'
    | 'shrunk-ghost'
    | 'deleted-ghost'
    | 'test-shield'
    | 'coverage-cap'
    | 'hotspot-risk'
    | 'blast-source';
  readonly capRatio: number;
  readonly epistemicLabel: EpistemicLabel;
  readonly unknownReason: UnknownReason | null;
}

export interface PrAddedBuildingPlacement {
  readonly fileId: string;
  readonly buildingId: string;
  readonly path: string;
  readonly label: string;
  readonly districtId: string;
  readonly districtLabel: string;
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly lineCount: number | null;
  readonly resourceKind: ResourceKind;
  readonly language: string;
  readonly mappingNote: string;
}

export interface PrExecutedCoverageResult {
  readonly status: PrExecutedCoverageStatus;
  readonly changedExecutableLines: number;
  readonly coveredChangedLines: number;
  readonly uncoveredChangedLines: number;
  readonly diffCoveragePct: number | null;
}

export interface PrCompiledFileEntry {
  readonly path: string;
  readonly previousPath: string | null;
  readonly fileId: string;
  readonly buildingId: string;
  readonly status: PrFileChangeStatus;
  readonly diffKind: PrDiffVisualKind;
  readonly resourceKind: ResourceKind;
  readonly language: string;
  readonly districtId: string;
  readonly districtLabel: string;
  readonly additions: number;
  readonly deletions: number;
  readonly netDelta: number;
  readonly addedLineCount: number;
  readonly baseLoc: number | null;
  readonly headLoc: number | null;
  readonly baseTestLinkage: TestLinkageKind;
  readonly staticTestDelta: PrStaticTestDeltaKind;
  readonly staticTestDeltaReason: string;
  readonly linkedPrTestPaths: readonly string[];
  readonly executedCoverage: PrExecutedCoverageResult;
  readonly blastRadiusCallerIds: readonly string[];
  readonly blastRadiusCallerPaths: readonly string[];
  readonly isAddedPreview: boolean;
  readonly addedPlacement: PrAddedBuildingPlacement | null;
  readonly lensShading: Readonly<Record<HomeLensId, PrLensShading>>;
  readonly epistemicLabel: EpistemicLabel;
  readonly unknownReason: UnknownReason | null;
  readonly patchExcerpt: string | null;
}

export interface PrTestLinkageArc {
  readonly fromPath: string;
  readonly fromBuildingId: string;
  readonly toPath: string;
  readonly toBuildingId: string;
  readonly kind: 'direct' | 'suite';
}

export interface PrBlastRadiusCaller {
  readonly buildingId: string;
  readonly fileId: string;
  readonly path: string;
  readonly districtId: string;
  readonly districtLabel: string;
  readonly importedPrPaths: readonly string[];
}

export interface PrDiffSummary {
  readonly totalChangedFiles: number;
  readonly addedFiles: number;
  readonly modifiedFiles: number;
  readonly deletedFiles: number;
  readonly renamedFiles: number;
  readonly changedCodeFiles: number;
  readonly changedTestFiles: number;
  readonly changedNonCodeFiles: number;
  readonly totalAdditions: number;
  readonly totalDeletions: number;
  readonly netDelta: number;
  readonly addedCodeLines: number;
  readonly addedTestLines: number;
  readonly testedDirectFiles: number;
  readonly testedSuiteFiles: number;
  readonly existingTestOnlyFiles: number;
  readonly untestedFiles: number;
  readonly staticTestedFilePct: number | null;
  readonly staticTestedAddedLines: number;
  readonly staticTestedLinePct: number | null;
  readonly coverageAttached: boolean;
  /** True strictly when attached executed coverage carries verified gate/CI provenance (`REQ-019`). */
  readonly coverageGateBacked: boolean;
  readonly coverageSourceLabel: string | null;
  readonly coverageEvidenceRef: string | null;
  readonly totalChangedExecutableLines: number;
  readonly totalCoveredChangedLines: number;
  readonly totalUncoveredChangedLines: number;
  readonly executedDiffCoveragePct: number | null;
  readonly impactedCallerCount: number;
  readonly impactedDistrictCount: number;
  /** True when the PR merge-base does not match the compiled base snapshot so target-branch callers are Unknown (`Codex D2 / M2`). */
  readonly blastRadiusUnknown: boolean;
  readonly touchedDistrictCount: number;
  readonly touchedDistrictIds: readonly string[];
  /** Disclosed count strictly when >= 3 (or 0); null when 1..2 to obey RFC6-27 / RFC9-29 minimum aggregation. */
  readonly sec5ExcludedPathCount: number | null;
  readonly sec5SuppressedBelowThreshold: boolean;
  /** Non-secret unscreenable blobs disclosed strictly when >= 3 (or 0); null when 1..2 to obey RFC9-29 (`Codex M1 / S3`). */
  readonly unscreenedExcludedCount: number | null;
  readonly unscreenedSuppressedBelowThreshold: boolean;
  /** Secret-matched metadata/patch withholdings disclosed strictly when >= 3 (or 0); null when 1..2 to obey RFC9-29 (`Codex R5 M3`). */
  readonly sec5WithheldTextCount: number | null;
  readonly sec5WithheldTextSuppressedBelowThreshold: boolean;
  readonly sec5DisclosureLabel: string;
}

export type PrTargetRevisionStatus = 'matched' | 'mismatch' | 'unspecified';

export type PrCoverageProvenanceState = 'gate-backed' | 'unverified-executed' | 'unknown' | 'not-applicable';

export interface PrTabularRow {
  readonly path: string;
  readonly districtLabel: string;
  readonly status: PrFileChangeStatus;
  readonly diffKind: PrDiffVisualKind;
  readonly resourceKind: ResourceKind;
  readonly additions: number;
  readonly deletions: number;
  readonly staticTestDelta: PrStaticTestDeltaKind;
  readonly linkedPrTestCount: number;
  readonly linkedPrTestPaths: readonly string[];
  readonly executedCoverageStatus: PrExecutedCoverageStatus;
  readonly coverageProvenance: PrCoverageProvenanceState;
  readonly diffCoveragePct: number | null;
  readonly changedExecutableLines: number;
  readonly coveredChangedLines: number;
  readonly blastRadiusCallerCount: number;
  readonly epistemicLabel: EpistemicLabel;
  readonly unknownReason: UnknownReason | null;
  /** Active Verification lens epistemic state for 1:1 3D↔tabular parity (`REQ-019`, `Codex D3`). */
  readonly verificationEpistemicLabel: EpistemicLabel;
  readonly verificationUnknownReason: UnknownReason | null;
}

export interface CompiledPullRequestDiff {
  readonly schemaVersion: typeof MAP_PR_DIFF_SCHEMA;
  readonly id: string;
  /** Closed RFC6-24 scenario context (never mints a fourth context; NG-9). */
  readonly scenarioContext: 'base';
  readonly altersTargetBranchTruth: false;
  readonly altersHomeCoordinates: false;
  readonly syntheticSample: boolean;
  readonly metadata: {
    readonly number: number | null;
    readonly title: string;
    readonly author: string;
    readonly baseRef: string;
    readonly headRef: string;
    readonly baseSha: string | null;
    readonly headSha: string | null;
    readonly mergeBaseSha: string | null;
    readonly state: 'open' | 'merged' | 'closed' | 'draft';
    readonly externalUrl: PrExternalUrlRef | null;
    readonly createdAt: string | null;
    readonly updatedAt: string | null;
  };
  readonly baseEvaluation: {
    readonly snapshotRevision: string;
    readonly asOfInstant: string;
    readonly projectId: string;
    readonly projectName: string;
    readonly targetRevisionStatus: PrTargetRevisionStatus;
    readonly targetRevisionNote: string | null;
  };
  readonly summary: PrDiffSummary;
  readonly files: readonly PrCompiledFileEntry[];
  readonly byBuildingId: Readonly<Record<string, PrCompiledFileEntry>>;
  readonly byFileId: Readonly<Record<string, PrCompiledFileEntry>>;
  readonly byPath: Readonly<Record<string, PrCompiledFileEntry>>;
  readonly addedBuildings: readonly PrAddedBuildingPlacement[];
  readonly deletedBuildings: readonly CityBuilding[];
  readonly testLinkageArcs: readonly PrTestLinkageArc[];
  readonly blastRadiusCallers: readonly PrBlastRadiusCaller[];
  readonly blastRadiusByBuildingId: Readonly<Record<string, PrBlastRadiusCaller>>;
  readonly tabularRows: readonly PrTabularRow[];
  readonly digest: string;
}

export interface CompilePullRequestOptions {
  readonly classifier?: DomainClassifierSpec | null;
  readonly minimumAggregationThreshold?: number;
  readonly targetRevisionStatus?: PrTargetRevisionStatus;
  readonly targetRevisionNote?: string | null;
}

const PARCEL_SIZE = 1.6;
const PARCEL_GAP = 0.45;
const COLLECTOR_GAP = 1.05;
const BLOCK_PARCELS = 2;
const DISTRICT_PAD = 1.25;
const UNKNOWN_STUB_HEIGHT = 1.15;

// Constant-chroma non-green PR Diff palette (RFC9-25 / RFC9-33).
// Green (#3a7d5c) is strictly reserved for executed coverage on the Verification lens!
const PR_COLORS = {
  added: '#36809e',
  modifiedGrown: '#c48a35',
  shrunk: '#bd6548',
  deleted: '#b84d5e',
  testFile: '#7b6aa1',
  civic: '#9c8055',
  unknown: '#6e747d',
  testedDirect: '#3b73a3',
  testedSuite: '#4f829c',
  existingOnly: '#c48836',
  hotspotHigh: '#bf5a46',
  hotspotLarge: '#c28d38',
  hotspotModerate: '#6973a6',
  hotspotSmall: '#387c94',
  verifyHighGreen: '#3a7d5c',
  verifyPartialAmber: '#c28d38',
  verifyUncoveredRed: '#bf5a46',
  blastSource: '#36809e',
  blastHub: '#bf5a46',
} as const;

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function shortLabel(path: string): string {
  const parts = path.split('/');
  return parts[parts.length - 1] ?? path;
}

function slugify(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, '-')
      .replace(/^-+|-+$/gu, '') || 'pr'
  );
}

function parcelOffset(index: number): number {
  const blockIndex = Math.floor(index / BLOCK_PARCELS);
  return index * (PARCEL_SIZE + PARCEL_GAP) + blockIndex * (COLLECTOR_GAP - PARCEL_GAP);
}

function gridExtent(count: number): number {
  if (count <= 0) return PARCEL_SIZE;
  return parcelOffset(count - 1) + PARCEL_SIZE;
}

function computeDistrictRows(district: CityDistrict): number {
  let rows = 1;
  while (round3(gridExtent(rows + 1) + DISTRICT_PAD * 2) <= district.depth + 0.001) {
    rows += 1;
  }
  return rows;
}

function rectsOverlap(
  ax: number,
  az: number,
  aw: number,
  ad: number,
  bx: number,
  bz: number,
  bw: number,
  bd: number,
): boolean {
  return ax + 0.08 < bx + bw && ax + aw - 0.08 > bx && az + 0.08 < bz + bd && az + ad - 0.08 > bz;
}

const NON_EXECUTABLE_TEST_PATH_EXT_RE = /\.(?:md|markdown|mdx|txt|rst|adoc|json|ya?ml|toml|ini|cfg|ttl|owl|rdf|jsonld|svg|png|jpe?g|gif|webp|pdf)$/iu;

function isTestPath(path: string, resourceKind?: ResourceKind): boolean {
  if (resourceKind === 'test') return true;
  if (resourceKind !== undefined && resourceKind !== 'code') return false;
  if (NON_EXECUTABLE_TEST_PATH_EXT_RE.test(path)) return false;
  if (
    /(?:^|\/)(?:tests?|__tests__|spec|specs|benches)\//iu.test(path) ||
    /\.(?:test|spec)\.[a-z0-9]+$/iu.test(path) ||
    /(?:^|\/)test_[^/]+\.py$/iu.test(path) ||
    /_test\.(?:go|py|rs|ts|js)$/iu.test(path)
  ) {
    return true;
  }
  return false;
}

/**
 * Single canonical PR file resource-kind classifier shared by `pr-diff.ts` AND `pr-observer.ts`
 * (`agy R5 E-2 / S-1`, `Codex R5 E4`).
 * Honors explicit validated kinds first, then existing base-snapshot kind, then `classifyObservedFileRole`
 * (keeping `'spec'`, `'doc'`, `'ontology'`, `'vault'`, `'config'` intact so `openspec/specs/<cap>/spec.md`
 * and `docs/specs/design.md` NEVER misclassify as `'test'`), applying `isTestPath` strictly to code files!
 */
export function classifyPrFileResourceKind(
  normPath: string,
  explicitKind?: ResourceKind,
  existingKind?: ResourceKind,
): ResourceKind {
  if (explicitKind !== undefined && CLOSED_RESOURCE_KINDS.has(explicitKind)) {
    return explicitKind;
  }
  if (existingKind !== undefined && CLOSED_RESOURCE_KINDS.has(existingKind)) {
    return existingKind;
  }
  const observed = classifyObservedFileRole(normPath);
  if (observed !== null && observed !== 'code') {
    return observed;
  }
  return isTestPath(normPath, 'code') ? 'test' : 'code';
}

function normalizeCoveragePath(rawPath: string): string {
  let clean = rawPath.trim().replace(/\\/gu, '/');
  clean = clean.replace(/^\.\//u, '');
  // Strip common absolute workspace prefixes if the path contains src/, packages/, apps/, core/, or lib/
  if (clean.startsWith('/')) {
    const marker = /\/((?:packages|apps|core|crates|src|lib|tests)\/.+)$/u.exec(clean);
    if (marker?.[1]) clean = marker[1];
    else clean = clean.replace(/^\/+/u, '');
  }
  return clean;
}

function extractFileStem(path: string): string {
  const base = (path.split('/').pop() ?? '').toLowerCase();
  return base
    .replace(/\.(?:test|spec)\.[a-z0-9]+$/iu, '')
    .replace(/_test\.[a-z0-9]+$/iu, '')
    .replace(/^test_/u, '')
    .replace(/\.[a-z0-9]+$/iu, '');
}

/**
 * Pure deterministic LCOV parser (`SF:`, `DA:<line>,<hits>`, `end_of_record`).
 * Ignores malformed lines safely without throwing on trailing comments or BRDA/FNDA lines.
 */
export function parseLcovCoverage(rawLcov: string): Readonly<Record<string, PrFileCoverageRecord>> {
  const byPath = new Map<string, Map<number, number>>();
  let currentPath: string | null = null;
  let currentMap: Map<number, number> | null = null;

  const lines = rawLcov.split(/\r?\n/u);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('SF:')) {
      const sf = normalizeCoveragePath(line.slice(3));
      if (sf && !isSecretExcludedPath(sf)) {
        currentPath = sf;
        currentMap = byPath.get(sf) ?? new Map<number, number>();
        byPath.set(sf, currentMap);
      } else {
        currentPath = null;
        currentMap = null;
      }
      continue;
    }
    if (line === 'end_of_record') {
      currentPath = null;
      currentMap = null;
      continue;
    }
    if (line.startsWith('DA:') && currentPath && currentMap) {
      const body = line.slice(3);
      const parts = body.split(',');
      if (parts.length < 2) continue;
      const lineNum = Number.parseInt(parts[0]!.trim(), 10);
      const hits = Number.parseInt(parts[1]!.trim(), 10);
      if (!Number.isInteger(lineNum) || lineNum < 1 || !Number.isFinite(hits)) continue;
      const prev = currentMap.get(lineNum) ?? 0;
      currentMap.set(lineNum, Math.max(prev, hits));
    }
  }

  const result: Record<string, PrFileCoverageRecord> = {};
  for (const [path, lineHits] of [...byPath.entries()].sort((a, b) => cmp(a[0], b[0]))) {
    const covered: number[] = [];
    const uncovered: number[] = [];
    for (const [ln, hits] of [...lineHits.entries()].sort((a, b) => a[0] - b[0])) {
      if (hits > 0) covered.push(ln);
      else uncovered.push(ln);
    }
    result[path] = { coveredLines: covered, uncoveredLines: uncovered };
  }
  return result;
}

const GIT_UTF8_DECODER = new TextDecoder('utf-8', { fatal: false });

/**
 * Decodes Git C-quoted pathnames (e.g. `"caf\303\251.ts"`, `"a\"b.ts"`) back to exact UTF-8 repo paths
 * (`Codex E7`). Browser-pure and shared by `parseUnifiedDiffAddedLines` and `pr-observer.ts`.
 */
export function unquoteGitPath(raw: string): string {
  const trimmed = raw.trim();
  if (!(trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2)) {
    return trimmed;
  }
  const inner = trimmed.slice(1, -1);
  const bytes: number[] = [];
  const pushUtf8 = (ch: string) => {
    const enc = new TextEncoder().encode(ch);
    for (let k = 0; k < enc.length; k += 1) bytes.push(enc[k]!);
  };
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i]!;
    if (ch !== '\\' || i + 1 >= inner.length) {
      pushUtf8(ch);
      continue;
    }
    const next = inner[i + 1]!;
    if (next >= '0' && next <= '7') {
      let oct = next;
      if (i + 2 < inner.length && inner[i + 2]! >= '0' && inner[i + 2]! <= '7') {
        oct += inner[i + 2]!;
        if (i + 3 < inner.length && inner[i + 3]! >= '0' && inner[i + 3]! <= '7') {
          oct += inner[i + 3]!;
        }
      }
      bytes.push(Number.parseInt(oct, 8) & 0xff);
      i += oct.length;
      continue;
    }
    const escMap: Record<string, number> = {
      '\\': 0x5c,
      '"': 0x22,
      a: 0x07,
      b: 0x08,
      f: 0x0c,
      n: 0x0a,
      r: 0x0d,
      t: 0x09,
      v: 0x0b,
    };
    if (next in escMap) {
      bytes.push(escMap[next]!);
    } else {
      pushUtf8(next);
    }
    i += 1;
  }
  return GIT_UTF8_DECODER.decode(new Uint8Array(bytes));
}

/**
 * Pure deterministic parser for `git diff -U0` (or contextual unified diff) output extracting exact
 * added/modified target-file line numbers per path (zero execution, SEC-5 path screened).
 * Tracks hunk line counters so an added source line starting with `++` (rendered as `+++ ...`) inside
 * a hunk body is NEVER misread as a new file header (`Codex E6`).
 */
export function parseUnifiedDiffAddedLines(diffText: string): Readonly<Record<string, readonly number[]>> {
  const byPath = new Map<string, Set<number>>();
  let currentPath: string | null = null;
  let hunkOldLeft = 0;
  let hunkNewLeft = 0;

  for (const line of diffText.split(/\r?\n/u)) {
    if (hunkOldLeft > 0 || hunkNewLeft > 0) {
      if (line.startsWith('\\ ')) continue;
      if (line.startsWith('+')) {
        hunkNewLeft = Math.max(0, hunkNewLeft - 1);
        continue;
      }
      if (line.startsWith('-')) {
        hunkOldLeft = Math.max(0, hunkOldLeft - 1);
        continue;
      }
      if (line.startsWith(' ')) {
        hunkOldLeft = Math.max(0, hunkOldLeft - 1);
        hunkNewLeft = Math.max(0, hunkNewLeft - 1);
        continue;
      }
      // Unexpected non-hunk boundary line (e.g. truncated diff) resets hunk state safely.
      hunkOldLeft = 0;
      hunkNewLeft = 0;
    }

    if (line.startsWith('diff --git ')) {
      currentPath = null;
      continue;
    }
    if (line.startsWith('+++ ')) {
      const raw = line.slice(4).trim();
      if (raw === '/dev/null') {
        currentPath = null;
        continue;
      }
      const unquoted = unquoteGitPath(raw);
      const cleaned = normalizeRepoPath(unquoted.replace(/^b\//u, ''));
      if (cleaned && !isSecretExcludedPath(cleaned)) {
        currentPath = cleaned;
        if (!byPath.has(cleaned)) byPath.set(cleaned, new Set<number>());
      } else {
        currentPath = null;
      }
      continue;
    }
    if (line.startsWith('@@ ') && currentPath) {
      const m = /^@@\s+-(\d+)(?:,(\d+))?\s+\+(\d+)(?:,(\d+))?\s+@@/u.exec(line);
      if (!m) continue;
      const oldCount = m[2] !== undefined ? Number.parseInt(m[2], 10) : 1;
      const start = Number.parseInt(m[3]!, 10);
      const count = m[4] !== undefined ? Number.parseInt(m[4], 10) : 1;
      hunkOldLeft = Number.isInteger(oldCount) && oldCount > 0 ? oldCount : 0;
      hunkNewLeft = Number.isInteger(count) && count > 0 ? count : 0;
      if (!Number.isInteger(start) || !Number.isInteger(count) || count <= 0) continue;
      const set = byPath.get(currentPath)!;
      for (let ln = start; ln < start + count; ln += 1) {
        set.add(ln);
      }
    }
  }

  const out: Record<string, readonly number[]> = {};
  for (const [path, set] of [...byPath.entries()].sort((a, b) => cmp(a[0], b[0]))) {
    out[path] = [...set].sort((a, b) => a - b);
  }
  return out;
}

const CLOSED_FORGE_PROVIDERS = new Set(['github', 'gitlab', 'gitea', 'forgejo', 'bitbucket', 'external-forge']);
const CLOSED_PR_FILE_STATUSES = new Set<PrFileChangeStatus>(['added', 'modified', 'deleted', 'renamed']);
const CLOSED_RESOURCE_KINDS = new Set<ResourceKind>(RESOURCE_KINDS);

/**
 * Strict hex-SHA prefix comparison (`Codex M2 / E8`): requires BOTH revisions to be valid
 * `>= 7`-character hexadecimal strings and agree across their ENTIRE common length (never
 * truncating to 7 chars so `2c6711f2a7b8` and `2c6711ff...` never falsely match!).
 */
export function revisionsMatchStrict(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = typeof a === 'string' ? a.trim().toLowerCase() : '';
  const nb = typeof b === 'string' ? b.trim().toLowerCase() : '';
  if (!/^[0-9a-f]{7,64}$/u.test(na) || !/^[0-9a-f]{7,64}$/u.test(nb)) return false;
  const minLen = Math.min(na.length, nb.length);
  return na.slice(0, minLen) === nb.slice(0, minLen);
}

function normalizeExternalForgeUrl(
  rawUrl?: string,
  provider?: string,
  onWithheld?: () => void,
): PrExternalUrlRef | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  const trimmed = rawUrl.trim();
  const screened = screenTextFailClosed(trimmed);
  if (!screened.ok) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (parsed.username || parsed.password) return null;
  const rawProv = typeof provider === 'string' ? provider.trim().toLowerCase() : '';
  let resolvedProvider: string | null = null;
  if (rawProv) {
    if (CLOSED_FORGE_PROVIDERS.has(rawProv)) {
      resolvedProvider = rawProv;
    } else if (!screenTextFailClosed(provider!).ok) {
      onWithheld?.();
    }
  }
  const inferredProvider =
    resolvedProvider ||
    (parsed.hostname.includes('github')
      ? 'github'
      : parsed.hostname.includes('gitlab')
        ? 'gitlab'
        : parsed.hostname.includes('gitea') || parsed.hostname.includes('forgejo')
          ? 'forgejo'
          : parsed.hostname.includes('bitbucket')
            ? 'bitbucket'
            : 'external-forge');
  return {
    url: parsed.toString(),
    kind: 'external-forge-pr',
    provider: inferredProvider,
    authoritative: false,
    note: 'External forge PR link (non-authoritative; unreachability never falsifies the internal diff graph).',
  };
}

function resolveCoverageMap(
  coverage?: PrCoverageArtifactInput,
  expectedHeadSha?: string | null,
  isSyntheticSample = false,
): {
  readonly attached: boolean;
  readonly gateBacked: boolean;
  readonly byPath: Readonly<Record<string, PrFileCoverageRecord>>;
  readonly sourceLabel: string | null;
  readonly evidenceRef: string | null;
  readonly withheldCount: number;
} {
  if (!coverage) {
    return { attached: false, gateBacked: false, byPath: {}, sourceLabel: null, evidenceRef: null, withheldCount: 0 };
  }
  let withheldCount = 0;
  let sourceLabel: string | null = null;
  if (coverage.sourceLabel) {
    const s = screenTextFailClosed(coverage.sourceLabel);
    if (s.ok) sourceLabel = s.text;
    else {
      sourceLabel = SEC5_WITHHELD_PLACEHOLDER;
      withheldCount += 1;
    }
  } else {
    sourceLabel = coverage.format === 'lcov' ? 'Executed LCOV line-coverage artifact' : 'Executed JSON line-coverage artifact';
  }
  let evidenceRef: string | null = null;
  let evidenceRefClean = false;
  if (coverage.evidenceRef && coverage.evidenceRef.trim()) {
    const trimmedRef = coverage.evidenceRef.trim();
    if (trimmedRef === SEC5_WITHHELD_PLACEHOLDER) {
      // Never promote a persisted SEC-5 withholding placeholder into verified gate provenance (`Codex D1`)!
      evidenceRef = SEC5_WITHHELD_PLACEHOLDER;
      evidenceRefClean = false;
    } else {
      const s = screenTextFailClosed(trimmedRef);
      if (s.ok) {
        evidenceRef = s.text;
        evidenceRefClean = s.text.length >= 3;
      } else {
        evidenceRef = SEC5_WITHHELD_PLACEHOLDER;
        withheldCount += 1;
      }
    }
  }
  // REQ-orrery-map-surface-019 / RFC9-33 (`Claude ASR-R3 B4`, `Codex D1`, `Codex E8`, `agy R3-5`):
  // Verification green (`#3a7d5c`) requires ALL of:
  //   1. Non-synthetic PR (synthetic demos stay non-green),
  //   2. Explicit closed `gateVerified === true` provenance (display text alone NEVER turns green),
  //   3. Clean, unwithheld `evidenceRef`,
  //   4. Independently valid `>= 7`-hex-char `expectedHeadSha` AND `boundRevision` agreeing across their
  //      entire common length (`revisionsMatchStrict` — missing or 1-char revisions never grant gate provenance!).
  const revisionMatches = revisionsMatchStrict(expectedHeadSha, coverage.boundRevision);
  const gateBacked = !isSyntheticSample && coverage.gateVerified === true && evidenceRefClean && revisionMatches;
  if (coverage.format === 'lcov' && typeof coverage.rawLcov === 'string') {
    const parsed = parseLcovCoverage(coverage.rawLcov);
    return { attached: true, gateBacked, byPath: parsed, sourceLabel, evidenceRef, withheldCount };
  }
  const normalized: Record<string, PrFileCoverageRecord> = {};
  if (coverage.files) {
    for (const [rawPath, rec] of Object.entries(coverage.files)) {
      const norm = normalizeCoveragePath(rawPath);
      if (!norm || isSecretExcludedPath(norm)) continue;
      normalized[norm] = {
        coveredLines: [...new Set((rec.coveredLines ?? []).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b),
        uncoveredLines: [...new Set((rec.uncoveredLines ?? []).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b),
      };
    }
  }
  return { attached: true, gateBacked, byPath: normalized, sourceLabel, evidenceRef, withheldCount };
}

function lookupFileCoverage(
  byPath: Readonly<Record<string, PrFileCoverageRecord>>,
  repoPath: string,
  allCandidateRepoPaths: readonly string[],
): PrFileCoverageRecord | null {
  if (Object.prototype.hasOwnProperty.call(byPath, repoPath)) return byPath[repoPath]!;
  // Deterministic suffix match when LCOV has a leading prefix — ONLY if BOTH:
  // (a) exactly one LCOV record matches `repoPath`, AND
  // (b) that LCOV record does NOT also match another repository file (prevents duplicate-basename false credit, Codex E8!).
  const suffix = `/${repoPath}`;
  const matchedEntries: Array<[string, PrFileCoverageRecord]> = [];
  for (const [k, v] of Object.entries(byPath)) {
    if (k === repoPath || k.endsWith(suffix) || repoPath.endsWith(`/${k}`)) {
      matchedEntries.push([k, v]);
    }
  }
  if (matchedEntries.length !== 1) return null;
  const [matchedKey, matchedRec] = matchedEntries[0]!;
  if (matchedKey !== repoPath) {
    const keySuffix = `/${matchedKey}`;
    let matchingRepoPaths = 0;
    for (const rp of allCandidateRepoPaths) {
      if (rp === matchedKey || rp.endsWith(keySuffix) || matchedKey.endsWith(`/${rp}`)) {
        matchingRepoPaths += 1;
        if (matchingRepoPaths > 1) return null;
      }
    }
  }
  return matchedRec;
}

function computeFileExecutedCoverage(
  coverageAttached: boolean,
  coverageMap: Readonly<Record<string, PrFileCoverageRecord>>,
  filePath: string,
  addedLines: readonly number[],
  status: PrFileChangeStatus,
  resourceKind: ResourceKind,
  allCandidateRepoPaths: readonly string[],
): PrExecutedCoverageResult {
  if (!coverageAttached || resourceKind !== 'code' || status === 'deleted') {
    return {
      status: 'unknown',
      changedExecutableLines: 0,
      coveredChangedLines: 0,
      uncoveredChangedLines: 0,
      diffCoveragePct: null,
    };
  }
  const rec = lookupFileCoverage(coverageMap, filePath, allCandidateRepoPaths);
  if (!rec) {
    return {
      status: 'unknown',
      changedExecutableLines: 0,
      coveredChangedLines: 0,
      uncoveredChangedLines: 0,
      diffCoveragePct: null,
    };
  }
  const covSet = new Set(rec.coveredLines);
  const uncovSet = new Set(rec.uncoveredLines);

  let covered = 0;
  let uncovered = 0;

  if (addedLines.length > 0) {
    for (const ln of addedLines) {
      if (covSet.has(ln)) covered += 1;
      else if (uncovSet.has(ln)) uncovered += 1;
    }
  } else if (status === 'added') {
    // Whole newly-added file is new code.
    covered = covSet.size;
    uncovered = uncovSet.size;
  } else {
    // No added line numbers supplied on a modified file -> intersect conservatively only if lines are known;
    // avoid fabricating diff coverage from whole-file totals when hunk line ranges are absent!
    return {
      status: 'unknown',
      changedExecutableLines: 0,
      coveredChangedLines: 0,
      uncoveredChangedLines: 0,
      diffCoveragePct: null,
    };
  }

  const executable = covered + uncovered;
  if (executable === 0) {
    return {
      status: 'no-executable-lines',
      changedExecutableLines: 0,
      coveredChangedLines: 0,
      uncoveredChangedLines: 0,
      diffCoveragePct: null,
    };
  }
  const pct = round1((covered / executable) * 100);
  // Compare exact unrounded counts (`covered / executable >= 0.80`) so 803/1004 (79.98%) is NEVER promoted to >= 80% green (Codex D1)!
  const covStatus: PrExecutedCoverageStatus =
    covered === 0 ? 'uncovered' : covered * 100 >= 80 * executable ? 'covered-high' : 'covered-partial';
  return {
    status: covStatus,
    changedExecutableLines: executable,
    coveredChangedLines: covered,
    uncoveredChangedLines: uncovered,
    diffCoveragePct: pct,
  };
}

function buildLensShading(args: {
  readonly diffKind: PrDiffVisualKind;
  readonly resourceKind: ResourceKind;
  readonly additions: number;
  readonly deletions: number;
  readonly baseBuilding: CityBuilding | null;
  readonly staticTestDelta: PrStaticTestDeltaKind;
  readonly executedCoverage: PrExecutedCoverageResult;
  readonly coverageGateBacked: boolean;
  readonly blastRadiusCount: number;
  readonly blastRadiusUnknown?: boolean;
}): Readonly<Record<HomeLensId, PrLensShading>> {
  const {
    diffKind,
    resourceKind,
    additions,
    deletions,
    baseBuilding,
    staticTestDelta,
    executedCoverage,
    coverageGateBacked,
    blastRadiusCount,
    blastRadiusUnknown = false,
  } = args;

  const isCivic = resourceKind === 'doc' || resourceKind === 'spec' || resourceKind === 'ontology' || resourceKind === 'vault';
  const isTest = resourceKind === 'test';
  const totalChurn = additions + deletions;
  const baseLoc = baseBuilding?.lineCount ?? 0;
  const deltaRatio =
    diffKind === 'added'
      ? 1
      : diffKind === 'deleted'
        ? 1
        : Math.min(1, Math.max(0.16, totalChurn / Math.max(25, baseLoc + additions)));

  // 1. Architecture lens: diff status + test/civic distinction
  const archShading: PrLensShading =
    diffKind === 'deleted'
      ? {
          color: PR_COLORS.deleted,
          band: 'PR Deleted (Ghost)',
          badge: `DEL -${deletions}`,
          capKind: 'deleted-ghost',
          capRatio: 1,
          epistemicLabel: 'observed',
          unknownReason: null,
        }
      : isTest
        ? {
            color: PR_COLORS.testFile,
            band: diffKind === 'added' ? 'PR Added Test File' : 'PR Updated Test File',
            badge: `TEST +${additions}/-${deletions}`,
            capKind: diffKind === 'added' ? 'added-rise' : 'grown-cap',
            capRatio: deltaRatio,
            epistemicLabel: 'observed',
            unknownReason: null,
          }
        : isCivic
          ? {
              color: PR_COLORS.civic,
              band: diffKind === 'added' ? 'PR Added Doc/Spec' : 'PR Updated Doc/Spec',
              badge: `DOC +${additions}/-${deletions}`,
              capKind: diffKind === 'added' ? 'added-rise' : 'grown-cap',
              capRatio: deltaRatio,
              epistemicLabel: 'observed',
              unknownReason: null,
            }
          : diffKind === 'added'
            ? {
                color: PR_COLORS.added,
                band: 'PR Added Module',
                badge: `NEW +${additions}`,
                capKind: 'added-rise',
                capRatio: 1,
                epistemicLabel: 'observed',
                unknownReason: null,
              }
            : diffKind === 'shrunk'
              ? {
                  color: PR_COLORS.shrunk,
                  band: 'PR Shrunk Module',
                  badge: `-${deletions - additions}`,
                  capKind: 'shrunk-ghost',
                  capRatio: deltaRatio,
                  epistemicLabel: 'observed',
                  unknownReason: null,
                }
              : {
                  color: PR_COLORS.modifiedGrown,
                  band: diffKind === 'grew' ? 'PR Grown Module' : 'PR Modified Module',
                  badge: `+${additions}/-${deletions}`,
                  capKind: 'grown-cap',
                  capRatio: deltaRatio,
                  epistemicLabel: 'observed',
                  unknownReason: null,
                };

  // 2. Hotspots / LOC lens: PR delta magnitude × base churn/size risk
  const baseCommits = baseBuilding?.commitCount ?? 0;
  const isHighRiskHotspot =
    resourceKind === 'code' &&
    diffKind !== 'added' &&
    (baseCommits >= 10 || baseLoc >= 400 || totalChurn >= 150);
  const locShading: PrLensShading =
    diffKind === 'deleted'
      ? {
          color: PR_COLORS.deleted,
          band: 'PR Deleted',
          badge: `DEL -${deletions}`,
          capKind: 'deleted-ghost',
          capRatio: 1,
          epistemicLabel: 'observed',
          unknownReason: null,
        }
      : isCivic
        ? {
            color: PR_COLORS.civic,
            band: 'Docs / Specs Delta',
            badge: `+${additions}/-${deletions}`,
            capKind: 'none',
            capRatio: deltaRatio,
            epistemicLabel: 'observed',
            unknownReason: null,
          }
        : isHighRiskHotspot
          ? {
              color: PR_COLORS.hotspotHigh,
              band: 'PR Hotspot Touch (High Churn / Large)',
              badge: `HOTSPOT +${additions}/-${deletions}`,
              capKind: 'hotspot-risk',
              capRatio: deltaRatio,
              epistemicLabel: 'observed',
              unknownReason: null,
            }
          : totalChurn >= 80
            ? {
                color: PR_COLORS.hotspotLarge,
                band: 'PR Large Delta (80+ lines)',
                badge: `+${additions}/-${deletions}`,
                capKind: 'grown-cap',
                capRatio: deltaRatio,
                epistemicLabel: 'observed',
                unknownReason: null,
              }
            : totalChurn >= 25
              ? {
                  color: PR_COLORS.hotspotModerate,
                  band: 'PR Moderate Delta (25–79 lines)',
                  badge: `+${additions}/-${deletions}`,
                  capKind: 'grown-cap',
                  capRatio: deltaRatio,
                  epistemicLabel: 'observed',
                  unknownReason: null,
                }
              : {
                  color: PR_COLORS.hotspotSmall,
                  band: 'PR Small Delta (<25 lines)',
                  badge: `+${additions}/-${deletions}`,
                  capKind: 'none',
                  capRatio: deltaRatio,
                  epistemicLabel: 'observed',
                  unknownReason: null,
                };

  // 3. Maturity lens: Static PR Test Delta (strictly non-green per RFC9-33!)
  let maturityShading: PrLensShading;
  if (diffKind === 'deleted') {
    maturityShading = {
      color: PR_COLORS.deleted,
      band: 'PR Deleted',
      badge: `DEL`,
      capKind: 'deleted-ghost',
      capRatio: 1,
      epistemicLabel: 'observed',
      unknownReason: null,
    };
  } else if (staticTestDelta === 'tested-in-pr-direct') {
    maturityShading = {
      color: PR_COLORS.testedDirect,
      band: 'Tested in PR (Direct / Inline)',
      badge: 'PR TESTED (DIRECT)',
      capKind: 'test-shield',
      capRatio: deltaRatio,
      epistemicLabel: 'observed',
      unknownReason: null,
    };
  } else if (staticTestDelta === 'tested-in-pr-suite') {
    maturityShading = {
      color: PR_COLORS.testedSuite,
      band: 'Tested in PR (Crate / Suite)',
      badge: 'PR TESTED (SUITE)',
      capKind: 'test-shield',
      capRatio: deltaRatio,
      epistemicLabel: 'observed',
      unknownReason: null,
    };
  } else if (staticTestDelta === 'existing-test-only') {
    maturityShading = {
      color: PR_COLORS.existingOnly,
      band: 'Pre-existing Test Only (No PR Test Delta)',
      badge: 'NO TEST DELTA',
      capKind: 'hotspot-risk',
      capRatio: deltaRatio,
      epistemicLabel: 'observed',
      unknownReason: null,
    };
  } else if (staticTestDelta === 'test-file-delta') {
    maturityShading = {
      color: PR_COLORS.testFile,
      band: 'PR Test File Delta',
      badge: `TEST +${additions}`,
      capKind: 'test-shield',
      capRatio: 1,
      epistemicLabel: 'observed',
      unknownReason: null,
    };
  } else if (staticTestDelta === 'non-code') {
    maturityShading = {
      color: PR_COLORS.civic,
      band: 'Docs / Specs / Config',
      badge: 'NON-CODE',
      capKind: 'none',
      capRatio: 0,
      epistemicLabel: 'observed',
      unknownReason: null,
    };
  } else {
    maturityShading = {
      color: PR_COLORS.unknown,
      band: 'Untested / Linkage Absent (Unknown)',
      badge: 'UNTESTED ?',
      capKind: 'none',
      capRatio: deltaRatio,
      epistemicLabel: 'unknown',
      unknownReason: 'missing-evidence',
    };
  }

  // 4. Verification lens: Executed PR Diff-Line Coverage (LCOV/JSON).
  // Gate-backed green (#3a7d5c) ONLY when executed diff-line coverage >= 80%; Unknown when absent!
  let verificationShading: PrLensShading;
  if (diffKind === 'deleted') {
    verificationShading = {
      color: PR_COLORS.deleted,
      band: 'PR Deleted',
      badge: 'DEL',
      capKind: 'deleted-ghost',
      capRatio: 1,
      epistemicLabel: 'observed',
      unknownReason: null,
    };
  } else if (isCivic) {
    verificationShading = {
      color: PR_COLORS.civic,
      band: 'Docs / Specs / Vaults',
      badge: 'NON-CODE',
      capKind: 'none',
      capRatio: 0,
      epistemicLabel: 'observed',
      unknownReason: null,
    };
  } else if (isTest) {
    verificationShading = {
      color: PR_COLORS.testFile,
      band: 'PR Test File',
      badge: `TEST +${additions}`,
      capKind: 'test-shield',
      capRatio: 1,
      epistemicLabel: 'observed',
      unknownReason: null,
    };
  } else if (executedCoverage.status === 'covered-high') {
    verificationShading = coverageGateBacked
      ? {
          color: PR_COLORS.verifyHighGreen,
          band: 'Gate-Backed Executed Diff Coverage >= 80%',
          badge: `COV ${executedCoverage.diffCoveragePct}%`,
          capKind: 'coverage-cap',
          capRatio: (executedCoverage.diffCoveragePct ?? 100) / 100,
          epistemicLabel: 'observed',
          unknownReason: null,
        }
      : {
          color: PR_COLORS.verifyPartialAmber,
          band: 'Executed Diff Coverage >= 80% (No Gate Provenance — Non-Green)',
          badge: `COV ${executedCoverage.diffCoveragePct}% (UNVERIFIED)`,
          capKind: 'coverage-cap',
          capRatio: (executedCoverage.diffCoveragePct ?? 100) / 100,
          epistemicLabel: 'inferred',
          unknownReason: null,
        };
  } else if (executedCoverage.status === 'covered-partial') {
    verificationShading = {
      color: PR_COLORS.verifyPartialAmber,
      band: coverageGateBacked
        ? 'Gate-Backed Executed Diff Coverage 1–79%'
        : 'Executed Diff Coverage 1–79% (Unverified)',
      badge: `COV ${executedCoverage.diffCoveragePct}%`,
      capKind: 'coverage-cap',
      capRatio: Math.max(0.15, (executedCoverage.diffCoveragePct ?? 50) / 100),
      epistemicLabel: coverageGateBacked ? 'observed' : 'inferred',
      unknownReason: null,
    };
  } else if (executedCoverage.status === 'uncovered') {
    verificationShading = {
      color: PR_COLORS.verifyUncoveredRed,
      band: coverageGateBacked
        ? 'Gate-Backed Executed Diff Coverage 0% (Uncovered)'
        : 'Executed Diff Coverage 0% (Unverified)',
      badge: 'COV 0%',
      capKind: 'hotspot-risk',
      capRatio: 0.25,
      epistemicLabel: coverageGateBacked ? 'observed' : 'inferred',
      unknownReason: null,
    };
  } else if (executedCoverage.status === 'no-executable-lines') {
    verificationShading = {
      color: PR_COLORS.civic,
      band: 'No Executable Diff Lines',
      badge: 'NO EXEC LINES',
      capKind: 'none',
      capRatio: 0,
      epistemicLabel: 'observed',
      unknownReason: null,
    };
  } else {
    verificationShading = {
      color: PR_COLORS.unknown,
      band: 'Diff Coverage Evidence Absent (Unknown)',
      badge: 'NO COV ?',
      capKind: 'none',
      capRatio: deltaRatio,
      epistemicLabel: 'unknown',
      unknownReason: 'missing-evidence',
    };
  }

  // 5. Coupling lens: PR Blast Radius (highlights PR files with downstream callers in the city,
  // or degrades honestly to Unknown when target merge-base revision mismatches active snapshot; Codex D2)
  const couplingShading: PrLensShading =
    blastRadiusUnknown
      ? {
          color: PR_COLORS.unknown,
          band: 'Target-Branch Blast Radius Unknown (Base Revision Mismatch)',
          badge: 'BASE MISMATCH ?',
          capKind: 'none',
          capRatio: 0.25,
          epistemicLabel: 'unknown',
          unknownReason: 'missing-evidence',
        }
      : diffKind === 'deleted'
        ? {
            color: PR_COLORS.deleted,
            band: 'PR Deleted (Check Callers)',
            badge: blastRadiusCount > 0 ? `DEL · ${blastRadiusCount} CALLERS` : 'DEL',
            capKind: 'deleted-ghost',
            capRatio: 1,
            epistemicLabel: 'observed',
            unknownReason: null,
          }
        : blastRadiusCount >= 3
          ? {
              color: PR_COLORS.blastHub,
              band: 'PR High Blast-Radius Module (3+ Callers)',
              badge: `BLAST ×${blastRadiusCount}`,
              capKind: 'blast-source',
              capRatio: Math.min(1, 0.35 + blastRadiusCount * 0.12),
              epistemicLabel: 'observed',
              unknownReason: null,
            }
          : blastRadiusCount > 0
            ? {
                color: PR_COLORS.modifiedGrown,
                band: 'PR Module with Downstream Callers',
                badge: `BLAST ×${blastRadiusCount}`,
                capKind: 'blast-source',
                capRatio: 0.35,
                epistemicLabel: 'observed',
                unknownReason: null,
              }
            : {
                color: PR_COLORS.blastSource,
                band: 'PR Isolated Leaf (0 Downstream Callers)',
                badge: '0 CALLERS',
                capKind: 'none',
                capRatio: 0.2,
                epistemicLabel: 'observed',
                unknownReason: null,
              };

  return {
    architecture: archShading,
    loc: locShading,
    maturity: maturityShading,
    verification: verificationShading,
    coupling: couplingShading,
  };
}

function matchClassifierRule(
  classifier: DomainClassifierSpec,
  file: { readonly path: string; readonly language: string; readonly crateOrGroup: string },
): { readonly ruleId: string; readonly capabilityIds: readonly string[] } | null {
  for (const rule of classifier.rules) {
    if (rule.language && rule.language.toLowerCase() !== file.language.toLowerCase()) continue;
    if (rule.crateOrGroup && rule.crateOrGroup !== file.crateOrGroup) continue;
    if (rule.pathPrefix && !file.path.startsWith(rule.pathPrefix)) continue;
    if (rule.pathGlob && !matchPathGlob(file.path, rule.pathGlob)) continue;
    if (rule.pathRegex) {
      try {
        if (!new RegExp(rule.pathRegex, 'u').test(file.path)) continue;
      } catch {
        continue;
      }
    }
    return { ruleId: rule.id, capabilityIds: rule.capabilityIds };
  }
  return null;
}

function safeNormPath(raw: string): string {
  return normalizeRepoPath(raw) ?? '';
}

/**
 * Pure deterministic compiler for a Pull Request against a pinned base snapshot & projection.
 * - Never mutates `baseSnapshot` or `baseProjection` (`VIS-6`).
 * - Screens all metadata, paths, and excerpts fail-closed (`SEC-5`).
 * - Places added PR files deterministically inside matched capability districts or Unmapped district.
 * - Computes layered Static Test Delta + optional Executed LCOV/JSON Diff-Line Coverage + Coupling Blast Radius.
 */
export function compilePullRequestDiff(
  baseSnapshot: OrrerySnapshot,
  baseProjection: CityProjection,
  prInput: PullRequestInput,
  options?: CompilePullRequestOptions,
): CompiledPullRequestDiff {
  const minThreshold = Math.max(
    3,
    options?.minimumAggregationThreshold ?? baseSnapshot.secretExclusions?.minimumAggregationThreshold ?? 3,
  );
  let sec5WithheldTextCount = 0;
  let sec5ExcludedPathCount = 0;

  const screenOrWithhold = (raw: string | undefined, fallback: string): string => {
    const val = (raw ?? '').trim();
    if (!val) return fallback;
    const res = screenTextFailClosed(val);
    if (res.ok) return res.text;
    sec5WithheldTextCount += 1;
    return SEC5_WITHHELD_PLACEHOLDER;
  };

  const title = screenOrWithhold(prInput.metadata.title, 'Pull Request');
  const author = screenOrWithhold(prInput.metadata.author, 'unknown');
  const baseRef = screenOrWithhold(prInput.metadata.baseRef, 'main');
  const headRef = screenOrWithhold(prInput.metadata.headRef, 'HEAD');
  const baseSha = prInput.metadata.baseSha ? screenOrWithhold(prInput.metadata.baseSha, '') || null : null;
  const headSha = prInput.metadata.headSha ? screenOrWithhold(prInput.metadata.headSha, '') || null : null;
  const mergeBaseSha = prInput.metadata.mergeBaseSha ? screenOrWithhold(prInput.metadata.mergeBaseSha, '') || null : null;
  const externalUrl = normalizeExternalForgeUrl(prInput.metadata.externalUrl, prInput.metadata.forgeProvider, () => {
    sec5WithheldTextCount += 1;
  });
  if (prInput.metadata.externalUrl && !externalUrl && !screenTextFailClosed(prInput.metadata.externalUrl).ok) {
    sec5WithheldTextCount += 1;
  }

  const coverageInfo = resolveCoverageMap(prInput.coverage, headSha, prInput.metadata.syntheticSample === true);
  sec5WithheldTextCount += coverageInfo.withheldCount;

  // Determine exact target-revision alignment (`Codex M2 / D2`):
  // Never falsely match a 7-char prefix conflict or omit mismatch disclosure!
  const requestedTargetRev = (mergeBaseSha || baseSha || '').trim();
  const baseSnapRev = (baseSnapshot.evaluation.snapshotRevision || '').trim();
  let targetRevisionStatus: PrTargetRevisionStatus;
  let targetRevisionNote: string | null = null;
  if (options?.targetRevisionStatus) {
    targetRevisionStatus = options.targetRevisionStatus;
    targetRevisionNote = options.targetRevisionNote ?? null;
  } else if (!requestedTargetRev) {
    targetRevisionStatus = 'unspecified';
    targetRevisionNote = `PR omitted mergeBaseSha/baseSha; compiled against active snapshot (${baseSnapRev || 'unknown'}).`;
  } else if (revisionsMatchStrict(requestedTargetRev, baseSnapRev)) {
    targetRevisionStatus = 'matched';
    targetRevisionNote = null;
  } else {
    targetRevisionStatus = 'mismatch';
    targetRevisionNote = `PR target merge-base (${requestedTargetRev.slice(0, 12)}) does not match compiled base snapshot (${baseSnapRev || 'unknown'}); target-branch blast-radius evidence is Unknown.`;
  }
  const blastRadiusUnknown = targetRevisionStatus === 'mismatch';

  // Index base snapshot & projection for O(1) lookups
  const baseBuildingByPath = new Map<string, CityBuilding>();
  const baseBuildingById = new Map<string, CityBuilding>();
  const baseFileByPath = new Map(baseSnapshot.files.map((f) => [safeNormPath(f.path), f]));
  for (const b of baseProjection.buildings) {
    const np = safeNormPath(b.path);
    if (np) baseBuildingByPath.set(np, b);
    baseBuildingById.set(b.id, b);
  }
  const districtByCapId = new Map<string, CityDistrict>();
  const districtById = new Map<string, CityDistrict>();
  let unmappedDistrict: CityDistrict | null = null;
  for (const d of baseProjection.districts) {
    districtById.set(d.id, d);
    if (d.capabilityId && !districtByCapId.has(d.capabilityId)) {
      districtByCapId.set(d.capabilityId, d);
    }
    if (d.kind === 'unmapped' && !unmappedDistrict) {
      unmappedDistrict = d;
    }
  }
  const fallbackDistrict = unmappedDistrict ?? baseProjection.districts[0] ?? null;

  // Build reverse static-import index over baseProjection to compute PR Blast Radius!
  // Edge fromId -> toId means `fromId` imports `toId` (strictly `observed-import` per REQ-019 / Codex E8).
  const callersByTargetId = new Map<string, Set<string>>();
  for (const e of baseProjection.edges) {
    if (e.relation !== 'observed-import') continue;
    let set = callersByTargetId.get(e.toId);
    if (!set) {
      set = new Set<string>();
      callersByTargetId.set(e.toId, set);
    }
    set.add(e.fromId);
  }

  // Screen & normalize PR file entries deterministically
  interface CleanPrFile {
    readonly path: string;
    readonly previousPath: string | null;
    readonly status: PrFileChangeStatus;
    readonly additions: number;
    readonly deletions: number;
    readonly addedLines: readonly number[];
    readonly lineCount: number | null;
    readonly resourceKind: ResourceKind;
    readonly language: string;
    readonly imports: readonly string[];
    readonly hasInlineTests: boolean;
    readonly inlineTestsChanged: boolean;
    readonly capabilityIds: readonly string[];
    readonly patchExcerpt: string | null;
  }

  const cleanFiles: CleanPrFile[] = [];
  const seenPaths = new Set<string>();
  const sortedInputs = [...prInput.files].sort((a, b) => cmp(safeNormPath(a.path), safeNormPath(b.path)));

  for (const raw of sortedInputs) {
    const normPath = safeNormPath(raw.path);
    const normPrev = raw.previousPath ? safeNormPath(raw.previousPath) || null : null;
    if (!normPath || isSecretExcludedPath(normPath) || !screenTextFailClosed(normPath).ok) {
      sec5ExcludedPathCount += 1;
      continue;
    }
    if (normPrev && (isSecretExcludedPath(normPrev) || !screenTextFailClosed(normPrev).ok)) {
      sec5ExcludedPathCount += 1;
      continue;
    }
    if (seenPaths.has(normPath)) continue;
    seenPaths.add(normPath);

    const existingFile = baseFileByPath.get(normPath) ?? (normPrev ? baseFileByPath.get(normPrev) : undefined);
    // Closed runtime validation for raw.resourceKind so untrusted strings never bypass SEC-5 (`Codex M1`).
    let validatedRawKind: ResourceKind | undefined;
    if (raw.resourceKind !== undefined) {
      if (typeof raw.resourceKind === 'string' && CLOSED_RESOURCE_KINDS.has(raw.resourceKind as ResourceKind)) {
        validatedRawKind = raw.resourceKind as ResourceKind;
      } else if (!screenTextFailClosed(String(raw.resourceKind)).ok) {
        sec5WithheldTextCount += 1;
      }
    }
    const resourceKind: ResourceKind = classifyPrFileResourceKind(
      normPath,
      validatedRawKind,
      existingFile?.resourceKind,
    );
    const rawLanguage = raw.language ?? existingFile?.language ?? languageForObservedPath(normPath);
    const screenedLang = screenTextFailClosed(String(rawLanguage));
    const language = screenedLang.ok ? screenedLang.text : SEC5_WITHHELD_PLACEHOLDER;
    if (!screenedLang.ok) sec5WithheldTextCount += 1;
    const additions = Math.max(0, Number.isFinite(raw.additions) ? Math.floor(raw.additions) : 0);
    const deletions = Math.max(0, Number.isFinite(raw.deletions) ? Math.floor(raw.deletions) : 0);
    const addedLines = [...new Set((raw.addedLines ?? []).filter((n) => Number.isInteger(n) && n > 0))].sort(
      (a, b) => a - b,
    );

    let patchExcerpt: string | null = null;
    if (typeof raw.patchExcerpt === 'string' && raw.patchExcerpt.trim() !== '') {
      const s = screenTextFailClosed(raw.patchExcerpt);
      if (s.ok) patchExcerpt = s.text.slice(0, 1200);
      else {
        patchExcerpt = SEC5_WITHHELD_PLACEHOLDER;
        sec5WithheldTextCount += 1;
      }
    }

    const screenedImports: string[] = (raw.imports ?? [])
      .map((imp) => safeNormPath(imp))
      .filter((imp) => imp !== '' && !isSecretExcludedPath(imp) && screenTextFailClosed(imp).ok);

    // Closed runtime validation for file.status so untrusted strings never bypass SEC-5 (Codex M1).
    let safeStatus: PrFileChangeStatus = 'modified';
    if (typeof raw.status === 'string' && CLOSED_PR_FILE_STATUSES.has(raw.status as PrFileChangeStatus)) {
      safeStatus = raw.status as PrFileChangeStatus;
    } else if (raw.status !== undefined) {
      if (!screenTextFailClosed(String(raw.status)).ok) sec5WithheldTextCount += 1;
    }

    cleanFiles.push({
      path: normPath,
      previousPath: normPrev,
      status: safeStatus,
      additions,
      deletions,
      addedLines,
      lineCount:
        raw.lineCount !== undefined
          ? raw.lineCount
          : existingFile?.lineCount !== undefined && existingFile.lineCount !== null
            ? Math.max(0, existingFile.lineCount + additions - deletions)
            : safeStatus === 'added'
              ? additions
              : null,
      resourceKind,
      language,
      imports: screenedImports,
      hasInlineTests: raw.hasInlineTests === true,
      inlineTestsChanged: raw.inlineTestsChanged === true,
      capabilityIds: raw.capabilityIds ?? existingFile?.capabilityIds ?? [],
      patchExcerpt,
    });
  }

  // Index PR-touched test files so we can compute exact Static Test Delta for every changed code file!
  // Scope stem matching by crate/package (`${crate}:${stem}`) so unrelated groups like
  // `crates/b/tests/foo.rs` NEVER falsely credit `crates/a/src/foo.rs` (`Codex R5 E3`)!
  const prTestFiles = cleanFiles.filter((f) => f.resourceKind === 'test' && f.status !== 'deleted');
  const prTestByScopedStem = new Map<string, CleanPrFile[]>();
  const prTestByCrate = new Map<string, CleanPrFile[]>();
  const prTestByImportedTarget = new Map<string, CleanPrFile[]>();

  for (const tf of prTestFiles) {
    const crate = deriveObservedCrateOrGroup(tf.path);
    const stem = extractFileStem(tf.path);
    if (stem && stem !== 'index' && stem !== 'mod' && stem !== 'lib' && stem !== 'conftest') {
      const scopedKey = `${crate}:${stem}`;
      const list = prTestByScopedStem.get(scopedKey) ?? [];
      list.push(tf);
      prTestByScopedStem.set(scopedKey, list);
    }
    const crateList = prTestByCrate.get(crate) ?? [];
    crateList.push(tf);
    prTestByCrate.set(crate, crateList);

    for (const imp of tf.imports) {
      const impList = prTestByImportedTarget.get(imp) ?? [];
      impList.push(tf);
      prTestByImportedTarget.set(imp, impList);
    }
  }

  // Track occupied rectangles so newly added PR buildings get clean, non-overlapping slots
  // inside their target capability district (or adjacent expansion strip) without moving any base building!
  const occupiedRects: { x: number; z: number; w: number; d: number }[] = baseProjection.buildings.map((b) => ({
    x: b.x,
    z: b.z,
    w: b.width,
    d: b.depth,
  }));

  const resolveDistrictForAddedFile = (f: CleanPrFile): { district: CityDistrict | null; mappingNote: string } => {
    // 1. Explicit capability IDs on input
    for (const capId of f.capabilityIds) {
      const d = districtByCapId.get(capId);
      if (d) return { district: d, mappingNote: `Declared capability "${capId}"` };
    }
    // 2. Active deterministic classifier package
    if (options?.classifier) {
      const match = matchClassifierRule(options.classifier, {
        path: f.path,
        language: f.language,
        crateOrGroup: deriveObservedCrateOrGroup(f.path),
      });
      if (match && match.capabilityIds.length > 0) {
        const d = districtByCapId.get(match.capabilityIds[0]!);
        if (d) {
          return {
            district: d,
            mappingNote: `Deterministic classifier rule "${match.ruleId}" -> "${match.capabilityIds[0]}"`,
          };
        }
      }
    }
    // 3. Same directory/crate neighbor in base city (for test files or sibling files in same module dir)
    const dir = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : '';
    if (dir) {
      const sibling = baseProjection.buildings.find((b) => {
        const bDir = b.path.includes('/') ? b.path.slice(0, b.path.lastIndexOf('/')) : '';
        return bDir === dir;
      });
      if (sibling) {
        const d = districtById.get(sibling.districtId) ?? null;
        if (d) {
          return {
            district: d,
            mappingNote: `Path-derived sibling placement in "${d.label}" (unadopted preview)`,
          };
        }
      }
    }
    return {
      district: fallbackDistrict,
      mappingNote: 'Path-derived placement in Unmapped district (may move on refactor; RFC9-44)',
    };
  };

  const allocateSlotInDistrict = (district: CityDistrict | null): { x: number; z: number } => {
    if (!district) {
      const x = round3(baseProjection.bounds.maxX + 2.5);
      const z = round3(baseProjection.bounds.minZ);
      occupiedRects.push({ x, z, w: PARCEL_SIZE, d: PARCEL_SIZE });
      return { x, z };
    }
    const cols = Math.max(2, district.cols);
    const rows = Math.max(1, computeDistrictRows(district));
    // First search free interior slots inside district bounds
    for (let r = 0; r < rows + 2; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const x = round3(district.x + DISTRICT_PAD + parcelOffset(c));
        const z = round3(district.z + DISTRICT_PAD + parcelOffset(r));
        const collides = occupiedRects.some((o) => rectsOverlap(x, z, PARCEL_SIZE, PARCEL_SIZE, o.x, o.z, o.w, o.d));
        if (!collides) {
          occupiedRects.push({ x, z, w: PARCEL_SIZE, d: PARCEL_SIZE });
          return { x, z };
        }
      }
    }
    // Fallback strip right below the district
    for (let c = 0; c < cols + 6; c += 1) {
      const x = round3(district.x + DISTRICT_PAD + parcelOffset(c));
      const z = round3(district.z + district.depth + 0.8);
      const collides = occupiedRects.some((o) => rectsOverlap(x, z, PARCEL_SIZE, PARCEL_SIZE, o.x, o.z, o.w, o.d));
      if (!collides) {
        occupiedRects.push({ x, z, w: PARCEL_SIZE, d: PARCEL_SIZE });
        return { x, z };
      }
    }
    const x = round3(baseProjection.bounds.maxX + 2.5);
    const z = round3(district.z);
    occupiedRects.push({ x, z, w: PARCEL_SIZE, d: PARCEL_SIZE });
    return { x, z };
  };

  // Pre-compute deterministic building IDs & added placements for all PR files so test-linkage arcs can reference them!
  const prPathSet = new Set(cleanFiles.map((f) => f.path));
  const resolvedMetaByPath = new Map<
    string,
    {
      readonly fileId: string;
      readonly buildingId: string;
      readonly districtId: string;
      readonly districtLabel: string;
      readonly baseBuilding: CityBuilding | null;
      readonly addedPlacement: PrAddedBuildingPlacement | null;
    }
  >();

  for (const f of cleanFiles) {
    const baseBuilding =
      baseBuildingByPath.get(f.path) ?? (f.previousPath ? baseBuildingByPath.get(f.previousPath) ?? null : null);
    if (baseBuilding) {
      resolvedMetaByPath.set(f.path, {
        fileId: baseBuilding.fileId,
        buildingId: baseBuilding.id,
        districtId: baseBuilding.districtId,
        districtLabel: baseBuilding.districtLabel,
        baseBuilding,
        addedPlacement: null,
      });
    } else {
      const fileId = `pr-f:${sha256Hex(f.path).slice(0, 10)}`;
      const buildingId = `pr-b:${sha256Hex(f.path).slice(0, 10)}`;
      const { district, mappingNote } = resolveDistrictForAddedFile(f);
      const slot = allocateSlotInDistrict(district);
      const height =
        f.lineCount !== null && f.lineCount >= 0
          ? scaleLocHeightValue(f.lineCount)
          : f.additions > 0
            ? scaleLocHeightValue(f.additions)
            : UNKNOWN_STUB_HEIGHT;
      const placement: PrAddedBuildingPlacement = {
        fileId,
        buildingId,
        path: f.path,
        label: shortLabel(f.path),
        districtId: district?.id ?? 'district:unmapped',
        districtLabel: district?.label ?? 'Unmapped',
        x: slot.x,
        z: slot.z,
        width: PARCEL_SIZE,
        depth: PARCEL_SIZE,
        height,
        lineCount: f.lineCount,
        resourceKind: f.resourceKind,
        language: f.language,
        mappingNote,
      };
      resolvedMetaByPath.set(f.path, {
        fileId,
        buildingId,
        districtId: placement.districtId,
        districtLabel: placement.districtLabel,
        baseBuilding: null,
        addedPlacement: placement,
      });
    }
  }

  // Compile each PR file entry with Static Test Delta, Executed Diff-Line Coverage, Blast Radius, and 5-Lens Shading!
  const entries: PrCompiledFileEntry[] = [];
  const byBuildingId: Record<string, PrCompiledFileEntry> = {};
  const byFileId: Record<string, PrCompiledFileEntry> = {};
  const byPath: Record<string, PrCompiledFileEntry> = {};
  const addedBuildings: PrAddedBuildingPlacement[] = [];
  const deletedBuildings: CityBuilding[] = [];
  const testLinkageArcs: PrTestLinkageArc[] = [];
  const blastCallerMap = new Map<string, Set<string>>(); // callerBuildingId -> Set<prPath>

  let addedFiles = 0;
  let modifiedFiles = 0;
  let deletedFiles = 0;
  let renamedFiles = 0;
  let changedCodeFiles = 0;
  let changedTestFiles = 0;
  let changedNonCodeFiles = 0;
  let totalAdditions = 0;
  let totalDeletions = 0;
  let addedCodeLines = 0;
  let addedTestLines = 0;
  let testedDirectFiles = 0;
  let testedSuiteFiles = 0;
  let existingTestOnlyFiles = 0;
  let untestedFiles = 0;
  let staticTestedAddedLines = 0;
  let totalChangedExecutableLines = 0;
  let totalCoveredChangedLines = 0;
  let totalUncoveredChangedLines = 0;
  const touchedDistrictIds = new Set<string>();
  const allCandidateRepoPaths = [...new Set([...baseFileByPath.keys(), ...cleanFiles.map((cf) => cf.path)])];

  for (const f of cleanFiles) {
    const meta = resolvedMetaByPath.get(f.path)!;
    const baseBuilding = meta.baseBuilding;
    const existingSnapFile =
      baseFileByPath.get(f.path) ?? (f.previousPath ? baseFileByPath.get(f.previousPath) : undefined);

    totalAdditions += f.additions;
    totalDeletions += f.deletions;
    touchedDistrictIds.add(meta.districtId);

    if (f.status === 'added') addedFiles += 1;
    else if (f.status === 'deleted') deletedFiles += 1;
    else if (f.status === 'renamed') renamedFiles += 1;
    else modifiedFiles += 1;

    const diffKind: PrDiffVisualKind =
      f.status === 'deleted'
        ? 'deleted'
        : f.status === 'added'
          ? 'added'
          : f.additions > f.deletions
            ? 'grew'
            : f.deletions > f.additions
              ? 'shrunk'
              : 'modified';

    if (meta.addedPlacement) addedBuildings.push(meta.addedPlacement);
    if (diffKind === 'deleted' && baseBuilding) deletedBuildings.push(baseBuilding);

    const baseTestLinkage: TestLinkageKind =
      existingSnapFile?.testLinkage ??
      (existingSnapFile?.hasPairedTest === true
        ? 'stem-paired'
        : existingSnapFile?.hasPairedTest === false
          ? 'none'
          : f.hasInlineTests
            ? 'inline'
            : 'unknown');

    // Compute Static Test Delta for this PR file!
    let staticTestDelta: PrStaticTestDeltaKind;
    let staticTestDeltaReason: string;
    const linkedPrTestPaths: string[] = [];

    if (f.resourceKind === 'test') {
      changedTestFiles += 1;
      addedTestLines += f.additions;
      staticTestDelta = 'test-file-delta';
      staticTestDeltaReason =
        f.status === 'added'
          ? `New test file added in PR (+${f.additions} lines).`
          : `Existing test file updated in PR (+${f.additions}/-${f.deletions}).`;
    } else if (f.resourceKind !== 'code' || f.status === 'deleted') {
      if (f.status !== 'deleted') changedNonCodeFiles += 1;
      staticTestDelta = 'non-code';
      staticTestDeltaReason =
        f.status === 'deleted'
          ? 'Deleted file (excluded from new-code test delta).'
          : `Non-executable resource (${f.resourceKind}); excluded from code test-delta denominator.`;
    } else {
      changedCodeFiles += 1;
      addedCodeLines += f.additions;

      // Check direct PR test links: (a) inline tests changed in PR, (b) PR test file directly imports this path (cross-group allowed), (c) same-crate/package stem-paired PR test file (`Codex R5 E3`)
      const directMatches = new Set<string>();
      for (const tf of prTestByImportedTarget.get(f.path) ?? []) directMatches.add(tf.path);
      const crate = deriveObservedCrateOrGroup(f.path);
      const stem = extractFileStem(f.path);
      if (stem) {
        for (const tf of prTestByScopedStem.get(`${crate}:${stem}`) ?? []) directMatches.add(tf.path);
      }
      const suiteMatches = new Set<string>();
      for (const tf of prTestByCrate.get(crate) ?? []) {
        if (!directMatches.has(tf.path)) suiteMatches.add(tf.path);
      }

      if (f.inlineTestsChanged || directMatches.size > 0) {
        staticTestDelta = 'tested-in-pr-direct';
        testedDirectFiles += 1;
        staticTestedAddedLines += f.additions;
        const sortedDirect = [...directMatches].sort(cmp);
        linkedPrTestPaths.push(...sortedDirect);
        staticTestDeltaReason = f.inlineTestsChanged
          ? sortedDirect.length > 0
            ? `Inline tests updated + ${sortedDirect.length} directly linked PR test file(s).`
            : 'Inline #[cfg(test)] / test block added or updated in this PR.'
          : `Directly tested by ${sortedDirect.length} added/updated PR test file(s): ${sortedDirect.slice(0, 3).join(', ')}.`;

        for (const tp of sortedDirect) {
          const testMeta = resolvedMetaByPath.get(tp);
          if (testMeta) {
            testLinkageArcs.push({
              fromPath: tp,
              fromBuildingId: testMeta.buildingId,
              toPath: f.path,
              toBuildingId: meta.buildingId,
              kind: 'direct',
            });
          }
        }
      } else if (suiteMatches.size > 0) {
        staticTestDelta = 'tested-in-pr-suite';
        testedSuiteFiles += 1;
        staticTestedAddedLines += f.additions;
        const sortedSuite = [...suiteMatches].sort(cmp);
        linkedPrTestPaths.push(...sortedSuite);
        staticTestDeltaReason = `Same crate/package "${crate}" has ${sortedSuite.length} added/updated PR test file(s) (suite-level delta).`;

        for (const tp of sortedSuite.slice(0, 3)) {
          const testMeta = resolvedMetaByPath.get(tp);
          if (testMeta) {
            testLinkageArcs.push({
              fromPath: tp,
              fromBuildingId: testMeta.buildingId,
              toPath: f.path,
              toBuildingId: meta.buildingId,
              kind: 'suite',
            });
          }
        }
      } else if (
        baseTestLinkage === 'inline' ||
        baseTestLinkage === 'direct-import' ||
        baseTestLinkage === 'stem-paired' ||
        baseTestLinkage === 'crate-tested' ||
        f.hasInlineTests
      ) {
        staticTestDelta = 'existing-test-only';
        existingTestOnlyFiles += 1;
        staticTestDeltaReason = `Pre-existing static test linkage (${baseTestLinkage}), but NO linked test was added or modified in this PR.`;
      } else {
        staticTestDelta = 'untested-in-pr';
        untestedFiles += 1;
        staticTestDeltaReason = 'No static test linkage on base branch and no linked test added or updated in this PR (Unknown / missing-evidence).';
      }
    }

    // Compute Executed Diff-Line Coverage (Layer 2 — optional LCOV / JSON artifact)
    const executedCoverage = computeFileExecutedCoverage(
      coverageInfo.attached,
      coverageInfo.byPath,
      f.path,
      f.addedLines,
      f.status,
      f.resourceKind,
      allCandidateRepoPaths,
    );
    totalChangedExecutableLines += executedCoverage.changedExecutableLines;
    totalCoveredChangedLines += executedCoverage.coveredChangedLines;
    totalUncoveredChangedLines += executedCoverage.uncoveredChangedLines;

    // Compute Blast Radius: unchanged target-branch buildings that directly import this PR-modified/deleted building.
    // When target merge-base mismatches the compiled base snapshot (`Codex D2`), omit fabricated callers (blastRadiusUnknown = true)!
    const blastIds: string[] = [];
    const blastPaths: string[] = [];
    if (!blastRadiusUnknown && baseBuilding && f.resourceKind === 'code') {
      const callerSet = callersByTargetId.get(baseBuilding.id);
      if (callerSet) {
        for (const callerId of [...callerSet].sort(cmp)) {
          const callerBuilding = baseBuildingById.get(callerId);
          if (!callerBuilding) continue;
          const callerNormPath = safeNormPath(callerBuilding.path);
          // Only unchanged target-branch callers belong in the external blast radius
          if (!callerNormPath || prPathSet.has(callerNormPath)) continue;
          blastIds.push(callerBuilding.id);
          blastPaths.push(callerNormPath);
          let set = blastCallerMap.get(callerBuilding.id);
          if (!set) {
            set = new Set<string>();
            blastCallerMap.set(callerBuilding.id, set);
          }
          set.add(f.path);
        }
      }
    }

    const lensShading = buildLensShading({
      diffKind,
      resourceKind: f.resourceKind,
      additions: f.additions,
      deletions: f.deletions,
      baseBuilding,
      staticTestDelta,
      executedCoverage,
      coverageGateBacked: coverageInfo.gateBacked,
      blastRadiusCount: blastIds.length,
      blastRadiusUnknown,
    });

    const epistemicLabel: EpistemicLabel = staticTestDelta === 'untested-in-pr' ? 'unknown' : 'observed';
    const unknownReason: UnknownReason | null = staticTestDelta === 'untested-in-pr' ? 'missing-evidence' : null;

    const compiled: PrCompiledFileEntry = {
      path: f.path,
      previousPath: f.previousPath,
      fileId: meta.fileId,
      buildingId: meta.buildingId,
      status: f.status,
      diffKind,
      resourceKind: f.resourceKind,
      language: f.language,
      districtId: meta.districtId,
      districtLabel: meta.districtLabel,
      additions: f.additions,
      deletions: f.deletions,
      netDelta: f.additions - f.deletions,
      addedLineCount: f.addedLines.length,
      baseLoc: baseBuilding?.lineCount ?? null,
      headLoc: f.lineCount,
      baseTestLinkage,
      staticTestDelta,
      staticTestDeltaReason,
      linkedPrTestPaths,
      executedCoverage,
      blastRadiusCallerIds: blastIds,
      blastRadiusCallerPaths: blastPaths,
      isAddedPreview: meta.addedPlacement !== null,
      addedPlacement: meta.addedPlacement,
      lensShading,
      epistemicLabel,
      unknownReason,
      patchExcerpt: f.patchExcerpt,
    };

    entries.push(compiled);
    byBuildingId[compiled.buildingId] = compiled;
    byFileId[compiled.fileId] = compiled;
    byPath[compiled.path] = compiled;
  }

  // Assemble Blast Radius callers list deterministically
  const blastRadiusCallers: PrBlastRadiusCaller[] = [];
  const blastRadiusByBuildingId: Record<string, PrBlastRadiusCaller> = {};
  const impactedDistrictIds = new Set<string>();
  for (const [callerId, prPaths] of [...blastCallerMap.entries()].sort((a, b) => cmp(a[0], b[0]))) {
    const b = baseBuildingById.get(callerId);
    if (!b) continue;
    impactedDistrictIds.add(b.districtId);
    const caller: PrBlastRadiusCaller = {
      buildingId: b.id,
      fileId: b.fileId,
      path: safeNormPath(b.path) || b.path,
      districtId: b.districtId,
      districtLabel: b.districtLabel,
      importedPrPaths: [...prPaths].sort(cmp),
    };
    blastRadiusCallers.push(caller);
    blastRadiusByBuildingId[b.id] = caller;
  }

  const staticTestedFilePct =
    changedCodeFiles > 0 ? round1(((testedDirectFiles + testedSuiteFiles) / changedCodeFiles) * 100) : null;
  const staticTestedLinePct =
    addedCodeLines > 0 ? round1((staticTestedAddedLines / addedCodeLines) * 100) : null;
  const executedDiffCoveragePct =
    coverageInfo.attached && totalChangedExecutableLines > 0
      ? round1((totalCoveredChangedLines / totalChangedExecutableLines) * 100)
      : null;

  // RFC9-29 / Codex R5 M3 / S4: apply ONE shared minimum-aggregation formatter (`>= 3`)
  // across secret-excluded paths, secret-withheld metadata/patch fields, AND unscreenable blobs!
  const priorWithheldTextCount =
    typeof prInput.sec5WithheldTextCount === 'number' &&
    Number.isFinite(prInput.sec5WithheldTextCount) &&
    prInput.sec5WithheldTextCount > 0
      ? Math.floor(prInput.sec5WithheldTextCount)
      : 0;
  const totalRawWithheldText = priorWithheldTextCount + sec5WithheldTextCount;
  const withheldTextDisclosure = formatSealedSecretDisclosure(
    totalRawWithheldText,
    minThreshold,
    prInput.sec5WithheldTextSuppressed === true,
  );

  const totalRawSec5ExcludedPaths =
    sec5ExcludedPathCount +
    (typeof prInput.sec5ExcludedPathCount === 'number' && Number.isFinite(prInput.sec5ExcludedPathCount) && prInput.sec5ExcludedPathCount > 0
      ? Math.floor(prInput.sec5ExcludedPathCount)
      : 0);
  const sec5Disclosure = formatSealedSecretDisclosure(
    totalRawSec5ExcludedPaths,
    minThreshold,
    prInput.sec5ExcludedSuppressed === true,
  );
  const rawUnscreenedCount =
    typeof prInput.unscreenedExcludedCount === 'number' && Number.isFinite(prInput.unscreenedExcludedCount) && prInput.unscreenedExcludedCount > 0
      ? Math.floor(prInput.unscreenedExcludedCount)
      : 0;
  const unscreenedDisclosure = formatSealedSecretDisclosure(
    rawUnscreenedCount,
    minThreshold,
    prInput.unscreenedExcludedSuppressed === true,
  );
  const unscreenedNote = unscreenedDisclosure.present
    ? unscreenedDisclosure.disclosedCount !== null
      ? `${unscreenedDisclosure.disclosedCount} unscreenable binary/oversize file(s) excluded fail-closed.`
      : `unscreenable binary/oversize content excluded fail-closed (count suppressed below minimum aggregation threshold ${minThreshold}).`
    : '';
  const disclosureParts: string[] = [];
  if (sec5Disclosure.present) disclosureParts.push(sec5Disclosure.label);
  if (withheldTextDisclosure.present) {
    disclosureParts.push(
      withheldTextDisclosure.disclosedCount !== null
        ? `SEC-5 screened: ${withheldTextDisclosure.disclosedCount} secret-matched metadata/patch field(s) withheld.`
        : `SEC-5 screened: secret-matched metadata/patch content withheld (count suppressed below minimum aggregation threshold ${minThreshold}).`,
    );
  }
  if (unscreenedNote) {
    disclosureParts.push(
      disclosureParts.length === 0 ? `SEC-5 screened: 0 secret exclusions; ${unscreenedNote}` : unscreenedNote,
    );
  }
  const sec5DisclosureLabel =
    disclosureParts.length > 0 ? disclosureParts.join(' ') : 'SEC-5 screened: 0 secret exclusions in PR diff.';

  const summary: PrDiffSummary = {
    totalChangedFiles: entries.length,
    addedFiles,
    modifiedFiles,
    deletedFiles,
    renamedFiles,
    changedCodeFiles,
    changedTestFiles,
    changedNonCodeFiles,
    totalAdditions,
    totalDeletions,
    netDelta: totalAdditions - totalDeletions,
    addedCodeLines,
    addedTestLines,
    testedDirectFiles,
    testedSuiteFiles,
    existingTestOnlyFiles,
    untestedFiles,
    staticTestedFilePct,
    staticTestedAddedLines,
    staticTestedLinePct,
    coverageAttached: coverageInfo.attached,
    coverageGateBacked: coverageInfo.gateBacked,
    coverageSourceLabel: coverageInfo.sourceLabel,
    coverageEvidenceRef: coverageInfo.evidenceRef,
    totalChangedExecutableLines,
    totalCoveredChangedLines,
    totalUncoveredChangedLines,
    executedDiffCoveragePct,
    impactedCallerCount: blastRadiusCallers.length,
    impactedDistrictCount: impactedDistrictIds.size,
    blastRadiusUnknown,
    touchedDistrictCount: touchedDistrictIds.size,
    touchedDistrictIds: [...touchedDistrictIds].sort(cmp),
    sec5ExcludedPathCount: sec5Disclosure.disclosedCount,
    sec5SuppressedBelowThreshold: sec5Disclosure.suppressedBelowThreshold,
    unscreenedExcludedCount: unscreenedDisclosure.disclosedCount,
    unscreenedSuppressedBelowThreshold: unscreenedDisclosure.suppressedBelowThreshold,
    sec5WithheldTextCount: withheldTextDisclosure.disclosedCount,
    sec5WithheldTextSuppressedBelowThreshold: withheldTextDisclosure.suppressedBelowThreshold,
    sec5DisclosureLabel,
  };

  const tabularRows: PrTabularRow[] = entries.map((e) => {
    const isCodeEntry = e.resourceKind === 'code' && e.status !== 'deleted';
    const coverageProvenance: PrCoverageProvenanceState = !isCodeEntry
      ? 'not-applicable'
      : e.executedCoverage.status === 'unknown' || e.executedCoverage.status === 'no-executable-lines'
        ? 'unknown'
        : coverageInfo.gateBacked
          ? 'gate-backed'
          : 'unverified-executed';
    return {
      path: e.path,
      districtLabel: e.districtLabel,
      status: e.status,
      diffKind: e.diffKind,
      resourceKind: e.resourceKind,
      additions: e.additions,
      deletions: e.deletions,
      staticTestDelta: e.staticTestDelta,
      linkedPrTestCount: e.linkedPrTestPaths.length,
      linkedPrTestPaths: e.linkedPrTestPaths,
      executedCoverageStatus: e.executedCoverage.status,
      coverageProvenance,
      diffCoveragePct: e.executedCoverage.diffCoveragePct,
      changedExecutableLines: e.executedCoverage.changedExecutableLines,
      coveredChangedLines: e.executedCoverage.coveredChangedLines,
      blastRadiusCallerCount: e.blastRadiusCallerIds.length,
      epistemicLabel: e.epistemicLabel,
      unknownReason: e.unknownReason,
      verificationEpistemicLabel: e.lensShading.verification.epistemicLabel,
      verificationUnknownReason: e.lensShading.verification.unknownReason,
    };
  });

  const idSeed =
    prInput.metadata.id?.trim() ||
    (prInput.metadata.number !== undefined
      ? `pr-${prInput.metadata.number}`
      : `pr-${slugify(`${baseRef}-to-${headRef}`)}`);
  const id = slugify(idSeed);

  const digest = sha256Hex(
    JSON.stringify({
      schemaVersion: MAP_PR_DIFF_SCHEMA,
      id,
      baseRevision: baseSnapshot.evaluation.snapshotRevision,
      targetRevisionStatus,
      baseRef,
      headRef,
      headSha,
      summary,
      tabularRows,
    }),
  ).slice(0, 16);

  return {
    schemaVersion: MAP_PR_DIFF_SCHEMA,
    id,
    scenarioContext: 'base',
    altersTargetBranchTruth: false,
    altersHomeCoordinates: false,
    syntheticSample: prInput.metadata.syntheticSample === true,
    metadata: {
      number: prInput.metadata.number ?? null,
      title,
      author,
      baseRef,
      headRef,
      baseSha,
      headSha,
      mergeBaseSha,
      state: prInput.metadata.state ?? 'open',
      externalUrl,
      createdAt: prInput.metadata.createdAt ?? null,
      updatedAt: prInput.metadata.updatedAt ?? null,
    },
    baseEvaluation: {
      snapshotRevision: baseSnapshot.evaluation.snapshotRevision,
      asOfInstant: baseSnapshot.evaluation.asOfInstant,
      projectId: baseSnapshot.projectId,
      projectName: baseSnapshot.projectName,
      targetRevisionStatus,
      targetRevisionNote,
    },
    summary,
    files: entries,
    byBuildingId,
    byFileId,
    byPath,
    addedBuildings,
    deletedBuildings,
    testLinkageArcs,
    blastRadiusCallers,
    blastRadiusByBuildingId,
    tabularRows,
    digest,
  };
}

/**
 * Builds a deterministic, explicitly labeled synthetic sample PR for any snapshot
 * (tailored to `ontological` when present) so reviewers can immediately explore PR diff shading,
 * static test-delta arcs, blast radius, and optional LCOV diff coverage in 1 click (VIS-2).
 */
export function buildSampleOntologicalPrDiff(baseSnapshot: OrrerySnapshot): PullRequestInput {
  const codeFiles = baseSnapshot.files
    .filter((f) => f.resourceKind === 'code')
    .sort((a, b) => (b.lineCount ?? 0) - (a.lineCount ?? 0) || cmp(a.path, b.path));

  const pickByPathOrIndex = (preferred: string, fallbackIndex: number) =>
    codeFiles.find((f) => f.path === preferred) ?? codeFiles[Math.min(fallbackIndex, Math.max(0, codeFiles.length - 1))];

  const fDirectTested = pickByPathOrIndex('core/engine/src/commit.rs', 0);
  const fExistingOnly = pickByPathOrIndex('core/projection/src/projection.rs', 1);
  const fUntestedNew = pickByPathOrIndex('core/store/src/sqlite.rs', 2);
  const fShrunk = pickByPathOrIndex('core/runfile/src/parser.rs', 3);

  const files: PrFileChangeInput[] = [];

  if (fDirectTested) {
    files.push({
      path: fDirectTested.path,
      status: 'modified',
      additions: 64,
      deletions: 12,
      addedLines: Array.from({ length: 20 }, (_, i) => 40 + i),
      resourceKind: 'code',
      language: fDirectTested.language,
      inlineTestsChanged: false,
      patchExcerpt: `@@ -38,6 +40,20 @@ validate_pr_delta_batch()\n+  // Enforce deterministic validation before commit journal write`,
    });
    const testPath = fDirectTested.path.endsWith('.rs')
      ? `core/engine/tests/${extractFileStem(fDirectTested.path)}_pr_delta.rs`
      : fDirectTested.path.replace(/(\.[a-z]+)$/u, '.test$1');
    files.push({
      path: testPath,
      status: 'added',
      additions: 92,
      deletions: 0,
      lineCount: 92,
      resourceKind: 'test',
      language: fDirectTested.language,
      imports: [fDirectTested.path],
      capabilityIds: fDirectTested.capabilityIds,
      patchExcerpt: `@@ -0,0 +1,92 @@\n+  // Direct PR test verifying ${fDirectTested.path} new delta paths`,
    });
  }

  if (fExistingOnly && fExistingOnly.path !== fDirectTested?.path) {
    files.push({
      path: fExistingOnly.path,
      status: 'modified',
      additions: 48,
      deletions: 9,
      addedLines: Array.from({ length: 16 }, (_, i) => 120 + i),
      resourceKind: 'code',
      language: fExistingOnly.language,
      patchExcerpt: `@@ -118,4 +120,16 @@ project_delta_state()\n+  // Modified projection branch without updating paired test`,
    });
  }

  // New module added in PR with NO linked test (surfaces as Untested / Unknown in Maturity lens!)
  const newModPath = fUntestedNew?.path.endsWith('.rs')
    ? 'core/store/src/pr_batch_cache.rs'
    : 'src/pr-batch-cache.ts';
  files.push({
    path: newModPath,
    status: 'added',
    additions: 85,
    deletions: 0,
    addedLines: Array.from({ length: 24 }, (_, i) => 10 + i),
    lineCount: 85,
    resourceKind: 'code',
    language: fUntestedNew?.language ?? 'rust',
    capabilityIds: fUntestedNew?.capabilityIds ?? [],
    patchExcerpt: `@@ -0,0 +1,85 @@\n+  // Newly added PR cache module lacking paired unit tests`,
  });

  if (fShrunk && fShrunk.path !== fDirectTested?.path && fShrunk.path !== fExistingOnly?.path) {
    files.push({
      path: fShrunk.path,
      status: 'modified',
      additions: 8,
      deletions: 41,
      addedLines: [14, 15, 16, 17, 18],
      resourceKind: 'code',
      language: fShrunk.language,
      inlineTestsChanged: true,
      hasInlineTests: true,
      patchExcerpt: `@@ -12,41 +14,8 @@ simplify_parser_pass()\n-  // Removed legacy fallback path`,
    });
  }

  return {
    metadata: {
      id: 'sample-pr-42',
      number: 42,
      title: 'Synthetic sample PR #42: Deterministic commit batching + cache layer',
      author: 'demo-reviewer',
      baseRef: 'main',
      headRef: 'feat/pr-42-commit-batch-cache',
      baseSha: baseSnapshot.evaluation.snapshotRevision,
      headSha: `pr42-${baseSnapshot.evaluation.snapshotRevision.slice(0, 7)}`,
      mergeBaseSha: baseSnapshot.evaluation.snapshotRevision,
      state: 'open',
      syntheticSample: true,
    },
    files,
  };
}

/**
 * Generates a matching synthetic LCOV line-coverage artifact for `buildSampleOntologicalPrDiff`
 * so reviewers can test executed diff-line coverage on the Verification lens in 1 click.
 */
export function buildSampleOntologicalPrLcov(baseSnapshot: OrrerySnapshot): string {
  const sample = buildSampleOntologicalPrDiff(baseSnapshot);
  const lines: string[] = ['TN:synthetic-sample-pr-42'];
  const codeEntries = sample.files.filter((f) => f.resourceKind === 'code');

  codeEntries.forEach((f, idx) => {
    lines.push(`SF:${f.path}`);
    const added = f.addedLines ?? [];
    added.forEach((ln, lineIdx) => {
      // File 0: 90% covered (green); File 1: 50% covered (partial amber); File 2 (new untested): 0% covered (red); File 3: 100% covered
      let hits = 0;
      if (idx === 0) hits = lineIdx % 10 === 9 ? 0 : 4;
      else if (idx === 1) hits = lineIdx % 2 === 0 ? 2 : 0;
      else if (idx === 2) hits = 0;
      else hits = 3;
      lines.push(`DA:${ln},${hits}`);
    });
    lines.push('end_of_record');
  });
  return lines.join('\n') + '\n';
}

/**
 * Single canonical SEC-5-screened `PullRequestInput` serializer shared by BOTH the daemon
 * (`apps/syzygy/src/orrery/surface.ts`) and CLI transport (`apps/orrery-study/orrery-cli.mjs`)
 * (`Codex Simplification #3`): parses LCOV once into path-screened JSON (zero `rawLcov` retained),
 * preserves minimum-aggregation secret suppression & unscreened counts, strips withheld `evidenceRef`,
 * and guarantees idempotent round-tripping across transport and storage.
 */
export function sanitizePullRequestInput(
  rawInput: PullRequestInput,
  compiled: CompiledPullRequestDiff,
  boundSnap: OrrerySnapshot,
): PullRequestInput {
  const compiledByPath = new Map(compiled.files.map((f) => [f.path, f]));
  const safeFiles: PrFileChangeInput[] = [];
  for (const rawFile of rawInput.files) {
    if (!rawFile || typeof rawFile.path !== 'string') continue;
    const norm = normalizeRepoPath(rawFile.path);
    if (!norm || isSecretExcludedPath(norm, boundSnap) || !screenTextFailClosed(norm).ok) continue;
    const compiledEntry = compiledByPath.get(norm);
    if (!compiledEntry) continue;
    const safePrev =
      rawFile.previousPath &&
      !isSecretExcludedPath(rawFile.previousPath, boundSnap) &&
      screenTextFailClosed(rawFile.previousPath).ok
        ? normalizeRepoPath(rawFile.previousPath) ?? undefined
        : undefined;
    safeFiles.push({
      path: norm,
      ...(safePrev ? { previousPath: safePrev } : {}),
      status: compiledEntry.status,
      additions: compiledEntry.additions,
      deletions: compiledEntry.deletions,
      ...(Array.isArray(rawFile.addedLines)
        ? { addedLines: rawFile.addedLines.filter((n) => Number.isInteger(n) && n >= 1) }
        : {}),
      ...(typeof rawFile.lineCount === 'number' && Number.isFinite(rawFile.lineCount)
        ? { lineCount: rawFile.lineCount }
        : {}),
      resourceKind: compiledEntry.resourceKind,
      language: compiledEntry.language,
      ...(Array.isArray(rawFile.imports)
        ? {
            imports: rawFile.imports.filter((imp) => {
              const ni = normalizeRepoPath(imp);
              return Boolean(ni && !isSecretExcludedPath(ni, boundSnap) && screenTextFailClosed(ni).ok);
            }),
          }
        : {}),
      ...(rawFile.hasInlineTests ? { hasInlineTests: true } : {}),
      ...(rawFile.inlineTestsChanged ? { inlineTestsChanged: true } : {}),
      ...(Array.isArray(rawFile.capabilityIds)
        ? {
            capabilityIds: rawFile.capabilityIds
              .map((c) => {
                const sc = screenTextFailClosed(String(c));
                return sc.ok ? sc.text : '';
              })
              .filter(Boolean),
          }
        : {}),
      ...(compiledEntry.patchExcerpt ? { patchExcerpt: compiledEntry.patchExcerpt } : {}),
    });
  }

  let safeCoverage: PrCoverageArtifactInput | undefined;
  if (rawInput.coverage) {
    const rawFilesMap =
      rawInput.coverage.format === 'lcov' && typeof rawInput.coverage.rawLcov === 'string'
        ? parseLcovCoverage(rawInput.coverage.rawLcov)
        : rawInput.coverage.files ?? {};
    const screenedFiles: Record<string, PrFileCoverageRecord> = {};
    for (const [k, rec] of Object.entries(rawFilesMap)) {
      const norm = normalizeRepoPath(k) ?? k;
      if (!norm || isSecretExcludedPath(norm, boundSnap) || !screenTextFailClosed(norm).ok) continue;
      screenedFiles[norm] = {
        coveredLines: [...new Set((rec.coveredLines ?? []).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b),
        uncoveredLines: [...new Set((rec.uncoveredLines ?? []).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b),
      };
    }
    const cleanEvidenceRef =
      compiled.summary.coverageEvidenceRef && compiled.summary.coverageEvidenceRef !== SEC5_WITHHELD_PLACEHOLDER
        ? compiled.summary.coverageEvidenceRef
        : undefined;
    safeCoverage = {
      format: 'json',
      files: screenedFiles,
      ...(compiled.summary.coverageSourceLabel ? { sourceLabel: compiled.summary.coverageSourceLabel } : {}),
      ...(cleanEvidenceRef ? { evidenceRef: cleanEvidenceRef } : {}),
      ...(typeof rawInput.coverage.boundRevision === 'string' && screenTextFailClosed(rawInput.coverage.boundRevision).ok
        ? { boundRevision: rawInput.coverage.boundRevision.trim() }
        : {}),
      gateVerified: false,
    };
  }

  const preservedExcludedCount =
    typeof compiled.summary.sec5ExcludedPathCount === 'number' && compiled.summary.sec5ExcludedPathCount >= 3
      ? compiled.summary.sec5ExcludedPathCount
      : undefined;
  const preservedSuppressed = compiled.summary.sec5SuppressedBelowThreshold === true ? true : undefined;
  const preservedWithheldText =
    typeof compiled.summary.sec5WithheldTextCount === 'number' && compiled.summary.sec5WithheldTextCount >= 3
      ? compiled.summary.sec5WithheldTextCount
      : undefined;
  const preservedWithheldSuppressed = compiled.summary.sec5WithheldTextSuppressedBelowThreshold === true ? true : undefined;
  const preservedUnscreened =
    typeof compiled.summary.unscreenedExcludedCount === 'number' && compiled.summary.unscreenedExcludedCount >= 3
      ? compiled.summary.unscreenedExcludedCount
      : undefined;
  const preservedUnscreenedSuppressed = compiled.summary.unscreenedSuppressedBelowThreshold === true ? true : undefined;

  return {
    metadata: {
      id: compiled.id,
      ...(compiled.metadata.number !== null ? { number: compiled.metadata.number } : {}),
      title: compiled.metadata.title,
      author: compiled.metadata.author,
      baseRef: compiled.metadata.baseRef,
      headRef: compiled.metadata.headRef,
      ...(compiled.metadata.baseSha ? { baseSha: compiled.metadata.baseSha } : {}),
      ...(compiled.metadata.headSha ? { headSha: compiled.metadata.headSha } : {}),
      ...(compiled.metadata.mergeBaseSha ? { mergeBaseSha: compiled.metadata.mergeBaseSha } : {}),
      ...(compiled.metadata.externalUrl ? { externalUrl: compiled.metadata.externalUrl.url } : {}),
      ...(compiled.metadata.externalUrl ? { forgeProvider: compiled.metadata.externalUrl.provider } : {}),
      state: compiled.metadata.state,
      ...(compiled.syntheticSample ? { syntheticSample: true } : {}),
    },
    files: safeFiles,
    ...(preservedExcludedCount !== undefined ? { sec5ExcludedPathCount: preservedExcludedCount } : {}),
    ...(preservedSuppressed ? { sec5ExcludedSuppressed: true } : {}),
    ...(preservedWithheldText !== undefined ? { sec5WithheldTextCount: preservedWithheldText } : {}),
    ...(preservedWithheldSuppressed ? { sec5WithheldTextSuppressed: true } : {}),
    ...(preservedUnscreened !== undefined ? { unscreenedExcludedCount: preservedUnscreened } : {}),
    ...(preservedUnscreenedSuppressed ? { unscreenedExcludedSuppressed: true } : {}),
    ...(safeCoverage ? { coverage: safeCoverage } : {}),
  };
}
