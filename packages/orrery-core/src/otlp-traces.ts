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
  /** True when the event lacked a valid timestamp or trace start could not be established (`Codex E11`, `VIS-2`). */
  readonly timingUnknown?: boolean;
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
  /** True when start/end timestamps were missing, invalid, or reversed so timing could not be observed (`Codex R2-1 T1`, `agy R2-1 M-1`). */
  readonly timingUnknown?: boolean;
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
  readonly timingUnknown: boolean;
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
  /** True when zero spans in the trace carried valid complete timing (`Codex E11`, `VIS-2`). */
  readonly totalDurationUnknown?: boolean;
  readonly spanCount: number;
  readonly mappedObservedCount: number;
  readonly mappedInferredCount: number;
  readonly externalUnmappedCount: number;
  readonly errorSpanCount: number;
  readonly sec5WithheldCount: number;
  /** Count of spans ignored because they belonged to a different traceId in a multi-trace OTLP batch (`Codex R2-1 T2`). */
  readonly excludedOtherTraceSpanCount?: number;
  /** Count of duplicate spanIds disambiguated rather than silently dropped (`Claude R2-1`). */
  readonly duplicateSpanIdCount?: number;
  /** Count of child spans whose parentSpanId matched a duplicated spanId and was left unlinked honestly (`Codex E12`). */
  readonly ambiguousParentLinkCount?: number;
  /** Count of spans with missing, invalid, or reversed timestamps (`Codex R2-1 T1`, `agy R2-1 M-1`). */
  readonly timingUnknownSpanCount?: number;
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
  /** Optional explicit traceId to select when an OTLP batch contains multiple traces (`Codex R2-1 T2`). */
  readonly traceId?: string;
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

// Strictly monotonic SEC-5 sensitive attribute key screening (`VIS-4` Owner-Class 2):
// - Every singular `token` segment (including `oauth.cached_token`, `security.context_token`, `login.input_token`,
//   `token_count`) is ALWAYS withheld with ZERO exemptions (strict superset of baseline `main`).
// - Plural `tokens` is ALSO withheld unless the FULL key is an exact OTel AI/LLM usage telemetry counter
//   (`gen_ai.usage.*_tokens`, `llm.*_tokens`, `llm.usage.*_tokens`).
const SENSITIVE_ATTR_KEY_RE =
  /(?:^|[._-])(?:auth|authorization|proxy[-_]?authorization|basic[-_]?auth|cookie|cookies|set[-_]?cookie|password|passwords|passwd|passphrase|passphrases|pwd|pgpass|pat|github[-_]?pat|secret|secrets|token|(?:auth|access|refresh|session|bearer|csrf|xsrf|id|api|oauth|jwt|secret|security|client)[-_]?tokens?|(?:api|access|secret|signing|encryption|session|auth|ssh|private)[-_]?keys?|credential|credentials|session[-_]?id|bearer|jwt|dsn|connection[-_]?string|webhook[-_]?url|otp|totp|hotp|pin|pin[-_]?code|csrf|xsrf)(?:$|[._-])/iu;

// Standalone/leaf `pass` (`pass`, `db.pass`, `smtp_pass`) catches short password keys without hiding `pass_count`/`passed` (`Claude`).
const SENSITIVE_LEAF_PASS_RE = /(?:^|[._-])pass$/iu;

const SENSITIVE_PLURAL_TOKENS_RE = /(?:^|[._-])tokens(?:$|[._-])/iu;
const SAFE_PLURAL_LLM_USAGE_TOKEN_KEY_RE =
  /^(?:gen_ai\.usage|llm(?:\.usage)?)\.(?:input|output|prompt|completion|total|max|cached|reasoning|cache_read|cache_creation)_tokens$/iu;

// Joined-word sensitive substrings (`PGPASSWORD`, `DBPASSWORD`, `MYSQLPWD`, `SESSIONTOKEN`, `CSRFTOKEN`, `BEARERTOKEN`, `IDTOKEN`, `BASICAUTH`, `slackWebhookUrl`, etc.).
const SENSITIVE_ATTR_SUBSTR_RE =
  /(?:password|passwd|passphrase|pgpass|dbpass|smtppass|redispass|authpass|userpass|proxypass|secret|credential|apikey|privatekey|signingkey|accesskey|secretkey|encryptionkey|jwttoken|accesstoken|refreshtoken|sessiontoken|csrftoken|xsrftoken|bearertoken|idtoken|apitoken|authtoken|oauthtoken|securitytoken|sessionid|connectionstring|basicauth|pincode|slackwebhook|webhookurl|githubpat)/iu;

