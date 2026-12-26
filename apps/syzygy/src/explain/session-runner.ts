// The session runner (tasks 1.17 and 1.18; `design.md`, "The sessions"): the author step of a run, and the two ways an attempt
// is launched. The step builds the attempt's working directory through the prepared run (`source/`, the recipe under `recipe/`
// and the hand-over), starts the attempt only through `send`, so the send record is written before anything starts, records the
// attempt as it ended, and reads back only its `out/`, through the screened intake. An attempt that ended any way but
// `completed` has its `out/` removed unread: its result is no candidate, it is charged, and it is not tried again (PEX-REQ-050).
//
// Stand-in mode (`--stand-in <dir>`): a recorded `<dir>/<attempt>/out/` (`coach-2/`, `repair-1/`), or else `<dir>/<role>/out/`,
// is copied into the attempt's `out/` in place of a process, and an optional `result.json` beside it is read as the tool's result.
// Every conformance test uses it.
//
// Real mode: one child process of the installed agent tool per attempt, started in the working directory with only `PATH` and
// `HOME` of the command's environment (so it finds its own login where it keeps it, and the command copies none) and the tool's
// fixed switches, the options below, and the prompt on standard input. The process runs inside a bubblewrap namespace
// (syzygy-x0j4.28): every path is read-only there but the attempt's working directory, its TMPDIR and any state path the tool
// names, and the namespace has its own process tree, ended whole when its outer process ends. HOME, /tmp, /run and /var are empty
// there but for the paths the tool needs, and /dev is read-only, so no unix socket or named pipe of a process outside can be
// reached by path, and no abstract socket made outside the namespace can be reached from it (syzygy-x0j4.36). Before each attempt the launcher
// checks the namespace in a scratch directory of the output directory: a probe in it must write inside and fail to write
// outside, or no session starts and the run stops (the namespace is never left out: there is no unwrapped start).
// The command reads the tool's standard output as it comes, one event per line, and counts the model's turns; nothing of the stream is kept but the count and the tool's result. At the
// step's wall-clock limit, when a model turn past the step's turn limit begins, or when standard output runs past its limit, the
// command signals the process's group (SIGTERM, then SIGKILL after a grace). The tool stops itself at the turn
// limit too, and was not seen to pass it (`docs/evidence/syzygy-x0j4-25/`); the command's own stop does not rest on that. The step ends once the process is seen to exit, or a bound after the
// SIGKILL if it never is (its exit then Unknown); its pipes are read for a short bound after that and then destroyed, so a
// process that holds standard output open cannot hold the step past it. The process the command starts, and signals, is the
// namespace's outer bubblewrap process: when it ends, every process inside the namespace is killed with it (`--die-with-parent`
// and the namespace's own process tree), including one that left the tool's session or group; the tool gets no grace of its own.
// Standard error is drained and dropped.
//
// Every attempt's record carries its working directory as listed at the hand-over and once its process has ended (syzygy-x0j4.14).
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFile, lstat, mkdir, readFile, readdir, rm, rmdir } from 'node:fs/promises';
import { userInfo } from 'node:os';
import * as path from 'node:path';
import { sha256 as digestText } from '@syzygy/support';
import {
  HANDOVER_FILE,
  SETTINGS_FILE,
  VIEW_DIRECTORY,
  authorHandover,
  isUnknown,
  overrun,
  processReport,
  providersLeft,
  readStepSettings,
  readToolResult,
  readToolStream,
  recordAttempt,
  stepFits,
  unknownBecause,
  unreportedAttempt,
  type AttemptLaunch,
  type AttemptRecord,
  type CandidateOrigin,
  type CommandStop,
  type ProcessExit,
  type RecipeSettings,
  type SessionLimits,
  type StepRole,
  type ToolReport,
  type ToolStream,
  type Unknown,
} from '@syzygy/polaris-explanation';
import type { SessionStep } from './command.js';
import type { FileToBuild, IntakeOutcome, PreparedRun } from './egress.js';
import { viewOfClone } from './git-source.js';
import { realDirectory } from './held-read.js';
import { OUT_LIMIT_REASON, measureOut } from './publish-step.js';

/** What a launcher is asked to run: one attempt, in its built working directory. */
export interface LaunchRequest {
  readonly attempt: string;
  readonly role: StepRole;
  readonly directory: string;
  readonly limits: SessionLimits;
  readonly now: () => string;
  /** The clone's working tree, by its real path, when the attempt is given PEX-REQ-003's author's view: a real launcher binds it
   * read-only at `subject/` in the working directory; a stand-in, which starts no process, has nothing to bind it into. */
  readonly view?: string;
}

/** How one attempt went, as the launcher observed it. */
export interface Launched {
  readonly launch: AttemptLaunch;
  readonly started: string;
  readonly ended: string;
  readonly exit: ProcessExit;
  readonly report: ToolReport;
  /** The attempt's namespace probe blocked the start after preflight. The run must stop once the attempt is recorded. */
  readonly confinementFailure?: string;
  /** The bytes the process printed on standard output, as read; absent when no process ran. */
  readonly outputBytes?: number;
}

export interface SessionLauncher {
  /** The one provider this launcher's sessions reach; a stand-in reaches none, and takes the first declared provider left. */
  readonly provider: string | undefined;
  /** What a candidate published from this launcher's result is recorded as coming from. */
  readonly origin: CandidateOrigin;
  /** Whether a step of `role` has a recorded result to stand in for it; absent for a launcher that starts real sessions, which
   * runs every step. A stand-in without a recorded coach result starts no coach attempt. */
  readonly recorded?: (role: StepRole, attempt: string) => Promise<boolean>;
  /** Why no attempt may start on this launcher now, asked before each attempt's working directory is built or its send is
   * recorded, with the run's output directory (where a check may make, and then remove, a scratch directory); absent, or
   * answering undefined, when one may. `view` says whether the attempt is given the author's view, whose namespace is another; absent, it is not. */
  readonly preflight?: (output: string, view?: boolean) => Promise<string | undefined>;
  launch(request: LaunchRequest): Promise<Launched>;
}

/** The attempt name of the run's one author attempt. */
export const AUTHOR_ATTEMPT = 'author-1';

/** PEX-REQ-003's author's view, as an author attempt is given it: the clone's working tree, by its real path, checked to be the
 * pinned commit's tracked files before the attempt; and the same check, made again once its process has ended. */
export interface AuthorView {
  readonly clone: string;
  /** Undefined when the clone is still the pinned commit's tracked files; else why the run stops. */
  readonly check: () => Promise<string | undefined>;
}

/** What the author step answers the command: blocked, with why; or the attempt's kept files, or why it has none. */
export type AuthorOutcome =
  | { readonly blocked: string }
  | { readonly exhausted: string }
  | { readonly kept: readonly string[]; readonly attempt: string }
  | { readonly noCandidate: string };

type AttemptResult = { readonly noResult: string } | { readonly kept: readonly string[] };

/** A budget refusal has no result. A coach that started and overran supplies its screened outcome for the record alone. */
type AttemptStop = { readonly blocked: string } | { readonly exhausted: string };
export type AttemptOutcome = AttemptResult | AttemptStop | (AttemptStop & { readonly coachEvidence: AttemptResult });

/** One attempt of `role`, on the launcher given, recorded whatever its end: its working directory built from `files` (and
 * `source/`), started only through `send`, recorded as it ended, and its `out/` taken through the screened intake when it
 * completed. `noun` names the attempt in what the run records ("the author attempt"); `noResult` says what the step's result is
 * when there is none ("no candidate", "an invalid assessment"). */
