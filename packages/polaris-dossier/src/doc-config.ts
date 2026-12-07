import { unconsentedClass } from './class-gate.js';
import { secretOrUnder, vendoredOrGeneratedPath } from './derive.js';
import { DOC_DEFAULT, DOC_REFERENCE, LIMIT_DEFAULT } from './derive-rules.js';
import { compareDefaultValues, recognizeDocConfigDefaults, type CompareUnknownReason, type DocConfigCandidate, type DocConfigWritten } from './doc-config-recognize.js';
import { BLOB_MODES, GitObjectReadRefusal, type TreeEntry, type VerifiedBlob } from './git-object-reader.js';
import type { LimitRow, LimitsAndDefaults } from './limits.js';
import type { LimitKind, ValueType } from './limits-recognize.js';
import { MANIFEST_BLOB_LIMIT, MANIFEST_PATH_LIMIT, MANIFEST_VALUE_LIMIT, type ManifestInputs } from './manifest-facts.js';
import { secretPathOf, type DossierScreen } from './screen.js';

/** Bidirectional configuration-key and default reconciliation (syzygy-5dhm.120, pursuit move R24 slice 2): reconciles documented
 * configuration keys and their stated literal defaults (rule `doc-default` v1) against the observed source constants and
 * configuration-file entries of rule `limit-default` v1 (`limits.ts`).
 *
 * Every reconciled row falls into one of five classes:
 * - `disagrees` (Observed): documented key and code/config key match, both hold comparable literals, and they differ (carries BOTH lines);
 * - `agrees` (Observed): documented key and code/config key match, both hold comparable literals, and they match (carries BOTH lines);
 * - `document-only` (Observed): documented key is absent from the code/config harvest AND every candidate code/config file was read whole;
 * - `code-only` (Observed): code/config key is named in no admitted Markdown document AND every candidate document was read whole;
 * - `unknown` (Unknown): undecidable (non-literal value, unevaluated expression, incompatible types, multiple conflicting code defaults,
 *   or incomplete document or code/config reading — VIS-2).
 *
 * Rows are derived deterministically from admitted, screened repository blobs alone (never from any author draft), and `disagrees` rows are
 * ordered first so no disagreement can be hidden or crowded out by `agrees` rows. */

export const DOC_CONFIG_ROWS_LISTED = 2_000;
const DOC_CONFIG_READ_LIMIT = 1_000;

export type DocConfigOutcome = 'disagrees' | 'agrees' | 'document-only' | 'code-only' | 'unknown';

export type DocConfigUnknownReason =
  | 'code-not-fully-read'
  | 'docs-not-fully-read'
  | 'ambiguous-code-default'
  | CompareUnknownReason;

export interface DocConfigSideDoc {
  readonly document: string;
  readonly line: number;
  readonly written: DocConfigWritten;
  readonly value: string;
  readonly valueType: ValueType | null;
  readonly quote: string;
  readonly quoteExcerpt: boolean;
}

export interface DocConfigSideCode {
  readonly source: 'code' | 'config';
  readonly kind: LimitKind | 'entry';
  readonly path: string;
  readonly line: number;
  readonly blob: string;
  readonly value: string | null;
  readonly valueType: ValueType | null;
  readonly quote: string;
}

export interface DocConfigRow {
  readonly id: string;
  readonly key: string;
  readonly outcome: DocConfigOutcome;
  readonly epistemic: 'observed' | 'unknown';
  readonly unknownReason: DocConfigUnknownReason | null;
  readonly doc: DocConfigSideDoc | null;
  readonly code: DocConfigSideCode | null;
}

export interface DocConfigCounts {
  readonly agrees: number;
  readonly disagrees: number;
  readonly documentOnly: number;
  readonly codeOnly: number;
  readonly unknown: number;
}

