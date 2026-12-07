import { unconsentedClass } from './class-gate.js';
import { secretOrUnder, vendoredOrGeneratedPath } from './derive.js';
import { DOC_COMMAND_FLAG, DOC_REFERENCE } from './derive-rules.js';
import {
  cliLanguageOf,
  recognizeCodeCommandsAndFlags,
  recognizeDocCommandsAndFlags,
  unsupportedCliLanguageOf,
  type CliKind,
  type CliLanguage,
  type CliWritten,
  type DocCliCandidate,
  type RawCodeCli,
} from './doc-commands-recognize.js';
import { compareDefaultValues, type CompareUnknownReason } from './doc-config-recognize.js';
import { BLOB_MODES, GitObjectReadRefusal, type TreeEntry, type VerifiedBlob } from './git-object-reader.js';
import type { ValueType } from './limits-recognize.js';
import { MANIFEST_BLOB_LIMIT, MANIFEST_PATH_LIMIT, MANIFEST_VALUE_LIMIT, type ManifestInputs } from './manifest-facts.js';
import { secretPathOf, type DossierScreen } from './screen.js';

/** Bidirectional CLI command and flag reconciliation (syzygy-5dhm.121, pursuit move R24 slice 3): reconciles documented CLI
 * commands/subcommands and `--flag` / `-f` options (and stated flag defaults) against observed CLI definitions harvested lexically
 * from admitted source files by rule `doc-command-flag` v1.
 *
 * Every reconciled row falls into one of six classes:
 * - `disagrees` (Observed): documented flag and code flag match, both state comparable literal defaults, and they differ (BOTH lines shown);
 * - `agrees` (Observed): documented flag and code flag match, both state comparable literal defaults, and they match (BOTH lines shown);
 * - `resolves` (Observed): documented command or flag exists in code and no default value was compared (existence is never reported as agreement);
 * - `document-only` (Observed): documented command or flag is absent from code harvest AND every code file was read whole (`codeComplete`);
 * - `code-only` (Observed): observed code command or flag is named in no admitted Markdown doc AND every candidate doc was read whole (`docsComplete`);
 * - `unknown` (Unknown): undecidable (non-literal default, unstated code default when doc states one, conflicting code defaults,
 *   unsupported language files present, or incomplete reading — VIS-2).
 *
 * Rows are derived deterministically from admitted, screened repository blobs alone (never from any author draft), and `disagrees` rows
 * are ordered first so no disagreement can be hidden or crowded out. */

export const DOC_COMMANDS_ROWS_LISTED = 2_000;
export const DOC_COMMANDS_DOC_READ_LIMIT = 1_000;
export const DOC_COMMANDS_CODE_READ_LIMIT = 1_000;

export type DocCommandOutcome = 'disagrees' | 'agrees' | 'resolves' | 'document-only' | 'code-only' | 'unknown';

export type DocCommandUnknownReason =
  | 'code-not-fully-read'
  | 'docs-not-fully-read'
  | 'code-default-not-stated'
  | 'ambiguous-code-default'
  | CompareUnknownReason;

export interface DocCommandSideDoc {
  readonly document: string;
  readonly line: number;
  readonly written: CliWritten;
  readonly value: string | null;
  readonly valueType: ValueType | null;
  readonly quote: string;
  readonly quoteExcerpt: boolean;
}

export interface DocCommandSideCode {
  readonly language: CliLanguage;
  readonly path: string;
  readonly line: number;
  readonly blob: string;
  readonly value: string | null;
  readonly valueType: ValueType | null;
  readonly quote: string;
}

export interface DocCommandRow {
  readonly id: string;
  readonly kind: CliKind;
  readonly name: string;
  readonly outcome: DocCommandOutcome;
  readonly epistemic: 'observed' | 'unknown';
  readonly unknownReason: DocCommandUnknownReason | null;
  readonly doc: DocCommandSideDoc | null;
  readonly code: DocCommandSideCode | null;
}

export interface DocCommandCounts {
  readonly disagrees: number;
  readonly agrees: number;
  readonly resolves: number;
  readonly documentOnly: number;
  readonly codeOnly: number;
  readonly unknown: number;
}

