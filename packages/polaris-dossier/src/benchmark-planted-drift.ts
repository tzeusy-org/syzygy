import { createHash } from 'node:crypto';
import type { LocalDocsAndCode } from '@syzygy/polaris-generation-core/live';
import { deriveDocsAndCode, type DocsAndCode } from './doc-references.js';
import type { TreeEntry, VerifiedBlob } from './git-object-reader.js';
import { deriveLimits } from './limits.js';
import type { DossierScreen } from './screen.js';

/** Additive R1 benchmark planted-drift fixture and deterministic scorer (syzygy-5dhm.121, pursuit move R24 slice 3).
 *
 * Lives cleanly outside all five frozen protocol manifests (`protocol-freeze-v3.json`, `protocol-freeze-v4-r5.json`,
 * `tightening-schedule-freeze-v1.json`, `budget-aggregation-freeze-v1.json`, `panel-calibration-freeze-v1.json`) and outside the
 * pinned corpus kit (`synthetic-shapes.testkit.ts`).
 *
 * Provides:
 * 1. `PLANTED_DRIFT_FIXTURE`: a deterministic synthetic repository paired with a closed ground-truth set of 10 planted drift rows
 *    across all three R24 surfaces (references, configuration defaults, CLI commands & flags) and 6 true-negative control rows.
 * 2. `scorePlantedDrift`: a pure, deterministic R1 scorer over a dossier's `docsAndCode` machine member that reports `found / total`
 *    (recall), `falsePositives` & `precision`, `controlsViolated`, per-row match provenance, and per-class epistemic standing
 *    (a drift class whose measured precision falls below `precisionBound` is labelled `inferred`, not `observed` — syzygy-5dhm.107).
 * 3. `runPlantedDriftBenchmark`: runs the real deterministic `deriveLimits` + `deriveDocsAndCode` pipeline over a synthetic fixture
 *    under a bound `DossierScreen` and scores the result. */

export const PLANTED_DRIFT_SCORE_FORMAT = 'polaris-benchmark-planted-drift/1' as const;
export const DEFAULT_PRECISION_BOUND = 0.9;

export type DriftSurface = 'reference' | 'configuration-default' | 'command-flag';
export type DriftOutcome = 'disagrees' | 'document-only' | 'code-only';
export type ControlOutcome = 'resolves' | 'agrees';

export interface PlantedDriftRow {
  readonly id: string;
  readonly surface: DriftSurface;
  readonly outcome: DriftOutcome;
  /** The documented/observed key, path, identifier, command or flag name. */
  readonly key: string;
  /** Required sub-kind for `reference` (`path` | `identifier`) or `command-flag` (`command` | `flag`). */
  readonly subKind?: 'path' | 'identifier' | 'command' | 'flag';
  readonly document?: string;
  readonly codePath?: string;
  readonly docValue?: string;
  readonly codeValue?: string;
}

export interface PlantedControlRow {
  readonly id: string;
  readonly surface: DriftSurface;
  readonly expectedOutcome: ControlOutcome;
  readonly key: string;
  readonly subKind?: 'path' | 'identifier' | 'command' | 'flag';
  readonly document?: string;
  readonly codePath?: string;
}

export interface PlantedDriftFixture {
  readonly name: string;
  readonly repositoryId: string;
  readonly files: ReadonlyMap<string, string>;
  readonly plantedDrift: readonly PlantedDriftRow[];
  readonly plantedControls: readonly PlantedControlRow[];
}

export interface ReportedDriftRow {
  readonly rowId: string;
  readonly surface: DriftSurface;
  readonly outcome: DriftOutcome;
  readonly key: string;
  readonly subKind: 'path' | 'identifier' | 'command' | 'flag' | 'config';
  readonly document: string | null;
  readonly codePath: string | null;
  readonly docValue: string | null;
  readonly codeValue: string | null;
}

