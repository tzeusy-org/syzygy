// `syzygy explain`, the composition root of polaris-explanation (`design.md`, "The command"): a batch command that reads its
// inputs, runs once and exits. It asks no question and takes no consent. The pure core (@syzygy/polaris-explanation) decides;
// this module reads the clone's objects, the declaration and the recipe, writes the output directory and reads the clock.
//
// A run prepares the source (syzygy-x0j4.4.1: tasks 1.0, 1.1, 1.14, 1.15): it pins the commit, screens each file under the
// declared policy (`screening-policy.ts`, task 1.2), records the admitted set and the exclusions, and records the raw-read
// disclosure (task 1.4). A session step, when one is given, then works through the prepared run (`egress.ts`): working
// directories, the one egress choke point (task 1.3) and the screened intake of what an attempt hands back. The author step
// (`session-runner.ts`, tasks 1.17 and 1.18) starts one author attempt, a stand-in's recorded result under `--stand-in` and the
// installed agent tool otherwise, records it, and keeps its screened result under `candidates/author-1/`; the run publishes
// that kept result and records the candidate and its checks (syzygy-x0j4.4.3: tasks 1.6 to 1.9, `publish-step.ts`). With no
// author step, a stand-in's recorded result is published directly. The default assesses the first draft once. Only an
// explicitly selected recipe can permit a repair round, and only an eligible round can ask an escalation question.
// At the stop the site's shell pages and the manifest are written and the run record closed. A stand-in
// starts a coach attempt only when it records one (`<stand-in>/coach/`). With no launcher, a coach's recorded result handed in
// with `--stand-in` (`<stand-in>/coach/out/assessment.json`) is screened and taken in directly (syzygy-x0j4.5.1,
// `assessment.ts`). `--live <roles>` beside `--stand-in` starts real sessions for the steps it names and stands in for the rest,
// so a recorded candidate can be assessed by a real coach (the M2-B calibration, tasks 2.4 and 2.5). A missing or unreadable policy stops the run before it reads any source (PEX-REQ-002).
//
// Exit status: 0 when a run stops with any of the five stop reasons (it prints the reason, and the run record's digest as its
// last line); 2 on a refused start, which creates nothing; 1 on the command's own fault, which leaves the record incomplete.
import { lstat, open, readFile, readdir, rename, mkdir, rm } from 'node:fs/promises';
import * as path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  CONSTRUCTS_FILE,
  SOURCE_PAGE,
  closeUnreached,
  effectiveRepairLimit,
  openRunRecord,
  prepareSource,
  readConstructList,
  readDeclaration,
  recipeIdentity,
  renderManifest,
  renderSourcePage,
  screenGenerated,
  serializeRunRecord,
  stopRunRecord,
  decideStop,
  ASSESSMENT_FILE,
  NOT_ASSESSED,
  SETTINGS_FILE,
  readSettings,
  takeInAssessment,
  unobservedDimensions,
  unknownBecause,
  type ReturnedAssessment,
  type AdmittedSource,
  DISCLOSURE_PAGE,
  authorshipStatement,
  discloseRawRead,
  renderDisclosurePage,
  type CandidateOrigin,
  type DeclarationReading,
  type DeclaredPolicy,
  type RecipeFile,
  type RunRecord,
  type SourceScreen,
  STEP_ROLES,
  USAGE_MEASURES,
  checkLinks,
  type LinkResult,
  type RecordedCheck,
  type StepRole,
} from '@syzygy/polaris-explanation';
import { isArgvFault, readArgv } from '../argv.js';
import { resolvePathIntent } from '../path-intent.js';
import { readPinnedTree, resolvePin } from './git-source.js';
import { isWithin, judgeOutputDirectory } from './output-directory.js';
import { readBounded, realDirectory } from './held-read.js';
import { STAND_IN_AUTHOR_OUT, publishCandidate, readAuthorOut, stagedSite, writeSiteFiles } from './publish-step.js';
import { runLoop, type PublishedCandidate } from './loop-step.js';
import { browserCapturer, findCaptureBrowser, type Capturer } from './capture.js';
import { auditSite, realDirectoryUnder } from './site-audit.js';
import { ASSESSMENT_LIMIT, coachStep } from './coach-step.js';
import { openPreparedRun, screenGeneratedFiles, type PreparedRun } from './egress.js';
import { loadDeclaredPolicy } from './screening-policy.js';
import { authorStep, realLauncher, standInLauncher, type SessionLauncher } from './session-runner.js';

/** Why a stand-in's authorship statement names no provider: it was handed in, and no session was sent. */
const STAND_IN_PROVIDER = 'the candidate is a stand-in handed in with --stand-in: no session was sent, so no provider is known to have composed it';

export interface ExplainIo {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
}

/** A screen for the subject's files and, from the declared policy, the policy itself, which also screens generated text and
 * classifies content; a stand-in screen comes without it, and then no generated text passes and no class is recorded. */
export type PolicyLoad = { readonly screen: SourceScreen; readonly policy?: DeclaredPolicy } | { readonly unreadable: string; readonly identity?: string };

/** What a session step answers: blocked, with why; why it leaves nothing to publish; the attempt whose kept result the run
 * publishes, and where that result came from; or nothing. */
export type SessionStep = (run: PreparedRun) => Promise<{
  readonly blocked?: string;
  /** Why the run's budget ended it (PEX-REQ-050): a step it could not take, or an attempt that passed it. */
  readonly exhausted?: string;
  readonly unpublished?: string;
  readonly authored?: { readonly attempt: string; readonly origin: CandidateOrigin };
} | undefined>;

