import { validateLoopbackOrTailnetUrl } from './boundaries.js';
import { sha256Hex } from './hash.js';
import { isSecretExcludedPath, resolveSourceCoordinate } from './resolver.js';
import { SEC5_WITHHELD_PLACEHOLDER, screenTextFailClosed } from './sec5-screen.js';
import type {
  CityProjection,
  EpistemicLabel,
  OrrerySnapshot,
} from './types.js';

/**
 * REQ-orrery-map-surface-018: Deterministic OpenTelemetry OTLP JSON trace-to-story
 * compiler with 3-tier honest span mapping, floating flamegraph hierarchy, and
 * fail-closed SEC-5 screening. Browser-pure (zero Node built-ins).
 */

export const OTLP_TRACE_SCHEMA = 'orrery-otlp-trace/1.0' as const;

export type TraceMappingTier =
  | 'observed-code-location'
  | 'inferred-symbol-match'
  | 'external-unmapped';

export type OtlpSpanStatusCode = 'OK' | 'ERROR' | 'UNSET';

export interface CompiledTraceEvent {
  readonly name: string;
  readonly offsetMs: number;
  readonly attributes: Readonly<Record<string, string>>;
}

export interface CompiledTraceSpan {
  readonly spanId: string;
  readonly parentSpanId: string | null;
  readonly depth: number;
  readonly orderIndex: number; // 1-based chronological index
  readonly name: string;
  readonly serviceName: string;
  readonly scopeName: string | null;
  readonly kind: string;
  readonly statusCode: OtlpSpanStatusCode;
  readonly statusMessage: string | null;
  readonly startMs: number;
  readonly endMs: number;
  readonly durationMs: number;
  readonly selfTimeMs: number;
  readonly percentOfTrace: number;
  readonly mappingTier: TraceMappingTier;
  readonly epistemicLabel: EpistemicLabel;
  readonly mappingBasis: string;
  readonly filePath: string | null;
  readonly line: number | null;
  readonly rawRef: string | null;
  readonly buildingId: string | null;
  readonly buildingLabel: string | null;
  readonly districtId: string | null;
  readonly districtLabel: string | null;
  readonly externalCategory: string | null;
  readonly attributes: Readonly<Record<string, string>>;
  readonly events: readonly CompiledTraceEvent[];
  readonly childSpanIds: readonly string[];
}

export interface CompiledTraceEdge {
  readonly id: string;
  readonly fromSpanId: string;
  readonly toSpanId: string;
  readonly fromOrderIndex: number;
  readonly toOrderIndex: number;
  readonly fromBuildingId: string;
  readonly toBuildingId: string;
  readonly relation: 'runtime-parent-child' | 'runtime-via-external' | 'same-file-span';
  readonly epistemicLabel: EpistemicLabel;
  readonly durationMs: number;
  readonly statusCode: OtlpSpanStatusCode;
  readonly disclosure: string;
}

export interface TraceTabularRow {
  readonly orderIndex: number;
  readonly spanId: string;
  readonly parentSpanId: string | null;
  readonly depth: number;
  readonly name: string;
  readonly statusCode: OtlpSpanStatusCode;
  readonly startMs: number;
  readonly durationMs: number;
  readonly selfTimeMs: number;
  readonly mappingTier: TraceMappingTier;
  readonly epistemicLabel: EpistemicLabel;
  readonly location: string;
  readonly districtLabel: string;
}

export interface CompiledOtlpTrace {
  readonly schema: typeof OTLP_TRACE_SCHEMA;
  readonly id: string;
  readonly traceId: string;
  readonly title: string;
  readonly serviceName: string;
  readonly syntheticSample: boolean;
  readonly sourceLabel: string;
  readonly evaluationRevision: string;
  readonly asOfInstant: string;
  readonly totalDurationMs: number;
  readonly spanCount: number;
  readonly mappedObservedCount: number;
  readonly mappedInferredCount: number;
  readonly externalUnmappedCount: number;
  readonly errorSpanCount: number;
  readonly sec5WithheldCount: number;
  readonly resourceAttributes: Readonly<Record<string, string>>;
  readonly spans: readonly CompiledTraceSpan[];
  readonly edges: readonly CompiledTraceEdge[];
  readonly tabularRows: readonly TraceTabularRow[];
  readonly provenanceDisclosure: string;
}

export interface CompileOtlpTraceOptions {
  readonly title?: string;
  readonly sourceLabel?: string;
  readonly syntheticSample?: boolean;
  readonly spanMapRules?: readonly { readonly match: string; readonly path: string; readonly line?: number }[];
  /**
   * Withheld-item count already incurred during `sanitizeOtlpPayloadAtIngest()` (plus option screening)
   * so compiling strictly from the pre-screened canonical payload preserves the exact SEC-5 count
   * across POST, GET, and activate without double-counting (`agy R4-1 / S-1`, `Claude S1`).
   */
  readonly preSanitizedWithheldCount?: number;
}

export interface SanitizedOtlpPayloadResult {
  readonly payload: Record<string, unknown>;
  readonly withheldCount: number;
}

const SENSITIVE_ATTR_KEY_RE =
  /(?:^|[._-])(?:authorization|cookie|set-cookie|password|passwd|secret|token|api[-_]?key|private[-_]?key|credential|session[-_]?id|bearer|jwt|dsn|connection[-_]?string)(?:$|[._-])/iu;

const SPAN_KIND_LABELS: Readonly<Record<number, string>> = {
  0: 'UNSPECIFIED',
  1: 'INTERNAL',
  2: 'SERVER',
  3: 'CLIENT',
  4: 'PRODUCER',
  5: 'CONSUMER',
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function normalizeOtlpId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[0-9a-fA-F]+$/u.test(trimmed)) return trimmed.toLowerCase();
  // Tempo HTTP API sometimes returns standard Base64-encoded 8-byte (12 chars ending `=`)
  // or 16-byte (24 chars ending `==`) binary OTLP IDs. Strictly require those exact OTLP
  // binary ID shapes so 20-char AWS keys (`AKIA...`/`ASIA...`) are NEVER decoded (`agy R5 E-1`)!
  try {
    if (
      typeof atob === 'function' &&
      ((trimmed.length === 24 && trimmed.endsWith('==')) || (trimmed.length === 12 && trimmed.endsWith('='))) &&
      /^[A-Za-z0-9+/]+={1,2}$/u.test(trimmed)
    ) {
      const bin = atob(trimmed);
      if (bin.length === 8 || bin.length === 16) {
        let hex = '';
        for (let i = 0; i < bin.length; i += 1) {
          hex += bin.charCodeAt(i).toString(16).padStart(2, '0');
        }
        return hex;
      }
    }
  } catch {
    // keep raw string for SEC-5 screening
  }
  return trimmed;
}

/**
 * SEC-5 fail-closed OTLP ID reader (`agy R5 E-1`): screens the RAW trimmed string BEFORE
 * any Base64-to-hex normalization so secret tokens (including AWS AKIA/ASIA access keys)
 * can NEVER be reversibly hex-encoded past `screenTextFailClosed`.
 */
