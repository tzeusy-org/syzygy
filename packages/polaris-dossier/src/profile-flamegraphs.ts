import {
  PROFILE_FLAMEGRAPH_FORMAT, PROFILE_FLAMEGRAPH_RULE, PROFILE_MAX_BYTES, PROFILE_MAX_FIGURES, PROFILE_READ_LIMIT,
  QUANTITATIVE_PRESENTATION, profileCaption,
  type LocalProfileFlamegraphs, type ProfileCandidateFile, type ProfileFileReason, type ProfileFlamegraph,
  type ProfileFlamegraphHome, type ProfileFormat, type ProfileOmissionReason, type QuantitativeEvaluation,
} from '@syzygy/polaris-generation-core/live';
import { shownPath } from './census.js';
import { unconsentedClass } from './class-gate.js';
import { secretOrUnder, vendoredOrGeneratedPath } from './derive.js';
import { BLOB_MODES, GitObjectReadRefusal, type TreeEntry, type VerifiedBlob } from './git-object-reader.js';
import { MANIFEST_PATH_LIMIT } from './manifest-facts.js';
import { parseCommittedProfile, profileFormatOf } from './profile-parse.js';
import { secretPathOf, type DossierScreen } from './screen.js';

/** Screened derivation of committed-profile flamegraphs (REQ-polaris-generation-034 version 2.99, syzygy-ea4w.10):
 * discovers committed profile candidates at the pinned revision, screens every path and body under the run's bound SEC-5 screening
 * policy (never naming a secret path and yielding no figure for any withheld or redacted blob), parses admitted text under bounded
 * size/line/depth/frame caps, and returns either drawn static flamegraph figures or an honest omission with reason. */

export interface ProfileFlamegraphInputs {
  readonly entries: readonly TreeEntry[];
  readonly screen: DossierScreen;
  readonly consented: readonly string[] | null;
  readonly evaluation: QuantitativeEvaluation;
  readonly home: ProfileFlamegraphHome;
  readonly read: (path: string) => Promise<VerifiedBlob>;
}

const CONTROL = /[\u0000-\u001f\u007f]/u;
const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const FLAMEGRAPH_QUESTION = 'Which frames account for time or samples in this committed profile?';

interface CandidateOutcome {
  readonly file: ProfileCandidateFile;
  readonly read: boolean;
}

const fileOutcome = (
  path: string, format: ProfileFormat, outcome: ProfileCandidateFile['outcome'],
  reason: ProfileCandidateFile['reason'], detail: string | null, read: boolean,
): CandidateOutcome => ({
  file: { path: reason === 'path-not-citable' ? shownPath(path) : path, format, outcome, reason, detail },
  read,
});

function summarizeOmission(
  candidates: number, secretPathsLeftOut: number, setApart: number, outcomes: readonly CandidateOutcome[],
): { readonly reason: ProfileOmissionReason; readonly detail: string } {
  if (candidates === 0) {
    return {
      reason: 'no-profile-data',
      detail: 'Profile flamegraph omitted: no committed profile data (collapsed stacks, pprof text, or speedscope JSON) was found at the pinned revision.',
    };
  }
  const hasWithheld = secretPathsLeftOut > 0 || outcomes.some(({ file }) => file.outcome === 'withheld');
  const hasOversize = outcomes.some(({ file }) => file.reason === 'oversize-input');
  const hasFrameCap = outcomes.some(({ file }) => file.reason === 'frame-cap-exceeded');
  const hasMalformed = outcomes.some(({ file }) => file.reason === 'malformed-input');
  const hasUnreadable = setApart > 0 || outcomes.some(({ file }) =>
    file.reason === 'object-read-refused' || file.reason === 'not-utf8-text' || file.reason === 'symbolic-link'
    || file.reason === 'path-not-citable' || file.reason === 'over-read-limit');
  const active: [boolean, ProfileOmissionReason, string][] = [
    [hasWithheld, 'withheld-by-screening', 'Profile flamegraph omitted: committed profile data at the pinned revision was withheld by screening (excluded-content).'],
    [hasOversize, 'refused-oversize', 'Profile flamegraph omitted: committed profile data exceeded the bounded input size limit.'],
    [hasFrameCap, 'refused-frame-cap', 'Profile flamegraph omitted: committed profile data exceeded the bounded frame count or stack depth limit.'],
    [hasMalformed, 'refused-malformed', 'Profile flamegraph omitted: committed profile data was malformed and could not be parsed.'],
    [hasUnreadable, 'unreadable-profile', 'Profile flamegraph omitted: committed profile data at the pinned revision could not be read.'],
  ];
  const matched = active.filter(([flag]) => flag);
  if (matched.length === 1) return { reason: matched[0]![1], detail: matched[0]![2] };
  return {
    reason: 'mixed-unavailable',
    detail: 'Profile flamegraph omitted: committed profile candidates at the pinned revision were withheld, refused, or unreadable.',
  };
}

