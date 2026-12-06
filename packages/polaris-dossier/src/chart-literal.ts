import { bodyLines } from '@syzygy/polaris-generation-core/live';
import { sha256 } from '@syzygy/support';
import { CHART_MEASURES, type ChartLiteralScope, type ChartMeasure } from './chart-draft.js';
import { chartLiteral, type ChartQuantity } from './chart-quantity.js';
import { limitCandidateOf, recognizeConfig } from './limits-recognize.js';

const LITERAL_MAX_BYTES = 16_384;
const LITERAL_MAX_LINES = 128;
const CONFIG_MEASURES = ['declared-timeout', 'declared-retry-limit', 'declared-byte-limit'] as const;
type LiteralMeasure = typeof CONFIG_MEASURES[number];

export interface DeclaredChartLimit {
  readonly measure: LiteralMeasure;
  readonly value: ChartQuantity;
  readonly line: number;
  readonly segments: ChartLiteralScope['segments'];
  readonly lineSha256: string;
}
interface LexicalRow extends DeclaredChartLimit { readonly lexeme: string }

const withoutTerminator = (line: string): string => line.replace(/(?:\r\n|\r|\n)$/u, '');

function lexicalLimits(raw: string): readonly LexicalRow[] | undefined {
  if (Buffer.byteLength(raw, 'utf8') > LITERAL_MAX_BYTES) return undefined;
  const lines = bodyLines(raw);
  if (lines.length > LITERAL_MAX_LINES) return undefined;
  const rows: LexicalRow[] = [];
  const groups = new Set<string>(), leaves = new Set<LiteralMeasure>();
  let group: string | undefined;
  let groupHasLeaf = false;
  for (const [index, terminated] of lines.entries()) {
    const line = withoutTerminator(terminated);
    if (/^[ \t]*$/u.test(line) || /^ *#/u.test(line)) continue;
    if (line === 'request:' || line === 'storage:') {
      if (group !== undefined && !groupHasLeaf) return undefined;
      group = line.slice(0, -1);
      if (groups.has(group)) return undefined;
      groups.add(group);
      groupHasLeaf = false;
      continue;
    }
    const entry = /^  ([A-Za-z]+): ([^ \t]+)$/u.exec(line);
    if (entry === null) return undefined;
    const measure = CONFIG_MEASURES.find((candidate) => {
      const [owner, key] = CHART_MEASURES[candidate].keys;
      return owner === group && key === entry[1];
    });
    if (measure === undefined || leaves.has(measure)) return undefined;
    const lexeme = entry[2]!;
    const quantity = chartLiteral(lexeme, measure === 'declared-timeout');
    if (quantity === undefined) return undefined;
    leaves.add(measure);
    groupHasLeaf = true;
    rows.push({ measure, value: quantity, line: index + 1, segments: CHART_MEASURES[measure].keys, lineSha256: sha256(line), lexeme });
  }
  return groupHasLeaf ? rows : undefined;
}

/** Restrict the existing YAML recognizer to unambiguous declared chart settings. The caller supplies a whole, admitted immutable blob. */
export function declaredChartLimits(path: string, raw: string): readonly DeclaredChartLimit[] | undefined {
  const candidate = limitCandidateOf(path);
  if (candidate?.source !== 'config' || candidate.form !== 'yaml') return undefined;
  const guarded = lexicalLimits(raw);
  if (guarded === undefined) return undefined;
  const recognized = recognizeConfig(raw, 'yaml');
  if (!recognized.ok || recognized.limits.length !== guarded.length) return undefined;
  for (const row of guarded) {
    const matches = recognized.limits.filter((limit) => limit.line === row.line && limit.name === row.segments.join('.')
      && (limit.valueType === 'integer' || limit.valueType === 'decimal') && limit.value === row.lexeme);
    if (matches.length !== 1) return undefined;
  }
  return guarded.map(({ lexeme: _, ...row }) => row);
}

export function sameChartSetting(actual: ChartLiteralScope, expected: ChartLiteralScope, measure: ChartMeasure): boolean {
  const canonical = CHART_MEASURES[measure];
  return actual.path === expected.path && actual.line === expected.line && actual.objectId === expected.objectId
    && actual.lineSha256 === expected.lineSha256 && actual.segments[0] === expected.segments[0] && actual.segments[1] === expected.segments[1]
    && 'keys' in canonical && actual.segments[0] === canonical.keys[0] && actual.segments[1] === canonical.keys[1];
}
