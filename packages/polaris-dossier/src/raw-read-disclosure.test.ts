import * as fs from 'node:fs';
import * as path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { declaredSubjectFixture } from './full-run.testkit.js';
import {
  encodeRawReadDisclosure, rawReadDisclosureItem, rawReadGate, rawReadStatusItem, readRawReadDisclosure, recordAuthorHandoff, type RawReadDisclosure,
} from './raw-read-disclosure.js';
import { parseRunConfig } from './run-config.js';
import { NO_WORK_ITEM_REASON, encodeRunRecord, readRunRecord, type RunSubject } from './run-record.js';
import { runStatus } from './status.js';

// syzygy-bvtl: the D11 raw-read disclosure companion of the run record (REQ-polaris-generation-033 version 2.17). Every expected text and
// byte below is a literal written from the specification, never computed by the module under test.

const RUN = `run-${'b'.repeat(32)}`;
const RISK = 'The dossier authoring session reads the raw clone unscreened, through its own agent tool and outside Syzygy\'s checked channels (D11), '
  + 'and a secret in the clone, in tracked, untracked or ignored files or in Git metadata, may have reached the run\'s declared provider, anthropic. '
  + 'Syzygy does not observe that session\'s own transmissions: for an operator-started session they are Unknown; in a URL-supervised run only '
  + 'the relay requests Syzygy captured are recorded, scoped and attributed separately, and they are no complete account of what the session sent. '
  + 'No read completeness, actual secret transmission or verification of the agent\'s account is claimed.';
const NOT_REACHED = 'This run has not reached the authoring session: Syzygy issued no brief, so no session read the clone for it; the channel and risk above are those that apply to such a session.';
const REACHED = 'This run reached the authoring session: Syzygy issued its brief, so the risk above applies to it.';
const UNKNOWN = 'Whether this run reached the authoring session is Unknown: its brief was begun and not recorded as written; the risk above applies if it did.';
const BYTES = (handoff: string): string => `{\n  "schemaVersion": "polaris-dossier-raw-read-disclosure/1",\n  "runId": "${RUN}",\n  "declaredProvider": "anthropic",\n  "authorHandoff": "${handoff}"\n}\n`;
const RESTART = 'no file was changed; start a new run with dossier init, which records the disclosure';

let dir: string;
const file = (): string => path.join(dir, 'raw-read-disclosure.json');
beforeEach(() => { dir = path.join(tempDir('dossier-raw-read-'), RUN); fs.mkdirSync(dir); });

