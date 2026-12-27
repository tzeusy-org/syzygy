// Fail-closed validator for Polaris Folio editions (PFOL-REQ-001, PFOL-REQ-002, PFOL-REQ-003).
// Checks SEC-5 secret screening over every string leaf AND object key (short-circuiting before any
// diagnostic can echo a secret), schema structure, XSS-safe fields, cross-references, file:line anchors,
// quotations, and redacted-line exclusions.
import {
  FOLIO_EDITION_VERSION,
  type AtlasEntry,
  type DiagramInput,
  type NodeTone,
  type PinnedSourceFile,
  type PolarisFolioEditionInput,
  type TextScreener,
  type ValidationCode,
  type ValidationDiagnostic,
  type ValidationResult,
} from './edition.js';

const REF_RE = /^([^:\s][^:]*):(\d+)(?:-(\d+))?$/u;
const URI_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/u;
const SAFE_SLUG_RE = /^[A-Za-z0-9._-]+$/u;

export const ALLOWED_NODE_TONES: ReadonlySet<NodeTone> = new Set([
  'default',
  'ok',
  'warn',
  'muted',
  'external',
]);

/** Accepts only relative, scheme-free local hrefs (rejects javascript:, data:, http(s):, //, control chars). */
export function isSafeRelativeHref(href: string): boolean {
  const trimmed = href.trim();
  if (trimmed.length === 0 || trimmed !== href) return false;
  if (/[\u0000-\u001f\u007f\\]/u.test(trimmed)) return false;
  if (trimmed.startsWith('//') || URI_SCHEME_RE.test(trimmed)) return false;
  return true;
}

export function isSafeAtlasSlug(slug: string): boolean {
  return SAFE_SLUG_RE.test(slug) && slug !== '.' && slug !== '..' && !slug.includes('..');
}

export interface ParsedRef {
  readonly file: string;
  readonly lines: readonly [number, number];
}

export function parseSourceRef(ref: string): ParsedRef | null {
  const match = REF_RE.exec(ref);
  if (match === null) return null;
  const file = match[1]!;
  const start = Number(match[2]);
  const end = match[3] !== undefined ? Number(match[3]) : start;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) return null;
  return { file, lines: [start, end] };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isNonEmptyString = (v: unknown): v is string =>
  typeof v === 'string' && v.trim().length > 0;

/** Normalizes whitespace runs to a single space for exact quotation verification. */
export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

/** Verifies whether `quote` matches the cited lines (supporting `[…]` omission markers between words). */
export function quoteMatchesLines(quote: string, lines: readonly string[]): boolean {
  const hay = normalizeWhitespace(lines.join('\n'));
  const needle = normalizeWhitespace(quote);
  if (needle.length === 0) return false;
  if (needle === '[…]' || needle === '…') return false;
  const parts = needle.split(/\s*\[…\]\s*/u).filter((p) => p.length > 0);
  if (parts.length === 0) return false;
  let pos = 0;
  for (const part of parts) {
    const found = hay.indexOf(part, pos);
    if (found === -1) return false;
    pos = found + part.length;
  }
  return true;
}

export interface ValidateEditionOptions {
  /** Required fail-closed SEC-5 text screener. Omitting it fails closed unless `allowUnscreenedForUnitTests` is explicitly set. */
  readonly screenText?: TextScreener;
  /** When provided, `subject.commit` MUST equal this resolved pinned commit SHA (prevents false provenance). */
  readonly expectedCommit?: string;
  /** When provided and `subject.tag` is set, verifies `subject.tag` is one of the exact tags pointing at the pinned commit. */
  readonly expectedTags?: readonly string[];
  /** Explicit escape hatch solely for pure schema unit tests that test non-secret diagnostics. */
  readonly allowUnscreenedForUnitTests?: boolean;
}

/** Screens every string value AND object key recursively under SEC-5 without echoing matched secret text. */
export function screenValueTree(
  value: unknown,
  rootPath: string,
  screenText: TextScreener,
): { readonly stringsScreened: number; readonly diagnostics: readonly ValidationDiagnostic[] } {
  const diagnostics: ValidationDiagnostic[] = [];
  let stringsScreened = 0;

  const walk = (v: unknown, path: string): void => {
    if (typeof v === 'string') {
      stringsScreened += 1;
      const result = screenText(path, v);
      if (result.matched) {
        const ids = result.detectors.length > 0 ? result.detectors.join(', ') : 'unspecified-detector';
        diagnostics.push({
          code: 'secret-detected',
          path,
          message: `Authored text matched SEC-5 secret detector(s): ${ids}`,
        });
      }
      return;
    }
    if (Array.isArray(v)) {
      v.forEach((item, index) => walk(item, `${path}[${index}]`));
      return;
    }
    if (isRecord(v)) {
      for (const [k, child] of Object.entries(v)) {
        stringsScreened += 1;
        const keyResult = screenText(`${path}[<key>]`, k);
        let childPath: string;
        if (keyResult.matched) {
          const ids = keyResult.detectors.length > 0 ? keyResult.detectors.join(', ') : 'unspecified-detector';
          childPath = `${path}[<redacted-key>]`;
          diagnostics.push({
            code: 'secret-detected',
            path: childPath,
            message: `Authored object key matched SEC-5 secret detector(s): ${ids}`,
          });
        } else {
          childPath = `${path}.${k}`;
        }
        walk(child, childPath);
      }
    }
  };

  walk(value, rootPath);
  return { stringsScreened, diagnostics };
}

