import type { ClosedScenarioContext } from './drawer-bridge.js';
import { captureTimelapseGridLock, projectCity } from './layout.js';
import { SEC5_WITHHELD_PLACEHOLDER, screenTextFailClosed } from './sec5-screen.js';
import type {
  CityBuilding,
  CityProjection,
  EpistemicLabel,
  FixedGridLock,
  FreshnessState,
  OrrerySnapshot,
  ProjectionOptions,
  UnknownReason,
  ViewId,
} from './types.js';

/**
 * Deterministic historical commit playback, range-scoped layout continuity,
 * `A -> B` visual diff, evidence retention / VIS-6(b) superseded drawer access,
 * and SEC-5-screened external forge provenance (REQ-orrery-map-surface-013;
 * RFC6-24, RFC9-14(a), RFC9-16(d), RFC9-27, RFC9-38, RFC9-41, RFC9-50, RFC9-57).
 *
 * 100% browser-pure; zero observed code execution (SEC-3).
 */

export interface TimelapseCommitMeta {
  readonly commitNumber: number;
  readonly sha: string;
  readonly shortSha: string;
  readonly epoch: number;
  readonly iso: string;
  readonly day: string;
  readonly author: string;
  readonly subject: string;
  readonly insertions: number;
  readonly deletions: number;
  readonly filesTouched: number;
  readonly isDayEnd?: boolean;
  readonly isLatest?: boolean;
  readonly supersededBy?: string | null;
}

export type HistoryScopeMode =
  | 'full-range'
  | 'declared-commit-range'
  | 'declared-commit-stride'
  | 'diff-changed-only-focus';

export interface DeclaredHistoryScopeQuery {
  readonly fromCommit?: number;
  readonly toCommit?: number;
  readonly stride?: number;
  readonly changedOnly?: boolean;
}

export interface DeclaredHistoryScope {
  readonly mode: HistoryScopeMode;
  readonly fromCommitIndex: number;
  readonly toCommitIndex: number;
  readonly stride: number;
  readonly totalCommitsInBranch: number;
  readonly selectedCommitIndices: readonly number[];
  readonly omittedCommitCount: number;
  readonly silentDownsampling: false;
  readonly envelopeDisclosure: string;
}

export type DeclaredHistoryScopeResult =
  | { readonly ok: true; readonly scope: DeclaredHistoryScope }
  | { readonly ok: false; readonly code: 'invalid-history-scope'; readonly error: string };

/**
 * Computes a deterministic, explicitly declared commit scope (RFC6-16, RFC9-49, RFC9-57).
 * Defaults to the full commit range (`stride: 1`, zero silent downsampling).
 * Fails closed on out-of-range bounds or invalid stride.
 */
export function buildDeclaredHistoryScope(
  totalCommitsInBranch: number,
  query?: DeclaredHistoryScopeQuery,
  changedCommitNumbers?: readonly number[],
): DeclaredHistoryScopeResult {
  if (!Number.isInteger(totalCommitsInBranch) || totalCommitsInBranch < 1) {
    return { ok: false, code: 'invalid-history-scope', error: 'Branch history must contain at least 1 commit.' };
  }
  const from = query?.fromCommit ?? 1;
  const to = query?.toCommit ?? totalCommitsInBranch;
  const stride = query?.stride ?? 1;
  const changedOnly = query?.changedOnly === true;

  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > totalCommitsInBranch || from > to) {
    return {
      ok: false,
      code: 'invalid-history-scope',
      error: `Invalid declared commit range [${from}..${to}] for branch length ${totalCommitsInBranch}.`,
    };
  }
  if (!Number.isInteger(stride) || stride < 1 || stride > totalCommitsInBranch) {
    return {
      ok: false,
      code: 'invalid-history-scope',
      error: `Invalid declared stride "${stride}": must be an integer >= 1.`,
    };
  }

  let selected: number[] = [];
  for (let c = from; c <= to; c += stride) {
    selected.push(c);
  }
  if (selected[selected.length - 1] !== to) {
    selected.push(to);
  }
  if (changedOnly && Array.isArray(changedCommitNumbers)) {
    const changedSet = new Set(changedCommitNumbers);
    selected = selected.filter((c) => changedSet.has(c) || c === to);
  }

  let mode: HistoryScopeMode = 'full-range';
  if (changedOnly) mode = 'diff-changed-only-focus';
  else if (stride > 1) mode = 'declared-commit-stride';
  else if (from > 1 || to < totalCommitsInBranch) mode = 'declared-commit-range';

  const omittedCommitCount = totalCommitsInBranch - selected.length;
  const envelopeDisclosure =
    mode === 'full-range'
      ? `Declared history scope: full-range (commits #1..#${totalCommitsInBranch}, stride 1, 0 omitted, zero silent downsampling; RFC6-16 / RFC9-57).`
      : `Declared history scope: ${mode} (commits #${from}..#${to}, stride ${stride}, ${selected.length} selected, ${omittedCommitCount} omitted out of ${totalCommitsInBranch}; RFC6-16 / RFC9-49 / RFC9-57).`;

  return {
    ok: true,
    scope: {
      mode,
      fromCommitIndex: from,
      toCommitIndex: to,
      stride,
      totalCommitsInBranch,
      selectedCommitIndices: selected,
      omittedCommitCount,
      silentDownsampling: false,
      envelopeDisclosure,
    },
  };
}