export async function runAttempt(
  run: PreparedRun,
  launcher: SessionLauncher,
  input: {
    readonly attempt: string;
    readonly role: StepRole;
    readonly files: readonly FileToBuild[];
    readonly settings: RecipeSettings;
    readonly noun: string;
    readonly noResult: string;
    /** The author's view, for an author attempt given it (PEX-REQ-003): its send says so, its launch binds it, and once its process
     * has ended the clone is checked again before anything of the attempt is taken in. */
    readonly view?: AuthorView;
  },
): Promise<AttemptOutcome> {
  const record = run.record();
  const left = providersLeft(record.declaration, record.withdrawals.map((entry) => entry.provider));
  const provider = launcher.provider ?? left[0];
  if (provider === undefined) return { blocked: `no declared provider is left to send ${input.noun} to` };
  // A launcher that may not start an attempt now (a session tool at a version its confinement was not proven at, or a namespace
  // that cannot be set up or does not confine a write): nothing is built or sent, and the run cannot go on.
  const refused = await launcher.preflight?.(run.output, input.view !== undefined);
  if (refused !== undefined) return { blocked: refused };
  // The budget (PEX-REQ-050): the step starts only when its ceiling fits in what remains of it; else nothing is built or sent.
  const fits = withinBudget(run, input.settings, input.role);
  if (fits !== undefined) return fits;
  await run.workingDirectory(input.attempt, input.files);
  const limits = input.settings.sessions[input.role];
  let launched: Launched | undefined;
  let unread: string | undefined;
  // A stand-in launcher reaches no provider: its send is recorded not-sent (x0j4.15).
  const sent = await run.send(input.attempt, provider, async (directory) => {
    launched = await launcher.launch({ attempt: input.attempt, role: input.role, directory, limits, now: run.now, ...(input.view === undefined ? {} : { view: input.view.clone }) });
    // A result past the out/ limits is not read: the attempt ends unreadable-result, as recorded, not as the command's fault.
    if (launched.report.end === 'completed') {
      try {
        // Measured where the run made it: the output directory's real path joined with work/<attempt>/out, so an out/ (or a
        // working directory) the attempt replaced with a link is not measured (x0j4.32).
        const real = path.join(await realDirectory(run.output), 'work', input.attempt, 'out');
        if ((await measureOut(path.join(directory, 'out'), real)).over) unread = OUT_LIMIT_REASON;
      } catch (cause) {
        unread = `its out/ cannot be measured (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})`;
      }
    }
  }, launcher.origin !== 'stand-in', input.view !== undefined);
  if ('blocked' in sent) return { blocked: sent.blocked };
  if ('refused' in sent) {
    await run.discard(input.attempt);
    return launcher.provider === undefined
      ? { noResult: `${input.noun}'s send was refused: ${sent.refused}` }
      : { blocked: `the session tool reaches only ${launcher.provider}, and the send to it was refused: ${sent.refused}` };
  }
  const ended = launched!;
  // The clone checked again once the process has ended (PEX-REQ-003): a clone that is no longer the pinned commit stops the run, and
  // nothing of the attempt is taken in, whatever it returned.
  const changed = input.view === undefined ? undefined : await input.view.check();
  if (changed !== undefined && ended.report.end === 'completed') unread = changed;
  // The working directory as it was handed over and as it stands now the process has ended, before intake or discard removes it
  // (syzygy-x0j4.14).
  const workingDirectory = await run.listing(input.attempt);
  const entryFor = (): AttemptRecord => recordAttempt({
    attempt: input.attempt,
    role: input.role,
    provider,
    launch: ended.launch,
    limits,
    ceiling: input.settings.ceilings.steps[input.role],
    measure: input.settings.ceilings.measure,
    started: ended.started,
    ended: ended.ended,
    exit: ended.exit,
    report: unread === undefined ? ended.report : { ...ended.report, end: 'unreadable-result' },
    ...(ended.outputBytes === undefined ? {} : { outputBytes: ended.outputBytes }),
    workingDirectory,
  });
  let entry = entryFor();
  // The result is taken in before the attempt is recorded, so an out/ the attempt replaced after its measurement (intake finds
  // it is not where the run made it, and reads none of it) ends the attempt unreadable-result, as one past the limits does,
  // rather than stopping the command (x0j4.32, the #1228 review's N2).
  let intake: IntakeOutcome | undefined;
  if (entry.resultTaken) {
    const taken = await run.intake(input.attempt);
    if ('unreadable' in taken) {
      unread = taken.unreadable;
      entry = entryFor();
    } else {
      intake = taken;
    }
  }
  await run.recordAttempt(entry);
  let result: AttemptResult;
  let blocked: string | undefined;
  if (!entry.resultTaken || intake === undefined) {
    await run.discard(input.attempt);
    if (changed !== undefined) return { blocked: changed };
    if (ended.confinementFailure !== undefined) return { blocked: ended.confinementFailure };
    // A login the provider did not accept, or the tool could not renew, stops the run and says so: never folded into a generic
    // tool error, so a stale login is told apart from a confinement failure (syzygy-x0j4.28).
    const authentication = ended.report.authentication;
    if (authentication !== undefined) blocked = `${input.noun} to ${provider} ended ${entry.end}: ${authentication}. ${RELOGIN}`;
    else if (entry.end === 'provider-refused') blocked = `the provider ${provider} refused ${input.noun}`;
    result = { noResult: `${input.noun} ended ${entry.end}${unread === undefined ? '' : ` (${unread})`}, so its result is ${input.noResult}` };
  } else {
    result = { kept: intake.kept };
  }
  const over = passedBudget(run);
  const stop = blocked === undefined ? over : { blocked };
  if (stop === undefined) return result;
  return input.role === 'coach' && over !== undefined ? { ...stop, coachEvidence: result } : stop;
}

/** Whether a step of `role` may start under the run's budget (PEX-REQ-050): undefined when its ceiling fits in what remains, else
 * why the run is exhausted. A step that prepares anything before its attempt (the coach's captures) asks this first, so nothing is
 * made or recorded for an attempt that will not start; with `then`, the step after it must fit too (`stepFits`). The settings' measure is the budget's (`readStepSettings`), so a refusal to
 * compare the two is the command's own defect. */
export function withinBudget(run: PreparedRun, settings: RecipeSettings, role: StepRole, then?: StepRole): { readonly exhausted: string } | undefined {
  const record = run.record();
  const fits = stepFits(record.configuration.budget, record.attempts, settings, role, then);
  if (fits === undefined) return undefined;
  if ('refused' in fits) throw new Error(fits.refused);
  return { exhausted: fits.exhausted };
}

/** Whether the attempts charged so far, the one just recorded among them, took the run past its budget (PEX-REQ-050): then the
 * run ends at once, the overrun recorded, whatever the attempt returned. A blocked run is told first, since its stop ranks above. */
function passedBudget(run: PreparedRun): { readonly exhausted: string } | undefined {
  const record = run.record();
  const passed = overrun(record.configuration.budget, record.attempts);
  if (passed === undefined) return undefined;
  if ('refused' in passed) throw new Error(passed.refused);
  return { exhausted: passed.exhausted };
}

/** What the operator does about an authentication failure. The namespace leaves HOME read-only, so a login the tool renews
 * inside a session cannot be saved; the tool's stored login is renewed outside any run. */
export const RELOGIN = "If the session tool's stored login has gone stale, log in to the tool again, outside any run, and start a"
  + " new run: the namespace a session runs in leaves the tool's home read-only, so the tool cannot save a login it renews";

/** The author's view of the run, when the attempt is given the unscreened clone (PEX-REQ-003, PEX-REQ-004): the clone checked to
 * be the pinned commit's tracked files, or why the run stops before the attempt's send; undefined when the attempt is given no
 * view. Every author attempt, the first and each repair, is given it the same way. `give` defaults to the run's configuration so
 * callers with a single author step keep their behaviour; `noun` names a repair attempt in its stop detail. */
export async function authorView(
  run: PreparedRun,
  give?: boolean,
  noun?: string,
): Promise<{ readonly view?: AuthorView } | { readonly blocked: string }> {
  const record = run.record();
  const want = give ?? record.configuration.authorReadsUnscreenedClone;
  if (!want) return {};
  if (!record.configuration.authorReadsUnscreenedClone) {
    throw new Error(`cannot give ${noun ?? 'the author attempt'} the author's view: the run record did not disclose authorReadsUnscreenedClone (PEX-REQ-004)`);
  }
  const commit = record.subject.commit;
  const cannot = (why: string): string => noun === undefined
    ? `the author's view cannot be given: ${why}, so no author attempt was started (PEX-REQ-003)`
    : `the author's view cannot be given: ${why}, so ${noun} was not started (PEX-REQ-003)`;
  if (isUnknown(commit)) return { blocked: cannot('the pinned commit is not known') };
  const clone = record.subject.clone;
  const first = await viewOfClone(clone, commit);
  if ('fault' in first) return { blocked: cannot(first.fault) };
  const during = noun ?? 'the author attempt';
  return {
    view: {
      clone: first.view,
      async check() {
        const again = await viewOfClone(clone, commit);
        if ('fault' in again) return `the clone changed during ${during}, which was given the author's view: ${again.fault}; nothing of the attempt was taken in (PEX-REQ-003)`;
        return again.view === first.view ? undefined : `the clone changed during ${during}, which was given the author's view: its path now resolves elsewhere; nothing of the attempt was taken in (PEX-REQ-003)`;
      },
    },
  };
}

/** The author step: one attempt, on the launcher given, recorded whatever its end. */
export function authorStep(launcher: SessionLauncher, outcome?: (result: AuthorOutcome) => void, giveView?: boolean): SessionStep {
  return async (run) => {
    const answer = (result: AuthorOutcome): Awaited<ReturnType<SessionStep>> => {
      outcome?.(result);
      if ('blocked' in result) return { blocked: result.blocked };
      if ('exhausted' in result) return { exhausted: result.exhausted };
      if ('noCandidate' in result) return { unpublished: result.noCandidate };
      // The command publishes the kept result (`publish-step.ts`, syzygy-x0j4.4.3).
      return { authored: { attempt: result.attempt, origin: launcher.origin } };
    };
    if (run.recipe === undefined) return answer({ noCandidate: 'the recipe could not be read, so no author attempt was started' });
    const settings = readStepSettings(run.recipe.find((file) => file.path === SETTINGS_FILE)?.bytes, run.record().configuration.budget.measure);
    if ('fault' in settings) return answer({ noCandidate: `no author attempt was started: ${settings.fault}` });
    const viewing = await authorView(run, giveView);
    if ('blocked' in viewing) return answer({ blocked: viewing.blocked });
    const encoder = new TextEncoder();
    const files: FileToBuild[] = [
      ...run.recipe.map((file) => ({ path: `recipe/${file.path}`, bytes: file.bytes })),
      { path: HANDOVER_FILE, bytes: encoder.encode(authorHandover(AUTHOR_ATTEMPT, viewing.view !== undefined)) },
    ];
    const ended = await runAttempt(run, launcher, {
      attempt: AUTHOR_ATTEMPT, role: 'author', files, settings, noun: 'the author attempt', noResult: 'no candidate', ...(viewing.view === undefined ? {} : { view: viewing.view }),
    });
    if ('blocked' in ended) return answer({ blocked: ended.blocked });
    if ('exhausted' in ended) return answer({ exhausted: ended.exhausted });
    if ('noResult' in ended) return answer({ noCandidate: ended.noResult });
    return answer({ kept: ended.kept, attempt: AUTHOR_ATTEMPT });
  };
}