export interface ExplainDependencies {
  /** The clock: the one instant source of a run. */
  readonly now: () => string;
  /** The screening policy declared under SEC-5, or why it cannot be read (PEX-REQ-002). */
  readonly loadScreeningPolicy: () => Promise<PolicyLoad>;
  /** The recipe shipped in the package, used when `--recipe` is not given. */
  readonly defaultRecipe: string;
  /** The session step, run after preparation, in place of the author step a launcher gives (tests of the egress seam). */
  readonly sessions?: SessionStep;
  /** How the author step launches its attempt: a stand-in when `--stand-in` is given, else the real agent tool (`session-runner.ts`).
   * The coach and escalation attempts launch on the same launcher. A step `--live` names launches on the launcher given no
   * stand-in. */
  readonly launcher?: (standIn: string | null) => SessionLauncher;
  /** The directory the recipe's `profile.json` names the design profile in; without it the coach is handed no profile, and told
   * why. */
  readonly profiles?: string;
  /** How the coach's captures are made; without it the packet holds none, and says why (`capture.ts`). */
  readonly capture?: Capturer;
}

export function productionDependencies(): ExplainDependencies {
  return {
    now: () => new Date().toISOString(),
    loadScreeningPolicy: () => loadDeclaredPolicy(),
    defaultRecipe: fileURLToPath(new URL('../../../../packages/polaris-explanation/recipe/', import.meta.url)),
    launcher: (standIn) => (standIn === null ? realLauncher() : standInLauncher(standIn)),
    profiles: fileURLToPath(new URL('../../../../docs/polaris-explanation/', import.meta.url)),
    // The browser is looked for when a capture is asked for, not when the dependencies are made.
    capture: (request) => browserCapturer(findCaptureBrowser())(request),
  };
}

const USAGE = `syzygy explain — explain one repository at one pinned commit (polaris-explanation 0.2.14)

Usage: node apps/syzygy/dist/main.js explain --repo <path> --commit <revision> --out <dir>
         --declaration <file> --budget <number> [--budget-measure <name>] [--recipe <dir>] [--stand-in <dir> [--live <roles>]]
         [--admitted-only]

  --repo <path>            a local clone; nothing is fetched or cloned
  --commit <revision>      resolved in that clone to exactly one commit, the pin
  --out <dir>              the output directory: absent or empty, outside every repository, one per run
  --declaration <file>     the run's declaration of providers and content classes, outside the output directory
  --budget <number>        the run's budget, in one usage measure
  --budget-measure <name>  that measure, one the session tool reports and the recipe's ceilings name: input-tokens,
                           output-tokens, cache-creation-input-tokens or cache-read-input-tokens (default: output-tokens)
  --recipe <dir>           select a recipe to allow repairs (settings.json bounds.repairRounds, capped at two)
                           default: assess one draft and record proposals without repair or escalation
  --stand-in <dir>         recorded session results used in place of real sessions
  --live <roles>           with --stand-in: the steps (author, repair, coach, escalation; comma-separated) that start real
                           sessions all the same
  --admitted-only          give the author only the admitted set: without it, an author session also reads, read-only, the
                           pinned commit's tracked files unscreened (the author's view), which the run discloses
  --help                   print this usage and exit
`;

const REQUIRED = ['--repo', '--commit', '--out', '--declaration', '--budget'] as const;

interface Inputs {
  readonly repo: string;
  readonly revision: string;
  readonly out: string;
  readonly declaration: string;
  readonly budget: { readonly limit: number; readonly measure: string };
  readonly recipe: string;
  readonly explicitRecipe: boolean;
  readonly standIn: string | null;
  /** The steps that start real sessions even with a stand-in; empty without `--live`. */
  readonly live: readonly StepRole[];
  /** `--admitted-only`: a live author or repair attempt is not given the author's view (PEX-REQ-003). */
  readonly admittedOnly: boolean;
}

const isStepRole = (value: string): value is StepRole => STEP_ROLES.some((role) => role === value);

/** Reads `--live`'s value: distinct step roles, comma-separated, and only beside `--stand-in`. */
function readLive(text: string | undefined, standIn: string | undefined): readonly StepRole[] | { readonly refused: string } {
  if (text === undefined) return [];
  if (standIn === undefined) return { refused: '--live is given without --stand-in: with no stand-in every step is live already' };
  const names = text.split(',');
  const roles = names.filter(isStepRole);
  if (roles.length !== names.length || new Set(roles).size !== roles.length) {
    return { refused: `--live must name distinct steps among ${STEP_ROLES.join(', ')}, comma-separated; got ${JSON.stringify(text)}` };
  }
  return roles;
}

type Parsed = { readonly inputs: Inputs } | { readonly help: true } | { readonly refused: string };

function parseInputs(args: readonly string[], defaultRecipe: string): Parsed {
  const read = readArgv(args, {
    valued: ['--repo', '--commit', '--out', '--declaration', '--budget', '--budget-measure', '--recipe', '--stand-in', '--live'],
    booleans: ['--admitted-only'],
    stopAt: ['--help', '-h'],
    dashValue: 'refuse',
    repeat: 'refuse',
    positionals: false,
  });
  if (isArgvFault(read)) {
    const why = read.fault === 'missing-value' ? 'requires a value' : read.fault === 'repeated' ? 'is given twice' : 'is not an argument of explain';
    return { refused: `${read.arg} ${why}` };
  }
  if (read.stoppedAt !== undefined) return { help: true };
  const missing = REQUIRED.filter((name) => !read.values.has(name));
  if (missing.length > 0) return { refused: `missing ${missing.join(', ')}` };
  const value = (name: string): string => read.values.get(name)!;
  const budgetText = value('--budget');
  const limit = Number(budgetText);
  if (!/^[0-9]+(?:\.[0-9]+)?$/u.test(budgetText) || !(limit > 0) || !Number.isFinite(limit)) return { refused: `--budget must be a positive number; got ${JSON.stringify(budgetText)}` };
  const measure = read.values.get('--budget-measure') ?? 'output-tokens';
  // One of the counts the session tool reports, which the recipe's ceilings are in too; never a currency (PEX-REQ-050, as
  // 0.2.7 settles it; syzygy-x0j4.20 item 10).
  if (!(USAGE_MEASURES as readonly string[]).includes(measure)) {
    return { refused: `--budget-measure must be one of the usage measures the session tool reports (${USAGE_MEASURES.join(', ')}); got ${JSON.stringify(measure)}` };
  }
  const standIn = read.values.get('--stand-in');
  const live = readLive(read.values.get('--live'), standIn);
  if ('refused' in live) return { refused: live.refused };
  return {
    inputs: {
      repo: path.resolve(value('--repo')),
      revision: value('--commit'),
      out: value('--out'),
      declaration: path.resolve(value('--declaration')),
      budget: { limit, measure },
      recipe: path.resolve(read.values.get('--recipe') ?? defaultRecipe),
      explicitRecipe: read.values.has('--recipe'),
      standIn: standIn === undefined ? null : path.resolve(standIn),
      live,
      admittedOnly: read.flags.has('--admitted-only'),
    },
  };
}

