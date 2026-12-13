// Inputs for the conformance tests of the coach's packet and the escalation (syzygy-x0j4.5.2, tasks 2.6 and 2.7). Fixtures
// supply inputs only; every expected value is a literal in the test that states it (`tasks.md`, AC-2).
//
// - The fixture candidate of the scorecard tests (`assessment-fixtures.testkit.ts`) is the stand-in author's result; the coach
//   and the escalation are stand-in sessions on the stand-in launcher (`--stand-in <dir>`, `design.md`, "The sessions"), whose
//   recorded `coach/out/` and `escalation/out/` are the checker's, written before the run. Nothing reaches a provider.
// - The checker's launcher wraps the stand-in launcher and keeps what each attempt's working directory held when it started:
//   every file's digest, and the text of each file it is asked to keep.
// - The captures are the checker's own layout-capture text (`standInLayout`), handed in by a stand-in capturer, so no browser
//   runs here.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { CaptureTarget } from '@syzygy/polaris-explanation';
import type { Captured, Capturer } from './capture.js';
import { productionDependencies, type SessionStep } from './command.js';
import { dependencies, readJson, runExplain, scratchWithSubject, sha256Hex, writeDeclaration } from './fixtures.testkit.js';
import { loadDeclaredPolicy } from './screening-policy.js';
import { CANDIDATE, writeAssessingRecipe } from './assessment-fixtures.testkit.js';
import { directoryFiles, steppingClock } from './sessions.testkit.js';
import { standInLauncher, type LaunchRequest, type SessionLauncher } from './session-runner.js';
import type { PublishedRun } from './publication-fixtures.testkit.js';

/** The checker's design profile, and its digest computed here, so the recipe names it. */
export const FIXTURE_PROFILE = '# Fixture design profile, version 1\n\nA score of 4 is a site a newcomer follows without help.\n';
/** The checker's stand-in layout capture of `target`: one heading's box and text. */
export function standInLayout(target: CaptureTarget): string {
  const view = target.fragment === null ? target.page : `${target.page}#${target.fragment}`;
  return `${JSON.stringify({ format: 'polaris-explanation/layout-capture/1', view, elements: [{ text: `stand-in layout of ${view} at ${target.viewport}`, depth: 1, box: [8, 8, 300, 20], fontSize: '16px', color: 'rgb(0, 0, 0)' }] })}\n`;
}
/** The checker's stand-in layout capture of `target` with a drawing in view: an `svg` element and its label within a figure the
 * shell reads as one, so a visual score may rest on it (syzygy-x0j4.33). */
export function standInDrawingLayout(target: CaptureTarget): string {
  const view = target.fragment === null ? target.page : `${target.page}#${target.fragment}`;
  return `${JSON.stringify({ format: 'polaris-explanation/layout-capture/1', view, elements: [
    { element: 'figure', markedFigure: true, depth: 2, box: [0, 0, 400, 300], fontSize: '16px', color: 'rgb(0, 0, 0)' },
    { element: 'svg', depth: 4, box: [8, 8, 160, 80], fontSize: '16px', color: 'rgb(0, 0, 0)', fill: 'rgb(0, 0, 0)' },
    { text: 'start', depth: 6, box: [16, 40, 30, 16], fontSize: '16px', color: 'rgb(0, 0, 0)' },
  ] })}\n`;
}

/** A declaration whose one provider takes every class a coach packet holds. */
export const WIDE = '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation","derived-composites"]}]}\n';

/** A recipe that can publish, judge an assessment and hand a coach its packet: the scorecard recipe, with coach instructions,
 * reader tasks, conventions and a `profile.json` naming the checker's profile by `digest` (its true digest unless given). */