/** Check whether any candidate profile exists in `entries` that passes path-level admission (so callers can skip opening a blob reader when none exists). */
export function hasReadableProfileCandidates(
  entries: readonly TreeEntry[], screen: DossierScreen, consented: readonly string[] | null,
): boolean {
  const isSecretPath = secretPathOf(screen);
  for (const entry of entries) {
    if (!BLOB_MODES.has(entry.mode)) continue;
    if (profileFormatOf(entry.path) === undefined) continue;
    if (secretOrUnder(entry.path.split('/'), isSecretPath)) continue;
    if (vendoredOrGeneratedPath(entry.path)) continue;
    if (entry.path.length > MANIFEST_PATH_LIMIT || CONTROL.test(entry.path)) continue;
    if (entry.mode === '120000') continue;
    if (screen.screenPath(entry.path) !== undefined) continue;
    if (unconsentedClass(screen.contentClass(entry.path), consented) !== undefined) continue;
    return true;
  }
  return false;
}

export async function deriveProfileFlamegraphs(inputs: ProfileFlamegraphInputs): Promise<LocalProfileFlamegraphs> {
  const { screen, evaluation, home } = inputs;
  const isSecretPath = secretPathOf(screen);
  const blobs = [...inputs.entries].filter((entry) => BLOB_MODES.has(entry.mode)).sort((a, b) => byCodeUnit(a.path, b.path));
  const candidates = blobs.flatMap((entry) => {
    const format = profileFormatOf(entry.path);
    return format === undefined ? [] : [{ entry, format }];
  });

  let secretPathsLeftOut = 0, setApart = 0, readable = 0;
  const outcomes: CandidateOutcome[] = [];
  const toRead: { readonly entry: TreeEntry; readonly format: ProfileFormat }[] = [];

  for (const candidate of candidates) {
    const { path, mode } = candidate.entry;
    const { format } = candidate;
    if (secretOrUnder(path.split('/'), isSecretPath)) { secretPathsLeftOut++; continue; }
    if (vendoredOrGeneratedPath(path)) { setApart++; continue; }
    if (path.length > MANIFEST_PATH_LIMIT || CONTROL.test(path)) {
      outcomes.push(fileOutcome(path, format, 'refused', 'path-not-citable', 'profile path is not citable', false));
      continue;
    }
    if (mode === '120000') {
      outcomes.push(fileOutcome(path, format, 'refused', 'symbolic-link', 'symbolic links are not read', false));
      continue;
    }
    const excluded = screen.screenPath(path);
    if (excluded === 'denied-path' || excluded === 'unknown-extraction-class') {
      outcomes.push(fileOutcome(path, format, 'withheld', excluded, 'profile path withheld by screening', false));
      continue;
    }
    if (excluded !== undefined) throw new Error(`profile flamegraphs: the path screen gave ${excluded} for a path the secret test passed`);
    if (unconsentedClass(screen.contentClass(path), inputs.consented) !== undefined) {
      outcomes.push(fileOutcome(path, format, 'withheld', 'class-not-consented', 'profile content class is not consented', false));
      continue;
    }
    if (readable >= PROFILE_READ_LIMIT) {
      outcomes.push(fileOutcome(path, format, 'refused', 'over-read-limit', `exceeds the ${PROFILE_READ_LIMIT}-file profile read limit`, false));
      continue;
    }
    readable++;
    toRead.push(candidate);
  }

  const figures: ProfileFlamegraph[] = [];
  for (const { entry, format } of toRead) {
    const result = await readAndParseOne(entry, format, inputs, `flamegraph-${figures.length + 1}`);
    if (result.figure !== undefined) {
      if (figures.length >= PROFILE_MAX_FIGURES) {
        outcomes.push(fileOutcome(entry.path, format, 'omitted', 'over-figure-limit', `exceeds the ${PROFILE_MAX_FIGURES}-figure profile limit`, true));
      } else {
        figures.push(result.figure);
        outcomes.push(fileOutcome(entry.path, format, 'drawn', null, null, true));
      }
    } else {
      outcomes.push(result.outcome);
    }
  }

  const orderedFiles = [...outcomes.filter((o) => o.read), ...outcomes.filter((o) => !o.read)].map((o) => o.file);
  const files = orderedFiles.slice(0, PROFILE_READ_LIMIT);
  const filesNotListed = Math.max(0, orderedFiles.length - PROFILE_READ_LIMIT);

  if (figures.length > 0) {
    return {
      format: PROFILE_FLAMEGRAPH_FORMAT,
      rule: PROFILE_FLAMEGRAPH_RULE,
      ...QUANTITATIVE_PRESENTATION,
      evaluation,
      home,
      state: 'drawn',
      omissionReason: null,
      omissionDetail: '',
      candidates: candidates.length,
      secretPathsLeftOut,
      setApart,
      figures,
      files,
      filesNotListed,
    };
  }

  const omitted = summarizeOmission(candidates.length, secretPathsLeftOut, setApart, outcomes);
  return {
    format: PROFILE_FLAMEGRAPH_FORMAT,
    rule: PROFILE_FLAMEGRAPH_RULE,
    ...QUANTITATIVE_PRESENTATION,
    evaluation,
    home,
    state: 'omitted',
    omissionReason: omitted.reason,
    omissionDetail: omitted.detail,
    candidates: candidates.length,
    secretPathsLeftOut,
    setApart,
    figures: [],
    files,
    filesNotListed,
  };
}