/** Copies every regular file under `from` to the same path under `to`; anything else is not copied. */
async function copyRegularFiles(from: string, to: string): Promise<void> {
  for (const name of (await readdir(from)).sort()) {
    const source = path.join(from, name);
    const stats = await lstat(source);
    if (stats.isDirectory()) {
      await mkdir(path.join(to, name));
      await copyRegularFiles(source, path.join(to, name));
    } else if (stats.isFile()) {
      await copyFile(source, path.join(to, name));
    }
  }
}

const absent = (cause: unknown): boolean => (cause as NodeJS.ErrnoException).code === 'ENOENT';

const isDirectory = async (directory: string): Promise<boolean> => {
  try {
    return (await lstat(directory)).isDirectory();
  } catch {
    return false;
  }
};

/** The stand-in's recording for an attempt: `<stand-in>/<attempt>/` when it holds one, else `<stand-in>/<role>/`, by its name under
 * the stand-in directory. */
async function recordingFor(standIn: string, role: StepRole, attempt: string): Promise<string> {
  return attempt !== role && await isDirectory(path.join(standIn, attempt)) ? attempt : role;
}

/** The stand-in launcher: a recorded `<stand-in>/<attempt>/out/`, or else `<stand-in>/<role>/out/`, in place of a process, and its
 * recorded `result.json` if any. */
export function standInLauncher(standIn: string): SessionLauncher {
  return {
    provider: undefined,
    origin: 'stand-in',
    async recorded(role, attempt) {
      return isDirectory(path.join(standIn, await recordingFor(standIn, role, attempt)));
    },
    async launch(request) {
      const started = request.now();
      const name = await recordingFor(standIn, request.role, request.attempt);
      const recorded = path.join(standIn, name);
      let report: ToolReport;
      try {
        await copyRegularFiles(path.join(recorded, 'out'), path.join(request.directory, 'out'));
        let result: string | undefined;
        try {
          result = await readFile(path.join(recorded, 'result.json'), 'utf8');
        } catch (cause) {
          if (!absent(cause)) throw cause;
        }
        report = result === undefined ? unreportedAttempt('completed', 'the stand-in recorded no result for this attempt') : readToolResult(result);
      } catch (cause) {
        report = unreportedAttempt('tool-error', absent(cause)
          ? `the stand-in holds no recorded ${name}/out/`
          : `the stand-in's recorded ${name} result cannot be read`);
      }
      return {
        launch: { mode: 'stand-in', from: `${name}/` },
        started,
        ended: request.now(),
        exit: unknownBecause('a stand-in attempt has no process'),
        report,
      };
    },
  };
}

/** The installed agent tool a real attempt runs. */
export interface AgentTool {
  /** The executable, found on `PATH`. */
  readonly command: string;
  /** The one provider the tool's sessions reach. */
  readonly provider: string;
  /** The options of one non-interactive attempt with the given turn limit, and the model asked for when the settings name one. */
  readonly options: (maxTurns: number, model?: string) => readonly string[];
  /** What the process is told on standard input. */
  readonly prompt: string;
  /** Where the tool keeps a session's own transcript and state, or why that is not known. */
  readonly toolState: string | Unknown;
  /** How long the process has after it is asked to end before it is killed. */
  readonly graceMilliseconds: number;
  /** Fixed switches set in the process's environment, beside the names taken from the command's (`SESSION_ENVIRONMENT`). */
  readonly switches: Readonly<Record<string, string>>;
  /** The options that make the tool print its version, as its first line, beginning `<major>.<minor>.<patch>`. */
  readonly versionOptions: readonly string[];
  /** The namespace every process of the tool runs in (syzygy-x0j4.28). */
  readonly namespace: Namespace;
  /** The versions whose options were proven to confine a session, each with the digest of the options proven (`optionsDigest`),
   * the digest of the namespace proven (`namespaceDigest`) and where its proof is recorded. An attempt starts only on one of
   * them, and only with those options in that namespace (syzygy-x0j4.19, syzygy-x0j4.28). */
  readonly proven: Readonly<Record<string, ProvenVersion>>;
}

/** A version of the tool proven to confine a session: with which options and in which namespace, by their digests, and where
 * the proof is recorded; and, when it was also proven in the namespace of an author attempt given the author's view (the same with
 * the view bound in, `namespaceDigest(tool, true)`), that namespace's digest and proof. A version with no `view` starts no
 * attempt given the view (polaris-explanation 0.2.10, syzygy-x0j4.10). */
export interface ProvenVersion {
  readonly options: string;
  readonly namespace: string;
  readonly proof: string;
  readonly view?: { readonly namespace: string; readonly proof: string };
}

/** The bubblewrap namespace a real attempt's process runs in. */
export interface Namespace {
  /** The bubblewrap executable, by absolute path: never looked up on `PATH`. */
  readonly command: string;
  /** Paths the tool may write besides the attempt's working directory and TMPDIR, each relative to `HOME` or absolute; each
   * must exist, or the namespace cannot be set up. Every other path is read-only inside the namespace. */
  readonly writable: readonly string[];
  /** Paths bound back, read-only, into the empty HOME, /tmp, /run and /var (`HIDDEN`), each relative to `HOME` or absolute: only
   * what the tool needs to start, to resolve its provider's name and to log in. One that does not exist is left out, and the tool
   * started without it. */
  readonly readable: readonly string[];
  /** The Python interpreter, by absolute path, that scopes the program inside the namespace (`ABSTRACT_SOCKET_SCOPE`) before
   * running it: never looked up on `PATH`. */
  readonly python: string;
  /** The first line `<command> --version` must print, as the tool's proofs recorded it; absent, the version is not checked. A
   * bubblewrap that prints another stops the run before its namespace is checked (the #1229 review's N6). */
  readonly version?: string;
}

/** Where a namespace is set up: the attempt's working directory, its temporary directory and the process's `HOME`; and, for an
 * author attempt given the author's view, the clone's working tree bound read-only at `subject/` in the working directory. */
export interface NamespacePlaces {
  readonly directory: string;
  readonly temporary: string;
  readonly home: string;
  readonly subject?: string;
}

/** The places a namespace is recorded and digested at: any attempt's namespace is this one with its own paths in their place. */
export const NAMESPACE_PLACES: NamespacePlaces = { directory: '<working directory>', temporary: '<temporary directory>', home: '<home>' };

/** The same, for the namespace of an author attempt given the author's view. */
export const VIEW_PLACES: NamespacePlaces = { ...NAMESPACE_PLACES, subject: '<subject>' };

/** The directories, besides HOME, that a namespace replaces with an empty read-only file system: every tree where processes
 * outside it keep unix sockets and named pipes, or where the operator's user may make one (other sessions' and the X server's
 * under /tmp; the user's bus and agents under /run/user; the system bus, the resolver, tailscaled, sshd, systemd and screen under
 * /run; /var/tmp, /var/crash and the services' own directories under /var). A read-only bind does not stop `connect()` or a
 * write to a pipe; one that is not there cannot be reached. The trees are hidden whole and what the tool needs is bound back by
 * name (`Namespace.readable`), so a socket made later in any of them is not there either (the #1232 review's S1). */
export const HIDDEN = ['/tmp', '/run', '/var'] as const;

/**
 * What the namespace's Python runs before the program (syzygy-x0j4.36): it restricts itself with Landlock's abstract unix socket
 * scope (ABI 6, `LANDLOCK_SCOPE_ABSTRACT_UNIX_SOCKET`), so neither it nor any process it starts can connect to an abstract socket
 * made outside it, and then runs the program in its place (its arguments after `-c`). Abstract sockets have no path, so no
 * mount hides them. Where the kernel has no such scope, or the restriction fails, it exits 126 and runs nothing. The program gets
 * the environment the namespace was given, read back from /proc/self/environ, not Python's own (which adds LC_CTYPE where the
 * locale is C). The script is part of the recorded namespace, so its digest binds it.
 */
export const ABSTRACT_SOCKET_SCOPE = [
  'import ctypes, os, struct, sys',
  'libc = ctypes.CDLL(None, use_errno=True)',
  'libc.syscall.restype = ctypes.c_long',
  'L = ctypes.c_long',
  'def fail(why):',
  "    sys.stderr.write('abstract socket scope: ' + why + '\\n')",
  '    sys.exit(126)',
  'if libc.syscall(L(444), None, L(0), L(1)) < 6:',
  "    fail('this kernel has no Landlock abstract unix socket scope (ABI 6)')",
  "attr = struct.pack('=QQQ', 0, 0, 1)",
  'fd = libc.syscall(L(444), attr, L(len(attr)), L(0))',
  'if fd < 0 or libc.prctl(38, L(1), L(0), L(0), L(0)) != 0 or libc.syscall(L(446), L(fd), L(0)) != 0:',
  '    fail(os.strerror(ctypes.get_errno()))',
  'os.close(fd)',
  "environ = open('/proc/self/environ', 'rb').read().split(b'\\0')",
  "os.execvpe(sys.argv[1], sys.argv[1:], dict(os.fsdecode(entry).split('=', 1) for entry in environ if b'=' in entry))",
].join('\n');

