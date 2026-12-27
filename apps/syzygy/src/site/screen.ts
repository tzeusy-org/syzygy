// Unified SEC-5 publication admission screening for `syzygy site`.
// Compiles PWB_SECRET_POLICY detectors once and fails closed on any match or detector failure.
import { isRecord, sha256 } from '@syzygy/support';
import { PWB_SECRET_POLICY, compileDetectors, detectSecrets } from '@syzygy/three-surface-poc-core';
import type {
  CaptureRecord,
  SurfaceEntity,
  SurfaceLink,
  SurfaceName,
  SurfaceRecord,
  SurfaceSource,
} from './contract.js';

const COMPILED_DETECTORS = (() => {
  try {
    return compileDetectors(PWB_SECRET_POLICY);
  } catch {
    return null;
  }
})();

const SURFACE_ENTITY_PREFIX: Readonly<Record<SurfaceName, string>> = {
  polaris: 'goal:',
  orrery: 'part:',
  trajectory: 'work:',
};

const DEFAULT_DIAGNOSTIC_MAX_LEN = 240;

/** Fail-closed SEC-5 secret detection over arbitrary text using the compiled PWB secret policy. */
export function containsSecret(text: string): boolean {
  if (typeof text !== 'string') return true;
  if (COMPILED_DETECTORS === null) return true;
  if (text.length === 0) return false;
  try {
    return detectSecrets(COMPILED_DETECTORS, text) !== undefined;
  } catch {
    return true;
  }
}

function safeDecodePercent(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    // Decode valid percent-encoded byte runs even if an unrelated stray '%' appears elsewhere.
    return raw.replace(/(?:%[0-9a-fA-F]{2})+/gu, (seq) => {
      try {
        return decodeURIComponent(seq);
      } catch {
        return seq;
      }
    });
  }
}

function stringTriggersSecret(raw: string): boolean {
  if (containsSecret(raw)) return true;
  if (raw.includes('%')) {
    const decoded = safeDecodePercent(raw);
    if (decoded !== raw && containsSecret(decoded)) return true;
  }
  return false;
}

/** Screen original text BEFORE any truncation, returning `fallback` when any secret detector matches (raw or percent-decoded). */
export function screenPublishedText(
  text: string,
  fallback: string,
): { readonly text: string; readonly withheld: boolean } {
  if (stringTriggersSecret(text)) {
    return { text: fallback, withheld: true };
  }
  return { text, withheld: false };
}

/**
 * Screen an identifier or ref segment so secret bytes never leak into IDs, source refs,
 * or withholding diagnostics. Checks both raw and percent-decoded forms.
 */
export function screenPublishedId(
  rawId: string,
  prefix: string,
): { readonly id: string; readonly withheld: boolean } {
  if (stringTriggersSecret(rawId)) {
    return { id: `${prefix}withheld-${sha256(rawId).slice(0, 8)}`, withheld: true };
  }
  return { id: rawId, withheld: false };
}

/**
 * Screen subprocess stderr or parser error messages before placing them in `sources[].reason`
 * or `unknowns[].reason`. Evaluates secret detectors on the full original (and percent-decoded) text
 * before any length check.
 */
export function screenDiagnostic(
  text: string,
  fallback: string,
  maxLen = DEFAULT_DIAGNOSTIC_MAX_LEN,
): string {
  if (stringTriggersSecret(text)) return fallback;
  const clean = text.replace(/\s+/gu, ' ').trim();
  if (clean.length === 0 || clean.length > maxLen) return fallback;
  if (stringTriggersSecret(clean)) return fallback;
  return clean;
}

/**
 * Screen CLI error messages and JSON error text under SEC-5 without dropping legitimate
 * multi-clause diagnostics above 240 characters. Checks both raw and percent-decoded text.
 */
export function sanitizeErrorOutput(
  errorText: string,
  fallback = 'Error detail withheld under SEC-5 secret screening.',
): string {
  if (typeof errorText !== 'string') return fallback;
  if (stringTriggersSecret(errorText)) {
    return fallback;
  }
  const clean = errorText.replace(/\s+/gu, ' ').trim();
  if (clean.length === 0) return fallback;
  if (stringTriggersSecret(clean)) return fallback;
  return clean;
}