const digest = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** Writes a file of the output directory whole and durably: to a sibling name first, synced, then renamed over and the directory
 * synced, so a reader never sees half of it and a crash keeps the last whole version. */
async function writeWhole(file: string, text: string): Promise<void> {
  const partial = `${file}.partial`;
  const handle = await open(partial, 'w');
  try {
    await handle.writeFile(text);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(partial, file);
  // The rename is durable only once the directory holding it is: a send record must survive a crash that follows the start.
  const directory = await open(path.dirname(file), 'r');
  try {
    await directory.sync();
  } finally {
    await directory.close();
  }
}

/** Every file under the recipe directory, or why the recipe cannot be read. */
async function readRecipe(directory: string): Promise<readonly RecipeFile[] | { readonly unreadable: string }> {
  let names: string[];
  try {
    names = await readdir(directory, { recursive: true, encoding: 'utf8' });
  } catch (cause) {
    return { unreadable: `the recipe directory ${directory} cannot be read (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})` };
  }
  const files: RecipeFile[] = [];
  for (const name of names.sort()) {
    try {
      files.push({ path: name.split(path.sep).join('/'), bytes: await readFile(path.join(directory, name)) });
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code !== 'EISDIR') return { unreadable: `the recipe file ${name} cannot be read` };
    }
  }
  return files;
}

/** The run's declaration as the file holds it now, or why it holds none. The command reads it here at preparation, and again
 * before every send (`design.md`, "The command"), so an operator withdraws a provider by editing the file. */
export async function readDeclarationFile(file: string): Promise<DeclarationReading> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (cause) {
    return { fault: `the declaration ${file} cannot be read (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})` };
  }
  const reading = readDeclaration(text);
  return 'fault' in reading ? { fault: `the declaration ${file} cannot be used: ${reading.fault}` } : reading;
}

/** The stand-in's recorded configuration (`<stand-in>/configuration.json`): whether its author is configured as having read the
 * unscreened clone (PEX-REQ-004, task 1.4). It describes the recorded author only; a live author is given the author's view unless
 * `--admitted-only` (PEX-REQ-003, polaris-explanation 0.2.10). */
async function readStandInConfiguration(standIn: string | null): Promise<{ readonly authorReadsUnscreenedClone: boolean } | { readonly refused: string }> {
  if (standIn === null) return { authorReadsUnscreenedClone: false };
  const file = path.join(standIn, 'configuration.json');
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return { authorReadsUnscreenedClone: false };
    return { refused: `the stand-in configuration ${file} cannot be read` };
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { refused: `the stand-in configuration ${file} is not JSON` };
  }
  const keys = typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.keys(value) : undefined;
  const flag = keys !== undefined && keys.length === 1 && keys[0] === 'authorReadsUnscreenedClone'
    ? (value as { authorReadsUnscreenedClone: unknown }).authorReadsUnscreenedClone
    : undefined;
  if (typeof flag !== 'boolean') return { refused: `the stand-in configuration ${file} must hold exactly {"authorReadsUnscreenedClone": true|false}` };
  return { authorReadsUnscreenedClone: flag };
}

