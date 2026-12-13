// The coach's scorecard taken in (PEX-REQ-040, 041, 042; tasks 2.1 to 2.3): the shape of `assessment.json`, its validity, the
// assessment as the run record holds it, each candidate's dimensions, and what a valid assessment hands to the author.
//
// The coach returns one file, `assessment.json` under its `out/` (`design.md`, "The sessions"). Its shape, format
// `polaris-explanation/assessment/1`, is a JSON object with exactly these fields:
//
//   format         "polaris-explanation/assessment/1"
//   scope          { "pages": [site path, ...], "captures": [site path or site path#fragment, ...] }: the pages whose text and
//                  markup the coach read, at least one, each a page of the rendered candidate; and the captures the visual score
//                  rests on, at most the recipe's capture count, each on a page in `pages`.
//   dimensions     one member per dimension the recipe's settings name, and no other: { "score": 0..4 } or
//                  { "score": null, "reason": "unobserved" | "not-applicable" }, each with an optional "why" string.
//   relationships  each required relationship the coach lists, once: { "relationship": text, "disposition": "drawn",
//                  "figure": site path#fragment on a page in scope } or { "relationship": text, "disposition": "missing" }.
//   trustFailures  each trust failure the coach saw in its scope: { "class": one of the nine trust-failure classes,
//                  "subject": text, "detail": text }.
//   repairs        at most three (fewer when the settings' repairsPerRound is lower), each with the seven parts as non-empty
//                  text: "task" (the reader task it serves), "where" (a site path in scope, with an optional #fragment),
//                  "criterion", "evidence", "consequence", "change", "check".
//   question       null, or the one question for escalation, as non-empty text.
//
// The coach does not name the candidate: the capability records the identity of the one candidate it handed the coach, so an
// assessment is never reported as another's (PEX-REQ-041). An assessment that breaks the shape or a rule is recorded invalid
// with every defect found, by the digest of what was returned and nothing of its content but a well-formed scope: its
// dimensions count as unobserved, nothing of it is handed to the author, and the capability corrects none of it (CC-OBS-2).
// Recording an invalid assessment's fields would copy a total, where one was given, into the run record.
import { decodeUtf8, isRecord, sha256 } from '@syzygy/support';
import type { RecordedCheck, RunRecord } from './run-record.js';
import type { RefusedFile, TrustFailure } from './publication.js';
import type { RecipeSettings } from './session.js';
import { TRUST_FAILURE_CLASSES, unknownBecause, type TrustFailureClass, type Unknown } from './vocabulary.js';

export const ASSESSMENT_FILE = 'assessment.json';
export const ASSESSMENT_FORMAT = 'polaris-explanation/assessment/1';
/** PEX-REQ-042: an assessment names at most three repairs, whatever the settings allow. */
export const MOST_REPAIRS = 3;
export const NULL_REASONS = ['unobserved', 'not-applicable'] as const;
export type NullReason = (typeof NULL_REASONS)[number];
/** The seven parts of a repair, in the order PEX-REQ-042 names them. */
export const REPAIR_PARTS = ['task', 'where', 'criterion', 'evidence', 'consequence', 'change', 'check'] as const;
export type RepairPart = (typeof REPAIR_PARTS)[number];
/** The dimension a deleted figure may not turn into not-applicable (PEX-REQ-040), by its name: the settings may list the six in
 * any order. */
export const VISUAL_DIMENSION = 'visual explanation';

const FIELDS = ['format', 'scope', 'dimensions', 'relationships', 'trustFailures', 'repairs', 'question'] as const;

/** One dimension's value: a whole number from 0 to 4, or null with its reason. `why` is the coach's own words, if it gave any,
 * or the capability's reason for an unobserved dimension it did not take from an assessment. */
export type DimensionValue =
  | { readonly dimension: string; readonly score: number; readonly why?: string }
  | { readonly dimension: string; readonly score: null; readonly reason: NullReason; readonly why?: string };

export interface InspectedScope {
  readonly pages: readonly string[];
  readonly captures: readonly string[];
}

export type RelationshipDisposition =
  | { readonly relationship: string; readonly disposition: 'drawn'; readonly figure: string }
  | { readonly relationship: string; readonly disposition: 'missing' };

/** A trust failure as the coach reported it: the coach's list, never merged with what the capability's checks found. */
export interface ReportedTrustFailure {
  readonly class: TrustFailureClass;
  readonly subject: string;
  readonly detail: string;
}