export interface PlantedDriftRowResult {
  readonly plantedId: string;
  readonly surface: DriftSurface;
  readonly outcome: DriftOutcome;
  readonly key: string;
  readonly found: boolean;
  readonly matchedRowId: string | null;
}

export interface PlantedControlRowResult {
  readonly controlId: string;
  readonly surface: DriftSurface;
  readonly key: string;
  readonly expectedOutcome: ControlOutcome;
  readonly satisfied: boolean;
  readonly falselyReportedAsDrift: boolean;
}

export interface DriftClassMetrics {
  readonly outcome: DriftOutcome;
  readonly planted: number;
  readonly found: number;
  readonly falsePositives: number;
  readonly recall: number | null;
  readonly precision: number | null;
  /** Per syzygy-5dhm.107: a drift class whose measured precision is below `precisionBound` is labelled `inferred`, not `observed`. */
  readonly epistemicStanding: 'observed' | 'inferred' | 'unknown';
}

export type PlantedDriftScore =
  | {
      readonly format: typeof PLANTED_DRIFT_SCORE_FORMAT;
      readonly state: 'scored';
      readonly fixtureName: string;
      readonly precisionBound: number;
      readonly found: number;
      readonly total: number;
      readonly recall: number | null;
      readonly reportedDrift: number;
      readonly falsePositives: number;
      readonly precision: number | null;
      readonly controlsSatisfied: number;
      readonly controlsTotal: number;
      readonly controlsViolated: number;
      readonly byClass: Readonly<Record<DriftOutcome, DriftClassMetrics>>;
      readonly plantedResults: readonly PlantedDriftRowResult[];
      readonly controlResults: readonly PlantedControlRowResult[];
      readonly falsePositiveRows: readonly ReportedDriftRow[];
    }
  | {
      readonly format: typeof PLANTED_DRIFT_SCORE_FORMAT;
      readonly state: 'unknown';
      readonly fixtureName: string;
      readonly why: string;
      readonly found: 0;
      readonly total: number;
    };

export const PLANTED_DRIFT_ROWS: readonly PlantedDriftRow[] = [
  { id: 'drift-path-doc-only', surface: 'reference', subKind: 'path', outcome: 'document-only', key: 'src/legacy_runner.ts', document: 'README.md' },
  { id: 'drift-ident-doc-only', surface: 'reference', subKind: 'identifier', outcome: 'document-only', key: 'runLegacySync()', document: 'README.md' },
  { id: 'drift-config-disagrees', surface: 'configuration-default', outcome: 'disagrees', key: 'MAX_BATCH_SIZE', document: 'docs/configuration.md', codePath: 'src/defaults.ts', docValue: '250', codeValue: '100' },
  { id: 'drift-config-code-only', surface: 'configuration-default', outcome: 'code-only', key: 'RETRY_LIMIT', codePath: 'src/defaults.ts' },
  { id: 'drift-config-doc-only', surface: 'configuration-default', outcome: 'document-only', key: 'DEPRECATED_TIMEOUT', document: 'docs/configuration.md' },
  { id: 'drift-flag-disagrees', surface: 'command-flag', subKind: 'flag', outcome: 'disagrees', key: '--port', document: 'docs/cli.md', codePath: 'src/cli.ts', docValue: '9000', codeValue: '8080' },
  { id: 'drift-flag-doc-only', surface: 'command-flag', subKind: 'flag', outcome: 'document-only', key: '--legacy-mode', document: 'docs/cli.md' },
  { id: 'drift-flag-code-only', surface: 'command-flag', subKind: 'flag', outcome: 'code-only', key: '--strict-verify', codePath: 'src/cli.ts' },
  { id: 'drift-cmd-doc-only', surface: 'command-flag', subKind: 'command', outcome: 'document-only', key: 'purge', document: 'docs/cli.md' },
  { id: 'drift-cmd-code-only', surface: 'command-flag', subKind: 'command', outcome: 'code-only', key: 'reindex', codePath: 'src/cli.ts' },
];