function screenAndNormalizeOtlpId(raw: unknown, counter: { withheld: number }): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed === SEC5_WITHHELD_PLACEHOLDER) return SEC5_WITHHELD_PLACEHOLDER;
  if (!screenTextFailClosed(trimmed).ok) {
    counter.withheld += 1;
    return SEC5_WITHHELD_PLACEHOLDER;
  }
  const normalized = normalizeOtlpId(trimmed);
  return screenValue(normalized, null, counter);
}

function decodeAnyValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (!isRecord(val)) return String(val);
  if ('stringValue' in val && typeof val['stringValue'] === 'string') return val['stringValue'];
  if ('intValue' in val && (typeof val['intValue'] === 'string' || typeof val['intValue'] === 'number')) {
    return String(val['intValue']);
  }
  if ('doubleValue' in val && (typeof val['doubleValue'] === 'string' || typeof val['doubleValue'] === 'number')) {
    return String(val['doubleValue']);
  }
  if ('boolValue' in val && typeof val['boolValue'] === 'boolean') return String(val['boolValue']);
  if ('arrayValue' in val && isRecord(val['arrayValue']) && Array.isArray(val['arrayValue']['values'])) {
    return `[${(val['arrayValue']['values'] as unknown[]).map(decodeAnyValue).join(', ')}]`;
  }
  if ('kvlistValue' in val && isRecord(val['kvlistValue']) && Array.isArray(val['kvlistValue']['values'])) {
    const pairs = (val['kvlistValue']['values'] as unknown[])
      .filter(isRecord)
      .map((kv) => `${String(kv['key'] ?? '')}=${decodeAnyValue(kv['value'])}`);
    return `{${pairs.join(', ')}}`;
  }
  return JSON.stringify(val);
}

function extractAttributesMap(rawAttrs: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (Array.isArray(rawAttrs)) {
    for (const item of rawAttrs) {
      if (!isRecord(item) || typeof item['key'] !== 'string') continue;
      out[item['key']] = decodeAnyValue(item['value']);
    }
    return out;
  }
  if (isRecord(rawAttrs)) {
    for (const [k, v] of Object.entries(rawAttrs)) {
      out[k] = decodeAnyValue(v);
    }
  }
  return out;
}

function screenValue(
  raw: string,
  keyHint: string | null,
  counter: { withheld: number },
): string {
  // Already withheld by `sanitizeOtlpPayloadAtIngest()` — preserve placeholder without double-counting!
  if (raw === SEC5_WITHHELD_PLACEHOLDER) {
    return SEC5_WITHHELD_PLACEHOLDER;
  }
  if (keyHint && SENSITIVE_ATTR_KEY_RE.test(keyHint)) {
    counter.withheld += 1;
    return SEC5_WITHHELD_PLACEHOLDER;
  }
  const res = screenTextFailClosed(raw);
  if (!res.ok) {
    counter.withheld += 1;
    return SEC5_WITHHELD_PLACEHOLDER;
  }
  return res.text;
}

function screenAttributes(
  rawMap: Record<string, string>,
  counter: { withheld: number },
): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const key of Object.keys(rawMap).sort()) {
    const keyScreen = screenTextFailClosed(key);
    const safeKey = keyScreen.ok ? keyScreen.text : SEC5_WITHHELD_PLACEHOLDER;
    if (!keyScreen.ok) {
      counter.withheld += 1;
      continue;
    }
    out[safeKey] = screenValue(rawMap[key]!, safeKey, counter);
  }
  return out;
}

function parseNanoTimestamp(raw: unknown): bigint {
  if (typeof raw === 'bigint') return raw;
  if (typeof raw === 'number' && Number.isFinite(raw)) return BigInt(Math.trunc(raw));
  if (typeof raw === 'string' && /^\d+$/u.test(raw.trim())) {
    try {
      return BigInt(raw.trim());
    } catch {
      return 0n;
    }
  }
  return 0n;
}

function nanoDiffToMs(a: bigint, b: bigint): number {
  const diff = a >= b ? a - b : 0n;
  // Convert to microseconds first for high precision without BigInt overflow
  const micros = Number(diff / 1_000n);
  return round2(micros / 1_000);
}

function normalizeStatusCode(
  rawStatus: unknown,
  counter?: { withheld: number },
): { code: OtlpSpanStatusCode; message: string | null } {
  if (!isRecord(rawStatus)) return { code: 'UNSET', message: null };
  const rawCode = rawStatus['code'];
  let code: OtlpSpanStatusCode = 'UNSET';
  if (rawCode === 2 || rawCode === 'STATUS_CODE_ERROR' || rawCode === 'ERROR') {
    code = 'ERROR';
  } else if (rawCode === 1 || rawCode === 'STATUS_CODE_OK' || rawCode === 'OK') {
    code = 'OK';
  } else if (rawCode !== undefined && rawCode !== 0 && rawCode !== 'STATUS_CODE_UNSET' && rawCode !== 'UNSET') {
    if (counter && typeof rawCode === 'string' && !screenTextFailClosed(rawCode).ok) {
      counter.withheld += 1;
    }
  }
  const msg = typeof rawStatus['message'] === 'string' && rawStatus['message'].trim() ? rawStatus['message'].trim() : null;
  return { code, message: msg };
}

function sanitizeNanoField(raw: unknown, counter: { withheld: number }): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === 'bigint') return raw >= 0n ? raw.toString() : '0';
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return String(Math.trunc(raw));
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d+$/u.test(trimmed)) return trimmed;
    if (trimmed && !screenTextFailClosed(trimmed).ok) counter.withheld += 1;
    return '0';
  }
  return '0';
}