export type Repair = Readonly<Record<RepairPart, string>>;

interface AssessmentHead {
  /** The identity of the one rendered candidate the coach was handed. */
  readonly candidate: string;
  /** The attempt that returned it, or the name a handed-in stand-in result is recorded under. */
  readonly attempt: string;
  /** A stand-in's recorded result, or a coach session's. */
  readonly origin: AssessmentOrigin;
  /** The digest of `assessment.json` as returned, or Unknown when none was read. */
  readonly sha256: string | Unknown;
}

export interface ValidAssessment extends AssessmentHead {
  readonly valid: true;
  readonly scope: InspectedScope;
  readonly dimensions: readonly DimensionValue[];
  readonly relationships: readonly RelationshipDisposition[];
  readonly trustFailures: readonly ReportedTrustFailure[];
  readonly repairs: readonly Repair[];
  readonly question: string | null;
}

export interface InvalidAssessment extends AssessmentHead {
  readonly valid: false;
  /** Every defect found, each naming it. */
  readonly reasons: readonly string[];
  /** The scope as returned, when that part was well formed; Unknown otherwise. */
  readonly scope: InspectedScope | Unknown;
  /** Every dimension unobserved. */
  readonly dimensions: readonly DimensionValue[];
}

export type AssessmentRecord = ValidAssessment | InvalidAssessment;

/** What the coach handed back, as intake found it. */
export type ReturnedAssessment =
  | { readonly bytes: Uint8Array }
  /** Withheld whole by screening as generated text (PEX-REQ-002), with the whole file's digest. */
  | { readonly withheld: string; readonly sha256: string | Unknown }
  /** Not read: absent, not a regular file, or past the bound; with why. */
  | { readonly unread: string };

/** Where an assessment came from: a stand-in's recorded coach result, or a coach session started on the agent tool. */
export type AssessmentOrigin = 'stand-in' | 'session';

export interface AssessmentIntake {
  readonly candidate: string;
  readonly attempt: string;
  readonly origin: AssessmentOrigin;
  /** The rendered candidate's pages, by site path. */
  readonly pages: readonly string[];
  /** The candidate's figures, by every site path a coach may name one by (`Publication.figures`): a relationship marked drawn
   * names one of these, or the assessment is invalid (PEX-REQ-032). */
  readonly figures: readonly string[];
  readonly settings: RecipeSettings | { readonly fault: string };
  /** The views of the captures handed to the coach, as `captures.json` names them (`viewName`): those made and not withheld by
   * screening. A scope may name no other capture, so no score rests on a capture the coach was never given (VIS-2). */
  readonly captures: readonly string[];
  /** The views whose layout capture holds a drawing in view, an `svg` element (`holdsDrawing`). Only those also in `captures`
   * count: with a handed capture whose view names a figure's fragment (`figures`), they are the captures that show a figure
   * (design profile version 3 on). */
  readonly drawings: readonly string[];
  readonly returned: ReturnedAssessment;
}

/** Each dimension unobserved, with why. */
export function unobservedDimensions(names: readonly string[], why: string): DimensionValue[] {
  return names.map((dimension) => ({ dimension, score: null, reason: 'unobserved', why }));
}

/** Why a candidate's dimensions are unobserved before its one assessment is recorded (PEX-REQ-041). */
export const NOT_ASSESSED = 'no assessment of this candidate is recorded';
const INVALID = 'the assessment of this candidate is invalid, so this dimension counts as unobserved';

/** Quotes a name from a closed set the capability owns (a dimension the settings name, a field, a page of the candidate); never
 * the coach's own text, which a reason names only by its position and kind, so no figure the coach wrote reaches the record. */
const quoted = (value: string): string => JSON.stringify(value);
const counted = (count: number, noun: string): string => `${count === 1 ? 'one' : count} ${noun}${count === 1 ? '' : 's'}`;
const pageOf = (site: string): string => site.split('#')[0] ?? '';
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const isNullReason = (value: unknown): value is NullReason => NULL_REASONS.some((reason) => reason === value);

interface Judged {
  readonly reasons: string[];
  scope?: InspectedScope;
  /** The captures the scope names, when they are a list of text; else unset. */
  namedCaptures?: readonly string[];
  dimensions?: DimensionValue[];
  relationships?: RelationshipDisposition[];
  trustFailures?: ReportedTrustFailure[];
  repairs?: Repair[];
  question?: string | null;
}