export const PLANTED_CONTROL_ROWS: readonly PlantedControlRow[] = [
  { id: 'ctrl-path-resolves', surface: 'reference', subKind: 'path', expectedOutcome: 'resolves', key: 'src/cli.ts', document: 'README.md' },
  { id: 'ctrl-ident-resolves', surface: 'reference', subKind: 'identifier', expectedOutcome: 'resolves', key: 'startServer()', document: 'README.md' },
  { id: 'ctrl-config-agrees', surface: 'configuration-default', expectedOutcome: 'agrees', key: 'DEFAULT_TIMEOUT', document: 'docs/configuration.md', codePath: 'src/defaults.ts' },
  { id: 'ctrl-config-yaml-agrees', surface: 'configuration-default', expectedOutcome: 'agrees', key: 'service.workers', document: 'docs/configuration.md', codePath: 'values.yaml' },
  { id: 'ctrl-flag-agrees', surface: 'command-flag', subKind: 'flag', expectedOutcome: 'agrees', key: '--host', document: 'docs/cli.md', codePath: 'src/cli.ts' },
  { id: 'ctrl-cmd-resolves', surface: 'command-flag', subKind: 'command', expectedOutcome: 'resolves', key: 'serve', document: 'docs/cli.md', codePath: 'src/cli.ts' },
];

/** Deterministic synthetic repository containing 10 planted drift rows and 6 true-negative controls across all R24 surfaces. */
export const PLANTED_DRIFT_FIXTURE: PlantedDriftFixture = {
  name: 'synthetic-planted-drift-cli',
  repositoryId: 'synthetic:planted-drift-cli',
  files: new Map<string, string>([
    ['package.json', '{"name": "driftwatch", "version": "0.1.0"}\n'],
    ['README.md', [
      '# Driftwatch CLI',
      '',
      'Entry point: `src/cli.ts` calls `startServer()`.',
      'Legacy notes: `src/legacy_runner.ts` and `runLegacySync()` are listed here.',
      'See [CLI reference](docs/cli.md) and [Configuration](docs/configuration.md).',
      '',
    ].join('\n')],
    ['docs/configuration.md', [
      '# Configuration',
      '',
      '| Key | Default | Description |',
      '| --- | --- | --- |',
      '| DEFAULT_TIMEOUT | 30 | Request timeout in seconds |',
      '| MAX_BATCH_SIZE | 250 | Maximum items per batch |',
      '| DEPRECATED_TIMEOUT | 60 | Removed timeout option |',
      '| service.workers | 4 | Worker threads |',
      '',
    ].join('\n')],
    ['docs/cli.md', [
      '# CLI Reference',
      '',
      '| Command | Description |',
      '| --- | --- |',
      '| `serve` | Start the HTTP server |',
      '| `purge` | Remove cached entries |',
      '',
      '| Flag | Default | Description |',
      '| --- | --- | --- |',
      '| `--host` | `"127.0.0.1"` | Bind address |',
      '| `--port` | `9000` | Listen port |',
      '| `--legacy-mode` | - | Legacy compatibility mode |',
      '',
    ].join('\n')],
    ['values.yaml', [
      'service:',
      '  workers: 4',
      '',
    ].join('\n')],
    ['src/defaults.ts', [
      'export const DEFAULT_TIMEOUT = 30;',
      'export const MAX_BATCH_SIZE = 100;',
      'export const RETRY_LIMIT = 5;',
      '',
    ].join('\n')],
    ['src/cli.ts', [
      'export function startServer(): void {}',
      '',
      'export function registerCli(program: { command: (s: string) => void; option: (f: string, d: string, v?: unknown) => void }): void {',
      '  program.command(\'serve\');',
      '  program.command(\'reindex\');',
      '  program.option(\'--host <addr>\', \'Bind address\', \'127.0.0.1\');',
      '  program.option(\'--port <n>\', \'Listen port\', 8080);',
      '  program.option(\'--strict-verify\', \'Fail closed\');',
      '}',
      '',
    ].join('\n')],
  ]),
  plantedDrift: PLANTED_DRIFT_ROWS,
  plantedControls: PLANTED_CONTROL_ROWS,
};

