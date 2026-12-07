import { unconsentedClass } from './class-gate.js';
import { shownPath } from './census.js';
import { changelogFormOf, recognizeChangelog, recognizeChangelogRationales, type ChangelogForm, type RawRationaleLine } from './changelog-recognize.js';
import { secretOrUnder, vendoredOrGeneratedPath } from './derive.js';
import { CHANGELOG_HEADING } from './derive-rules.js';
import { BLOB_MODES, GitObjectReadRefusal, type TreeEntry, type VerifiedBlob } from './git-object-reader.js';
import { MANIFEST_BLOB_LIMIT, MANIFEST_PATH_LIMIT, MANIFEST_VALUE_LIMIT, type ManifestInputs } from './manifest-facts.js';
import { secretPathOf } from './screen.js';

/** The changelog timeline (REQ-polaris-generation-034 version 2.61, syzygy-5dhm.47): every version heading recognizer `changelog-heading`
 * v1 reads in the admitted changelog and release-notes files of the pinned tree, each a row whose heading line is quoted from the blob
 * read, one timeline per file in the file's own order. A row is Observed: the blob at that path holds that heading. It never says that a
 * version was released, or released on the date it writes: no tag, commit or registry is read.
 *
 * Each candidate takes the rough-edge markers' disposition, in the same order: a path a secret detector matches, or any of whose
 * directory prefixes it matches, is counted in `secretPathsLeftOut` and named nowhere; a vendored or generated path is counted in `setApart`
 * and named nowhere; every other candidate is a named file, Unknown and never read where its path is not citable, it is a symbolic link,
 * the screen's path outcome excludes it, the class gate withholds its class, or it is past `CHANGELOG_READ_LIMIT`. Each remaining file is
 * read alone, through the reader bound at 1 MiB, then screened whole (`screenTargetBody`); only a body the screen admits whole is read for
 * headings, and each quoted heading passes the manifest value checks or its entry is left out and counted. A file read whole that writes
 * no version heading is Unknown `no-version-heading`, never an empty timeline. */

export const CHANGELOG_TIMELINE_FORMAT = 'polaris-dossier-changelog-timeline/1';
/** How many files the recognizer reads, and how many file entries it lists. */
export const CHANGELOG_READ_LIMIT = 200;
/** How many entries the member lists, across every timeline. */
export const CHANGELOG_LISTED = 2_000;
/** How many dated rationale cards the member lists, across every timeline (version 2.110, syzygy-5dhm.48). */
export const CHANGELOG_RATIONALE_LISTED = 200;

export type ChangelogUnknownReason =
  | 'path-not-citable' | 'symbolic-link' | 'denied-path' | 'unknown-extraction-class' | 'class-not-consented' | 'over-read-limit'
  | 'object-read-refused' | 'not-utf8-text' | 'too-large' | 'secret-detector-match' | 'active-content' | 'redacted-body' | 'no-version-heading';

export interface ChangelogFileEntry {
  readonly path: string;
  readonly form: ChangelogForm;
  readonly epistemic: 'observed' | 'unknown';
  readonly unknownReason: ChangelogUnknownReason | null;
  readonly entries: number | null;
  readonly valuesLeftOut: number | null;
}
export interface ChangelogRecognizer {
  readonly rule: string;
  readonly ruleVersion: number;
  readonly label: 'observed';
  readonly candidates: number;
  readonly secretPathsLeftOut: number;
  readonly setApart: number;
  readonly observed: number;
  readonly unknown: number;
  readonly valuesLeftOut: number;
  readonly entries: number;
  readonly files: readonly ChangelogFileEntry[];
  readonly filesNotListed: number;
}
export interface ChangelogEntry {
  readonly id: string;
  readonly version: string;
  readonly writtenDate: string | null;
  readonly date: string | null;
  readonly line: number;
  readonly quote: string;
  readonly epistemic: 'observed';
}
export interface ChangelogTimelineFile {
  readonly path: string;
  readonly form: ChangelogForm;
  /** The object id of the blob the headings were read from. */
  readonly blob: string;
  /** Every entry the file gives, listed or not; of them, those whose date is a calendar date; the least and greatest such date. */
  readonly entries: number;
  readonly dated: number;
  readonly earliest: string | null;
  readonly latest: string | null;
  readonly listed: readonly ChangelogEntry[];
  readonly entriesNotListed: number;
  /** Version headings of this file the value checks refused, so in no timeline. */
  readonly valuesLeftOut: number;
}
export interface ChangelogRationaleCard {
  readonly id: string;
  readonly releaseId: string;
  readonly version: string;
  readonly date: string;
  readonly path: string;
  readonly line: number;
  readonly blob: string;
  readonly quote: string;
  readonly epistemic: 'observed';
}
export type ChangelogTimeline =
  | {
      readonly format: typeof CHANGELOG_TIMELINE_FORMAT;
      readonly state: 'derived';
      readonly screeningPolicy: { readonly policyId: string; readonly policyVersion: string; readonly sha256: string };
      readonly recognizer: ChangelogRecognizer;
      readonly timelines: readonly ChangelogTimelineFile[];
      readonly rationaleCards?: readonly ChangelogRationaleCard[];
      readonly rationaleCardsNotListed?: number;
      /** Rationale lines under admitted listed dated headings refused by the value/SEC-5 checks; separate from `valuesLeftOut` (headings). */
      readonly rationaleValuesLeftOut?: number;
    }
  | { readonly format: typeof CHANGELOG_TIMELINE_FORMAT; readonly state: 'unknown'; readonly why: string };

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const CONTROL = /[\u0000-\u001f\u007f]/u;
const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

