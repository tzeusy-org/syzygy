// The one egress choke point of a run, and the working directories it guards (PEX-REQ-002, PEX-REQ-003; tasks 1.2 and 1.3;
// `design.md`, "The sessions"). A session receives repository content only as `work/<attempt>/` under the output directory:
// `source/`, a copy of the admitted set and nothing else of the subject, the files the run built for it (screened, each with its
// class), and an empty `out/` for what it hands back. Giving an attempt its directory is one send. `send` is the only way an
// attempt starts: it reads the declaration again, records any provider the operator withdrew with the instant it saw that,
// lists the directory as it stands, asks the core's egress check, and writes the send record into the run record before it
// calls `start`. A refused send is recorded too, with its reason and never its content, and starts nothing. A run left with no
// provider is blocked.
//
// What an attempt hands back is read by `intake` only from its `out/` and screened item by item (each file's body and its
// name), and kept under `candidates/<attempt>/`. Any detector match withholds the whole item: a body is kept as the withheld
// marker alone, where it stood, and a file whose name matches is not kept; each is recorded by location and the whole item's
// digest, never a digest of a matched part (PEX-REQ-002; the policy's `secretRedaction.appliesTo` screens agent-written text
// whole). After intake the attempt's whole working directory is removed, even when intake fails, so nothing a session wrote,
// in `out/` or beside it, stays unscreened in the output directory; an attempt that ended without a result has its whole
// directory removed unread (`discard`). The session runner (`session-runner.ts`, tasks 1.17 and 1.18) starts every stand-in or
// real attempt through `send`, the only place that hands a start the working directory's path.
//
// The walk `send` judges is also kept as the attempt's hand-over listing, and `listing` lists the directory again at the step's
// end, before intake removes it (syzygy-x0j4.14): paths, kinds, sizes and digests, every path screened as generated text, so
// the run record shows what each session was given and what stood beside its `out/` when it ended. Beside them it keeps what the
// run built into the directory, by path and digest, so the checker holds every role's hand-over to it.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import {
  SOURCE_DIRECTORY,
  VIEW_DIRECTORY,
  decideSend,
  isUnknown,
  providersLeft,
  STAND_IN_NOT_SENT,
  screenGenerated,
  screenGeneratedBytes,
  withdrawnBetween,
  WITHHELD_MARKER,
  type BuiltFile,
  type CaptureOutcome,
  type CaptureRecord,
  type ContentClass,
  type Declaration,
  type DeclaredPolicy,
  type AttemptRecord,
  type GeneratedRedaction,
  type GeneratedScreening,
  type ListedEntry,
  type RecipeFile,
  type RunRecord,
  type Unknown,
  type UnreadReason,
  type WorkingDirectoryRecord,
  type WorkingEntry,
  type WorkingListing,
} from '@syzygy/polaris-explanation';
import { readDeclarationFile } from './command.js';
import { ELSEWHERE, readBounded, realDirectory, walkHeld, type SeenFile } from './held-read.js';
import { OUT_LIMITS } from './publish-step.js';

const ATTEMPT = /^[a-z0-9][a-z0-9-]{0,63}$/u;
const digest = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** A file the run makes for an attempt: its path under the working directory and its bytes. Its class is not the caller's to
 * say: a file the run builds is the run's own composition and is sent as `BUILT_CLASS`. */
export interface FileToBuild {
  readonly path: string;
  readonly bytes: Uint8Array;
}

/** The class every built file is sent as: derived composites, the class of content the run composes, so a provider receives
 * the recipe and the hand-over only when it is declared for that class. */
export const BUILT_CLASS: ContentClass = 'derived-composites';

export type SendOutcome = { readonly sent: true } | { readonly refused: string } | { readonly blocked: string };

/** How a listing of a working directory came out: its entries as found, unscreened, or why it is not whole. */
type Listed = { readonly entries: readonly ListedEntry[] } | { readonly unlisted: string };