/** Runs `syzygy explain` with `args` (the words after `explain`) and answers its exit status. */
export async function explain(args: readonly string[], io: ExplainIo, deps: ExplainDependencies = productionDependencies()): Promise<number> {
  const parsed = parseInputs(args, deps.defaultRecipe);
  if ('help' in parsed) {
    io.stdout(USAGE);
    return 0;
  }
  if ('refused' in parsed) {
    io.stderr(`syzygy explain: refused to start: ${parsed.refused}\n\n${USAGE}`);
    return 2;
  }
  const inputs = parsed.inputs;

  // The start (PEX-REQ-005): judged before anything is created; a refusal is not a run and leaves no record.
  const verdict = judgeOutputDirectory(inputs.out);
  if (!verdict.accepted) {
    io.stderr(`syzygy explain: refused to start: the output directory ${inputs.out} ${verdict.reason}\n`);
    return 2;
  }
  const out = verdict.realPath;
  const declarationResolution = resolvePathIntent(inputs.declaration);
  if (!declarationResolution.resolved || isWithin(out, declarationResolution.realPath)) {
    io.stderr(`syzygy explain: refused to start: the declaration ${inputs.declaration} must lie outside the output directory ${inputs.out}\n`);
    return 2;
  }

  const standIn = await readStandInConfiguration(inputs.standIn);
  if ('refused' in standIn) {
    io.stderr(`syzygy explain: refused to start: ${standIn.refused}\n`);
    return 2;
  }
  // The stand-in's flag describes its recorded author; a live author is another session, so the run could not say truly what
  // the author read. The combination is refused rather than one of the two silently ignored.
  if (standIn.authorReadsUnscreenedClone && inputs.live.includes('author')) {
    io.stderr('syzygy explain: refused to start: --live author is refused beside a stand-in whose configuration says its author reads the unscreened clone: the live author is not that author\n');
    return 2;
  }
  // The author whose read the run discloses (PEX-REQ-004): any live author or repair attempt started by the run is given the
  // author's view unless --admitted-only (PEX-REQ-003); a stand-in author reads what its configuration says. A run with no
  // launcher gives no session anything but its working directory.
  const authorLive = inputs.standIn === null || inputs.live.includes('author');
  const repairLive = inputs.standIn === null || inputs.live.includes('repair');
  if (inputs.admittedOnly && !authorLive && standIn.authorReadsUnscreenedClone) {
    io.stderr('syzygy explain: refused to start: --admitted-only is refused beside a stand-in whose configuration says its author reads the unscreened clone: the stand-in author is not live, and its configuration says otherwise\n');
    return 2;
  }
  const authorStepRuns = deps.sessions === undefined && deps.launcher !== undefined;
  const repairStepRuns = deps.launcher !== undefined;
  const authorGivesView = authorLive ? authorStepRuns && !inputs.admittedOnly : standIn.authorReadsUnscreenedClone;
  const liveRepairView = repairLive && repairStepRuns && !inputs.admittedOnly;

  if (!verdict.exists) {
    try {
      await mkdir(out);
    } catch (cause) {
      io.stderr(`syzygy explain: refused to start: the output directory ${inputs.out} cannot be created (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})\n`);
      return 2;
    }
  }
  const recordFile = path.join(out, 'run-record.json');
  let record: RunRecord = openRunRecord({
    started: deps.now(),
    clone: inputs.repo,
    revision: inputs.revision,
    configuration: {
      output: out,
      declaration: inputs.declaration,
      budget: inputs.budget,
      recipe: inputs.recipe,
      standIn: inputs.standIn,
      authorReadsUnscreenedClone: authorGivesView,
      ...(inputs.live.length === 0 ? {} : { live: inputs.live }),
    },
  });
  const write = async (next: RunRecord): Promise<void> => {
    record = next;
    await writeWhole(recordFile, serializeRunRecord(record));
  };

  try {
    await write(record);
    const prepared = await prepare(inputs, deps, write, () => record, io, liveRepairView);
    let ended: Ended = prepared.blocked === undefined ? {} : { blocked: prepared.blocked };
    let answered: Awaited<ReturnType<SessionStep>>;
    // Every candidate the run published, by identity: its pages, figures, staged site and authored files.
    const staged = new Map<string, PublishedCandidate>();
    // Each step's launcher: the stand-in's, unless `--live` names the step, which then launches as it would with no stand-in.
    const launcherFor = (role: StepRole): SessionLauncher | undefined => deps.launcher?.(inputs.live.includes(role) ? null : inputs.standIn);
    const authorLauncher = launcherFor('author');
    const step = deps.sessions ?? (authorLauncher === undefined ? undefined : authorStep(authorLauncher, undefined, authorGivesView));
    let run: PreparedRun | undefined;
    if (ended.blocked === undefined && step !== undefined) {
      run = openPreparedRun({
        out,
        declarationFile: inputs.declaration,
        now: deps.now,
        current: () => record,
        write,
        admittedBytes: prepared.admittedBytes ?? new Map(),
        policy: prepared.policy,
        recipe: prepared.recipe,
      });
    }
    try {
      if (run !== undefined && step !== undefined) {
        answered = await step(run);
        ended = {
          ...(answered?.blocked === undefined ? {} : { blocked: answered.blocked }),
          ...(answered?.exhausted === undefined ? {} : { exhausted: answered.exhausted }),
        };
      }
      if (ended.blocked === undefined && ended.exhausted === undefined) {
        // The result as intake kept it (screened already, under the output directory, never the raw files a session wrote), or a
        // stand-in's recorded author result when no author step ran.
        const publishFrom = (directory: string, origin: CandidateOrigin, attempt: string): Promise<Published> =>
          publishAuthored(out, directory, origin, attempt, prepared.recipe, prepared.policy, prepared.source, staged, write, () => record);
        let published: Published | undefined;
        if (answered?.unpublished !== undefined) published = { unpublished: answered.unpublished };
        else if (answered?.authored !== undefined) {
          const { attempt, origin } = answered.authored;
          published = await publishFrom(path.join(out, 'candidates', attempt), origin, attempt);
        } else if (inputs.standIn !== null) {
          published = await publishFrom(path.join(inputs.standIn, STAND_IN_AUTHOR_OUT), 'stand-in', STAND_IN_ATTEMPT);
        }
        if (published !== undefined && 'unpublished' in published) ended = { unpublished: published.unpublished };
        else if (published !== undefined) {
          const repairLauncher = launcherFor('repair');
          ended = await runLoop({
            run,
            out,
            recipe: prepared.recipe,
            repairLauncher: run === undefined ? undefined : repairLauncher,
            escalationLauncher: launcherFor('escalation'),
            repairGivesView: liveRepairView,
            assess: (candidate, attempt) => assess(candidate, attempt, launcherFor('coach'), run, inputs.standIn, prepared, deps, out, write, () => record),
            publish: (attempt, origin) => publishFrom(path.join(out, 'candidates', attempt), origin, attempt),
            staged,
            write,
            current: () => record,
          }, published);
        }
      }
    } finally {
      // Whatever a session step did or threw, no attempt's working directory outlives it: intake and discard remove each one as
      // it ends, and this removes any a step left between its send and its intake, and any capture's scratch directory.
      await rm(path.join(out, 'work'), { recursive: true, force: true });
    }
    return await finish(out, recordFile, ended, staged, deps, () => record, write, io);
  } catch (cause) {
    io.stderr(`syzygy explain: the command failed and the run record stays incomplete: ${cause instanceof Error ? cause.message : String(cause)}\n`);
    return 1;
  }
}

interface Prepared {
  /** Why the run is blocked, when it is. */
  readonly blocked?: string;
  /** The recipe's files as read for its identity, so the run uses the bytes its record names; absent when unreadable. */
  readonly recipe?: readonly RecipeFile[];
  /** The admitted files' bytes at the pin and the excluded paths, which evidence references resolve against; absent when the
   * source was not read. */
  readonly source?: AdmittedSource;
  /** The admitted files' bytes, by path, as read at the pin; present once the source is prepared. */
  readonly admittedBytes?: ReadonlyMap<string, Uint8Array>;
  /** The declared policy, for generated text and classes; absent with a stand-in source screen. */
  readonly policy?: DeclaredPolicy;
}