function judgeScope(value: unknown, pages: ReadonlySet<string>, captures: number, handed: ReadonlySet<string>, judged: Judged): void {
  if (value === undefined) {
    judged.reasons.push('it names no inspected scope');
    return;
  }
  if (!isRecord(value) || Object.keys(value).some((key) => key !== 'pages' && key !== 'captures') || !Array.isArray(value['pages']) || !Array.isArray(value['captures'])) {
    judged.reasons.push('its scope is not an object of exactly pages and captures, each a list');
    return;
  }
  const before = judged.reasons.length;
  const named = value['pages'] as unknown[];
  const shots = value['captures'] as unknown[];
  if (named.length === 0) judged.reasons.push('its scope names no page');
  if (named.some((page) => typeof page !== 'string') || shots.some((shot) => typeof shot !== 'string')) {
    judged.reasons.push('its scope names a page or a capture that is not text');
    return;
  }
  const scopePages = named as string[];
  if (new Set(scopePages).size !== scopePages.length) judged.reasons.push('its scope names a page twice');
  scopePages.forEach((page, at) => {
    if (!pages.has(page)) judged.reasons.push(`its scope's page ${at + 1} is not a page of the candidate`);
  });
  if (shots.length > captures) judged.reasons.push(`its scope names ${shots.length} captures, more than the ${captures} the recipe allows`);
  judged.namedCaptures = shots as string[];
  (shots as string[]).forEach((shot, at) => {
    if (!handed.has(shot)) judged.reasons.push(`its scope's capture ${at + 1} is not a capture handed to the coach`);
    if (!scopePages.includes(pageOf(shot))) judged.reasons.push(`its scope's capture ${at + 1} is not on a page in its scope`);
  });
  if (judged.reasons.length === before) judged.scope = { pages: scopePages, captures: shots as string[] };
}

function judgeDimensions(value: unknown, names: readonly string[], judged: Judged): void {
  if (!isRecord(value)) {
    judged.reasons.push('its dimensions are not an object');
    return;
  }
  const before = judged.reasons.length;
  const unnamed = Object.keys(value).filter((key) => !names.includes(key)).length;
  if (unnamed > 0) judged.reasons.push(`it holds ${counted(unnamed, 'dimension')} the recipe does not name`);
  const given = new Map(Object.entries(value));
  const dimensions: DimensionValue[] = [];
  for (const dimension of names) {
    const entry = given.get(dimension);
    if (entry === undefined) {
      judged.reasons.push(`it holds no ${quoted(dimension)} dimension`);
      continue;
    }
    if (!isRecord(entry) || !('score' in entry) || Object.keys(entry).some((key) => key !== 'score' && key !== 'reason' && key !== 'why')
      || ('why' in entry && typeof entry['why'] !== 'string')) {
      judged.reasons.push(`${quoted(dimension)} is not an object of a score, with a reason when the score is null, and an optional why`);
      continue;
    }
    const why = typeof entry['why'] === 'string' ? { why: entry['why'] } : {};
    const score = entry['score'];
    if (score === null) {
      const reason = entry['reason'];
      if (reason === undefined) judged.reasons.push(`${quoted(dimension)} is null with no reason: a null needs the reason unobserved or not-applicable`);
      else if (!isNullReason(reason)) judged.reasons.push(`${quoted(dimension)} is null with a reason that is neither unobserved nor not-applicable`);
      else dimensions.push({ dimension, score: null, reason, ...why });
    } else if (typeof score !== 'number' || !Number.isInteger(score) || score < 0 || score > 4) {
      judged.reasons.push(`${quoted(dimension)} is scored with a value that is not a whole number from 0 to 4`);
    } else if ('reason' in entry) {
      judged.reasons.push(`${quoted(dimension)} is scored and also given a null's reason`);
    } else {
      dimensions.push({ dimension, score, ...why });
    }
  }
  if (judged.reasons.length === before) judged.dimensions = dimensions;
}