export function validateEdition(
  raw: unknown,
  sources: Readonly<Record<string, PinnedSourceFile>>,
  options: ValidateEditionOptions = {},
): ValidationResult {
  const diagnostics: ValidationDiagnostic[] = [];
  const fail = (code: ValidationCode, path: string, message: string): void => {
    diagnostics.push({ code, path, message });
  };

  if (options.screenText === undefined && options.allowUnscreenedForUnitTests !== true) {
    fail('screener-missing', '$', 'SEC-5 text screener is required before validating or bundling an edition');
    return { ok: false, diagnostics };
  }

  let stringsScreened = 0;
  if (options.screenText !== undefined) {
    const screened = screenValueTree(raw, '$', options.screenText);
    stringsScreened = screened.stringsScreened;
    if (screened.diagnostics.length > 0) {
      // Short-circuit immediately so downstream schema diagnostics can never echo secret-bearing fields.
      return { ok: false, diagnostics: screened.diagnostics };
    }
  }

  if (!isRecord(raw)) {
    fail('schema-invalid', '$', 'Edition root must be a JSON object');
    return { ok: false, diagnostics };
  }

  if (raw['version'] !== FOLIO_EDITION_VERSION) {
    fail('schema-invalid', '$.version', `Expected edition version ${FOLIO_EDITION_VERSION}, got ${JSON.stringify(raw['version'])}`);
  }

  if (raw['collectionHref'] !== undefined) {
    if (typeof raw['collectionHref'] !== 'string' || !isSafeRelativeHref(raw['collectionHref'])) {
      fail('schema-invalid', '$.collectionHref', 'collectionHref must be a safe relative path without a URI scheme');
    }
  }

  if (raw['authorProvenance'] !== undefined) {
    const ap = raw['authorProvenance'];
    const rawRead = isRecord(ap) ? ap['authorReadUnscreenedTrackedFiles'] : undefined;
    const validRead = typeof rawRead === 'boolean' || rawRead === 'unknown';
    const validMode =
      !isRecord(ap)
      || ap['sourceMode'] === undefined
      || ap['sourceMode'] === 'supplied'
      || ap['sourceMode'] === 'stand-in'
      || ap['sourceMode'] === 'live-screened';
    const validCounts =
      !isRecord(ap)
      || ((ap['withheldFiles'] === undefined || (Number.isInteger(ap['withheldFiles']) && (ap['withheldFiles'] as number) >= 0))
        && (ap['redactedSpanFiles'] === undefined || (Number.isInteger(ap['redactedSpanFiles']) && (ap['redactedSpanFiles'] as number) >= 0)));
    if (
      !isRecord(ap)
      || (ap['provider'] !== null && typeof ap['provider'] !== 'string')
      || !validRead
      || !validMode
      || !validCounts
    ) {
      fail(
        'schema-invalid',
        '$.authorProvenance',
        'authorProvenance requires provider (string | null) and authorReadUnscreenedTrackedFiles (boolean | "unknown")',
      );
    } else if (
      (ap['sourceMode'] === 'live-screened' || ap['sourceMode'] === 'stand-in')
      && rawRead !== false
    ) {
      fail(
        'schema-invalid',
        '$.authorProvenance',
        `authorProvenance.sourceMode=${JSON.stringify(ap['sourceMode'])} contradicts authorReadUnscreenedTrackedFiles=${JSON.stringify(rawRead)} (must be false)`,
      );
    } else if (ap['sourceMode'] === 'live-screened' && (!isNonEmptyString(ap['provider']) || ap['provider'] === 'stand-in')) {
      fail(
        'schema-invalid',
        '$.authorProvenance.provider',
        'authorProvenance.sourceMode="live-screened" requires a non-empty external provider name (not "stand-in")',
      );
    } else if (ap['sourceMode'] === 'stand-in' && ap['provider'] !== null && ap['provider'] !== 'stand-in') {
      fail(
        'schema-invalid',
        '$.authorProvenance.provider',
        `authorProvenance.sourceMode="stand-in" contradicts provider=${JSON.stringify(ap['provider'])} (expected "stand-in" or null)`,
      );
    }
  }

  let anchorsChecked = 0;
  let quotationsChecked = 0;

  const checkAnchor = (path: string, anchor: unknown): void => {
    if (!isRecord(anchor)) {
      fail('schema-invalid', path, 'Anchor must be an object with { file, lines: [start, end] }');
      return;
    }
    const file = anchor['file'];
    const lines = anchor['lines'];
    if (!isNonEmptyString(file)) {
      fail('schema-invalid', `${path}.file`, 'Anchor file must be a non-empty string');
      return;
    }
    if (!Array.isArray(lines) || lines.length !== 2 || !Number.isInteger(lines[0]) || !Number.isInteger(lines[1])) {
      fail('schema-invalid', `${path}.lines`, 'Anchor lines must be a 2-element integer tuple [start, end]');
      return;
    }
    const [start, end] = lines as [number, number];
    anchorsChecked += 1;
    const src = Object.hasOwn(sources, file) ? sources[file] : undefined;
    if (src === undefined) {
      fail('source-missing', `${path}.file`, `Referenced source file ${JSON.stringify(file)} is not in the pinned admitted set`);
      return;
    }
    if (start < 1 || end < start || end > src.lineCount) {
      fail('anchor-out-of-bounds', `${path}.lines`, `${file}:${start}-${end} is outside valid bounds 1..${src.lineCount}`);
      return;
    }
    const redacted = new Set(src.redactedLines);
    const hitRedacted: number[] = [];
    for (let ln = start; ln <= end; ln++) {
      if (redacted.has(ln)) hitRedacted.push(ln);
    }
    if (hitRedacted.length > 0) {
      fail('redacted-line-citation', `${path}.lines`, `${file}:${start}-${end} overlaps SEC-5 redacted line(s): ${hitRedacted.join(', ')}`);
      return;
    }
    const quote = anchor['quote'];
    if (quote !== undefined) {
      if (typeof quote !== 'string') {
        fail('schema-invalid', `${path}.quote`, 'Anchor quote must be a string when present');
      } else {
        quotationsChecked += 1;
        const slice = src.lines.slice(start - 1, end);
        if (!quoteMatchesLines(quote, slice)) {
          fail('quotation-mismatch', `${path}.quote`, `Quotation does not match pinned lines ${file}:${start}-${end}`);
        }
      }
    }
  };

  const checkRefString = (path: string, ref: unknown): void => {
    if (!isNonEmptyString(ref)) {
      fail('malformed-ref', path, 'Source ref must be a non-empty string in "file:start-end" form');
      return;
    }
    const parsed = parseSourceRef(ref);
    if (parsed === null) {
      fail('malformed-ref', path, `Malformed source ref ${JSON.stringify(ref)}; expected "path:line" or "path:start-end"`);
      return;
    }
    checkAnchor(path, parsed);
  };

  const checkOptionalStringArray = (
    path: string,
    val: unknown,
    validSet?: ReadonlySet<string>,
    danglingCode?: 'dangling-node-ref' | 'dangling-edge-ref',
  ): void => {
    if (val === undefined) return;
    if (!Array.isArray(val)) {
      fail('schema-invalid', path, `${path} must be an array of strings`);
      return;
    }
    val.forEach((item, k) => {
      if (typeof item !== 'string') {
        fail('schema-invalid', `${path}[${k}]`, `Expected string at ${path}[${k}]`);
      } else if (validSet !== undefined && danglingCode !== undefined && !validSet.has(item)) {
        fail(danglingCode, `${path}[${k}]`, `Unknown id ${JSON.stringify(item)}`);
      }
    });
  };

  const checkPredicateTrace = (path: string, pt: unknown): void => {
    if (!isRecord(pt) || !isNonEmptyString(pt['predicate'])) {
      fail('schema-invalid', path, 'predicateTrace requires predicate, guardAnchor, and actionAnchor');
      return;
    }
    if (pt['negated'] !== undefined && typeof pt['negated'] !== 'boolean') {
      fail('schema-invalid', `${path}.negated`, 'predicateTrace.negated must be a boolean');
    }
    if (pt['nonGatingHelper'] !== undefined && typeof pt['nonGatingHelper'] !== 'string') {
      fail('schema-invalid', `${path}.nonGatingHelper`, 'predicateTrace.nonGatingHelper must be a string');
    }
    checkAnchor(`${path}.guardAnchor`, pt['guardAnchor']);
    checkAnchor(`${path}.actionAnchor`, pt['actionAnchor']);
  };

  // Validate subject
  const subject = raw['subject'];
  if (!isRecord(subject)) {
    fail('schema-invalid', '$.subject', 'subject must be an object');
  } else {
    for (const field of ['name', 'shortName', 'tagline', 'commit', 'language'] as const) {
      if (!isNonEmptyString(subject[field])) {
        fail('schema-invalid', `$.subject.${field}`, `subject.${field} must be a non-empty string`);
      }
    }
    if (
      options.expectedCommit !== undefined
      && isNonEmptyString(subject['commit'])
      && subject['commit'] !== options.expectedCommit
    ) {
      fail(
        'commit-mismatch',
        '$.subject.commit',
        `subject.commit (${subject['commit']}) does not match resolved pinned commit (${options.expectedCommit})`,
      );
    }
    if (subject['tag'] !== undefined && typeof subject['tag'] !== 'string') {
      fail('schema-invalid', '$.subject.tag', 'subject.tag must be a string when present');
    } else if (
      options.expectedTags !== undefined
      && typeof subject['tag'] === 'string'
      && subject['tag'].length > 0
      && !options.expectedTags.includes(subject['tag'])
    ) {
      fail(
        'commit-mismatch',
        '$.subject.tag',
        options.expectedTags.length === 0
          ? `subject.tag (${subject['tag']}) is claimed, but pinned commit has no exact Git tag`
          : `subject.tag (${subject['tag']}) does not match pinned commit tags (${options.expectedTags.join(', ')})`,
      );
    }
    if (subject['scope'] !== undefined && typeof subject['scope'] !== 'string') {
      fail('schema-invalid', '$.subject.scope', 'subject.scope must be a string when present');
    }
    if (!Array.isArray(subject['facts'])) {
      fail('schema-invalid', '$.subject.facts', 'subject.facts must be an array');
    } else {
      subject['facts'].forEach((fact, idx) => {
        if (!isRecord(fact) || !isNonEmptyString(fact['label']) || !isNonEmptyString(fact['value'])) {
          fail('schema-invalid', `$.subject.facts[${idx}]`, 'Each fact requires non-empty label, value, and ref');
          return;
        }
        checkRefString(`$.subject.facts[${idx}].ref`, fact['ref']);
      });
    }
  }

  // Validate diagram helper returning valid node/edge id sets
  const validateDiagram = (path: string, diagram: unknown): { nodeIds: Set<string>; edgeIds: Set<string> } => {
    const nodeIds = new Set<string>();
    const edgeIds = new Set<string>();
    if (!isRecord(diagram)) {
      fail('schema-invalid', path, 'Diagram must be an object');
      return { nodeIds, edgeIds };
    }
    const kind = diagram['kind'];
    if (!isNonEmptyString(diagram['caption'])) {
      fail('schema-invalid', `${path}.caption`, 'Diagram caption must be a non-empty string');
    }
    if (kind === 'sequence') {
      const participants = diagram['participants'];
      const messages = diagram['messages'];
      if (!Array.isArray(participants) || participants.length < 2) {
        fail('schema-invalid', `${path}.participants`, 'Sequence diagram requires at least 2 participants');
      } else {
        participants.forEach((p, idx) => {
          if (!isRecord(p) || !isNonEmptyString(p['id']) || !isNonEmptyString(p['label'])) {
            fail('schema-invalid', `${path}.participants[${idx}]`, 'Participant requires non-empty id and label');
            return;
          }
          if (p['sub'] !== undefined && typeof p['sub'] !== 'string') {
            fail('schema-invalid', `${path}.participants[${idx}].sub`, 'Participant sub must be a string when present');
          }
          if (nodeIds.has(p['id'])) fail('duplicate-id', `${path}.participants[${idx}].id`, `Duplicate participant id ${JSON.stringify(p['id'])}`);
          nodeIds.add(p['id']);
        });
      }
      if (!Array.isArray(messages) || messages.length === 0) {
        fail('schema-invalid', `${path}.messages`, 'Sequence diagram requires at least 1 message');
      } else {
        messages.forEach((m, idx) => {
          if (!isRecord(m) || !isNonEmptyString(m['id']) || !isNonEmptyString(m['from']) || !isNonEmptyString(m['to']) || !isNonEmptyString(m['label'])) {
            fail('schema-invalid', `${path}.messages[${idx}]`, 'Sequence message requires id, from, to, and label');
            return;
          }
          if (m['dashed'] !== undefined && typeof m['dashed'] !== 'boolean') {
            fail('schema-invalid', `${path}.messages[${idx}].dashed`, 'Message dashed must be a boolean when present');
          }
          if (edgeIds.has(m['id'])) fail('duplicate-id', `${path}.messages[${idx}].id`, `Duplicate message id ${JSON.stringify(m['id'])}`);
          edgeIds.add(m['id']);
          if (!nodeIds.has(m['from'])) fail('dangling-node-ref', `${path}.messages[${idx}].from`, `Unknown participant ${JSON.stringify(m['from'])}`);
          if (!nodeIds.has(m['to'])) fail('dangling-node-ref', `${path}.messages[${idx}].to`, `Unknown participant ${JSON.stringify(m['to'])}`);
        });
      }
      return { nodeIds, edgeIds };
    }

    if (kind !== 'flow' && kind !== 'tree' && kind !== 'state') {
      fail('schema-invalid', `${path}.kind`, `Unsupported diagram kind ${JSON.stringify(kind)}; expected flow, tree, state, or sequence`);
      return { nodeIds, edgeIds };
    }
    const nodes = diagram['nodes'];
    const edges = diagram['edges'];
    if (!Array.isArray(nodes) || nodes.length === 0) {
      fail('schema-invalid', `${path}.nodes`, 'Graph diagram requires at least 1 node');
    } else {
      const maxRankAllowed = nodes.length;
      nodes.forEach((n, idx) => {
        if (!isRecord(n) || !isNonEmptyString(n['id']) || !isNonEmptyString(n['label'])) {
          fail('schema-invalid', `${path}.nodes[${idx}]`, 'Diagram node requires non-empty id and label');
          return;
        }
        if (n['sub'] !== undefined && typeof n['sub'] !== 'string') {
          fail('schema-invalid', `${path}.nodes[${idx}].sub`, 'Node sub must be a string when present');
        }
        if (n['tone'] !== undefined && (typeof n['tone'] !== 'string' || !ALLOWED_NODE_TONES.has(n['tone'] as NodeTone))) {
          fail('schema-invalid', `${path}.nodes[${idx}].tone`, `Invalid node tone ${JSON.stringify(n['tone'])}; expected default|ok|warn|muted|external`);
        }
        if (n['rank'] !== undefined && (!Number.isInteger(n['rank']) || (n['rank'] as number) < 0 || (n['rank'] as number) > maxRankAllowed)) {
          fail('schema-invalid', `${path}.nodes[${idx}].rank`, `Node rank must be an integer within 0..${maxRankAllowed}`);
        }
        if (nodeIds.has(n['id'])) fail('duplicate-id', `${path}.nodes[${idx}].id`, `Duplicate node id ${JSON.stringify(n['id'])}`);
        nodeIds.add(n['id']);
      });
    }
    if (!Array.isArray(edges)) {
      fail('schema-invalid', `${path}.edges`, 'Graph diagram edges must be an array');
    } else {
      edges.forEach((e, idx) => {
        if (!isRecord(e) || !isNonEmptyString(e['from']) || !isNonEmptyString(e['to'])) {
          fail('schema-invalid', `${path}.edges[${idx}]`, 'Diagram edge requires non-empty from and to');
          return;
        }
        if (e['id'] !== undefined && !isNonEmptyString(e['id'])) {
          fail('schema-invalid', `${path}.edges[${idx}].id`, 'Edge id must be a non-empty string when present');
        }
        if (e['label'] !== undefined && typeof e['label'] !== 'string') {
          fail('schema-invalid', `${path}.edges[${idx}].label`, 'Edge label must be a string when present');
        }
        if (e['dashed'] !== undefined && typeof e['dashed'] !== 'boolean') {
          fail('schema-invalid', `${path}.edges[${idx}].dashed`, 'Edge dashed must be a boolean when present');
        }
        const eid = isNonEmptyString(e['id']) ? e['id'] : `e-${idx}`;
        if (edgeIds.has(eid)) fail('duplicate-id', `${path}.edges[${idx}].id`, `Duplicate edge id ${JSON.stringify(eid)}`);
        edgeIds.add(eid);
        if (!nodeIds.has(e['from'])) fail('dangling-node-ref', `${path}.edges[${idx}].from`, `Edge references unknown node ${JSON.stringify(e['from'])}`);
        if (!nodeIds.has(e['to'])) fail('dangling-node-ref', `${path}.edges[${idx}].to`, `Edge references unknown node ${JSON.stringify(e['to'])}`);
      });
    }
    return { nodeIds, edgeIds };
  };

  // Validate prelude
  const prelude = raw['prelude'];
  if (!isRecord(prelude)) {
    fail('schema-invalid', '$.prelude', 'prelude must be an object');
  } else {
    const ex = prelude['example'];
    if (!isRecord(ex) || !isNonEmptyString(ex['caption']) || !isNonEmptyString(ex['code'])) {
      fail('schema-invalid', '$.prelude.example', 'prelude.example requires caption, code, and ref');
    } else {
      checkRefString('$.prelude.example.ref', ex['ref']);
    }
    const beats = prelude['beats'];
    if (!Array.isArray(beats) || beats.length === 0) {
      fail('schema-invalid', '$.prelude.beats', 'prelude.beats must be a non-empty array');
    } else {
      beats.forEach((beat, idx) => {
        if (!isRecord(beat) || !isNonEmptyString(beat['title']) || !isNonEmptyString(beat['text'])) {
          fail('schema-invalid', `$.prelude.beats[${idx}]`, 'Each prelude beat requires title and text');
          return;
        }
        if (beat['tab'] !== undefined && typeof beat['tab'] !== 'string') {
          fail('schema-invalid', `$.prelude.beats[${idx}].tab`, 'Beat tab must be a string when present');
        }
        if (beat['diagram'] !== undefined) {
          const ids = validateDiagram(`$.prelude.beats[${idx}].diagram`, beat['diagram']);
          checkOptionalStringArray(`$.prelude.beats[${idx}].activeNodes`, beat['activeNodes'], ids.nodeIds, 'dangling-node-ref');
          checkOptionalStringArray(`$.prelude.beats[${idx}].activeEdges`, beat['activeEdges'], ids.edgeIds, 'dangling-edge-ref');
        } else {
          checkOptionalStringArray(`$.prelude.beats[${idx}].activeNodes`, beat['activeNodes'], new Set(), 'dangling-node-ref');
          checkOptionalStringArray(`$.prelude.beats[${idx}].activeEdges`, beat['activeEdges'], new Set(), 'dangling-edge-ref');
        }
      });
    }
  }

  // Validate groups (first group must start at 0 so Prelude is included on the spine)
  const groupIds = new Set<string>();
  const validGroups: { readonly id: string; readonly start: number }[] = [];
  const groups = raw['groups'];
  const scenesRaw = raw['scenes'];
  const totalViews = Array.isArray(scenesRaw) ? 1 + scenesRaw.length : 1;
  if (!Array.isArray(groups) || groups.length === 0) {
    fail('schema-invalid', '$.groups', 'groups must be a non-empty array');
  } else {
    let prevStart = -1;
    groups.forEach((g, idx) => {
      if (!isRecord(g) || !isNonEmptyString(g['id']) || !isNonEmptyString(g['label']) || !Number.isInteger(g['start'])) {
        fail('schema-invalid', `$.groups[${idx}]`, 'Each group requires id, label, and integer start');
        return;
      }
      if (groupIds.has(g['id'])) fail('duplicate-id', `$.groups[${idx}].id`, `Duplicate group id ${JSON.stringify(g['id'])}`);
      groupIds.add(g['id']);
      const start = g['start'] as number;
      if (idx === 0 && start !== 0) {
        fail('schema-invalid', '$.groups[0].start', `First group must start at 0 (Prelude), got ${start}`);
      } else if (start < 0 || start >= totalViews || start <= prevStart) {
        fail('schema-invalid', `$.groups[${idx}].start`, `Group start ${start} must be strictly ascending within 0..${totalViews - 1}`);
      } else {
        validGroups.push({ id: g['id'], start });
      }
      prevStart = start;
    });
  }

  const groupIdForViewIndex = (viewIdx: number): string | null => {
    let owner: string | null = null;
    for (const g of validGroups) {
      if (g.start <= viewIdx) owner = g.id;
    }
    return owner;
  };

  // Pre-collect tension ids
  const tensionIds = new Set<string>();
  const tensionsRaw = raw['tensions'];
  if (tensionsRaw !== undefined) {
    if (!Array.isArray(tensionsRaw)) {
      fail('schema-invalid', '$.tensions', 'tensions must be an array when present');
    } else {
      tensionsRaw.forEach((t, idx) => {
        if (isRecord(t) && isNonEmptyString(t['id'])) {
          if (tensionIds.has(t['id'])) fail('duplicate-id', `$.tensions[${idx}].id`, `Duplicate tension id ${JSON.stringify(t['id'])}`);
          tensionIds.add(t['id']);
        }
      });
    }
  }

  // Validate scenes
  const sceneKeys = new Set<string>();
  if (!Array.isArray(scenesRaw) || scenesRaw.length === 0) {
    fail('schema-invalid', '$.scenes', 'scenes must be a non-empty array');
  } else {
    scenesRaw.forEach((sc, idx) => {
      const sp = `$.scenes[${idx}]`;
      if (!isRecord(sc)) {
        fail('schema-invalid', sp, 'Scene must be an object');
        return;
      }
      for (const field of ['key', 'group', 'label', 'takeaway', 'location', 'title'] as const) {
        if (!isNonEmptyString(sc[field])) {
          fail('schema-invalid', `${sp}.${field}`, `Scene ${field} must be a non-empty string`);
        }
      }
      if (isNonEmptyString(sc['key'])) {
        if (sceneKeys.has(sc['key'])) fail('duplicate-id', `${sp}.key`, `Duplicate scene key ${JSON.stringify(sc['key'])}`);
        sceneKeys.add(sc['key']);
      }
      if (isNonEmptyString(sc['group'])) {
        if (!groupIds.has(sc['group'])) {
          fail('dangling-group-ref', `${sp}.group`, `Scene references unknown group ${JSON.stringify(sc['group'])}`);
        } else {
          const expectedGroup = groupIdForViewIndex(idx + 1);
          if (expectedGroup !== null && sc['group'] !== expectedGroup) {
            fail(
              'dangling-group-ref',
              `${sp}.group`,
              `Scene at view index ${idx + 1} declares group ${JSON.stringify(sc['group'])} but spine groups[].start assigns it to ${JSON.stringify(expectedGroup)}`,
            );
          }
        }
      }
      if (sc['callStack'] !== undefined) {
        if (!Array.isArray(sc['callStack']) || sc['callStack'].some((c) => !isNonEmptyString(c))) {
          fail('schema-invalid', `${sp}.callStack`, 'callStack must be an array of non-empty strings');
        }
      }
      if (sc['unknown'] !== undefined && sc['unknown'] !== null && typeof sc['unknown'] !== 'string') {
        fail('schema-invalid', `${sp}.unknown`, 'Scene unknown must be a string or null when present');
      }
      if (sc['isCheckScene'] !== undefined && typeof sc['isCheckScene'] !== 'boolean') {
        fail('schema-invalid', `${sp}.isCheckScene`, 'Scene isCheckScene must be a boolean when present');
      }
      checkAnchor(`${sp}.anchor`, sc['anchor']);
      if (sc['compare'] !== undefined) {
        if (!isRecord(sc['compare']) || !isNonEmptyString(sc['compare']['label'])) {
          fail('schema-invalid', `${sp}.compare`, 'compare requires label, file, and lines');
        } else {
          checkAnchor(`${sp}.compare`, sc['compare']);
        }
      }
      if (!Array.isArray(sc['prose']) || sc['prose'].length === 0 || sc['prose'].some((p) => !isNonEmptyString(p))) {
        fail('schema-invalid', `${sp}.prose`, 'Scene prose must be a non-empty array of strings');
      }
      let diagramIds: { nodeIds: Set<string>; edgeIds: Set<string> } | null = null;
      if (sc['diagram'] !== undefined) {
        diagramIds = validateDiagram(`${sp}.diagram`, sc['diagram']);
      }
      if (sc['scenarios'] !== undefined) {
        if (!Array.isArray(sc['scenarios'])) {
          fail('schema-invalid', `${sp}.scenarios`, 'scenarios must be an array');
        } else {
          const scenIds = new Set<string>();
          sc['scenarios'].forEach((s, si) => {
            const scp = `${sp}.scenarios[${si}]`;
            if (!isRecord(s) || !isNonEmptyString(s['id']) || !isNonEmptyString(s['label']) || !isNonEmptyString(s['note']) || !isRecord(s['state'])) {
              fail('schema-invalid', scp, 'Scenario requires id, label, anchor, state object, and note');
              return;
            }
            for (const [sk, sv] of Object.entries(s['state'])) {
              if (typeof sv !== 'string') {
                fail('schema-invalid', `${scp}.state.${sk}`, 'Scenario state values must be strings');
              }
            }
            if (scenIds.has(s['id'])) fail('duplicate-id', `${scp}.id`, `Duplicate scenario id ${JSON.stringify(s['id'])}`);
            scenIds.add(s['id']);
            checkAnchor(`${scp}.anchor`, s['anchor']);
            if (s['predicateTrace'] !== undefined) {
              checkPredicateTrace(`${scp}.predicateTrace`, s['predicateTrace']);
            }
            if (diagramIds !== null) {
              checkOptionalStringArray(`${scp}.activeNodes`, s['activeNodes'], diagramIds.nodeIds, 'dangling-node-ref');
              checkOptionalStringArray(`${scp}.activeEdges`, s['activeEdges'], diagramIds.edgeIds, 'dangling-edge-ref');
            } else {
              checkOptionalStringArray(`${scp}.activeNodes`, s['activeNodes'], new Set(), 'dangling-node-ref');
              checkOptionalStringArray(`${scp}.activeEdges`, s['activeEdges'], new Set(), 'dangling-edge-ref');
            }
          });
        }
      }
      if (sc['asides'] !== undefined) {
        if (!Array.isArray(sc['asides'])) {
          fail('schema-invalid', `${sp}.asides`, 'asides must be an array');
        } else {
          sc['asides'].forEach((a, ai) => {
            if (!isRecord(a) || !isNonEmptyString(a['ask']) || !isNonEmptyString(a['answer'])) {
              fail('schema-invalid', `${sp}.asides[${ai}]`, 'Aside requires ask and answer');
              return;
            }
            if (a['anchor'] !== undefined) checkAnchor(`${sp}.asides[${ai}].anchor`, a['anchor']);
          });
        }
      }
      if (sc['tensionRef'] !== undefined) {
        if (!isNonEmptyString(sc['tensionRef']) || !tensionIds.has(sc['tensionRef'])) {
          fail('dangling-tension-ref', `${sp}.tensionRef`, `Unknown tensionRef ${JSON.stringify(sc['tensionRef'])}`);
        }
      }
    });
  }

  // Validate symbols
  const symbolsRaw = raw['symbols'];
  if (symbolsRaw !== undefined) {
    if (!isRecord(symbolsRaw)) {
      fail('schema-invalid', '$.symbols', 'symbols must be an object map');
    } else {
      for (const [name, info] of Object.entries(symbolsRaw)) {
        if (!isRecord(info) || !isNonEmptyString(info['kind']) || !isNonEmptyString(info['summary'])) {
          fail('schema-invalid', `$.symbols.${name}`, 'Symbol requires kind, summary, and ref');
          continue;
        }
        checkRefString(`$.symbols.${name}.ref`, info['ref']);
      }
    }
  }

  // Validate map
  const mapRaw = raw['map'];
  if (mapRaw !== undefined) {
    if (!isRecord(mapRaw)) {
      fail('schema-invalid', '$.map', 'map must be an object');
    } else {
      validateDiagram('$.map', { ...mapRaw, kind: 'flow' } as DiagramInput);
      if (Array.isArray(mapRaw['nodes'])) {
        mapRaw['nodes'].forEach((n, idx) => {
          if (isRecord(n) && n['scene'] !== undefined) {
            if (!isNonEmptyString(n['scene']) || !sceneKeys.has(n['scene'])) {
              fail('dangling-scene-ref', `$.map.nodes[${idx}].scene`, `Map node references unknown scene ${JSON.stringify(n['scene'])}`);
            }
          }
        });
      }
    }
  }

  // Validate tensions
  if (Array.isArray(tensionsRaw)) {
    tensionsRaw.forEach((t, idx) => {
      const tp = `$.tensions[${idx}]`;
      if (!isRecord(t) || !isNonEmptyString(t['id']) || !isNonEmptyString(t['title'])) {
        fail('schema-invalid', tp, 'Tension requires id, title, declared, reality, and scene');
        return;
      }
      if (!isRecord(t['declared']) || !isNonEmptyString(t['declared']['text'])) {
        fail('schema-invalid', `${tp}.declared`, 'Tension declared side requires text, file, and lines');
      } else {
        checkAnchor(`${tp}.declared`, t['declared']);
      }
      if (!isRecord(t['reality']) || !isNonEmptyString(t['reality']['text'])) {
        fail('schema-invalid', `${tp}.reality`, 'Tension reality side requires text, file, and lines');
      } else {
        checkAnchor(`${tp}.reality`, t['reality']);
      }
      if (!isNonEmptyString(t['scene']) || !sceneKeys.has(t['scene'])) {
        fail('dangling-scene-ref', `${tp}.scene`, `Tension references unknown scene ${JSON.stringify(t['scene'])}`);
      }
    });
  }

  // Validate unknowns
  const unknownsRaw = raw['unknowns'];
  if (unknownsRaw !== undefined) {
    if (!Array.isArray(unknownsRaw)) {
      fail('schema-invalid', '$.unknowns', 'unknowns must be an array');
    } else {
      unknownsRaw.forEach((u, idx) => {
        if (!isRecord(u) || !isNonEmptyString(u['text']) || !isNonEmptyString(u['reason'])) {
          fail('schema-invalid', `$.unknowns[${idx}]`, 'Unknown entry requires non-empty text and reason');
        }
      });
    }
  }

  // Validate self-checks
  const checksRaw = raw['checks'];
  if (checksRaw !== undefined) {
    if (!Array.isArray(checksRaw)) {
      fail('schema-invalid', '$.checks', 'checks must be an array');
    } else {
      const checkIds = new Set<string>();
      checksRaw.forEach((c, idx) => {
        const cp = `$.checks[${idx}]`;
        if (!isRecord(c) || !isNonEmptyString(c['id']) || !isNonEmptyString(c['prompt']) || !isNonEmptyString(c['explanation'])) {
          fail('schema-invalid', cp, 'Check requires id, prompt, choices, explanation, anchor, and scene');
          return;
        }
        if (checkIds.has(c['id'])) fail('duplicate-id', `${cp}.id`, `Duplicate check id ${JSON.stringify(c['id'])}`);
        checkIds.add(c['id']);
        checkAnchor(`${cp}.anchor`, c['anchor']);
        if (!isNonEmptyString(c['scene']) || !sceneKeys.has(c['scene'])) {
          fail('dangling-scene-ref', `${cp}.scene`, `Check references unknown scene ${JSON.stringify(c['scene'])}`);
        }
        if (!Array.isArray(c['choices']) || c['choices'].length < 2) {
          fail('invalid-check-choices', `${cp}.choices`, 'Check requires at least 2 choices');
        } else {
          let correctCount = 0;
          const choiceIds = new Set<string>();
          c['choices'].forEach((ch, ci) => {
            if (!isRecord(ch) || !isNonEmptyString(ch['id']) || !isNonEmptyString(ch['label'])) {
              fail('invalid-check-choices', `${cp}.choices[${ci}]`, 'Choice requires non-empty id and label');
              return;
            }
            if (choiceIds.has(ch['id'])) fail('duplicate-id', `${cp}.choices[${ci}].id`, `Duplicate choice id ${JSON.stringify(ch['id'])}`);
            choiceIds.add(ch['id']);
            if (ch['correct'] !== undefined && typeof ch['correct'] !== 'boolean') {
              fail('invalid-check-choices', `${cp}.choices[${ci}].correct`, 'Choice correct flag must be a boolean when present');
              return;
            }
            if (ch['correct'] === true) correctCount += 1;
          });
          if (correctCount !== 1) {
            fail('invalid-check-choices', `${cp}.choices`, `Check must have exactly 1 correct choice, got ${correctCount}`);
          }
        }
        if (c['predicateTrace'] !== undefined) {
          checkPredicateTrace(`${cp}.predicateTrace`, c['predicateTrace']);
        }
      });
    }
  }

  if (diagnostics.length > 0) {
    return { ok: false, diagnostics };
  }

  return {
    ok: true,
    edition: raw as unknown as PolarisFolioEditionInput,
    stats: {
      scenes: (scenesRaw as unknown[]).length,
      anchorsChecked,
      quotationsChecked,
      stringsScreened,
    },
  };
}

