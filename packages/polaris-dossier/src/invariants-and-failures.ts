import { unconsentedClass } from './class-gate.js';
import { CENSUS_LISTED_LIMIT, shownPath } from './census.js';
import { secretOrUnder, vendoredOrGeneratedPath } from './derive.js';
import { ASSERTION_CALL, FAILURE_STRING, TOP_LEVEL_UNIT } from './derive-rules.js';
import { BLOB_MODES, GitObjectReadRefusal, type TreeEntry, type VerifiedBlob } from './git-object-reader.js';
import {
  envelopeLanguageOf, recognizeAssertions, recognizeFailureStrings, unsupportedCodeLanguageOf,
  type AssertionMatchRule, type EnvelopeLanguage, type FailureKind,
} from './invariants-and-failures-recognize.js';
import { MANIFEST_BLOB_LIMIT, MANIFEST_PATH_LIMIT, MANIFEST_VALUE_LIMIT, type ManifestInputs } from './manifest-facts.js';
import { secretPathOf } from './screen.js';

export {
  ENVELOPE_PATTERNS, envelopeLanguageOf, recognizeAssertions, recognizeFailureStrings, unsupportedCodeLanguageOf,
  type AssertionMatchRule, type EnvelopeLanguage, type FailureKind, type RawAssertion, type RawFailureString,
  type RecognizedAssertions, type RecognizedFailureStrings,
} from './invariants-and-failures-recognize.js';

/** Assertions and failure strings (syzygy-5dhm.117, R23 S2):
 *  - Every assertion call or statement recognizer `assertion-call` v1 reads in admitted source files of the pinned tree.
 *  - Every failure-string literal and error-code enum member recognizer `failure-string` v1 reads in admitted source files.
 * Both are grouped per unit by rule `top-level-unit` v1, each row carrying its verified line (`quote`), path, line, unit and blob id.
 *
 * Dispositions follow `limits.ts` and `rough-edges.ts` in the exact same order (SEC-5 fail-closed):
 *  1. Secret path or directory prefix -> counted in `secretPathsLeftOut`, named nowhere and never read.
 *  2. Vendored or generated path -> counted in `setApart`, named nowhere and never read.
 *  3. Recognized programming language with no closed call-name list -> counted in `unsupportedLanguages` as Unknown (`no-language-call-list`), never read.
 *  4. Non-citable path, symlink, excluded path, unconsented class, over-read-limit -> named Unknown file, never read.
 *  5. Remaining supported candidates -> read in batches of `INVARIANTS_AND_FAILURES_READ_BATCH` through a `MANIFEST_BLOB_LIMIT`-bound reader
 *     (falling back to one-by-one on `GitObjectReadRefusal`), decoded strictly as UTF-8, screened whole by `screenTargetBody`, and every
 *     emitted `quote`, `call` and `message` verified against the unchanged secret detectors and value bounds. */

export const INVARIANTS_AND_FAILURES_FORMAT = 'polaris-dossier-invariants-and-failures/1';
/** How many source files the recognizers read, and how many file entries are listed. */
export const INVARIANTS_AND_FAILURES_READ_LIMIT = 1_000;
/** How many assertion rows, and how many failure-string rows, the member lists. */
export const INVARIANTS_AND_FAILURES_LISTED = 2_000;
/** How many paths one reader call reads. */
export const INVARIANTS_AND_FAILURES_READ_BATCH = 64;

export type InvariantsAndFailuresUnknownReason =
  | 'path-not-citable' | 'symbolic-link' | 'denied-path' | 'unknown-extraction-class' | 'class-not-consented' | 'over-read-limit'
  | 'object-read-refused' | 'not-utf8-text' | 'too-large' | 'secret-detector-match' | 'active-content' | 'redacted-body' | 'unparsed';

export type HarvestCoverageStatus = 'observed' | 'none-found' | 'unknown';

export interface InvariantsAndFailuresFileEntry {
  readonly path: string;
  readonly language: EnvelopeLanguage;
  readonly epistemic: 'observed' | 'unknown';
  readonly unknownReason: InvariantsAndFailuresUnknownReason | null;
  readonly parseFault: 'unterminated' | null;
  readonly assertions: number | null;
  readonly failureStrings: number | null;
  readonly valuesLeftOut: number | null;
}