function judgeRelationships(value: unknown, scope: InspectedScope | undefined, figures: ReadonlySet<string>, judged: Judged): void {
  if (!Array.isArray(value)) {
    judged.reasons.push('its relationships are not a list');
    return;
  }
  const before = judged.reasons.length;
  const listed: RelationshipDisposition[] = [];
  value.forEach((entry: unknown, at) => {
    const which = `relationship ${at + 1}`;
    if (!isRecord(entry) || !isText(entry['relationship'])) {
      judged.reasons.push(`${which} is not an object naming a relationship`);
      return;
    }
    const relationship = entry['relationship'];
    if (entry['disposition'] === 'drawn') {
      if (Object.keys(entry).length !== 3 || !isText(entry['figure'])) {
        judged.reasons.push(`${which} is marked drawn but names no figure`);
        return;
      }
      const figure = entry['figure'];
      if (scope !== undefined && !scope.pages.includes(pageOf(figure))) {
        judged.reasons.push(`${which} names a figure that is not on a page in its scope`);
        return;
      }
      if (!figures.has(figure)) {
        judged.reasons.push(`${which} is marked drawn but names no figure the candidate holds`);
        return;
      }
      listed.push({ relationship, disposition: 'drawn', figure });
    } else if (entry['disposition'] === 'missing' && Object.keys(entry).length === 2) {
      listed.push({ relationship, disposition: 'missing' });
    } else {
      judged.reasons.push(`${which} has no disposition of drawn, with its figure, or missing`);
    }
  });
  const names = listed.map((entry) => entry.relationship);
  const repeated = [...new Set(names)].filter((name) => names.filter((other) => other === name).length > 1).length;
  if (repeated > 0) judged.reasons.push(`it lists ${counted(repeated, 'relationship')} more than once`);
  if (judged.reasons.length === before) judged.relationships = listed;
}

function judgeTrustFailures(value: unknown, figures: ReadonlySet<string>, judged: Judged): void {
  if (!Array.isArray(value)) {
    judged.reasons.push('its trust failures are not a list');
    return;
  }
  const before = judged.reasons.length;
  const listed: ReportedTrustFailure[] = [];
  value.forEach((entry: unknown, at) => {
    const named = isRecord(entry) ? TRUST_FAILURE_CLASSES.find((name) => name === entry['class']) : undefined;
    if (!isRecord(entry) || Object.keys(entry).length !== 3 || named === undefined || !isText(entry['subject']) || !isText(entry['detail'])) {
      judged.reasons.push(`trust failure ${at + 1} is not an object of exactly a class (${TRUST_FAILURE_CLASSES.join(', ')}), a subject and a detail`);
      return;
    }
    const subject = entry['subject'];
    if (judged.scope !== undefined && !judged.scope.pages.includes(pageOf(subject))) {
      judged.reasons.push(`trust failure ${at + 1} is not on a page in its scope`);
      return;
    }
    if ((named === 'text-equivalent' || subject.includes('#pex-figure-') || subject.includes('#pex-drawing-')) && !figures.has(subject)) {
      judged.reasons.push(`trust failure ${at + 1} names no figure of this candidate`);
      return;
    }
    listed.push({ class: named, subject, detail: entry['detail'] });
  });
  if (judged.reasons.length === before) judged.trustFailures = listed;
}

function judgeRepairs(value: unknown, most: number, scope: InspectedScope | undefined, judged: Judged): void {
  if (!Array.isArray(value)) {
    judged.reasons.push('its repairs are not a list');
    return;
  }
  const before = judged.reasons.length;
  if (value.length > most) judged.reasons.push(`it names ${value.length} repairs, more than the ${most} an assessment may name`);
  const listed: Repair[] = [];
  value.forEach((entry: unknown, at) => {
    const which = `repair ${at + 1}`;
    if (!isRecord(entry)) {
      judged.reasons.push(`${which} is not an object`);
      return;
    }
    const parts = new Map(Object.entries(entry));
    const missing = REPAIR_PARTS.filter((part) => !isText(parts.get(part)));
    const extra = Object.keys(entry).filter((key) => !REPAIR_PARTS.some((part) => part === key));
    if (missing.length > 0) judged.reasons.push(`${which} names no ${missing.join(', no ')}: a repair has all seven parts (${REPAIR_PARTS.join(', ')})`);
    if (extra.length > 0) judged.reasons.push(`${which} holds ${counted(extra.length, 'part')} a repair does not have`);
    if (missing.length > 0 || extra.length > 0) return;
    const repair: Repair = Object.fromEntries(REPAIR_PARTS.map((part) => [part, String(parts.get(part))])) as Repair;
    if (scope !== undefined && !scope.pages.includes(pageOf(repair.where))) {
      judged.reasons.push(`${which} applies to a place that is not on a page in its scope`);
      return;
    }
    listed.push(repair);
  });
  if (judged.reasons.length === before) judged.repairs = listed;
}