function matchesSensitiveNormalizedKey(k: string): boolean {
  if (SENSITIVE_ATTR_KEY_RE.test(k) || SENSITIVE_LEAF_PASS_RE.test(k) || SENSITIVE_ATTR_SUBSTR_RE.test(k)) {
    return true;
  }
  if (SENSITIVE_PLURAL_TOKENS_RE.test(k) && !SAFE_PLURAL_LLM_USAGE_TOKEN_KEY_RE.test(k)) {
    return true;
  }
  return false;
}

function isSensitiveAttrKey(key: string): boolean {
  if (!key) return false;
  if (matchesSensitiveNormalizedKey(key)) return true;
  // Split BOTH acronym-PascalCase (`DBPassword` -> `DB_Password`, `HTTPAuthorization` -> `HTTP_Authorization`,
  // `SQLDsn` -> `SQL_Dsn`, `TLSPrivateKey` -> `TLS_Private_Key`) AND camelCase (`dbPassword` -> `db_Password`) (`agy R2-2 E2`, `Claude R2-2`)!
  const splitWords = key
    .replace(/([A-Z]+)([A-Z][a-z])/gu, '$1_$2')
    .replace(/([a-z0-9])([A-Z])/gu, '$1_$2');
  return splitWords !== key && matchesSensitiveNormalizedKey(splitWords);
}

const MAX_UINT64_NANO = 18_446_744_073_709_551_615n;
const WITHHELD_SPAN_ID_PREFIX = 'withheld-span-';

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
 * SEC-5 fail-closed OTLP ID reader (`agy R5 E-1`, `agy R2-1 M-2`): screens the RAW trimmed string
 * BEFORE any Base64-to-hex normalization so secret tokens (including AWS AKIA/ASIA access keys)
 * can NEVER be reversibly hex-encoded past `screenTextFailClosed`.
 * For `spanId`, secret-withheld IDs receive unique deterministic opaque placeholders (`withheld-span-N`)
 * instead of colliding on `"[SEC-5 withheld]"`; for `parentSpanId`, secret-withheld IDs return `undefined`
 * so unrelated spans never join into fabricated parent->child edges!
 */
function screenAndNormalizeOtlpId(
  raw: unknown,
  counter: { withheld: number },
  role: 'trace' | 'span' | 'parent' = 'trace',
): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed === SEC5_WITHHELD_PLACEHOLDER) {
    if (role === 'parent') return undefined;
    return SEC5_WITHHELD_PLACEHOLDER;
  }
  if (role === 'span' && trimmed.startsWith(WITHHELD_SPAN_ID_PREFIX) && /^withheld-span-[0-9a-f]+$/iu.test(trimmed)) {
    return trimmed;
  }
  if (!screenTextFailClosed(trimmed).ok) {
    counter.withheld += 1;
    if (role === 'parent') return undefined;
    return SEC5_WITHHELD_PLACEHOLDER;
  }
  const normalized = normalizeOtlpId(trimmed);
  const res = screenTextFailClosed(normalized);
  if (!res.ok) {
    counter.withheld += 1;
    if (role === 'parent') return undefined;
    return SEC5_WITHHELD_PLACEHOLDER;
  }
  return res.text;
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
  if (keyHint && isSensitiveAttrKey(keyHint)) {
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

/**
 * Strictly parses valid uint64 Unix nanosecond timestamps (`0 <= v <= 2^64-1`).
 * Missing, non-numeric, negative, or oversized (>20 digit) values return `null` so
 * malformed spans NEVER fabricate 56-year epoch-0 durations or `Infinity`/`NaN` (`Codex R2-1 T1`, `agy R2-1 M-1`).
 */
function parseNanoTimestamp(raw: unknown): bigint | null {
  if (typeof raw === 'bigint') {
    return raw >= 0n && raw <= MAX_UINT64_NANO ? raw : null;
  }
  if (typeof raw === 'number') {
    // Reject fractional floats (only exact non-negative safe integers are valid nanosecond timestamps; `Codex R2-2 T2`).
    if (!Number.isFinite(raw) || !Number.isInteger(raw) || raw < 0) return null;
    const v = BigInt(raw);
    return v <= MAX_UINT64_NANO ? v : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!/^\d{1,20}$/u.test(trimmed)) return null;
    try {
      const v = BigInt(trimmed);
      return v >= 0n && v <= MAX_UINT64_NANO ? v : null;
    } catch {
      return null;
    }
  }
  return null;
}

