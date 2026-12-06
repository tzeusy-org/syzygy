import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EQUAL_REACH_ARM,
  FULL_REACH_ARM,
  PUBLISHED_BENCHMARK_RESULTS_FORMAT,
  type FullReachManifest,
} from './benchmark-full-reach.js';
import { BENCHMARK_RECORD_FORMAT_V4, PROTOCOL_MODEL, scoreBenchmarkV4 } from './benchmark-win-rule-v4.js';
import { corpusSeal, type Corpus } from './corpus.js';

// Integration tests for R1 slice 6 full-reach plain arm script (`scripts/benchmark_full_reach_clone.mjs`, syzygy-5dhm.100).
// Literal workspace paths named here so read-census tracks edits to the modules bundled by the CLI script:
// - packages/polaris-dossier/src/benchmark-full-reach.ts
// - packages/polaris-dossier/src/corpus.ts
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SCRIPT = path.join(ROOT, 'scripts/benchmark_full_reach_clone.mjs');
const CORPUS_V2_PATH = path.join(ROOT, 'docs/polaris-generation/dossier-corpus-v2.json');
const BUNDLED_INPUTS = [
  'packages/polaris-dossier/src/benchmark-full-reach.ts',
  'packages/polaris-dossier/src/corpus.ts',
] as const;

const run = (command: string, args: readonly string[], env?: NodeJS.ProcessEnv) =>
  new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve) => {
    execFile(command, [...args], { encoding: 'utf8', cwd: ROOT, maxBuffer: 64 * 1024 * 1024, env }, (error, stdout, stderr) => {
      resolve({ status: error === null ? 0 : typeof error.code === 'number' ? error.code : null, stdout, stderr });
    });
  });

const GIT_ENV: NodeJS.ProcessEnv = {
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))),
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: os.devNull,
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@invalid',
  GIT_AUTHOR_DATE: '946684800 +0000',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@invalid',
  GIT_COMMITTER_DATE: '946684800 +0000',
};

let scratch = '';
let repoDir = '';
let bareDir = '';
let pinnedCommit = '';
let sealedCorpusPath = '';
let subjectRepo = '';
let syntheticCorpus: Corpus;
const FAKE_AWS_KEY = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');

beforeAll(async () => {
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'benchmark-full-reach-'));
  repoDir = path.join(scratch, 'source-repo');
  fs.mkdirSync(path.join(repoDir, 'src'), { recursive: true });
  fs.mkdirSync(path.join(repoDir, 'data'), { recursive: true });
  fs.mkdirSync(path.join(repoDir, 'web'), { recursive: true });
  fs.mkdirSync(path.join(repoDir, 'config'), { recursive: true });
  fs.mkdirSync(path.join(repoDir, 'assets'), { recursive: true });

  // Normal code file -> KEPT
  fs.writeFileSync(path.join(repoDir, 'src/main.ts'), 'export const value = 123;\n');
  // Denied-path file without secret -> equal-reach drops, full-reach KEEPS
  fs.writeFileSync(path.join(repoDir, '.env.example'), 'PORT=3000\nDEBUG=false\n');
  // Unlisted extension -> equal-reach drops, full-reach KEEPS
  fs.writeFileSync(path.join(repoDir, 'data/notes.unlisted'), 'unlisted extension kept in full-reach\n');
  // Active content without secret -> equal-reach drops, full-reach KEEPS
  fs.writeFileSync(path.join(repoDir, 'web/index.html'), '<html><body><script>window.x=1</script></body></html>\n');
  // Secret-detector-matched files -> OMITTED
  fs.writeFileSync(path.join(repoDir, 'config/aws.txt'), `access_key = "${FAKE_AWS_KEY}"\n`);
  fs.writeFileSync(path.join(repoDir, 'config/redis.conf'), 'requirepass topsecretpassword99\n');
  // Binary / NUL-byte file -> OMITTED fail-closed per SEC-5
  fs.writeFileSync(path.join(repoDir, 'assets/logo.bin'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff]));
  // Symlink -> OMITTED
  fs.symlinkSync('src/main.ts', path.join(repoDir, 'link.ts'));

  expect((await run('git', ['-C', repoDir, 'init', '-q', '--initial-branch=main'], GIT_ENV)).status).toBe(0);
  expect((await run('git', ['-C', repoDir, 'add', '-A'], GIT_ENV)).status).toBe(0);
  expect((await run('git', ['-C', repoDir, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'init'], GIT_ENV)).status).toBe(0);
  pinnedCommit = (await run('git', ['-C', repoDir, 'rev-parse', 'HEAD'], GIT_ENV)).stdout.trim();

  bareDir = path.join(scratch, 'source-bare.git');
  expect((await run('git', ['clone', '--bare', '-q', repoDir, bareDir], GIT_ENV)).status).toBe(0);

  const baseCorpus = JSON.parse(fs.readFileSync(CORPUS_V2_PATH, 'utf8')) as Corpus;
  syntheticCorpus = structuredClone(baseCorpus);
  (syntheticCorpus.entries[1] as { commit: string }).commit = pinnedCommit;
  (syntheticCorpus.seal as { sha256: string }).sha256 = corpusSeal(syntheticCorpus);
  subjectRepo = syntheticCorpus.entries[1]!.repository;
  sealedCorpusPath = path.join(scratch, 'corpus-v2-synthetic.json');
  fs.writeFileSync(sealedCorpusPath, JSON.stringify(syntheticCorpus, null, 2));
});