const DRIFT_OUTCOMES: readonly DriftOutcome[] = ['disagrees', 'document-only', 'code-only'];

function collectReportedDrift(member: Extract<DocsAndCode | LocalDocsAndCode, { state: 'derived' }>): ReportedDriftRow[] {
  const out: ReportedDriftRow[] = [];
  for (const row of member.rows) {
    if (row.outcome !== 'document-only') continue;
    out.push({
      rowId: row.id,
      surface: 'reference',
      outcome: 'document-only',
      key: row.value,
      subKind: row.form,
      document: row.document,
      codePath: null,
      docValue: null,
      codeValue: null,
    });
  }
  const cfg = member.configurationDefaults;
  if (cfg !== undefined && cfg.state === 'derived') {
    for (const row of cfg.rows) {
      if (row.outcome !== 'disagrees' && row.outcome !== 'document-only' && row.outcome !== 'code-only') continue;
      out.push({
        rowId: row.id,
        surface: 'configuration-default',
        outcome: row.outcome,
        key: row.key,
        subKind: 'config',
        document: row.doc?.document ?? null,
        codePath: row.code?.path ?? null,
        docValue: row.doc?.value ?? null,
        codeValue: row.code?.value ?? null,
      });
    }
  }
  const cmd = member.commandsAndFlags;
  if (cmd !== undefined && cmd.state === 'derived') {
    for (const row of cmd.rows) {
      if (row.outcome !== 'disagrees' && row.outcome !== 'document-only' && row.outcome !== 'code-only') continue;
      out.push({
        rowId: row.id,
        surface: 'command-flag',
        outcome: row.outcome,
        key: row.name,
        subKind: row.kind,
        document: row.doc?.document ?? null,
        codePath: row.code?.path ?? null,
        docValue: row.doc?.value ?? null,
        codeValue: row.code?.value ?? null,
      });
    }
  }
  return out;
}

function matchesPlanted(planted: PlantedDriftRow, reported: ReportedDriftRow): boolean {
  if (planted.surface !== reported.surface) return false;
  if (planted.outcome !== reported.outcome) return false;
  if (planted.key !== reported.key) return false;
  if (planted.subKind !== undefined && planted.subKind !== reported.subKind) return false;
  if (planted.document !== undefined && planted.document !== reported.document) return false;
  if (planted.codePath !== undefined && planted.codePath !== reported.codePath) return false;
  if (planted.docValue !== undefined && planted.docValue !== reported.docValue) return false;
  if (planted.codeValue !== undefined && planted.codeValue !== reported.codeValue) return false;
  return true;
}

function controlSatisfied(control: PlantedControlRow, member: Extract<DocsAndCode | LocalDocsAndCode, { state: 'derived' }>): boolean {
  if (control.surface === 'reference') {
    return member.rows.some((r) =>
      r.outcome === control.expectedOutcome
      && r.value === control.key
      && (control.subKind === undefined || r.form === control.subKind)
      && (control.document === undefined || r.document === control.document));
  }
  if (control.surface === 'configuration-default') {
    const cfg = member.configurationDefaults;
    if (cfg === undefined || cfg.state !== 'derived') return false;
    return cfg.rows.some((r) =>
      r.outcome === control.expectedOutcome
      && r.key === control.key
      && (control.document === undefined || r.doc?.document === control.document)
      && (control.codePath === undefined || r.code?.path === control.codePath));
  }
  const cmd = member.commandsAndFlags;
  if (cmd === undefined || cmd.state !== 'derived') return false;
  return cmd.rows.some((r) =>
    r.outcome === control.expectedOutcome
    && r.name === control.key
    && (control.subKind === undefined || r.kind === control.subKind)
    && (control.document === undefined || r.doc?.document === control.document)
    && (control.codePath === undefined || r.code?.path === control.codePath));
}