export interface HistoricalLayoutBaselineInput {
  readonly kind: 'range-scoped-historical-baseline';
  readonly viewId: ViewId;
  readonly rangeStartRevision: string;
  readonly rangeEndRevision: string;
  readonly commitCount: number;
  readonly fixedGrid: FixedGridLock;
  /** RFC9-14(a) / RFC9-16(d): range-scoped baseline NEVER mutates single-snapshot records, governed home baselines, or home layout versions. */
  readonly altersGovernedHomeBaseline: false;
  readonly altersSingleSnapshotRecord: false;
  readonly altersHomeLayoutVersion: false;
}

/**
 * Builds an explicit range-scoped historical layout baseline input (RFC9-14(a), RFC9-16(d), RFC9-57).
 * Distinct from a governed home layout baseline or layout version change: preserves single-snapshot
 * observation records and governed home baseline bytes untouched.
 */
export function buildHistoricalLayoutBaseline(
  snapshots: readonly OrrerySnapshot[],
  options: Omit<ProjectionOptions, 'fixedGrid'>,
): HistoricalLayoutBaselineInput {
  if (snapshots.length === 0) {
    throw new Error('buildHistoricalLayoutBaseline requires at least one historical snapshot.');
  }
  const fixedGrid = captureTimelapseGridLock(snapshots, options);
  const first = snapshots[0]!;
  const last = snapshots[snapshots.length - 1]!;
  return {
    kind: 'range-scoped-historical-baseline',
    viewId: options.viewId,
    rangeStartRevision: first.evaluation.snapshotRevision,
    rangeEndRevision: last.evaluation.snapshotRevision,
    commitCount: snapshots.length,
    fixedGrid,
    altersGovernedHomeBaseline: false,
    altersSingleSnapshotRecord: false,
    altersHomeLayoutVersion: false,
  };
}

/**
 * Projects a historical snapshot using an explicit range-scoped historical layout baseline input
 * without altering the input snapshot or any governed home layout baseline.
 */
export function projectWithHistoricalBaseline(
  snapshot: OrrerySnapshot,
  options: Omit<ProjectionOptions, 'fixedGrid'>,
  historicalBaseline: HistoricalLayoutBaselineInput,
): CityProjection {
  return projectCity(snapshot, {
    ...options,
    fixedGrid: historicalBaseline.fixedGrid,
  });
}

export type VisualDiffKind = 'added' | 'grew' | 'shrunk' | 'deleted' | 'touched';

export type VisualDiffChannel =
  | 'diff-added-ring'
  | 'diff-grown-cap'
  | 'diff-shrunk-cap'
  | 'diff-deleted-ghost'
  | 'diff-touched-ring';

