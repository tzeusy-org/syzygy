import { bodyLines, spanTouchesWithheld, type EvidenceAnchor, type LocalDerivedStructure } from '@syzygy/polaris-generation-core/live';
import { isRecord } from '@syzygy/support';
import { collectBlocks, collectCitations, type Citation, type SubjectBlock } from './check-derive.js';
import { CHART_MEASURES, chartDrafts, type ChartCountScope, type ChartDraft, type ChartHome, type ChartLiteralScope, type ChartValue } from './chart-draft.js';
import { declaredChartLimits, sameChartSetting } from './chart-literal.js';
import type { QuantitativeLiteralAnchor } from '@syzygy/polaris-generation-core/live';
import { chartQuantity, type ChartQuantity } from './chart-quantity.js';
import { type CheckFinding, list } from './check-model.js';
import { unconsentedClass } from './class-gate.js';
import { TOP_LEVEL_UNIT } from './derive-rules.js';
import { secretOrUnder, vendoredOrGeneratedPath, type TreeFacts } from './derive.js';
import type { CurrencyPolicy } from './derived-record.js';
import { MANIFEST_PATH_LIMIT } from './manifest-facts.js';
import { secretPathOf, type DossierScreen } from './screen.js';
import { citationIdsOf, isUncitedJudgement, isWithheldItem, type SpanStanding } from './withheld-items.js';

export type ChartUnknownReason =
  | 'excluded-content' | 'challenge-suspended' | 'contradicted-pending-adjudication'
  | 'source-uncaptured-or-unreachable' | 'mapping-coverage-absent' | 'reference-unresolvable'
  | 'missing-evidence' | 'no-currency-bound-declared' | 'stale-beyond-currency-bound';
export type ChartSibling = 'dismissed-by-decision' | 'unadopted-draft' | 'editorial-draft';

export interface ChartBinding {
  readonly run: string;
  readonly repositoryId: string;
  readonly pin: string;
  readonly draftSha256: string;
  readonly asOf: string;
}
export interface ChartConclusion {
  readonly chart: string;
  readonly sample: string;
  readonly series: string;
}
/** A trusted evaluation input about an existing conclusion, supplied by the evaluation boundary. */
export interface ChartEvaluationState extends Omit<ChartBinding, 'asOf'>, ChartConclusion {
  readonly state: 'admitted-suspension' | 'admitted-contradiction' | 'resolved' | 'pending';
  readonly pending: boolean;
  readonly sibling?: ChartSibling;
}

export interface ChartBlob {
  readonly raw: string;
  readonly objectId: string;
  readonly mode?: string;
  readonly withheld?: readonly number[];
}
export interface ChartBodies {
  readonly admitted: ReadonlyMap<string, ChartBlob>;
  readonly excluded: ReadonlySet<string>;
}
type CountPolicy = Pick<CurrencyPolicy, 'policyId' | 'policyVersion' | 'sha256'>;
export type ChartCountData =
  | { readonly stage: 'check'; readonly fresh: TreeFacts | undefined; readonly digest: string | undefined; readonly policy: CurrencyPolicy | null }
  | { readonly stage: 'rebuild'; readonly fresh: TreeFacts | undefined; readonly kept: LocalDerivedStructure };
export interface ChartEvidenceInputs extends ChartBodies {
  readonly screen: DossierScreen;
  readonly classes: readonly string[] | null;
  readonly algorithm: 'sha1' | 'sha256';
  readonly counts: ChartCountData;
  readonly binding: ChartBinding;
  readonly evaluations?: readonly ChartEvaluationState[];
  readonly literalReachable?: (anchor: QuantitativeLiteralAnchor) => boolean;
  /** Rendering carries the ordinary claim only while its current counted support stands. */
  readonly estimateStanding?: (claim: string) => 'inferred' | 'excluded-content' | 'missing-evidence';
}
interface SourceChartAnchor extends ChartLiteralScope {
  readonly evidence: EvidenceAnchor;
}
export interface CountChartAnchor {
  readonly kind: 'derived-tree-fact';
  readonly scope: ChartCountScope;
  readonly fact: string;
  readonly rule: 'top-level-unit';
  readonly ruleVersion: 1;
  readonly recordSha256: string;
  readonly policy: CountPolicy;
  readonly targetState: string;
  readonly currencyBound: 'pinned-revision';
}
interface EstimateChartAnchor {
  readonly kind: 'estimate-claim';
  readonly claim: string;
  readonly partition?: CountChartAnchor;
}
type EvidenceState =
  | { readonly label: 'observed'; readonly amount: ChartQuantity; readonly anchor: SourceChartAnchor | CountChartAnchor }
  | { readonly label: 'inferred'; readonly amount: ChartQuantity; readonly anchor: EstimateChartAnchor }
  | { readonly label: 'unknown'; readonly reason: ChartUnknownReason; readonly refused: boolean; readonly lostCountRecord?: true };