function sanitizeOtlpAnyValue(
  val: unknown,
  keyHint: string | null,
  counter: { withheld: number },
  depth = 0,
): Record<string, unknown> {
  if (keyHint && SENSITIVE_ATTR_KEY_RE.test(keyHint)) {
    const decoded = decodeAnyValue(val);
    if (decoded !== SEC5_WITHHELD_PLACEHOLDER) counter.withheld += 1;
    return { stringValue: SEC5_WITHHELD_PLACEHOLDER };
  }
  if (val === null || val === undefined) return { stringValue: '' };
  if (typeof val === 'string') return { stringValue: screenValue(val, null, counter) };
  if (typeof val === 'boolean') return { boolValue: val };
  if (typeof val === 'number') return Number.isFinite(val) ? { doubleValue: val } : { doubleValue: 0 };
  if (!isRecord(val) || depth > 8) return { stringValue: screenValue(String(val), null, counter) };
  if ('stringValue' in val) {
    return { stringValue: screenValue(String(val['stringValue'] ?? ''), null, counter) };
  }
  if ('intValue' in val) {
    const rawInt = val['intValue'];
    if (typeof rawInt === 'number' && Number.isFinite(rawInt)) return { intValue: String(Math.trunc(rawInt)) };
    if (typeof rawInt === 'string') {
      const trimmed = rawInt.trim();
      if (/^-?\d+$/u.test(trimmed)) return { intValue: trimmed };
      return { stringValue: screenValue(trimmed, null, counter) };
    }
    return { intValue: '0' };
  }
  if ('doubleValue' in val) {
    const rawDbl = val['doubleValue'];
    if (typeof rawDbl === 'number' && Number.isFinite(rawDbl)) return { doubleValue: rawDbl };
    if (typeof rawDbl === 'string') {
      const trimmed = rawDbl.trim();
      if (trimmed !== '' && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/iu.test(trimmed)) {
        const parsed = Number(trimmed);
        if (Number.isFinite(parsed)) return { doubleValue: parsed };
      }
      return { stringValue: screenValue(trimmed, null, counter) };
    }
    return { stringValue: '' };
  }
  if ('boolValue' in val) {
    const rawBool = val['boolValue'];
    if (typeof rawBool === 'boolean') return { boolValue: rawBool };
    if (rawBool === 'true') return { boolValue: true };
    if (rawBool === 'false') return { boolValue: false };
    return { stringValue: screenValue(String(rawBool ?? ''), null, counter) };
  }
  if ('arrayValue' in val && isRecord(val['arrayValue']) && Array.isArray(val['arrayValue']['values'])) {
    return {
      arrayValue: {
        values: (val['arrayValue']['values'] as unknown[]).map((item) =>
          sanitizeOtlpAnyValue(item, null, counter, depth + 1),
        ),
      },
    };
  }
  if ('kvlistValue' in val && isRecord(val['kvlistValue']) && Array.isArray(val['kvlistValue']['values'])) {
    const safePairs: Record<string, unknown>[] = [];
    for (const entry of val['kvlistValue']['values'] as unknown[]) {
      if (!isRecord(entry) || typeof entry['key'] !== 'string') continue;
      const keyScreen = screenTextFailClosed(entry['key']);
      if (!keyScreen.ok) {
        counter.withheld += 1;
        continue;
      }
      safePairs.push({
        key: keyScreen.text,
        value: sanitizeOtlpAnyValue(entry['value'], keyScreen.text, counter, depth + 1),
      });
    }
    return { kvlistValue: { values: safePairs } };
  }
  // Plain nested JSON object (non-OTLP shorthand like `{ config: { password: "..." } }`):
  // recursively screen every key against canonical SENSITIVE_ATTR_KEY_RE (`Claude R5 Eng A4`)!
  const nestedPairs: Record<string, unknown>[] = [];
  for (const k of Object.keys(val).sort()) {
    const keyScreen = screenTextFailClosed(k);
    if (!keyScreen.ok) {
      counter.withheld += 1;
      continue;
    }
    nestedPairs.push({
      key: keyScreen.text,
      value: sanitizeOtlpAnyValue(val[k], keyScreen.text, counter, depth + 1),
    });
  }
  return { kvlistValue: { values: nestedPairs } };
}

function sanitizeOtlpAttributes(rawAttrs: unknown, counter: { withheld: number }): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  if (Array.isArray(rawAttrs)) {
    for (const entry of rawAttrs) {
      if (!isRecord(entry) || typeof entry['key'] !== 'string' || !entry['key']) continue;
      const keyScreen = screenTextFailClosed(entry['key']);
      if (!keyScreen.ok) {
        counter.withheld += 1;
        continue;
      }
      out.push({
        key: keyScreen.text,
        value: sanitizeOtlpAnyValue(entry['value'], keyScreen.text, counter),
      });
    }
    return out;
  }
  if (isRecord(rawAttrs)) {
    for (const key of Object.keys(rawAttrs).sort()) {
      if (!key) continue;
      const keyScreen = screenTextFailClosed(key);
      if (!keyScreen.ok) {
        counter.withheld += 1;
        continue;
      }
      out.push({
        key: keyScreen.text,
        value: sanitizeOtlpAnyValue(rawAttrs[key], keyScreen.text, counter),
      });
    }
  }
  return out;
}

/**
 * Single canonical SEC-5 OTLP JSON ingest sanitizer (`agy R4-1 / S-1`, `Claude Eng A2 / S1`).
 * Screens EVERY field (including `kind`, timestamps, `status.code`, array + plain-object attributes,
 * `doubleValue` numeric strings, and recursive `kvlistValue`) against canonical `SENSITIVE_ATTR_KEY_RE`
 * and `screenTextFailClosed`, preserving exact multi-resource/multi-scope/event structure with zero
 * arbitrary attribute/event truncation so compiling from `payload` yields bit-identical traces on
 * POST, GET, and activate.
 */
export function sanitizeOtlpPayloadAtIngest(rawPayload: unknown): SanitizedOtlpPayloadResult {
  const counter = { withheld: 0 };
  if (!isRecord(rawPayload)) {
    return { payload: { resourceSpans: [] }, withheldCount: 0 };
  }
  const rawRsList = Array.isArray(rawPayload['resourceSpans'])
    ? (rawPayload['resourceSpans'] as unknown[])
    : Array.isArray(rawPayload['batches'])
      ? (rawPayload['batches'] as unknown[])
      : [];

  const resourceSpans = rawRsList
    .filter(isRecord)
    .map((rs) => {
      const rawResource = isRecord(rs['resource']) ? rs['resource'] : {};
      const rawScopeSpans = Array.isArray(rs['scopeSpans'])
        ? (rs['scopeSpans'] as unknown[])
        : Array.isArray(rs['instrumentationLibrarySpans'])
          ? (rs['instrumentationLibrarySpans'] as unknown[])
          : [];
      const scopeSpans = rawScopeSpans
        .filter(isRecord)
        .map((ss) => {
          const rawScope = isRecord(ss['scope'])
            ? ss['scope']
            : isRecord(ss['instrumentationLibrary'])
              ? ss['instrumentationLibrary']
              : {};
          const rawSpans = Array.isArray(ss['spans']) ? (ss['spans'] as unknown[]) : [];
          const spans = rawSpans
            .filter(isRecord)
            .map((sp) => {
              const normStatus = normalizeStatusCode(sp['status'], counter);
              const rawEvents = Array.isArray(sp['events']) ? (sp['events'] as unknown[]) : [];
              const safeTraceId = screenAndNormalizeOtlpId(sp['traceId'], counter);
              const safeSpanId = screenAndNormalizeOtlpId(sp['spanId'], counter);
              const safeParentSpanId = screenAndNormalizeOtlpId(sp['parentSpanId'], counter);
              const safeStart = sanitizeNanoField(sp['startTimeUnixNano'], counter);
              const safeEnd = sanitizeNanoField(sp['endTimeUnixNano'], counter);
              return {
                ...(safeTraceId !== undefined ? { traceId: safeTraceId } : {}),
                ...(safeSpanId !== undefined ? { spanId: safeSpanId } : {}),
                ...(safeParentSpanId !== undefined ? { parentSpanId: safeParentSpanId } : {}),
                name: screenValue(typeof sp['name'] === 'string' && sp['name'].trim() ? sp['name'].trim() : 'unnamed-span', null, counter),
                kind: normalizeSpanKind(sp['kind'], counter),
                ...(safeStart !== undefined ? { startTimeUnixNano: safeStart } : {}),
                ...(safeEnd !== undefined ? { endTimeUnixNano: safeEnd } : {}),
                ...(isRecord(sp['status'])
                  ? {
                      status: {
                        code: normStatus.code,
                        ...(normStatus.message !== null
                          ? { message: screenValue(normStatus.message, null, counter) }
                          : {}),
                      },
                    }
                  : {}),
                attributes: sanitizeOtlpAttributes(sp['attributes'], counter),
                events: rawEvents
                  .filter(isRecord)
                  .map((ev) => {
                    const safeEvTime = sanitizeNanoField(ev['timeUnixNano'], counter);
                    return {
                      name: screenValue(typeof ev['name'] === 'string' ? ev['name'] : 'event', null, counter),
                      ...(safeEvTime !== undefined ? { timeUnixNano: safeEvTime } : {}),
                      attributes: sanitizeOtlpAttributes(ev['attributes'], counter),
                    };
                  }),
              };
            });
          return {
            scope: {
              ...(typeof rawScope['name'] === 'string' ? { name: screenValue(rawScope['name'], null, counter) } : {}),
              ...(typeof rawScope['version'] === 'string' ? { version: screenValue(rawScope['version'], null, counter) } : {}),
            },
            spans,
          };
        });
      return {
        resource: { attributes: sanitizeOtlpAttributes(rawResource['attributes'], counter) },
        scopeSpans,
      };
    });

  return { payload: { resourceSpans }, withheldCount: counter.withheld };
}