export interface VisualDiffEntry {
  readonly fileId: string;
  readonly buildingId: string;
  readonly path: string;
  readonly districtId: string;
  readonly districtLabel: string;
  readonly kind: VisualDiffKind;
  readonly prevHeight: number;
  readonly curHeight: number;
  readonly prevLoc: number | null;
  readonly curLoc: number | null;
  /** RFC9-27: null when either endpoint's lineCount is Unknown (null) — NEVER coerced to 0! */
  readonly deltaLoc: number | null;
  /** RFC6-14 / RFC9-27: preserves real building epistemic label (Observed/Inferred/Unknown), NEVER overwrites Unknown to Observed! */
  readonly epistemicLabel: EpistemicLabel;
  readonly unknownReason: UnknownReason | null;
  readonly visualChannel: VisualDiffChannel;
}

export interface VisualDiffTabularRow {
  readonly fileId: string;
  readonly path: string;
  readonly districtLabel: string;
  readonly diffKind: VisualDiffKind;
  readonly prevLoc: number | null;
  readonly curLoc: number | null;
  readonly deltaLoc: number | null;
  readonly epistemicLabel: EpistemicLabel;
  readonly unknownReason: UnknownReason | null;
  readonly visualTreatment: VisualDiffChannel;
  readonly baseRevision: string;
  readonly targetRevision: string;
}

export interface VisualDiffAntiConflationContract {
  readonly supersededFraming: 'ghosted-desaturated-superseded-frame';
  readonly diffAddedTreatment: 'diff-added-ring';
  readonly diffGrownTreatment: 'diff-grown-cap';
  readonly diffShrunkTreatment: 'diff-shrunk-cap';
  readonly diffDeletedTreatment: 'diff-deleted-ghost';
  readonly diffTouchedTreatment: 'diff-touched-ring';
  /** RFC9-24 / RFC9-57: A -> B diff geometry is pairwise distinct from superseded framing, RFC9-56 wireframes, and RFC9-32 scaffolding. */
  readonly distinctFromSupersededFraming: true;
  readonly distinctFromSpeculativeWireframe: true;
  readonly distinctFromExecutionScaffolding: true;
}

export interface HistoricalDiffResult {
  readonly baseRevision: string | null;
  readonly baseAsOfInstant: string | null;
  readonly baseCommitNumber: number | null;
  readonly targetRevision: string;
  readonly targetAsOfInstant: string;
  readonly targetCommitNumber: number | null;
  /** RFC6-24 closed scenario context: 'historical' when viewing superseded evaluations; 'base' only on current fresh evaluation without superseded selection. */
  readonly scenarioContext: ClosedScenarioContext;
  readonly freshness: FreshnessState;
  readonly supersededBy: string | null;
  readonly visualAntiConflation: VisualDiffAntiConflationContract;
  readonly stats: {
    readonly added: number;
    readonly grew: number;
    readonly shrunk: number;
    readonly deleted: number;
    readonly touched: number;
    readonly unchanged: number;
    readonly addedLoc: number;
    readonly removedLoc: number;
    readonly netLoc: number;
    readonly unknownLocDiffCount: number;
    readonly baseCommit: number | null;
    readonly targetCommit: number | null;
  };
  readonly entries: readonly VisualDiffEntry[];
  readonly byFileId: Readonly<Record<string, VisualDiffEntry>>;
  readonly deletedBuildings: readonly CityBuilding[];
  readonly tabularRows: readonly VisualDiffTabularRow[];
}

const ANTI_CONFLATION_CONTRACT: VisualDiffAntiConflationContract = {
  supersededFraming: 'ghosted-desaturated-superseded-frame',
  diffAddedTreatment: 'diff-added-ring',
  diffGrownTreatment: 'diff-grown-cap',
  diffShrunkTreatment: 'diff-shrunk-cap',
  diffDeletedTreatment: 'diff-deleted-ghost',
  diffTouchedTreatment: 'diff-touched-ring',
  distinctFromSupersededFraming: true,
  distinctFromSpeculativeWireframe: true,
  distinctFromExecutionScaffolding: true,
};

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Pure deterministic `A -> B` historical diff engine (REQ-orrery-map-surface-013, RFC9-57).
 * Shared verbatim across 3D canvas, tabular parity view, HTTP `/api/timelapse/diff`, and MCP.
 * - Preserves each parcel's true `epistemicLabel` and `unknownReason` (`RFC6-14`, `RFC9-27`)
 * - Never coerces `lineCount: null` (Unknown LOC) to `0` (`RFC9-27`)
 * - Emits closed `RFC6-24` scenario context `'historical'` whenever a superseded evaluation is selected.
 */