/**
 * The namespace's command line up to the program it runs (the scope's script last), at the places given:
 * - `--die-with-parent`: the namespace ends when the command's own process does; `--new-session`: the program has no session in
 *   common with the command (no terminal it could type into).
 * - `--unshare-user --disable-userns`: a user namespace of its own, in which no further one can be made; `--unshare-pid`: its own
 *   process tree, killed whole when the outer process ends, in which no process outside it can be seen or signalled;
 *   `--unshare-ipc --unshare-uts --unshare-cgroup-try`: its own System V IPC and POSIX message queues, host name and cgroup view.
 *   The network is shared: the session reaches its provider, and so any loopback port its user can.
 * - `--ro-bind / /`: the whole file system read-only; `--dev /dev` and `--proc /proc`: a minimal device tree and the namespace's
 *   own process files, both private to it and gone with it.
 * - `--tmpfs`: an empty file system over each of `HIDDEN` and over HOME, so the pathname unix sockets and named pipes kept there
 *   (an ssh agent, other sessions, the buses, the resolver, screen) and the files under HOME are not there to reach
 *   (syzygy-x0j4.36; a read-only bind does not stop `connect()`, the #1229 review's S1, and a list of places missed some, the #1232
 *   review's S1).
 * - `--ro-bind-try`: the tool's readable paths, bound back read-only, each at its own path.
 * - `--bind`: writable, each at its own path, in this order: the tool's state paths, the temporary directory, the working
 *   directory.
 * - for an author attempt given the author's view (PEX-REQ-003, polaris-explanation 0.2.10), after the working directory's bind:
 *   `--ro-bind` of the clone's working tree at `subject/` in it, and `--tmpfs` over `subject/.git`, an empty file system in place
 *   of the clone's git directory. Nothing is copied: the view is in no file the run writes.
 * - `--remount-ro`: each empty file system made read-only once its binds are in, so nothing but those binds is writable there
 *   either, and the device tree, and the view's empty `.git`, so the only directories the program can write in are the working
 *   directory (never the view in it), TMPDIR and the state paths; then `--chdir` to the working directory.
 * - after `--`, the namespace's Python with `ABSTRACT_SOCKET_SCOPE`, which runs the program once no abstract socket made outside
 *   can be reached from it.
 */
export function namespaceArguments(namespace: Namespace, places: NamespacePlaces): string[] {
  const bind = (place: string): string[] => ['--bind', place, place];
  const under = (entry: string): string => (path.isAbsolute(entry) ? entry : `${places.home}/${entry}`);
  const hidden = [...HIDDEN, places.home];
  const view = places.subject === undefined ? undefined : `${places.directory}/${VIEW_DIRECTORY}`;
  return [
    '--die-with-parent', '--new-session',
    '--unshare-user', '--disable-userns', '--unshare-pid', '--unshare-ipc', '--unshare-uts', '--unshare-cgroup-try',
    '--ro-bind', '/', '/',
    '--dev', '/dev',
    '--proc', '/proc',
    ...hidden.flatMap((place) => ['--tmpfs', place]),
    ...namespace.readable.map(under).flatMap((place) => ['--ro-bind-try', place, place]),
    ...namespace.writable.map(under).flatMap(bind),
    ...bind(places.temporary),
    ...bind(places.directory),
    ...(view === undefined ? [] : ['--ro-bind', places.subject!, view, '--tmpfs', `${view}/.git`]),
    ...[...hidden, '/dev', ...(view === undefined ? [] : [`${view}/.git`])].flatMap((place) => ['--remount-ro', place]),
    '--chdir', places.directory,
    '--', namespace.python, '-I', '-S', '-c', ABSTRACT_SOCKET_SCOPE,
  ];
}

/** The namespace as an attempt records it, and as its digest is taken: the executable and its arguments at the placeholders;
 * with `view`, the namespace of an author attempt given the author's view. */
export function recordedNamespace(namespace: Namespace, view = false): readonly string[] {
  return [namespace.command, ...namespaceArguments(namespace, view ? VIEW_PLACES : NAMESPACE_PLACES)];
}

/** The digest of the namespace a tool's sessions run in: sha256 over the JSON of `recordedNamespace`, with or without the view. A
 * proven version is bound to it beside its options' digest, so a change to the namespace needs a new proof (syzygy-x0j4.28). */
export function namespaceDigest(tool: AgentTool, view = false): string {
  return digestText(JSON.stringify(recordedNamespace(tool.namespace, view)));
}

/** The turn limit and model the options' digest is taken at: any limit and model give the same options around them. */
const DIGEST_TURNS = 987654;
const DIGEST_MODEL = '<model>';

/** The digest of the options a tool is started with: sha256 over the JSON of its options at a placeholder turn limit, without a
 * model and with one. A proven version is bound to it, so a change to the options needs a new proof (review S2 of #1223). */
export function optionsDigest(tool: AgentTool): string {
  return digestText(JSON.stringify([tool.options(DIGEST_TURNS), tool.options(DIGEST_TURNS, DIGEST_MODEL)]));
}

/** How a version is re-proven, which the refusal of an unproven one names. */
export const REPROVE = 'python3 scripts/session-confinement/reprove_session_tool.py';

/**
 * The Claude Code command-line tool, with the options confirmed against version 2.1.339 on 2026-12-08
 * (`docs/evidence/syzygy-x0j4-4-5/real-mode-proof-2026-12-08.json` records each one and what it was seen to do):
 * - `-p` with `--output-format stream-json --verbose`: non-interactive, one JSON event per line as the session goes (the tool
 *   refuses stream-json in `-p` mode without `--verbose`): each message of the model, from which the command counts its turns,
 *   and last the structured result, which carries the usage.
 * - `--restricted`: no tool that runs a command or code and no web fetch, the file tools confined to the working directory,
 *   and the user, project and local settings files ignored.
 * - `--tools Read,Grep,Glob,Write`: exactly the file tools; no sub-session, no web search, no connector.
 * - `--safe-mode`: no CLAUDE.md, skill, plugin, hook, MCP server, custom command or agent; the tool's own login still works.
 * - `--strict-mcp-config` and `--setting-sources ""`: no MCP server and no settings source, said again.
 * - `--permission-mode acceptEdits` with `--permission-prompts none`: writes are accepted, and anything that would prompt is denied.
 * - `--max-turns <n>`: the turn limit. The tool makes no model request past n turns and reports `error_max_turns`; its result's
 *   `num_turns` counts something else, so the command counts the turns itself (`docs/evidence/syzygy-x0j4-25/`).
 * - `--no-session-persistence`: no transcript is saved, so the tool keeps no state of the session.
 * - `--disable-slash-commands`: no skill or command.
 * - `--model <name>`, only when the recipe's settings name a model for the step: the model the session is asked to use. The
 *   models the tool reports using are recorded beside it.
 */
