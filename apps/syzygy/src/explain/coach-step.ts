// The coach step and the escalation (tasks 2.6 and 2.7; `design.md`, "The sessions"; PEX-REQ-050's escalation). After a
// candidate is published, one coach attempt (`coach-1` for the first candidate, `coach-<n+1>` for round n's) is handed its packet
// (`coach.ts` in the core names what it holds), built from the candidate's staged site, and returns `out/assessment.json`, which is
// taken in as the candidate's one assessment (PEX-REQ-040 to 042). The loop asks the run's one escalation on its way to a repair
// round (`loop-step.ts`): one attempt handed the question a valid assessment of the kept candidate names, which returns
// `out/answer.md`, recorded with the assessment and handed to the author beside the repairs (`repairHandOver`).
//
// Every file of either packet is built through the prepared run's working directory, so each passes the run's generated-text
// screen as it is sent (PEX-REQ-002): its name and its body, a match withheld whole and recorded. Each attempt is started only
// through `send` and taken back only through the screened intake (`session-runner.ts`). A step that ends without a result is
// charged, not tried again, and its result is an invalid assessment, or no answer (PEX-REQ-050).
import { mkdir } from 'node:fs/promises';
import * as path from 'node:path';
import {
  ANSWER_FILE,
  ASSESSMENT_FILE,
  CAPTURES_DIRECTORY,
  CAPTURES_FILE,
  CHECKS_FILE,
  COACH_RECIPE_FILES,
  ESCALATION_ATTEMPT,
  HANDOVER_FILE,
  PROFILE_FILE,
  PROFILE_REFERENCE,
  RELATIONSHIPS_FILE,
  SETTINGS_FILE,
  SITE_DIRECTORY,
  captureTargets,
  viewName,
  capturesList,
  coachChecks,
  coachHandover,
  earlierRelationships,
  escalationHandover,
  holdsDrawing,
  readProfileReference,
  readStepSettings,
  recordEscalation,
  takeInAssessment,
  unknownBecause,
  type CaptureOutcome,
  type ProfileReference,
  type RecipeFile,
  type ReturnedAssessment,
  type RunRecord,
  type Unknown,
} from '@syzygy/polaris-explanation';
import { decodeUtf8, sha256 as digest } from '@syzygy/support';
import type { Capturer } from './capture.js';
import type { FileToBuild, PreparedRun } from './egress.js';
import { readBounded } from './held-read.js';
import { runAttempt, withinBudget, type SessionLauncher } from './session-runner.js';
import { siteRegularFiles } from './site-audit.js';

/** The most bytes of an `assessment.json` or an `answer.md` read; a longer one is not read. */
export const ASSESSMENT_LIMIT = 1024 * 1024;
/** The most bytes of the design profile read. */
export const PROFILE_LIMIT = 256 * 1024;

export interface CoachInput {
  readonly run: PreparedRun;
  readonly launcher: SessionLauncher;
  /** The coach attempt's name: `coach-1`, or `coach-<n+1>` for round n's candidate. */
  readonly attempt: string;
  readonly out: string;
  /** The published candidate, its pages, its staged site's directory, and every file publication and the command wrote there,
   * by its path under the site, with the digest of the bytes written: the only files a capture may hand the browser
   * (syzygy-x0j4.31). */
  readonly published: {
    readonly candidate: string;
    readonly pages: readonly string[];
    /** Every figure publication holds, by each path a coach may name it by (syzygy-x0j4.6.1). */
    readonly figures: readonly string[];
    readonly directory: string;
    readonly site: Readonly<Record<string, string>>;
  };
  readonly recipe: readonly RecipeFile[] | undefined;
  /** The directory the recipe's `profile.json` names its file in, or undefined when the command was given none. */
  readonly profiles: string | undefined;
  /** How captures are made, or undefined when the command was given no way to make them. */
  readonly capture: Capturer | undefined;
  readonly write: (next: RunRecord) => Promise<void>;
  readonly current: () => RunRecord;
}