export interface UnsupportedLanguageEntry {
  readonly language: string;
  readonly files: number;
  readonly epistemic: 'unknown';
  readonly unknownReason: 'no-language-call-list';
}

export interface AssertionRow {
  readonly id: string;
  readonly language: EnvelopeLanguage;
  readonly call: string;
  readonly matchRule: AssertionMatchRule;
  readonly path: string;
  readonly line: number;
  readonly unit: string | null;
  readonly blob: string;
  readonly quote: string;
  readonly epistemic: 'observed';
}

export interface FailureStringRow {
  readonly id: string;
  readonly language: EnvelopeLanguage;
  readonly kind: FailureKind;
  readonly call: string;
  readonly message: string;
  readonly path: string;
  readonly line: number;
  readonly unit: string | null;
  readonly blob: string;
  readonly quote: string;
  readonly epistemic: 'observed';
}

export interface InvariantsAndFailuresUnit {
  readonly unit: string | null;
  readonly files: number;
  readonly assertions: number;
  readonly failureStrings: number;
  readonly byFailureKind: Readonly<Record<FailureKind, number>>;
}

export interface InvariantsAndFailuresRecognizer {
  readonly assertionRule: { readonly rule: string; readonly ruleVersion: number };
  readonly failureRule: { readonly rule: string; readonly ruleVersion: number };
  readonly candidates: number;
  readonly secretPathsLeftOut: number;
  readonly setApart: number;
  readonly observed: number;
  readonly unknown: number;
  readonly valuesLeftOut: number;
  readonly assertions: number;
  readonly failureStrings: number;
  readonly harvestStatus: {
    readonly assertions: HarvestCoverageStatus;
    readonly failureStrings: HarvestCoverageStatus;
  };
  readonly unsupportedLanguages: readonly UnsupportedLanguageEntry[];
  readonly files: readonly InvariantsAndFailuresFileEntry[];
  readonly filesNotListed: number;
}

export type InvariantsAndFailures =
  | {
      readonly format: typeof INVARIANTS_AND_FAILURES_FORMAT;
      readonly state: 'derived';
      readonly screeningPolicy: { readonly policyId: string; readonly policyVersion: string; readonly sha256: string };
      readonly unitRule: { readonly rule: string; readonly ruleVersion: number };
      readonly recognizer: InvariantsAndFailuresRecognizer;
      readonly units: readonly InvariantsAndFailuresUnit[];
      readonly unitsNotListed: number;
      readonly assertions: readonly AssertionRow[];
      readonly assertionsNotListed: number;
      readonly failureStrings: readonly FailureStringRow[];
      readonly failureStringsNotListed: number;
    }
  | { readonly format: typeof INVARIANTS_AND_FAILURES_FORMAT; readonly state: 'unknown'; readonly why: string };

export interface InvariantsAndFailuresInputs extends Omit<ManifestInputs, 'read'> {
  /** Read blobs at the pinned revision in one call of the pinned reader whose object bound is `MANIFEST_BLOB_LIMIT`, in the order given;
   * a refusal of any path refuses the call. */
  readonly readMany: (paths: readonly string[]) => Promise<readonly VerifiedBlob[]>;
}

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const CONTROL = /[\u0000-\u001f\u007f]/u;
const LONE_SURROGATE = /[\ud800-\udfff]/u;
const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

type Entry = Pick<TreeEntry, 'path' | 'mode' | 'id'>;
interface PendingAssertion { readonly row: Omit<AssertionRow, 'id' | 'unit'>; readonly order: number }
interface PendingFailure { readonly row: Omit<FailureStringRow, 'id' | 'unit'>; readonly order: number }
interface Outcome {
  readonly entry: InvariantsAndFailuresFileEntry;
  readonly read: boolean;
  readonly assertions: readonly PendingAssertion[];
  readonly failures: readonly PendingFailure[];
}

const unknownFile = (
  path: string, language: EnvelopeLanguage, reason: InvariantsAndFailuresUnknownReason, read: boolean, parseFault: 'unterminated' | null = null,
): Outcome => ({
  entry: {
    path: reason === 'path-not-citable' ? shownPath(path) : path, language, epistemic: 'unknown', unknownReason: reason,
    parseFault, assertions: null, failureStrings: null, valuesLeftOut: null,
  },
  read, assertions: [], failures: [],
});