export function computeHistoricalDiff(
  baseProjection: CityProjection | null,
  targetProjection: CityProjection,
  meta?: {
    readonly baseCommitNumber?: number | null;
    readonly targetCommitNumber?: number | null;
    readonly supersededBy?: string | null;
  },
): HistoricalDiffResult {
  const entries: VisualDiffEntry[] = [];
  const byFileId: Record<string, VisualDiffEntry> = {};
  const deletedBuildings: CityBuilding[] = [];

  let added = 0;
  let grew = 0;
  let shrunk = 0;
  let touched = 0;
  let deleted = 0;
  let unchanged = 0;
  let addedLoc = 0;
  let removedLoc = 0;
  let unknownLocDiffCount = 0;

  const baseRev = baseProjection?.evaluation.snapshotRevision ?? null;
  const targetRev = targetProjection.evaluation.snapshotRevision;

  if (baseProjection === null) {
    for (const b of targetProjection.buildings) {
      const hasKnownLoc = b.lineCount !== null;
      const entry: VisualDiffEntry = {
        fileId: b.fileId,
        buildingId: b.id,
        path: b.path,
        districtId: b.districtId,
        districtLabel: b.districtLabel,
        kind: 'added',
        prevHeight: 0,
        curHeight: b.height,
        prevLoc: null,
        curLoc: b.lineCount,
        deltaLoc: hasKnownLoc ? b.lineCount : null,
        epistemicLabel: b.epistemicLabel,
        unknownReason: b.unknownReason,
        visualChannel: 'diff-added-ring',
      };
      entries.push(entry);
      byFileId[b.fileId] = entry;
      added += 1;
      if (hasKnownLoc) addedLoc += b.lineCount!;
      else unknownLocDiffCount += 1;
    }
  } else {
    const baseByFileId = new Map(baseProjection.buildings.map((b) => [b.fileId, b]));
    const targetIds = new Set<string>();

    for (const b of targetProjection.buildings) {
      targetIds.add(b.fileId);
      const old = baseByFileId.get(b.fileId);
      if (!old) {
        const hasKnownLoc = b.lineCount !== null;
        const entry: VisualDiffEntry = {
          fileId: b.fileId,
          buildingId: b.id,
          path: b.path,
          districtId: b.districtId,
          districtLabel: b.districtLabel,
          kind: 'added',
          prevHeight: 0,
          curHeight: b.height,
          prevLoc: null,
          curLoc: b.lineCount,
          deltaLoc: hasKnownLoc ? b.lineCount : null,
          epistemicLabel: b.epistemicLabel,
          unknownReason: b.unknownReason,
          visualChannel: 'diff-added-ring',
        };
        entries.push(entry);
        byFileId[b.fileId] = entry;
        added += 1;
        if (hasKnownLoc) addedLoc += b.lineCount!;
        else unknownLocDiffCount += 1;
      } else if (old.lineCount === null || b.lineCount === null) {
        // RFC9-27: NEVER coerce Unknown (null) lineCount to 0 -> never fabricate grew/shrunk!
        const statusChanged = old.lineCount !== b.lineCount || old.commitCount !== b.commitCount;
        if (statusChanged) {
          const entry: VisualDiffEntry = {
            fileId: b.fileId,
            buildingId: b.id,
            path: b.path,
            districtId: b.districtId,
            districtLabel: b.districtLabel,
            kind: 'touched',
            prevHeight: old.height,
            curHeight: b.height,
            prevLoc: old.lineCount,
            curLoc: b.lineCount,
            deltaLoc: null,
            epistemicLabel: b.epistemicLabel,
            unknownReason: b.unknownReason,
            visualChannel: 'diff-touched-ring',
          };
          entries.push(entry);
          byFileId[b.fileId] = entry;
          touched += 1;
          unknownLocDiffCount += 1;
        } else {
          unchanged += 1;
        }
      } else {
        const dLoc = b.lineCount - old.lineCount;
        if (dLoc > 0) {
          const entry: VisualDiffEntry = {
            fileId: b.fileId,
            buildingId: b.id,
            path: b.path,
            districtId: b.districtId,
            districtLabel: b.districtLabel,
            kind: 'grew',
            prevHeight: old.height,
            curHeight: b.height,
            prevLoc: old.lineCount,
            curLoc: b.lineCount,
            deltaLoc: dLoc,
            epistemicLabel: b.epistemicLabel,
            unknownReason: b.unknownReason,
            visualChannel: 'diff-grown-cap',
          };
          entries.push(entry);
          byFileId[b.fileId] = entry;
          grew += 1;
          addedLoc += dLoc;
        } else if (dLoc < 0) {
          const entry: VisualDiffEntry = {
            fileId: b.fileId,
            buildingId: b.id,
            path: b.path,
            districtId: b.districtId,
            districtLabel: b.districtLabel,
            kind: 'shrunk',
            prevHeight: old.height,
            curHeight: b.height,
            prevLoc: old.lineCount,
            curLoc: b.lineCount,
            deltaLoc: dLoc,
            epistemicLabel: b.epistemicLabel,
            unknownReason: b.unknownReason,
            visualChannel: 'diff-shrunk-cap',
          };
          entries.push(entry);
          byFileId[b.fileId] = entry;
          shrunk += 1;
          removedLoc += Math.abs(dLoc);
        } else if (old.commitCount !== b.commitCount) {
          const entry: VisualDiffEntry = {
            fileId: b.fileId,
            buildingId: b.id,
            path: b.path,
            districtId: b.districtId,
            districtLabel: b.districtLabel,
            kind: 'touched',
            prevHeight: old.height,
            curHeight: b.height,
            prevLoc: old.lineCount,
            curLoc: b.lineCount,
            deltaLoc: 0,
            epistemicLabel: b.epistemicLabel,
            unknownReason: b.unknownReason,
            visualChannel: 'diff-touched-ring',
          };
          entries.push(entry);
          byFileId[b.fileId] = entry;
          touched += 1;
        } else {
          unchanged += 1;
        }
      }
    }

    for (const old of baseProjection.buildings) {
      if (!targetIds.has(old.fileId)) {
        const hasKnownLoc = old.lineCount !== null;
        const entry: VisualDiffEntry = {
          fileId: old.fileId,
          buildingId: old.id,
          path: old.path,
          districtId: old.districtId,
          districtLabel: old.districtLabel,
          kind: 'deleted',
          prevHeight: old.height,
          curHeight: 0,
          prevLoc: old.lineCount,
          curLoc: null,
          deltaLoc: hasKnownLoc ? -old.lineCount! : null,
          epistemicLabel: old.epistemicLabel,
          unknownReason: old.unknownReason,
          visualChannel: 'diff-deleted-ghost',
        };
        entries.push(entry);
        byFileId[old.fileId] = entry;
        deletedBuildings.push(old);
        deleted += 1;
        if (hasKnownLoc) removedLoc += old.lineCount!;
        else unknownLocDiffCount += 1;
      }
    }
  }

  entries.sort((a, b) => cmp(a.path, b.path) || cmp(a.fileId, b.fileId));
  deletedBuildings.sort((a, b) => cmp(a.path, b.path) || cmp(a.fileId, b.fileId));

  const tabularRows: VisualDiffTabularRow[] = entries.map((e) => ({
    fileId: e.fileId,
    path: e.path,
    districtLabel: e.districtLabel,
    diffKind: e.kind,
    prevLoc: e.prevLoc,
    curLoc: e.curLoc,
    deltaLoc: e.deltaLoc,
    epistemicLabel: e.epistemicLabel,
    unknownReason: e.unknownReason,
    visualTreatment: e.visualChannel,
    baseRevision: baseRev ?? '(initial)',
    targetRevision: targetRev,
  }));

  const isHistorical =
    targetProjection.evaluation.freshness === 'superseded' ||
    baseProjection?.evaluation.freshness === 'superseded';

  return {
    baseRevision: baseRev,
    baseAsOfInstant: baseProjection?.evaluation.asOfInstant ?? null,
    baseCommitNumber: meta?.baseCommitNumber ?? null,
    targetRevision: targetRev,
    targetAsOfInstant: targetProjection.evaluation.asOfInstant,
    targetCommitNumber: meta?.targetCommitNumber ?? null,
    scenarioContext: isHistorical ? 'historical' : 'base',
    freshness: targetProjection.evaluation.freshness,
    supersededBy: meta?.supersededBy ?? null,
    visualAntiConflation: ANTI_CONFLATION_CONTRACT,
    stats: {
      added,
      grew,
      shrunk,
      deleted,
      touched,
      unchanged,
      addedLoc,
      removedLoc,
      netLoc: addedLoc - removedLoc,
      unknownLocDiffCount,
      baseCommit: meta?.baseCommitNumber ?? null,
      targetCommit: meta?.targetCommitNumber ?? null,
    },
    entries,
    byFileId,
    deletedBuildings,
    tabularRows,
  };
}