export interface IntakeOutcome {
  /** The kept files under `candidates/<attempt>/`, by path relative to it. */
  readonly kept: readonly string[];
  readonly withheld: number;
}

/** A prepared run, as the session step sees it: the working directories, the one choke point, and the intake. */
export interface PreparedRun {
  readonly output: string;
  /** Builds the attempt's working directory. Its path is handed only to the start `send` calls, never returned here. */
  workingDirectory(attempt: string, files?: readonly FileToBuild[]): Promise<void>;
  /** The one choke point: checks the attempt's working directory against the declaration, records the send, then starts the
   * attempt. `transmits` is false when a recorded stand-in result takes the session's place: the send is then recorded
   * `not-sent`, since nothing reaches the provider. `view` is true when the attempt is also given PEX-REQ-003's author's view: the
   * record says so, beside the classes of the directory as listed (the view is bound in only inside the attempt's namespace, so the
   * listing never holds it). */
  send(attempt: string, provider: string, start: (directory: string) => Promise<void>, transmits?: boolean, view?: boolean): Promise<SendOutcome>;
  /** Takes the attempt's `out/` in, screened; `unreadable`, with why, when its `out/` is not where the run made it (an attempt
   * that replaced its working directory, or `out/`, after the measurement): nothing of it is read or kept (x0j4.32). */
  intake(attempt: string): Promise<IntakeOutcome | { readonly unreadable: string }>;
  /** Removes what an attempt that ended without a result wrote under its `out/`, unread: its result is no candidate. */
  discard(attempt: string): Promise<void>;
  /** What the run built into the attempt's working directory, and the directory as listed when its send was recorded and as it
   * stands now, both screened; called once the attempt's process has ended and before intake or discard removes the directory
   * (syzygy-x0j4.14). */
  listing(attempt: string): Promise<WorkingDirectoryRecord>;
  /** The recipe's files, as read for the identity the record names; absent when the recipe could not be read. */
  readonly recipe: readonly RecipeFile[] | undefined;
  /** The run's clock. */
  now(): string;
  /** The run record as it stands. */
  record(): RunRecord;
  /** Appends one session attempt's entry to the run record. */
  recordAttempt(entry: AttemptRecord): Promise<void>;
  /** Appends the captures made for a coach attempt to the run record, each page, fragment and reason screened as generated text
   * (syzygy-x0j4.35). */
  recordCaptures(entry: CaptureRecord): Promise<void>;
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
  readonly recipe: readonly RecipeFile[] | undefined;
}

/** Every entry under `root`, whose real path must be `real`, by path relative to it with `/` separators: regular files, and
 * anything else but a directory as other, none of them read. The walk holds every directory where it meant it (`walkHeld`), so a
 * directory swapped for a link is one entry, other, never listed (syzygy-x0j4.32); a root that is not where it must be throws
 * (`ELSEWHERE`). It records in `seen` what a later read of each regular file must find, by the same path. */
async function entriesUnder(root: string, real: string, seen: Map<string, SeenFile>): Promise<WorkingEntry[]> {
  const found: WorkingEntry[] = [];
  const walked = await walkHeld(root, real, async (entry) => {
    if (entry.kind === 'unseen') throw entry.cause;
    if (entry.kind === 'directory') return;
    if (entry.kind === 'file') seen.set(entry.path, entry.seen);
    found.push({ path: entry.path, kind: entry.kind, sha256: '' });
  });
  if (walked !== 'walked') throw Object.assign(new Error(`${root} is not a directory where the run made it`), { code: walked === 'absent' ? 'ENOENT' : ELSEWHERE });
  return found;
}

/** Every entry under `root`, whose real path must be `real`, directories included, by path relative to it with `/` separators,
 * each regular file with its size and digest. The walk holds every directory where it meant it (`walkHeld`), so a directory
 * swapped for a link is one entry, other, never listed (syzygy-x0j4.32). Hashing reads each file as `readBounded` does, up to the
 * size the walk's `lstat` saw, and only the file that `lstat` saw where it saw it; one that cannot be read so is other. With `bound`, a walk that finds more entries, or files
 * of more bytes, stops unread past it and the listing is not whole. */