function controlFalselyDrifted(control: PlantedControlRow, reported: readonly ReportedDriftRow[]): boolean {
  return reported.some((r) =>
    r.surface === control.surface
    && r.key === control.key
    && (control.subKind === undefined || r.subKind === control.subKind));
}

/** Pure, deterministic R1 benchmark scorer over a dossier's `docsAndCode` machine member against planted drift ground truth. */
export function scorePlantedDrift(
  docsAndCode: DocsAndCode | LocalDocsAndCode | undefined,
  fixture: Pick<PlantedDriftFixture, 'name' | 'plantedDrift' | 'plantedControls'> = PLANTED_DRIFT_FIXTURE,
  options: { readonly precisionBound?: number } = {},
): PlantedDriftScore {
  const precisionBound = options.precisionBound ?? DEFAULT_PRECISION_BOUND;
  if (!Number.isFinite(precisionBound) || precisionBound <= 0 || precisionBound > 1) {
    throw new Error(`planted-drift scorer: precisionBound must be in (0, 1], got ${String(precisionBound)}`);
  }
  if (docsAndCode === undefined || docsAndCode.state !== 'derived') {
    return {
      format: PLANTED_DRIFT_SCORE_FORMAT,
      state: 'unknown',
      fixtureName: fixture.name,
      why: docsAndCode === undefined ? 'docsAndCode member is absent' : docsAndCode.why,
      found: 0,
      total: fixture.plantedDrift.length,
    };
  }
  const requiredSurfaces = new Set<DriftSurface>([
    ...fixture.plantedDrift.map((p) => p.surface),
    ...fixture.plantedControls.map((c) => c.surface),
  ]);
  if (requiredSurfaces.has('configuration-default') && docsAndCode.configurationDefaults?.state === 'unknown') {
    return {
      format: PLANTED_DRIFT_SCORE_FORMAT,
      state: 'unknown',
      fixtureName: fixture.name,
      why: `configurationDefaults is unknown: ${docsAndCode.configurationDefaults.why}`,
      found: 0,
      total: fixture.plantedDrift.length,
    };
  }
  if (requiredSurfaces.has('command-flag') && docsAndCode.commandsAndFlags?.state === 'unknown') {
    return {
      format: PLANTED_DRIFT_SCORE_FORMAT,
      state: 'unknown',
      fixtureName: fixture.name,
      why: `commandsAndFlags is unknown: ${docsAndCode.commandsAndFlags.why}`,
      found: 0,
      total: fixture.plantedDrift.length,
    };
  }

  const reported = collectReportedDrift(docsAndCode);
  const consumedReported = new Set<number>();
  const plantedResults: PlantedDriftRowResult[] = [];

  for (const planted of fixture.plantedDrift) {
    let matchedIdx = -1;
    for (let i = 0; i < reported.length; i++) {
      if (consumedReported.has(i)) continue;
      if (matchesPlanted(planted, reported[i]!)) { matchedIdx = i; break; }
    }
    if (matchedIdx >= 0) {
      consumedReported.add(matchedIdx);
      plantedResults.push({
        plantedId: planted.id,
        surface: planted.surface,
        outcome: planted.outcome,
        key: planted.key,
        found: true,
        matchedRowId: reported[matchedIdx]!.rowId,
      });
    } else {
      plantedResults.push({
        plantedId: planted.id,
        surface: planted.surface,
        outcome: planted.outcome,
        key: planted.key,
        found: false,
        matchedRowId: null,
      });
    }
  }

  const falsePositiveRows = reported.filter((_, idx) => !consumedReported.has(idx));
  const controlResults: PlantedControlRowResult[] = fixture.plantedControls.map((control) => ({
    controlId: control.id,
    surface: control.surface,
    key: control.key,
    expectedOutcome: control.expectedOutcome,
    satisfied: controlSatisfied(control, docsAndCode),
    falselyReportedAsDrift: controlFalselyDrifted(control, reported),
  }));

  const found = plantedResults.filter((r) => r.found).length;
  const total = fixture.plantedDrift.length;
  const falsePositives = falsePositiveRows.length;
  const reportedDrift = reported.length;
  const recall = total === 0 ? null : found / total;
  const precision = reportedDrift === 0 ? null : found / reportedDrift;
  const controlsSatisfied = controlResults.filter((c) => c.satisfied && !c.falselyReportedAsDrift).length;
  const controlsViolated = controlResults.filter((c) => c.falselyReportedAsDrift).length;

  const byClass = Object.fromEntries(DRIFT_OUTCOMES.map((outcome) => {
    const classPlanted = plantedResults.filter((r) => r.outcome === outcome);
    const classFound = classPlanted.filter((r) => r.found).length;
    const classFp = falsePositiveRows.filter((r) => r.outcome === outcome).length;
    const classReported = classFound + classFp;
    const classRecall = classPlanted.length === 0 ? null : classFound / classPlanted.length;
    const classPrecision = classReported === 0 ? null : classFound / classReported;
    const epistemicStanding: 'observed' | 'inferred' | 'unknown' = classPrecision === null
      ? 'unknown'
      : classPrecision >= precisionBound ? 'observed' : 'inferred';
    const metrics: DriftClassMetrics = {
      outcome,
      planted: classPlanted.length,
      found: classFound,
      falsePositives: classFp,
      recall: classRecall,
      precision: classPrecision,
      epistemicStanding,
    };
    return [outcome, metrics];
  })) as Record<DriftOutcome, DriftClassMetrics>;

  return {
    format: PLANTED_DRIFT_SCORE_FORMAT,
    state: 'scored',
    fixtureName: fixture.name,
    precisionBound,
    found,
    total,
    recall,
    reportedDrift,
    falsePositives,
    precision,
    controlsSatisfied,
    controlsTotal: fixture.plantedControls.length,
    controlsViolated,
    byClass,
    plantedResults,
    controlResults,
    falsePositiveRows,
  };
}