export interface ExternalForgeLink {
  readonly kind: 'external-forge-url';
  readonly relation: 'commit' | 'compare';
  readonly url: string;
  readonly label: string;
  readonly reachabilityState: 'unverified' | 'reachable' | 'unreachable';
  /** trust-and-evidence.md / REQ-013 S2: unreachable external forge URL NEVER falsifies internal project graph! */
  readonly unreachabilityNeverFalsifiesGraph: true;
}

export interface ScreenedCommitProvenance {
  readonly commitNumber: number;
  readonly sha: string;
  readonly shortSha: string;
  readonly iso: string;
  readonly day: string;
  readonly author: string;
  readonly subject: string;
  readonly insertions: number;
  readonly deletions: number;
  readonly filesTouched: number;
  readonly epistemicLabel: 'observed';
  readonly freshness: FreshnessState;
  readonly scenarioContext: ClosedScenarioContext;
  readonly supersededBy: string | null;
  readonly commitLink: ExternalForgeLink | null;
  readonly compareLink: ExternalForgeLink | null;
  readonly tabularRow: {
    readonly commitNumber: number;
    readonly shortSha: string;
    readonly day: string;
    readonly author: string;
    readonly subject: string;
    readonly deltaSummary: string;
    readonly epistemicLabel: 'observed';
    readonly freshness: FreshnessState;
    readonly scenarioContext: ClosedScenarioContext;
    readonly supersededBy: string | null;
    readonly externalCommitUrl: string | null;
    readonly externalCompareUrl: string | null;
  };
}

function sanitizeExternalForgeBaseUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    const clean = `${parsed.origin}${parsed.pathname.replace(/\/+$/u, '')}`;
    return screenTextFailClosed(clean).ok ? clean : null;
  } catch {
    return null;
  }
}

/**
 * Builds SEC-5-screened commit provenance with explicitly typed external forge URLs
 * (`commitLink` and `A..B` `compareLink`), mirrored identically in 3D popovers,
 * tabular view, and machine endpoints (REQ-orrery-map-surface-013 S2).
 */
export function buildScreenedCommitProvenance(
  commit: TimelapseCommitMeta,
  options?: {
    readonly repoWebUrl?: string | null;
    readonly compareBaseSha?: string | null;
    readonly headRevision?: string | null;
    readonly latestFreshness?: FreshnessState;
    readonly reachabilityState?: 'unverified' | 'reachable' | 'unreachable';
  },
): ScreenedCommitProvenance {
  const screenedAuthor = screenTextFailClosed(commit.author || '');
  const screenedSubject = screenTextFailClosed(commit.subject || '');
  const author = screenedAuthor.ok ? screenedAuthor.text : SEC5_WITHHELD_PLACEHOLDER;
  const subject = screenedSubject.ok ? screenedSubject.text : SEC5_WITHHELD_PLACEHOLDER;

  const isLatest = commit.isLatest === true || (options?.headRevision !== undefined && options.headRevision === commit.shortSha);
  const freshness: FreshnessState = isLatest ? (options?.latestFreshness ?? 'fresh') : 'superseded';
  const scenarioContext: ClosedScenarioContext = isLatest ? 'base' : 'historical';
  const supersededBy = isLatest ? null : (commit.supersededBy ?? options?.headRevision ?? null);

  const safeBaseUrl = sanitizeExternalForgeBaseUrl(options?.repoWebUrl);
  const reachabilityState = options?.reachabilityState ?? 'unverified';
  const safeSha = /^[0-9a-f]{7,40}$/iu.test(commit.sha) ? commit.sha : '';
  const safeCompareBase =
    options?.compareBaseSha && /^[0-9a-f]{7,40}$/iu.test(options.compareBaseSha) ? options.compareBaseSha : '';

  const commitLink: ExternalForgeLink | null =
    safeBaseUrl && safeSha
      ? {
          kind: 'external-forge-url',
          relation: 'commit',
          url: `${safeBaseUrl}/commit/${safeSha}`,
          label: `View commit ${commit.shortSha} on external forge`,
          reachabilityState,
          unreachabilityNeverFalsifiesGraph: true,
        }
      : null;

  const compareLink: ExternalForgeLink | null =
    safeBaseUrl && safeSha && safeCompareBase && safeCompareBase !== safeSha
      ? {
          kind: 'external-forge-url',
          relation: 'compare',
          url: `${safeBaseUrl}/compare/${safeCompareBase}...${safeSha}`,
          label: `Compare ${safeCompareBase.slice(0, 7)}..${commit.shortSha} on external forge`,
          reachabilityState,
          unreachabilityNeverFalsifiesGraph: true,
        }
      : null;

  const deltaSummary = `net +${commit.insertions} / -${commit.deletions} LOC (${commit.filesTouched} files)`;

  return {
    commitNumber: commit.commitNumber,
    sha: commit.sha,
    shortSha: commit.shortSha,
    iso: commit.iso,
    day: commit.day,
    author,
    subject,
    insertions: commit.insertions,
    deletions: commit.deletions,
    filesTouched: commit.filesTouched,
    epistemicLabel: 'observed',
    freshness,
    scenarioContext,
    supersededBy,
    commitLink,
    compareLink,
    tabularRow: {
      commitNumber: commit.commitNumber,
      shortSha: commit.shortSha,
      day: commit.day,
      author,
      subject,
      deltaSummary,
      epistemicLabel: 'observed',
      freshness,
      scenarioContext,
      supersededBy,
      externalCommitUrl: commitLink?.url ?? null,
      externalCompareUrl: compareLink?.url ?? null,
    },
  };
}