async function listingUnder(root: string, real: string, bound?: { readonly entries: number; readonly bytes: number }): Promise<Listed> {
  const entries: ListedEntry[] = [];
  let bytes = 0;
  let walked;
  try {
    walked = await walkHeld(root, real, async (entry) => {
      if (entry.kind === 'unseen') throw entry.cause;
      if (bound !== undefined && entries.length >= bound.entries) return true;
      if (entry.kind === 'file') {
        bytes += entry.stats.size;
        if (bound !== undefined && bytes > bound.bytes) return true;
        const read = await readBounded(entry.at, entry.stats.size, entry.seen);
        entries.push(read instanceof Uint8Array
          ? { path: entry.path, kind: 'file', size: read.length, sha256: digest(read) }
          : { path: entry.path, kind: 'other' });
        return false;
      }
      entries.push({ path: entry.path, kind: entry.kind });
      return false;
    });
  } catch (cause) {
    return { unlisted: `it could not be listed (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})` };
  }
  if (walked === 'absent') return { unlisted: 'it was gone' };
  if (walked === 'elsewhere') return { unlisted: 'it is not a directory where the run made it' };
  if (walked === 'stopped') {
    return { unlisted: `it held more than ${bound!.entries} entries, or files of more than ${bound!.bytes} bytes, so it was not listed whole` };
  }
  return { entries };
}

/** The egress check's view of a listing: every entry but the directories, a file by its digest. */
const workingEntries = (entries: readonly ListedEntry[]): WorkingEntry[] =>
  entries.filter((entry) => entry.kind !== 'directory').map((entry) => ({ path: entry.path, kind: entry.kind === 'file' ? 'file' : 'other', sha256: entry.sha256 ?? '' }));

const safeRelative = (relative: string): boolean =>
  relative.length > 0 && !relative.includes('\\') && relative.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');

/** The generated-text screen of a run: under the declared policy, or, with none, every item withheld whole (fail closed). */
export function generatedScreen(policy: DeclaredPolicy | undefined): {
  readonly text: (text: string) => GeneratedScreening;
  readonly bytes: (bytes: Uint8Array) => GeneratedScreening;
} {
  return {
    text: (text) => (policy === undefined ? { kind: 'withheld', class: 'unclassifiable-excluded', sha256: digest(new TextEncoder().encode(text)), detectors: [] } : screenGenerated(policy, text)),
    bytes: (bytes) => (policy === undefined ? { kind: 'withheld', class: 'unclassifiable-excluded', sha256: digest(bytes), detectors: [] } : screenGeneratedBytes(policy, bytes)),
  };
}

/** Screens a set of generated files item by item, as intake does: a file whose name matches is not kept, a body that matches is
 * kept as the withheld marker alone, and each is recorded by location and the whole file's digest. */
export function screenGeneratedFiles(
  policy: DeclaredPolicy | undefined,
  attempt: string,
  files: readonly { readonly path: string; readonly bytes: Uint8Array }[],
): { readonly kept: { readonly path: string; readonly bytes: Uint8Array }[]; readonly redactions: GeneratedRedaction[] } {
  const screen = generatedScreen(policy);
  const kept: { path: string; bytes: Uint8Array }[] = [];
  const redactions: GeneratedRedaction[] = [];
  for (const file of files) {
    const name = screen.text(file.path);
    if (name.kind !== 'clean') {
      redactions.push({ attempt, file: WITHHELD_MARKER, item: 'name', class: name.class, sha256: digest(file.bytes), detectors: name.detectors });
      continue;
    }
    const body = screen.bytes(file.bytes);
    if (body.kind === 'withheld') redactions.push({ attempt, file: file.path, item: 'body', class: body.class, sha256: body.sha256, detectors: body.detectors });
    kept.push({ path: file.path, bytes: body.kind === 'withheld' ? new TextEncoder().encode(WITHHELD_MARKER) : file.bytes });
  }
  return { kept, redactions };
}