describe('the companion record', () => {
  it('is written in one exact form, with exactly the four fields', () => {
    expect(encodeRawReadDisclosure({ runId: RUN, declaredProvider: 'anthropic', authorHandoff: 'not-reached' })).toBe(BYTES('not-reached'));
  });

  it.each(['not-reached', 'reached', 'unknown'])('reads back with handoff %s', (handoff) => {
    fs.writeFileSync(file(), BYTES(handoff));
    expect(readRawReadDisclosure(dir)).toEqual({ state: 'ok', disclosure: { schemaVersion: 'polaris-dossier-raw-read-disclosure/1', runId: RUN, declaredProvider: 'anthropic', authorHandoff: handoff } });
  });

  it('is absent where no file is there', () => {
    expect(readRawReadDisclosure(dir)).toEqual({ state: 'absent' });
  });

  it.each([
    ['another schema version', BYTES('reached').replace('raw-read-disclosure/1', 'raw-read-disclosure/2'), 'it is not a polaris-dossier-raw-read-disclosure/1 record carrying exactly schemaVersion, runId, declaredProvider and authorHandoff'],
    ['an extra field', BYTES('reached').replace('\n}\n', ',\n  "path": "src/a.c"\n}\n'), 'it is not a polaris-dossier-raw-read-disclosure/1 record carrying exactly schemaVersion, runId, declaredProvider and authorHandoff'],
    ['a missing field', BYTES('reached').replace(',\n  "authorHandoff": "reached"', ''), 'it is not a polaris-dossier-raw-read-disclosure/1 record carrying exactly schemaVersion, runId, declaredProvider and authorHandoff'],
    ['another handoff word', BYTES('maybe'), 'it carries a field that is not of the form polaris-dossier-raw-read-disclosure/1 gives'],
    ['a run id of another form', BYTES('reached').replace(RUN, 'run-1'), 'it carries a field that is not of the form polaris-dossier-raw-read-disclosure/1 gives'],
    ['an empty provider', BYTES('reached').replace('"anthropic"', '" "'), 'it carries a field that is not of the form polaris-dossier-raw-read-disclosure/1 gives'],
    ['a provider past 512 characters', BYTES('reached').replace('"anthropic"', `"${'p'.repeat(513)}"`), 'it carries a field that is not of the form polaris-dossier-raw-read-disclosure/1 gives'],
    ['another layout of the same fields', BYTES('reached').replace(/\n {2}/gu, ''), 'it is not in the exact form init writes'],
    ['not JSON', '{', 'it is not one bounded JSON object (invalid-json)'],
    ['an array', '[]\n', 'it is not a polaris-dossier-raw-read-disclosure/1 record carrying exactly schemaVersion, runId, declaredProvider and authorHandoff'],
    ['bytes past 4096', `${BYTES('reached')}${' '.repeat(4096)}`, 'it exceeds 4096 bytes'],
  ])('is unreadable with %s', (_, text, why) => {
    fs.writeFileSync(file(), text);
    expect(readRawReadDisclosure(dir)).toEqual({ state: 'unreadable', why });
  });

  it('is unreadable as a symbolic link or a directory, and as bytes that are not UTF-8', () => {
    const target = path.join(tempDir('dossier-raw-read-target-'), 'x.json');
    fs.writeFileSync(target, BYTES('reached'));
    fs.symlinkSync(target, file());
    expect(readRawReadDisclosure(dir)).toEqual({ state: 'unreadable', why: 'it is not a regular file' });
    fs.unlinkSync(file()); fs.mkdirSync(file());
    expect(readRawReadDisclosure(dir)).toEqual({ state: 'unreadable', why: 'it is not a regular file' });
    fs.rmdirSync(file()); fs.writeFileSync(file(), Buffer.from([0xff, 0xfe]));
    expect(readRawReadDisclosure(dir)).toEqual({ state: 'unreadable', why: 'it is not UTF-8' });
  });
});

describe('the disclosure text', () => {
  const d = (authorHandoff: RawReadDisclosure['authorHandoff']): RawReadDisclosure => ({ schemaVersion: 'polaris-dossier-raw-read-disclosure/1', runId: RUN, declaredProvider: 'anthropic', authorHandoff });
  it('states the fixed raw-clone risk and the handoff, labelled by what the record can say', () => {
    expect(rawReadDisclosureItem(d('not-reached'))).toEqual({ id: 'raw-read-disclosure', text: `${RISK} ${NOT_REACHED}`, label: 'Inferred' });
    expect(rawReadDisclosureItem(d('reached'))).toEqual({ id: 'raw-read-disclosure', text: `${RISK} ${REACHED}`, label: 'Inferred' });
    expect(rawReadDisclosureItem(d('unknown'))).toEqual({ id: 'raw-read-disclosure', text: `${RISK} ${UNKNOWN}`, label: 'Unknown' });
  });
  it('names no inspected path, history, credential or secret: only the declared provider varies', () => {
    expect(rawReadDisclosureItem({ ...d('reached'), declaredProvider: 'openai' }).text).toBe(`${RISK.replace('provider, anthropic.', 'provider, openai.')} ${REACHED}`);
  });
});