/**
 * Recursively sanitize any error payload (object, array, or string) prior to JSON serialization
 * so secret-bearing invalid arguments, paths, or IRIs can never be echoed to stdout or stderr.
 */
export function sanitizeErrorPayload<T>(
  payload: T,
  fallback = 'Error detail withheld under SEC-5 secret screening.',
): T {
  const visited = new WeakSet<object>();
  const walk = (value: unknown): unknown => {
    if (typeof value === 'string') {
      return sanitizeErrorOutput(value, fallback);
    }
    if (Array.isArray(value)) {
      if (visited.has(value)) return [];
      visited.add(value);
      return value.map(walk);
    }
    if (isRecord(value)) {
      if (visited.has(value)) return {};
      visited.add(value);
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) {
        const safeKey = stringTriggersSecret(k) ? screenPublishedId(k, 'key-').id : k;
        out[safeKey] = walk(v);
      }
      return out;
    }
    return value;
  };
  return walk(payload) as T;
}

/**
 * Inspect an arbitrary parsed JSON value and return every field path whose key or string value
 * triggers SEC-5 secret screening. Never includes secret material in the returned paths.
 */
export function findSecretPathsInRecord(raw: unknown, rootLabel = 'record'): readonly string[] {
  const paths: string[] = [];
  const visited = new WeakSet<object>();
  const walk = (value: unknown, fieldPath: string): void => {
    if (typeof value === 'string') {
      if (stringTriggersSecret(value)) paths.push(fieldPath);
      return;
    }
    if (Array.isArray(value)) {
      if (visited.has(value)) return;
      visited.add(value);
      for (let i = 0; i < value.length; i += 1) {
        walk(value[i], `${fieldPath}[${i}]`);
      }
      return;
    }
    if (isRecord(value)) {
      if (visited.has(value)) return;
      visited.add(value);
      for (const [key, entry] of Object.entries(value)) {
        if (stringTriggersSecret(key)) {
          paths.push(`${fieldPath}.<withheld-key>`);
        }
        const safeChildPath = stringTriggersSecret(key)
          ? `${fieldPath}.<withheld-key>`
          : `${fieldPath}.${key}`;
        walk(entry, safeChildPath);
      }
    }
  };
  walk(raw, rootLabel);
  return paths;
}

/** Fail-closed SEC-5 check over any parsed JSON record (capture.json or surface JSON). */
export function hasSecretInRecord(raw: unknown): boolean {
  return findSecretPathsInRecord(raw).length > 0;
}

/**
 * Unified recursive SEC-5 publication admission gate for JSON payloads before emission
 * (e.g., `diff` results and every CLI `--json` success payload). Never echoes secret bytes.
 */
export function admitPublicPayload<T>(
  payload: T,
  label = 'payload',
): { readonly ok: true; readonly value: T } | { readonly ok: false; readonly paths: readonly string[] } {
  const paths = findSecretPathsInRecord(payload, label);
  if (paths.length > 0) {
    return { ok: false, paths };
  }
  return { ok: true, value: payload };
}

/**
 * Screen published metadata fields on `CaptureRecord` by explicit contract-field reconstruction
 * (no raw spreads of unknown extra keys) so secret-bearing capture fields or stray keys can never leak.
 */
export function screenCaptureMetadata(
  capture: CaptureRecord,
): {
  readonly capture: CaptureRecord;
  readonly withheldCount: number;
  readonly withheldFields: readonly string[];
} {
  const withheldFields: string[] = [];
  const nameCheck = screenPublishedText(capture.project.name, 'project-withheld');
  if (nameCheck.withheld) withheldFields.push('project.name');
  const pathCheck = screenPublishedText(capture.project.path, 'path-withheld');
  if (pathCheck.withheld) withheldFields.push('project.path');

  let nextRevision = capture.revision;
  if (capture.revision !== null) {
    const revCheck = screenPublishedText(capture.revision, 'revision-withheld');
    if (revCheck.withheld) {
      withheldFields.push('revision');
      nextRevision = revCheck.text;
    }
  }

  const capturedAtCheck = screenPublishedText(capture.capturedAt, '1970-01-01T00:00:00Z');
  if (capturedAtCheck.withheld) withheldFields.push('capturedAt');

  let nextCaptureId = capture.captureId;
  const capIdCheck = screenPublishedId(capture.captureId, 'capture-');
  if (capIdCheck.withheld) {
    withheldFields.push('captureId');
    nextCaptureId = capIdCheck.id;
  }

  const toolCheck = screenPublishedText(capture.madeBy.tool, 'withheld-tool');
  if (toolCheck.withheld) withheldFields.push('madeBy.tool');
  const providerCheck = screenPublishedText(capture.madeBy.provider, 'unknown');
  if (providerCheck.withheld) withheldFields.push('madeBy.provider');

  const reconstructed: CaptureRecord = {
    contract: capture.contract,
    project: {
      name: nameCheck.text,
      path: pathCheck.text,
      kind: capture.project.kind,
    },
    revision: nextRevision,
    uncommitted: capture.uncommitted,
    behindRemote: capture.behindRemote,
    capturedAt: capturedAtCheck.text,
    captureId: nextCaptureId,
    madeBy: {
      tool: toolCheck.text,
      provider: providerCheck.text,
    },
  };

  return {
    capture: reconstructed,
    withheldCount: withheldFields.length,
    withheldFields,
  };
}

