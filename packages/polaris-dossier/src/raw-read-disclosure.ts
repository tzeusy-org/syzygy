import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { BoundedJsonError, parseBoundedJson, type LocalDisclosureItem } from '@syzygy/polaris-generation-core/live';
import { isRecord } from '@syzygy/support';
import { RUN_ID, RUN_LAYOUT } from './state-directory.js';

/** The D11 raw-read disclosure companion of the run record (REQ-polaris-generation-033 version 2.17, syzygy-bvtl).
 *
 * SEC-2 and SEC-5 as amended by D11: the dossier authoring session reads the raw clone through its own agent tool, unscreened, and "the run
 * discloses, on every run, that the session read the raw clone unscreened and that a secret in it may have reached the provider". 033:
 * "The stored operator-agent run record SHALL include a bounded disclosure companion beside its polaris-dossier-run/2 core. Its exact
 * required fields SHALL be schemaVersion with value polaris-dossier-raw-read-disclosure/1, runId and declaredProvider matching the run's
 * validated declarations, and authorHandoff with value not-reached, reached or unknown. The schema version carries the fixed raw-clone risk
 * statement above, with no inspected path, history, credential or secret value."
 *
 * `init` writes it with `not-reached` beside `run.json`, so a run that stops before any brief, or never renders a page, still carries the
 * disclosure. `brief`, the authoring handoff, sets `unknown` before it writes the brief and `reached` once the brief is written, so a brief
 * that fails part-way leaves an honest Unknown. A missing, malformed or mismatched companion refuses a new brief or render
 * (`rawReadGate`), editing nothing; `status` reads it and, for a historical run without one, reports the disclosure as Unknown and
 * explains the D11 channel as current policy. The file lies within the agent sessions' write reach, so what it says is Inferred. */

export const RAW_READ_DISCLOSURE_FORMAT = 'polaris-dossier-raw-read-disclosure/1';
export const RAW_READ_DISCLOSURE_FILE = RUN_LAYOUT.rawReadDisclosure;
export const AUTHOR_HANDOFFS = ['not-reached', 'reached', 'unknown'] as const;
export type AuthorHandoff = (typeof AUTHOR_HANDOFFS)[number];
export const RAW_READ_DISCLOSURE_ID = 'raw-read-disclosure';

export interface RawReadDisclosure {
  readonly schemaVersion: typeof RAW_READ_DISCLOSURE_FORMAT;
  readonly runId: string;
  readonly declaredProvider: string;
  readonly authorHandoff: AuthorHandoff;
}

export type RawReadDisclosureRead =
  | { readonly state: 'absent' }
  | { readonly state: 'ok'; readonly disclosure: RawReadDisclosure }
  | { readonly state: 'unreadable'; readonly why: string };

const KEYS = ['authorHandoff', 'declaredProvider', 'runId', 'schemaVersion'];
const LIMITS = Object.freeze({ maxBytes: 4096, maxNodes: 16, maxDepth: 2 });
const PROVIDER_MAX = 512;

/** The fixed raw-clone risk statement `polaris-dossier-raw-read-disclosure/1` carries, for the run's declared provider. */
export const rawReadRisk = (declaredProvider: string): string =>
  'The dossier authoring session reads the raw clone unscreened, through its own agent tool and outside Syzygy\'s checked channels (D11), '
  + `and a secret in the clone, in tracked, untracked or ignored files or in Git metadata, may have reached the run's declared provider, ${declaredProvider}. `
  + 'Syzygy does not observe that session\'s own transmissions: for an operator-started session they are Unknown; in a URL-supervised run only '
  + 'the relay requests Syzygy captured are recorded, scoped and attributed separately, and they are no complete account of what the session sent. '
  + 'No read completeness, actual secret transmission or verification of the agent\'s account is claimed.';

const HANDOFF_SENTENCE: Readonly<Record<AuthorHandoff, string>> = {
  'not-reached': 'This run has not reached the authoring session: Syzygy issued no brief, so no session read the clone for it; the channel and risk above are those that apply to such a session.',
  reached: 'This run reached the authoring session: Syzygy issued its brief, so the risk above applies to it.',
  unknown: 'Whether this run reached the authoring session is Unknown: its brief was begun and not recorded as written; the risk above applies if it did.',
};