/** What the step answers the command: the run blocked, with why; the run's budget ended it, with why (the coach step did not
 * fit, or its attempt passed the budget: what it returned is used no further, PEX-REQ-050); the candidate left unassessed, with
 * why no coach attempt was started; or nothing, when its one assessment is recorded. */
export type CoachOutcome = { readonly blocked: string } | { readonly exhausted: string } | { readonly unassessed: string } | Record<string, never>;

const encoder = new TextEncoder();
const text = (value: string): Uint8Array => encoder.encode(value);

/** The design profile the recipe names, when its file reads and matches the digest the recipe names; else Unknown with why. */
async function readProfile(recipe: readonly RecipeFile[], profiles: string | undefined): Promise<{ readonly reference: ProfileReference; readonly bytes: Uint8Array } | Unknown> {
  const file = recipe.find((entry) => entry.path === PROFILE_REFERENCE);
  const reference = readProfileReference(file === undefined ? undefined : decodeUtf8(file.bytes));
  if ('fault' in reference) return unknownBecause(reference.fault);
  if (profiles === undefined) return unknownBecause('the command was given no directory to read the design profile from');
  const bytes = await readBounded(path.join(profiles, reference.file), PROFILE_LIMIT).catch(() => undefined);
  if (bytes === undefined || bytes === 'not-a-file') return unknownBecause(`the design profile ${reference.file} cannot be read as a regular file`);
  if (bytes === 'over') return unknownBecause(`the design profile ${reference.file} holds more than ${PROFILE_LIMIT} bytes`);
  if (digest(bytes) !== reference.sha256) {
    return unknownBecause(`the design profile ${reference.file} does not match the digest the recipe names for version ${reference.version}`);
  }
  return { reference, bytes };
}

/** Every regular file of the published site, by its path under `site/`, read through real directories only (review S1). */
async function siteFiles(site: string): Promise<FileToBuild[]> {
  return (await siteRegularFiles(site)).map(({ name, bytes }) => ({ path: `${SITE_DIRECTORY}/${name}`, bytes }));
}

/** The captures of the packet: the views the route names, each with its file, or why there is none. */
async function makeCaptures(input: CoachInput, count: number): Promise<{ readonly outcomes: readonly CaptureOutcome[] | Unknown; readonly files: FileToBuild[] }> {
  const route = input.current().candidates.find((entry) => entry.identity === input.published.candidate)?.route ?? [];
  const targets = captureTargets(route, count);
  if (targets.length === 0) return { outcomes: [], files: [] };
  if (input.capture === undefined) return { outcomes: unknownBecause('the command was given no way to make captures'), files: [] };
  // Short, because the browser's socket lies under it (`capture.ts`).
  const scratch = path.join(input.out, 'work', 'cap');
  await mkdir(path.dirname(scratch), { recursive: true });
  // The browser is handed only files publication and the command wrote, each read again where it was written and checked against
  // the digest of what was written, at the moment it is handed over: the stop's audit of the site, made per file when it matters
  // (syzygy-x0j4.31, `capture.ts`).
  const captured = await input.capture({ site: input.published.directory, targets, files: input.published.site, scratch });
  if ('unknown' in captured) return { outcomes: captured, files: [] };
  const files: FileToBuild[] = [];
  const outcomes = captured.map((entry, at): CaptureOutcome => {
    if ('unknown' in entry) return { target: entry.target, unknown: entry.unknown };
    const file = `${CAPTURES_DIRECTORY}/${at + 1}.json`;
    files.push({ path: file, bytes: text(entry.text) });
    return { target: entry.target, file };
  });
  return { outcomes, files };
}

/** The kept copy of `name` from an attempt's `out/`, as intake kept it: its bytes; withheld by the screen, with its digest; or
 * not returned. */