type Kept = Omit<ChangelogEntry, 'id' | 'epistemic'>;
interface Outcome { readonly entry: ChangelogFileEntry; readonly read: boolean; readonly blob: string | null; readonly kept: readonly Kept[]; readonly rationales: readonly RawRationaleLine[] }

const unknownFile = (path: string, form: ChangelogForm, reason: ChangelogUnknownReason, read: boolean): Outcome => ({
  entry: { path: reason === 'path-not-citable' ? shownPath(path) : path, form, epistemic: 'unknown', unknownReason: reason, entries: null, valuesLeftOut: null },
  read, blob: null, kept: [], rationales: [],
});

export async function deriveChangelogTimeline(inputs: ManifestInputs): Promise<ChangelogTimeline> {
  const { screen } = inputs;
  const isSecretPath = secretPathOf(screen);
  const refusedValue = (value: string): boolean => value.length === 0 || value.length > MANIFEST_VALUE_LIMIT || CONTROL.test(value) || screen.screenBody(value) === 'secret-detector-match';
  const blobs = [...inputs.entries].filter((entry) => BLOB_MODES.has(entry.mode)).sort((a, b) => byCodeUnit(a.path, b.path));

  let secretPathsLeftOut = 0, setApart = 0, readable = 0;
  const outcomes: Outcome[] = [];
  const candidates = blobs.flatMap((entry) => { const form = changelogFormOf(entry.path); return form === undefined ? [] : [{ entry, form }]; });
  const toRead: { entry: (typeof blobs)[number]; form: ChangelogForm }[] = [];
  for (const candidate of candidates) {
    const { path, mode } = candidate.entry;
    const { form } = candidate;
    if (secretOrUnder(path.split('/'), isSecretPath)) { secretPathsLeftOut++; continue; }
    if (vendoredOrGeneratedPath(path)) { setApart++; continue; }
    if (path.length > MANIFEST_PATH_LIMIT || CONTROL.test(path)) { outcomes.push(unknownFile(path, form, 'path-not-citable', false)); continue; }
    if (mode === '120000') { outcomes.push(unknownFile(path, form, 'symbolic-link', false)); continue; }
    const excluded = screen.screenPath(path);
    if (excluded === 'denied-path' || excluded === 'unknown-extraction-class') { outcomes.push(unknownFile(path, form, excluded, false)); continue; }
    if (excluded !== undefined) throw new Error(`changelog timeline: the path screen gave ${excluded} for a path the secret test passed`);
    if (unconsentedClass(screen.contentClass(path), inputs.consented) !== undefined) { outcomes.push(unknownFile(path, form, 'class-not-consented', false)); continue; }
    if (readable >= CHANGELOG_READ_LIMIT) { outcomes.push(unknownFile(path, form, 'over-read-limit', false)); continue; }
    readable++;
    toRead.push(candidate);
  }
  for (const { entry, form } of toRead) outcomes.push(await readOne(entry, form, inputs, refusedValue));

  const files = [...outcomes.filter((o) => o.read), ...outcomes.filter((o) => !o.read)].map((o) => o.entry);
  let observed = 0, unknown = 0, valuesLeftOut = 0, entries = 0;
  for (const outcome of outcomes) {
    if (outcome.entry.epistemic === 'observed') observed++; else unknown++;
    valuesLeftOut += outcome.entry.valuesLeftOut ?? 0;
    entries += outcome.kept.length;
  }

  // One timeline per file with an entry, in path order; the first CHANGELOG_LISTED entries in that order are listed, the rest counted.
  // Rationale lines are screened and counted strictly for admitted listed dated headings, separate from `valuesLeftOut` (headings).
  let budget = CHANGELOG_LISTED, next = 1, rationaleValuesLeftOut = 0;
  const allRationales: Omit<ChangelogRationaleCard, 'id'>[] = [];
  const timelines: ChangelogTimelineFile[] = outcomes
    .filter((o) => o.kept.length > 0)
    .sort((a, b) => byCodeUnit(a.entry.path, b.entry.path))
    .map((o) => {
      const listed = o.kept.slice(0, budget).map((k): ChangelogEntry => ({ id: `_release-${next++}`, ...k, epistemic: 'observed' }));
      budget -= listed.length;
      const releaseIdByLine = new Map(listed.map((e) => [e.line, e.id]));
      for (const r of o.rationales) {
        const releaseId = releaseIdByLine.get(r.headingLine);
        if (releaseId === undefined) continue;
        if (refusedValue(r.quote)) { rationaleValuesLeftOut++; continue; }
        allRationales.push({ releaseId, version: r.version, date: r.date, path: o.entry.path, line: r.line, blob: o.blob!, quote: r.quote, epistemic: 'observed' });
      }
      const dates = o.kept.flatMap((k) => (k.date === null ? [] : [k.date])).sort(byCodeUnit);
      return {
        path: o.entry.path, form: o.entry.form, blob: o.blob!, entries: o.kept.length, dated: dates.length,
        earliest: dates[0] ?? null, latest: dates.at(-1) ?? null, listed, entriesNotListed: o.kept.length - listed.length,
        valuesLeftOut: o.entry.valuesLeftOut ?? 0,
      };
    });
  const rationaleCards: ChangelogRationaleCard[] = allRationales.slice(0, CHANGELOG_RATIONALE_LISTED).map((r, i) => ({ id: `_rationale-${i + 1}`, ...r }));
  const rationaleCardsNotListed = allRationales.length - rationaleCards.length;
  return {
    format: CHANGELOG_TIMELINE_FORMAT, state: 'derived',
    screeningPolicy: { policyId: screen.policyId, policyVersion: screen.policyVersion, sha256: screen.policySha256 },
    recognizer: {
      rule: CHANGELOG_HEADING.id, ruleVersion: CHANGELOG_HEADING.version, label: 'observed',
      candidates: candidates.length, secretPathsLeftOut, setApart, observed, unknown, valuesLeftOut, entries,
      files: files.slice(0, CHANGELOG_READ_LIMIT), filesNotListed: Math.max(0, files.length - CHANGELOG_READ_LIMIT),
    },
    timelines,
    ...(rationaleCards.length === 0 ? {} : { rationaleCards }),
    ...(rationaleCardsNotListed === 0 ? {} : { rationaleCardsNotListed }),
    ...(rationaleValuesLeftOut === 0 ? {} : { rationaleValuesLeftOut }),
  };
}