/** The disclosure as one item, for every page's machine form, the appendix and `status`. */
export function rawReadDisclosureItem(d: RawReadDisclosure): LocalDisclosureItem {
  return { id: RAW_READ_DISCLOSURE_ID, text: `${rawReadRisk(d.declaredProvider)} ${HANDOFF_SENTENCE[d.authorHandoff]}`, label: d.authorHandoff === 'unknown' ? 'Unknown' : 'Inferred' };
}

/** The item for a run whose companion cannot be read: the disclosure Unknown, the D11 channel explained as current policy. */
export function rawReadDisclosureUnknownItem(read: Exclude<RawReadDisclosureRead, { state: 'ok' }>, declaredProvider: string): LocalDisclosureItem {
  const why = read.state === 'absent'
    ? `The run directory holds no ${RAW_READ_DISCLOSURE_FILE}. A run initialised before Syzygy recorded the D11 raw-read disclosure carries none, and for any other run it was removed or lost, so what this run recorded of it is Unknown.`
    : `The run's ${RAW_READ_DISCLOSURE_FILE} cannot be read as the record init writes (${read.why}), so what this run recorded of the D11 raw-read disclosure is Unknown.`;
  return { id: RAW_READ_DISCLOSURE_ID, text: `${why} As current policy: ${rawReadRisk(declaredProvider)}`, label: 'Unknown' };
}

export const encodeRawReadDisclosure = (d: Omit<RawReadDisclosure, 'schemaVersion'>): string =>
  `${JSON.stringify({ schemaVersion: RAW_READ_DISCLOSURE_FORMAT, runId: d.runId, declaredProvider: d.declaredProvider, authorHandoff: d.authorHandoff }, null, 2)}\n`;

/** The companion, read fail-closed: `absent` where no file of that name exists; `unreadable`, with why, where something there is not the
 * record `init` writes, in its exact form. */
export function readRawReadDisclosure(runDir: string): RawReadDisclosureRead {
  let bytes: Buffer;
  try {
    const file = path.join(runDir, RAW_READ_DISCLOSURE_FILE);
    const stat = fs.lstatSync(file);
    if (!stat.isFile()) return { state: 'unreadable', why: 'it is not a regular file' };
    if (stat.size > LIMITS.maxBytes) return { state: 'unreadable', why: `it exceeds ${LIMITS.maxBytes} bytes` };
    bytes = fs.readFileSync(file);
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return { state: 'absent' };
    return { state: 'unreadable', why: `it cannot be read (${code ?? 'unknown-error'})` };
  }
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return { state: 'unreadable', why: 'it is not UTF-8' }; }
  let v: unknown;
  try { v = parseBoundedJson(text, LIMITS); } catch (cause) {
    return { state: 'unreadable', why: `it is not one bounded JSON object (${cause instanceof BoundedJsonError ? cause.code : 'invalid-json'})` };
  }
  if (!isRecord(v) || Object.keys(v).sort().join(',') !== KEYS.join(',') || v['schemaVersion'] !== RAW_READ_DISCLOSURE_FORMAT) {
    return { state: 'unreadable', why: `it is not a ${RAW_READ_DISCLOSURE_FORMAT} record carrying exactly schemaVersion, runId, declaredProvider and authorHandoff` };
  }
  const { runId, declaredProvider, authorHandoff } = v;
  if (typeof runId !== 'string' || !RUN_ID.test(runId) || typeof declaredProvider !== 'string' || declaredProvider.trim() === ''
    || declaredProvider.length > PROVIDER_MAX || !AUTHOR_HANDOFFS.includes(authorHandoff as AuthorHandoff)) {
    return { state: 'unreadable', why: `it carries a field that is not of the form ${RAW_READ_DISCLOSURE_FORMAT} gives` };
  }
  const disclosure: RawReadDisclosure = { schemaVersion: RAW_READ_DISCLOSURE_FORMAT, runId, declaredProvider, authorHandoff: authorHandoff as AuthorHandoff };
  if (text !== encodeRawReadDisclosure(disclosure)) return { state: 'unreadable', why: 'it is not in the exact form init writes' };
  return { state: 'ok', disclosure };
}