export type ResolvedChartValue = EvidenceState & Pick<ChartConclusion, 'sample' | 'series'> & {
  readonly tier: 'suspended' | null;
  readonly challengePending: boolean;
  readonly sibling: ChartSibling | null;
};
export interface ResolvedChart {
  readonly chart: ChartDraft;
  readonly index: number;
  readonly values: readonly ResolvedChartValue[];
}

const unavailable = (reason: ChartUnknownReason): Extract<EvidenceState, { label: 'unknown' }> => ({ label: 'unknown', reason, refused: true });
const locator = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= MANIFEST_PATH_LIMIT
  && !/[\u0000-\u001f\u007f]/u.test(value) && value.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
const locatorBlocked = (candidate: string, screen: DossierScreen): boolean =>
  !locator(candidate) || secretOrUnder(candidate.split('/'), secretPathOf(screen)) || screen.screenBody(candidate) !== undefined;
const literalPathBlocked = (candidate: string, inputs: ChartEvidenceInputs): boolean =>
  locatorBlocked(candidate, inputs.screen) || inputs.screen.screenPath(candidate) !== undefined
  || unconsentedClass(inputs.screen.contentClass(candidate), inputs.classes) !== undefined;
const citationsOf = (doc: Readonly<Record<string, unknown>>): Map<string, Citation['value'][]> => {
  const byId = new Map<string, Citation['value'][]>();
  for (const { value } of collectCitations(doc)) {
    const id = value['id'];
    if (typeof id !== 'string') continue;
    const values = byId.get(id) ?? [];
    values.push(value);
    byId.set(id, values);
  }
  return byId;
};

function literalEvidence(chart: ChartDraft, request: { readonly selector: string; readonly scope: ChartLiteralScope; readonly quantity: ChartQuantity },
  inputs: ChartEvidenceInputs, citations: ReturnType<typeof citationsOf>): EvidenceState {
  const { scope } = request, { screen } = inputs;
  if (literalPathBlocked(scope.path, inputs) || screen.screenBody(request.selector) !== undefined) return unavailable('excluded-content');
  const candidates = citations.get(request.selector);
  if (candidates?.length !== 1) return unavailable('reference-unresolvable');
  const cited = candidates[0]!;
  const path = cited['path'], line = cited['startLine'];
  if (typeof path !== 'string' || typeof line !== 'number' || !Number.isSafeInteger(line) || line < 1 || cited['endLine'] !== line) return unavailable('missing-evidence');
  if (literalPathBlocked(path, inputs) || inputs.excluded.has(path)) return unavailable('excluded-content');
  const body = inputs.admitted.get(path);
  if (body === undefined) return unavailable('source-uncaptured-or-unreachable');
  if (body.withheld !== undefined || (body.mode !== '100644' && body.mode !== '100755')) return unavailable('excluded-content');
  const lines = bodyLines(body.raw);
  const lineWithTerminator = lines[line - 1];
  if (lineWithTerminator === undefined) return unavailable('missing-evidence');
  if (screen.screenBody(lineWithTerminator, path) !== undefined) return unavailable('excluded-content');
  if (vendoredOrGeneratedPath(path)) return unavailable('mapping-coverage-absent');
  const rows = declaredChartLimits(path, body.raw);
  if (rows === undefined) return unavailable('mapping-coverage-absent');
  const row = rows.find((found) => found.line === line);
  if (row === undefined || row.value !== request.quantity) return unavailable('missing-evidence');
  const actual: ChartLiteralScope = { kind: 'yaml', path, line, segments: row.segments, objectId: body.objectId, lineSha256: row.lineSha256 };
  if (!sameChartSetting(actual, scope, chart.measure)) return unavailable('missing-evidence');
  const start = Buffer.byteLength(lines.slice(0, line - 1).join(''), 'utf8');
  const end = start + Buffer.byteLength(lineWithTerminator.replace(/(?:\r\n|\r|\n)$/u, ''), 'utf8');
  const anchor: QuantitativeLiteralAnchor = { ...actual, evidence: {
    targetClass: 'evidence-artifact-identifier-with-integrity-digest', identifier: body.objectId, algorithm: inputs.algorithm,
    fragment: { start, end }, targetState: inputs.binding.pin, pathLabel: path,
  } };
  return inputs.literalReachable?.(anchor) === false ? unavailable('reference-unresolvable') : { label: 'observed', amount: row.value, anchor };
}