describe('the gate before a brief or a render', () => {
  const run = { runId: RUN, declaredProvider: 'anthropic' };
  const refusal = (why: string) => ({ ok: false, reason: `REQ-polaris-generation-033 requires the D11 raw-read disclosure in the run record before a site is rendered, and ${why}; ${RESTART}` });
  it('passes a companion that reads and matches the run', () => {
    fs.writeFileSync(file(), BYTES('reached'));
    expect(rawReadGate(dir, run, 'a site is rendered')).toEqual({ ok: true, disclosure: { schemaVersion: 'polaris-dossier-raw-read-disclosure/1', runId: RUN, declaredProvider: 'anthropic', authorHandoff: 'reached' } });
  });
  it('refuses a missing companion, naming the requirement and how to start a new run', () => {
    expect(rawReadGate(dir, run, 'a site is rendered')).toEqual(refusal('the run directory holds no raw-read-disclosure.json'));
  });
  it('refuses a malformed companion and leaves it as it is', () => {
    fs.writeFileSync(file(), '{}');
    expect(rawReadGate(dir, run, 'a site is rendered')).toEqual(refusal('the run\'s raw-read-disclosure.json cannot be read as the record init writes (it is not a polaris-dossier-raw-read-disclosure/1 record carrying exactly schemaVersion, runId, declaredProvider and authorHandoff)'));
    expect(fs.readFileSync(file(), 'utf8')).toBe('{}');
  });
  it('refuses a companion still saying not-reached once the brief was issued, and passes it before', () => {
    fs.writeFileSync(file(), BYTES('not-reached'));
    expect(rawReadGate(dir, { ...run, briefIssued: true }, 'a site is rendered')).toEqual(refusal('the run\'s raw-read-disclosure.json says the run has not reached its authoring session, though its brief was issued'));
    expect(rawReadGate(dir, run, 'a site is rendered').ok).toBe(true);
    fs.writeFileSync(file(), BYTES('unknown'));
    expect(rawReadGate(dir, { ...run, briefIssued: true }, 'a site is rendered').ok).toBe(true);
  });
  it('refuses a companion of another run or another provider', () => {
    fs.writeFileSync(file(), BYTES('reached').replace(RUN, `run-${'c'.repeat(32)}`));
    expect(rawReadGate(dir, run, 'a site is rendered')).toEqual(refusal(`the run's raw-read-disclosure.json names the run run-${'c'.repeat(32)}, not ${RUN}`));
    fs.writeFileSync(file(), BYTES('reached').replace('"anthropic"', '"openai"'));
    expect(rawReadGate(dir, run, 'a site is rendered')).toEqual(refusal('the run\'s raw-read-disclosure.json names the provider openai, not the run\'s declared provider anthropic'));
  });
});

describe('a run transition', () => {
  it('rewrites only authorHandoff, whole, and leaves no temporary file', () => {
    fs.writeFileSync(file(), BYTES('not-reached'));
    const read = readRawReadDisclosure(dir);
    if (read.state !== 'ok') throw new Error('fixture');
    expect(recordAuthorHandoff(dir, read.disclosure, 'unknown')).toEqual({ ok: true });
    expect(fs.readFileSync(file(), 'utf8')).toBe(BYTES('unknown'));
    expect(recordAuthorHandoff(dir, read.disclosure, 'reached')).toEqual({ ok: true });
    expect(fs.readFileSync(file(), 'utf8')).toBe(BYTES('reached'));
    expect(fs.readdirSync(dir)).toEqual(['raw-read-disclosure.json']);
  });
  it('reports a failed write and leaves the companion unchanged', () => {
    fs.writeFileSync(file(), BYTES('not-reached'));
    const read = readRawReadDisclosure(dir);
    if (read.state !== 'ok') throw new Error('fixture');
    const gone = path.join(dir, 'gone');
    expect(recordAuthorHandoff(gone, read.disclosure, 'reached')).toEqual({ ok: false, reason: 'the run\'s raw-read-disclosure.json could not be updated (ENOENT); it is unchanged' });
    expect(fs.readFileSync(file(), 'utf8')).toBe(BYTES('not-reached'));
  });
});