async function readOne({ path, id }: Pick<TreeEntry, 'path' | 'id'>, form: ChangelogForm, inputs: ManifestInputs, refusedValue: (value: string) => boolean): Promise<Outcome> {
  let blob: VerifiedBlob;
  try {
    blob = await inputs.read(path);
  } catch (cause) {
    if (!(cause instanceof GitObjectReadRefusal)) throw cause;
    return unknownFile(path, form, cause.overBound && cause.objectId === id ? 'too-large' : 'object-read-refused', true);
  }
  if (blob.bytes.byteLength > MANIFEST_BLOB_LIMIT) return unknownFile(path, form, 'too-large', true);
  let text: string;
  try { text = STRICT_UTF8.decode(blob.bytes); } catch { return unknownFile(path, form, 'not-utf8-text', true); }
  const screened = inputs.screen.screenTargetBody(text, path);
  if (screened.kind === 'excluded') {
    if (screened.outcome !== 'secret-detector-match' && screened.outcome !== 'active-content') throw new Error(`changelog timeline: the body screen gave ${screened.outcome}`);
    return unknownFile(path, form, screened.outcome, true);
  }
  if (screened.kind === 'redacted') return unknownFile(path, form, 'redacted-body', true);
  const found = recognizeChangelog(text, form);
  if (found.length === 0) return unknownFile(path, form, 'no-version-heading', true);
  const kept: Kept[] = [];
  let leftOut = 0;
  for (const raw of found) {
    if (refusedValue(raw.quote)) leftOut++;
    else kept.push({ version: raw.version, writtenDate: raw.writtenDate, date: raw.date, line: raw.line, quote: raw.quote });
  }
  const keptHeadingLines = new Set(kept.map((k) => k.line));
  const rationales = recognizeChangelogRationales(text, form).filter((raw) => keptHeadingLines.has(raw.headingLine));
  return { entry: { path, form, epistemic: 'observed', unknownReason: null, entries: kept.length, valuesLeftOut: leftOut }, read: true, blob: blob.id, kept, rationales };
}

/** The member when the pinned tree cannot be listed: Unknown, with the reader's refusal reason, and no file or entry. */
export const changelogTimelineUnknown = (reason: string): ChangelogTimeline => ({
  format: CHANGELOG_TIMELINE_FORMAT, state: 'unknown', why: `the pinned tree could not be listed (${reason})`,
});