/** A visual explanation score above 0 rests on a layout capture handed to the coach, named in the scope, that shows a figure
 * (PEX-REQ-041: a dimension the assessment did not look at is unobserved, never scored; `design.md`, "Captures and the inspected
 * scope"). A capture shows a figure when its view names a figure's fragment or its elements hold a drawing; one of the opening, or
 * of a page with its figure out of view, does not (design profile version 3 on, syzygy-x0j4.33). With none, the drawing was never
 * seen, so the score has no evidence under it (VIS-2): the assessment is invalid. A 0 needs no capture, since the design profile
 * lets the markup alone show that no required relationship is drawn or that a figure contradicts its page. The reason names each
 * capture by its position in the scope and its kind, never the coach's words or score. */
function judgeVisualCapture(judged: Judged, intake: AssessmentIntake): void {
  if (judged.dimensions === undefined || judged.namedCaptures === undefined) return;
  const visual = judged.dimensions.find((value) => value.dimension === VISUAL_DIMENSION);
  if (visual === undefined || visual.score === null || visual.score === 0) return;
  const handed = new Set(intake.captures);
  const figures = new Set(intake.figures);
  const drawings = new Set(intake.drawings);
  const given = judged.namedCaptures.map((view, at) => ({ view, at })).filter(({ view }) => handed.has(view));
  if (given.length === 0) {
    judged.reasons.push(`${quoted(VISUAL_DIMENSION)} is scored above 0, but its scope names no capture handed to the coach: a score above 0 rests on a layout capture, and without one the dimension is unobserved`);
    return;
  }
  if (given.some(({ view }) => figures.has(view) || drawings.has(view))) return;
  const kinds = given.map(({ view, at }) => `capture ${at + 1} is of ${view.includes('#') ? 'a fragment that names no figure' : 'a whole page'} and holds no drawing in view`);
  judged.reasons.push(`${quoted(VISUAL_DIMENSION)} is scored above 0, but no capture its scope names shows a figure (${kinds.join('; ')}): a score above 0 rests on a capture of a figure's own view, and without one the dimension is unobserved`);
}

/** The rules across assessments of one run (PEX-REQ-040): a dimension an earlier valid assessment scored is not then
 * not-applicable, and visual explanation is not not-applicable while the run lists a required relationship. */
function judgeNotApplicable(record: RunRecord, judged: Judged): void {
  if (judged.dimensions === undefined) return;
  const earlier = record.assessments.filter((entry): entry is ValidAssessment => entry.valid);
  const listed = [...new Set([
    ...earlier.flatMap((entry) => entry.relationships.map((relationship) => relationship.relationship)),
    ...(judged.relationships ?? []).map((relationship) => relationship.relationship),
  ])];
  for (const value of judged.dimensions) {
    if (value.score !== null || value.reason !== 'not-applicable') continue;
    const scored = earlier.find((entry) => entry.dimensions.some((other) => other.dimension === value.dimension && other.score !== null));
    if (scored !== undefined) {
      const score = scored.dimensions.find((other) => other.dimension === value.dimension)!.score;
      judged.reasons.push(`${quoted(value.dimension)} is marked not-applicable, but an earlier valid assessment of this run, of candidate ${scored.candidate}, scored it ${score}`);
    }
    if (value.dimension === VISUAL_DIMENSION && listed.length > 0) {
      judged.reasons.push(`${quoted(value.dimension)} is marked not-applicable, but the run lists ${counted(listed.length, 'required relationship')}`);
    }
  }
}

/** Whether any object of `text`, which is well-formed JSON, names one member twice. Each member name is compared as JSON reads
 * it, so two spellings of one name are one name. */