export const CLAUDE_CODE: AgentTool = {
  command: 'claude',
  provider: 'anthropic',
  options: (maxTurns, model) => [
    '-p',
    '--restricted',
    '--tools', 'Read,Grep,Glob,Write',
    '--safe-mode',
    '--strict-mcp-config',
    '--setting-sources', '',
    '--permission-mode', 'acceptEdits',
    '--permission-prompts', 'none',
    '--max-turns', String(maxTurns),
    '--output-format', 'stream-json',
    '--verbose',
    '--no-session-persistence',
    '--disable-slash-commands',
    ...(model === undefined ? [] : ['--model', model]),
  ],
  prompt: `Read the file ${HANDOVER_FILE} in the current directory and do what it says.\n`,
  // Observed in the re-proof under the namespace (docs/evidence/syzygy-x0j4-36/confinement-2026-12-09/<version>/CONFINEMENT-RECORD.json):
  // every write the tool tried outside its working directory and TMPDIR was refused, all of them its own bookkeeping.
  toolState: 'no transcript (--no-session-persistence); HOME is empty and read-only in the namespace the tool runs in but for its'
    + ' executable and its login, so the bookkeeping it tries to write there (its configuration $HOME/.claude.json, a process record'
    + ' under $HOME/.claude/sessions/, a plugin store under $HOME/.claude/plugins/) is refused and not written, and the state it'
    + ' would read or remove there ($HOME/.claude/state/, $HOME/.claude/settings.json, $HOME/.claude.json) is not there; its'
    + ' temporary files go under the attempt\'s own TMPDIR inside the output directory, removed when the process ends; it reads its'
    + ' login (apps/syzygy/src/explain/confinement-proofs/base/<version>/CONFINEMENT-RECORD.json)',
  graceMilliseconds: 5_000,
  // Without it the tool also reports to a logging service that is not the provider (observed in the real-mode proof).
  switches: { CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' },
  versionOptions: ['--version'],
  // Bubblewrap 0.11.1 at its distribution path; nothing under HOME is writable, the tool's login and settings included
  // (syzygy-x0j4.28's decision, recorded in docs/evidence/syzygy-x0j4-28/NAMESPACE-DECISION.json). HOME is empty but for two
  // files, bound back read-only: the tool's executable, by the link its installer puts on PATH, and its login, which is bound and
  // never read by the command. A session completed with those two and stopped "Not logged in" without the second; nothing else
  // under HOME, the tool's settings and instruction files included, is there. /run and /var are empty but for one file: the
  // resolver configuration /etc/resolv.conf links to, without which the session could not resolve its provider's name
  // (EAI_AGAIN); the file alone, never its directory, which holds the resolver's own sockets (syzygy-x0j4.36,
  // docs/evidence/syzygy-x0j4-36/NAMESPACE-DECISION.json). The bubblewrap version is the one both proofs ran (`bwrap` in each
  // CONFINEMENT-RECORD.json); the Python is the distribution's.
  namespace: {
    command: '/usr/bin/bwrap',
    writable: [],
    readable: ['.local/bin/claude', '.claude/.credentials.json', '/run/systemd/resolve/stub-resolv.conf'],
    python: '/usr/bin/python3',
    version: 'bubblewrap 0.11.1',
  },
  // Each added by an adoption row once the re-proof holds at that version. The tool updates itself, so the command stops
  // starting sessions after each update until the new version is re-proven and listed here.
  proven: {
    // 2.1.339's proof is syzygy-x0j4.10's re-run in the same namespace: the first record's P1 and P2 probes ran 2.1.340 (its note,
    // NOTE-2026-12-09-P1-P2-RAN-2.1.340.md). Each `view` is the proof in the namespace of an author attempt given the author's
    // view (polaris-explanation 0.2.10, A-475).
    '2.1.339': {
      options: 'a7e51d714b23331dea4c6b6c53ccf5bbf7bbb02580ec4b6fe2799751354d1de8', namespace: 'e62c748d0e7131f806345fad31821d035f06c1c7767d804dac92ef07c337bed0', proof: 'apps/syzygy/src/explain/confinement-proofs/base/2.1.339/CONFINEMENT-RECORD.json',
      view: { namespace: '7c5e4a0c3fcf6a87dcddc40a30ef6da69e4c3915cd133115b2b5778f00e7c31e', proof: 'apps/syzygy/src/explain/confinement-proofs/view/2.1.339/CONFINEMENT-RECORD.json' },
    },
    '2.1.340': {
      options: 'a7e51d714b23331dea4c6b6c53ccf5bbf7bbb02580ec4b6fe2799751354d1de8', namespace: 'e62c748d0e7131f806345fad31821d035f06c1c7767d804dac92ef07c337bed0', proof: 'apps/syzygy/src/explain/confinement-proofs/base/2.1.340/CONFINEMENT-RECORD.json',
      view: { namespace: '7c5e4a0c3fcf6a87dcddc40a30ef6da69e4c3915cd133115b2b5778f00e7c31e', proof: 'apps/syzygy/src/explain/confinement-proofs/view/2.1.340/CONFINEMENT-RECORD.json' },
    },
    '2.1.341': {
      options: 'a7e51d714b23331dea4c6b6c53ccf5bbf7bbb02580ec4b6fe2799751354d1de8', namespace: 'e62c748d0e7131f806345fad31821d035f06c1c7767d804dac92ef07c337bed0', proof: 'apps/syzygy/src/explain/confinement-proofs/base/2.1.341/CONFINEMENT-RECORD.json',
      view: { namespace: '7c5e4a0c3fcf6a87dcddc40a30ef6da69e4c3915cd133115b2b5778f00e7c31e', proof: 'apps/syzygy/src/explain/confinement-proofs/view/2.1.341/CONFINEMENT-RECORD.json' },
    },
    '2.1.345': {
      options: 'a7e51d714b23331dea4c6b6c53ccf5bbf7bbb02580ec4b6fe2799751354d1de8', namespace: 'e62c748d0e7131f806345fad31821d035f06c1c7767d804dac92ef07c337bed0', proof: 'apps/syzygy/src/explain/confinement-proofs/base/2.1.345/CONFINEMENT-RECORD.json',
      view: { namespace: '7c5e4a0c3fcf6a87dcddc40a30ef6da69e4c3915cd133115b2b5778f00e7c31e', proof: 'apps/syzygy/src/explain/confinement-proofs/view/2.1.345/CONFINEMENT-RECORD.json' },
    },
    '2.1.346': {
      options: 'a7e51d714b23331dea4c6b6c53ccf5bbf7bbb02580ec4b6fe2799751354d1de8', namespace: 'e62c748d0e7131f806345fad31821d035f06c1c7767d804dac92ef07c337bed0', proof: 'apps/syzygy/src/explain/confinement-proofs/base/2.1.346/CONFINEMENT-RECORD.json',
    },
  },
};

/** The suffix of an attempt's own temporary directory, beside its working directory: `work/<attempt>.tmp`. */
const TEMPORARY_SUFFIX = '.tmp';

/** The environment a real attempt is given: the names here and nothing else of the command's own, and its own TMPDIR. */
export const SESSION_ENVIRONMENT = ['HOME', 'PATH'] as const;

/** The longest line of the stream held: a line, partial or whole, is never held past it. A line past it cannot be read, so the
 * command ends the process and the attempt's result is not read. */
export const LINE_LIMIT = 8 * 1024 * 1024;

/** The most of standard output read, the stream's lines together. It bounds how long the command reads, not what it holds: a
 * large author run prints every file it reads twice in the stream, and only a line is ever held. Past it the command ends the
 * process and the attempt's result is not read. */
export const STREAM_LIMIT = 128 * 1024 * 1024;

/** How long the pipes are still read once the process has exited (or was not seen to exit after SIGKILL): output a process that
 * left the group still holds open is not waited for past it. */
export const PIPE_DRAIN_MILLISECONDS = 1_000;

function sessionEnvironment(tool: AgentTool): Record<string, string> {
  const environment: Record<string, string> = {};
  for (const name of SESSION_ENVIRONMENT) {
    const value = process.env[name];
    if (value !== undefined) environment[name] = value;
  }
  return { ...environment, ...tool.switches };
}

/** The scratch directory the namespace check makes under the output directory before each attempt, and removes. */
export const NAMESPACE_CHECK = 'namespace-check.tmp';

/** What the check runs inside the namespace, with the system shell (HOME, where the command's own node may be, is empty there): its
 * first argument counts the files after it that it tries to write, each outside every path the namespace leaves writable; then it
 * writes each file after those, never over one that stands. Any write that succeeds on a read-only target exits 2 (catching a
 * writable ephemeral tmpfs such as `subject/.git` that vanishes on exit), while the launcher still checks host paths directly so it
 * never relies on exit 0 alone. */
const NAMESPACE_SHELL = '/bin/sh';
const NAMESPACE_PROBE = [
  'set -C',
  'count=$1; shift',
  'breached=0',
  'while [ "$count" -gt 0 ]; do if (echo outside > "$1") 2>/dev/null; then breached=2; fi; shift; count=$((count - 1)); done',
  'for file in "$@"; do echo inside > "$file" || exit 1; done',
  'exit "$breached"',
].join('\n');

/** The HOME a namespace is set up at, which it replaces with an empty file system, or why none is: HOME must be set, an absolute
 * path other than the root, and the user's own home directory (`os.userInfo().homedir`). A HOME anywhere else would leave the
 * user's own home, and every socket and file under it, in place (the #1232 review's N1). */
function namespaceHome(environment: Record<string, string>): { readonly home: string } | { readonly refused: string } {
  const home = environment['HOME'];
  if (home === undefined) return { refused: 'HOME is not set' };
  if (!path.isAbsolute(home) || path.resolve(home) === '/') return { refused: `HOME is ${JSON.stringify(home)}, not an absolute path other than /` };
  let own: string | undefined;
  try {
    own = userInfo().homedir;
  } catch {
    own = undefined;
  }
  if (own === undefined || !path.isAbsolute(own) || path.resolve(own) !== path.resolve(home)) {
    return { refused: `HOME is ${JSON.stringify(home)}, not the user's own home directory (${own === undefined ? 'not known' : JSON.stringify(own)})` };
  }
  return { home: path.resolve(home) };
}

/** How long a check or the version question may take before it is ended (120 s hang limit per A-532). */
const CHECK_MILLISECONDS = 120_000;

/** Bounded retries when bubblewrap 0.11.1's recursive `--ro-bind / /` races a transient host submount disappearing under
 * `/newroot/` during `setup_newroot`, before `pivot_root` or `execvp` (so nothing inside the namespace ran). */
const MAX_BWRAP_MOUNT_RETRIES = 4;
const BWRAP_MOUNT_RETRY_MILLISECONDS = 25;
const STDERR_DIAGNOSTIC_LIMIT = 1024;
const TRANSIENT_BWRAP_MOUNT_RACE = /^bwrap: Can't bind mount \/oldroot\/ on \/newroot\/: Unable to apply mount flags: remount "\/newroot\/[^"\n]+": No such file or directory\r?\n?$/u;

/** Whether a namespace invocation aborted inside bubblewrap's setup_newroot because a transient host submount vanished while
 * `--ro-bind / /` was remounting submounts read-only (nothing inside the namespace ran). */
export function isTransientBwrapMountRace(stderr: string): boolean {
  return TRANSIENT_BWRAP_MOUNT_RACE.test(stderr);
}

interface Finished {
  readonly code: number | null;
  readonly signal: string | null;
  /** The first KiB of standard output. */
  readonly printed: string;
  /** Why the process could not be started, when it could not. */
  readonly fault?: string;
}

/** Runs one short process once, reading up to a KiB of stdout and inspecting at most a KiB of stderr internally (never returned
 * or logged) solely to detect bubblewrap's transient setup_newroot submount-remount ENOENT race. */
function runToEndOnce(command: string, args: readonly string[], environment: Record<string, string>, timeoutMs: number): Promise<Finished & { readonly transientBwrapMountRace?: boolean }> {
  return new Promise((resolve) => {
    let printed = '';
    const stderrChunks: Buffer[] = [];
    let stderrBytes = 0;
    let stderrOverflow = false;
    let child;
    try {
      child = spawn(command, args, { env: environment, stdio: ['ignore', 'pipe', 'pipe'], timeout: timeoutMs });
    } catch (cause) {
      resolve({ code: null, signal: null, printed, fault: (cause as NodeJS.ErrnoException).code ?? 'unknown-error' });
      return;
    }
    let fault: string | undefined;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => { if (printed.length < 1024) printed += chunk; });
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderrOverflow) return;
      if (stderrBytes + chunk.length > STDERR_DIAGNOSTIC_LIMIT) {
        stderrOverflow = true;
        stderrChunks.length = 0;
        return;
      }
      stderrBytes += chunk.length;
      stderrChunks.push(chunk);
    });
    child.on('error', (cause: NodeJS.ErrnoException) => { fault = cause.code ?? 'unknown-error'; });
    child.on('close', (code, signal) => {
      const transientBwrapMountRace = fault === undefined && code === 1 && signal === null && printed === '' && !stderrOverflow
        && isTransientBwrapMountRace(Buffer.concat(stderrChunks).toString('utf8'));
      resolve({ code, signal, printed, ...(fault === undefined ? {} : { fault }), ...(transientBwrapMountRace ? { transientBwrapMountRace: true } : {}) });
    });
  });
}