interface Partition { readonly amount: ChartQuantity; readonly anchor: CountChartAnchor }
const partitionPath = (scope: ChartCountScope): string => scope.kind === 'root' ? '.' : scope.path;
type PartitionResult = { readonly ok: true; readonly partition: Partition } | { readonly ok: false; readonly reason: ChartUnknownReason; readonly lostCountRecord?: true };
const partitionUnavailable = ({ reason, lostCountRecord }: Extract<PartitionResult, { ok: false }>): EvidenceState =>
  ({ ...unavailable(reason), ...(lostCountRecord === undefined ? {} : { lostCountRecord }) });
function partitionAt(scope: ChartCountScope, selector: string | undefined, inputs: ChartEvidenceInputs): PartitionResult {
  const refuse = (reason: ChartUnknownReason): PartitionResult => ({ ok: false, reason });
  const { counts, screen } = inputs;
  const path = partitionPath(scope);
  if ((scope.kind === 'directory' && locatorBlocked(path, screen)) || (selector !== undefined && screen.screenBody(selector) !== undefined)) return refuse('excluded-content');
  if (counts.fresh === undefined) return refuse('source-uncaptured-or-unreachable');
  const population = counts.fresh.facts.filter((fact) => fact.fact !== 'contains');
  const own = population.find((fact) => fact.path === path);
  if (own === undefined) return refuse('mapping-coverage-absent');
  const selected = selector === undefined ? own : population.find((fact) => fact.id === selector);
  if (selected === undefined) return refuse('reference-unresolvable');
  const amount = chartQuantity(String(selected.fact === 'tree-root' ? selected.rootFiles : selected.files));
  let digest: string | undefined;
  let policy: CountPolicy | null;
  if (counts.stage === 'check') {
    digest = counts.digest;
    policy = counts.policy;
    if (counts.policy?.bounds.get(TOP_LEVEL_UNIT.id + '@' + TOP_LEVEL_UNIT.version) !== 'pinned-revision') return refuse('no-currency-bound-declared');
  } else {
    const { kept } = counts;
    if (kept.state !== 'derived') return { ok: false, reason: kept.unknownReason, lostCountRecord: true };
    const fact = kept.facts.find((item) => item.id === selected.id && item.fact === selected.fact);
    if (fact === undefined) {
      return { ok: false, reason: kept.currencyPolicy === null ? 'no-currency-bound-declared' : 'stale-beyond-currency-bound', lostCountRecord: true };
    }
    if (fact.unknownReason !== null) return { ok: false, reason: fact.unknownReason, lostCountRecord: true };
    digest = kept.sha256;
    policy = kept.currencyPolicy;
  }
  if (digest === undefined || policy === null || amount === undefined || selected.id !== own.id || selected.fact !== own.fact
    || selected.rule !== TOP_LEVEL_UNIT.id || selected.ruleVersion !== TOP_LEVEL_UNIT.version) return refuse('missing-evidence');
  return { ok: true, partition: { amount, anchor: { kind: 'derived-tree-fact', scope, fact: selected.id, rule: TOP_LEVEL_UNIT.id,
    ruleVersion: TOP_LEVEL_UNIT.version, recordSha256: digest, policy: { policyId: policy.policyId, policyVersion: policy.policyVersion, sha256: policy.sha256 },
    targetState: inputs.binding.pin, currencyBound: 'pinned-revision' } } };
}

function claimInHome(at: string, doc: Readonly<Record<string, unknown>>, home: ChartHome): boolean {
  if (at === '$.introduction' || at.startsWith('$.introduction.')) return home.kind === 'overview';
  const place = /^\$\.(sections|deepDives)\[(\d+)\]/u.exec(at);
  if (place === null) return false;
  const part = place[1]!;
  const owner = list(doc[part])[Number(place[2])];
  return home.kind === (part === 'sections' ? 'section' : 'deep-dive') && isRecord(owner) && owner['id'] === home.target;
}

function citationStanding(citation: Citation['value'] | undefined, inputs: ChartEvidenceInputs): SpanStanding {
  if (citation === undefined) return 'other';
  const file = citation['path'], start = citation['startLine'], end = citation['endLine'];
  if (typeof file !== 'string' || typeof start !== 'number' || typeof end !== 'number') return 'other';
  if (inputs.excluded.has(file)) return 'withheld';
  if (unconsentedClass(inputs.screen.contentClass(file), inputs.classes) !== undefined) return 'other';
  const blob = inputs.admitted.get(file);
  if (blob === undefined) return 'other';
  if (blob.withheld !== undefined && spanTouchesWithheld(blob.withheld, start, end)) return 'withheld';
  const lines = bodyLines(blob.raw);
  if (start < 1 || end < start || end > lines.length) return 'other';
  return inputs.screen.screenBody(lines.slice(start - 1, end).join(''), file) === undefined ? 'admitted' : 'withheld';
}