export type DocCommandsAndFlags =
  | {
      readonly state: 'derived';
      readonly rule: { readonly rule: string; readonly ruleVersion: number };
      readonly docsComplete: boolean;
      readonly codeComplete: boolean;
      readonly codeFilesRead: number;
      readonly codeFilesUnknown: number;
      readonly unsupportedCodeFiles: number;
      readonly tableRowsNotChecked: number;
      readonly inlineCuesNotChecked: number;
      readonly valuesLeftOut: number;
      readonly counts: DocCommandCounts;
      readonly rows: readonly DocCommandRow[];
      readonly rowsNotListed: number;
    }
  | { readonly state: 'unknown'; readonly why: string };

export interface DocCommandDocumentReading {
  readonly document: string;
  readonly candidates: readonly DocCliCandidate[];
  readonly mentionedNames: readonly string[];
  readonly tableRowsNotChecked: number;
  readonly inlineCuesNotChecked: number;
}

export interface CodeCliItem extends RawCodeCli {
  readonly path: string;
  readonly blob: string;
}

export interface ReconcileDocCommandsInputs {
  readonly docReadings: readonly DocCommandDocumentReading[];
  readonly docsComplete: boolean;
  readonly codeItems: readonly CodeCliItem[];
  readonly codeFilesRead: number;
  readonly codeFilesUnknown: number;
  readonly codeSecretPathsLeftOut: number;
  readonly unsupportedCodeFiles: number;
  readonly screen: Pick<DossierScreen, 'screenBody'>;
}

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const CONTROL = /[\u0000-\u001f\u007f]/u;
const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

const OUTCOME_PRIORITY: Readonly<Record<DocCommandOutcome, number>> = {
  disagrees: 0,
  'code-only': 1,
  'document-only': 2,
  unknown: 3,
  agrees: 4,
  resolves: 5,
};

const codeSideOf = (item: CodeCliItem): DocCommandSideCode => ({
  language: item.language,
  path: item.path,
  line: item.line,
  blob: item.blob,
  value: item.value,
  valueType: item.valueType,
  quote: item.quote,
});

const docSideOf = (document: string, candidate: DocCliCandidate): DocCommandSideDoc => ({
  document,
  line: candidate.line,
  written: candidate.written,
  value: candidate.rawValue,
  valueType: candidate.valueType,
  quote: candidate.quote,
  quoteExcerpt: candidate.quoteExcerpt,
});

const itemKey = (kind: CliKind, name: string): string => `${kind}:${name}`;