async function readAndParseOne(
  entry: Pick<TreeEntry, 'path' | 'id'>, format: ProfileFormat, inputs: ProfileFlamegraphInputs, figureId: string,
): Promise<{ readonly figure: ProfileFlamegraph; readonly outcome?: undefined } | { readonly figure?: undefined; readonly outcome: CandidateOutcome }> {
  const { path, id } = entry;
  const { screen } = inputs;
  let blob: VerifiedBlob;
  try {
    blob = await inputs.read(path);
  } catch (cause) {
    if (!(cause instanceof GitObjectReadRefusal)) throw cause;
    if (cause.overBound && cause.objectId === id) {
      return { outcome: fileOutcome(path, format, 'refused', 'oversize-input', `profile exceeds the ${PROFILE_MAX_BYTES}-byte input limit`, true) };
    }
    return { outcome: fileOutcome(path, format, 'refused', 'object-read-refused', 'profile blob could not be read', true) };
  }
  if (blob.bytes.byteLength > PROFILE_MAX_BYTES) {
    return { outcome: fileOutcome(path, format, 'refused', 'oversize-input', `profile exceeds the ${PROFILE_MAX_BYTES}-byte input limit`, true) };
  }
  let text: string;
  try {
    text = STRICT_UTF8.decode(blob.bytes);
  } catch {
    return { outcome: fileOutcome(path, format, 'refused', 'not-utf8-text', 'profile blob is not valid UTF-8 text', true) };
  }
  const screened = screen.screenTargetBody(text, path);
  if (screened.kind === 'excluded') {
    if (screened.outcome !== 'secret-detector-match' && screened.outcome !== 'active-content') {
      throw new Error(`profile flamegraphs: the body screen gave ${screened.outcome}`);
    }
    return { outcome: fileOutcome(path, format, 'withheld', screened.outcome, 'profile blob withheld by screening', true) };
  }
  if (screened.kind === 'redacted') {
    return { outcome: fileOutcome(path, format, 'withheld', 'redacted-body', 'profile blob withheld by screening', true) };
  }
  const parsed = parseCommittedProfile(text, format, figureId);
  if (!parsed.ok) {
    return { outcome: fileOutcome(path, format, 'refused', parsed.reason, parsed.detail, true) };
  }
  // Re-screen every emitted frame name and module name with no path so every detector (including configuration detectors)
  // and active-content scanning apply fail-closed to all rendered text.
  for (const frame of parsed.profile.frames) {
    const nameOutcome = screen.screenBody(frame.name);
    if (nameOutcome !== undefined) {
      const reason: ProfileFileReason = nameOutcome === 'active-content' ? 'active-content' : 'secret-detector-match';
      return { outcome: fileOutcome(path, format, 'withheld', reason, 'profile blob withheld by screening', true) };
    }
    const modOutcome = screen.screenBody(frame.module);
    if (modOutcome !== undefined) {
      const reason: ProfileFileReason = modOutcome === 'active-content' ? 'active-content' : 'secret-detector-match';
      return { outcome: fileOutcome(path, format, 'withheld', reason, 'profile blob withheld by screening', true) };
    }
  }
  return {
    figure: {
      id: figureId,
      path,
      objectId: screen.visibility === 'private' ? null : blob.id,
      format: parsed.profile.format,
      unit: parsed.profile.unit,
      layout: 'icicle',
      label: 'inferred',
      caption: profileCaption(path),
      question: FLAMEGRAPH_QUESTION,
      totalWeight: parsed.profile.totalWeight,
      maxDepth: parsed.profile.maxDepth,
      frameCount: parsed.profile.frameCount,
      modules: parsed.profile.modules,
      frames: parsed.profile.frames,
    },
  };
}

/** Omission projection when the pinned tree cannot be listed. */
export const profileFlamegraphsUnreadable = (
  evaluation: QuantitativeEvaluation, home: ProfileFlamegraphHome, reason: string,
): LocalProfileFlamegraphs => ({
  format: PROFILE_FLAMEGRAPH_FORMAT,
  rule: PROFILE_FLAMEGRAPH_RULE,
  ...QUANTITATIVE_PRESENTATION,
  evaluation,
  home,
  state: 'omitted',
  omissionReason: 'unreadable-profile',
  omissionDetail: `Profile flamegraph omitted: the pinned tree could not be listed (${reason}).`,
  candidates: 0,
  secretPathsLeftOut: 0,
  setApart: 0,
  figures: [],
  files: [],
  filesNotListed: 0,
});