const CLOSED_SPAN_KINDS = new Set(['UNSPECIFIED', 'INTERNAL', 'SERVER', 'CLIENT', 'PRODUCER', 'CONSUMER']);

function normalizeSpanKind(rawKind: unknown, counter: { withheld: number }): string {
  if (typeof rawKind === 'number') return SPAN_KIND_LABELS[rawKind] ?? 'UNSPECIFIED';
  if (typeof rawKind === 'string' && rawKind.trim()) {
    const candidate = rawKind.trim().toUpperCase().replace(/^SPAN_KIND_/u, '');
    if (CLOSED_SPAN_KINDS.has(candidate)) return candidate;
    // Closed runtime vocabulary: never echo untrusted/secret strings through span.kind (Codex M1)!
    if (!screenTextFailClosed(rawKind).ok) counter.withheld += 1;
    return 'UNSPECIFIED';
  }
  return 'INTERNAL';
}

function matchPathSuffix(rawPath: string, snapshotPaths: readonly string[]): string | null {
  const norm = rawPath.trim().replaceAll('\\', '/').replace(/^\.\//u, '');
  if (!norm) return null;
  if (snapshotPaths.includes(norm)) return norm;
  const suffixMatches = snapshotPaths.filter(
    (p) => norm.endsWith(`/${p}`) || p.endsWith(`/${norm}`) || p === norm,
  );
  if (suffixMatches.length === 1) return suffixMatches[0]!;
  // Prefer longest exact suffix match if unambiguous
  if (suffixMatches.length > 1) {
    const sorted = [...suffixMatches].sort((a, b) => b.length - a.length);
    if (sorted[0]!.length > sorted[1]!.length) return sorted[0]!;
  }
  return null;
}

function inferFileBySymbol(
  rawName: string,
  attrs: Readonly<Record<string, string>>,
  snapshot: OrrerySnapshot,
  spanMapRules?: readonly { readonly match: string; readonly path: string; readonly line?: number }[],
): { path: string; line: number | null; basis: string } | null {
  // 1. Explicit deterministic span-map rule if supplied (defensively validated & SEC-5 screened; `agy R3-1`).
  if (Array.isArray(spanMapRules)) {
    for (const rule of spanMapRules) {
      if (!rule || typeof rule !== 'object') continue;
      if (typeof rule.match !== 'string' || typeof rule.path !== 'string') continue;
      const matchStr = rule.match.trim();
      const pathStr = rule.path.trim();
      if (!matchStr || !pathStr) continue;
      if (isSecretExcludedPath(pathStr) || !screenTextFailClosed(matchStr).ok || !screenTextFailClosed(pathStr).ok) continue;
      if (rawName === matchStr || rawName.includes(matchStr)) {
        const matched = matchPathSuffix(pathStr, snapshot.files.map((f) => f.path));
        if (matched) {
          return {
            path: matched,
            line: typeof rule.line === 'number' && Number.isInteger(rule.line) && rule.line > 0 ? rule.line : null,
            basis: `span-map rule "${matchStr}" -> ${matched}`,
          };
        }
      }
    }
  }

  // Never guess repo files for clearly external DB/HTTP/RPC client spans
  if (attrs['db.system'] || attrs['rpc.system'] || attrs['messaging.system'] || attrs['net.peer.name'] || attrs['server.address']) {
    return null;
  }

  const ns = attrs['code.namespace'] || '';
  const fn = attrs['code.function'] || attrs['code.function.name'] || '';
  const rawTokens = `${ns} ${fn} ${rawName}`
    .toLowerCase()
    .split(/[^a-z0-9_]+/u)
    .filter((t) => t.length >= 4 && !['span', 'call', 'exec', 'handle', 'request', 'service', 'server', 'client', 'async', 'inner', 'apply'].includes(t));

  const uniqueTokens = [...new Set(rawTokens)];
  if (uniqueTokens.length === 0) return null;

  const codeFiles = snapshot.files.filter((f) => f.resourceKind === 'code');
  const scored: { path: string; score: number; matched: string[] }[] = [];

  for (const file of codeFiles) {
    const lowerPath = file.path.toLowerCase();
    const parts = lowerPath.split('/');
    const filename = parts[parts.length - 1] ?? '';
    const stem = filename.replace(/\.[^.]+$/u, '');
    let score = 0;
    const matched: string[] = [];

    for (const tok of uniqueTokens) {
      if (stem === tok) {
        score += 6;
        matched.push(tok);
      } else if (parts.some((seg) => seg === tok)) {
        score += 3;
        matched.push(tok);
      } else if (stem.includes(tok) && tok.length >= 5) {
        score += 2;
        matched.push(tok);
      }
    }
    if (score >= 6) {
      scored.push({ path: file.path, score, matched });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
  if (scored.length === 0) return null;
  // Require strict winner — never guess arbitrarily among tied files!
  if (scored.length > 1 && scored[0]!.score === scored[1]!.score) return null;

  return {
    path: scored[0]!.path,
    line: null,
    basis: `deterministic symbol match (${scored[0]!.matched.join(', ')}) -> ${scored[0]!.path}`,
  };
}

function detectExternalCategory(rawName: string, attrs: Readonly<Record<string, string>>, kind: string): string {
  if (attrs['db.system']) return `db:${attrs['db.system']}`;
  if (attrs['rpc.system']) return `rpc:${attrs['rpc.system']}`;
  if (attrs['messaging.system']) return `queue:${attrs['messaging.system']}`;
  if (attrs['http.request.method'] || attrs['http.method']) return `http:${kind.toLowerCase()}`;
  if (kind === 'CLIENT' || kind === 'PRODUCER' || kind === 'CONSUMER') return `external:${kind.toLowerCase()}`;
  if (/sql|sqlite|postgres|redis|http|grpc|fetch|dns/iu.test(rawName)) return 'external-io';
  return 'unmapped-span';
}

interface RawParsedSpan {
  spanId: string;
  parentSpanId: string | null;
  name: string;
  serviceName: string;
  scopeName: string | null;
  kind: string;
  statusCode: OtlpSpanStatusCode;
  statusMessage: string | null;
  startNano: bigint;
  endNano: bigint;
  rawAttributes: Record<string, string>;
  rawEvents: readonly { name: string; timeNano: bigint; rawAttributes: Record<string, string> }[];
  traceId: string;
}

/**
 * Compiles a standard OpenTelemetry OTLP JSON trace (supporting both `resourceSpans`
 * and Tempo `batches` envelopes) into a synchronized floating flamegraph + 3D story
 * overlay bound to `(snapshot, projection)` with fail-closed SEC-5 screening.
 */
export function compileOtlpTrace(
  snapshot: OrrerySnapshot,
  projection: CityProjection,
  otlpPayload: unknown,
  options: CompileOtlpTraceOptions = {},
): CompiledOtlpTrace {
  if (!isRecord(otlpPayload)) {
    throw new Error('OTLP payload must be a JSON object with resourceSpans or batches.');
  }

  const rawResourceSpans = Array.isArray(otlpPayload['resourceSpans'])
    ? otlpPayload['resourceSpans']
    : Array.isArray(otlpPayload['batches'])
      ? otlpPayload['batches']
      : null;

  if (!rawResourceSpans || rawResourceSpans.length === 0) {
    throw new Error('OTLP payload must contain a non-empty resourceSpans (or Tempo batches) array.');
  }

  const priorWithheld =
    typeof options.preSanitizedWithheldCount === 'number' &&
    Number.isFinite(options.preSanitizedWithheldCount) &&
    options.preSanitizedWithheldCount > 0
      ? Math.floor(options.preSanitizedWithheldCount)
      : 0;
  const withheldCounter = { withheld: priorWithheld };
  const resourceAttrsRaw: Record<string, string> = {};
  const rawSpans: RawParsedSpan[] = [];
  let primaryService = '';
  let detectedTraceId = '';

  for (const rs of rawResourceSpans) {
    if (!isRecord(rs)) continue;
    const rsAttrs = isRecord(rs['resource']) ? extractAttributesMap(rs['resource']['attributes']) : {};
    for (const [k, v] of Object.entries(rsAttrs)) {
      if (!(k in resourceAttrsRaw)) resourceAttrsRaw[k] = v;
    }
    const serviceName = rsAttrs['service.name'] || snapshot.projectName || 'unknown-service';
    if (!primaryService) primaryService = serviceName;

    const scopeBlocks = Array.isArray(rs['scopeSpans'])
      ? rs['scopeSpans']
      : Array.isArray(rs['instrumentationLibrarySpans'])
        ? rs['instrumentationLibrarySpans']
        : [];

    for (const sb of scopeBlocks) {
      if (!isRecord(sb)) continue;
      const scopeObj = isRecord(sb['scope'])
        ? sb['scope']
        : isRecord(sb['instrumentationLibrary'])
          ? sb['instrumentationLibrary']
          : null;
      const scopeName = scopeObj && typeof scopeObj['name'] === 'string' ? scopeObj['name'] : null;
      const spansList = Array.isArray(sb['spans']) ? sb['spans'] : [];

      for (const sp of spansList) {
        if (!isRecord(sp)) continue;
        const traceId = screenAndNormalizeOtlpId(sp['traceId'], withheldCounter) || detectedTraceId || '00000000000000000000000000000000';
        if (!detectedTraceId && traceId) detectedTraceId = traceId;
        const spanId = screenAndNormalizeOtlpId(sp['spanId'], withheldCounter) || sha256Hex(`${traceId}:${rawSpans.length}`).slice(0, 16);
        const parentSpanId = screenAndNormalizeOtlpId(sp['parentSpanId'], withheldCounter) || null;
        const name = typeof sp['name'] === 'string' && sp['name'].trim() ? sp['name'].trim() : 'unnamed-span';
        const startNano = parseNanoTimestamp(sp['startTimeUnixNano']);
        const rawEndNano = parseNanoTimestamp(sp['endTimeUnixNano']);
        const endNano = rawEndNano >= startNano ? rawEndNano : startNano;
        const status = normalizeStatusCode(sp['status'], withheldCounter);
        const rawAttributes = extractAttributesMap(sp['attributes']);
        const rawEvents = Array.isArray(sp['events'])
          ? sp['events'].filter(isRecord).map((ev) => ({
              name: typeof ev['name'] === 'string' ? ev['name'] : 'event',
              timeNano: parseNanoTimestamp(ev['timeUnixNano']),
              rawAttributes: extractAttributesMap(ev['attributes']),
            }))
          : [];

        rawSpans.push({
          spanId,
          parentSpanId,
          name,
          serviceName,
          scopeName,
          kind: normalizeSpanKind(sp['kind'], withheldCounter),
          statusCode: status.code,
          statusMessage: status.message,
          startNano,
          endNano,
          rawAttributes,
          rawEvents,
          traceId,
        });
      }
    }
  }

  if (rawSpans.length === 0) {
    throw new Error('OTLP payload contains zero spans.');
  }

  // Determine trace time bounds
  let minStart = rawSpans[0]!.startNano;
  let maxEnd = rawSpans[0]!.endNano;
  for (const sp of rawSpans) {
    if (sp.startNano < minStart) minStart = sp.startNano;
    if (sp.endNano > maxEnd) maxEnd = sp.endNano;
  }
  const totalDurationMs = Math.max(0.01, nanoDiffToMs(maxEnd, minStart));

  // Build parent -> children map
  const byId = new Map(rawSpans.map((s) => [s.spanId, s]));
  const childrenMap = new Map<string, RawParsedSpan[]>();
  const roots: RawParsedSpan[] = [];

  for (const sp of rawSpans) {
    if (sp.parentSpanId && sp.parentSpanId !== sp.spanId && byId.has(sp.parentSpanId)) {
      const list = childrenMap.get(sp.parentSpanId) ?? [];
      list.push(sp);
      childrenMap.set(sp.parentSpanId, list);
    } else {
      roots.push(sp);
    }
  }

  const sortSpans = (a: RawParsedSpan, b: RawParsedSpan): number => {
    if (a.startNano !== b.startNano) return a.startNano < b.startNano ? -1 : 1;
    if (a.endNano !== b.endNano) return a.endNano > b.endNano ? -1 : 1;
    return a.spanId.localeCompare(b.spanId);
  };
  roots.sort(sortSpans);
  for (const list of childrenMap.values()) list.sort(sortSpans);

  // Assign tree depth via deterministic DFS (guards against cyclic parent references)
  const depthMap = new Map<string, number>();
  const dfsOrdered: RawParsedSpan[] = [];
  const visit = (sp: RawParsedSpan, depth: number): void => {
    if (depthMap.has(sp.spanId)) return;
    depthMap.set(sp.spanId, depth);
    dfsOrdered.push(sp);
    for (const child of childrenMap.get(sp.spanId) ?? []) {
      visit(child, depth + 1);
    }
  };
  for (const r of roots) visit(r, 0);
  for (const sp of rawSpans) {
    if (!depthMap.has(sp.spanId)) visit(sp, 0);
  }

  // Chronological playback order: sort by (startNano, depth, spanId)
  const chronoSpans = [...dfsOrdered].sort((a, b) => {
    if (a.startNano !== b.startNano) return a.startNano < b.startNano ? -1 : 1;
    const da = depthMap.get(a.spanId) ?? 0;
    const db = depthMap.get(b.spanId) ?? 0;
    if (da !== db) return da - db;
    return a.spanId.localeCompare(b.spanId);
  });

  const snapshotPaths = snapshot.files.map((f) => f.path);
  const buildingById = new Map(projection.buildings.map((b) => [b.id, b]));
  const districtById = new Map(projection.districts.map((d) => [d.id, d]));

  let mappedObservedCount = 0;
  let mappedInferredCount = 0;
  let externalUnmappedCount = 0;
  let errorSpanCount = 0;

  const compiledSpans: CompiledTraceSpan[] = chronoSpans.map((sp, idx) => {
    const screenedAttrs = screenAttributes(sp.rawAttributes, withheldCounter);
    const safeName = screenValue(sp.name, null, withheldCounter);
    const safeService = screenValue(sp.serviceName, null, withheldCounter);
    const safeScope = sp.scopeName ? screenValue(sp.scopeName, null, withheldCounter) : null;
    const safeStatusMsg = sp.statusMessage ? screenValue(sp.statusMessage, null, withheldCounter) : null;

    if (sp.statusCode === 'ERROR') errorSpanCount += 1;

    const events: CompiledTraceEvent[] = sp.rawEvents.map((ev) => ({
      name: screenValue(ev.name, null, withheldCounter),
      offsetMs: nanoDiffToMs(ev.timeNano >= minStart ? ev.timeNano : minStart, minStart),
      attributes: screenAttributes(ev.rawAttributes, withheldCounter),
    }));

    const startMs = nanoDiffToMs(sp.startNano, minStart);
    const endMs = nanoDiffToMs(sp.endNano, minStart);
    const durationMs = round2(Math.max(0, endMs - startMs));

    // Self-time = duration minus merged union of direct children intervals
    const directChildren = childrenMap.get(sp.spanId) ?? [];
    const childIntervals = directChildren
      .map((c) => [nanoDiffToMs(c.startNano, minStart), nanoDiffToMs(c.endNano, minStart)] as const)
      .sort((a, b) => a[0] - b[0]);
    let coveredMs = 0;
    let curLo = -1;
    let curHi = -1;
    for (const [lo, hi] of childIntervals) {
      const clampedLo = Math.max(startMs, lo);
      const clampedHi = Math.min(endMs, hi);
      if (clampedHi <= clampedLo) continue;
      if (curLo < 0) {
        curLo = clampedLo;
        curHi = clampedHi;
      } else if (clampedLo <= curHi) {
        curHi = Math.max(curHi, clampedHi);
      } else {
        coveredMs += curHi - curLo;
        curLo = clampedLo;
        curHi = clampedHi;
      }
    }
    if (curLo >= 0) coveredMs += curHi - curLo;
    const selfTimeMs = round2(Math.max(0, durationMs - coveredMs));
    const percentOfTrace = round2(Math.min(100, (durationMs / totalDurationMs) * 100));

    // 3-tier honest span-to-building mapping (REQ-orrery-map-surface-018)
    const rawFilePath = screenedAttrs['code.file.path'] || screenedAttrs['code.filepath'] || '';
    const rawLineStr = screenedAttrs['code.line.number'] || screenedAttrs['code.lineno'] || '';
    const parsedLine = /^\d+$/u.test(rawLineStr) ? Number.parseInt(rawLineStr, 10) : null;

    let mappingTier: TraceMappingTier = 'external-unmapped';
    let epistemicLabel: EpistemicLabel = 'unknown';
    let mappingBasis = 'External or unmapped span (no repository code.filepath or unique symbol match).';
    let filePath: string | null = null;
    let line: number | null = null;
    let rawRef: string | null = null;
    let buildingId: string | null = null;
    let buildingLabel: string | null = null;
    let districtId: string | null = null;
    let districtLabel: string | null = null;
    let externalCategory: string | null = null;

    // Tier 1: Exact OTel code.filepath / code.file.path (+ optional code.lineno) -> Observed
    const matchedExactPath = rawFilePath ? matchPathSuffix(rawFilePath, snapshotPaths) : null;
    if (matchedExactPath) {
      const coord = parsedLine && parsedLine > 0 ? `${matchedExactPath}:${parsedLine}` : matchedExactPath;
      const resolved = resolveSourceCoordinate(snapshot, projection, coord);
      if (resolved.status === 'resolved' && resolved.buildingId) {
        mappingTier = 'observed-code-location';
        epistemicLabel = 'observed';
        filePath = matchedExactPath;
        line = parsedLine && parsedLine > 0 ? parsedLine : 1;
        rawRef = `${matchedExactPath}:${line}`;
        buildingId = resolved.buildingId;
        const b = buildingById.get(resolved.buildingId);
        buildingLabel = b?.label ?? matchedExactPath;
        districtId = b?.districtId ?? null;
        districtLabel = (districtId ? districtById.get(districtId)?.label : null) ?? b?.districtLabel ?? 'Unknown';
        mappingBasis = `Observed OTel code.filepath${parsedLine ? `:${parsedLine}` : ''} resolved against snapshot ${snapshot.evaluation.snapshotRevision.slice(0, 12)}.`;
        mappedObservedCount += 1;
      }
    }

    // Tier 2: Deterministic symbol/namespace/span-name unique match -> Inferred
    if (mappingTier === 'external-unmapped' && !rawFilePath) {
      const inferred = inferFileBySymbol(safeName, screenedAttrs, snapshot, options.spanMapRules);
      if (inferred) {
        const coord = inferred.line ? `${inferred.path}:${inferred.line}` : inferred.path;
        const resolved = resolveSourceCoordinate(snapshot, projection, coord);
        if (resolved.status === 'resolved' && resolved.buildingId) {
          mappingTier = 'inferred-symbol-match';
          epistemicLabel = 'inferred';
          filePath = inferred.path;
          line = inferred.line ?? 1;
          rawRef = `${inferred.path}:${line}`;
          buildingId = resolved.buildingId;
          const b = buildingById.get(resolved.buildingId);
          buildingLabel = b?.label ?? inferred.path;
          districtId = b?.districtId ?? null;
          districtLabel = (districtId ? districtById.get(districtId)?.label : null) ?? b?.districtLabel ?? 'Unknown';
          mappingBasis = `Inferred: ${inferred.basis} (no code.filepath emitted on span).`;
          mappedInferredCount += 1;
        }
      }
    }

    const safeKind = screenValue(sp.kind, null, withheldCounter);

    // Tier 3: External / Unmapped (preserved honestly in flamegraph; never fakes a building)
    if (mappingTier === 'external-unmapped') {
      externalCategory = detectExternalCategory(safeName, screenedAttrs, safeKind);
      externalUnmappedCount += 1;
      const safeFileForBasis = rawFilePath ? screenValue(rawFilePath, null, withheldCounter) : '';
      mappingBasis = safeFileForBasis
        ? `External / Unmapped: code.filepath "${safeFileForBasis}" is outside this snapshot.`
        : `External / Unmapped (${externalCategory}): visible in flamegraph without fabricating a repository building.`;
    }
    const safeSpanId = screenValue(sp.spanId, null, withheldCounter);
    const rawParentId = sp.parentSpanId && byId.has(sp.parentSpanId) ? sp.parentSpanId : null;
    const safeParentSpanId = rawParentId ? screenValue(rawParentId, null, withheldCounter) : null;
    return {
      spanId: safeSpanId,
      parentSpanId: safeParentSpanId,
      depth: depthMap.get(sp.spanId) ?? 0,
      orderIndex: idx + 1,
      name: safeName,
      serviceName: safeService,
      scopeName: safeScope,
      kind: safeKind,
      statusCode: sp.statusCode,
      statusMessage: safeStatusMsg,
      startMs,
      endMs,
      durationMs,
      selfTimeMs,
      percentOfTrace,
      mappingTier,
      epistemicLabel,
      mappingBasis,
      filePath,
      line,
      rawRef,
      buildingId,
      buildingLabel,
      districtId,
      districtLabel,
      externalCategory,
      attributes: screenedAttrs,
      events,
      childSpanIds: directChildren.map((c) => screenValue(c.spanId, null, withheldCounter)),
    };
  });

  // Build parent -> child runtime edges between mapped spans (bridging across external spans with explicit disclosure)
  const compiledById = new Map(compiledSpans.map((s) => [s.spanId, s]));
  const edges: CompiledTraceEdge[] = [];
  const seenEdgeKey = new Set<string>();

  for (const child of compiledSpans) {
    if (!child.buildingId || !child.parentSpanId) continue;
    let ancestorId: string | null = child.parentSpanId;
    let viaExternal = false;
    let guard = 0;
    while (ancestorId && guard < 32) {
      guard += 1;
      const anc = compiledById.get(ancestorId);
      if (!anc) break;
      if (anc.buildingId) {
        const isSameFile = anc.buildingId === child.buildingId;
        const relation: CompiledTraceEdge['relation'] = isSameFile
          ? 'same-file-span'
          : viaExternal
            ? 'runtime-via-external'
            : 'runtime-parent-child';
        const bothObserved =
          anc.mappingTier === 'observed-code-location' && child.mappingTier === 'observed-code-location';
        const epistemicLabel: EpistemicLabel = bothObserved && !viaExternal ? 'observed' : 'inferred';
        const key = `${anc.spanId}->${child.spanId}`;
        if (!seenEdgeKey.has(key)) {
          seenEdgeKey.add(key);
          edges.push({
            id: `trace-edge:${key}`,
            fromSpanId: anc.spanId,
            toSpanId: child.spanId,
            fromOrderIndex: anc.orderIndex,
            toOrderIndex: child.orderIndex,
            fromBuildingId: anc.buildingId,
            toBuildingId: child.buildingId,
            relation,
            epistemicLabel,
            durationMs: child.durationMs,
            statusCode: child.statusCode,
            disclosure:
              epistemicLabel === 'observed'
                ? `Observed OTel runtime parent→child span (${anc.name} → ${child.name}, ${child.durationMs}ms).`
                : viaExternal
                  ? `Runtime span call bridged across intermediate external/unmapped span (${anc.name} → ${child.name}).`
                  : `Runtime span edge with Inferred symbol-matched endpoint (${anc.name} → ${child.name}).`,
          });
        }
        break;
      }
      viaExternal = true;
      ancestorId = anc.parentSpanId;
    }
  }

  const screenedResourceAttrs = screenAttributes(resourceAttrsRaw, withheldCounter);
  const rootName = compiledSpans[0]?.name ?? 'OTLP Trace';
  const rawTitle = options.title?.trim() || `${primaryService || 'trace'}: ${rootName}`;
  const safeTitle = screenValue(rawTitle, null, withheldCounter);
  const syntheticSample = options.syntheticSample === true;
  const sourceLabel = screenValue(
    options.sourceLabel?.trim() || (syntheticSample ? 'Synthetic OTLP sample trace' : 'OTLP JSON trace'),
    null,
    withheldCounter,
  );

  const tabularRows: TraceTabularRow[] = compiledSpans.map((s) => ({
    orderIndex: s.orderIndex,
    spanId: s.spanId,
    parentSpanId: s.parentSpanId,
    depth: s.depth,
    name: s.name,
    statusCode: s.statusCode,
    startMs: s.startMs,
    durationMs: s.durationMs,
    selfTimeMs: s.selfTimeMs,
    mappingTier: s.mappingTier,
    epistemicLabel: s.epistemicLabel,
    location: s.rawRef ?? `External (${s.externalCategory ?? 'unmapped'})`,
    districtLabel: s.districtLabel ?? 'External / Unmapped',
  }));

  const safeTraceId = screenValue(detectedTraceId, null, withheldCounter);
  const safeIdSeed = safeTraceId === SEC5_WITHHELD_PLACEHOLDER ? sha256Hex(detectedTraceId).slice(0, 12) : safeTraceId.slice(0, 12);

  return {
    schema: OTLP_TRACE_SCHEMA,
    id: `otlp-${safeIdSeed}-${sha256Hex(`${detectedTraceId}:${compiledSpans.length}:${totalDurationMs}`).slice(0, 6)}`,
    traceId: safeTraceId,
    title: safeTitle,
    serviceName: screenValue(primaryService || 'unknown-service', null, withheldCounter),
    syntheticSample,
    sourceLabel,
    evaluationRevision: snapshot.evaluation.snapshotRevision,
    asOfInstant: snapshot.evaluation.asOfInstant,
    totalDurationMs,
    spanCount: compiledSpans.length,
    mappedObservedCount,
    mappedInferredCount,
    externalUnmappedCount,
    errorSpanCount,
    sec5WithheldCount: withheldCounter.withheld,
    resourceAttributes: screenedResourceAttrs,
    spans: compiledSpans,
    edges,
    tabularRows,
    provenanceDisclosure: syntheticSample
      ? 'Synthetic OTLP demonstration trace (not captured from a live production execution). Non-authoritative overlay (VIS-2 / VIS-6).'
      : 'Observed OpenTelemetry OTLP trace overlay (VIS-6: never mutates observed status or home coordinates; all span attributes screened under SEC-5).',
  };
}

/**
 * Validates that an optional Tempo base URL stays confined to localhost or the
 * tailnet (SEC-1 / D19). Refuses arbitrary external hosts fail-closed.
 */
export function validateTempoBaseUrl(rawUrl: string): { ok: true; url: string } | { ok: false; reason: string } {
  return validateLoopbackOrTailnetUrl(rawUrl, {
    label: 'Tempo base URL',
    allowTailnetCgnatHttp: true,
    forbidQueryAndHash: true,
  });
}

/**
 * Builds a realistic, explicitly disclosed synthetic OTLP JSON trace for the
 * bundled `ontological` codebase exercising all 3 span mapping tiers
 * (`Observed` code.filepath:lineno, `Inferred` symbol match, and `External / Unmapped` SQLite I/O).
 */
export function buildSampleOntologicalOtlpTrace(): Record<string, unknown> {
  const baseNs = 1_766_000_000_000_000_000n;
  const ns = (ms: number): string => (baseNs + BigInt(Math.round(ms * 1_000_000))).toString();
  const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';

  return {
    resourceSpans: [
      {
        resource: {
          attributes: [
            { key: 'service.name', value: { stringValue: 'ontological-engine' } },
            { key: 'service.version', value: { stringValue: '0.1.0-synthetic-demo' } },
            { key: 'deployment.environment', value: { stringValue: 'local-demo' } },
          ],
        },
        scopeSpans: [
          {
            scope: { name: 'ontological.tracing.demo', version: '1.0.0' },
            spans: [
              {
                traceId,
                spanId: '00f067aa0ba902b1',
                name: 'Engine::commit_command',
                kind: 2,
                startTimeUnixNano: ns(0),
                endTimeUnixNano: ns(42.6),
                status: { code: 1 },
                attributes: [
                  { key: 'code.filepath', value: { stringValue: 'core/engine/src/engine.rs' } },
                  { key: 'code.lineno', value: { intValue: '651' } },
                  { key: 'code.function', value: { stringValue: 'Engine::commit' } },
                  { key: 'ontological.command.kind', value: { stringValue: 'UpsertEntity' } },
                  { key: 'ontological.batch.size', value: { intValue: '12' } },
                ],
                events: [
                  {
                    name: 'command.admitted',
                    timeUnixNano: ns(1.2),
                    attributes: [{ key: 'queue.depth', value: { intValue: '3' } }],
                  },
                ],
              },
              {
                traceId,
                spanId: '00f067aa0ba902b2',
                parentSpanId: '00f067aa0ba902b1',
                name: 'Inner::attempt_inner',
                kind: 1,
                startTimeUnixNano: ns(2.4),
                endTimeUnixNano: ns(24.8),
                status: { code: 1 },
                attributes: [
                  { key: 'code.filepath', value: { stringValue: 'core/engine/src/commit.rs' } },
                  { key: 'code.lineno', value: { intValue: '382' } },
                  { key: 'code.function', value: { stringValue: 'Inner::attempt_inner' } },
                  { key: 'ontological.attempt', value: { intValue: '1' } },
                ],
              },
              {
                traceId,
                spanId: '00f067aa0ba902b3',
                parentSpanId: '00f067aa0ba902b2',
                name: 'Event::digest_and_append',
                kind: 1,
                startTimeUnixNano: ns(5.1),
                endTimeUnixNano: ns(19.4),
                status: { code: 1 },
                attributes: [
                  { key: 'code.filepath', value: { stringValue: 'core/engine/src/journal.rs' } },
                  { key: 'code.lineno', value: { intValue: '353' } },
                  { key: 'journal.hash_alg', value: { stringValue: 'sha256' } },
                  { key: 'journal.event_bytes', value: { intValue: '2840' } },
                ],
              },
              {
                traceId,
                spanId: '00f067aa0ba902b4',
                parentSpanId: '00f067aa0ba902b3',
                name: 'sqlite.transaction.commit',
                kind: 3,
                startTimeUnixNano: ns(8.0),
                endTimeUnixNano: ns(17.9),
                status: { code: 1 },
                attributes: [
                  { key: 'db.system', value: { stringValue: 'sqlite' } },
                  { key: 'db.operation', value: { stringValue: 'INSERT INTO journal_events' } },
                  { key: 'db.sqlite.wal_mode', value: { boolValue: true } },
                ],
                events: [
                  {
                    name: 'wal.fsync',
                    timeUnixNano: ns(16.8),
                    attributes: [{ key: 'pages_flushed', value: { intValue: '4' } }],
                  },
                ],
              },
              {
                traceId,
                spanId: '00f067aa0ba902b5',
                parentSpanId: '00f067aa0ba902b1',
                name: 'Outbox::forward_events',
                kind: 4,
                startTimeUnixNano: ns(25.5),
                endTimeUnixNano: ns(33.2),
                status: { code: 1 },
                attributes: [
                  { key: 'code.filepath', value: { stringValue: 'core/engine/src/outbox.rs' } },
                  { key: 'code.lineno', value: { intValue: '348' } },
                  { key: 'outbox.published_count', value: { intValue: '1' } },
                ],
              },
              {
                traceId,
                spanId: '00f067aa0ba902b6',
                parentSpanId: '00f067aa0ba902b5',
                name: 'projection::apply_delta',
                kind: 5,
                startTimeUnixNano: ns(33.6),
                endTimeUnixNano: ns(41.8),
                status: { code: 2, message: 'stale projection watermark retried once' },
                attributes: [
                  // Deliberately omits code.filepath to demonstrate Tier-2 Inferred symbol matching!
                  { key: 'code.namespace', value: { stringValue: 'core::projection' } },
                  { key: 'code.function', value: { stringValue: 'apply_delta' } },
                  { key: 'projection.watermark_lag_ms', value: { intValue: '8' } },
                ],
                events: [
                  {
                    name: 'exception',
                    timeUnixNano: ns(36.2),
                    attributes: [
                      { key: 'exception.type', value: { stringValue: 'WatermarkConflict' } },
                      { key: 'exception.message', value: { stringValue: 'optimistic watermark mismatch on shard 0; retried' } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}