/** Rule `top-level-unit`'s unit for a path: its first segment, or null at the root. */
const unitOf = (path: string): string | null => { const slash = path.indexOf('/'); return slash < 0 ? null : path.slice(0, slash); };

/** Three-state coverage status for one harvest kind: Observed when >= 1 verified row exists, None-found only when >= 1 supported file was
 * read with zero unread/unknown/secret/unsupported gaps, and Unknown otherwise (VIS-2). */
function coverageStatusOf(count: number, observedFiles: number, hasGaps: boolean): HarvestCoverageStatus {
  if (count > 0) return 'observed';
  return observedFiles > 0 && !hasGaps ? 'none-found' : 'unknown';
}

export async function deriveInvariantsAndFailures(inputs: InvariantsAndFailuresInputs): Promise<InvariantsAndFailures> {
  const { screen } = inputs;
  const isSecretPath = secretPathOf(screen);
  const refusedValue = (value: string): boolean =>
    value.length === 0 || value.length > MANIFEST_VALUE_LIMIT || CONTROL.test(value) || LONE_SURROGATE.test(value) || screen.screenBody(value) === 'secret-detector-match';
  const blobs = [...inputs.entries].filter((entry) => BLOB_MODES.has(entry.mode)).sort((a, b) => byCodeUnit(a.path, b.path));

  let secretPathsLeftOut = 0, setApart = 0, readable = 0, candidates = 0;
  const unsupportedCounts = new Map<string, number>();
  const outcomes: Outcome[] = [];
  const toRead: { entry: Entry; language: EnvelopeLanguage }[] = [];

  for (const entry of blobs) {
    const { path, mode } = entry;
    const supported = envelopeLanguageOf(path);
    const unsupported = supported === undefined ? unsupportedCodeLanguageOf(path) : undefined;
    if (supported === undefined && unsupported === undefined) continue;
    candidates++;
    // Secret paths and vendored/generated paths are disposed BEFORE branching on unsupported languages so no secret path leaks anywhere.
    if (secretOrUnder(path.split('/'), isSecretPath)) { secretPathsLeftOut++; continue; }
    if (vendoredOrGeneratedPath(path)) { setApart++; continue; }
    if (unsupported !== undefined) {
      unsupportedCounts.set(unsupported, (unsupportedCounts.get(unsupported) ?? 0) + 1);
      continue;
    }
    const language = supported!;
    if (path.length > MANIFEST_PATH_LIMIT || CONTROL.test(path)) { outcomes.push(unknownFile(path, language, 'path-not-citable', false)); continue; }
    if (mode === '120000') { outcomes.push(unknownFile(path, language, 'symbolic-link', false)); continue; }
    const excluded = screen.screenPath(path);
    if (excluded === 'denied-path' || excluded === 'unknown-extraction-class') { outcomes.push(unknownFile(path, language, excluded, false)); continue; }
    if (excluded !== undefined) throw new Error(`invariants-and-failures: the path screen gave ${excluded} for a path the secret test passed`);
    if (unconsentedClass(screen.contentClass(path), inputs.consented) !== undefined) { outcomes.push(unknownFile(path, language, 'class-not-consented', false)); continue; }
    if (readable >= INVARIANTS_AND_FAILURES_READ_LIMIT) { outcomes.push(unknownFile(path, language, 'over-read-limit', false)); continue; }
    readable++;
    toRead.push({ entry, language });
  }

  for (let start = 0; start < toRead.length; start += INVARIANTS_AND_FAILURES_READ_BATCH) {
    const batch = toRead.slice(start, start + INVARIANTS_AND_FAILURES_READ_BATCH);
    const read = await readBatch(batch.map((item) => item.entry), inputs);
    batch.forEach((item, k) => outcomes.push(examine(item.entry, item.language, read[k]!, inputs, refusedValue)));
  }

  const files = [...outcomes.filter((o) => o.read), ...outcomes.filter((o) => !o.read)].map((o) => o.entry);
  const pendingAssertions: PendingAssertion[] = [];
  const pendingFailures: PendingFailure[] = [];
  const unitFiles = new Map<string | null, number>();
  let observed = 0, unknown = 0, valuesLeftOut = 0;
  for (const outcome of outcomes) {
    if (outcome.entry.epistemic === 'observed') {
      observed++;
      const unit = unitOf(outcome.entry.path);
      unitFiles.set(unit, (unitFiles.get(unit) ?? 0) + 1);
    } else unknown++;
    valuesLeftOut += outcome.entry.valuesLeftOut ?? 0;
    for (const row of outcome.assertions) pendingAssertions.push(row);
    for (const row of outcome.failures) pendingFailures.push(row);
  }

  pendingAssertions.sort((a, b) => byCodeUnit(a.row.path, b.row.path) || a.row.line - b.row.line || a.order - b.order);
  pendingFailures.sort((a, b) => byCodeUnit(a.row.path, b.row.path) || a.row.line - b.row.line || a.order - b.order);

  const listedAssertions: AssertionRow[] = pendingAssertions.slice(0, INVARIANTS_AND_FAILURES_LISTED).map((p, index) => ({
    id: `_assertion-${index + 1}`, ...p.row, unit: unitOf(p.row.path),
  }));
  const listedFailures: FailureStringRow[] = pendingFailures.slice(0, INVARIANTS_AND_FAILURES_LISTED).map((p, index) => ({
    id: `_failure-${index + 1}`, ...p.row, unit: unitOf(p.row.path),
  }));

  const unsupportedLanguages: UnsupportedLanguageEntry[] = [...unsupportedCounts.entries()]
    .sort(([a], [b]) => byCodeUnit(a, b))
    .map(([language, count]) => ({ language, files: count, epistemic: 'unknown', unknownReason: 'no-language-call-list' }));

  const hasGaps = unknown > 0 || secretPathsLeftOut > 0 || unsupportedLanguages.length > 0 || valuesLeftOut > 0;
  const units = unitsOf(pendingAssertions, pendingFailures, unitFiles);

  return {
    format: INVARIANTS_AND_FAILURES_FORMAT, state: 'derived',
    screeningPolicy: { policyId: screen.policyId, policyVersion: screen.policyVersion, sha256: screen.policySha256 },
    unitRule: { rule: TOP_LEVEL_UNIT.id, ruleVersion: TOP_LEVEL_UNIT.version },
    recognizer: {
      assertionRule: { rule: ASSERTION_CALL.id, ruleVersion: ASSERTION_CALL.version },
      failureRule: { rule: FAILURE_STRING.id, ruleVersion: FAILURE_STRING.version },
      candidates, secretPathsLeftOut, setApart, observed, unknown, valuesLeftOut,
      assertions: pendingAssertions.length,
      failureStrings: pendingFailures.length,
      harvestStatus: {
        assertions: coverageStatusOf(pendingAssertions.length, observed, hasGaps),
        failureStrings: coverageStatusOf(pendingFailures.length, observed, hasGaps),
      },
      unsupportedLanguages,
      files: files.slice(0, INVARIANTS_AND_FAILURES_READ_LIMIT),
      filesNotListed: Math.max(0, files.length - INVARIANTS_AND_FAILURES_READ_LIMIT),
    },
    units: units.slice(0, CENSUS_LISTED_LIMIT),
    unitsNotListed: Math.max(0, units.length - CENSUS_LISTED_LIMIT),
    assertions: listedAssertions,
    assertionsNotListed: pendingAssertions.length - listedAssertions.length,
    failureStrings: listedFailures,
    failureStringsNotListed: pendingFailures.length - listedFailures.length,
  };
}