export function writeCoachRecipe(scratch: string, options: { readonly omitElement?: string; readonly repairRounds?: number; readonly escalations?: number; readonly captures?: number; readonly profileDigest?: string; readonly profileReference?: string | null; readonly coachModel?: string } = {}): string {
  const directory = writeAssessingRecipe(scratch);
  if (options.omitElement !== undefined) {
    const path = join(directory, 'constructs.json');
    const list = readJson(path) as { html: { elements: Record<string, string[]> } };
    delete list.html.elements[options.omitElement];
    writeFileSync(path, JSON.stringify(list));
  }
  writeFileSync(join(directory, 'coach.md'), 'fixture coach instructions\n');
  writeFileSync(join(directory, 'reader-tasks.md'), 'fixture reader tasks\n');
  writeFileSync(join(directory, 'conventions.md'), 'fixture conventions\n');
  const settings = readJson(join(directory, 'settings.json'));
  writeFileSync(join(directory, 'settings.json'), `${JSON.stringify({
    ...settings,
    bounds: { ...(settings['bounds'] as object), repairRounds: options.repairRounds ?? 2, escalations: options.escalations ?? 1 },
    captures: options.captures ?? 3,
    ...(options.coachModel === undefined ? {} : {
      sessions: { ...(settings['sessions'] as object), coach: { wallClockSeconds: 60, maxTurns: 5, model: options.coachModel } },
    }),
  }, null, 2)}\n`);
  if (options.profileReference !== null) {
    writeFileSync(join(directory, 'profile.json'), options.profileReference ?? `${JSON.stringify({
      format: 'polaris-explanation/profile-reference/1',
      version: 1,
      file: 'FIXTURE-PROFILE.md',
      sha256: options.profileDigest ?? sha256Hex(Buffer.from(FIXTURE_PROFILE)),
    }, null, 2)}\n`);
  }
  return directory;
}

/** What one attempt's working directory held when it started, as the checker's launcher saw it. */
export interface SeenStart {
  readonly attempt: string;
  readonly role: string;
  readonly files: Readonly<Record<string, string>>;
  readonly texts: Readonly<Record<string, string>>;
  readonly view: string | undefined;
}

/** The stand-in launcher, watched: each start's files and the text of each file named in `keep`. */
export function watchedLauncher(standIn: string, seen: SeenStart[], keep: readonly string[]): SessionLauncher {
  const inner = standInLauncher(standIn);
  return {
    ...inner,
    async launch(request) {
      const files = directoryFiles(request.directory);
      const texts: Record<string, string> = {};
      for (const name of keep) if (name in files) texts[name] = readFileSync(join(request.directory, name), 'utf8');
      seen.push({ attempt: request.attempt, role: request.role, files, texts, view: request.view });
      return inner.launch(request);
    },
  };
}

/** One request a stand-in capturer saw: the site, the views, the audited files it may hand a browser (by path, with digests), and
 * the scratch directory. */
export interface SeenCapture {
  site: string;
  views: string[];
  files: Readonly<Record<string, string>>;
  scratch: string;
}

