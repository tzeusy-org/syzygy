import { lineCount } from '@syzygy/polaris-generation-core/live';
import { isRecord } from '@syzygy/support';
import { CENSUS_LISTED_LIMIT } from './census.js';
import { collectCitations } from './check-derive.js';
import { list } from './check-model.js';
import { unconsentedClass } from './class-gate.js';
import { secretOrUnder, setApartPath } from './derive.js';
import { COMPOSE_FILE, GITHUB_ACTIONS_WORKFLOW, KUBERNETES_MANIFEST, NPM_PACKAGE_MANIFEST, PYTHON_PROJECT_MANIFEST, TERRAFORM_CONFIGURATION } from './derive-rules.js';
import type { TreeEntry } from './git-object-reader.js';
import type { ManifestFact, ManifestFacts } from './manifest-facts.js';
import { citationReach, type ReachInputs } from './review-reach.js';
import { secretPathOf } from './screen.js';
import { modelIndex } from './system-model.js';

type Doc = Readonly<Record<string, unknown>>;
type Range = readonly [start: number, end: number];
type Recognizer = { readonly rule: string; readonly ruleVersion: number };
type RedisClient = 'redis' | 'ioredis';

type Signal =
  | { readonly kind: 'cron-script'; readonly path: string }
  | ({ readonly kind: 'workflow-schedule'; readonly path: string; readonly lines: Range } & Recognizer)
  | ({ readonly kind: 'redis-client'; readonly path: string; readonly lines: Range; readonly name: RedisClient } & Recognizer)
  | ({ readonly kind: 'withheld-infrastructure'; readonly path: string } & Recognizer);
type AvailableSignal = Exclude<Signal, { kind: 'withheld-infrastructure' }>;
type AdviceRow =
  | (AvailableSignal & { readonly label: 'Inferred'; readonly advice: 'missing-model' | null })
  | (Extract<Signal, { kind: 'withheld-infrastructure' }> & { readonly label: 'Unknown'; readonly reason: 'excluded-content' });
type PartialReason = 'manifest-facts-unavailable' | 'manifest-coverage-partial' | 'candidate-paths-withheld';

export type SystemMapCandidateAdvice =
  | { readonly state: 'unknown'; readonly reason: 'source-uncaptured-or-unreachable'; readonly measured: null; readonly omitted: null; readonly rows: readonly [] }
  | { readonly state: 'available' | 'partial'; readonly scopeReasons: readonly PartialReason[]; readonly measured: number; readonly omitted: number; readonly rows: readonly AdviceRow[] };

const CRON_SCRIPT = /^cron\/[A-Za-z0-9_-]{1,128}\.sh$/u;
const REDIS_MODEL_TYPES = new Set(['service', 'external', 'cache', 'database', 'queue', 'store']);
const INFRASTRUCTURE_RULES = new Set<string>([COMPOSE_FILE.id, KUBERNETES_MANIFEST.id, TERRAFORM_CONFIGURATION.id]);
const MANIFEST_RULES = new Set<string>([...INFRASTRUCTURE_RULES, GITHUB_ACTIONS_WORKFLOW.id, NPM_PACKAGE_MANIFEST.id, PYTHON_PROJECT_MANIFEST.id]);
const WITHHELD_BODIES = new Set(['secret-detector-match', 'active-content', 'redacted-body']);

function manifestSignal(fact: ManifestFact): Signal | undefined {
  const { path, lines, rule, ruleVersion } = fact;
  if (fact.fact === 'workflow-trigger' && fact['event'] === 'schedule'
    && rule === GITHUB_ACTIONS_WORKFLOW.id && ruleVersion === GITHUB_ACTIONS_WORKFLOW.version) {
    return { kind: 'workflow-schedule', path, lines, rule, ruleVersion };
  }
  if (fact.fact !== 'dependency' || (fact['name'] !== 'redis' && fact['name'] !== 'ioredis')) return undefined;
  const npm = rule === NPM_PACKAGE_MANIFEST.id && ruleVersion === NPM_PACKAGE_MANIFEST.version && fact['section'] === 'dependencies';
  const python = rule === PYTHON_PROJECT_MANIFEST.id && ruleVersion === PYTHON_PROJECT_MANIFEST.version && fact['section'] === 'project.dependencies';
  return npm || python ? { kind: 'redis-client', path, lines, rule, ruleVersion, name: fact['name'] } : undefined;
}

function manifestSignals(manifest: Extract<ManifestFacts, { state: 'derived' }>): Signal[] {
  const signals = manifest.facts.flatMap((fact) => {
    const signal = manifestSignal(fact);
    return signal === undefined ? [] : [signal];
  });
  for (const { rule, ruleVersion, files } of manifest.recognizers) {
    if (!INFRASTRUCTURE_RULES.has(rule)) continue;
    for (const file of files) {
      if (file.unknownReason !== null && WITHHELD_BODIES.has(file.unknownReason)) {
        signals.push({ kind: 'withheld-infrastructure', path: file.path, rule, ruleVersion });
      }
    }
  }
  return signals;
}

type SignalKey = readonly [path: string, start: number, end: number, kind: string, rule: string, version: number, name: string];
const signalKey = (signal: Signal): SignalKey => [
  signal.path, ...('lines' in signal ? signal.lines : [0, 0] as const), signal.kind,
  'rule' in signal ? signal.rule : '', 'ruleVersion' in signal ? signal.ruleVersion : 0, 'name' in signal ? signal.name : '',
];
const byText = (left: string, right: string): number => left < right ? -1 : left > right ? 1 : 0;
const byKey = (left: SignalKey, right: SignalKey): number =>
  byText(left[0], right[0]) || left[1] - right[1] || left[2] - right[2] || byText(left[3], right[3])
  || byText(left[4], right[4]) || left[5] - right[5] || byText(left[6], right[6]);