function entityPrefixForId(id: string, fallbackPrefix: string): string {
  if (id.startsWith('goal:')) return 'goal:';
  if (id.startsWith('part:')) return 'part:';
  if (id.startsWith('work:')) return 'work:';
  return fallbackPrefix;
}

/**
 * Final defense-in-depth SEC-5 screening sweep over an entire `SurfaceRecord`.
 * Reconstructs every contract object explicitly without raw spreads so unknown extra properties
 * can never bypass screening, preserves contract check invariants, and appends a `sec5-screening`
 * (`status: 'withheld'`) source and `unknowns` note if any field was withheld.
 */
export function screenSurfaceRecord(
  record: SurfaceRecord,
): { readonly record: SurfaceRecord; readonly withheldCount: number } {
  let withheldCount = 0;

  const screenString = (raw: string, fallback: string): string => {
    const res = screenPublishedText(raw, fallback);
    if (res.withheld) withheldCount += 1;
    return res.text;
  };

  const nextRevision =
    record.revision !== null ? screenString(record.revision, 'revision-withheld') : null;

  let nextCaptureId = record.captureId;
  const surfCapIdCheck = screenPublishedId(record.captureId, 'capture-');
  if (surfCapIdCheck.withheld) {
    withheldCount += 1;
    nextCaptureId = surfCapIdCheck.id;
  }

  // 1. Screen sources strictly from contract fields `{ id, locator, status, reason?, readAt?, sha256? }`.
  const sourceIdMap = new Map<string, string>();
  const usedSourceIds = new Set<string>();
  const screenedSources: SurfaceSource[] = record.sources.map((src) => {
    let nextId = src.id;
    const idCheck = screenPublishedId(src.id, 'src-');
    if (idCheck.withheld) {
      withheldCount += 1;
      let candidate = idCheck.id;
      let suffix = 2;
      while (usedSourceIds.has(candidate)) {
        candidate = `${idCheck.id}-${suffix}`;
        suffix += 1;
      }
      nextId = candidate;
      sourceIdMap.set(src.id, nextId);
    }
    usedSourceIds.add(nextId);

    const nextLocator = screenString(src.locator, 'withheld locator (SEC-5)');
    let nextStatus = src.status;
    let statusWithheld = false;
    if (stringTriggersSecret(src.status)) {
      withheldCount += 1;
      nextStatus = 'withheld';
      statusWithheld = true;
    }

    let nextReason =
      src.reason !== undefined
        ? screenString(src.reason, 'Source detail withheld under SEC-5 secret screening.')
        : undefined;
    if (statusWithheld && nextReason === undefined) {
      nextReason = 'Source status withheld under SEC-5 secret screening.';
    }

    let nextReadAt: string | undefined;
    if (src.readAt !== undefined) {
      if (stringTriggersSecret(src.readAt)) {
        withheldCount += 1;
      } else {
        nextReadAt = src.readAt;
      }
    }

    let nextSha256: string | undefined;
    if (src.sha256 !== undefined) {
      if (stringTriggersSecret(src.sha256)) {
        withheldCount += 1;
      } else {
        nextSha256 = src.sha256;
      }
    }

    return {
      id: nextId,
      locator: nextLocator,
      status: nextStatus,
      ...(nextReason !== undefined ? { reason: nextReason } : {}),
      ...(nextReadAt !== undefined ? { readAt: nextReadAt } : {}),
      ...(nextSha256 !== undefined ? { sha256: nextSha256 } : {}),
    };
  });

  const screenSourceRef = (ref: string): string => {
    const hashIdx = ref.indexOf('#');
    const rawBase = hashIdx >= 0 ? ref.slice(0, hashIdx) : ref;
    const rawAnchor = hashIdx >= 0 ? ref.slice(hashIdx + 1) : undefined;
    let mappedBase = sourceIdMap.get(rawBase) ?? rawBase;
    if (!sourceIdMap.has(rawBase)) {
      const baseCheck = screenPublishedId(rawBase, 'src-');
      if (baseCheck.withheld) {
        withheldCount += 1;
        mappedBase = baseCheck.id;
      }
    }
    if (rawAnchor === undefined) return mappedBase;
    if (stringTriggersSecret(rawAnchor)) {
      withheldCount += 1;
      return mappedBase;
    }
    return `${mappedBase}#${rawAnchor}`;
  };

  const screenSourceRefs = (refs: readonly string[] | undefined): readonly string[] | undefined => {
    if (refs === undefined) return undefined;
    return refs.map(screenSourceRef);
  };

  // 2. Screen headline strictly from contract fields `{ text, label, sources?, reason? }`.
  let nextHeadline: SurfaceRecord['headline'];
  if (stringTriggersSecret(record.headline.text)) {
    withheldCount += 1;
    nextHeadline = {
      text: 'Headline withheld under SEC-5 secret screening.',
      label: 'unknown',
      reason: 'Headline text matched SEC-5 secret screening and was withheld.',
    };
  } else {
    let nextLabel = record.headline.label;
    let labelWithheld = false;
    if (stringTriggersSecret(record.headline.label)) {
      withheldCount += 1;
      nextLabel = 'unknown';
      labelWithheld = true;
    }
    let nextHeadlineReason =
      record.headline.reason !== undefined
        ? screenString(record.headline.reason, 'Headline reason withheld under SEC-5 secret screening.')
        : undefined;
    if (labelWithheld && nextHeadlineReason === undefined) {
      nextHeadlineReason = 'Headline label withheld under SEC-5 secret screening.';
    }
    const nextHeadlineSources = screenSourceRefs(record.headline.sources);
    nextHeadline = {
      text: record.headline.text,
      label: nextLabel,
      ...(nextHeadlineSources !== undefined ? { sources: nextHeadlineSources } : {}),
      ...(nextHeadlineReason !== undefined ? { reason: nextHeadlineReason } : {}),
    };
  }

  // 3. Screen coverage strictly from contract fields `{ shown, total, rule, leftOut? }`.
  const nextCoverageRule = screenString(
    record.coverage.rule,
    'Coverage selection rule withheld under SEC-5 secret screening.',
  );
  const nextLeftOut =
    record.coverage.leftOut !== undefined
      ? record.coverage.leftOut.map((item) => ({
          what: screenString(item.what, 'Withheld item (SEC-5)'),
          why: screenString(item.why, 'Reason withheld under SEC-5 secret screening.'),
        }))
      : undefined;
  const nextCoverage: SurfaceRecord['coverage'] = {
    shown: record.coverage.shown,
    total: record.coverage.total,
    rule: nextCoverageRule,
    ...(nextLeftOut !== undefined ? { leftOut: nextLeftOut } : {}),
  };

  // 4. Screen entities strictly from contract fields (IDs, titles, labels, reasons, sources, and facts recursively).
  const surfacePrefix = SURFACE_ENTITY_PREFIX[record.surface];
  const entityIdMap = new Map<string, string>();
  const usedEntityIds = new Set<string>();
  const visitedFacts = new WeakSet<object>();

  const screenValue = (value: unknown): unknown => {
    if (typeof value === 'string') {
      return screenString(value, 'unknown');
    }
    if (Array.isArray(value)) {
      if (visitedFacts.has(value)) return [];
      visitedFacts.add(value);
      return value.map((item) => {
        if (typeof item === 'string') {
          return screenString(item, 'withheld (SEC-5)');
        }
        return screenValue(item);
      });
    }
    if (isRecord(value)) {
      if (visitedFacts.has(value)) return {};
      visitedFacts.add(value);
      // Preserve wrapped-fact shape `{ value, label, sources?, reason? }` without raw spreads.
      if ('value' in value && typeof value['label'] === 'string') {
        const innerVal = value['value'];
        const rawSources = Array.isArray(value['sources'])
          ? value['sources'].filter((s): s is string => typeof s === 'string')
          : undefined;
        const screenedSourcesArr = screenSourceRefs(rawSources);
        if (typeof innerVal === 'string' && stringTriggersSecret(innerVal)) {
          withheldCount += 1;
          return {
            value: 'unknown',
            label: 'unknown',
            reason: 'Fact value withheld under SEC-5 secret screening.',
          };
        }
        let nextFactLabel = value['label'];
        let factLabelWithheld = false;
        if (stringTriggersSecret(value['label'])) {
          withheldCount += 1;
          nextFactLabel = 'unknown';
          factLabelWithheld = true;
        }
        const nextVal = screenValue(innerVal);
        let nextReason =
          typeof value['reason'] === 'string'
            ? screenString(value['reason'], 'Fact reason withheld under SEC-5 secret screening.')
            : undefined;
        if (factLabelWithheld && nextReason === undefined) {
          nextReason = 'Fact label withheld under SEC-5 secret screening.';
        }
        return {
          value: nextVal,
          label: nextFactLabel,
          ...(screenedSourcesArr !== undefined ? { sources: screenedSourcesArr } : {}),
          ...(nextReason !== undefined ? { reason: nextReason } : {}),
        };
      }
      const nextObj: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) {
        const safeKey = stringTriggersSecret(k) ? screenPublishedId(k, 'key-').id : k;
        if (safeKey !== k) withheldCount += 1;
        nextObj[safeKey] = screenValue(v);
      }
      return nextObj;
    }
    return value;
  };

  const screenedEntities: SurfaceEntity[] = record.entities.map((entity) => {
    let nextId = entity.id;
    const idCheck = screenPublishedId(entity.id, entityPrefixForId(entity.id, surfacePrefix));
    if (idCheck.withheld) {
      withheldCount += 1;
      let candidate = idCheck.id;
      let suffix = 2;
      while (usedEntityIds.has(candidate)) {
        candidate = `${idCheck.id}-${suffix}`;
        suffix += 1;
      }
      nextId = candidate;
      entityIdMap.set(entity.id, nextId);
    }
    usedEntityIds.add(nextId);

    const titleCheck = screenPublishedText(entity.title, 'Withheld item (SEC-5)');
    if (titleCheck.withheld) withheldCount += 1;
    const nextTitle = titleCheck.text;

    let nextLabel = titleCheck.withheld ? 'unknown' : entity.label;
    let labelWithheld = false;
    if (!titleCheck.withheld && stringTriggersSecret(entity.label)) {
      withheldCount += 1;
      nextLabel = 'unknown';
      labelWithheld = true;
    }

    let nextReason: string | undefined;
    if (titleCheck.withheld) {
      if (entity.reason !== undefined && stringTriggersSecret(entity.reason)) {
        withheldCount += 1;
      }
      nextReason = 'Title withheld by SEC-5 secret screening.';
    } else if (entity.reason !== undefined) {
      nextReason = screenString(entity.reason, 'Entity reason withheld under SEC-5 secret screening.');
    } else if (labelWithheld) {
      nextReason = 'Entity label withheld under SEC-5 secret screening.';
    }
    const nextSources = screenSourceRefs(entity.sources);
    const nextFacts: Record<string, unknown> = {};
    for (const [factKey, factVal] of Object.entries(entity.facts)) {
      const safeKey = stringTriggersSecret(factKey) ? screenPublishedId(factKey, 'fact-').id : factKey;
      if (safeKey !== factKey) withheldCount += 1;
      nextFacts[safeKey] = screenValue(factVal);
    }

    return {
      id: nextId,
      title: nextTitle,
      label: nextLabel,
      ...(nextSources !== undefined ? { sources: nextSources } : {}),
      ...(nextReason !== undefined ? { reason: nextReason } : {}),
      facts: nextFacts,
    };
  });

  // 5. Screen links strictly from contract fields `{ from, relation, to, label, sources?, why?, reason? }`.
  const screenEndpoint = (endpoint: string): string => {
    const mapped = entityIdMap.get(endpoint);
    if (mapped !== undefined) return mapped;
    const check = screenPublishedId(endpoint, entityPrefixForId(endpoint, surfacePrefix));
    if (check.withheld) {
      withheldCount += 1;
      return check.id;
    }
    return endpoint;
  };

  const screenedLinks: SurfaceLink[] = record.links.map((link) => {
    const nextFrom = screenEndpoint(link.from);
    const nextRelation = screenString(link.relation, 'withheld');
    const nextTo = screenEndpoint(link.to);
    let nextLabel = link.label;
    let labelWithheld = false;
    if (stringTriggersSecret(link.label)) {
      withheldCount += 1;
      nextLabel = 'unknown';
      labelWithheld = true;
    }
    const nextWhy =
      link.why !== undefined
        ? screenString(link.why, 'Link rationale withheld under SEC-5 secret screening.')
        : undefined;
    let nextReason =
      link.reason !== undefined
        ? screenString(link.reason, 'Link reason withheld under SEC-5 secret screening.')
        : undefined;
    if (labelWithheld && nextReason === undefined) {
      nextReason = 'Link label withheld under SEC-5 secret screening.';
    }
    const nextSources = screenSourceRefs(link.sources);
    return {
      from: nextFrom,
      relation: nextRelation,
      to: nextTo,
      label: nextLabel,
      ...(nextSources !== undefined ? { sources: nextSources } : {}),
      ...(nextWhy !== undefined ? { why: nextWhy } : {}),
      ...(nextReason !== undefined ? { reason: nextReason } : {}),
    };
  });

  // 6. Screen disagreements and unknowns strictly from contract fields.
  const screenedDisagreements = record.disagreements.map((item) => ({
    text: screenString(item.text, 'Disagreement detail withheld under SEC-5 secret screening.'),
    sources: item.sources.map(screenSourceRef),
  }));

  const screenedUnknowns = record.unknowns.map((item) => ({
    question: screenString(item.question, 'Withheld question (SEC-5)'),
    reason: screenString(item.reason, 'Reason withheld under SEC-5 secret screening.'),
  }));

  // If a secret existed only in stripped non-contract extra properties, still record SEC-5 disclosure.
  if (withheldCount === 0 && hasSecretInRecord(record)) {
    withheldCount += 1;
  }

  if (withheldCount === 0) {
    return {
      record: {
        contract: record.contract,
        surface: record.surface,
        revision: nextRevision,
        captureId: nextCaptureId,
        headline: nextHeadline,
        sources: screenedSources,
        coverage: nextCoverage,
        entities: screenedEntities,
        links: screenedLinks,
        disagreements: screenedDisagreements,
        unknowns: screenedUnknowns,
      },
      withheldCount: 0,
    };
  }

  const screeningNote = `${withheldCount} field(s) matched SEC-5 secret screening and were withheld before publication.`;
  const existingScreeningIdx = screenedSources.findIndex((s) => s.id === 'sec5-screening');
  if (existingScreeningIdx >= 0) {
    const prev = screenedSources[existingScreeningIdx]!;
    screenedSources[existingScreeningIdx] = {
      id: prev.id,
      locator: prev.locator,
      status: 'withheld',
      reason: prev.reason ? `${prev.reason} ${screeningNote}` : screeningNote,
      ...(prev.readAt !== undefined ? { readAt: prev.readAt } : {}),
      ...(prev.sha256 !== undefined ? { sha256: prev.sha256 } : {}),
    };
  } else {
    screenedSources.push({
      id: 'sec5-screening',
      locator: 'SEC-5 publication screening',
      status: 'withheld',
      reason: screeningNote,
    });
  }

  const screeningQuestion = 'Content withheld by SEC-5 publication screening';
  if (!screenedUnknowns.some((u) => u.question === screeningQuestion)) {
    screenedUnknowns.push({
      question: screeningQuestion,
      reason: screeningNote,
    });
  }

  return {
    record: {
      contract: record.contract,
      surface: record.surface,
      revision: nextRevision,
      captureId: nextCaptureId,
      headline: nextHeadline,
      sources: screenedSources,
      coverage: nextCoverage,
      entities: screenedEntities,
      links: screenedLinks,
      disagreements: screenedDisagreements,
      unknowns: screenedUnknowns,
    },
    withheldCount,
  };
}