/** A capturer that hands back the checker's stand-in layout capture for every view, or `answer` when given; it records each request. */
export function standInCapturer(requests: SeenCapture[], answer?: (views: Parameters<Capturer>[0]) => readonly Captured[] | { readonly unknown: string }): Capturer {
  return async (request) => {
    requests.push({
      site: request.site,
      views: request.targets.map((target) => `${target.page}${target.fragment === null ? '' : `#${target.fragment}`} ${target.viewport}`),
      files: request.files,
      scratch: request.scratch,
    });
    return answer?.(request) ?? request.targets.map((target) => ({ target, text: standInLayout(target) }));
  };
}

/** The checker's stand-in for a real launcher (`--live`): the recorded results under `directory`, launched as a session would be,
 * with a provider and with no `recorded` (a real launcher runs every step), each start kept in `seen`. */
export function liveStandIn(
  directory: string,
  seen: SeenStart[],
  keep: readonly string[],
  preflights?: { readonly output: string; readonly view: boolean }[],
): SessionLauncher {
  const watched = watchedLauncher(directory, seen, keep);
  return {
    provider: 'fixture-provider',
    origin: 'author-session',
    ...(preflights === undefined ? {} : {
      async preflight(output, view = false) {
        preflights.push({ output, view });
        return undefined;
      },
    }),
    launch: (request) => watched.launch(request),
  };
}

export interface CoachedRun extends PublishedRun {
  readonly seen: readonly SeenStart[];
  /** The starts on the checker's live launcher (`--live`), apart from the stand-in's. */
  readonly liveSeen: readonly SeenStart[];
  /** Each preflight call made on the checker's live launcher, in order. */
  readonly livePreflights: readonly { readonly output: string; readonly view: boolean }[];
  readonly captures: readonly SeenCapture[];
  readonly scratch: string;
  /** The run record as it stood on disk when each attempt started, by attempt, read by the checker's launcher. */
  readonly recordsAtStart: readonly { readonly attempt: string; readonly record: Record<string, unknown> }[];
}

/** Runs the command on the fixture subject with `CANDIDATE` as the stand-in author's result, a stand-in coach whose
 * `out/assessment.json` is `coach` (no `coach/` at all when undefined; a `coach/` with no `out/` when null), a stand-in
 * escalation whose `out/answer.md` is `answer` (none when undefined), and a stand-in repair whose `out/` holds `repair` (no
 * `repair/` at all when undefined, so the loop ends with no repair step; a `repair/` with no `out/` when null). `attempts` adds
 * files under the stand-in directory by path, for a recording of one attempt (`coach-2/out/assessment.json`). */
export async function runCoached(options: {
  readonly coach?: string | null;
  readonly answer?: string;
  /** Omit --recipe to exercise the shipped recipe. Other fixtures select two rounds unless overridden. */
  readonly recipe?: Parameters<typeof writeCoachRecipe>[1] | 'default';
  readonly profile?: string;
  readonly capture?: Capturer | 'none';
  readonly keep?: readonly string[];
  /** The stand-in author's result, when not `CANDIDATE`. */
  readonly candidate?: Readonly<Record<string, string>>;
  /** `--live`'s value, and what the checker's live launcher returns for the coach and the escalation. */
  readonly live?: {
    readonly roles: string;
    readonly coach?: string;
    readonly answer?: string;
    readonly repair?: Readonly<Record<string, string>>;
    /** Further live stand-in files, by path under the live stand-in directory (`coach-2/out/assessment.json`). */
    readonly attempts?: Readonly<Record<string, string>>;
  };
  /** Hook run inside the launcher's `launch` after the attempt's recording is copied, for tests that mutate the clone between or during attempts. */
  readonly onLaunch?: (request: LaunchRequest, subject: string) => void;
  /** Arguments after the fixture's own (`--budget-measure`, for one). */
  readonly args?: readonly string[];
  /** The command's session step in place of the author step (`deps.sessions`). */
  readonly sessions?: SessionStep;
  /** The run's `--budget`; 100000 output tokens for fixtures, 1000000 for the shipped recipe unless given. */
  readonly budget?: string;
  /** The tool's recorded result (`<role>/result.json`) for each stand-in step given, as the stand-in reports it. */
  readonly results?: Partial<Readonly<Record<string, unknown>>>;
  /** The stand-in repair's result: the repaired site's files, by path under `out/`. */
  readonly repair?: Readonly<Record<string, string>> | null;
  /** Further stand-in files, by path under the stand-in directory. */
  readonly attempts?: Readonly<Record<string, string>>;
  /** The commit to pin, `HEAD~1` unless given, and the subject clone of an earlier run, when this run is to read the same one. */
  readonly commit?: string;
  readonly subject?: string;
}): Promise<CoachedRun> {
  const fresh = scratchWithSubject();
  const scratch = fresh.scratch;
  const subject = options.subject ?? fresh.subject;
  const out = join(scratch, 'out');
  const recipe = options.recipe === 'default' ? productionDependencies().defaultRecipe : writeCoachRecipe(scratch, options.recipe);
  const profiles = join(scratch, 'profiles');
  mkdirSync(profiles, { recursive: true });
  writeFileSync(join(profiles, 'FIXTURE-PROFILE.md'), options.profile ?? FIXTURE_PROFILE);
  const standIn = join(scratch, 'stand-in');
  const write = (file: string, text: string): void => {
    mkdirSync(dirname(join(standIn, file)), { recursive: true });
    writeFileSync(join(standIn, file), text);
  };
  for (const [name, text] of Object.entries(options.candidate ?? CANDIDATE)) write(`author/out/${name}`, text);
  if (options.coach !== undefined) {
    mkdirSync(join(standIn, 'coach'), { recursive: true });
    if (options.coach !== null) write('coach/out/assessment.json', options.coach);
  }
  if (options.answer !== undefined) write('escalation/out/answer.md', options.answer);
  if (options.repair !== undefined) {
    mkdirSync(join(standIn, 'repair'), { recursive: true });
    for (const [name, text] of Object.entries(options.repair ?? {})) write(`repair/out/${name}`, text);
  }
  for (const [file, text] of Object.entries(options.attempts ?? {})) write(file, text);
  for (const [role, result] of Object.entries(options.results ?? {})) write(`${role}/result.json`, typeof result === 'string' ? result : JSON.stringify(result));
  const liveDirectory = join(scratch, 'live');
  const writeLive = (file: string, text: string): void => {
    mkdirSync(dirname(join(liveDirectory, file)), { recursive: true });
    writeFileSync(join(liveDirectory, file), text);
  };
  if (options.live?.coach !== undefined) writeLive('coach/out/assessment.json', options.live.coach);
  if (options.live?.answer !== undefined) writeLive('escalation/out/answer.md', options.live.answer);
  for (const [name, text] of Object.entries(options.live?.repair ?? {})) writeLive(`repair/out/${name}`, text);
  for (const [file, text] of Object.entries(options.live?.attempts ?? {})) writeLive(file, text);
  const liveSeen: SeenStart[] = [];
  const livePreflights: { output: string; view: boolean }[] = [];
  const recordsAtStart: { attempt: string; record: Record<string, unknown> }[] = [];
  // Each launch first reads the run record as it stands on disk, so the checker sees what was recorded before the attempt began.
  const recording = (launcher: SessionLauncher): SessionLauncher => ({
    ...launcher,
    launch: async (request) => {
      recordsAtStart.push({ attempt: request.attempt, record: readJson(join(out, 'run-record.json')) });
      const launched = await launcher.launch(request);
      options.onLaunch?.(request, subject);
      return launched;
    },
  });
  const seen: SeenStart[] = [];
  const captures: SeenCapture[] = [];
  const base = dependencies(() => loadDeclaredPolicy());
  const args = ['--repo', subject, '--commit', options.commit ?? 'HEAD~1', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', options.budget ?? (options.recipe === 'default' ? '1000000' : '100000'),
    ...(options.recipe === 'default' ? [] : ['--recipe', recipe]), '--stand-in', standIn,
    ...(options.live === undefined ? [] : ['--live', options.live.roles]), ...(options.args ?? [])];
  const result = await runExplain(args, {
    ...base,
    defaultRecipe: recipe,
    now: steppingClock(),
    launcher: (directory) => recording(directory === null ? liveStandIn(liveDirectory, liveSeen, options.keep ?? [], livePreflights) : watchedLauncher(directory, seen, options.keep ?? [])),
    profiles,
    ...(options.capture === 'none' ? {} : { capture: options.capture ?? standInCapturer(captures) }),
    ...(options.sessions === undefined ? {} : { sessions: options.sessions }),
  });
  return { result, out, site: join(out, 'site'), recipe, record: readJson(join(out, 'run-record.json')), subject, seen, liveSeen, livePreflights, captures, scratch, recordsAtStart };
}

