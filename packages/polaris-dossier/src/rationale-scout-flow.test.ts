import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { GIT_ENV, tempDir } from '@syzygy/test-kit';
import { issueBrief } from './brief.js';
import { checkDraft } from './check.js';
import { unconsentedClass } from './class-gate.js';
import { EXIT, runDossierCli } from './cli.js';
import { createCredentialProbe, credentialListFromEnv } from './credential-probe.js';
import { declaredSubjectFixture, policyFixture } from './full-run.testkit.js';
import { DOSSIER_POLICY_PATH } from './policy-snapshot.js';
import { NO_PROVIDER_STATEMENTS, type GateSources, type GateState } from './gate-sources.js';
import { openRun } from './inventory.js';
import { encodeRawReadDisclosure } from './raw-read-disclosure.js';
import { parseRunConfig } from './run-config.js';
import { NO_WORK_ITEM_REASON, encodeRunRecord, type RunSubject } from './run-record.js';
import { secretPathOf } from './screen.js';
import { launchForm, sessionPrompt } from './session-handover.js';
import { runStatus } from './status.js';
import {
  SCOUT_BRIEF_FILE,
  SCOUT_CANDIDATES_FILE,
  SCOUT_PACKET_DIGEST_FILE,
  SCOUT_PACKET_FILE,
  SCOUT_SCHEMA_VERSION,
  WITHHELD_SCOUT_BYTES,
  buildScoutPacket,
  checkScout,
  packetPaths,
  scoutBrief,
  scoutOfRecord,
  type ScoutPacket,
} from './rationale-scout.js';

const REAL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const NOW = Date.UTC(2026, 9, 7, 12, 0, 0);
const RUN_ID = `run-${'e'.repeat(32)}`;
const DRAFT_SENTINEL = 'Unique-draft-only-sentinel-98231';
const FAKE_SECRET_TOKEN = 'ghp_1234567890abcdefghijklmnopqrstuvwx99';
const SECRET_PATH = `secrets/${FAKE_SECRET_TOKEN}.txt`;
const DENIED_PATH = '.env';
const SECRET_BODY_PATH = 'src/secret-body.ts';
const UNCONSENTED_DOC_PATH = 'notes/unclassified.bin';

const CACHE_TS = [
  '// Design choice: bounded LRU cache prevents unbounded heap growth under bursts.',
  'export const MAX_ENTRIES = 1024;',
  '// TODO: expose eviction metrics for operators',
  'export function insert(entries: number): void {',
  '  assert(entries <= MAX_ENTRIES);',
  '  if (entries > MAX_ENTRIES) throw new Error("cache capacity exceeded");',
  '}',
  '',
].join('\n');

const CACHE_TEST_TS = [
  'import { describe, it } from "vitest";',
  'describe("cache", () => {',
  '  it("evicts oldest entry when cache reaches MAX_ENTRIES", () => {});',
  '});',
  '',
].join('\n');

const CHANGELOG_MD = [
  '# Changelog',
  '',
  '## [1.2.0] - 2026-01-15',
  '- Switched to LRU eviction because unbounded maps caused OOM in production.',
  '',
].join('\n');

const FILES: Record<string, string> = {
  'src/cache.ts': CACHE_TS,
  'tests/cache.test.ts': CACHE_TEST_TS,
  'CHANGELOG.md': CHANGELOG_MD,
  [DENIED_PATH]: 'API_MODE=local\n',
  [SECRET_PATH]: 'never-admitted-secret-path-body\n',
  [SECRET_BODY_PATH]: `export const leaked = "${FAKE_SECRET_TOKEN}";\n`,
  [UNCONSENTED_DOC_PATH]: 'unclassified-extension-body\n',
};

const POLICY = new Uint8Array(fs.readFileSync(path.join(REAL_ROOT, DOSSIER_POLICY_PATH)));
let fixturePolicy = POLICY;
const emptyProbe = () => createCredentialProbe(credentialListFromEnv({}));

afterEach(() => { fixturePolicy = POLICY; });

let origin: string;
let commit: string;

beforeAll(() => {
  origin = tempDir('dossier-scout-origin-');
  const git = (...args: string[]): string => execFileSync('git', ['-C', origin, ...args], { encoding: 'utf8', env: GIT_ENV }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'gc.auto', '0');
  git('config', 'maintenance.auto', 'false');
  for (const [file, body] of Object.entries(FILES)) {
    fs.mkdirSync(path.dirname(path.join(origin, file)), { recursive: true });
    fs.writeFileSync(path.join(origin, file), body);
  }
  git('add', '-A');
  git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'fixture');
  commit = git('rev-parse', 'HEAD');
});

const OK: GateState = { state: 'ok', record: 'FIXTURE-ACT' };