function namesAMemberTwice(text: string): boolean {
  const open: (Set<string> | null)[] = [];
  let expectName = false;
  let at = 0;
  while (at < text.length) {
    const character = text.charAt(at);
    if (character === '"') {
      let end = at + 1;
      while (end < text.length && text.charAt(end) !== '"') end += text.charAt(end) === '\\' ? 2 : 1;
      const names = open.at(-1);
      if (expectName && names !== undefined && names !== null) {
        const name = String(JSON.parse(text.slice(at, end + 1)));
        if (names.has(name)) return true;
        names.add(name);
        expectName = false;
      }
      at = end + 1;
      continue;
    }
    if (character === '{') {
      open.push(new Set());
      expectName = true;
    } else if (character === '[') {
      open.push(null);
      expectName = false;
    } else if (character === '}' || character === ']') {
      open.pop();
      expectName = false;
    } else if (character === ',') {
      const names = open.at(-1);
      expectName = names !== undefined && names !== null;
    }
    at += 1;
  }
  return false;
}

/** Judges what the coach returned against the shape and the run's rules: every defect found, and the parts that were well formed. */
function judge(record: RunRecord, intake: AssessmentIntake, settings: RecipeSettings): Judged {
  const judged: Judged = { reasons: [] };
  const returned = intake.returned;
  if ('unread' in returned) {
    judged.reasons.push(`no assessment was read: ${returned.unread}`);
    return judged;
  }
  if ('withheld' in returned) {
    judged.reasons.push(`the assessment was withheld by screening before it was read: ${returned.withheld}`);
    return judged;
  }
  const text = decodeUtf8(returned.bytes);
  if (text === undefined) {
    judged.reasons.push(`${ASSESSMENT_FILE} is not UTF-8 text`);
    return judged;
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    judged.reasons.push(`${ASSESSMENT_FILE} is not JSON`);
    return judged;
  }
  if (!isRecord(value)) {
    judged.reasons.push(`${ASSESSMENT_FILE} is not a JSON object`);
    return judged;
  }
  // JSON.parse keeps the last of two members of one name, which would correct the assessment silently (CC-OBS-2).
  if (namesAMemberTwice(text)) judged.reasons.push('it names a member twice in one object');
  const foreign = Object.keys(value).filter((key) => !(FIELDS as readonly string[]).includes(key)).length;
  if (foreign > 0) {
    judged.reasons.push(`it holds ${counted(foreign, 'field')} that ${foreign === 1 ? 'is' : 'are'} not an assessment's: no total, average or other figure across dimensions is accepted`);
  }
  for (const key of FIELDS) {
    if (key !== 'scope' && !(key in value)) judged.reasons.push(`it holds no ${key}`);
  }
  if ('format' in value && value['format'] !== ASSESSMENT_FORMAT) judged.reasons.push(`its format is not ${ASSESSMENT_FORMAT}`);
  judgeScope(value['scope'], new Set(intake.pages), settings.captures, new Set(intake.captures), judged);
  if ('dimensions' in value) judgeDimensions(value['dimensions'], settings.dimensions, judged);
  const figures = new Set(intake.figures);
  if ('relationships' in value) judgeRelationships(value['relationships'], judged.scope, figures, judged);
  if ('trustFailures' in value) {
    // An unwrapped drawing is a real defect location, never proof of a drawn relationship.
    const locations = new Set(figures);
    const route = record.candidates.find((candidate) => candidate.identity === intake.candidate)?.route ?? [];
    for (const stop of route) if (stop.kind === 'figure') locations.add(stop.href);
    judgeTrustFailures(value['trustFailures'], locations, judged);
  }
  const most = settings.bounds.repairsPerRound < MOST_REPAIRS ? settings.bounds.repairsPerRound : MOST_REPAIRS;
  if ('repairs' in value) judgeRepairs(value['repairs'], most, judged.scope, judged);
  if ('question' in value) {
    const question = value['question'];
    if (question === null || isText(question)) judged.question = question;
    else judged.reasons.push('its question is neither null nor text');
  }
  judgeVisualCapture(judged, intake);
  judgeNotApplicable(record, judged);
  return judged;
}

/** Takes in one assessment of one candidate: records it, valid or invalid, and sets that candidate's dimensions, and no other's.
 * A candidate has one assessment: a second, or one of a candidate the record does not hold, is refused as the caller's fault. */