/** Preparation, step by step, each recorded as it completes. */
async function prepare(
  inputs: Inputs,
  deps: ExplainDependencies,
  write: (next: RunRecord) => Promise<void>,
  current: () => RunRecord,
  io: ExplainIo,
  liveRepairView: boolean,
): Promise<Prepared> {
  // git's own message can name the clone's path, so it reaches the operator's terminal and never the record or the site.
  const tellOperator = (fault: { readonly detail?: string }): void => {
    if (fault.detail !== undefined && fault.detail !== '') io.stderr(`syzygy explain: git said: ${fault.detail}\n`);
  };
  // The declaration (PEX-REQ-003): read before anything could be sent, and recorded as read. A declaration that cannot be read
  // stops the run once the recipe and the policy are read too, so its record names both identities like every other run's
  // (PEX-REQ-002, PEX-REQ-052; syzygy-x0j4.21). Nothing is sent and no source is read before that stop.
  const declaration = await readDeclarationFile(inputs.declaration);
  const declared = 'fault' in declaration ? unknownBecause(declaration.fault) : declaration.declaration;
  const recipe = await readRecipe(inputs.recipe);
  const settings = 'unreadable' in recipe ? { fault: recipe.unreadable } : readSettings(recipe.find((file) => file.path === SETTINGS_FILE)?.bytes);
  const repairLimit = 'fault' in settings ? unknownBecause(settings.fault) : effectiveRepairLimit(settings, inputs.explicitRecipe);
  // A live repair cannot receive the clone when the run ends after the first assessment.
  const configuration = current().configuration;
  const authorReadsUnscreenedClone = configuration.authorReadsUnscreenedClone
    || (liveRepairView && typeof repairLimit === 'number' && repairLimit > 0);
  await write({
    ...current(),
    configuration: { ...configuration, authorReadsUnscreenedClone },
    declaration: declared,
    disclosure: discloseRawRead(authorReadsUnscreenedClone, declared),
    recipe: { identity: 'unreadable' in recipe ? unknownBecause(recipe.unreadable) : recipeIdentity(recipe) },
    repairLimit,
  });
  const recipeRead: Prepared = 'unreadable' in recipe ? {} : { recipe };

  // The policy, before any source is read (PEX-REQ-002).
  const policy = await deps.loadScreeningPolicy();
  if ('unreadable' in policy) {
    const identity = policy.identity ?? unknownBecause(policy.unreadable);
    await write({ ...current(), screeningPolicy: { identity }, classificationPolicy: { identity } });
    if ('fault' in declaration) return { blocked: declaration.fault, ...recipeRead };
    return { blocked: `the screening policy cannot be read: ${policy.unreadable}`, ...recipeRead };
  }
  await write({
    ...current(),
    screeningPolicy: { identity: policy.screen.policyIdentity },
    classificationPolicy: { identity: policy.policy?.identity ?? unknownBecause('the source screen in use is a stand-in that classifies no content') },
  });
  if ('fault' in declaration) return { blocked: declaration.fault, ...recipeRead };

  // The pin (PEX-REQ-001): exactly one commit, recorded before any of its files is read.
  const pin = await resolvePin(inputs.repo, inputs.revision);
  if ('fault' in pin) {
    tellOperator(pin);
    await write({ ...current(), subject: { ...current().subject, commit: unknownBecause(pin.fault) } });
    return { blocked: pin.fault, ...recipeRead };
  }
  await write({ ...current(), subject: { ...current().subject, commit: pin.commit } });

  let tree;
  try {
    tree = await readPinnedTree(inputs.repo, pin.commit);
  } catch (cause) {
    tree = { fault: `the subject at ${pin.commit} cannot be read`, detail: cause instanceof Error ? cause.message : String(cause) };
  }
  if ('fault' in tree) {
    tellOperator(tree);
    const unread = unknownBecause(tree.fault);
    await write({ ...current(), admitted: unread, excluded: unread });
    return { blocked: tree.fault, ...recipeRead };
  }
  const prepared = prepareSource(tree.files, policy.screen);
  await write({ ...current(), admitted: prepared.admitted, excluded: prepared.excluded });
  // The bytes the run admitted, read from git at the pin (line-preserving redacted text for `redacted-span` files, never raw
  // withheld lines): working directories and evidence references read these, never a working tree or raw withheld bytes.
  const admittedBytes = prepared.admittedBytes;
  const withheldLines = new Map<string, ReadonlySet<number>>();
  for (const [filePath, lines] of prepared.withheldLines) withheldLines.set(filePath, new Set(lines));
  const declaredPolicy = policy.policy;
  const source: AdmittedSource = {
    admitted: admittedBytes,
    excluded: new Set(prepared.excluded.filter((file) => file.class !== 'redacted-span').map((file) => file.path)),
    ...(withheldLines.size === 0 ? {} : { withheldLines }),
    ...(declaredPolicy === undefined ? {} : { screenText: (text: string) => screenGenerated(declaredPolicy, text).kind === 'clean' }),
  };
  return { ...recipeRead, admittedBytes, source, ...(declaredPolicy === undefined ? {} : { policy: declaredPolicy }) };
}

type Published = PublishedCandidate | { readonly unpublished: string };

/** What the command knows at the stop beside the record (`decideStop`'s inputs): why nothing was published; why a published
 * candidate had no coach (the run could not go on for want of that input, syzygy-x0j4.11), and which candidate; why the coach step
 * started no attempt. */
interface Ended {
  readonly blocked?: string;
  readonly exhausted?: string;
  readonly unpublished?: string;
  readonly noCoach?: string;
  readonly noCoachFor?: string;
  readonly unassessed?: string;
}