afterAll(() => {
  fs.rmSync(scratch, { recursive: true, force: true });
});

describe('benchmark_full_reach_clone.mjs', () => {
  it('passes its own --selftest and references its bundled source inputs', async () => {
    for (const rel of BUNDLED_INPUTS) expect(fs.existsSync(path.join(ROOT, rel))).toBe(true);
    const result = await run('node', [SCRIPT, '--selftest']);
    expect(result.stderr).toBe('');
    expect(result.stdout.trim()).toBe('selftest PASS');
    expect(result.status).toBe(0);
  });

  it('builds a .git-free full-reach copy omitting only secret-flagged, binary, and symlink entries from a bare clone', async () => {
    const outDir = path.join(scratch, 'full-reach-bare');
    const manifestPath = path.join(scratch, 'full-reach-bare-manifest.json');
    const res = await run('node', [
      SCRIPT,
      '--clone', bareDir,
      '--subject', subjectRepo,
      '--commit', pinnedCommit,
      '--corpus', sealedCorpusPath,
      '--out', outDir,
      '--manifest-out', manifestPath,
    ]);
    expect(res.stderr).toBe('');
    expect(res.status).toBe(0);

    const manifest = JSON.parse(res.stdout) as FullReachManifest;
    expect(manifest.arm).toBe(FULL_REACH_ARM);
    expect(manifest.outGitMetadataOmitted).toBe(true);
    expect(manifest.counts.filesRetained).toBe(4);
    expect(manifest.counts.omittedByReason).toEqual({
      'secret-detector-match': 2,
      'not-utf8-or-binary': 1,
      'not-a-regular-file': 1,
    });
    expect(manifest.omittedSecretPathDigests).toHaveLength(2);

    // Output directory contains NO .git metadata, keeps all 4 non-secret UTF-8 files, omits secrets/binary/symlink.
    expect(fs.existsSync(path.join(outDir, '.git'))).toBe(false);
    expect(fs.readFileSync(path.join(outDir, 'src/main.ts'), 'utf8')).toBe('export const value = 123;\n');
    expect(fs.readFileSync(path.join(outDir, '.env.example'), 'utf8')).toBe('PORT=3000\nDEBUG=false\n');
    expect(fs.readFileSync(path.join(outDir, 'data/notes.unlisted'), 'utf8')).toBe('unlisted extension kept in full-reach\n');
    expect(fs.readFileSync(path.join(outDir, 'web/index.html'), 'utf8')).toContain('<script>');
    expect(fs.existsSync(path.join(outDir, 'config/aws.txt'))).toBe(false);
    expect(fs.existsSync(path.join(outDir, 'config/redis.conf'))).toBe(false);
    expect(fs.existsSync(path.join(outDir, 'assets/logo.bin'))).toBe(false);
    expect(fs.existsSync(path.join(outDir, 'link.ts'))).toBe(false);

    // Manifest leaks neither secret payloads nor raw secret paths.
    const rawManifest = fs.readFileSync(manifestPath, 'utf8');
    expect(rawManifest).not.toContain(FAKE_AWS_KEY);
    expect(rawManifest).not.toContain('aws.txt');
    expect(rawManifest).not.toContain('redis.conf');

    // Validate per-arm published results via --validate-published CLI.
    const protocolSha = 'b'.repeat(64);
    const tally = { sampled: 80, supported: 80, partly: 0, contradicted: 0, notFound: 0, derivedShown: 0 };
    const share = { awarded: 10, possible: 10 };
    const alone = { comprehension: share, depth: share, tasks: share, notStated: 0, words: 400 };
    const asking = { comprehension: share, depth: share, correct: 10, tokens: 1000, seconds: 50 };
    const scoreOne = (opponent: 'equal-reach' | 'full-reach') => {
      const scored = scoreBenchmarkV4({
        format: BENCHMARK_RECORD_FORMAT_V4,
        protocolSha256: protocolSha,
        subject: { repository: subjectRepo, commit: pinnedCommit },
        run: 'run-1',
        pass: 1,
        opponent,
        models: { polaris: [PROTOCOL_MODEL], opponent: [PROTOCOL_MODEL], mayAsk: [PROTOCOL_MODEL], sourceReader: [PROTOCOL_MODEL], others: [PROTOCOL_MODEL] },
        artifactAlone: { polaris: alone, opponent: alone },
        claims: { polaris: tally, opponent: tally },
        cost: { polarisTokens: 4000, opponentTokens: 2000 },
        reportedCost: { polarisSeconds: 100, opponentSeconds: 50, polarisOperatorMinutes: 0, opponentOperatorMinutes: 0 },
        withAsking: { polaris: asking, sourceReader: asking },
      }, protocolSha);
      if (!scored.ok) throw new Error(scored.refusals.join('; '));
      return scored.verdict;
    };

    const validPublished = path.join(scratch, 'published-valid.json');
    fs.writeFileSync(validPublished, JSON.stringify({
      format: PUBLISHED_BENCHMARK_RESULTS_FORMAT,
      protocolSha256: protocolSha,
      byArm: {
        'equal-reach': [{
          arm: EQUAL_REACH_ARM,
          subject: { repository: subjectRepo, commit: pinnedCommit },
          protocolSha256: protocolSha,
          run: 'run-1',
          verdict: scoreOne(EQUAL_REACH_ARM),
        }],
        'full-reach': [{
          arm: FULL_REACH_ARM,
          subject: { repository: subjectRepo, commit: pinnedCommit },
          protocolSha256: protocolSha,
          run: 'run-1',
          verdict: scoreOne(FULL_REACH_ARM),
          fullReachManifest: manifest,
        }],
      },
    }));
    const validRes = await run('node', [SCRIPT, '--validate-published', validPublished, '--corpus', sealedCorpusPath, '--protocol-sha256', protocolSha]);
    expect(validRes.status).toBe(0);
    expect(JSON.parse(validRes.stdout)).toEqual({ ok: true, arms: ['equal-reach', 'full-reach'] });

    const mixedPublished = path.join(scratch, 'published-mixed.json');
    fs.writeFileSync(mixedPublished, JSON.stringify({
      format: PUBLISHED_BENCHMARK_RESULTS_FORMAT,
      protocolSha256: protocolSha,
      byArm: {
        'full-reach': [{
          arm: EQUAL_REACH_ARM,
          subject: { repository: subjectRepo, commit: pinnedCommit },
          protocolSha256: protocolSha,
          run: 'run-1',
          verdict: scoreOne(EQUAL_REACH_ARM),
        }],
      },
    }));
    const mixedRes = await run('node', [SCRIPT, '--validate-published', mixedPublished, '--corpus', sealedCorpusPath, '--protocol-sha256', protocolSha]);
    expect(mixedRes.status).toBe(1);
    expect((JSON.parse(mixedRes.stdout) as { ok: boolean }).ok).toBe(false);

    // Running --validate-published WITHOUT --corpus must enforce the committed default corpus
    // and refuse a full-reach result for a non-corpus repository (exit 1).
    const nonCorpusSubject = { repository: 'https://github.com/example/not-in-default-corpus', commit: pinnedCommit };
    const nonCorpusVerdict = (() => {
      const scored = scoreBenchmarkV4({
        format: BENCHMARK_RECORD_FORMAT_V4,
        protocolSha256: protocolSha,
        subject: nonCorpusSubject,
        run: 'run-1',
        pass: 1,
        opponent: FULL_REACH_ARM,
        models: { polaris: [PROTOCOL_MODEL], opponent: [PROTOCOL_MODEL], mayAsk: [PROTOCOL_MODEL], sourceReader: [PROTOCOL_MODEL], others: [PROTOCOL_MODEL] },
        artifactAlone: { polaris: alone, opponent: alone },
        claims: { polaris: tally, opponent: tally },
        cost: { polarisTokens: 4000, opponentTokens: 2000 },
        reportedCost: { polarisSeconds: 100, opponentSeconds: 50, polarisOperatorMinutes: 0, opponentOperatorMinutes: 0 },
        withAsking: { polaris: asking, sourceReader: asking },
      }, protocolSha);
      if (!scored.ok) throw new Error(scored.refusals.join('; '));
      return scored.verdict;
    })();
    const nonCorpusPublished = path.join(scratch, 'published-non-corpus.json');
    fs.writeFileSync(nonCorpusPublished, JSON.stringify({
      format: PUBLISHED_BENCHMARK_RESULTS_FORMAT,
      protocolSha256: protocolSha,
      byArm: {
        'full-reach': [{
          arm: FULL_REACH_ARM,
          subject: nonCorpusSubject,
          protocolSha256: protocolSha,
          run: 'run-1',
          verdict: nonCorpusVerdict,
          fullReachManifest: {
            ...manifest,
            subject: { ...manifest.subject, repository: nonCorpusSubject.repository, commit: nonCorpusSubject.commit },
          },
        }],
      },
    }));
    const defaultCorpusRefused = await run('node', [SCRIPT, '--validate-published', nonCorpusPublished, '--protocol-sha256', protocolSha]);
    expect(defaultCorpusRefused.status).toBe(1);
    const defaultRefusalBody = JSON.parse(defaultCorpusRefused.stdout) as { ok: boolean; refusals: string[] };
    expect(defaultRefusalBody.ok).toBe(false);
    expect(defaultRefusalBody.refusals.some((r) => r.includes('not in the corpus'))).toBe(true);
  });

  it('refuses non-corpus, synthetic, pre-existing output, and pre-existing .building fail-closed without deleting user files', async () => {
    const nonCorpus = await run('node', [
      SCRIPT, '--clone', bareDir, '--subject', 'https://github.com/example/private-repo',
      '--commit', pinnedCommit, '--corpus', sealedCorpusPath, '--out', path.join(scratch, 'refused-1'),
    ]);
    expect(nonCorpus.status).toBe(2);
    expect(nonCorpus.stderr).toContain('not in the corpus');
    expect(fs.existsSync(path.join(scratch, 'refused-1'))).toBe(false);

    const synthetic = syntheticCorpus.entries.find((e) => e.visibility === 'synthetic')!;
    const syntheticRes = await run('node', [
      SCRIPT, '--clone', bareDir, '--subject', synthetic.repository,
      '--commit', synthetic.commit, '--corpus', sealedCorpusPath, '--out', path.join(scratch, 'refused-2'),
    ]);
    expect(syntheticRes.status).toBe(2);
    expect(syntheticRes.stderr).toContain('public corpus repositories only');
    expect(fs.existsSync(path.join(scratch, 'refused-2'))).toBe(false);

    const existingOut = path.join(scratch, 'existing-out');
    fs.mkdirSync(existingOut);
    fs.writeFileSync(path.join(existingOut, 'sentinel.txt'), 'preserve\n');
    const existingRes = await run('node', [
      SCRIPT, '--clone', bareDir, '--subject', subjectRepo,
      '--commit', pinnedCommit, '--corpus', sealedCorpusPath, '--out', existingOut,
    ]);
    expect(existingRes.status).toBe(2);
    expect(fs.readFileSync(path.join(existingOut, 'sentinel.txt'), 'utf8')).toBe('preserve\n');

    const preBuilding = path.join(scratch, '.guarded.building');
    fs.mkdirSync(preBuilding);
    fs.writeFileSync(path.join(preBuilding, 'sentinel.txt'), 'do-not-delete\n');
    const preBuildingRes = await run('node', [
      SCRIPT, '--clone', bareDir, '--subject', subjectRepo,
      '--commit', pinnedCommit, '--corpus', sealedCorpusPath, '--out', path.join(scratch, 'guarded'),
    ]);
    expect(preBuildingRes.status).toBe(2);
    expect(fs.readFileSync(path.join(preBuilding, 'sentinel.txt'), 'utf8')).toBe('do-not-delete\n');

    // Refuses --out inside a bare Git directory (--is-inside-git-dir).
    const insideBare = await run('node', [
      SCRIPT, '--clone', bareDir, '--subject', subjectRepo,
      '--commit', pinnedCommit, '--corpus', sealedCorpusPath, '--out', path.join(bareDir, 'nested-out'),
    ]);
    expect(insideBare.status).toBe(2);
    expect(insideBare.stderr).toContain('inside a Git repository');

    // Refuses symlink JSON input before reading it.
    const corpusSymlink = path.join(scratch, 'corpus-symlink.json');
    fs.symlinkSync(sealedCorpusPath, corpusSymlink);
    const symlinkRes = await run('node', [
      SCRIPT, '--clone', bareDir, '--subject', subjectRepo,
      '--commit', pinnedCommit, '--corpus', corpusSymlink, '--out', path.join(scratch, 'refused-symlink'),
    ]);
    expect(symlinkRes.status).toBe(2);
    expect(symlinkRes.stderr).toContain('regular file');
  });
});