export interface TransitionFrameDisclosure {
  readonly isTruthClaim: false;
  readonly interpolated: boolean;
  readonly steppingMode: 'discrete' | 'interpolated-transition';
  readonly fromCommitNumber: number;
  readonly toCommitNumber: number;
  readonly label: string;
}

/**
 * RFC9-38 / RFC9-50 transition frame honesty: no interpolated frame is ever a truth claim;
 * `prefers-reduced-motion` switches strictly to discrete stepping.
 */
export function buildTransitionFrameDisclosure(
  fromCommitNumber: number,
  toCommitNumber: number,
  prefersReducedMotion: boolean,
): TransitionFrameDisclosure {
  if (prefersReducedMotion) {
    return {
      isTruthClaim: false,
      interpolated: false,
      steppingMode: 'discrete',
      fromCommitNumber,
      toCommitNumber,
      label: `Discrete step #${fromCommitNumber} -> #${toCommitNumber} (reduced motion; no interpolated frames)`,
    };
  }
  return {
    isTruthClaim: false,
    interpolated: true,
    steppingMode: 'interpolated-transition',
    fromCommitNumber,
    toCommitNumber,
    label: `Transition #${fromCommitNumber} -> #${toCommitNumber} (not a truth claim; RFC9-38)`,
  };
}