export type DocConfigDefaults =
  | {
      readonly state: 'derived';
      readonly rule: { readonly rule: string; readonly ruleVersion: number };
      readonly codeRule: { readonly rule: string; readonly ruleVersion: number };
      readonly docsComplete: boolean;
      readonly codeComplete: boolean;
      readonly tableRowsNotChecked: number;
      readonly inlineCuesNotChecked: number;
      readonly valuesLeftOut: number;
      readonly counts: DocConfigCounts;
      readonly rows: readonly DocConfigRow[];
      readonly rowsNotListed: number;
    }
  | { readonly state: 'unknown'; readonly why: string };

export interface DocConfigDocumentReading {
  readonly document: string;
  readonly candidates: readonly DocConfigCandidate[];
  readonly mentionedKeys: readonly string[];
  readonly tableRowsNotChecked: number;
  readonly inlineCuesNotChecked: number;
}

export interface ReconcileDocConfigInputs {
  readonly readings: readonly DocConfigDocumentReading[];
  readonly docsComplete: boolean;
  readonly limits: LimitsAndDefaults;
  readonly screen: Pick<DossierScreen, 'screenBody'>;
}

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const CONTROL = /[\u0000-\u001f\u007f]/u;
const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

const OUTCOME_PRIORITY: Readonly<Record<DocConfigOutcome, number>> = {
  disagrees: 0,
  'code-only': 1,
  'document-only': 2,
  unknown: 3,
  agrees: 4,
};

const codeSideOf = (row: LimitRow): DocConfigSideCode => ({
  source: row.source,
  kind: row.kind,
  path: row.path,
  line: row.line,
  blob: row.blob,
  value: row.value,
  valueType: row.valueType,
  quote: row.quote,
});

const docSideOf = (document: string, candidate: DocConfigCandidate): DocConfigSideDoc => ({
  document,
  line: candidate.line,
  written: candidate.written,
  value: candidate.rawValue,
  valueType: candidate.valueType,
  quote: candidate.quote,
  quoteExcerpt: candidate.quoteExcerpt,
});

