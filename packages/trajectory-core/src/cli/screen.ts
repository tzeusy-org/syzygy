import { compileDetectors, detectSecrets, PWB_SECRET_POLICY, scanActiveContent } from '@syzygy/three-surface-poc-core/screening';

const CONTROL_CHAR_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u;
const SECRET_KV_RE = /(?:^|\s)(?:Bearer\s+|[a-z0-9_.-]*(?:password|api[_-]?key|secret|access[_-]?token|private[_-]?key)\s*[:=]\s*[^\s]{4,})/i;
const MAX_PROSE_LEN = 60_000;
const MAX_SHORT_LEN = 500;

export interface Screener {
  /** Screen short single-line fields (titles, actors, labels, commit subjects). Returns undefined if empty, null if withheld. */
  short(value: unknown): string | null | undefined;
  /** Screen longer prose fields (description, notes, design, comments, closure reason). Returns undefined if empty, null if withheld. */
  prose(value: unknown): string | null | undefined;
  /** Screen a title and return { name, withheld }. */
  title(value: unknown): { name: string; withheld: boolean };
  counts: { withheldFields: number; withheldTitles: number };
}

/**
 * SEC-5 fail-closed screener wrapping @syzygy/three-surface-poc-core/screening.
 * Any detector error, active content match, secret match, or control/surrogate character withholds the field.
 */
export function createScreener(): Screener {
  const detector = compileDetectors(PWB_SECRET_POLICY);
  const counts = { withheldFields: 0, withheldTitles: 0 };

  const check = (value: unknown, maxLen: number, singleLine: boolean, countAsField = true): string | null | undefined => {
    if (value === null || value === undefined || value === '') return undefined;
    if (typeof value !== 'string') {
      if (countAsField) counts.withheldFields++;
      return null;
    }
    if (value.length > maxLen || CONTROL_CHAR_RE.test(value)) {
      if (countAsField) counts.withheldFields++;
      return null;
    }
    try {
      const normalized = singleLine
        ? value.replace(/[\r\n\t]+/g, ' ').replace(/\s+/gu, ' ').trim()
        : value.replace(/\r\n?/g, '\n').replace(/\t/g, '  ').trim();
      if (!normalized) return undefined;
      const flattened = singleLine ? normalized : normalized.replace(/\s+/gu, ' ');
      // Deduplicate identical forms so clean single-line fields only scan once (preserves full SEC-5 coverage).
      const variants: string[] = [normalized];
      if (value !== normalized) variants.push(value);
      if (flattened !== normalized && flattened !== value) variants.push(flattened);
      for (const variant of variants) {
        if (detectSecrets(detector, variant) !== undefined) {
          if (countAsField) counts.withheldFields++;
          return null;
        }
        if (scanActiveContent(variant).length > 0) {
          if (countAsField) counts.withheldFields++;
          return null;
        }
        if (SECRET_KV_RE.test(variant)) {
          if (countAsField) counts.withheldFields++;
          return null;
        }
      }
      return normalized;
    } catch {
      if (countAsField) counts.withheldFields++;
      return null;
    }
  };

  return {
    short: (value) => check(value, MAX_SHORT_LEN, true, true),
    prose: (value) => check(value, MAX_PROSE_LEN, false, true),
    title: (value) => {
      const res = check(value, MAX_SHORT_LEN, true, false);
      if (res === null) {
        counts.withheldTitles++;
        return { name: 'Title withheld', withheld: true };
      }
      return { name: res ?? 'Untitled', withheld: false };
    },
    counts,
  };
}