export interface HistoryRetentionPolicy {
  readonly retentionWindowDays: number;
  readonly asOfInstant: string;
  readonly policyRef: string;
}

export interface SupersededDrawerAccessResult {
  readonly drawerAccessPermitted: true;
  readonly authorityBasis: 'VIS-6(b)';
  /** RFC6-24 closed scenario context: 'historical' when superseded, 'base' when fresh. */
  readonly scenarioContext: ClosedScenarioContext;
  readonly evaluationRevision: string;
  readonly freshness: FreshnessState;
  readonly supersededBy: string | null;
  readonly retentionStatus: 'within-retention' | 'expired-retained-metadata-only';
  readonly evidenceBodyAvailable: boolean;
  readonly epistemicLabel: EpistemicLabel;
  readonly unknownReason: UnknownReason | null;
  readonly disclosure: string;
}

/**
 * Enforces RFC9-41 evidence retention policy AND VIS-6(b) superseded drawer/query access:
 * - Superseded evaluations always permit read-only drawer & query access within closed context `'historical'`
 *   (`RFC6-24`), explicitly naming the superseding evaluation.
 * - Expired or invalid retention intervals fail closed to `'expired-retained-metadata-only'` + canonical
 *   RFC2-24 `'missing-evidence'` without fabricating metrics.
 */
export function evaluateHistoryRetentionAndSupersededDrawer(input: {
  readonly evaluationRevision: string;
  readonly evaluationCapturedAt: string;
  readonly freshness: FreshnessState;
  readonly supersededBy: string | null;
  readonly retentionPolicy: HistoryRetentionPolicy;
}): SupersededDrawerAccessResult {
  const scenarioContext: ClosedScenarioContext = input.freshness === 'superseded' ? 'historical' : 'base';
  const windowDays = input.retentionPolicy.retentionWindowDays;
  const capturedMs = Date.parse(input.evaluationCapturedAt);
  const asOfMs = Date.parse(input.retentionPolicy.asOfInstant);
  const validPolicy = Number.isFinite(windowDays) && windowDays >= 0;
  const ageDays =
    Number.isFinite(capturedMs) && Number.isFinite(asOfMs)
      ? Math.max(0, (asOfMs - capturedMs) / 86_400_000)
      : Number.POSITIVE_INFINITY;
  const expired = !validPolicy || ageDays > windowDays;
  const supersedingName = input.supersededBy?.trim() || 'unrecorded-superseding-evaluation';

  if (expired) {
    return {
      drawerAccessPermitted: true,
      authorityBasis: 'VIS-6(b)',
      scenarioContext,
      evaluationRevision: input.evaluationRevision,
      freshness: input.freshness,
      supersededBy: input.supersededBy,
      retentionStatus: 'expired-retained-metadata-only',
      evidenceBodyAvailable: false,
      epistemicLabel: 'unknown',
      unknownReason: 'missing-evidence',
      disclosure: `VIS-6(b) superseded drawer access permitted in closed context '${scenarioContext}' (superseded by ${supersedingName}); detailed evidence logs expired past ${validPolicy ? `${windowDays}d` : 'invalid'} retention policy (${input.retentionPolicy.policyRef}) -> Unknown (missing-evidence).`,
    };
  }

  return {
    drawerAccessPermitted: true,
    authorityBasis: 'VIS-6(b)',
    scenarioContext,
    evaluationRevision: input.evaluationRevision,
    freshness: input.freshness,
    supersededBy: input.supersededBy,
    retentionStatus: 'within-retention',
    evidenceBodyAvailable: true,
    epistemicLabel: 'observed',
    unknownReason: null,
    disclosure:
      input.freshness === 'superseded'
        ? `VIS-6(b) superseded drawer access permitted within ${windowDays}d retention policy in closed context 'historical' (Observed · superseded by ${supersedingName}).`
        : `Evaluation within ${windowDays}d retention policy (${input.retentionPolicy.policyRef}).`,
  };
}
