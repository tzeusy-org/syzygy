import { sha256Hex } from './hash.js';
import type { SecretExclusionSummary } from './types.js';

/**
 * SEC-5 / RFC5-16 / RFC5-17 / RFC6-27 / RFC9-29 universal fail-closed screening.
 * Browser-pure (zero Node built-ins) so every text/path/payload surface shares
 * identical screening semantics.
 */

export const SEC5_WITHHELD_PLACEHOLDER = '[SEC-5 withheld]' as const;

export const SECRET_PATH_PATTERNS: readonly RegExp[] = [
  /(?:^|\/)\.env(?:\.[^/]+)?$/iu,
  /(?:^|\/)id_(?:rsa|ed25519|ecdsa|dsa)(?:\.pub)?$/iu,
  /\.(?:pem|key|p12|pfx|jks|kdbx)$/iu,
  /(?:^|\/)(?:secrets?|credentials?)\.(?:json|ya?ml|toml|txt|env)$/iu,
  /(?:^|\/)\.npmrc$/iu,
  /(?:^|\/)\.netrc$/iu,
];

export const SECRET_CONTENT_PATTERNS: readonly RegExp[] = [
  // Canonical PWB_SECRET_POLICY strict superset (`content-classification.ts`, VIS-4 Owner-Class 2).
  // Known token prefixes omit `\b` so tokens adjacent to `\n`, quotes, or identifiers (e.g. `\nghp_...`)
  // are caught identically to canonical PWB_SECRET_POLICY (`Claude ASR-R3 B1`).
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP |ENCRYPTED )?PRIVATE KEY-----/u,
  /(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}/u,
  /github_pat_[A-Za-z0-9_]{20,}/u,
  /(?:AKIA|ASIA)[0-9A-Z]{16}/u,
  /sk-(?:live|test|proj|ant-api)[A-Za-z0-9_-]{16,}/u,
  /xox[baprs]-[A-Za-z0-9-]{10,}/u,
  /https:\/\/hooks\.slack\.com\/(?:services|workflows)\/[A-Za-z0-9/_-]{10,}/iu,
  /\bBearer\s+[A-Za-z0-9._-]{24,}/u,
  /eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}/u,
  /(?:https?|postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^/@\s]+:[^/@\s]+@/iu,
  /(?:password|passwd|secret|token|api[_-]?key|access[_-]?token|client[_-]?secret|private[_-]?key|auth[_-]?token)\s*[:=]\s*["']?[^\s"'<>$]{8,}/iu,
];

const UNCLASSIFIABLE_OR_SURROGATE_FAST_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd\ud800-\udfff]/;

/**
 * Compile combined fast-path regexes directly from `SECRET_CONTENT_PATTERNS` grouped by flags
 * so `hasSecretContent()` stays 100% mathematically equivalent with zero manual drift risk (VIS-4 Owner-Class 2).
 */
const SECRET_CONTENT_COMPILED_RES: readonly RegExp[] = (() => {
  const byFlags = new Map<string, string[]>();
  for (const re of SECRET_CONTENT_PATTERNS) {
    const list = byFlags.get(re.flags);
    if (list) list.push(re.source);
    else byFlags.set(re.flags, [re.source]);
  }
  return [...byFlags.entries()].map(([flags, sources]) => new RegExp(sources.join('|'), flags));
})();

/**
 * Deterministic digest derived directly from `SECRET_PATH_PATTERNS` and `SECRET_CONTENT_PATTERNS`
 * so observer history caches automatically invalidate whenever secret-screening rules change
 * without relying on manual version bumps (`Claude R2-1`, `agy R2-1`).
 */
export const SECRET_POLICY_DIGEST: string = sha256Hex(
  JSON.stringify({
    paths: SECRET_PATH_PATTERNS.map((r) => `${r.source}/${r.flags}`),
    content: SECRET_CONTENT_PATTERNS.map((r) => `${r.source}/${r.flags}`),
  }),
).slice(0, 16);

const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

export interface UnclassifiableCheckResult {
  readonly unclassifiable: boolean;
  readonly reason: string | null;
}

/**
 * Detects unclassifiable bytes or corrupted text (NUL bytes, invalid UTF-8
 * byte sequences via fatal TextDecoder, U+FFFD replacement chars, lone UTF-16
 * surrogates, or binary control characters). Fails closed per SEC-5.
 */
export function detectUnclassifiableContent(input: string | Uint8Array): UnclassifiableCheckResult {
  if (input instanceof Uint8Array) {
    for (let i = 0; i < input.length; i += 1) {
      if (input[i] === 0) {
        return { unclassifiable: true, reason: 'binary-nul-byte' };
      }
    }
    try {
      const decoded = FATAL_UTF8_DECODER.decode(input);
      return detectUnclassifiableContent(decoded);
    } catch {
      return { unclassifiable: true, reason: 'invalid-utf8-bytes' };
    }
  }

  // Exact equivalence fast-path: if no C0 control (other than \t/\n/\r), U+FFFD, or UTF-16 surrogate code unit exists,
  // the string is mathematically guaranteed classifiable without per-char JS iteration.
  if (!UNCLASSIFIABLE_OR_SURROGATE_FAST_RE.test(input)) {
    return { unclassifiable: false, reason: null };
  }

  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code === 0) return { unclassifiable: true, reason: 'nul-character' };
    if (code === 0xfffd) return { unclassifiable: true, reason: 'utf8-replacement-char' };
    // Disallow C0 binary controls except tab (0x09), LF (0x0a), CR (0x0d).
    if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) {
      return { unclassifiable: true, reason: 'binary-control-char' };
    }
    // Check lone UTF-16 surrogates.
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < input.length ? input.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) {
        return { unclassifiable: true, reason: 'lone-high-surrogate' };
      }
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return { unclassifiable: true, reason: 'lone-low-surrogate' };
    }
  }
  return { unclassifiable: false, reason: null };
}