function gitBlobSha1(body: string): string {
  const bytes = Buffer.from(body, 'utf8');
  return createHash('sha1').update(`blob ${bytes.byteLength}\0`).update(bytes).digest('hex');
}

/** Run the deterministic `deriveLimits` + `deriveDocsAndCode` pipeline over a synthetic planted-drift fixture under a bound screen
 * and return both the derived `docsAndCode` member and its R1 benchmark score. */
export async function runPlantedDriftBenchmark(
  screen: DossierScreen,
  consented: readonly string[] | null,
  fixture: PlantedDriftFixture = PLANTED_DRIFT_FIXTURE,
  options: { readonly precisionBound?: number } = {},
): Promise<{ readonly docsAndCode: DocsAndCode; readonly score: PlantedDriftScore }> {
  const entries: TreeEntry[] = [...fixture.files.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([filePath, body]) => ({ path: filePath, mode: '100644', type: 'blob', id: gitBlobSha1(body) }));
  const byPath = new Map(entries.map((e) => [e.path, e]));

  const read = async (filePath: string): Promise<VerifiedBlob> => {
    const body = fixture.files.get(filePath);
    const entry = byPath.get(filePath);
    if (body === undefined || entry === undefined) throw new Error(`planted-drift fixture: unknown path ${filePath}`);
    return { path: filePath, mode: entry.mode, id: entry.id, bytes: Buffer.from(body, 'utf8') };
  };
  const readMany = async (paths: readonly string[]): Promise<readonly VerifiedBlob[]> => Promise.all(paths.map(read));

  const limits = await deriveLimits({ entries, screen, consented, readMany });
  const docsAndCode = await deriveDocsAndCode({ entries, screen, consented, read, limits, commandsAndFlags: true });
  const score = scorePlantedDrift(docsAndCode, fixture, options);
  return { docsAndCode, score };
}