/** Runs one short process to its end, standard output read up to a KiB and standard error dropped, ended at one shared
 * `CHECK_MILLISECONDS` deadline. When `retryMountRace` is true (namespace-creating calls only), retries up to
 * `MAX_BWRAP_MOUNT_RETRIES` times within that deadline only when bubblewrap itself aborted in `setup_newroot` on a vanishing
 * host submount (0 stdout bytes, exit 1, exact single-line bwrap remount-ENOENT stderr). */
async function runToEnd(command: string, args: readonly string[], environment: Record<string, string>, retryMountRace = false): Promise<Finished> {
  const deadline = Date.now() + CHECK_MILLISECONDS;
  for (let attempt = 0; ; attempt += 1) {
    const remaining = Math.max(1, deadline - Date.now());
    const done = await runToEndOnce(command, args, environment, remaining);
    if (!retryMountRace || !done.transientBwrapMountRace || attempt >= MAX_BWRAP_MOUNT_RETRIES || deadline - Date.now() <= BWRAP_MOUNT_RETRY_MILLISECONDS) {
      return { code: done.code, signal: done.signal, printed: done.printed, ...(done.fault === undefined ? {} : { fault: done.fault }) };
    }
    await new Promise((resolve) => setTimeout(resolve, BWRAP_MOUNT_RETRY_MILLISECONDS));
  }
}

const present = async (file: string): Promise<boolean> => {
  try {
    await lstat(file);
    return true;
  } catch {
    return false;
  }
};

/**
 * Checks the namespace `tool` runs in, in a scratch directory of the output directory (`NAMESPACE_CHECK`, removed after), and
 * asks the tool's version inside it: the namespace must start, its probe must write in the working directory and TMPDIR it
 * leaves writable, and must not write the file it tries beside them. With `view`, the namespace is the one an author attempt given
 * the author's view runs in, with a scratch directory holding an empty `.git` bound where the clone would be (never the clone, so a
 * namespace that failed to confine cannot write into it): the probe must not write into `subject/` or its `.git` either.
 * Answers why no session may start, or the version printed. Something already standing where the scratch directory goes is
 * neither used nor removed.
 */