/** Validates and SEC-5 screens Atlas entries before rendering an Atlas index. */
export function validateAtlasInput(
  rawEntries: unknown,
  options: { readonly title?: string; readonly subtitle?: string; readonly screenText: TextScreener },
): { readonly ok: true; readonly entries: readonly AtlasEntry[] } | { readonly ok: false; readonly diagnostics: readonly ValidationDiagnostic[] } {
  const screened = screenValueTree(
    { title: options.title, subtitle: options.subtitle, entries: rawEntries },
    '$',
    options.screenText,
  );
  if (screened.diagnostics.length > 0) {
    return { ok: false, diagnostics: screened.diagnostics };
  }
  const diagnostics: ValidationDiagnostic[] = [];
  if (!Array.isArray(rawEntries)) {
    return { ok: false, diagnostics: [{ code: 'schema-invalid', path: '$.entries', message: 'Atlas entries must be an array' }] };
  }
  const seenSlugs = new Set<string>();
  rawEntries.forEach((entry, idx) => {
    const p = `$.entries[${idx}]`;
    if (!isRecord(entry)) {
      diagnostics.push({ code: 'schema-invalid', path: p, message: 'Atlas entry must be an object' });
      return;
    }
    if (!isNonEmptyString(entry['slug']) || !isSafeAtlasSlug(entry['slug'])) {
      diagnostics.push({ code: 'schema-invalid', path: `${p}.slug`, 'message': 'Atlas slug must match /^[A-Za-z0-9._-]+$/ without path traversal' });
    } else if (seenSlugs.has(entry['slug'])) {
      diagnostics.push({ code: 'duplicate-id', path: `${p}.slug`, message: `Duplicate atlas slug ${JSON.stringify(entry['slug'])}` });
    } else {
      seenSlugs.add(entry['slug']);
    }
    for (const f of ['name', 'commit', 'tagline', 'language'] as const) {
      if (!isNonEmptyString(entry[f])) {
        diagnostics.push({ code: 'schema-invalid', path: `${p}.${f}`, message: `Atlas entry ${f} must be a non-empty string` });
      }
    }
    if (entry['tag'] !== undefined && typeof entry['tag'] !== 'string') {
      diagnostics.push({ code: 'schema-invalid', path: `${p}.tag`, message: 'Atlas entry tag must be a string when present' });
    }
    if (!Number.isInteger(entry['scenes']) || (entry['scenes'] as number) < 0) {
      diagnostics.push({ code: 'schema-invalid', path: `${p}.scenes`, message: 'Atlas entry scenes must be a non-negative integer' });
    }
    if (!Number.isInteger(entry['anchors']) || (entry['anchors'] as number) < 0) {
      diagnostics.push({ code: 'schema-invalid', path: `${p}.anchors`, message: 'Atlas entry anchors must be a non-negative integer' });
    }
  });
  if (diagnostics.length > 0) return { ok: false, diagnostics };
  return { ok: true, entries: rawEntries as readonly AtlasEntry[] };
}