export type RawReadGate = { readonly ok: true; readonly disclosure: RawReadDisclosure } | { readonly ok: false; readonly reason: string };

const RESTART = 'no file was changed; start a new run with dossier init, which records the disclosure';

/** The gate before a new authoring handoff or a site render: the companion must read and match the run's validated declarations. A run
 * whose brief was issued is past the handoff, so a companion that still says `not-reached` does not match it. */
export function rawReadGate(runDir: string, run: { readonly runId: string; readonly declaredProvider: string; readonly briefIssued?: boolean }, what: string): RawReadGate {
  const refuse = (why: string): RawReadGate => ({ ok: false, reason: `REQ-polaris-generation-033 requires the D11 raw-read disclosure in the run record before ${what}, and ${why}; ${RESTART}` });
  const read = readRawReadDisclosure(runDir);
  if (read.state === 'absent') return refuse(`the run directory holds no ${RAW_READ_DISCLOSURE_FILE}`);
  if (read.state === 'unreadable') return refuse(`the run's ${RAW_READ_DISCLOSURE_FILE} cannot be read as the record init writes (${read.why})`);
  if (read.disclosure.runId !== run.runId) return refuse(`the run's ${RAW_READ_DISCLOSURE_FILE} names the run ${read.disclosure.runId}, not ${run.runId}`);
  if (read.disclosure.declaredProvider !== run.declaredProvider) {
    return refuse(`the run's ${RAW_READ_DISCLOSURE_FILE} names the provider ${read.disclosure.declaredProvider}, not the run's declared provider ${run.declaredProvider}`);
  }
  if (run.briefIssued === true && read.disclosure.authorHandoff === 'not-reached') {
    return refuse(`the run's ${RAW_READ_DISCLOSURE_FILE} says the run has not reached its authoring session, though its brief was issued`);
  }
  return { ok: true, disclosure: read.disclosure };
}

/** What read-only inspection (`status`) shows: the recorded disclosure where the companion reads and matches the run, and otherwise the
 * disclosure Unknown with why, the D11 channel explained as current policy. Nothing is written. */
export function rawReadStatusItem(runDir: string, run: { readonly runId: string; readonly declaredProvider: string; readonly briefIssued?: boolean }): LocalDisclosureItem {
  const read = readRawReadDisclosure(runDir);
  if (read.state !== 'ok') return rawReadDisclosureUnknownItem(read, run.declaredProvider);
  if (read.disclosure.runId !== run.runId || read.disclosure.declaredProvider !== run.declaredProvider) {
    return rawReadDisclosureUnknownItem({ state: 'unreadable', why: 'it names another run or provider than the run record' }, run.declaredProvider);
  }
  if (run.briefIssued === true && read.disclosure.authorHandoff === 'not-reached') {
    return rawReadDisclosureUnknownItem({ state: 'unreadable', why: 'it says the run has not reached its authoring session, though its brief was issued' }, run.declaredProvider);
  }
  return rawReadDisclosureItem(read.disclosure);
}

export type HandoffWrite = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/** Record a run transition's `authorHandoff`, every other field kept: written to a temporary file in the run directory and renamed over the
 * companion, so a reader sees the old record or the new one, never a part. */
export function recordAuthorHandoff(runDir: string, d: RawReadDisclosure, authorHandoff: AuthorHandoff): HandoffWrite {
  const file = path.join(runDir, RAW_READ_DISCLOSURE_FILE);
  const temp = path.join(runDir, `.${RAW_READ_DISCLOSURE_FILE}.${randomBytes(8).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(temp, encodeRawReadDisclosure({ ...d, authorHandoff }), { mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, file);
  } catch (cause) {
    try { fs.rmSync(temp, { force: true }); } catch { /* the temporary file is left; the companion is unchanged */ }
    return { ok: false, reason: `the run's ${RAW_READ_DISCLOSURE_FILE} could not be updated (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'}); it is unchanged` };
  }
  return { ok: true };
}