/** One row per unit with a supported file read: the root first, then each top-level directory in code-unit order; every row is counted,
 * listed or not. */
function unitsOf(
  pendingAssertions: readonly PendingAssertion[], pendingFailures: readonly PendingFailure[], unitFiles: ReadonlyMap<string | null, number>,
): InvariantsAndFailuresUnit[] {
  const rows = new Map<string | null, { assertions: number; failureStrings: number; byFailureKind: Record<FailureKind, number> }>();
  for (const unit of unitFiles.keys()) {
    rows.set(unit, { assertions: 0, failureStrings: 0, byFailureKind: { error: 0, panic: 0, log: 0, 'error-enum': 0 } });
  }
  for (const { row } of pendingAssertions) rows.get(unitOf(row.path))!.assertions++;
  for (const { row } of pendingFailures) {
    const unitRow = rows.get(unitOf(row.path))!;
    unitRow.failureStrings++;
    unitRow.byFailureKind[row.kind]++;
  }
  return [...rows].sort(([a], [b]) => (a === null ? -1 : b === null ? 1 : byCodeUnit(a, b)))
    .map(([unit, row]) => ({ unit, files: unitFiles.get(unit)!, ...row }));
}

/** Each path's blob or its refusal: the batch in one call, and where that call is refused, each path in a call of its own. */
async function readBatch(entries: readonly Entry[], inputs: InvariantsAndFailuresInputs): Promise<readonly (VerifiedBlob | GitObjectReadRefusal)[]> {
  try {
    return await inputs.readMany(entries.map((entry) => entry.path));
  } catch (cause) {
    if (!(cause instanceof GitObjectReadRefusal)) throw cause;
  }
  const out: (VerifiedBlob | GitObjectReadRefusal)[] = [];
  for (const entry of entries) {
    try {
      out.push((await inputs.readMany([entry.path]))[0]!);
    } catch (cause) {
      if (!(cause instanceof GitObjectReadRefusal)) throw cause;
      out.push(cause);
    }
  }
  return out;
}