export function takeInAssessment(record: RunRecord, intake: AssessmentIntake): { readonly record: RunRecord } | { readonly fault: string } {
  if (!record.candidates.some((candidate) => candidate.identity === intake.candidate)) {
    return { fault: `no candidate ${intake.candidate} is recorded, so none can be assessed` };
  }
  if (record.assessments.some((entry) => entry.candidate === intake.candidate)) {
    return { fault: `candidate ${intake.candidate} already has its one assessment` };
  }
  const head: AssessmentHead = {
    candidate: intake.candidate,
    attempt: intake.attempt,
    origin: intake.origin,
    sha256: 'bytes' in intake.returned ? sha256(intake.returned.bytes)
      : 'withheld' in intake.returned ? intake.returned.sha256 : unknownBecause(intake.returned.unread),
  };
  let assessment: AssessmentRecord;
  if ('fault' in intake.settings) {
    // With no dimension names to judge against, nothing can be accepted; the six are named as no list, so none is shown.
    assessment = { ...head, valid: false, reasons: [`the recipe's settings cannot be read, so no assessment can be judged: ${intake.settings.fault}`], scope: unknownBecause('the assessment was not judged'), dimensions: [] };
  } else {
    const judged = judge(record, intake, intake.settings);
    assessment = judged.reasons.length === 0
      ? {
        ...head,
        valid: true,
        scope: judged.scope!,
        dimensions: judged.dimensions!,
        relationships: judged.relationships!,
        trustFailures: judged.trustFailures!,
        repairs: judged.repairs!,
        question: judged.question!,
      }
      : {
        ...head,
        valid: false,
        reasons: judged.reasons,
        scope: judged.scope ?? unknownBecause('the assessment names no well-formed inspected scope'),
        dimensions: unobservedDimensions(intake.settings.dimensions, INVALID),
      };
  }
  return {
    record: {
      ...record,
      assessments: [...record.assessments, assessment],
      candidates: record.candidates.map((candidate) => (candidate.identity === intake.candidate ? { ...candidate, dimensions: assessment.dimensions } : candidate)),
    },
  };
}

/** What a valid assessment hands to the author for a repair (PEX-REQ-042): its repairs, the coach's relationship and trust-failure
 * lists in full, and beside them, apart, the capability's own check results, trust failures and refusals for the candidate. */
export interface RepairHandOver {
  readonly format: typeof HANDOVER_FORMAT;
  readonly candidate: string;
  readonly repairs: readonly Repair[];
  readonly coach: { readonly relationships: readonly RelationshipDisposition[]; readonly trustFailures: readonly ReportedTrustFailure[] };
  readonly checks: {
    readonly results: readonly Omit<RecordedCheck, 'candidate'>[];
    readonly trustFailures: readonly TrustFailure[];
    readonly refused: readonly RefusedFile[];
  };
  /** The run's escalation for this candidate, handed beside the repairs (PEX-REQ-050): its question and the answer's text as kept,
   * or why there is none; null when the run did not escalate for it. */
  readonly escalation: { readonly question: string; readonly answer: string | Unknown } | null;
}

export const HANDOVER_FORMAT = 'polaris-explanation/repair-hand-over/1';

/** The hand-over to the author for `candidate`, or undefined when there is nothing to hand: no valid assessment of it, or one
 * that names no repair. `answer` is the text of the escalation's kept answer, when the run escalated for it and the answer was
 * kept; the record holds only its digest. */
export function repairHandOver(record: RunRecord, candidate: string, answer?: string): RepairHandOver | undefined {
  const assessment = record.assessments.find((entry) => entry.candidate === candidate);
  const published = record.candidates.find((entry) => entry.identity === candidate);
  if (assessment === undefined || !assessment.valid || assessment.repairs.length === 0 || published === undefined) return undefined;
  return {
    format: HANDOVER_FORMAT,
    candidate,
    repairs: assessment.repairs,
    coach: { relationships: assessment.relationships, trustFailures: assessment.trustFailures },
    checks: {
      results: record.checks.filter((check) => check.candidate === candidate).map(({ candidate: _candidate, ...check }) => check),
      trustFailures: published.trustFailures,
      refused: published.refused,
    },
    escalation: escalationFor(record, candidate, answer),
  };
}

function escalationFor(record: RunRecord, candidate: string, answer: string | undefined): RepairHandOver['escalation'] {
  const entry = record.escalations.find((escalation) => escalation.candidate === candidate);
  if (entry === undefined) return null;
  if ('unknown' in entry.answer) return { question: entry.question, answer: entry.answer };
  return { question: entry.question, answer: answer ?? unknownBecause('the kept answer was not read for this hand-over') };
}