function makeSources(consentedClasses?: readonly string[]): GateSources {
  return {
    recordsRoot: REAL_ROOT,
    declaredPolicy: async () => policyFixture(fixturePolicy),
    repositoryIdsFor: async () => ['example-cache'],
    consentedRevisionsFor: async () => [{ label: 'fixture', commitId: commit }],
    observationConsentFor: async (_id, revision) => (revision === commit ? { satisfied: true, record: 'PUBLIC-OBS-FIXTURE@1' } : { satisfied: false, why: 'mismatch' }),
    observationConsentNaming: async (revision) => (revision === commit ? { satisfied: true, record: 'PUBLIC-OBS-FIXTURE@1' } : { satisfied: false, why: 'mismatch' }),
    observationRecords: async () => ({ ok: true, records: [] }),
    registryEntry: async () => OK,
    screeningPolicy: async () => OK,
    d9: async () => OK,
    rfc720Ruling: async () => OK,
    projectInput: { drawerFor: async () => ({ stated: true, drawer: 'absent', record: 'PROJECT-INPUT-FIXTURE@1' }) },
    providerStatements: consentedClasses === undefined
      ? NO_PROVIDER_STATEMENTS
      : {
        ...NO_PROVIDER_STATEMENTS,
        relyOn: async () => ({
          state: 'ok' as const,
          record: 'STATEMENT@1',
          contentClasses: consentedClasses,
        }),
      } as unknown as GateSources['providerStatements'],
  };
}

function makeSubject(clone: string): RunSubject {
  return {
    repository: { url: 'github.com/example/cache', repositoryId: 'example-cache', role: 'observed-source' },
    clone: { path: clone, declaredBy: 'operator', label: 'Inferred', use: 'read' },
    pinnedRevision: { commit, label: 'fixture', pinnedAt: '2026-10-07T11:00:00.000Z' },
    ...declaredSubjectFixture(fixturePolicy),
    governed: { kind: 'non-governed', because: ['fixture'] },
    workItem: { identity: null, reason: NO_WORK_ITEM_REASON },
  };
}

async function setupRun(options: {
  readonly authoringSessionIds?: readonly string[];
  readonly maxRepairCycles?: number;
} = {}): Promise<{ readonly run: string; readonly clone: string; readonly sources: GateSources }> {
  const clone = path.join(tempDir('dossier-scout-clone-'), 'cache');
  execFileSync('git', ['clone', '-q', '--no-hardlinks', origin, clone], { env: GIT_ENV });
  const run = path.join(tempDir('dossier-scout-state-'), RUN_ID);
  fs.mkdirSync(run);
  const parsed = parseRunConfig(JSON.stringify({
    operator: 'Tzeusy',
    agentTool: 'claude-code',
    agentToolVersion: '2.1.0',
    agentProvider: 'anthropic',
    model: 'claude-opus-5-5',
    deadline: 'PT2H',
    agentTokenBudget: 100_000,
    maxRepairCycles: options.maxRepairCycles ?? 10,
    maxQuestions: 1,
    audience: 'an engineer',
    operatorIsOwner: true,
  }));
  if (!parsed.ok) throw new Error('fixture config refused');
  fs.writeFileSync(path.join(run, 'run.json'), encodeRunRecord(parsed.config, makeSubject(clone)));
  fs.writeFileSync(
    path.join(run, 'raw-read-disclosure.json'),
    encodeRawReadDisclosure({ runId: RUN_ID, declaredProvider: parsed.config.agentProvider, authorHandoff: 'not-reached' }),
  );
  const sources = makeSources();
  const brief = await issueBrief(run, { sources, now: () => NOW });
  if (!brief.ok) throw new Error(`fixture brief refused: ${brief.refusal.reason} (${JSON.stringify(brief.refusal.reasons ?? [])})`);
  if (options.authoringSessionIds !== undefined && options.authoringSessionIds.length > 0) {
    fs.mkdirSync(path.join(run, 'drafts'), { recursive: true });
    options.authoringSessionIds.forEach((id, n) => {
      fs.writeFileSync(path.join(run, 'drafts', `rev-${n}.json`), JSON.stringify({ sessionId: id, title: DRAFT_SENTINEL }));
    });
  }
  return { run, clone, sources };
}

function validCandidates(packetSha256: string, sessionId = 'scout-session-1'): Record<string, unknown> {
  return {
    schemaVersion: SCOUT_SCHEMA_VERSION,
    pinnedRevision: commit,
    packetSha256,
    sessionId,
    candidates: [
      {
        id: 'cand-lru-choice',
        kind: 'choice',
        title: 'LRU eviction prevents OOM',
        summary: 'The project states: "Switched to LRU eviction because unbounded maps caused OOM in production."',
        epistemicLabel: 'inferred',
        citations: [
          { id: 'cit-rationale', path: 'CHANGELOG.md', startLine: 4, endLine: 4, derivedRow: '_rationale-1' },
        ],
        quotations: ['cit-rationale'],
      },
      {
        id: 'cand-cache-limit',
        kind: 'limit',
        title: 'Maximum entry count capped at 1024',
        summary: 'Cache capacity is bounded by MAX_ENTRIES and enforced by an assertion and test.',
        epistemicLabel: 'inferred',
        citations: [
          { id: 'cit-limit', path: 'src/cache.ts', startLine: 2, endLine: 2, derivedRow: '_limit-1' },
          { id: 'cit-assert', path: 'src/cache.ts', startLine: 5, endLine: 5, derivedRow: '_assertion-1' },
          { id: 'cit-test', path: 'tests/cache.test.ts', startLine: 3, endLine: 3, derivedRow: '_test-name-2' },
        ],
      },
      {
        id: 'cand-metrics-tradeoff',
        kind: 'trade-off',
        title: 'Eviction metrics currently deferred',
        summary: 'Maintainers noted a TODO to expose eviction metrics for operators.',
        epistemicLabel: 'inferred',
        citations: [
          { id: 'cit-marker', path: 'src/cache.ts', startLine: 3, endLine: 3, derivedRow: '_marker-1' },
        ],
      },
    ],
    coverage: {
      inspected: ['CHANGELOG.md', 'src/cache.ts', 'tests/cache.test.ts'],
      excluded: [],
      stoppingReason: 'Inspected all derived tables and admitted source files.',
    },
  };
}