function pathAdmitted(path: string, { screen, consented }: ReachInputs, isSecretPath: (value: string) => boolean): boolean {
  try {
    return screen.screenPath(path) === undefined && screen.contentClass(path) === 'code-content'
      && unconsentedClass('code-content', consented) === undefined && !secretOrUnder(path.split('/'), isSecretPath)
      && screen.screenBody(path) === undefined;
  } catch {
    return false;
  }
}

function citedRanges(doc: Doc, paths: ReadonlySet<string>, reach: ReachInputs) {
  const lineCounts = new Map<string, number>();
  const admittedRange = (citation: Doc): { readonly path: string; readonly range: Range } | undefined => {
    const path = citation['path'], start = citation['startLine'], end = citation['endLine'];
    if (typeof path !== 'string' || !paths.has(path) || typeof start !== 'number' || typeof end !== 'number' || start < 1 || end < start) return;
    const blob = reach.admitted.get(path);
    if (blob === undefined) return;
    const lines = lineCounts.get(path) ?? blob.retainedLines?.length ?? lineCount(blob.raw);
    lineCounts.set(path, lines);
    if (end > lines) return;
    try {
      if (citationReach(citation, reach) === 'reaches-review') return { path, range: [start, end] };
    } catch {
      return;
    }
  };
  const cited = new Map<string, Range[]>();
  for (const { value } of collectCitations(doc)) {
    const span = admittedRange(value);
    if (span === undefined) continue;
    const ranges = cited.get(span.path) ?? [];
    ranges.push(span.range);
    cited.set(span.path, ranges);
  }
  const model = new Map<string, { readonly type: string; readonly range: Range }[]>();
  for (const { element } of modelIndex(doc).elements) {
    const type = element['type'];
    if (typeof type !== 'string' || (type !== 'job' && !REDIS_MODEL_TYPES.has(type))) continue;
    for (const citation of list(element['citations']).filter(isRecord)) {
      const span = admittedRange(citation);
      if (span === undefined) continue;
      const ranges = model.get(span.path) ?? [];
      ranges.push({ type, range: span.range });
      model.set(span.path, ranges);
    }
  }
  return { cited, model };
}

const covers = (range: Range, signal: AvailableSignal): boolean =>
  !('lines' in signal) || (range[0] <= signal.lines[0] && range[1] >= signal.lines[1]);

/** Report-only hints over inputs the ordinary check already derived. */
export function systemMapCandidateAdvice(
  doc: Doc, entries: readonly Pick<TreeEntry, 'path' | 'mode'>[] | undefined, manifest: ManifestFacts | undefined, reach: ReachInputs,
): SystemMapCandidateAdvice {
  if (entries === undefined) return { state: 'unknown', reason: 'source-uncaptured-or-unreachable', measured: null, omitted: null, rows: [] };
  const fromManifest = manifest?.state === 'derived' ? manifestSignals(manifest) : [];
  const manifestPaths = new Set(fromManifest.map(({ path }) => path));
  const isSecretPath = secretPathOf(reach.screen);
  const admitted = new Set<string>();
  const cron: Signal[] = [];
  const scopeReasons: PartialReason[] = [];
  let withheld = false;
  for (const { path, mode } of entries) {
    const isCron = CRON_SCRIPT.test(path);
    if ((!isCron && !manifestPaths.has(path)) || (mode !== '100644' && mode !== '100755') || (isCron && setApartPath(path))) continue;
    if (!pathAdmitted(path, reach, isSecretPath)) {
      withheld = true;
      continue;
    }
    admitted.add(path);
    if (isCron) cron.push({ kind: 'cron-script', path });
  }
  if (manifest?.state !== 'derived') scopeReasons.push('manifest-facts-unavailable');
  else if (manifest.factsNotListed > 0 || manifest.recognizers.some((entry) => MANIFEST_RULES.has(entry.rule)
    && (entry.unknown > 0 || entry.filesNotListed > 0 || entry.valuesLeftOut > 0 || entry.secretPathsLeftOut > 0))) {
    scopeReasons.push('manifest-coverage-partial');
  }
  if (withheld) scopeReasons.push('candidate-paths-withheld');
  const candidates = new Map<string, { readonly key: SignalKey; readonly signal: Signal }>();
  for (const signal of [...cron, ...fromManifest.filter(({ path }) => admitted.has(path))]) {
    const key = signalKey(signal);
    candidates.set(JSON.stringify(key), { key, signal });
  }
  const displayed = [...candidates.values()].sort((left, right) => byKey(left.key, right.key)).slice(0, CENSUS_LISTED_LIMIT);
  const usablePaths = new Set(displayed.flatMap(({ signal }) => signal.kind === 'withheld-infrastructure' ? [] : [signal.path]));
  const support = citedRanges(doc, usablePaths, reach);
  const rows = displayed.map(({ signal }): AdviceRow => {
    if (signal.kind === 'withheld-infrastructure') return { ...signal, label: 'Unknown', reason: 'excluded-content' };
    const cited = support.cited.get(signal.path)?.some((range) => covers(range, signal)) === true;
    const represented = support.model.get(signal.path)?.some(({ type, range }) =>
      (signal.kind === 'redis-client' ? REDIS_MODEL_TYPES.has(type) : type === 'job') && covers(range, signal)) === true;
    return { ...signal, label: 'Inferred', advice: cited && !represented ? 'missing-model' : null };
  });
  return { state: scopeReasons.length === 0 ? 'available' : 'partial', scopeReasons, measured: candidates.size, omitted: candidates.size - rows.length, rows };
}