function examine(
  { path, id }: Entry, language: EnvelopeLanguage, read: VerifiedBlob | GitObjectReadRefusal,
  inputs: InvariantsAndFailuresInputs, refusedValue: (value: string) => boolean,
): Outcome {
  if (read instanceof GitObjectReadRefusal) return unknownFile(path, language, read.overBound && read.objectId === id ? 'too-large' : 'object-read-refused', true);
  if (read.bytes.byteLength > MANIFEST_BLOB_LIMIT) return unknownFile(path, language, 'too-large', true);
  let text: string;
  try { text = STRICT_UTF8.decode(read.bytes); } catch { return unknownFile(path, language, 'not-utf8-text', true); }
  const screened = inputs.screen.screenTargetBody(text, path);
  if (screened.kind === 'excluded') {
    if (screened.outcome !== 'secret-detector-match' && screened.outcome !== 'active-content') {
      throw new Error(`invariants-and-failures: the body screen gave ${screened.outcome}`);
    }
    return unknownFile(path, language, screened.outcome, true);
  }
  if (screened.kind === 'redacted') return unknownFile(path, language, 'redacted-body', true);

  const recognizedAssertions = recognizeAssertions(text, language);
  if (!recognizedAssertions.ok) return unknownFile(path, language, 'unparsed', true, recognizedAssertions.parseFault);
  const recognizedFailures = recognizeFailureStrings(text, language);
  if (!recognizedFailures.ok) return unknownFile(path, language, 'unparsed', true, recognizedFailures.parseFault);

  const keptAssertions: PendingAssertion[] = [];
  const keptFailures: PendingFailure[] = [];
  let leftOut = 0;

  recognizedAssertions.assertions.forEach((found, order) => {
    if (refusedValue(found.quote) || refusedValue(found.call)) { leftOut++; return; }
    keptAssertions.push({
      row: { language, call: found.call, matchRule: found.matchRule, path, line: found.line, blob: read.id, quote: found.quote, epistemic: 'observed' },
      order,
    });
  });

  recognizedFailures.failures.forEach((found, order) => {
    if (refusedValue(found.quote) || refusedValue(found.message) || refusedValue(found.call)) { leftOut++; return; }
    keptFailures.push({
      row: { language, kind: found.kind, call: found.call, message: found.message, path, line: found.line, blob: read.id, quote: found.quote, epistemic: 'observed' },
      order,
    });
  });

  return {
    entry: {
      path, language, epistemic: 'observed', unknownReason: null, parseFault: null,
      assertions: keptAssertions.length, failureStrings: keptFailures.length, valuesLeftOut: leftOut,
    },
    read: true,
    assertions: keptAssertions,
    failures: keptFailures,
  };
}

/** The member when the pinned tree cannot be listed: Unknown, with the reader's refusal reason, and no file or row. */
export const invariantsAndFailuresUnknown = (reason: string): InvariantsAndFailures => ({
  format: INVARIANTS_AND_FAILURES_FORMAT, state: 'unknown', why: `the pinned tree could not be listed (${reason})`,
});