/** A published candidate's one assessment, by the coach attempt named: a coach attempt on the run's launcher, when there is one
 * and (for a stand-in) it records a result for that attempt; else, for the first candidate, a coach result handed in with
 * `--stand-in`, taken in directly. Answers the run blocked; why the run had no coach at all (`noCoach`: no launcher, or a stand-in
 * with no coach result); why the coach step started no attempt (`unassessed`: the recipe or its settings could not be read); or
 * nothing. */
async function assess(
  published: PublishedCandidate,
  attempt: string,
  launcher: SessionLauncher | undefined,
  run: PreparedRun | undefined,
  standIn: string | null,
  prepared: Prepared,
  deps: ExplainDependencies,
  out: string,
  write: (next: RunRecord) => Promise<void>,
  current: () => RunRecord,
): Promise<{ readonly blocked: string } | { readonly exhausted: string } | { readonly unassessed: string } | { readonly noCoach: string } | Record<string, never>> {
  if (launcher !== undefined && run !== undefined) {
    if (launcher.recorded !== undefined && !(await launcher.recorded('coach', attempt))) {
      return {
        noCoach: attempt === FIRST_COACH
          ? 'the stand-in records no coach result (no coach/ directory) and no coach attempt was started'
          : `the stand-in records no ${attempt} result (no ${attempt}/ or coach/ directory) and no coach attempt was started`,
      };
    }
    // The coach's packet is built from the candidate's staged site: the shell pages go in first, so it holds every page a link
    // points to (x0j4.23). The shell pages' digests join publication's, so a capture is made only from what the two wrote
    // (syzygy-x0j4.31).
    const shell = await writeShellPages(out, published.directory, current(), published.candidate);
    return coachStep({ run, launcher, attempt, out, published: { ...published, site: { ...published.site, ...shell } }, recipe: prepared.recipe, profiles: deps.profiles, capture: deps.capture, write, current });
  }
  // A coach result handed in with --stand-in assesses the first candidate only: a later one has none.
  if (attempt !== FIRST_COACH) return { noCoach: 'the command was given no session launcher, so no coach attempt can assess a later candidate' };
  if (standIn !== null && await assessStandIn(standIn, published, prepared.recipe, prepared.policy, write, current)) return {};
  return { noCoach: standIn === null ? 'the command was given no session launcher' : 'no coach result was handed in with --stand-in' };
}

/** The coach attempt that assesses the first candidate. */
const FIRST_COACH = 'coach-1';

/** The attempt a coach result handed in with `--stand-in` is recorded under: no attempt of the run made it. */
export const STAND_IN_COACH = 'stand-in-coach';
/** Where a stand-in's recorded coach result is, under the stand-in directory. */
export const STAND_IN_COACH_DIRECTORY = 'coach';

/** Takes in the stand-in's recorded coach result as the published candidate's one assessment, when the stand-in holds a
 * `coach/` directory. Only `out/assessment.json` is read, as a regular file within the bound; it is screened as generated text
 * (PEX-REQ-002) before anything of it is judged or recorded, and a withheld one is an invalid assessment. */
async function assessStandIn(
  standIn: string,
  published: { readonly candidate: string; readonly pages: readonly string[]; readonly figures: readonly string[] },
  recipe: readonly RecipeFile[] | undefined,
  policy: DeclaredPolicy | undefined,
  write: (next: RunRecord) => Promise<void>,
  current: () => RunRecord,
): Promise<boolean> {
  const directory = path.join(standIn, STAND_IN_COACH_DIRECTORY);
  // The read's anchor: coach/'s real path, taken once. The assessment is read only where it sits under it, out/ by name, so an
  // out/ swapped for a link, before the lstat below or after it, is not read through (x0j4.22, the #1226 review's S2).
  let anchor: string;
  try {
    if (!(await lstat(directory)).isDirectory()) return false;
    anchor = await realDirectory(directory);
  } catch {
    return false;
  }
  const file = path.join(directory, 'out', ASSESSMENT_FILE);
  let returned: ReturnedAssessment;
  let stats;
  try {
    stats = await lstat(file);
  } catch (cause) {
    stats = (cause as NodeJS.ErrnoException).code ?? 'unknown-error';
  }
  if (typeof stats === 'string') {
    returned = { unread: `the stand-in's recorded coach result holds no out/${ASSESSMENT_FILE} (${stats})` };
  } else if (!stats.isFile()) {
    returned = { unread: `the stand-in's recorded out/${ASSESSMENT_FILE} is not a regular file` };
  } else {
    const bytes = await readBounded(file, ASSESSMENT_LIMIT, { dev: stats.dev, ino: stats.ino, real: path.join(anchor, 'out', ASSESSMENT_FILE) });
    if (bytes === 'over') {
      returned = { unread: `the stand-in's recorded out/${ASSESSMENT_FILE} holds more than ${ASSESSMENT_LIMIT} bytes` };
    } else if (bytes === 'not-a-file') {
      returned = { unread: `the stand-in's recorded out/${ASSESSMENT_FILE} is not a regular file` };
    } else {
      const screened = screenGeneratedFiles(policy, STAND_IN_COACH, [{ path: ASSESSMENT_FILE, bytes }]);
      if (screened.redactions.length > 0) await write({ ...current(), redactions: [...current().redactions, ...screened.redactions] });
      const withheld = screened.redactions[0];
      returned = withheld === undefined
        ? { bytes: screened.kept[0]!.bytes }
        : { withheld: withheld.class === 'excluded-artifact' ? 'it matched the secret-detection policy' : 'it could not be screened', sha256: withheld.sha256 };
    }
  }
  const taken = takeInAssessment(current(), {
    candidate: published.candidate,
    attempt: STAND_IN_COACH,
    origin: 'stand-in',
    pages: published.pages,
    figures: published.figures,
    settings: readSettings(recipe?.find((entry) => entry.path === SETTINGS_FILE)?.bytes),
    // A coach result handed in with --stand-in, with no coach attempt, was handed no capture.
    captures: [],
    drawings: [],
    returned,
  });
  if ('fault' in taken) throw new Error(taken.fault);
  await write(taken.record);
  return true;
}