/** Pure bidirectional reconciler between document CLI readings and code CLI harvest. */
export function reconcileDocCommandsAndFlags(inputs: ReconcileDocCommandsInputs): DocCommandsAndFlags {
  const { screen, docsComplete } = inputs;
  const refusedValue = (value: string): boolean =>
    value.length === 0 || value.length > MANIFEST_VALUE_LIMIT || CONTROL.test(value) || screen.screenBody(value) === 'secret-detector-match';

  let valuesLeftOut = 0;
  let codeFiltered = false;
  const keptCodeItems: CodeCliItem[] = [];
  const codeByKey = new Map<string, CodeCliItem[]>();
  const seenCodeSite = new Set<string>();

  const sortedCode = [...inputs.codeItems].sort((a, b) =>
    byCodeUnit(a.path, b.path) || a.line - b.line || byCodeUnit(a.kind, b.kind) || byCodeUnit(a.name, b.name));

  for (const item of sortedCode) {
    if (refusedValue(item.name) || refusedValue(item.quote) || (item.value !== null && refusedValue(item.value))) {
      valuesLeftOut++;
      codeFiltered = true;
      continue;
    }
    const siteKey = `${item.kind}:${item.name}:${item.path}:${item.line}`;
    if (seenCodeSite.has(siteKey)) continue;
    seenCodeSite.add(siteKey);
    keptCodeItems.push(item);
    const key = itemKey(item.kind, item.name);
    const list = codeByKey.get(key);
    if (list === undefined) codeByKey.set(key, [item]);
    else list.push(item);
  }

  const codeComplete = !codeFiltered
    && inputs.codeSecretPathsLeftOut === 0
    && inputs.codeFilesUnknown === 0
    && inputs.unsupportedCodeFiles === 0;

  const sortedReadings = [...inputs.docReadings].sort((a, b) => byCodeUnit(a.document, b.document));
  let tableRowsNotChecked = 0;
  let inlineCuesNotChecked = 0;
  const mentioned = new Set<string>();
  const pendingDocs: { readonly document: string; readonly candidate: DocCliCandidate }[] = [];

  for (const reading of sortedReadings) {
    tableRowsNotChecked += reading.tableRowsNotChecked;
    inlineCuesNotChecked += reading.inlineCuesNotChecked;
    for (const name of reading.mentionedNames) mentioned.add(name);
    for (const candidate of reading.candidates) {
      if (refusedValue(candidate.name) || refusedValue(candidate.quote) || (candidate.rawValue !== null && refusedValue(candidate.rawValue))) {
        valuesLeftOut++;
        continue;
      }
      mentioned.add(candidate.name);
      pendingDocs.push({ document: reading.document, candidate });
    }
  }

  const allRows: Omit<DocCommandRow, 'id'>[] = [];

  // Direction 1: documented commands and flags reconciled against observed code definitions.
  for (const { document, candidate } of pendingDocs) {
    const doc = docSideOf(document, candidate);
    const defs = codeByKey.get(itemKey(candidate.kind, candidate.name));
    if (defs === undefined || defs.length === 0) {
      if (codeComplete) {
        allRows.push({ kind: candidate.kind, name: candidate.name, outcome: 'document-only', epistemic: 'observed', unknownReason: null, doc, code: null });
      } else {
        allRows.push({ kind: candidate.kind, name: candidate.name, outcome: 'unknown', epistemic: 'unknown', unknownReason: 'code-not-fully-read', doc, code: null });
      }
      continue;
    }

    const first = defs[0]!;
    // When no default value is stated on the document side, existence in code yields `resolves` (never `agrees`).
    if (candidate.rawValue === null) {
      allRows.push({ kind: candidate.kind, name: candidate.name, outcome: 'resolves', epistemic: 'observed', unknownReason: null, doc, code: codeSideOf(first) });
      continue;
    }

    // Document stated a default value: check whether code defines a unique, comparable literal default.
    if (defs.length > 1) {
      const withDefaults = defs.filter((d) => d.value !== null || d.hasNonLiteralDefault);
      if (withDefaults.length === 0) {
        allRows.push({ kind: candidate.kind, name: candidate.name, outcome: 'unknown', epistemic: 'unknown', unknownReason: 'code-default-not-stated', doc, code: codeSideOf(first) });
        continue;
      }
      const primary = withDefaults[0]!;
      const consistent = primary.value !== null && primary.valueType !== null && withDefaults.slice(1).every((other) =>
        compareDefaultValues({ value: primary.value!, valueType: primary.valueType }, { value: other.value, valueType: other.valueType }).outcome === 'agrees');
      if (!consistent) {
        allRows.push({ kind: candidate.kind, name: candidate.name, outcome: 'unknown', epistemic: 'unknown', unknownReason: 'ambiguous-code-default', doc, code: codeSideOf(primary) });
        continue;
      }
      const cmp = compareDefaultValues(
        { value: candidate.rawValue, valueType: candidate.valueType },
        { value: primary.value, valueType: primary.valueType },
      );
      if (cmp.outcome === 'unknown') {
        allRows.push({ kind: candidate.kind, name: candidate.name, outcome: 'unknown', epistemic: 'unknown', unknownReason: cmp.reason, doc, code: codeSideOf(primary) });
      } else {
        allRows.push({ kind: candidate.kind, name: candidate.name, outcome: cmp.outcome, epistemic: 'observed', unknownReason: null, doc, code: codeSideOf(primary) });
      }
      continue;
    }

    if (first.value === null && !first.hasNonLiteralDefault) {
      allRows.push({ kind: candidate.kind, name: candidate.name, outcome: 'unknown', epistemic: 'unknown', unknownReason: 'code-default-not-stated', doc, code: codeSideOf(first) });
      continue;
    }
    const cmp = compareDefaultValues(
      { value: candidate.rawValue, valueType: candidate.valueType },
      { value: first.value, valueType: first.valueType },
    );
    if (cmp.outcome === 'unknown') {
      allRows.push({ kind: candidate.kind, name: candidate.name, outcome: 'unknown', epistemic: 'unknown', unknownReason: cmp.reason, doc, code: codeSideOf(first) });
    } else {
      allRows.push({ kind: candidate.kind, name: candidate.name, outcome: cmp.outcome, epistemic: 'observed', unknownReason: null, doc, code: codeSideOf(first) });
    }
  }

  // Direction 2: observed code commands and flags absent from every admitted Markdown document (`code-only`, or Unknown when docs unread).
  for (const item of keptCodeItems) {
    if (mentioned.has(item.name)) continue;
    const code = codeSideOf(item);
    if (docsComplete) {
      allRows.push({ kind: item.kind, name: item.name, outcome: 'code-only', epistemic: 'observed', unknownReason: null, doc: null, code });
    } else {
      allRows.push({ kind: item.kind, name: item.name, outcome: 'unknown', epistemic: 'unknown', unknownReason: 'docs-not-fully-read', doc: null, code });
    }
  }

  allRows.sort((a, b) =>
    OUTCOME_PRIORITY[a.outcome] - OUTCOME_PRIORITY[b.outcome]
    || byCodeUnit(a.kind, b.kind)
    || byCodeUnit(a.name, b.name)
    || byCodeUnit(a.doc?.document ?? '', b.doc?.document ?? '')
    || (a.doc?.line ?? 0) - (b.doc?.line ?? 0)
    || byCodeUnit(a.code?.path ?? '', b.code?.path ?? '')
    || (a.code?.line ?? 0) - (b.code?.line ?? 0));

  const counts: DocCommandCounts = {
    disagrees: allRows.filter((r) => r.outcome === 'disagrees').length,
    agrees: allRows.filter((r) => r.outcome === 'agrees').length,
    resolves: allRows.filter((r) => r.outcome === 'resolves').length,
    documentOnly: allRows.filter((r) => r.outcome === 'document-only').length,
    codeOnly: allRows.filter((r) => r.outcome === 'code-only').length,
    unknown: allRows.filter((r) => r.outcome === 'unknown').length,
  };
  const listed: DocCommandRow[] = allRows.slice(0, DOC_COMMANDS_ROWS_LISTED).map((row, index) => ({
    id: `_doccmd-${index + 1}`,
    ...row,
  }));

  return {
    state: 'derived',
    rule: { rule: DOC_COMMAND_FLAG.id, ruleVersion: DOC_COMMAND_FLAG.version },
    docsComplete,
    codeComplete,
    codeFilesRead: inputs.codeFilesRead,
    codeFilesUnknown: inputs.codeFilesUnknown,
    unsupportedCodeFiles: inputs.unsupportedCodeFiles,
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

/** Independently reachable driver (A-384): reads admitted Markdown docs and supported code files under SEC-5 screening and reconciles
 * CLI commands and flags in both directions. */
export async function deriveDocCommandsAndFlags(inputs: ManifestInputs): Promise<DocCommandsAndFlags> {
  const { screen } = inputs;
  const isSecretPath = secretPathOf(screen);
  const blobs = [...inputs.entries].filter((entry) => BLOB_MODES.has(entry.mode)).sort((a, b) => byCodeUnit(a.path, b.path));

  const dispose = (candidates: readonly Pick<TreeEntry, 'path' | 'mode' | 'id'>[], limit: number) => {
    let secretPathsLeftOut = 0, unknownCount = 0, readable = 0;
    const toRead: Pick<TreeEntry, 'path' | 'mode' | 'id'>[] = [];
    for (const entry of candidates) {
      const { path, mode } = entry;
      if (secretOrUnder(path.split('/'), isSecretPath)) { secretPathsLeftOut++; continue; }
      if (vendoredOrGeneratedPath(path)) continue;
      if (path.length > MANIFEST_PATH_LIMIT || CONTROL.test(path)) { unknownCount++; continue; }
      if (mode === '120000') { unknownCount++; continue; }
      const excluded = screen.screenPath(path);
      if (excluded === 'denied-path' || excluded === 'unknown-extraction-class') { unknownCount++; continue; }
      if (excluded !== undefined) throw new Error(`doc commands: the path screen gave ${excluded} for a path the secret test passed`);
      if (unconsentedClass(screen.contentClass(path), inputs.consented) !== undefined) { unknownCount++; continue; }
      if (readable >= limit) { unknownCount++; continue; }
      readable++;
      toRead.push(entry);
    }
    return { secretPathsLeftOut, unknownCount, toRead };
  };

  const readScreened = async (entry: Pick<TreeEntry, 'path' | 'mode' | 'id'>): Promise<{ readonly ok: true; readonly text: string; readonly blob: string } | { readonly ok: false }> => {
    let blob: VerifiedBlob;
    try {
      blob = await inputs.read(entry.path);
    } catch (cause) {
      if (!(cause instanceof GitObjectReadRefusal)) throw cause;
      return { ok: false };
    }
    if (blob.bytes.byteLength > MANIFEST_BLOB_LIMIT) return { ok: false };
    let text: string;
    try { text = STRICT_UTF8.decode(blob.bytes); } catch { return { ok: false }; }
    const screened = screen.screenTargetBody(text, entry.path);
    if (screened.kind !== 'admitted') return { ok: false };
    return { ok: true, text, blob: blob.id };
  };

  // Documents.
  const docCandidates = blobs.filter((entry) => isDocument(entry.path));
  const docDisp = dispose(docCandidates, DOC_COMMANDS_DOC_READ_LIMIT);
  let docUnknown = docDisp.unknownCount;
  const docReadings: DocCommandDocumentReading[] = [];
  for (const entry of docDisp.toRead) {
    const body = await readScreened(entry);
    if (!body.ok) { docUnknown++; continue; }
    const rec = recognizeDocCommandsAndFlags(body.text);
    if (!rec.ok) { docUnknown++; continue; }
    docReadings.push({
      document: entry.path,
      candidates: rec.candidates,
      mentionedNames: rec.mentionedNames,
      tableRowsNotChecked: rec.tableRowsNotChecked,
      inlineCuesNotChecked: rec.inlineCuesNotChecked,
    });
  }

  // Code files (supported CLI languages) + count any non-vendored unsupported programming-language files (VIS-2).
  let unsupportedCodeFiles = 0;
  let extraSecretCodePaths = 0;
  const codeCandidates: Pick<TreeEntry, 'path' | 'mode' | 'id'>[] = [];
  for (const entry of blobs) {
    if (cliLanguageOf(entry.path) !== undefined) {
      codeCandidates.push(entry);
    } else if (!vendoredOrGeneratedPath(entry.path) && unsupportedCliLanguageOf(entry.path) !== undefined) {
      if (secretOrUnder(entry.path.split('/'), isSecretPath)) extraSecretCodePaths++;
      else unsupportedCodeFiles++;
    }
  }
  const codeDisp = dispose(codeCandidates, DOC_COMMANDS_CODE_READ_LIMIT);
  let codeUnknown = codeDisp.unknownCount;
  let codeFilesRead = 0;
  const codeItems: CodeCliItem[] = [];
  for (const entry of codeDisp.toRead) {
    const lang = cliLanguageOf(entry.path)!;
    const body = await readScreened(entry);
    if (!body.ok) { codeUnknown++; continue; }
    const rec = recognizeCodeCommandsAndFlags(body.text, lang);
    if (!rec.ok) { codeUnknown++; continue; }
    codeFilesRead++;
    for (const item of rec.items) codeItems.push({ ...item, path: entry.path, blob: body.blob });
  }

  return reconcileDocCommandsAndFlags({
    docReadings,
    docsComplete: docDisp.secretPathsLeftOut === 0 && docUnknown === 0,
    codeItems,
    codeFilesRead,
    codeFilesUnknown: codeUnknown,
    codeSecretPathsLeftOut: codeDisp.secretPathsLeftOut + extraSecretCodePaths,
    unsupportedCodeFiles,
    screen,
  });
}