/** Pure bidirectional reconciler between document config-default readings and the `limit-default` v1 harvest. */
export function reconcileDocConfigDefaults(inputs: ReconcileDocConfigInputs): DocConfigDefaults {
  const { limits, screen, docsComplete } = inputs;
  if (limits.state !== 'derived') return { state: 'unknown', why: limits.why };

  const refusedValue = (value: string): boolean =>
    value.length === 0 || value.length > MANIFEST_VALUE_LIMIT || CONTROL.test(value) || screen.screenBody(value) === 'secret-detector-match';

  let valuesLeftOut = 0;
  let codeFiltered = false;
  const keptCodeRows: LimitRow[] = [];
  const codeByKey = new Map<string, LimitRow[]>();
  for (const row of limits.rows) {
    if (refusedValue(row.name) || refusedValue(row.quote) || (row.value !== null && refusedValue(row.value))) {
      valuesLeftOut++;
      codeFiltered = true;
      continue;
    }
    keptCodeRows.push(row);
    const list = codeByKey.get(row.name);
    if (list === undefined) codeByKey.set(row.name, [row]);
    else list.push(row);
  }

  const codeComplete = !codeFiltered
    && limits.recognizer.secretPathsLeftOut === 0
    && limits.recognizer.unknown === 0
    && limits.recognizer.valuesLeftOut === 0
    && limits.recognizer.sequenceItemsNotRead === 0
    && limits.rowsNotListed === 0;

  const sortedReadings = [...inputs.readings].sort((a, b) => byCodeUnit(a.document, b.document));
  let tableRowsNotChecked = 0;
  let inlineCuesNotChecked = 0;
  const mentioned = new Set<string>();
  const pendingDocs: { readonly document: string; readonly candidate: DocConfigCandidate }[] = [];

  for (const reading of sortedReadings) {
    tableRowsNotChecked += reading.tableRowsNotChecked;
    inlineCuesNotChecked += reading.inlineCuesNotChecked;
    for (const key of reading.mentionedKeys) mentioned.add(key);
    for (const candidate of reading.candidates) {
      if (refusedValue(candidate.key) || refusedValue(candidate.rawValue) || refusedValue(candidate.quote)) {
        valuesLeftOut++;
        continue;
      }
      mentioned.add(candidate.key);
      pendingDocs.push({ document: reading.document, candidate });
    }
  }

  const allRows: Omit<DocConfigRow, 'id'>[] = [];

  // Direction 1: documented configuration keys and stated defaults against code/config.
  for (const { document, candidate } of pendingDocs) {
    const doc = docSideOf(document, candidate);
    const defs = codeByKey.get(candidate.key);
    if (defs === undefined || defs.length === 0) {
      if (codeComplete) {
        allRows.push({ key: candidate.key, outcome: 'document-only', epistemic: 'observed', unknownReason: null, doc, code: null });
      } else {
        allRows.push({ key: candidate.key, outcome: 'unknown', epistemic: 'unknown', unknownReason: 'code-not-fully-read', doc, code: null });
      }
      continue;
    }

    const first = defs[0]!;
    if (defs.length > 1) {
      const consistent = first.value !== null && first.valueType !== null && defs.slice(1).every((other) =>
        compareDefaultValues({ value: first.value!, valueType: first.valueType }, { value: other.value, valueType: other.valueType }).outcome === 'agrees');
      if (!consistent) {
        allRows.push({ key: candidate.key, outcome: 'unknown', epistemic: 'unknown', unknownReason: 'ambiguous-code-default', doc, code: codeSideOf(first) });
        continue;
      }
    }

    const cmp = compareDefaultValues(
      { value: candidate.rawValue, valueType: candidate.valueType },
      { value: first.value, valueType: first.valueType },
    );
    if (cmp.outcome === 'unknown') {
      allRows.push({ key: candidate.key, outcome: 'unknown', epistemic: 'unknown', unknownReason: cmp.reason, doc, code: codeSideOf(first) });
    } else {
      allRows.push({ key: candidate.key, outcome: cmp.outcome, epistemic: 'observed', unknownReason: null, doc, code: codeSideOf(first) });
    }
  }

  // Direction 2: observed code/config keys absent from every admitted Markdown document (`code-only`, or Unknown when docs were unread).
  for (const row of keptCodeRows) {
    if (mentioned.has(row.name)) continue;
    const code = codeSideOf(row);
    if (docsComplete) {
      allRows.push({ key: row.name, outcome: 'code-only', epistemic: 'observed', unknownReason: null, doc: null, code });
    } else {
      allRows.push({ key: row.name, outcome: 'unknown', epistemic: 'unknown', unknownReason: 'docs-not-fully-read', doc: null, code });
    }
  }

  allRows.sort((a, b) =>
    OUTCOME_PRIORITY[a.outcome] - OUTCOME_PRIORITY[b.outcome]
    || byCodeUnit(a.key, b.key)
    || byCodeUnit(a.doc?.document ?? '', b.doc?.document ?? '')
    || (a.doc?.line ?? 0) - (b.doc?.line ?? 0)
    || byCodeUnit(a.code?.path ?? '', b.code?.path ?? '')
    || (a.code?.line ?? 0) - (b.code?.line ?? 0));

  const counts: DocConfigCounts = {
    agrees: allRows.filter((r) => r.outcome === 'agrees').length,
    disagrees: allRows.filter((r) => r.outcome === 'disagrees').length,
    documentOnly: allRows.filter((r) => r.outcome === 'document-only').length,
    codeOnly: allRows.filter((r) => r.outcome === 'code-only').length,
    unknown: allRows.filter((r) => r.outcome === 'unknown').length,
  };
  const listed: DocConfigRow[] = allRows.slice(0, DOC_CONFIG_ROWS_LISTED).map((row, index) => ({
    id: `_docdef-${index + 1}`,
    ...row,
  }));

  return {
    state: 'derived',
    rule: { rule: DOC_DEFAULT.id, ruleVersion: DOC_DEFAULT.version },
    codeRule: { rule: LIMIT_DEFAULT.id, ruleVersion: LIMIT_DEFAULT.version },
    docsComplete,
    codeComplete,
    tableRowsNotChecked,
    inlineCuesNotChecked,
    valuesLeftOut,
    counts,
    rows: listed,
    rowsNotListed: allRows.length - listed.length,
  };
}