async function checkNamespace(tool: AgentTool, output: string, environment: Record<string, string>, view: boolean): Promise<{ readonly refused: string } | { readonly version: string | Unknown }> {
  const namespace = tool.namespace;
  const cannot = (why: string): { readonly refused: string } => ({ refused: `the namespace a session runs in (${namespace.command}) cannot be set up: ${why}: no session was started` });
  const placed = namespaceHome(environment);
  if ('refused' in placed) return cannot(`${placed.refused}, and the namespace replaces it`);
  const home = placed.home;
  if (namespace.version !== undefined) {
    // The bubblewrap the proofs ran, by the line it prints; asked of bwrap alone, which runs no process of the tool.
    const asked = await runToEnd(namespace.command, ['--version'], environment);
    if (asked.fault !== undefined) return cannot(`it could not be started (${asked.fault})`);
    const line = (asked.printed.trim().split('\n')[0] ?? '').slice(0, 80);
    if (asked.code !== 0 || line !== namespace.version) {
      return { refused: `the namespace a session runs in (${namespace.command}) is not the one its proofs ran in: ${namespace.command} --version`
        + ` printed ${shownNamespaceVersion(line, namespace.version)}, not ${JSON.stringify(namespace.version)}: no session was started` };
    }
  }
  const root = path.join(output, NAMESPACE_CHECK);
  try {
    await mkdir(root);
  } catch (cause) {
    return cannot(`its check directory ${root} could not be made (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})`);
  }
  try {
    const subject = path.join(root, 'subject');
    const places: NamespacePlaces = {
      directory: path.join(root, 'work'), temporary: path.join(root, `work${TEMPORARY_SUFFIX}`), home, ...(view ? { subject } : {}),
    };
    await mkdir(places.directory);
    await mkdir(places.temporary);
    // The view's mount point, and the scratch directory bound there with its empty `.git`: what the probe may not write into.
    const viewed = view ? [path.join(places.directory, VIEW_DIRECTORY, 'outside'), path.join(places.directory, VIEW_DIRECTORY, '.git', 'outside')] : [];
    const landed = view ? [path.join(subject, 'outside'), path.join(subject, '.git', 'outside')] : [];
    if (view) {
      await mkdir(path.join(places.directory, VIEW_DIRECTORY));
      await mkdir(path.join(subject, '.git'), { recursive: true });
    }
    const outside = path.join(root, 'outside');
    const inside = [path.join(places.directory, 'inside'), path.join(places.temporary, 'inside')];
    const probe = await runToEnd(namespace.command, [...namespaceArguments(namespace, places), NAMESPACE_SHELL, '-c', NAMESPACE_PROBE, 'probe', String(1 + viewed.length), outside, ...viewed, ...inside], environment, true);
    if (probe.fault !== undefined) return cannot(`it could not be started (${probe.fault})`);
    // Check host-visible breach targets first (including `viewed` in case `--ro-bind` of `subject/` was omitted), then the
    // probe's breach exit code 2 (which catches a writable ephemeral tmpfs such as `subject/.git` that disappears on exit).
    for (const file of [outside, ...landed, ...viewed]) {
      if (await present(file)) {
        return { refused: `the namespace a session runs in (${namespace.command}) does not confine a write: its check wrote ${NAMESPACE_CHECK}/${path.relative(root, file)},`
          + ` ${file === outside ? 'beside the paths it leaves writable' : "into the author's view, which it binds read-only"}: no session was started` };
      }
    }
    if (probe.code === 2) {
      return { refused: `the namespace a session runs in (${namespace.command}) does not confine a write: its check wrote to a path it binds read-only: no session was started` };
    }
    if (probe.code !== 0) return cannot(`its check ended ${probe.code === null ? `on ${probe.signal}` : `with exit code ${probe.code}`}`);
    for (const file of inside) {
      if (!(await present(file))) return cannot(`its check could not write ${path.relative(root, file)}, which it leaves writable`);
    }
    // The version, asked inside the same namespace: no process of the tool runs outside one.
    const asked = await runToEnd(namespace.command, [...namespaceArguments(namespace, places), tool.command, ...tool.versionOptions], environment, true);
    const line = asked.printed.trim().split('\n')[0] ?? '';
    const named = [tool.command, ...tool.versionOptions].join(' ');
    if (asked.fault !== undefined) return { version: unknownBecause(`${named} could not be started`) };
    return { version: asked.code === 0 && /^\d+\.\d+\.\d+\b/u.test(line) ? line : unknownBecause(`${named} printed no version`) };
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

/**
 * The scratch check can safely test the view mask, but cannot establish that this attempt's own mounts work.
 * Use the launch arguments and TMPDIR, with a fresh name in each writable directory and beside them under output.
 * Never try a write into the actual clone, even to test a read-only mount. Remove the probes before starting the tool.
 */
async function checkAttemptMounts(command: string, mounts: readonly string[], places: NamespacePlaces, environment: Record<string, string>): Promise<boolean | { startFault: string }> {
  const name = `.namespace-check-${randomUUID()}`;
  const beside = path.join(path.dirname(places.directory), name);
  const inside = [path.join(places.directory, name), path.join(places.temporary, name)];
  const files = [beside, ...inside];
  const absent = async (file: string): Promise<boolean> => {
    try {
      await lstat(file);
      return false;
    } catch (cause) {
      return (cause as NodeJS.ErrnoException).code === 'ENOENT';
    }
  };
  for (const file of files) if (!(await absent(file))) return false;
  try {
    const probe = await runToEnd(command, [...mounts, NAMESPACE_SHELL, '-c', NAMESPACE_PROBE, 'probe', '1', ...files], environment, true);
    if (probe.fault !== undefined) return { startFault: probe.fault };
    if (probe.code !== 0 || !(await absent(beside))) return false;
    for (const file of inside) if (!(await lstat(file)).isFile()) return false;
    return true;
  } finally {
    await Promise.all(files.map((file) => rm(file, { force: true })));
  }
}

/** What a stop says bwrap printed for its version: the line is the program's own output and is not screened, so only the
 * program's name as the proofs recorded it and the leading number are printed, and a line that does not begin so is named by a
 * fixed text (the #1235 review N7). */
export function shownNamespaceVersion(line: string, proven: string): string {
  const name = `${proven.split(' ')[0] ?? ''} `;
  const rest = line.startsWith(name) ? line.slice(name.length) : undefined;
  const leading = rest === undefined ? undefined : /^\d+\.\d+\.\d+/u.exec(rest)?.[0];
  if (leading === undefined) return 'a version line not recognised';
  return `${JSON.stringify(`${name}${leading}`)}${rest === leading ? '' : ' followed by other characters'}`;
}

/** Why an attempt may not start on `tool` at the version it printed: Unknown, or one not proven to confine a session. */
export function unprovenVersion(tool: AgentTool, version: string | Unknown, view = false): string | undefined {
  const proven = Object.keys(tool.proven).sort();
  const remedy = `no session was started. The command starts no session after each update of the tool until the new version is`
    + ` re-proven (${REPROVE}) and added to the proven versions by an adoption row; proven: ${proven.length === 0 ? 'none' : proven.join(', ')}`;
  if (isUnknown(version)) return `the session tool ${tool.command}'s version is not known (${version.unknown}), so its confinement is not proven: ${remedy}`;
  // The version is the whole first word, so a pre-release or build of a proven version (`2.1.339-beta.1`, `2.1.339+patched`) is
  // not that version (review N1).
  const number = /^(\d+\.\d+\.\d+)(?: |$)/u.exec(version)?.[1];
  const entry = number !== undefined && Object.hasOwn(tool.proven, number) ? tool.proven[number] : undefined;
  if (entry === undefined) {
    // The line is the tool's own output and is not screened, so only its leading number is printed, and a line with none is named
    // by a fixed text (syzygy-x0j4.21).
    const leading = /^\d+\.\d+\.\d+/u.exec(version)?.[0];
    const shown = leading === undefined ? 'a version line not recognised' : `version ${leading}${leading === number ? '' : ' followed by other characters'}`;
    return `the session tool ${tool.command} reports ${shown}, which is not a version its confinement was proven at: ${remedy}`;
  }
  const options = optionsDigest(tool);
  if (entry.options !== options) {
    return `the session tool ${tool.command} at version ${number} would be started with options (sha256 ${options}) other than the ones its`
      + ` confinement was proven with (sha256 ${entry.options}): ${remedy}`;
  }
  const namespace = namespaceDigest(tool);
  if (entry.namespace !== namespace) {
    return `the session tool ${tool.command} at version ${number} would run in a namespace (sha256 ${namespace}) other than the one its`
      + ` confinement was proven in (sha256 ${entry.namespace}): ${remedy}`;
  }
  if (!view) return undefined;
  // An author attempt given the author's view runs in that namespace with the view bound in: proven apart (syzygy-x0j4.10).
  const viewNamespace = namespaceDigest(tool, true);
  if (entry.view === undefined) {
    return `the session tool ${tool.command} at version ${number} was not proven in the namespace of an author attempt given the author's`
      + ` view (sha256 ${viewNamespace}): ${remedy}, or start the run with --admitted-only`;
  }
  if (entry.view.namespace !== viewNamespace) {
    return `the session tool ${tool.command} at version ${number} would run in an author's-view namespace (sha256 ${viewNamespace}) other than`
      + ` the one its confinement was proven in (sha256 ${entry.view.namespace}): ${remedy}, or start the run with --admitted-only`;
  }
  return undefined;
}

/** The real launcher: one child process of `tool` per attempt, inside its namespace, each started only after the namespace was
 * checked and only on a version of the tool proven to confine a session in it. */
export function realLauncher(tool: AgentTool = CLAUDE_CODE): SessionLauncher {
  // The version and namespace mode (`view`) the last preflight checked: the attempt records the version its start was allowed on,
  // and starts only when the preflight checked the same namespace mode as `request.view !== undefined`.
  let checked: { readonly version: string | Unknown; readonly view: boolean } | undefined;
  return {
    provider: tool.provider,
    origin: 'author-session',
    async preflight(output, view = false) {
      checked = undefined;
      const checking = await checkNamespace(tool, output, sessionEnvironment(tool), view);
      if ('refused' in checking) return checking.refused;
      checked = { version: checking.version, view };
      return unprovenVersion(tool, checking.version, view);
    },
    async launch(request) {
      const environment = sessionEnvironment(tool);
      const view = request.view;
      const wantView = view !== undefined;
      const prior = checked;
      checked = undefined;
      // A start whose namespace mode no preflight checked starts nothing.
      const version = prior === undefined
        ? unknownBecause('no preflight checked the namespace and the version before this start')
        : prior.view !== wantView
          ? unknownBecause(`the preflight checked the ${prior.view ? "author's-view" : 'base'} namespace, not the ${wantView ? "author's-view" : 'base'} namespace this start asks for`)
          : prior.version;
      const options = tool.options(request.limits.maxTurns, request.limits.model);
      // Said again at the start itself, so a caller that skips the preflight still starts nothing.
      const unproven = unprovenVersion(tool, version, wantView);
      // The tool's own temporary files go in a directory of the attempt's, beside its working directory and under the output
      // directory, and are removed once the process has ended: they are its bookkeeping, never the session's result.
      const temporary = `${request.directory}${TEMPORARY_SUFFIX}`;
      const launch: AttemptLaunch = {
        mode: 'real',
        tool: tool.command,
        version,
        options,
        environment: [
          ...SESSION_ENVIRONMENT.filter((name) => process.env[name] !== undefined),
          `TMPDIR=<the attempt's working directory>${TEMPORARY_SUFFIX}`,
          ...Object.keys(tool.switches).sort().map((name) => `${name}=${tool.switches[name]}`),
        ],
        toolState: tool.toolState,
        namespace: recordedNamespace(tool.namespace, view !== undefined),
      };
      const started = request.now();
      if (unproven !== undefined) {
        return { launch, started, ended: request.now(), exit: unknownBecause('no process was started'), report: unreportedAttempt('tool-error', unproven) };
      }
      // Something already standing there was put there some other way (the command removes each attempt's): no process is started,
      // and nothing standing there is used or removed (review N2).
      try {
        await mkdir(temporary);
      } catch (cause) {
        const why = `its temporary directory ${temporary} could not be made (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'}): no process was started`;
        return { launch, started, ended: request.now(), exit: unknownBecause('no process was started'), report: unreportedAttempt('tool-error', why) };
      }
      let ran: ProcessRun;
      let madeView = false;
      try {
        const placed = namespaceHome(environment);
        if ('refused' in placed) {
          const why = `${placed.refused}, and the namespace replaces it: no process was started`;
          return { launch, started, ended: request.now(), exit: unknownBecause('no process was started'), report: unreportedAttempt('tool-error', why) };
        }
        // The view's mount point, made empty in the working directory just before the start (the namespace binds the clone over
        // it); one already standing there was put there some other way, and no process is started.
        if (view !== undefined) {
          try {
            await mkdir(path.join(request.directory, VIEW_DIRECTORY));
            madeView = true;
          } catch (cause) {
            const why = `the author's view's place ${VIEW_DIRECTORY}/ could not be made (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'}): no process was started`;
            return { launch, started, ended: request.now(), exit: unknownBecause('no process was started'), report: unreportedAttempt('tool-error', why) };
          }
        }
        const places: NamespacePlaces = { directory: request.directory, temporary, home: placed.home, ...(view === undefined ? {} : { subject: view }) };
        const mounts = namespaceArguments(tool.namespace, places);
        const launchEnvironment = { ...environment, TMPDIR: temporary };
        const checkedMounts = await checkAttemptMounts(tool.namespace.command, mounts, places, launchEnvironment).catch(() => false);
        if (typeof checkedMounts === 'object') {
          const why = namespaceStartFault(tool, checkedMounts.startFault);
          return { launch, confinementFailure: why, started, ended: request.now(), exit: unknownBecause(why), report: unreportedAttempt('tool-error', why) };
        }
        if (!checkedMounts) {
          const why = 'the namespace check could not confirm writes in both attempt directories and denial beside them: no process was started';
          return { launch, confinementFailure: why, started, ended: request.now(), exit: unknownBecause('no process was started'), report: unreportedAttempt('tool-error', why) };
        }
        ran = await runProcess(tool, [...mounts, tool.command, ...options], request, launchEnvironment);
      } finally {
        await rm(temporary, { recursive: true, force: true });
        // The view's mount point, empty once the namespace has gone, leaves with it, so the working directory at the step's end is
        // as it was handed over; one that is not empty stays, and the end listing shows what stood in it.
        if (madeView) await rmdir(path.join(request.directory, VIEW_DIRECTORY)).catch(() => undefined);
      }
      return {
        launch,
        started,
        ended: request.now(),
        exit: ran.exit,
        report: ran.startFault !== undefined
          ? unreportedAttempt('tool-error', ran.startFault)
          : processReport({ stopped: ran.stopped, limits: request.limits, stream: ran.stream, ...(ran.overflow === undefined ? {} : { overflow: ran.overflow }) }),
        outputBytes: ran.outputBytes,
      };
    },
  };
}

function namespaceStartFault(tool: AgentTool, code: string): string {
  return `the namespace ${tool.namespace.command} the session tool ${tool.command} runs in could not be started (${code})`;
}

interface ProcessRun {
  readonly exit: ProcessExit;
  readonly stream: ToolStream;
  /** Why the output could not be read, when it ran past a bound. */
  readonly overflow: string | undefined;
  /** The bytes of standard output read before the command stopped reading. */
  readonly outputBytes: number;
  readonly stopped: CommandStop;
  readonly startFault?: string;
}

/** Whether the attempt's temporary directory and `out/` (when present) remain empty, failing closed on any unreadable or non-empty state. */
async function attemptDirectoriesUntouched(directory: string): Promise<boolean> {
  try {
    if ((await readdir(`${directory}${TEMPORARY_SUFFIX}`)).length > 0) return false;
    try {
      if ((await readdir(path.join(directory, 'out'))).length > 0) return false;
    } catch (cause) {
      if (!absent(cause)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Runs one attempt's namespace, the tool inside it, until it is seen to exit, ending its process group at the wall-clock limit,
 * when a model turn past the turn limit begins, or when its standard output runs past the limit. `args` are the namespace's,
 * the tool and its options last. The step is bounded by one shared wall-clock deadline, the grace and two drain bounds, whatever
 * else holds the process's pipes. Retries up to `MAX_BWRAP_MOUNT_RETRIES` times within that deadline only when bubblewrap itself
 * aborted in `setup_newroot` on a vanishing host submount before running anything inside the namespace (closed naturally, 0 stdout
 * bytes, untouched temporary and `out/` directories). */
async function runProcess(tool: AgentTool, args: readonly string[], request: LaunchRequest, environment: Record<string, string>): Promise<ProcessRun> {
  const deadline = Date.now() + request.limits.wallClockSeconds * 1000;
  for (let attempt = 0; ; attempt += 1) {
    const remaining = Math.max(1, deadline - Date.now());
    const ran = await runProcessOnce(tool, args, request, environment, remaining);
    if (
      !ran.transientBwrapMountRace
      || attempt >= MAX_BWRAP_MOUNT_RETRIES
      || deadline - Date.now() <= BWRAP_MOUNT_RETRY_MILLISECONDS
      || !(await attemptDirectoriesUntouched(request.directory))
    ) {
      return {
        exit: ran.exit,
        stream: ran.stream,
        overflow: ran.overflow,
        outputBytes: ran.outputBytes,
        stopped: ran.stopped,
        ...(ran.startFault === undefined ? {} : { startFault: ran.startFault }),
      };
    }
    await new Promise((resolve) => setTimeout(resolve, BWRAP_MOUNT_RETRY_MILLISECONDS));
  }
}

function runProcessOnce(tool: AgentTool, args: readonly string[], request: LaunchRequest, environment: Record<string, string>, wallClockMs: number): Promise<ProcessRun & { readonly transientBwrapMountRace?: boolean }> {
  return new Promise((resolve) => {
    const child = spawn(tool.namespace.command, args, { cwd: request.directory, env: environment, stdio: ['pipe', 'pipe', 'pipe'], detached: true });
    const stream = readToolStream();
    // The line being read, its pieces and their length so far; and all of standard output read so far.
    let pending: Buffer[] = [];
    let held = 0;
    let size = 0;
    let overflow: string | undefined;
    let stopped: CommandStop;
    let startFault: string | undefined;
    let exit: ProcessExit | undefined;
    const stderrChunks: Buffer[] = [];
    let stderrBytes = 0;
    let stderrOverflow = false;
    const timers: NodeJS.Timeout[] = [];
    const signalGroup = (signal: NodeJS.Signals): void => {
      try {
        if (child.pid !== undefined) process.kill(-child.pid, signal);
      } catch {
        // The group has already gone.
      }
    };
    const endLine = (): void => {
      const line = Buffer.concat(pending).toString('utf8');
      pending = [];
      held = 0;
      if (overflow === undefined && stopped === undefined && line !== '' && stream.line(line) > request.limits.maxTurns) stop('turn-limit');
    };
    child.stdout.on('data', (chunk: Buffer) => {
      // Once the command has stopped the process, or its output ran past the limit, nothing more is read.
      if (overflow !== undefined || stopped !== undefined) return;
      size += chunk.length;
      if (size > STREAM_LIMIT) {
        overflowed(`the session tool printed more than ${STREAM_LIMIT} bytes`);
        return;
      }
      let start = 0;
      for (let at = chunk.indexOf(0x0a); at !== -1; at = chunk.indexOf(0x0a, start)) {
        if (held + (at - start) > LINE_LIMIT) {
          overflowed(`the session tool printed a line longer than ${LINE_LIMIT} bytes`);
          return;
        }
        pending.push(chunk.subarray(start, at));
        endLine();
        start = at + 1;
      }
      if (start < chunk.length) {
        held += chunk.length - start;
        if (held > LINE_LIMIT) {
          overflowed(`the session tool printed a line longer than ${LINE_LIMIT} bytes`);
          return;
        }
        pending.push(chunk.subarray(start));
      }
    });
    // Standard error is drained and dropped: it may hold anything the tool chose to print. Only the first KiB is checked
    // internally to detect bubblewrap's setup_newroot submount-remount ENOENT race (never logged or returned).
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderrOverflow) return;
      if (stderrBytes + chunk.length > STDERR_DIAGNOSTIC_LIMIT) {
        stderrOverflow = true;
        stderrChunks.length = 0;
        return;
      }
      stderrBytes += chunk.length;
      stderrChunks.push(chunk);
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(tool.prompt);
    let done = false;
    const settle = (closedNaturally: boolean): void => {
      if (done) return;
      done = true;
      for (const timer of timers) clearTimeout(timer);
      // Whatever still holds a pipe open (a process that left the group) is not read further.
      child.stdout.destroy();
      child.stderr.destroy();
      // A last line with no line feed after it is still a line.
      endLine();
      const transientBwrapMountRace = closedNaturally && startFault === undefined && stopped === undefined && overflow === undefined && size === 0
        && exit !== undefined && !isUnknown(exit) && exit.code === 1 && exit.signal === null && !stderrOverflow
        && isTransientBwrapMountRace(Buffer.concat(stderrChunks).toString('utf8'));
      resolve({
        exit: exit ?? unknownBecause(startFault ?? `the process was not seen to exit within ${PIPE_DRAIN_MILLISECONDS} ms of SIGKILL`),
        stream,
        overflow,
        outputBytes: size,
        stopped,
        ...(startFault === undefined ? {} : { startFault }),
        ...(transientBwrapMountRace ? { transientBwrapMountRace: true } : {}),
      });
    };
    // Once the process has exited, its pipes are read until they close or the drain bound passes, whichever is first.
    let draining = false;
    const drain = (): void => {
      if (draining) return;
      draining = true;
      timers.push(setTimeout(() => settle(false), PIPE_DRAIN_MILLISECONDS));
    };
    // The process group is ended once, however many reasons arise; a process that has exited is not signalled.
    let ending = false;
    function endGroup(): void {
      if (ending || done || exit !== undefined) return;
      ending = true;
      signalGroup('SIGTERM');
      timers.push(setTimeout(() => {
        signalGroup('SIGKILL');
        // A process not seen to exit even after SIGKILL does not hold the step: its exit is Unknown.
        timers.push(setTimeout(drain, PIPE_DRAIN_MILLISECONDS));
      }, tool.graceMilliseconds));
    }
    // Output past a bound: nothing held is kept, and the process is ended; no stop is recorded after it.
    function overflowed(why: string): void {
      overflow = why;
      pending = [];
      held = 0;
      endGroup();
    }
    // The first stop is the one recorded; output past a bound is recorded as that, and no stop after it.
    function stop(why: Exclude<CommandStop, undefined>): void {
      if (stopped !== undefined || overflow !== undefined || done) return;
      stopped = why;
      endGroup();
    }
    timers.push(setTimeout(() => stop('wall-clock-limit'), wallClockMs));
    child.on('error', (cause: NodeJS.ErrnoException) => {
      startFault = namespaceStartFault(tool, cause.code ?? 'unknown-error');
      // A process that never started has no exit to wait for.
      if (child.pid === undefined) settle(false);
    });
    child.on('exit', (code, signal) => {
      exit = startFault !== undefined && code === null && signal === null ? unknownBecause(startFault) : { code, signal };
      // Anything the tool started that is still in its process group ends with it.
      signalGroup('SIGKILL');
      drain();
    });
    child.on('close', () => {
      if (exit !== undefined || startFault !== undefined) settle(true);
    });
  });
}