async function keptFile(input: Pick<CoachInput, 'current' | 'out'>, attempt: string, kept: readonly string[], name: string, limit: number): Promise<
  { readonly bytes: Uint8Array } | { readonly withheld: string; readonly sha256: string | Unknown } | { readonly unread: string }
> {
  const redaction = input.current().redactions.find((entry) => entry.attempt === attempt && entry.file === name && entry.item === 'body');
  if (redaction !== undefined) {
    return { withheld: redaction.class === 'excluded-artifact' ? 'it matched the secret-detection policy' : 'it could not be screened', sha256: redaction.sha256 };
  }
  if (!kept.includes(name)) return { unread: `the attempt returned no out/${name}` };
  const bytes = await readBounded(path.join(input.out, 'candidates', attempt, name), limit);
  if (bytes === 'over') return { unread: `its out/${name} holds more than ${limit} bytes` };
  return bytes === 'not-a-file' ? { unread: `its out/${name} is not a regular file` } : { bytes };
}

/** The coach attempt, its assessment taken in. */
export async function coachStep(input: CoachInput): Promise<CoachOutcome> {
  if (input.recipe === undefined) return { unassessed: 'the recipe could not be read, so no coach attempt was started' };
  const settings = readStepSettings(input.recipe.find((file) => file.path === SETTINGS_FILE)?.bytes, input.run.record().configuration.budget.measure);
  if ('fault' in settings) return { unassessed: `no coach attempt was started: ${settings.fault}` };
  // The budget first: a coach that will not start is handed nothing, so no capture is made or recorded for it (PEX-REQ-050).
  const fits = withinBudget(input.run, settings, 'coach');
  if (fits !== undefined) return fits;
  const { candidate, pages } = input.published;
  const profile = await readProfile(input.recipe, input.profiles);
  const site = await siteFiles(input.published.directory);
  const captures = await makeCaptures(input, settings.captures);
  // Each view's outcome is kept in the record, an empty list when the route named none: the working directory that holds the
  // captures is removed after intake (syzygy-x0j4.35).
  await input.run.recordCaptures({ attempt: input.attempt, candidate, outcomes: captures.outcomes });
  const record = input.current();
  const files: FileToBuild[] = [
    {
      path: HANDOVER_FILE,
      bytes: text(coachHandover({
        attempt: input.attempt,
        pages,
        dimensions: settings.dimensions,
        profile: 'unknown' in profile ? profile : profile.reference,
        captures: captures.outcomes,
        captureCount: settings.captures,
        repairsPerRound: settings.bounds.repairsPerRound,
      })),
    },
    ...COACH_RECIPE_FILES.flatMap((name) => input.recipe!.filter((file) => file.path === name).map((file) => ({ path: `recipe/${name}`, bytes: file.bytes }))),
    ...('unknown' in profile ? [] : [{ path: PROFILE_FILE, bytes: profile.bytes }]),
    ...site,
    { path: CHECKS_FILE, bytes: text(coachChecks(record, candidate)) },
    { path: RELATIONSHIPS_FILE, bytes: text(earlierRelationships(record)) },
    { path: CAPTURES_FILE, bytes: text(capturesList(captures.outcomes)) },
    ...captures.files,
  ];
  const ended = await runAttempt(input.run, input.launcher, {
    attempt: input.attempt, role: 'coach', files, settings, noun: 'the coach attempt', noResult: 'an invalid assessment',
  });
  const result = 'coachEvidence' in ended ? ended.coachEvidence : ended;
  if ('blocked' in result || 'exhausted' in result) return result;
  const returned: ReturnedAssessment = 'noResult' in result
    ? { unread: result.noResult }
    : await keptFile(input, input.attempt, result.kept, ASSESSMENT_FILE, ASSESSMENT_LIMIT);
  // The captures the coach was handed: those made, less any the screen withheld as the working directory was built.
  const withheld = new Set(input.current().redactions.filter((entry) => entry.attempt === input.attempt).map((entry) => entry.file));
  const handed = 'unknown' in captures.outcomes ? []
    : captures.outcomes.flatMap((outcome) => ('file' in outcome && !withheld.has(outcome.file) ? [viewName(outcome.target)] : []));
  // The views whose capture holds a drawing in view (syzygy-x0j4.33); intake counts only those also handed.
  const captureText = new Map(captures.files.map((file) => [file.path, new TextDecoder().decode(file.bytes)]));
  const drawings = 'unknown' in captures.outcomes ? []
    : captures.outcomes.flatMap((outcome) => ('file' in outcome && holdsDrawing(captureText.get(outcome.file) ?? '') ? [viewName(outcome.target)] : []));
  const taken = takeInAssessment(input.current(), {
    candidate,
    attempt: input.attempt,
    origin: input.launcher.origin === 'stand-in' ? 'stand-in' : 'session',
    pages,
    figures: input.published.figures,
    settings,
    captures: handed,
    drawings,
    returned,
  });
  if ('fault' in taken) throw new Error(taken.fault);
  await input.write(taken.record);

  // Stop before the loop can compare the candidate or hand any proposal to another session.
  if ('blocked' in ended) return { blocked: ended.blocked };
  return 'exhausted' in ended ? { exhausted: ended.exhausted } : {};
}