function nanoDiffToMs(a: bigint, b: bigint): number {
  const diff = a >= b ? a - b : 0n;
  // Convert to microseconds first for high precision without BigInt overflow; guard finite output!
  const micros = Number(diff / 1_000n);
  if (!Number.isFinite(micros)) return 0;
  const ms = round2(micros / 1_000);
  return Number.isFinite(ms) ? ms : 0;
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
  const parsed = parseNanoTimestamp(raw);
  if (parsed !== null) return parsed.toString();
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed && !screenTextFailClosed(trimmed).ok) counter.withheld += 1;
  }
  return undefined;
}

function sanitizeOtlpAnyValue(
  val: unknown,
  keyHint: string | null,
  counter: { withheld: number },
  depth = 0,
): Record<string, unknown> {
  if (keyHint && isSensitiveAttrKey(keyHint)) {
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
              const safeTraceId = screenAndNormalizeOtlpId(sp['traceId'], counter, 'trace');
              const safeSpanId = screenAndNormalizeOtlpId(sp['spanId'], counter, 'span');
              const safeParentSpanId = screenAndNormalizeOtlpId(sp['parentSpanId'], counter, 'parent');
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
  hasExplicitSpanId: boolean;
  hadOriginalParent: boolean;
  parentSpanId: string | null;
  name: string;
  serviceName: string;
  resourceAttrs: Readonly<Record<string, string>>;
  scopeName: string | null;
  kind: string;
  statusCode: OtlpSpanStatusCode;
  statusMessage: string | null;
  rawStartNano: bigint | null;
  rawEndNano: bigint | null;
  startNano: bigint;
  endNano: bigint;
  timingUnknown: boolean;
  rawAttributes: Record<string, string>;
  rawEvents: readonly { name: string; timeNano: bigint | null; rawAttributes: Record<string, string> }[];
  rawTraceId: string | null;
  traceId: string;
  canonicalFingerprint: string;
}

function canonicalRecordJson(rec: Readonly<Record<string, string>>): string {
  const keys = Object.keys(rec).sort();
  if (keys.length === 0) return '{}';
  const ordered: Record<string, string> = {};
  for (const k of keys) ordered[k] = rec[k]!;
  return JSON.stringify(ordered);
}

function canonicalEventsJson(
  events: readonly { name: string; timeNano: bigint | null; rawAttributes: Record<string, string> }[],
): string {
  if (events.length === 0) return '[]';
  return JSON.stringify(
    events.map((ev) => [ev.name, ev.timeNano !== null ? ev.timeNano.toString() : null, canonicalRecordJson(ev.rawAttributes)]),
  );
}

/**
 * Compiles a standard OpenTelemetry OTLP JSON trace (supporting both `resourceSpans`
 * and Tempo `batches` envelopes) into a synchronized floating flamegraph + 3D story
 * overlay bound to `(snapshot, projection)` with fail-closed SEC-5 screening.
 * Unsanitized direct/offline callers automatically route through `sanitizeOtlpPayloadAtIngest()`
 * (`agy R2-1 E-1 / S-1`) so nested `kvlistValue` and plain-object keys can NEVER bypass SEC-5.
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

  const inputResourceSpans = Array.isArray(otlpPayload['resourceSpans'])
    ? otlpPayload['resourceSpans']
    : Array.isArray(otlpPayload['batches'])
      ? otlpPayload['batches']
      : null;

  if (!inputResourceSpans || inputResourceSpans.length === 0) {
    throw new Error('OTLP payload must contain a non-empty resourceSpans (or Tempo batches) array.');
  }

  // Unified SEC-5 ingest sanitization (`agy R2-1 E-1 / S-1`):
  // when not pre-sanitized by the daemon, sanitize the full OTLP envelope first!
  let effectivePayload: Record<string, unknown> = otlpPayload;
  let initialWithheld = 0;
  if (
    typeof options.preSanitizedWithheldCount === 'number' &&
    Number.isFinite(options.preSanitizedWithheldCount) &&
    options.preSanitizedWithheldCount >= 0
  ) {
    initialWithheld = Math.floor(options.preSanitizedWithheldCount);
  } else {
    const sanitized = sanitizeOtlpPayloadAtIngest(otlpPayload);
    effectivePayload = sanitized.payload;
    initialWithheld = sanitized.withheldCount;
  }

  const rawResourceSpans = Array.isArray(effectivePayload['resourceSpans'])
    ? effectivePayload['resourceSpans']
    : Array.isArray(effectivePayload['batches'])
      ? effectivePayload['batches']
      : [];

  const withheldCounter = { withheld: initialWithheld };
  const allParsedSpans: RawParsedSpan[] = [];
  // Screen explicit `options.traceId` via `screenAndNormalizeOtlpId` so secrets never echo in error messages (`agy R2-2 E2`)!
  const requestedTraceId = options.traceId?.trim()
    ? screenAndNormalizeOtlpId(options.traceId.trim(), withheldCounter, 'trace')
    : '';
  const explicitTraceStats = new Map<string, { count: number; minStart: bigint | null }>();
  const seenExactExplicitByTrace = new Set<string>();

  for (const rs of rawResourceSpans) {
    if (!isRecord(rs)) continue;
    const rsAttrs = isRecord(rs['resource']) ? extractAttributesMap(rs['resource']['attributes']) : {};
    const serviceName = rsAttrs['service.name'] || snapshot.projectName || 'unknown-service';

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
        const rawTid = screenAndNormalizeOtlpId(sp['traceId'], withheldCounter, 'trace') || null;
        const screenedSpanId = screenAndNormalizeOtlpId(sp['spanId'], withheldCounter, 'span');
        const hasRawParentField =
          typeof sp['parentSpanId'] === 'string' && sp['parentSpanId'].trim().length > 0;
        const parentSpanId = screenAndNormalizeOtlpId(sp['parentSpanId'], withheldCounter, 'parent') || null;
        const name = typeof sp['name'] === 'string' && sp['name'].trim() ? sp['name'].trim() : 'unnamed-span';
        const rawStartNano = parseNanoTimestamp(sp['startTimeUnixNano']);
        const rawEndNano = parseNanoTimestamp(sp['endTimeUnixNano']);
        let timingUnknown = false;
        let startNano = 0n;
        let endNano = 0n;
        if (rawStartNano !== null && rawEndNano !== null) {
          startNano = rawStartNano;
          if (rawEndNano >= rawStartNano) {
            endNano = rawEndNano;
          } else {
            endNano = rawStartNano;
            timingUnknown = true;
          }
        } else if (rawStartNano !== null) {
          startNano = rawStartNano;
          endNano = rawStartNano;
          timingUnknown = true;
        } else if (rawEndNano !== null) {
          // Never anchor missing/invalid start to epoch 0 (1970) -> avoids 56-year fabricated spans (`Codex R2-1 T1`, `agy R2-1 M-1`)!
          startNano = rawEndNano;
          endNano = rawEndNano;
          timingUnknown = true;
        } else {
          timingUnknown = true;
        }
        const kind = normalizeSpanKind(sp['kind'], withheldCounter);
        const status = normalizeStatusCode(sp['status'], withheldCounter);
        const rawAttributes = extractAttributesMap(sp['attributes']);
        const rawEvents = Array.isArray(sp['events'])
          ? sp['events'].filter(isRecord).map((ev) => ({
              name: typeof ev['name'] === 'string' ? ev['name'] : 'event',
              timeNano: parseNanoTimestamp(ev['timeUnixNano']),
              rawAttributes: extractAttributesMap(ev['attributes']),
            }))
          : [];
        const contentBasis = JSON.stringify([
          rawTid || 'anon',
          parentSpanId ?? '',
          name,
          serviceName,
          scopeName ?? '',
          kind,
          status.code,
          status.message ?? '',
          rawStartNano !== null ? rawStartNano.toString() : null,
          rawEndNano !== null ? rawEndNano.toString() : null,
          canonicalRecordJson(rawAttributes),
          canonicalEventsJson(rawEvents),
          canonicalRecordJson(rsAttrs),
        ]);
        // Content-hashed synthetic spanId when omitted OR secret-withheld so output is 100% input-order independent (`Claude R5`).
        const isWithheldSpanId = screenedSpanId === SEC5_WITHHELD_PLACEHOLDER;
        const hasExplicitSpanId = Boolean(screenedSpanId && !isWithheldSpanId);
        const spanId = isWithheldSpanId
          ? `${WITHHELD_SPAN_ID_PREFIX}${sha256Hex(`withheld-span:${contentBasis}`).slice(0, 12)}`
          : (screenedSpanId || sha256Hex(contentBasis).slice(0, 16));
        const canonicalFingerprint = JSON.stringify([spanId, contentBasis]);

        // Collapse exact explicit-ID resends BEFORE trace selection statistics so transport retries
        // can NEVER inflate a trace's span count or flip automatic trace selection (`Codex R5 F6`)!
        if (hasExplicitSpanId) {
          const dedupKey = `${rawTid ?? ''}\u0000${canonicalFingerprint}`;
          if (seenExactExplicitByTrace.has(dedupKey)) continue;
          seenExactExplicitByTrace.add(dedupKey);
        }

        if (rawTid) {
          const prev = explicitTraceStats.get(rawTid);
          const timedStart = !timingUnknown ? startNano : null;
          if (!prev) {
            explicitTraceStats.set(rawTid, { count: 1, minStart: timedStart });
          } else {
            prev.count += 1;
            if (timedStart !== null && (prev.minStart === null || timedStart < prev.minStart)) {
              prev.minStart = timedStart;
            }
          }
        }

        allParsedSpans.push({
          spanId,
          hasExplicitSpanId,
          hadOriginalParent: hasRawParentField,
          parentSpanId,
          name,
          serviceName,
          resourceAttrs: rsAttrs,
          scopeName,
          kind,
          statusCode: status.code,
          statusMessage: status.message,
          rawStartNano,
          rawEndNano,
          startNano,
          endNano,
          timingUnknown,
          rawAttributes,
          rawEvents,
          rawTraceId: rawTid,
          traceId: rawTid || '00000000000000000000000000000000',
          canonicalFingerprint,
        });
      }
    }
  }

  if (allParsedSpans.length === 0) {
    throw new Error('OTLP payload contains zero spans.');
  }

  // Strictly order-independent trace partitioning (`Codex E12`, `agy R2-2 M3`):
  // - If `options.traceId` is requested, select strictly that traceId.
  // - Otherwise pick winning explicit traceId deterministically by:
  //   (1) highest span count, (2) earliest valid start timestamp, (3) lexicographic traceId.
  // - Unidentified spans (`rawTraceId === null`) inherit `detectedTraceId` cleanly ONLY when there is at most
  //   ONE distinct explicit traceId in the batch, and are quarantined when multiple explicit traces compete.
  let autoSelectedTraceId = '';
  if (!requestedTraceId && explicitTraceStats.size > 0) {
    const ranked = [...explicitTraceStats.entries()].sort(([idA, a], [idB, b]) => {
      if (b.count !== a.count) return b.count - a.count;
      if (a.minStart !== null && b.minStart !== null && a.minStart !== b.minStart) {
        return a.minStart < b.minStart ? -1 : 1;
      }
      if (a.minStart !== null && b.minStart === null) return -1;
      if (a.minStart === null && b.minStart !== null) return 1;
      return idA < idB ? -1 : idA > idB ? 1 : 0;
    });
    autoSelectedTraceId = ranked[0]![0];
  }
  const detectedTraceId = requestedTraceId || autoSelectedTraceId || '00000000000000000000000000000000';
  const allowUnidentifiedInherit = !requestedTraceId && explicitTraceStats.size <= 1;
  const rawSpans: RawParsedSpan[] = [];
  let excludedOtherTraceSpanCount = 0;
  for (const sp of allParsedSpans) {
    if (sp.rawTraceId === null) {
      if (allowUnidentifiedInherit) {
        sp.traceId = detectedTraceId;
        rawSpans.push(sp);
      } else {
        excludedOtherTraceSpanCount += 1;
      }
      continue;
    }
    if (sp.rawTraceId !== detectedTraceId) {
      excludedOtherTraceSpanCount += 1;
      continue;
    }
    sp.traceId = detectedTraceId;
    rawSpans.push(sp);
  }
  if (rawSpans.length === 0) {
    const safeDisp = screenTextFailClosed(detectedTraceId).ok ? detectedTraceId : SEC5_WITHHELD_PLACEHOLDER;
    throw new Error(`OTLP payload contains zero spans matching traceId "${safeDisp}".`);
  }

  // Canonicalize span ordering BEFORE deduplicating/disambiguating spanIds so renaming is strictly permutation-invariant
  // even when colliding spans differ only in attributes or events (`Codex E11`, `Claude`).
  rawSpans.sort((a, b) => {
    if (a.startNano !== b.startNano) return a.startNano < b.startNano ? -1 : 1;
    if (a.endNano !== b.endNano) return a.endNano > b.endNano ? -1 : 1;
    if (a.spanId !== b.spanId) return a.spanId < b.spanId ? -1 : 1;
    if (a.name !== b.name) return a.name < b.name ? -1 : 1;
    if (a.serviceName !== b.serviceName) return a.serviceName < b.serviceName ? -1 : 1;
    const pa = a.parentSpanId ?? '';
    const pb = b.parentSpanId ?? '';
    if (pa !== pb) return pa < pb ? -1 : 1;
    return a.canonicalFingerprint < b.canonicalFingerprint
      ? -1
      : a.canonicalFingerprint > b.canonicalFingerprint
        ? 1
        : 0;
  });

  // Collapse exact identical resends of an explicit spanId so retries do not duplicate spans or detach children (`Claude`).
  const dedupedSpans: RawParsedSpan[] = [];
  const seenExactExplicitFingerprints = new Set<string>();
  for (const sp of rawSpans) {
    if (sp.hasExplicitSpanId) {
      if (seenExactExplicitFingerprints.has(sp.canonicalFingerprint)) continue;
      seenExactExplicitFingerprints.add(sp.canonicalFingerprint);
    }
    dedupedSpans.push(sp);
  }
  rawSpans.length = 0;
  rawSpans.push(...dedupedSpans);

  // Disambiguate remaining distinct colliding spanIds within the same trace rather than silently overwriting/dropping spans (`Claude R2-1`)!
  const seenSpanIdCount = new Map<string, number>();
  const duplicatedOriginalSpanIds = new Set<string>();
  let duplicateSpanIdCount = 0;
  for (const sp of rawSpans) {
    const origId = sp.spanId;
    const prevCount = seenSpanIdCount.get(origId) ?? 0;
    seenSpanIdCount.set(origId, prevCount + 1);
    if (prevCount > 0) {
      duplicateSpanIdCount += 1;
      duplicatedOriginalSpanIds.add(origId);
      sp.spanId = `${origId}#dup-${prevCount}`;
    }
  }

  // Determine trace time bounds strictly from spans with valid complete timing (`!sp.timingUnknown`; `Codex R2-1 T1`, `agy R2-1 M-1`)
  // so missing/invalid timestamps can NEVER distort `totalDurationMs` or flamegraph scale!
  let minStart: bigint | null = null;
  let maxEnd: bigint | null = null;
  let timingUnknownSpanCount = 0;
  for (const sp of rawSpans) {
    if (sp.timingUnknown) {
      timingUnknownSpanCount += 1;
      continue;
    }
    if (minStart === null || sp.startNano < minStart) minStart = sp.startNano;
    if (maxEnd === null || sp.endNano > maxEnd) maxEnd = sp.endNano;
  }
  const totalDurationUnknown = minStart === null;
  const traceMinStart = minStart ?? 0n;
  const traceMaxEnd = maxEnd ?? traceMinStart;
  for (const sp of rawSpans) {
    if (sp.timingUnknown) {
      sp.startNano = traceMinStart;
      sp.endNano = traceMinStart;
    }
  }
  // Preserve exact 0ms for genuinely zero-duration traces (never fabricate 0.01ms into published data; `Codex R2-2 T2`).
  const totalDurationMs = minStart !== null ? nanoDiffToMs(traceMaxEnd, traceMinStart) : 0;

  // Build parent -> children map; refuse arbitrary attachment when parentSpanId was duplicated OR forms a parent cycle (`Codex E11/E12`, `VIS-2`).
  // Linear O(N) 3-color graph state (`1 = visiting`, `2 = resolved`) avoids O(N^2) ancestor walks on deep span chains (`agy R5-H1`, `Codex R5 F12`, `Claude R5 #4`).
  const byId = new Map(rawSpans.map((s) => [s.spanId, s]));
  const cyclicSpanIds = new Set<string>();
  const visitState = new Map<string, 1 | 2>();
  for (const sp of rawSpans) {
    if (visitState.has(sp.spanId)) continue;
    if (!sp.parentSpanId || duplicatedOriginalSpanIds.has(sp.parentSpanId)) {
      visitState.set(sp.spanId, 2);
      continue;
    }
    const pathIdx = new Map<string, number>();
    const chain: string[] = [];
    let cur: RawParsedSpan | undefined = sp;
    while (cur) {
      const state = visitState.get(cur.spanId);
      if (state === 1) {
        const seenAt = pathIdx.get(cur.spanId);
        if (seenAt !== undefined) {
          for (let k = seenAt; k < chain.length; k += 1) cyclicSpanIds.add(chain[k]!);
        }
        break;
      }
      if (state === 2) break;
      visitState.set(cur.spanId, 1);
      pathIdx.set(cur.spanId, chain.length);
      chain.push(cur.spanId);
      if (!cur.parentSpanId || duplicatedOriginalSpanIds.has(cur.parentSpanId)) break;
      cur = byId.get(cur.parentSpanId);
    }
    for (const id of chain) visitState.set(id, 2);
  }

  const childrenMap = new Map<string, RawParsedSpan[]>();
  const roots: RawParsedSpan[] = [];
  let ambiguousParentLinkCount = 0;
  let cyclicParentLinkCount = 0;

  for (const sp of rawSpans) {
    if (sp.parentSpanId && duplicatedOriginalSpanIds.has(sp.parentSpanId)) {
      ambiguousParentLinkCount += 1;
      sp.parentSpanId = null;
      roots.push(sp);
      continue;
    }
    if (cyclicSpanIds.has(sp.spanId)) {
      cyclicParentLinkCount += 1;
      ambiguousParentLinkCount += 1;
      sp.parentSpanId = null;
      roots.push(sp);
      continue;
    }
    if (sp.parentSpanId && sp.parentSpanId !== sp.spanId && byId.has(sp.parentSpanId)) {
      const list = childrenMap.get(sp.parentSpanId) ?? [];
      list.push(sp);
      childrenMap.set(sp.parentSpanId, list);
    } else {
      roots.push(sp);
    }
  }

  const sortSpans = (a: RawParsedSpan, b: RawParsedSpan): number => {
    if (a.timingUnknown !== b.timingUnknown) return a.timingUnknown ? 1 : -1;
    if (a.startNano !== b.startNano) return a.startNano < b.startNano ? -1 : 1;
    if (a.endNano !== b.endNano) return a.endNano > b.endNano ? -1 : 1;
    return a.spanId < b.spanId ? -1 : a.spanId > b.spanId ? 1 : 0;
  };
  roots.sort(sortSpans);
  for (const list of childrenMap.values()) list.sort(sortSpans);

  // Assign tree depth via explicit iterative DFS (handles 12,000+ chained spans without stack overflow, `Claude R2-1`!)
  const depthMap = new Map<string, number>();
  const dfsOrdered: RawParsedSpan[] = [];
  const visitIterative = (rootSpan: RawParsedSpan): void => {
    const stack: Array<{ sp: RawParsedSpan; depth: number }> = [{ sp: rootSpan, depth: 0 }];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (depthMap.has(cur.sp.spanId)) continue;
      depthMap.set(cur.sp.spanId, cur.depth);
      dfsOrdered.push(cur.sp);
      const kids = childrenMap.get(cur.sp.spanId);
      if (kids && kids.length > 0) {
        for (let k = kids.length - 1; k >= 0; k -= 1) {
          const child = kids[k]!;
          if (!depthMap.has(child.spanId)) {
            stack.push({ sp: child, depth: cur.depth + 1 });
          }
        }
      }
    }
  };
  for (const r of roots) visitIterative(r);
  for (const sp of rawSpans) {
    if (!depthMap.has(sp.spanId)) visitIterative(sp);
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

    const events: CompiledTraceEvent[] = sp.rawEvents.map((ev) => {
      const evTimingUnknown = ev.timeNano === null || minStart === null || ev.timeNano < traceMinStart;
      return {
        name: screenValue(ev.name, null, withheldCounter),
        offsetMs: !evTimingUnknown ? nanoDiffToMs(ev.timeNano!, traceMinStart) : 0,
        ...(evTimingUnknown ? { timingUnknown: true } : {}),
        attributes: screenAttributes(ev.rawAttributes, withheldCounter),
      };
    });

    const startMs = nanoDiffToMs(sp.startNano, traceMinStart);
    const endMs = nanoDiffToMs(sp.endNano, traceMinStart);
    const durationMs = round2(Math.max(0, endMs - startMs));

    // Self-time = duration minus merged union of direct children intervals
    const directChildren = childrenMap.get(sp.spanId) ?? [];
    const childIntervals = directChildren
      .map((c) => [nanoDiffToMs(c.startNano, traceMinStart), nanoDiffToMs(c.endNano, traceMinStart)] as const)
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
      percentOfTrace: Number.isFinite(percentOfTrace) ? percentOfTrace : 0,
      ...(sp.timingUnknown ? { timingUnknown: true } : {}),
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

  // Derive primaryService and resourceAttributes STRICTLY from the selected trace's spans,
  // preferring true root spans (originally parentless) before orphan spans or clock-skewed children (`Claude R5`, `Codex E12`).
  const trueRoots = roots.filter((r) => !r.hadOriginalParent);
  const resourceAttrsRaw: Record<string, string> = {};
  for (const sp of [...trueRoots, ...roots, ...chronoSpans]) {
    for (const [k, v] of Object.entries(sp.resourceAttrs)) {
      if (!(k in resourceAttrsRaw)) resourceAttrsRaw[k] = v;
    }
  }
  const primaryRoot = trueRoots[0] ?? roots[0] ?? chronoSpans[0];
  const primaryService = primaryRoot?.serviceName || snapshot.projectName || 'unknown-service';

  const screenedResourceAttrs = screenAttributes(resourceAttrsRaw, withheldCounter);
  const rootName = primaryRoot?.name ? screenValue(primaryRoot.name, null, withheldCounter) : (compiledSpans[0]?.name ?? 'OTLP Trace');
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
    timingUnknown: s.timingUnknown === true,
    mappingTier: s.mappingTier,
    epistemicLabel: s.epistemicLabel,
    location: s.rawRef ?? `External (${s.externalCategory ?? 'unmapped'})`,
    districtLabel: s.districtLabel ?? 'External / Unmapped',
  }));

  const safeTraceId = screenValue(detectedTraceId, null, withheldCounter);
  const safeIdSeed = safeTraceId === SEC5_WITHHELD_PLACEHOLDER ? sha256Hex(detectedTraceId).slice(0, 12) : safeTraceId.slice(0, 12);

  const disclosureCaveats: string[] = [];
  if (excludedOtherTraceSpanCount > 0) {
    disclosureCaveats.push(`${excludedOtherTraceSpanCount} span(s) from other traceId(s) excluded to keep causal trace isolated.`);
  }
  if (duplicateSpanIdCount > 0) {
    disclosureCaveats.push(`${duplicateSpanIdCount} duplicate spanId(s) disambiguated.`);
  }
  if (cyclicParentLinkCount > 0) {
    disclosureCaveats.push(`${cyclicParentLinkCount} cyclic parentSpanId link(s) broken to preserve acyclic trace structure.`);
  }
  const dupParentCount = ambiguousParentLinkCount - cyclicParentLinkCount;
  if (dupParentCount > 0) {
    disclosureCaveats.push(`${dupParentCount} child span(s) referenced a duplicated parentSpanId; parent link left unattached as ambiguous.`);
  }
  if (timingUnknownSpanCount > 0) {
    disclosureCaveats.push(`${timingUnknownSpanCount} span(s) had missing/invalid/reversed timestamps (timing Unknown${totalDurationUnknown ? '; total duration Unknown' : ''}).`);
  }
  const baseDisclosure = syntheticSample
    ? 'Synthetic OTLP demonstration trace (not captured from a live production execution). Non-authoritative overlay (VIS-2 / VIS-6).'
    : 'Observed OpenTelemetry OTLP trace overlay (VIS-6: never mutates observed status or home coordinates; all span attributes screened under SEC-5).';

  return {
    schema: OTLP_TRACE_SCHEMA,
    id: `otlp-${safeIdSeed}-${sha256Hex(`${detectedTraceId}:${compiledSpans.length}:${totalDurationMs}:${totalDurationUnknown ? 'unk' : 'ok'}`).slice(0, 6)}`,
    traceId: safeTraceId,
    title: safeTitle,
    serviceName: screenValue(primaryService || 'unknown-service', null, withheldCounter),
    syntheticSample,
    sourceLabel,
    evaluationRevision: snapshot.evaluation.snapshotRevision,
    asOfInstant: snapshot.evaluation.asOfInstant,
    totalDurationMs,
    ...(totalDurationUnknown ? { totalDurationUnknown: true } : {}),
    spanCount: compiledSpans.length,
    mappedObservedCount,
    mappedInferredCount,
    externalUnmappedCount,
    errorSpanCount,
    sec5WithheldCount: withheldCounter.withheld,
    ...(excludedOtherTraceSpanCount > 0 ? { excludedOtherTraceSpanCount } : {}),
    ...(duplicateSpanIdCount > 0 ? { duplicateSpanIdCount } : {}),
    ...(ambiguousParentLinkCount > 0 ? { ambiguousParentLinkCount } : {}),
    ...(timingUnknownSpanCount > 0 ? { timingUnknownSpanCount } : {}),
    resourceAttributes: screenedResourceAttrs,
    spans: compiledSpans,
    edges,
    tabularRows,
    provenanceDisclosure: disclosureCaveats.length > 0 ? `${baseDisclosure} ${disclosureCaveats.join(' ')}` : baseDisclosure,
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