/** Opens the session step's view of a prepared run. */
export function openPreparedRun(state: RunState): PreparedRun {
  const built = new Map<string, BuiltFile[]>();
  /** Each attempt's working directory as listed when its send was judged and recorded. */
  const handedOver = new Map<string, Listed>();
  let lastSeen: Declaration | Unknown = state.current().declaration;
  const withdrawn: string[] = [];

  const recordRedactions = async (entries: readonly GeneratedRedaction[]): Promise<void> => {
    if (entries.length === 0) return;
    const record = state.current();
    await state.write({ ...record, redactions: [...record.redactions, ...entries] });
  };

  /** A generated name or text screened; with no declared policy, withheld whole (fail closed). */
  const { text: screenText, bytes: screenBytes } = generatedScreen(state.policy);
  const recordedName = (name: string): string => {
    const screened = screenText(name);
    return screened.kind === 'withheld' ? WITHHELD_MARKER : screened.text;
  };

  /** A listing as the record keeps it: every path screened as generated text, a withheld one recorded as the marker (under
   * `out/` when it stood there: `out` is the run's own name, never the session's), flagged; or Unknown with why. */
  const recordedListing = (listed: Listed, when: string): WorkingListing | Unknown => {
    if ('unlisted' in listed) return { unknown: `the working directory was not listed ${when}: ${listed.unlisted}` };
    return listed.entries.map((entry) => {
      if (screenText(entry.path).kind === 'clean') return entry;
      return { ...entry, path: entry.path.startsWith('out/') ? `out/${WITHHELD_MARKER}` : WITHHELD_MARKER, nameWithheld: true as const };
    });
  };

  const directoryOf = (attempt: string): string => {
    if (!ATTEMPT.test(attempt)) throw new Error(`an attempt name must match ${ATTEMPT.source}; got ${JSON.stringify(attempt)}`);
    return path.join(state.out, 'work', attempt);
  };

  return {
    output: state.out,
    recipe: state.recipe,
    now: state.now,
    record: state.current,

    async recordAttempt(entry) {
      // What the session tool printed reaches the record only screened as generated text: each model name it reported and its
      // version line, a withheld one as the marker (PEX-REQ-002; syzygy-x0j4.21). The rest of the entry is the run's own words.
      const models = isUnknown(entry.models) ? entry.models : entry.models.map(recordedName);
      const launch = entry.launch.mode === 'real' && !isUnknown(entry.launch.version) ? { ...entry.launch, version: recordedName(entry.launch.version) } : entry.launch;
      const record = state.current();
      await state.write({ ...record, attempts: [...record.attempts, { ...entry, models, launch }] });
    },

    async recordCaptures(entry) {
      const screened = (outcome: CaptureOutcome): CaptureOutcome => {
        const target = {
          ...outcome.target,
          page: recordedName(outcome.target.page),
          fragment: outcome.target.fragment === null ? null : recordedName(outcome.target.fragment),
        };
        return 'file' in outcome ? { target, file: recordedName(outcome.file) } : { target, unknown: recordedName(outcome.unknown) };
      };
      const outcomes = 'unknown' in entry.outcomes ? { unknown: recordedName(entry.outcomes.unknown) } : entry.outcomes.map(screened);
      const record = state.current();
      await state.write({ ...record, captures: [...record.captures, { attempt: entry.attempt, candidate: entry.candidate, outcomes }] });
    },

    async discard(attempt) {
      await rm(directoryOf(attempt), { recursive: true, force: true });
    },

    async listing(attempt) {
      const directory = directoryOf(attempt);
      const before = handedOver.get(attempt) ?? { unlisted: 'no send of the attempt was judged' };
      // What the session may add is bounded as its result is: beyond what it was handed, no more entries or bytes than `out/`
      // may hold. Past that the directory is not hashed whole, and the listing says so.
      const given = 'entries' in before ? before.entries : [];
      const bound = {
        entries: given.length + OUT_LIMITS.files,
        bytes: given.reduce((sum, entry) => sum + (entry.size ?? 0), 0) + OUT_LIMITS.bytes,
      };
      const after = await listingUnder(directory, path.join(await realDirectory(state.out), 'work', attempt), bound);
      // What the run built is kept by path and digest only. Every path in it passed the generated-text screen when the run built
      // the file (a name the screen withheld was never built), and the digest is of the bytes the run wrote.
      const made = built.get(attempt);
      return {
        built: made === undefined ? { unknown: 'the run built no working directory for the attempt' } : made.map((file) => ({ path: file.path, sha256: file.sha256 })),
        handedOver: recordedListing(before, 'at the hand-over'),
        atEnd: recordedListing(after, "at the step's end"),
      };
    },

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
        if (!safeRelative(file.path) || file.path.startsWith(SOURCE_DIRECTORY) || file.path.startsWith('out/') || file.path.split('/')[0] === VIEW_DIRECTORY) {
          throw new Error(`a built file must lie under the working directory, outside source/, out/ and ${VIEW_DIRECTORY}/; got ${JSON.stringify(file.path)}`);
        }
        const name = screenText(file.path);
        if (name.kind !== 'clean') {
          redactions.push({ attempt, file: WITHHELD_MARKER, item: 'name', class: name.class, sha256: digest(file.bytes), detectors: name.detectors });
          continue;
        }
        const body = screenBytes(file.bytes);
        if (body.kind === 'withheld') redactions.push({ attempt, file: file.path, item: 'body', class: body.class, sha256: body.sha256, detectors: body.detectors });
        const bytes = new TextEncoder().encode(body.kind === 'withheld' ? WITHHELD_MARKER : body.text);
        const target = path.join(directory, ...file.path.split('/'));
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, bytes, { flag: 'wx' });
        made.push({ path: file.path, sha256: digest(bytes), class: BUILT_CLASS });
      }
      await mkdir(path.join(directory, 'out'));
      built.set(attempt, made);
      await recordRedactions(redactions);
    },

    async send(attempt, provider, start, transmits = true, view = false) {
      const directory = directoryOf(attempt);
      const limit = state.current().repairLimit;
      if (transmits && isUnknown(limit)) return { refused: `the repair limit is unknown: ${limit.unknown}` };
      const reading = await readDeclarationFile(state.declarationFile);
      // The instant is read after the declaration, so a withdrawal is never dated before the reading that saw it.
      const instant = state.now();
      const declaration: Declaration | Unknown = 'fault' in reading ? { unknown: reading.fault } : reading.declaration;
      const newlyWithdrawn = withdrawnBetween(lastSeen, declaration).filter((name) => !withdrawn.includes(name));
      for (const name of newlyWithdrawn) withdrawn.push(name);
      if (!('fault' in reading)) lastSeen = declaration;
      let record = state.current();
      if (newlyWithdrawn.length > 0) {
        record = { ...record, withdrawals: [...record.withdrawals, ...newlyWithdrawn.map((name) => ({ provider: name, instant }))] };
      }
      // The walk the check judges is the hand-over listing the attempt's record keeps.
      const listed = await listingUnder(directory, path.join(await realDirectory(state.out), 'work', attempt));
      handedOver.set(attempt, listed);
      const decision = decideSend({
        declaration,
        withdrawn,
        provider,
        entries: 'entries' in listed ? workingEntries(listed.entries) : [{ path: '(the working directory)', kind: 'other' as const, sha256: '' }],
        admitted: record.admitted,
        built: built.get(attempt) ?? [],
      });
      if (!decision.permit) {
        await state.write({ ...record, sends: [...record.sends, { attempt, provider, classes: decision.classes, instant, outcome: 'refused', reason: decision.reason, authorView: view }] });
        const left = providersLeft(declaration, withdrawn);
        return left.length === 0 ? { blocked: `no declared provider is left to send to: ${decision.reason}` } : { refused: decision.reason };
      }
      // The send record, written before the attempt starts: no attempt starts without it. A stand-in transmits nothing, and its
      // record says so.
      const sent = transmits
        ? { attempt, provider, classes: decision.classes, instant, outcome: 'sent' as const, authorView: view }
        : { attempt, provider, classes: decision.classes, instant, outcome: 'not-sent' as const, reason: STAND_IN_NOT_SENT, authorView: view };
      await state.write({ ...record, sends: [...record.sends, sent] });
      await start(directory);
      return { sent: true };
    },

    async intake(attempt) {
      const directory = directoryOf(attempt);
      const returned = path.join(directory, 'out');
      const keptRoot = path.join(state.out, 'candidates', attempt);
      const kept: string[] = [];
      const redactions: GeneratedRedaction[] = [];
      let left: number = OUT_LIMITS.bytes;
      try {
        // The walk's anchor is where the run made the attempt's out/: the output directory's real path (the operator's, taken as
        // given) joined with work/<attempt>/out, never the real path of the working directory as it stands, which the attempt
        // could have replaced with a link (x0j4.32; x0j4.22, the #1226 review's S2). Every directory under it, out/ included, is
        // held where the walk meant it, so one swapped for a link is never listed.
        const seen = new Map<string, SeenFile>();
        let entries: WorkingEntry[];
        try {
          entries = await entriesUnder(returned, path.join(await realDirectory(state.out), 'work', attempt, 'out'), seen);
        } catch (cause) {
          if ((cause as NodeJS.ErrnoException).code !== ELSEWHERE) throw cause;
          return { unreadable: 'its out/ is not where the run made it' };
        }
        for (const entry of entries) {
          const name = screenText(entry.path);
          // Read only within what is left of the result's byte limit, and only the first files up to its count: a file past
          // either (the step measured out/ before taking it, but a process that left its group may still write) is withheld
          // unread. A file swapped for a link or anything else after the walk saw it is not read either (`O_NOFOLLOW`, then
          // `fstat`), nor one reached through a directory swapped for a link: the file opened must be the one the walk saw, by
          // device and inode, and where the walk meant it, by the kernel's path for the open file (x0j4.22). An item not read is
          // not screened, so its class is RFC5-17's fail-closed unclassifiable-excluded, and the record says why it was not read
          // (x0j4.16).
          const unread: UnreadReason | undefined = entry.kind !== 'file'
            ? 'not-a-regular-file'
            : kept.length >= OUT_LIMITS.files ? 'past-the-file-limit' : undefined;
          const read = unread === undefined ? await readBounded(path.join(returned, ...entry.path.split('/')), left, seen.get(entry.path)) : undefined;
          const bytes = read instanceof Uint8Array ? read : undefined;
          if (bytes === undefined) {
            const reason = unread ?? (read === 'not-a-file' ? 'not-a-regular-file' : 'past-the-byte-limit');
            redactions.push({
              attempt, file: recordedName(entry.path), item: 'body', class: 'unclassifiable-excluded', sha256: { unknown: reason }, detectors: [], unread: reason,
            });
            continue;
          }
          if (name.kind !== 'clean') {
            redactions.push({ attempt, file: WITHHELD_MARKER, item: 'name', class: name.class, sha256: digest(bytes), detectors: name.detectors });
            continue;
          }
          left -= bytes.length;
          const body = screenBytes(bytes);
          if (body.kind === 'withheld') redactions.push({ attempt, file: entry.path, item: 'body', class: body.class, sha256: body.sha256, detectors: body.detectors });
          const target = path.join(keptRoot, ...entry.path.split('/'));
          await mkdir(path.dirname(target), { recursive: true });
          await writeFile(target, body.kind === 'withheld' ? WITHHELD_MARKER : body.text, { flag: 'wx' });
          kept.push(entry.path);
        }
      } finally {
        // Nothing the attempt wrote is kept but its screened copy: the whole working directory leaves the output directory here,
        // whatever happened above.
        await rm(directory, { recursive: true, force: true });
      }
      await recordRedactions(redactions);
      return { kept, withheld: redactions.length };
    },
  };
}