/** The escalation's answer, for the repair hand-over: its text as kept, when one was. */
export type EscalationOutcome = { readonly blocked: string } | { readonly exhausted: string } | { readonly answer: string | undefined };

/** The run's one escalation (PEX-REQ-050), asked on the way to a repair round: one attempt handed the question and the kept
 * candidate's staged site, its answer recorded with the assessment that asked it. */
export async function escalationStep(input: {
  readonly run: PreparedRun;
  readonly launcher: SessionLauncher;
  readonly out: string;
  readonly recipe: readonly RecipeFile[] | undefined;
  readonly candidate: string;
  readonly question: string;
  readonly pages: readonly string[];
  readonly directory: string;
  readonly write: (next: RunRecord) => Promise<void>;
  readonly current: () => RunRecord;
}): Promise<EscalationOutcome> {
  const settings = readStepSettings(input.recipe?.find((file) => file.path === SETTINGS_FILE)?.bytes, input.run.record().configuration.budget.measure);
  if ('fault' in settings) throw new Error(`an escalation is owed, though the recipe's settings cannot be read: ${settings.fault}`);
  const site = await siteFiles(input.directory);
  const asked = await runAttempt(input.run, input.launcher, {
    attempt: ESCALATION_ATTEMPT,
    role: 'escalation',
    files: [{ path: HANDOVER_FILE, bytes: text(escalationHandover(ESCALATION_ATTEMPT, input.question, input.pages)) }, ...site],
    settings,
    noun: 'the escalation attempt',
    noResult: 'no answer',
  });
  if ('blocked' in asked) return { blocked: asked.blocked };
  if ('exhausted' in asked) return { exhausted: asked.exhausted };
  let answer: { readonly file: string; readonly sha256: string } | Unknown;
  let answerText: string | undefined;
  if ('noResult' in asked) answer = unknownBecause(asked.noResult);
  else {
    const kept = await keptFile(input, ESCALATION_ATTEMPT, asked.kept, ANSWER_FILE, ASSESSMENT_LIMIT);
    if ('bytes' in kept) answerText = decodeUtf8(kept.bytes);
    answer = 'bytes' in kept
      ? { file: `candidates/${ESCALATION_ATTEMPT}/${ANSWER_FILE}`, sha256: digest(kept.bytes) }
      : unknownBecause('withheld' in kept ? `the answer was withheld by screening before it was read: ${kept.withheld}` : `no answer was read: ${kept.unread}`);
  }
  const recorded = recordEscalation(input.current(), { candidate: input.candidate, attempt: ESCALATION_ATTEMPT, question: input.question, answer });
  if ('fault' in recorded) throw new Error(recorded.fault);
  await input.write(recorded.record);
  return { answer: answerText };
}
