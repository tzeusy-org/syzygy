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
import { dependencies, readJson, runExplain, scratchWithSubject, sha256Hex, writeDeclaration } from './fixtures.testkit.js';
import { loadDeclaredPolicy } from './screening-policy.js';
import { CANDIDATE, writeAssessingRecipe } from './assessment-fixtures.testkit.js';
import { directoryFiles, steppingClock } from './sessions.testkit.js';
import { standInLauncher, type SessionLauncher } from './session-runner.js';
import type { PublishedRun } from './publication-fixtures.testkit.js';

/** The checker's design profile, and its digest computed here, so the recipe names it. */
export const FIXTURE_PROFILE = '# Fixture design profile, version 1\n\nA score of 4 is a site a newcomer follows without help.\n';
/** The checker's stand-in layout capture of `target`: one heading's box and text. */
export function standInLayout(target: CaptureTarget): string {
  const view = target.fragment === null ? target.page : `${target.page}#${target.fragment}`;
  return `${JSON.stringify({ format: 'polaris-explanation/layout-capture/1', view, elements: [{ text: `stand-in layout of ${view} at ${target.viewport}`, depth: 1, box: [8, 8, 300, 20], fontSize: '16px', color: 'rgb(0, 0, 0)' }] })}\n`;
}
/** A declaration whose one provider takes every class a coach packet holds. */
export const WIDE = '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation","derived-composites"]}]}\n';

/** A recipe that can publish, judge an assessment and hand a coach its packet: the scorecard recipe, with coach instructions,
 * reader tasks, conventions and a `profile.json` naming the checker's profile by `digest` (its true digest unless given). */
export function writeCoachRecipe(scratch: string, options: { readonly escalations?: number; readonly captures?: number; readonly profileDigest?: string; readonly profileReference?: string | null } = {}): string {
  const directory = writeAssessingRecipe(scratch);
  writeFileSync(join(directory, 'coach.md'), 'fixture coach instructions\n');
  writeFileSync(join(directory, 'reader-tasks.md'), 'fixture reader tasks\n');
  writeFileSync(join(directory, 'conventions.md'), 'fixture conventions\n');
  const settings = readJson(join(directory, 'settings.json'));
  writeFileSync(join(directory, 'settings.json'), `${JSON.stringify({
    ...settings,
    bounds: { ...(settings['bounds'] as object), escalations: options.escalations ?? 1 },
    captures: options.captures ?? 3,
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
      seen.push({ attempt: request.attempt, role: request.role, files, texts });
      return inner.launch(request);
    },
  };
}

/** A capturer that hands back the checker's stand-in layout capture for every view, or `answer` when given; it records each request. */
export function standInCapturer(requests: { site: string; views: string[]; scratch: string }[], answer?: (views: Parameters<Capturer>[0]) => readonly Captured[] | { readonly unknown: string }): Capturer {
  return async (request) => {
    requests.push({ site: request.site, views: request.targets.map((target) => `${target.page}${target.fragment === null ? '' : `#${target.fragment}`} ${target.viewport}`), scratch: request.scratch });
    return answer?.(request) ?? request.targets.map((target) => ({ target, text: standInLayout(target) }));
  };
}

export interface CoachedRun extends PublishedRun {
  readonly seen: readonly SeenStart[];
  readonly captures: readonly { site: string; views: string[]; scratch: string }[];
  readonly scratch: string;
}

/** Runs the command on the fixture subject with `CANDIDATE` as the stand-in author's result, a stand-in coach whose
 * `out/assessment.json` is `coach` (no `coach/` at all when undefined; a `coach/` with no `out/` when null), and a stand-in
 * escalation whose `out/answer.md` is `answer` (none when undefined). */
export async function runCoached(options: {
  readonly coach?: string | null;
  readonly answer?: string;
  readonly recipe?: Parameters<typeof writeCoachRecipe>[1];
  readonly profile?: string;
  readonly capture?: Capturer | 'none';
  readonly keep?: readonly string[];
  /** The stand-in author's result, when not `CANDIDATE`. */
  readonly candidate?: Readonly<Record<string, string>>;
}): Promise<CoachedRun> {
  const { scratch, subject } = scratchWithSubject();
  const out = join(scratch, 'out');
  const recipe = writeCoachRecipe(scratch, options.recipe);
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
  const seen: SeenStart[] = [];
  const captures: { site: string; views: string[]; scratch: string }[] = [];
  const base = dependencies(() => loadDeclaredPolicy());
  const args = ['--repo', subject, '--commit', 'HEAD~1', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', '1000', '--recipe', recipe, '--stand-in', standIn];
  const result = await runExplain(args, {
    ...base,
    now: steppingClock(),
    launcher: (directory) => watchedLauncher(directory!, seen, options.keep ?? []),
    profiles,
    ...(options.capture === 'none' ? {} : { capture: options.capture ?? standInCapturer(captures) }),
  });
  return { result, out, site: join(out, 'site'), recipe, record: readJson(join(out, 'run-record.json')), subject, seen, captures, scratch };
}