const isDocument = (path: string): boolean => {
  const base = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  return DOC_REFERENCE.documentExtensions.some((e) => base.endsWith(e) && base.length > e.length);
};

/** Independently reachable driver (A-384): reads admitted Markdown documents under the exact SEC-5 dispositions of `doc-references.ts`
 * and reconciles them against a `LimitsAndDefaults` harvest. */
export async function deriveDocConfigDefaults(inputs: ManifestInputs & { readonly limits: LimitsAndDefaults }): Promise<DocConfigDefaults> {
  const { screen, limits } = inputs;
  if (limits.state !== 'derived') return { state: 'unknown', why: limits.why };

  const isSecretPath = secretPathOf(screen);
  const blobs = [...inputs.entries].filter((entry) => BLOB_MODES.has(entry.mode)).sort((a, b) => byCodeUnit(a.path, b.path));
  const docCandidates = blobs.filter((entry) => isDocument(entry.path));

  let secretPathsLeftOut = 0;
  let unknownCount = 0;
  let readable = 0;
  const toRead: Pick<TreeEntry, 'path' | 'mode' | 'id'>[] = [];

  for (const entry of docCandidates) {
    const { path, mode } = entry;
    if (secretOrUnder(path.split('/'), isSecretPath)) { secretPathsLeftOut++; continue; }
    if (vendoredOrGeneratedPath(path)) continue;
    if (path.length > MANIFEST_PATH_LIMIT || CONTROL.test(path)) { unknownCount++; continue; }
    if (mode === '120000') { unknownCount++; continue; }
    const excluded = screen.screenPath(path);
    if (excluded === 'denied-path' || excluded === 'unknown-extraction-class') { unknownCount++; continue; }
    if (excluded !== undefined) throw new Error(`doc config: the path screen gave ${excluded} for a path the secret test passed`);
    if (unconsentedClass(screen.contentClass(path), inputs.consented) !== undefined) { unknownCount++; continue; }
    if (readable >= DOC_CONFIG_READ_LIMIT) { unknownCount++; continue; }
    readable++;
    toRead.push(entry);
  }

  const readings: DocConfigDocumentReading[] = [];
  for (const entry of toRead) {
    let blob: VerifiedBlob;
    try {
      blob = await inputs.read(entry.path);
    } catch (cause) {
      if (!(cause instanceof GitObjectReadRefusal)) throw cause;
      unknownCount++;
      continue;
    }
    if (blob.bytes.byteLength > MANIFEST_BLOB_LIMIT) { unknownCount++; continue; }
    let text: string;
    try { text = STRICT_UTF8.decode(blob.bytes); } catch { unknownCount++; continue; }
    const screened = screen.screenTargetBody(text, entry.path);
    if (screened.kind !== 'admitted') { unknownCount++; continue; }
    const recognized = recognizeDocConfigDefaults(text);
    if (!recognized.ok) { unknownCount++; continue; }
    readings.push({
      document: entry.path,
      candidates: recognized.candidates,
      mentionedKeys: recognized.mentionedKeys,
      tableRowsNotChecked: recognized.tableRowsNotChecked,
      inlineCuesNotChecked: recognized.inlineCuesNotChecked,
    });
  }

  return reconcileDocConfigDefaults({
    readings,
    docsComplete: secretPathsLeftOut === 0 && unknownCount === 0,
    limits,
    screen,
  });
}