describe('rationale scout session (R9 S5, syzygy-5dhm.49)', () => {
  it('issues a literal, deterministic scout packet containing nothing the author packet would not (denied/secret/draft excluded)', async () => {
    const { run, sources } = await setupRun({ authoringSessionIds: ['author-1'] });

    const handed = await sessionPrompt(run, { role: 'scout' }, { sources, now: () => NOW });
    expect(handed.ok).toBe(true);
    if (!handed.ok) return;
    expect(handed.report.role).toBe('scout');
    expect(handed.report.session).toBe(1);
    expect(handed.report.executionRule.arm).toBe('sec-3');
    expect(handed.report.packetSha256).toMatch(/^[0-9a-f]{64}$/u);

    // Verify files written into the isolated scout session directory.
    const dir = handed.report.directory;
    expect(fs.readdirSync(dir).sort()).toEqual([SCOUT_BRIEF_FILE, SCOUT_PACKET_FILE, SCOUT_PACKET_DIGEST_FILE].sort());
    const storedBrief = fs.readFileSync(path.join(dir, SCOUT_BRIEF_FILE), 'utf8');
    const storedPacketText = fs.readFileSync(path.join(dir, SCOUT_PACKET_FILE), 'utf8');
    const storedDigest = fs.readFileSync(path.join(dir, SCOUT_PACKET_DIGEST_FILE), 'utf8');
    expect(storedDigest).toBe(`${handed.report.packetSha256}  ${SCOUT_PACKET_FILE}\n`);

    // Determinism: rebuilding produces byte-identical packet and identical digest.
    const opened = await openRun(run, sources, NOW, 'rebuild');
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const rebuilt = await buildScoutPacket(opened, sources, NOW);
    expect(rebuilt.ok).toBe(true);
    if (!rebuilt.ok) return;
    expect(rebuilt.sha256).toBe(handed.report.packetSha256);
    expect(new TextDecoder().decode(rebuilt.bytes)).toBe(storedPacketText);

    // AC2: Packet and brief NEVER expose denied paths, secret paths, secret bodies, or draft content.
    for (const forbidden of [DENIED_PATH, SECRET_PATH, FAKE_SECRET_TOKEN, SECRET_BODY_PATH, DRAFT_SENTINEL, 'API_MODE=local', 'never-admitted-secret-path-body']) {
      expect(storedPacketText).not.toContain(forbidden);
      expect(storedBrief).not.toContain(forbidden);
    }

    // Every path named in the scout packet is strictly admitted by the author's screen and class gate.
    const packet = JSON.parse(storedPacketText) as ScoutPacket;
    const paths = packetPaths(packet);
    expect(paths).toEqual(['CHANGELOG.md', 'src/cache.ts', 'tests/cache.test.ts']);
    const authorScreen = rebuilt.screen;
    const isSecret = secretPathOf(authorScreen);
    for (const p of paths) {
      expect(authorScreen.screenPath(p)).toBeUndefined();
      expect(isSecret(p)).toBe(false);
      expect(unconsentedClass(authorScreen.contentClass(p), opened.contentClasses)).toBeUndefined();
    }
    expect(storedPacketText).not.toContain(UNCONSENTED_DOC_PATH);
    expect(packet.withheldCounts.deniedPathCount).toBeGreaterThanOrEqual(1);
    expect(packet.withheldCounts.secretPathCount).toBeGreaterThanOrEqual(1);
    expect(packet.withheldCounts.unknownExtractionClassCount).toBeGreaterThanOrEqual(1);
    expect(packet.admittedUnits).not.toContain('secrets');

    // `scout-brief` verifies stored brief and packet match, then detects tampering.
    const briefCheck1 = await scoutBrief(run, { sources, now: () => NOW });
    expect(briefCheck1.ok).toBe(true);
    if (briefCheck1.ok) {
      expect(briefCheck1.report.storedCopy).toBe('matches');
      expect(briefCheck1.report.storedPacket).toBe('matches');
    }
    fs.appendFileSync(path.join(dir, SCOUT_PACKET_FILE), ' ');
    const briefCheck2 = await scoutBrief(run, { sources, now: () => NOW });
    expect(briefCheck2.ok).toBe(true);
    if (briefCheck2.ok) {
      expect(briefCheck2.report.storedCopy).toBe('matches');
      expect(briefCheck2.report.storedPacket).toBe('differs');
    }
  });

  it('refuses uncited candidates, missing/denied/secret/out-of-range citations, mismatched quotes, and bad derivedRow fail-closed', async () => {
    const { run, sources } = await setupRun({ authoringSessionIds: ['author-1'], maxRepairCycles: 20 });
    const handed = await sessionPrompt(run, { role: 'scout' }, { sources, now: () => NOW });
    expect(handed.ok).toBe(true);
    if (!handed.ok) return;
    const packetSha = handed.report.packetSha256!;
    const candPath = path.join(handed.report.directory, SCOUT_CANDIDATES_FILE);
    const probe = emptyProbe();

    const runCheck = async (doc: unknown) => {
      fs.writeFileSync(candPath, JSON.stringify(doc, null, 2));
      const res = await checkScout(run, { candidatesFile: candPath }, { sources, now: () => NOW, probe });
      expect(res.ok).toBe(true);
      if (!res.ok) throw new Error(res.refusal.reason);
      return res.report;
    };

    // 1. Uncited candidate (empty citations array) -> refused fail-closed.
    const rUncited = await runCheck({
      ...validCandidates(packetSha),
      candidates: [{
        id: 'cand-uncited',
        kind: 'choice',
        title: 'No citations',
        summary: 'Claim without evidence.',
        epistemicLabel: 'inferred',
        citations: [],
      }],
    });
    expect(rUncited.outcome).toBe('findings');
    expect(rUncited.findings.some((f) => f.kind === 'citation-by-kind')).toBe(true);

    // 2. Missing path -> refused fail-closed.
    const rMissing = await runCheck({
      ...validCandidates(packetSha),
      candidates: [{
        id: 'cand-missing',
        kind: 'choice',
        title: 'Missing file',
        summary: 'Cites nonexistent file.',
        epistemicLabel: 'inferred',
        citations: [{ id: 'c1', path: 'src/missing.ts', startLine: 1, endLine: 1 }],
      }],
    });
    expect(rMissing.outcome).toBe('findings');
    expect(rMissing.findings.some((f) => f.kind === 'path-absent')).toBe(true);

    // 3. Denied path -> refused fail-closed (`citation-excluded`), denied path not echoed.
    const rDenied = await runCheck({
      ...validCandidates(packetSha),
      candidates: [{
        id: 'cand-denied',
        kind: 'limit',
        title: 'Denied file',
        summary: 'Cites denied .env file.',
        epistemicLabel: 'inferred',
        citations: [{ id: 'c1', path: DENIED_PATH, startLine: 1, endLine: 1 }],
      }],
    });
    expect(rDenied.outcome).toBe('findings');
    expect(rDenied.findings.some((f) => f.kind === 'citation-excluded')).toBe(true);
    expect(JSON.stringify(rDenied.findings)).not.toContain(DENIED_PATH);

    // 4. Secret-flagged body path -> refused fail-closed (`citation-excluded`).
    const rSecretBody = await runCheck({
      ...validCandidates(packetSha),
      candidates: [{
        id: 'cand-sec-body',
        kind: 'limit',
        title: 'Secret body file',
        summary: 'Cites a file whose body matches a secret detector.',
        epistemicLabel: 'inferred',
        citations: [{ id: 'c1', path: SECRET_BODY_PATH, startLine: 1, endLine: 1 }],
      }],
    });
    expect(rSecretBody.outcome).toBe('findings');
    expect(rSecretBody.findings.some((f) => f.kind === 'citation-excluded')).toBe(true);

    // 5. Out-of-range line -> refused fail-closed (`range-beyond-blob`).
    const rRange = await runCheck({
      ...validCandidates(packetSha),
      candidates: [{
        id: 'cand-range',
        kind: 'limit',
        title: 'Out of range line',
        summary: 'Cites line 999.',
        epistemicLabel: 'inferred',
        citations: [{ id: 'c1', path: 'src/cache.ts', startLine: 1, endLine: 999 }],
      }],
    });
    expect(rRange.outcome).toBe('findings');
    expect(rRange.findings.some((f) => f.kind === 'range-beyond-blob')).toBe(true);

    // 6. Mismatched quoted span -> refused fail-closed (`quotation-not-in-cited-file`).
    const rQuote = await runCheck({
      ...validCandidates(packetSha),
      candidates: [{
        id: 'cand-quote',
        kind: 'choice',
        title: 'Bad quote',
        summary: 'The project states: "this exact text does not exist in cache.ts."',
        epistemicLabel: 'inferred',
        citations: [{ id: 'c1', path: 'src/cache.ts', startLine: 1, endLine: 2 }],
        quotations: ['c1'],
      }],
    });
    expect(rQuote.outcome).toBe('findings');
    expect(rQuote.findings.some((f) => f.kind === 'quotation-not-in-cited-file')).toBe(true);

    // 7. Mismatched derivedRow line -> refused fail-closed (`derived-row-citation`).
    const rDerived = await runCheck({
      ...validCandidates(packetSha),
      candidates: [{
        id: 'cand-derived-mismatch',
        kind: 'limit',
        title: 'Wrong line for _limit-1',
        summary: 'Points to line 3 instead of line 2.',
        epistemicLabel: 'inferred',
        citations: [{ id: 'c1', path: 'src/cache.ts', startLine: 3, endLine: 3, derivedRow: '_limit-1' }],
      }],
    });
    expect(rDerived.outcome).toBe('findings');
    expect(rDerived.findings.some((f) => f.kind === 'derived-row-citation')).toBe(true);

    // 8. Wrong packetSha256 -> refused fail-closed (`wrong-packet`).
    const rPacket = await runCheck(validCandidates('f'.repeat(64)));
    expect(rPacket.outcome).toBe('findings');
    expect(rPacket.findings.some((f) => f.kind === 'wrong-packet')).toBe(true);

    // 9. Unknown extraction class file -> refused fail-closed (`citation-excluded`).
    const rUnclassified = await runCheck({
      ...validCandidates(packetSha),
      candidates: [{
        id: 'cand-unclassified',
        kind: 'limit',
        title: 'Unclassified file',
        summary: 'Cites a .bin file outside admitted classes.',
        epistemicLabel: 'inferred',
        citations: [{ id: 'c1', path: UNCONSENTED_DOC_PATH, startLine: 1, endLine: 1 }],
      }],
    });
    expect(rUnclassified.outcome).toBe('findings');
    expect(rUnclassified.findings.some((f) => f.kind === 'citation-excluded')).toBe(true);

    // None of the failing checks become scoutOfRecord!
    const ofRecord = await scoutOfRecord(run, { sources, now: NOW });
    expect(ofRecord.counts).toBe(false);
  });

  it('refuses secret-detector matches in prose/title/keys fail-closed (SEC-5) and withholds frozen bytes', async () => {
    const { run, sources } = await setupRun({ authoringSessionIds: ['author-1'] });
    const handed = await sessionPrompt(run, { role: 'scout' }, { sources, now: () => NOW });
    expect(handed.ok).toBe(true);
    if (!handed.ok) return;
    const packetSha = handed.report.packetSha256!;
    const candPath = path.join(handed.report.directory, SCOUT_CANDIDATES_FILE);
    const probe = emptyProbe();

    const secretDoc = {
      ...validCandidates(packetSha),
      candidates: [{
        id: 'cand-secret-prose',
        kind: 'choice',
        title: 'Secret leak in summary',
        summary: `Using token ${FAKE_SECRET_TOKEN} as credential.`,
        epistemicLabel: 'inferred',
        citations: [{ id: 'c1', path: 'src/cache.ts', startLine: 1, endLine: 2 }],
      }],
    };
    fs.writeFileSync(candPath, JSON.stringify(secretDoc, null, 2));
    const res = await checkScout(run, { candidatesFile: candPath }, { sources, now: () => NOW, probe });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.report.outcome).toBe('findings');
    expect(res.report.candidates.withheld).toBe(true);
    // Secret value must NEVER appear in findings, report, or frozen file on disk!
    expect(JSON.stringify(res.report)).not.toContain(FAKE_SECRET_TOKEN);
    const frozenBytes = fs.readFileSync(path.join(run, res.report.candidates.file));
    expect(Buffer.compare(frozenBytes, Buffer.from(WITHHELD_SCOUT_BYTES))).toBe(0);
    expect(frozenBytes.toString('utf8')).not.toContain(FAKE_SECRET_TOKEN);
  });

  it('refuses symlinked candidates file fail-closed (followLink: false) and authoring sessionId reuse', async () => {
    const { run, sources } = await setupRun({ authoringSessionIds: ['author-1'] });
    const handed = await sessionPrompt(run, { role: 'scout' }, { sources, now: () => NOW });
    expect(handed.ok).toBe(true);
    if (!handed.ok) return;
    const packetSha = handed.report.packetSha256!;
    const probe = emptyProbe();

    // Symlink refusal.
    const realFile = path.join(handed.report.directory, 'real.json');
    const linkFile = path.join(handed.report.directory, 'link.json');
    fs.writeFileSync(realFile, JSON.stringify(validCandidates(packetSha)));
    fs.symlinkSync(realFile, linkFile);
    const linkRes = await checkScout(run, { candidatesFile: linkFile }, { sources, now: () => NOW, probe });
    expect(linkRes.ok).toBe(false);
    if (!linkRes.ok) {
      expect(linkRes.refusal.stage).toBe('candidates');
      expect(linkRes.refusal.reason).toContain('not a regular file');
    }

    // Authoring sessionId reuse refusal.
    fs.writeFileSync(realFile, JSON.stringify(validCandidates(packetSha, 'author-1')));
    const reuseRes = await checkScout(run, { candidatesFile: realFile }, { sources, now: () => NOW, probe });
    expect(reuseRes.ok).toBe(false);
    if (!reuseRes.ok) {
      expect(reuseRes.refusal.stage).toBe('session-identity');
    }
  });

  it('passes valid cited candidates, enforces launch-form before scoutOfRecord counts, surfaces to author check report, and works via CLI', async () => {
    const { run, sources } = await setupRun({ authoringSessionIds: ['author-1'] });
    const ports = { sources, now: () => NOW };
    const runCli = async (argv: readonly string[]) => {
      let stdout = '';
      let stderr = '';
      const exit = await runDossierCli([...argv, '--json'], {
        stdout: (t) => { stdout += t; },
        stderr: (t) => { stderr += t; },
      }, ports);
      return { exit, stdout, stderr, doc: stdout.trim() === '' ? undefined : JSON.parse(stdout) as Record<string, unknown> };
    };

    // 1. Hand over via CLI.
    const promptRes = await runCli(['session-prompt', run, 'scout']);
    expect(promptRes.exit).toBe(EXIT.clean);
    expect(promptRes.doc!['role']).toBe('scout');
    const packetSha = promptRes.doc!['packetSha256'] as string;
    const sessionDir = promptRes.doc!['directory'] as string;

    // 2. Option guards on scout handover & launch-form.
    expect((await runCli(['session-prompt', run, 'scout', '--kind', 'fidelity'])).exit).toBe(EXIT.refused);
    expect((await runCli(['session-prompt', run, 'scout', '--fresh'])).exit).toBe(EXIT.refused);
    expect((await runCli(['session-prompt', run, 'scout', '--full-packet'])).exit).toBe(EXIT.refused);
    expect((await runCli(['launch-form', run, 'scout', 'terminal', '--kind', 'fidelity'])).exit).toBe(EXIT.refused);

    // 3. `scout-brief` via CLI.
    const briefRes = await runCli(['scout-brief', run]);
    expect(briefRes.exit).toBe(EXIT.clean);
    expect(briefRes.doc!['storedCopy']).toBe('matches');
    expect(briefRes.doc!['storedPacket']).toBe('matches');

    // 4. Write valid candidates and check via CLI.
    fs.writeFileSync(path.join(sessionDir, SCOUT_CANDIDATES_FILE), JSON.stringify(validCandidates(packetSha), null, 2));
    const checkRes = await runCli(['scout-check', run]);
    expect(checkRes.doc!['findings']).toEqual([]);
    expect(checkRes.exit).toBe(EXIT.clean);
    expect(checkRes.doc!['outcome']).toBe('passed');
    expect(checkRes.doc!['candidateCount']).toBe(3);
    expect((checkRes.doc!['quotations'] as unknown[]).length).toBe(1);

    // 5. Before launch-form, scoutOfRecord does NOT count!
    const beforeLaunch = await scoutOfRecord(run, { sources, now: NOW });
    expect(beforeLaunch.counts).toBe(false);
    if (!beforeLaunch.counts) expect(beforeLaunch.why).toContain('launch-form');

    // 6. Record launch-form via CLI.
    const launchRes = await runCli(['launch-form', run, 'scout', 'terminal']);
    expect(launchRes.exit).toBe(EXIT.clean);
    expect(launchRes.doc!['role']).toBe('scout');

    // 7. Now scoutOfRecord counts and returns all 3 verified cited candidates!
    const afterLaunch = await scoutOfRecord(run, { sources, now: NOW });
    expect(afterLaunch.counts).toBe(true);
    if (!afterLaunch.counts) return;
    expect(afterLaunch.candidates).toHaveLength(3);
    expect(afterLaunch.candidates.map((c) => c.kind)).toEqual(['choice', 'limit', 'trade-off']);

    // 8. `status <run>` recognizes `scout/` cleanly (not in unrecognizedEntries).
    const statusRes = runStatus(run, () => NOW);
    expect(statusRes.ok).toBe(true);
    if (statusRes.ok) {
      expect(statusRes.report.unrecognizedEntries).not.toContain('scout');
    }

    // 9. Author's `check` surfaces `rationaleScoutInput` on the report ONLY (never in the check record!).
    fs.writeFileSync(path.join(run, 'drafts', 'next.json'), JSON.stringify({ sessionId: 'author-1' }));
    const draftCheck = await checkDraft(run, {}, {
      sources,
      now: () => NOW,
      probe: emptyProbe(),
      scoutOfRecord,
    });
    expect(draftCheck.ok).toBe(true);
    if (!draftCheck.ok) return;
    expect(draftCheck.report.rationaleScoutInput).toBeDefined();
    expect(draftCheck.report.rationaleScoutInput!.candidateCount).toBe(3);
    expect(draftCheck.report.rationaleScoutInput!.candidates.map((c) => c.id)).toEqual([
      'cand-lru-choice', 'cand-cache-limit', 'cand-metrics-tradeoff',
    ]);
    const storedCheckRecord = JSON.parse(fs.readFileSync(draftCheck.report.checkFile, 'utf8')) as Record<string, unknown>;
    expect(storedCheckRecord['rationaleScoutInput']).toBeUndefined();

    // 10. Tampering with frozen candidates invalidates scoutOfRecord fail-closed!
    fs.appendFileSync(path.join(run, afterLaunch.file), ' ');
    const afterTamper = await scoutOfRecord(run, { sources, now: NOW });
    expect(afterTamper.counts).toBe(false);
    if (!afterTamper.counts) expect(afterTamper.why).toContain('not the bytes their check recorded');
  });

  it('refuses launch-form for scout before session-prompt is issued', async () => {
    const { run, sources } = await setupRun();
    const res = await launchForm(run, { role: 'scout', form: 'terminal' }, { sources, now: () => NOW });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.refusal.stage).toBe('session');
  });

  it('refuses session-prompt, launch-form, scout-brief, scout-check, and scoutOfRecord fail-closed on a fast-mode run (v2.119 interaction)', async () => {
    const clone = path.join(tempDir('dossier-scout-fast-clone-'), 'cache');
    execFileSync('git', ['clone', '-q', '--no-hardlinks', origin, clone], { env: GIT_ENV });
    const run = path.join(tempDir('dossier-scout-fast-state-'), RUN_ID);
    fs.mkdirSync(run);
    const parsed = parseRunConfig(JSON.stringify({
      operator: 'Tzeusy',
      agentTool: 'claude-code',
      agentToolVersion: '2.1.0',
      agentProvider: 'anthropic',
      model: 'claude-opus-5-5',
      deadline: 'PT2H',
      agentTokenBudget: 100_000,
      maxRepairCycles: 3,
      maxQuestions: 1,
      audience: 'an engineer',
      operatorIsOwner: true,
    }));
    if (!parsed.ok) throw new Error('fixture config refused');
    fs.writeFileSync(path.join(run, 'run.json'), encodeRunRecord(parsed.config, makeSubject(clone), { fast: true }));
    fs.writeFileSync(
      path.join(run, 'raw-read-disclosure.json'),
      encodeRawReadDisclosure({ runId: RUN_ID, declaredProvider: parsed.config.agentProvider, authorHandoff: 'not-reached' }),
    );
    const sources = makeSources();
    const brief = await issueBrief(run, { sources, now: () => NOW });
    expect(brief.ok).toBe(true);

    const runCli = async (argv: readonly string[]) => {
      let stdout = '';
      let stderr = '';
      const exit = await runDossierCli([...argv, '--json'], {
        stdout: (t) => { stdout += t; },
        stderr: (t) => { stderr += t; },
      }, { sources, now: () => NOW });
      return { exit, doc: stdout.trim() === '' ? undefined : JSON.parse(stdout) as Record<string, unknown> };
    };

    for (const argv of [
      ['session-prompt', run, 'scout'],
      ['launch-form', run, 'scout', 'terminal'],
      ['scout-brief', run],
      ['scout-check', run],
    ]) {
      const res = await runCli(argv);
      expect(res.exit, argv.join(' ')).toBe(EXIT.refused);
      expect(res.doc!['stage'], argv.join(' ')).toBe('fast-mode');
    }

    expect(await scoutOfRecord(run, { sources, now: NOW })).toEqual({
      counts: false,
      why: 'fast mode: no rationale scout is permitted or counted for a fast run',
    });

    // Even if run.json is tampered to strip `fast`, brief.json still fails closed!
    const runDoc = JSON.parse(fs.readFileSync(path.join(run, 'run.json'), 'utf8')) as Record<string, unknown>;
    delete runDoc['fast'];
    fs.writeFileSync(path.join(run, 'run.json'), JSON.stringify(runDoc, null, 2));
    expect(await scoutOfRecord(run, { sources, now: NOW })).toEqual({
      counts: false,
      why: 'fast mode: no rationale scout is permitted or counted for a fast run',
    });

    // Tampering brief.json `fast` to a non-true value also fails closed!
    const briefDoc = JSON.parse(fs.readFileSync(path.join(run, 'brief.json'), 'utf8')) as Record<string, unknown>;
    briefDoc['fast'] = false;
    fs.writeFileSync(path.join(run, 'brief.json'), JSON.stringify(briefDoc, null, 2));
    const afterInvalidFast = await scoutOfRecord(run, { sources, now: NOW });
    expect(afterInvalidFast.counts).toBe(false);
    if (!afterInvalidFast.counts) expect(afterInvalidFast.why).toContain('invalid fast flag');
  });

  it('never leaks secret tokens placed in candidate.id or citation.id into scout check records or report.quotations (SEC-5)', async () => {
    const { run, sources } = await setupRun({ authoringSessionIds: ['author-1'] });
    const handed = await sessionPrompt(run, { role: 'scout' }, { sources, now: () => NOW });
    expect(handed.ok).toBe(true);
    if (!handed.ok) return;
    const packetSha = handed.report.packetSha256!;
    const candPath = path.join(handed.report.directory, SCOUT_CANDIDATES_FILE);
    const probe = emptyProbe();

    const secretIdDoc = {
      ...validCandidates(packetSha),
      candidates: [{
        id: FAKE_SECRET_TOKEN,
        kind: 'limit',
        title: 'Secret in candidate and citation ids',
        summary: 'The project states: "export const MAX_CACHE_ENTRIES = 1024;"',
        epistemicLabel: 'inferred',
        citations: [{ id: `${FAKE_SECRET_TOKEN}-cit`, path: 'src/cache.ts', startLine: 1, endLine: 3 }],
        quotations: [`${FAKE_SECRET_TOKEN}-cit`],
      }],
    };
    fs.writeFileSync(candPath, JSON.stringify(secretIdDoc, null, 2));
    const res = await checkScout(run, { candidatesFile: candPath }, { sources, now: () => NOW, probe });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.report.outcome).toBe('findings');
    expect(res.report.candidates.withheld).toBe(true);
    expect(res.report.candidateCount).toBe(0);
    expect(res.report.quotations).toEqual([]);
    // Neither the returned report, nor the written check record on disk, nor the frozen candidates bytes may contain the token!
    expect(JSON.stringify(res.report)).not.toContain(FAKE_SECRET_TOKEN);
    const checkDisk = fs.readFileSync(res.report.checkFile, 'utf8');
    expect(checkDisk).not.toContain(FAKE_SECRET_TOKEN);
    const frozenBytes = fs.readFileSync(path.join(run, res.report.candidates.file));
    expect(Buffer.compare(frozenBytes, Buffer.from(WITHHELD_SCOUT_BYTES))).toBe(0);
    expect(frozenBytes.toString('utf8')).not.toContain(FAKE_SECRET_TOKEN);
  });

  it('refuses symlinked scout/ and scout/checks/ directories and symlinked scout/session-1.json fail-closed', async () => {
    const probe = emptyProbe();

    // Case 1: symlinked `scout/` directory before handover or check.
    {
      const { run, sources } = await setupRun({ authoringSessionIds: ['author-1'] });
      const outside = tempDir('dossier-scout-outside-');
      fs.symlinkSync(outside, path.join(run, 'scout'));

      const promptRes = await sessionPrompt(run, { role: 'scout' }, { sources, now: () => NOW });
      expect(promptRes.ok).toBe(false);
      if (!promptRes.ok) expect(promptRes.refusal.stage).toBe('run-layout');

      const checkRes = await checkScout(run, {}, { sources, now: () => NOW, probe });
      expect(checkRes.ok).toBe(false);
      if (!checkRes.ok) expect(checkRes.refusal.stage).toBe('run-layout');

      const launchRes = await launchForm(run, { role: 'scout', form: 'terminal' }, { sources, now: () => NOW });
      expect(launchRes.ok).toBe(false);
      if (!launchRes.ok) expect(launchRes.refusal.stage).toBe('run-layout');

      const ofRecord = await scoutOfRecord(run, { sources, now: NOW });
      expect(ofRecord.counts).toBe(false);
      if (!ofRecord.counts) expect(ofRecord.why).toContain('symbolic link');
    }

    // Case 2: real `scout/` with symlinked `scout/checks/` directory.
    {
      const { run, sources } = await setupRun({ authoringSessionIds: ['author-1'] });
      const handed = await sessionPrompt(run, { role: 'scout' }, { sources, now: () => NOW });
      expect(handed.ok).toBe(true);
      if (!handed.ok) return;
      const outsideChecks = tempDir('dossier-scout-outside-checks-');
      fs.symlinkSync(outsideChecks, path.join(run, 'scout', 'checks'));

      const checkRes = await checkScout(run, {}, { sources, now: () => NOW, probe });
      expect(checkRes.ok).toBe(false);
      if (!checkRes.ok) expect(checkRes.refusal.stage).toBe('run-layout');

      const launchRes = await launchForm(run, { role: 'scout', form: 'terminal' }, { sources, now: () => NOW });
      expect(launchRes.ok).toBe(false);
      if (!launchRes.ok) expect(launchRes.refusal.stage).toBe('run-layout');

      const ofRecord = await scoutOfRecord(run, { sources, now: NOW });
      expect(ofRecord.counts).toBe(false);
      if (!ofRecord.counts) expect(ofRecord.why).toContain('symbolic link');
    }

    // Case 3: symlinked `scout/session-1.json` prompt record -> launchForm refuses fail-closed (`followLink: false`).
    {
      const { run, sources } = await setupRun({ authoringSessionIds: ['author-1'] });
      const handed = await sessionPrompt(run, { role: 'scout' }, { sources, now: () => NOW });
      expect(handed.ok).toBe(true);
      if (!handed.ok) return;
      const promptPath = path.join(run, 'scout', 'session-1.json');
      const outsidePrompt = path.join(tempDir('dossier-scout-outside-prompt-'), 'session-1.json');
      fs.renameSync(promptPath, outsidePrompt);
      fs.symlinkSync(outsidePrompt, promptPath);

      const launchRes = await launchForm(run, { role: 'scout', form: 'terminal' }, { sources, now: () => NOW });
      expect(launchRes.ok).toBe(false);
      if (!launchRes.ok) expect(launchRes.refusal.stage).toBe('session');
    }
  });

  it('refuses non-empty quotations array when summary carries zero lead-in quotations', async () => {
    const { run, sources } = await setupRun({ authoringSessionIds: ['author-1'] });
    const handed = await sessionPrompt(run, { role: 'scout' }, { sources, now: () => NOW });
    expect(handed.ok).toBe(true);
    if (!handed.ok) return;
    const packetSha = handed.report.packetSha256!;
    const candPath = path.join(handed.report.directory, SCOUT_CANDIDATES_FILE);
    const probe = emptyProbe();

    const orphanQuotationDoc = {
      ...validCandidates(packetSha),
      candidates: [{
        id: 'cand-orphan-quotations',
        kind: 'limit',
        title: 'Orphan quotations array',
        summary: 'Bounded to 1024 entries with no verbatim lead-in quotation.',
        epistemicLabel: 'inferred',
        citations: [{ id: 'c1', path: 'src/cache.ts', startLine: 1, endLine: 3 }],
        quotations: ['c1'],
      }],
    };
    fs.writeFileSync(candPath, JSON.stringify(orphanQuotationDoc, null, 2));
    const res = await checkScout(run, { candidatesFile: candPath }, { sources, now: () => NOW, probe });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.report.outcome).toBe('findings');
    expect(res.report.findings.some((f) => f.kind === 'quotation-count' && f.at === '$.candidates[0].quotations')).toBe(true);
  });
});