describe('read-only inspection', () => {
  const statusRun = { runId: RUN, declaredProvider: 'anthropic' };
  it('shows the recorded disclosure', () => {
    fs.writeFileSync(file(), BYTES('not-reached'));
    expect(rawReadStatusItem(dir, statusRun)).toEqual({ id: 'raw-read-disclosure', text: `${RISK} ${NOT_REACHED}`, label: 'Inferred' });
  });
  it('shows a not-reached record of a briefed run as Unknown', () => {
    fs.writeFileSync(file(), BYTES('not-reached'));
    expect(rawReadStatusItem(dir, { ...statusRun, briefIssued: true })).toEqual({ id: 'raw-read-disclosure', label: 'Unknown',
      text: `The run's raw-read-disclosure.json cannot be read as the record init writes (it says the run has not reached its authoring session, though its brief was issued), so what this run recorded of the D11 raw-read disclosure is Unknown. As current policy: ${RISK}` });
  });
  it('shows a historical or unreadable record as Unknown with D11 as current policy, and writes nothing', () => {
    expect(rawReadStatusItem(dir, statusRun)).toEqual({ id: 'raw-read-disclosure', label: 'Unknown',
      text: `The run directory holds no raw-read-disclosure.json. A run initialised before Syzygy recorded the D11 raw-read disclosure carries none, and for any other run it was removed or lost, so what this run recorded of it is Unknown. As current policy: ${RISK}` });
    expect(fs.readdirSync(dir)).toEqual([]);
    fs.writeFileSync(file(), BYTES('reached').replace('"anthropic"', '"openai"'));
    expect(rawReadStatusItem(dir, statusRun)).toEqual({ id: 'raw-read-disclosure', label: 'Unknown',
      text: `The run's raw-read-disclosure.json cannot be read as the record init writes (it names another run or provider than the run record), so what this run recorded of the D11 raw-read disclosure is Unknown. As current policy: ${RISK}` });
    expect(fs.readFileSync(file(), 'utf8')).toBe(BYTES('reached').replace('"anthropic"', '"openai"'));
  });
});

// A run record that names a policy version (decision (c) of syzygy-bvtl): 5.0.0 was bound by every init from specification version 2.112
// and stays readable as that run's exact binding; 4.0.0 was bound by none, so a record naming it is refused, fail-closed, with how to start
// a new run, and nothing is changed.
describe('a run record naming version 5.0.0 or 4.0.0', () => {
  const CONFIG = { operator: 'Tzeusy', agentTool: 'claude-code', agentToolVersion: '2.1.0', agentProvider: 'anthropic', model: 'claude-opus-5-5',
    deadline: 'PT1H', agentTokenBudget: 100_000, maxRepairCycles: 3, maxQuestions: 2, audience: 'an operator', operatorIsOwner: true };
  const recordNaming = (version: 4 | 5): string => {
    const parsed = parseRunConfig(JSON.stringify(CONFIG));
    if (!parsed.ok) throw new Error('fixture configuration refused');
    const declared = declaredSubjectFixture();
    const subject: RunSubject = {
      repository: { url: 'github.com/redis/redis', repositoryId: 'redis-redis', role: 'observed-source' },
      clone: { path: '/srv/clones/redis', declaredBy: 'operator', label: 'Inferred', use: 'read' },
      pinnedRevision: { commit: '498ecd0d6d007db11ddb3aea9428552598a78622', label: '8.10.2', pinnedAt: '2026-12-07T10:00:00.000Z' },
      ...declared,
      screeningPolicy: { ...declared.screeningPolicy, path: `.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v${version}.json`, policyVersion: `dossier-declared-source/${version}.0.0` },
      governed: { kind: 'non-governed', because: ['fixture'] },
      workItem: { identity: null, reason: NO_WORK_ITEM_REASON },
    };
    return encodeRunRecord(parsed.config, subject);
  };
  it('parses one naming 5.0.0, keeping that binding', () => {
    const read = readRunRecord(recordNaming(5));
    expect(read.ok && [read.record.subject.screeningPolicy.path, read.record.subject.screeningPolicy.policyVersion]).toEqual([
      '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json', 'dossier-declared-source/5.0.0']);
  });
  it('refuses one naming 4.0.0 with how to start a new run', () => {
    expect(readRunRecord(recordNaming(4))).toEqual({ ok: false, detail: 'run.json subject is invalid: the run record names the screening policy '
      + '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v4.json (dossier-declared-source/4.0.0), which no run init created ever bound, so the record is not one Syzygy wrote; '
      + 'it is not read as a binding, re-screened or migrated, and no file was changed; start a new run, which binds '
      + '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v6.json (dossier-declared-source/6.0.0)' });
  });
  it('status reports the recorded disclosure of a run with its companion', () => {
    fs.writeFileSync(path.join(dir, 'run.json'), recordNaming(5));
    fs.writeFileSync(file(), BYTES('reached'));
    const result = runStatus(dir);
    expect(result.ok && result.report.rawReadDisclosure).toEqual({ id: 'raw-read-disclosure', text: `${RISK} ${REACHED}`, label: 'Inferred' });
    expect(result.ok && result.report.unrecognizedEntries).toEqual([]);
  });
});