/** What the run's redaction entries name as the attempt for a recorded author result handed in by `--stand-in`, which no
 * attempt of the run made. */
export const STAND_IN_ATTEMPT = 'stand-in';

/** The publish step (syzygy-x0j4.4.3) over an author's result: the copy intake kept of a session's `out/`, or a stand-in's
 * recorded `author/out/` when no author step ran. Each file is screened as generated text (its name and its body, PEX-REQ-002;
 * withheld whole on a match, and recorded under `attempt`) before anything is kept or published, so nothing unscreened reaches
 * `candidates/` or `site/` (a session's kept copy is screened already, and passes again unchanged). What the screen kept is
 * published under the recipe's closed list (the recipe bytes the record's identity names); the candidate is recorded with
 * where it came from, and its check results. */
async function publishAuthored(
  out: string,
  directory: string,
  origin: CandidateOrigin,
  attempt: string,
  recipe: readonly RecipeFile[] | undefined,
  policy: DeclaredPolicy | undefined,
  source: AdmittedSource | undefined,
  staged: Map<string, PublishedCandidate>,
  write: (next: RunRecord) => Promise<void>,
  current: () => RunRecord,
): Promise<Published> {
  const read = await readAuthorOut(directory);
  if ('fault' in read) return { unpublished: read.fault };
  if (source === undefined) return { unpublished: 'the admitted source was not read, so no evidence reference can be resolved' };
  const screened = screenGeneratedFiles(policy, attempt, read);
  if (screened.redactions.length > 0) await write({ ...current(), redactions: [...current().redactions, ...screened.redactions] });
  const authored = screened.kept;
  // The provider the authorship statement names (PEX-REQ-033). A stand-in is a result handed in, its send recorded not-sent: no session
  // was sent, so no provider is known to have composed it, and the statement says so rather than naming the provider a session
  // would have been sent to (#1205 review N4). An author session's result names the provider of its attempt's send record.
  const provider = origin === 'stand-in' ? unknownBecause(STAND_IN_PROVIDER) : providerOfAttempt(current().sends, attempt);
  const commit = current().subject.commit as string;
  const identity = current().recipe.identity;
  const constructs = readConstructList(recipe?.find((file) => file.path === CONSTRUCTS_FILE)?.bytes);
  // What screening withheld from this attempt, at intake or just above: publication says so where each item stood, rather than
  // judging the marker as an authored page (syzygy-x0j4.13).
  const withheld = current().redactions.filter((entry) => entry.attempt === attempt);
  const publication = await publishCandidate({
    out, commit, recipeIdentity: typeof identity === 'string' ? identity : undefined, constructs, authored, disclosure: current().disclosure, source, provider,
    withheld, known: [...staged.keys()],
  });
  // A result the run published already (a repair that changed nothing) is that candidate again: not recorded, staged or assessed a
  // second time (`design.md`, "The loop"; syzygy-x0j4.6.2).
  const known = staged.get(publication.candidate);
  if (known !== undefined) return known;
  const settings = readSettings(recipe?.find((file) => file.path === SETTINGS_FILE)?.bytes);
  await write({
    ...current(),
    candidates: [...current().candidates, {
      identity: publication.candidate,
      origin,
      provider,
      authored: publication.authored,
      refused: publication.refused,
      evidenceReferences: publication.evidenceReferences,
      route: publication.route,
      trustFailures: publication.trustFailures,
      // Unassessed until its one assessment is taken in (PEX-REQ-041).
      dimensions: 'fault' in settings ? unknownBecause(`the recipe's settings name no dimensions: ${settings.fault}`) : unobservedDimensions(settings.dimensions, NOT_ASSESSED),
    }],
    checks: [...current().checks, ...publication.checks.map((check) => ({ candidate: publication.candidate, ...check }))],
    // The first published candidate is kept (PEX-REQ-051); only the loop's ordered comparison replaces it (syzygy-x0j4.20 item 11).
    keptCandidate: current().keptCandidate ?? publication.candidate,
  });
  const pages = Object.keys(publication.files).filter((name) => name.endsWith('.html')).sort();
  const site: Record<string, string> = {};
  for (const [name, text] of Object.entries(publication.files)) site[name] = digest(Buffer.from(text, 'utf8'));
  const candidate: PublishedCandidate = {
    candidate: publication.candidate, pages, figures: publication.figures, directory: stagedSite(out, publication.candidate), site, files: publication.files, authored,
  };
  staged.set(publication.candidate, candidate);
  return candidate;
}

/** The provider an attempt was sent to, by the run's send records; Unknown with the reason when no send of the attempt is
 * recorded or its sends name more than one provider. */
function providerOfAttempt(sends: RunRecord['sends'], attempt: string): string | ReturnType<typeof unknownBecause> {
  const providers = [...new Set(sends.filter((send) => send.attempt === attempt && send.outcome === 'sent').map((send) => send.provider))];
  if (providers.length === 1) return providers[0]!;
  return unknownBecause(providers.length === 0
    ? `the run records no send of attempt ${attempt}, so no provider is known to have composed it`
    : `the run records sends of attempt ${attempt} to more than one provider (${providers.join(', ')})`);
}

/** The two shell pages the command writes beside publication's: the source page and the disclosure page, which every page
 * links. Written at the stop from the closed record, and before a coach's packet is built from the site, so the coach judges
 * the site as it is published, every page a link points to included (syzygy-x0j4.23). A command that faults after that first
 * write and before the stop leaves both pages in `site/` as rendered from the record then still open, beside no manifest: they
 * are not removed, and nothing claims the run complete, since only the stop writes the manifest and closes the record (#1220
 * review N3). Those pages say what the record said when they were written, and the incomplete record says the run did not
 * stop. */