export function hasSecretContent(text: string): boolean {
  for (let i = 0; i < SECRET_CONTENT_COMPILED_RES.length; i += 1) {
    if (SECRET_CONTENT_COMPILED_RES[i]!.test(text)) return true;
  }
  return false;
}

export function matchesSecretPathText(text: string): boolean {
  const cleaned = text.trim().replaceAll('\\', '/');
  if (!cleaned) return false;
  if (SECRET_PATH_PATTERNS.some((re) => re.test(cleaned))) return true;
  // Also catch secret path tokens embedded inside free text (e.g. ".env.production", "id_rsa", "secrets.yaml", ".npmrc", ".netrc").
  return /(?:^|[\s"'`(])(?:\.?\/)?(?:[^\s"'`)]*\/)?(?:\.env(?:\.[A-Za-z0-9_-]+)?|\.npmrc|\.netrc|id_(?:rsa|ed25519|ecdsa|dsa)(?:\.pub)?|(?:secrets?|credentials?)\.(?:json|ya?ml|toml|txt|env)|[^\s"'`)]+\.(?:pem|key|p12|pfx|jks|kdbx))(?=$|[\s"'`),:;!?])/iu.test(
    cleaned,
  );
}

export type ScreenedTextResult =
  | { readonly ok: true; readonly text: string }
  | {
      readonly ok: false;
      readonly text: typeof SEC5_WITHHELD_PLACEHOLDER;
      readonly reason: 'secret-content' | 'secret-path' | 'unclassifiable-bytes';
      /** RFC5-17 hash-not-body provenance: SHA-256 of withheld bytes, never body substring. */
      readonly provenanceHash: string;
    };

/**
 * Screens arbitrary user/git/LLM/diagnostic text fail-closed under SEC-5 & RFC5-17.
 * Never returns any substring of a secret-matched or unclassifiable input.
 */
export function screenTextFailClosed(input: string): ScreenedTextResult {
  const unclass = detectUnclassifiableContent(input);
  if (unclass.unclassifiable) {
    return {
      ok: false,
      text: SEC5_WITHHELD_PLACEHOLDER,
      reason: 'unclassifiable-bytes',
      provenanceHash: sha256Hex(input),
    };
  }
  if (hasSecretContent(input)) {
    return {
      ok: false,
      text: SEC5_WITHHELD_PLACEHOLDER,
      reason: 'secret-content',
      provenanceHash: sha256Hex(input),
    };
  }
  if (matchesSecretPathText(input)) {
    return {
      ok: false,
      text: SEC5_WITHHELD_PLACEHOLDER,
      reason: 'secret-path',
      provenanceHash: sha256Hex(input),
    };
  }
  return { ok: true, text: input };
}

export interface SealedSecretDisclosure {
  readonly present: boolean;
  readonly minimumAggregationThreshold: number;
  readonly suppressedBelowThreshold: boolean;
  /** Disclosed strictly when >= minimumAggregationThreshold; null below threshold (RFC6-27, RFC9-29). */
  readonly disclosedCount: number | null;
  readonly label: string;
}

/**
 * Computes an RFC6-27 / RFC9-29 minimum-aggregation sealed secret disclosure.
 * Enforces threshold >= 3 so per-file or sub-threshold secret counts are never exposed.
 */
export function formatSealedSecretDisclosure(
  rawCount: number,
  declaredThreshold = 3,
  alreadySuppressed = false,
): SealedSecretDisclosure {
  const minThreshold = Math.max(3, Number.isFinite(declaredThreshold) ? Math.floor(declaredThreshold) : 3);
  const safeCount = Number.isFinite(rawCount) && rawCount > 0 ? Math.floor(rawCount) : 0;
  const suppressedBelow = alreadySuppressed || (safeCount > 0 && safeCount < minThreshold);
  const present = safeCount > 0 || suppressedBelow;

  if (!present) {
    return {
      present: false,
      minimumAggregationThreshold: minThreshold,
      suppressedBelowThreshold: false,
      disclosedCount: 0,
      label: 'No secret-excluded artifacts reported.',
    };
  }
  if (suppressedBelow) {
    return {
      present: true,
      minimumAggregationThreshold: minThreshold,
      suppressedBelowThreshold: true,
      disclosedCount: null,
      label: `Sealed secret-excluded zone(s) present (count withheld below minimum aggregation threshold ${minThreshold}; SEC-5 / RFC9-29).`,
    };
  }
  return {
    present: true,
    minimumAggregationThreshold: minThreshold,
    suppressedBelowThreshold: false,
    disclosedCount: safeCount,
    label: `${safeCount} sealed secret-excluded zone(s) withheld at minimum aggregation >= ${minThreshold} (SEC-5 / RFC9-29).`,
  };
}

export function formatSnapshotSecretDisclosure(sec: SecretExclusionSummary): SealedSecretDisclosure {
  return formatSealedSecretDisclosure(sec.sealedZoneCount, sec.minimumAggregationThreshold, sec.suppressedBelowThreshold);
}