function estimateEvidence(chart: ChartDraft, request: Extract<ChartValue, { estimate: unknown }>['estimate'], doc: Readonly<Record<string, unknown>>,
  inputs: ChartEvidenceInputs, blocks: readonly SubjectBlock[], citations: ReturnType<typeof citationsOf>): EvidenceState {
  if (inputs.screen.screenBody(request.claim) !== undefined
    || (request.scope?.kind === 'directory' && locatorBlocked(request.scope.path, inputs.screen))) return unavailable('excluded-content');
  const candidates = blocks.filter(({ at, value, textKey }) => textKey === 'text' && value['id'] === request.claim && claimInHome(at, doc, chart.home));
  if (candidates.length !== 1) return unavailable('reference-unresolvable');
  const value = candidates[0]!.value, text = value['text'];
  if (typeof text !== 'string') return unavailable('missing-evidence');
  if (inputs.screen.screenBody(text) !== undefined) return unavailable('excluded-content');
  const standing = (id: string): SpanStanding => {
    const named = citations.get(id);
    return citationStanding(named?.length === 1 ? named[0] : undefined, inputs);
  };
  if (isWithheldItem(value, standing)) return unavailable('excluded-content');
  const prefix = 'Estimate: ' + request.quantity + ' ' + CHART_MEASURES[chart.measure].unit + '.';
  if (value['label'] !== 'inferred' || !text.startsWith(prefix) || !/^\s+\S/u.test(text.slice(prefix.length))) return unavailable('missing-evidence');
  if (!isUncitedJudgement(value) && !citationIdsOf(value).cited.some((id) => standing(id) === 'admitted')) return unavailable('missing-evidence');
  const standingNow = inputs.estimateStanding?.(request.claim);
  if (standingNow !== undefined && standingNow !== 'inferred') return unavailable(standingNow);
  const partition = request.scope === undefined ? undefined : partitionAt(request.scope, undefined, inputs);
  if (partition?.ok === false) return partitionUnavailable(partition);
  return { label: 'inferred', amount: request.quantity, anchor: { kind: 'estimate-claim', claim: request.claim,
    ...(partition === undefined ? {} : { partition: partition.partition.anchor }) } };
}

export function evaluateChartEvidence(doc: Readonly<Record<string, unknown>>, inputs: ChartEvidenceInputs): readonly ResolvedChart[] {
  const charts = chartDrafts(doc);
  if (charts.length === 0) return [];
  const citations = citationsOf(doc), blocks = collectBlocks(doc);
  return charts.map(({ chart, index }) => ({
    chart, index,
    values: chart.values.map((entry): ResolvedChartValue => {
      const evidence = (): EvidenceState => {
        if ('unknown' in entry) return { label: 'unknown', reason: 'missing-evidence', refused: false };
        if ('estimate' in entry) return estimateEvidence(chart, entry.estimate, doc, inputs, blocks, citations);
        const { witness } = entry;
        if (witness.scope.kind === 'yaml') return literalEvidence(chart, { ...witness, scope: witness.scope }, inputs, citations);
        const count = partitionAt(witness.scope, witness.selector, inputs);
        if (!count.ok) return partitionUnavailable(count);
        return count.partition.amount === witness.quantity ? { label: 'observed', ...count.partition } : unavailable('missing-evidence');
      };
      const { run, repositoryId, pin, draftSha256 } = inputs.binding;
      const context = 'unknown' in entry ? [] : (inputs.evaluations ?? []).filter((state) => state.run === run && state.repositoryId === repositoryId
        && state.pin === pin && state.draftSha256 === draftSha256 && state.chart === chart.id && state.sample === entry.sample && state.series === entry.series);
      let result = evidence();
      const suspended = context.some(({ state }) => state === 'admitted-suspension');
      const contradicted = context.some(({ state }) => state === 'admitted-contradiction');
      if ((suspended || contradicted) && !(result.label === 'unknown' && result.reason === 'excluded-content')) {
        result = unavailable(suspended ? 'challenge-suspended' : 'contradicted-pending-adjudication');
      }
      return { ...result, sample: entry.sample, series: entry.series, tier: suspended || contradicted ? 'suspended' : null,
        challengePending: context.some(({ pending }) => pending), sibling: context.find(({ sibling }) => sibling !== undefined)?.sibling ?? null };
    }),
  }));
}

export function chartProofFindings(charts: readonly ResolvedChart[]): readonly CheckFinding[] {
  return charts.flatMap(({ chart, index, values }) => values.flatMap((value, i): CheckFinding[] => {
    if (value.label !== 'unknown' || !value.refused) return [];
    return [{ kind: 'chart-value-witness', at: '$.diagrams[' + index + '].values[' + i + ']',
      detail: chart.id + ' / ' + value.sample + ' / ' + value.series + ' is unavailable (' + value.reason + ')' }];
  }));
}
