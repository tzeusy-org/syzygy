// The one egress choke point of a run, and the working directories it guards (PEX-REQ-002, PEX-REQ-003; tasks 1.2 and 1.3;
// `design.md`, "The sessions"). A session receives repository content only as `work/<attempt>/` under the output directory:
// `source/`, a copy of the admitted set and nothing else of the subject, the files the run built for it (screened, each with its
// class), and an empty `out/` for what it hands back. Giving an attempt its directory is one send. `send` is the only way an
// attempt starts: it reads the declaration again, records any provider the operator withdrew with the instant it saw that,
// lists the directory as it stands, asks the core's egress check, and writes the send record into the run record before it
// calls `start`. A refused send is recorded too, with its reason and never its content, and starts nothing. A run left with no
// provider is blocked.
//
// What an attempt hands back is read by `intake` only from its `out/`, screened as generated text (file names included), and
// kept under `candidates/<attempt>/`: a match is redacted in place with the withheld marker, and each redaction is recorded by
// location and digest. The raw files the attempt wrote are then removed, so no unscreened text stays in the output directory. The session runner that starts real or stand-in processes through `send` is task 1.17.
import { lstat, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import {
  SOURCE_DIRECTORY,
  decideSend,
  providersLeft,
  screenGenerated,
  screenGeneratedBytes,
  withdrawnBetween,
  WITHHELD_MARKER,
  type BuiltFile,
  type ContentClass,
  type Declaration,
  type DeclaredPolicy,
  type GeneratedRedaction,
  type RunRecord,
  type Unknown,
  type WorkingEntry,
} from '@syzygy/polaris-explanation';
import { readDeclarationFile } from './command.js';

const ATTEMPT = /^[a-z0-9][a-z0-9-]{0,63}$/u;
const digest = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** A file the run makes for an attempt: its path under the working directory, its bytes, and the class of what it holds. */
export interface FileToBuild {
  readonly path: string;
  readonly bytes: Uint8Array;
  readonly class: ContentClass;
}

export type SendOutcome = { readonly sent: true } | { readonly refused: string } | { readonly blocked: string };

export interface IntakeOutcome {
  /** The kept files under `candidates/<attempt>/`, by path relative to it. */
  readonly kept: readonly string[];
  readonly withheld: number;
}

/** A prepared run, as the session step sees it: the working directories, the one choke point, and the intake. */
export interface PreparedRun {
  readonly output: string;
  workingDirectory(attempt: string, files?: readonly FileToBuild[]): Promise<string>;
  send(attempt: string, provider: string, start: (directory: string) => Promise<void>): Promise<SendOutcome>;
  intake(attempt: string): Promise<IntakeOutcome>;
}

export interface RunState {
  readonly out: string;
  readonly declarationFile: string;
  readonly now: () => string;
  readonly current: () => RunRecord;
  readonly write: (next: RunRecord) => Promise<void>;
  /** The admitted files' bytes, by path, as read at the pin. */
  readonly admittedBytes: ReadonlyMap<string, Uint8Array>;
  /** The declared policy, for generated text; a stand-in source screen comes without one, and then every generated text is withheld. */
  readonly policy: DeclaredPolicy | undefined;
}

/** Every entry under `root`, by path relative to it with `/` separators: regular files with their digest, anything else as other. */
async function entriesUnder(root: string): Promise<WorkingEntry[]> {
  const found: WorkingEntry[] = [];
  const walk = async (directory: string): Promise<void> => {
    for (const name of (await readdir(directory)).sort()) {
      const full = path.join(directory, name);
      const relative = path.relative(root, full).split(path.sep).join('/');
      const stats = await lstat(full);
      if (stats.isDirectory()) await walk(full);
      else if (stats.isFile()) found.push({ path: relative, kind: 'file', sha256: digest(await readFile(full)) });
      else found.push({ path: relative, kind: 'other', sha256: '' });
    }
  };
  await walk(root);
  return found;
}

const safeRelative = (relative: string): boolean =>
  relative.length > 0 && !relative.includes('\\') && relative.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');

/** Opens the session step's view of a prepared run. */
export function openPreparedRun(state: RunState): PreparedRun {
  const built = new Map<string, BuiltFile[]>();
  let lastSeen: Declaration | Unknown = state.current().declaration;
  const withdrawn: string[] = [];

  const recordRedactions = async (entries: readonly GeneratedRedaction[]): Promise<void> => {
    if (entries.length === 0) return;
    const record = state.current();
    await state.write({ ...record, redactions: [...record.redactions, ...entries] });
  };

  /** A generated name or text screened; with no declared policy, withheld whole (fail closed). */
  const screenText = (text: string) =>
    state.policy === undefined ? ({ kind: 'withheld', class: 'unclassifiable-excluded', sha256: digest(new TextEncoder().encode(text)) } as const) : screenGenerated(state.policy, text);
  const screenBytes = (bytes: Uint8Array) =>
    state.policy === undefined ? ({ kind: 'withheld', class: 'unclassifiable-excluded', sha256: digest(bytes) } as const) : screenGeneratedBytes(state.policy, bytes);
  const recordedName = (name: string): string => {
    const screened = screenText(name);
    return screened.kind === 'withheld' ? WITHHELD_MARKER : screened.text;
  };

  const directoryOf = (attempt: string): string => {
    if (!ATTEMPT.test(attempt)) throw new Error(`an attempt name must match ${ATTEMPT.source}; got ${JSON.stringify(attempt)}`);
    return path.join(state.out, 'work', attempt);
  };

  return {
    output: state.out,

    async workingDirectory(attempt, files = []) {
      const directory = directoryOf(attempt);
      await mkdir(directory, { recursive: false }).catch(async (cause: NodeJS.ErrnoException) => {
        if (cause.code !== 'ENOENT') throw cause;
        await mkdir(path.join(state.out, 'work'));
        await mkdir(directory);
      });
      const admitted = state.current().admitted;
      for (const file of Array.isArray(admitted) ? admitted : []) {
        const bytes = state.admittedBytes.get(file.path);
        if (bytes === undefined) continue;
        const target = path.join(directory, 'source', ...file.path.split('/'));
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, bytes, { flag: 'wx' });
      }
      const made: BuiltFile[] = [];
      const redactions: GeneratedRedaction[] = [];
      for (const file of files) {
        if (!safeRelative(file.path) || file.path.startsWith(SOURCE_DIRECTORY) || file.path.startsWith('out/')) {
          throw new Error(`a built file must lie under the working directory, outside source/ and out/; got ${JSON.stringify(file.path)}`);
        }
        const name = screenText(file.path);
        const body = screenBytes(file.bytes);
        if (name.kind !== 'clean' || body.kind === 'withheld') {
          redactions.push({ attempt, file: recordedName(file.path), class: body.kind === 'withheld' ? body.class : 'excluded-artifact', sha256: digest(file.bytes) });
          continue;
        }
        for (const span of body.kind === 'redacted' ? body.spans : []) redactions.push({ attempt, file: file.path, class: 'redacted-span', line: span.line, column: span.column, sha256: span.sha256 });
        const bytes = new TextEncoder().encode(body.text);
        const target = path.join(directory, ...file.path.split('/'));
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, bytes, { flag: 'wx' });
        made.push({ path: file.path, sha256: digest(bytes), class: file.class });
      }
      await mkdir(path.join(directory, 'out'));
      built.set(attempt, made);
      await recordRedactions(redactions);
      return directory;
    },

    async send(attempt, provider, start) {
      const directory = directoryOf(attempt);
      const instant = state.now();
      const reading = await readDeclarationFile(state.declarationFile);
      const declaration: Declaration | Unknown = 'fault' in reading ? { unknown: reading.fault } : reading.declaration;
      const newlyWithdrawn = withdrawnBetween(lastSeen, declaration).filter((name) => !withdrawn.includes(name));
      for (const name of newlyWithdrawn) withdrawn.push(name);
      if (!('fault' in reading)) lastSeen = declaration;
      let record = state.current();
      if (newlyWithdrawn.length > 0) {
        record = { ...record, withdrawals: [...record.withdrawals, ...newlyWithdrawn.map((name) => ({ provider: name, instant }))] };
      }
      const decision = decideSend({
        declaration,
        withdrawn,
        provider,
        entries: await entriesUnder(directory).catch(() => [{ path: '(the working directory)', kind: 'other' as const, sha256: '' }]),
        admitted: record.admitted,
        built: built.get(attempt) ?? [],
      });
      if (!decision.permit) {
        await state.write({ ...record, sends: [...record.sends, { attempt, provider, classes: decision.classes, instant, outcome: 'refused', reason: decision.reason }] });
        const left = providersLeft(declaration, withdrawn);
        return left.length === 0 ? { blocked: `no declared provider is left to send to: ${decision.reason}` } : { refused: decision.reason };
      }
      // The send record, written before the attempt starts: no attempt starts without it.
      await state.write({ ...record, sends: [...record.sends, { attempt, provider, classes: decision.classes, instant, outcome: 'sent' }] });
      await start(directory);
      return { sent: true };
    },

    async intake(attempt) {
      const returned = path.join(directoryOf(attempt), 'out');
      const keptRoot = path.join(state.out, 'candidates', attempt);
      const kept: string[] = [];
      const redactions: GeneratedRedaction[] = [];
      for (const entry of await entriesUnder(returned)) {
        const name = screenText(entry.path);
        const bytes = entry.kind === 'file' ? await readFile(path.join(returned, ...entry.path.split('/'))) : undefined;
        if (bytes === undefined) {
          redactions.push({ attempt, file: recordedName(entry.path), class: 'unclassifiable-excluded', sha256: entry.sha256 });
          continue;
        }
        const body = screenBytes(bytes);
        if (name.kind !== 'clean' || body.kind === 'withheld') {
          redactions.push({ attempt, file: recordedName(entry.path), class: body.kind === 'withheld' ? body.class : 'excluded-artifact', sha256: digest(bytes) });
          continue;
        }
        for (const span of body.kind === 'redacted' ? body.spans : []) redactions.push({ attempt, file: entry.path, class: 'redacted-span', line: span.line, column: span.column, sha256: span.sha256 });
        const target = path.join(keptRoot, ...entry.path.split('/'));
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, body.text, { flag: 'wx' });
        kept.push(entry.path);
      }
      // What the attempt wrote is not kept: only its screened copy is. The raw files leave the output directory here.
      await rm(returned, { recursive: true, force: true });
      await mkdir(returned);
      await recordRedactions(redactions);
      return { kept, withheld: redactions.filter((item) => item.class !== 'redacted-span').length };
    },
  };
}