async function writeShellPages(out: string, site: string, record: RunRecord, shown?: string): Promise<Record<string, string>> {
  // The site must be a real directory under the output directory: none is written through a link put in its place (review S1).
  if (!(await realDirectoryUnder(out, site, true))) return {};
  const written: Record<string, string> = {};
  for (const [name, text] of Object.entries(shellPageTexts(record, shown))) {
    if (await writeSitePage(path.join(site, name), text)) written[name] = digest(Buffer.from(text, 'utf8'));
  }
  return written;
}

/** The two shell pages as rendered from `record`. A run that published a candidate: the disclosure page is one of its site's
 * pages, so it carries the authorship statement. */
function shellPageTexts(record: RunRecord, shown?: string): Record<string, string> {
  // A run that published a candidate: the disclosure page is one of its site's pages, so it carries the authorship statement of
  // the candidate the site is (a staged candidate's, or the kept one's).
  const candidate = record.candidates.find((entry) => entry.identity === (shown ?? record.keptCandidate));
  const authorship = candidate === undefined ? undefined : authorshipStatement(record.recipe.identity, candidate.provider);
  return {
    [SOURCE_PAGE]: renderSourcePage(record, candidate?.identity),
    [DISCLOSURE_PAGE]: renderDisclosurePage(record.disclosure, record.declaration, record.screeningPolicy.identity, authorship),
  };
}

/** The link check of the shell pages as the stop writes them (PEX-REQ-021; syzygy-x0j4.21): publication's check ran before they
 * existed, so their links are checked here, against every file of the site, and each result is recorded under the kept
 * candidate. Only a page the stop wrote is read. A run that published no candidate has no candidate to record a result under,
 * and its site is the two shell pages alone. A link that does not resolve here is the shell's own defect, written after the
 * stop was decided: its result is recorded failed with why, and the stop's audit names a page that could not be written. */
function shellLinkChecks(record: RunRecord, shell: Readonly<Record<string, string>>, site: readonly string[]): RecordedCheck[] {
  const candidate = record.keptCandidate ?? record.candidates[0]?.identity;
  if (candidate === undefined) return [];
  const texts = shellPageTexts(record);
  const files: Record<string, string> = {};
  for (const name of Object.keys(shell)) if (Object.hasOwn(texts, name)) files[name] = texts[name]!;
  return checkLinks(files, site.filter((name) => !Object.hasOwn(files, name))).map((link) => shellLinkCheck(candidate, link));
}

/** One shell page's link as the record keeps it: resolved, external, or failed with why. */
export function shellLinkCheck(candidate: string, link: LinkResult): RecordedCheck {
  return {
    candidate,
    check: 'link',
    subject: `${link.page}: ${link.href}`,
    result: link.result === 'resolves' ? 'passed' : link.result === 'external' ? 'external' : 'failed',
    detail: link.result === 'fails' ? `the link to ${link.href} does not resolve: ${link.detail}` : link.detail,
  };
}

/** Writes one page of the site whole: into a new file of its own (`wx`, so no link or file standing there is written through),
 * renamed over the page's path, which replaces a file or link standing there. False when it cannot: something that is not a file
 * stands at the path, and the stop's audit names it. */
async function writeSitePage(file: string, text: string): Promise<boolean> {
  const partial = `${file}.${randomBytes(8).toString('hex')}.partial`;
  try {
    const handle = await open(partial, 'wx');
    try {
      await handle.writeFile(text);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(partial, file);
    return true;
  } catch (cause) {
    await rm(partial, { force: true });
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === 'EISDIR' || code === 'ENOTDIR' || code === 'EEXIST' || code === 'ENOTEMPTY') return false;
    throw cause;
  }
}

/** The shell pages, which the stop writes again whole after the audit. */
const SHELL_PAGES: readonly string[] = [SOURCE_PAGE, DISCLOSURE_PAGE];

/** The stop: the kept candidate's site written to `site/`, the site audited, the shell pages and the manifest written, their
 * digests and the stop recorded, the record's digest printed. */
async function finish(
  out: string,
  recordFile: string,
  ended: Ended,
  staged: ReadonlyMap<string, PublishedCandidate>,
  deps: ExplainDependencies,
  current: () => RunRecord,
  write: (next: RunRecord) => Promise<void>,
  io: ExplainIo,
): Promise<number> {
  const site = path.join(out, 'site');
  // The kept candidate's site, as publication answered it, is the one published (PEX-REQ-051); a later candidate that was not kept
  // stays staged under candidates/<identity>/site/.
  const keptIdentity = current().keptCandidate;
  const kept = keptIdentity === null ? undefined : staged.get(keptIdentity);
  if (kept !== undefined) await writeSiteFiles(out, site, kept.files);
  // The shell pages are written from the record closed under the stop, which the audit's findings are an input to.
  const audited = await auditSite(site, kept?.site ?? {}, SHELL_PAGES);
  // The one stop reason: the first row of PEX-REQ-051's table that applies (`decideStop`).
  const final = decideStop(current(), { ...ended, foreign: audited.foreign });
  const closed = closeUnreached(current(), final.reason);
  const shell = await writeShellPages(out, site, closed);
  const pages: Record<string, string> = { ...audited.pages, ...shell };
  const linked: RunRecord = { ...closed, checks: [...closed.checks, ...shellLinkChecks(closed, shell, Object.keys(pages))] };
  await writeWhole(path.join(out, 'manifest.json'), renderManifest(linked, pages));
  const files: Record<string, string> = { 'manifest.json': digest(await readFile(path.join(out, 'manifest.json'))) };
  for (const name of Object.keys(pages)) files[`site/${name}`] = pages[name]!;
  await write(stopRunRecord(linked, { reason: final.reason, detail: final.detail, instant: deps.now() }, files));
  const recordDigest = digest(await readFile(recordFile));
  io.stdout(`syzygy explain: stopped: ${final.reason}\n${final.detail}\nrun record: ${recordFile}\n${recordDigest}\n`);
  return 0;
}
