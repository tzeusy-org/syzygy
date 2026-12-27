import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { FOLIO_EDITION_VERSION, type PolarisFolioEditionInput } from '../core/edition.js';
import { runAuthorSession, summarizeTrackedFiles, validateModelName } from './author.js';
import { runBenchmark } from './benchmark.js';
import { acquireDirPublishLock, runCli, writeBundleDir } from './cli.js';
import { materializeReadOnlySnapshot, readPinnedSources, redactTargetUrl, resolveTargetRepository, validateGitRev } from './git-pin.js';
import { loadScreeningPolicy, REDACTED_LINE_MARKER, screenPinnedFile } from './screen.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const d = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(d);
  return d;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

const SYNTHETIC_ASSIGNMENT_SECRET = 'SuperSecretPassValue12345';
const SYNTHETIC_AWS_TOKEN = 'AKIAIOSFODNN7EXAMPLE';

function createTempGitSubject(): { readonly repoDir: string; readonly commit: string } {
  const repoDir = makeTempDir('polaris-repo-');
  const git = (args: string[]): string =>
    execFileSync('git', args, {
      cwd: repoDir,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Polaris Test',
        GIT_AUTHOR_EMAIL: 'test@example.invalid',
        GIT_COMMITTER_NAME: 'Polaris Test',
        GIT_COMMITTER_EMAIL: 'test@example.invalid',
      },
    }).trim();

  git(['init', '-b', 'main']);
  mkdirSync(join(repoDir, 'src'), { recursive: true });
  writeFileSync(
    join(repoDir, 'src/gate.py'),
    [
      'class Gate:',
      '    def __init__(self, cap: int):',
      '        self.cap = cap',
      '        self.running = 0',
      '',
      '    def can_start(self) -> bool:',
      '        return self.running < self.cap',
      '',
      '    def run(self, name: str) -> str:',
      '        if self.can_start():',
      '            self.running += 1',
      '            return f"ok:{name}"',
      '        return "wait"',
    ].join('\n'),
    'utf8',
  );
  // Span-redaction eligible file (credential-assignment on line 3; guard lines = 2..4; lines 1 and 6 stay clean)
  writeFileSync(
    join(repoDir, 'src/config.py'),
    [
      'DEFAULT_CAP = 4',
      '# sample credential line below',
      `password = "${SYNTHETIC_ASSIGNMENT_SECRET}"`,
      '# end credential block',
      '',
      'TIMEOUT_SEC = 30',
    ].join('\n'),
    'utf8',
  );
  // Whole-artifact withheld file (known-token-formats AWS key)
  writeFileSync(
    join(repoDir, 'src/leaked.py'),
    `AWS_KEY = "${SYNTHETIC_AWS_TOKEN}"\n`,
    'utf8',
  );

  git(['add', '.']);
  git(['commit', '-m', 'Initial fixture commit']);
  git(['tag', 'v0.1.0']);
  const commit = git(['rev-parse', 'HEAD']);
  return { repoDir, commit };
}

function makeEditionForCommit(commit: string): PolarisFolioEditionInput {
  return {
    version: FOLIO_EDITION_VERSION,
    subject: {
      name: 'fixture/gate',
      shortName: 'gate',
      tagline: 'Minimal capacity gate fixture.',
      commit,
      tag: 'v0.1.0',
      language: 'py',
      facts: [
        { label: 'Default cap', value: '4', ref: 'src/config.py:1' },
        { label: 'Timeout', value: '30s', ref: 'src/config.py:6' },
      ],
    },
    prelude: {
      example: {
        caption: 'Running through Gate',
        code: 'g = Gate(4)\ng.run("job")',
        ref: 'src/gate.py:9-13',
      },
      beats: [
        {
          tab: 'Flow',
          title: 'Gate checks capacity first',
          text: 'run() checks can_start() before incrementing running.',
          diagram: {
            kind: 'flow',
            caption: 'Gate path',
            nodes: [
              { id: 'run', label: 'run()', sub: 'L9' },
              { id: 'chk', label: 'can_start()', sub: 'L6-7' },
              { id: 'ok', label: 'ok:name', sub: 'L11-12', tone: 'ok' },
              { id: 'wait', label: 'wait', sub: 'L13', tone: 'warn' },
            ],
            edges: [
              { id: 'e1', from: 'run', to: 'chk', label: 'check' },
              { id: 'e2', from: 'chk', to: 'ok', label: 'True' },
              { id: 'e3', from: 'chk', to: 'wait', label: 'False', dashed: true },
            ],
          },
          activeNodes: ['run', 'chk'],
          activeEdges: ['e1'],
        },
      ],
    },
    groups: [
      { id: 'intro', label: 'Intro', start: 0 },
      { id: 'core', label: 'Core', start: 1 },
    ],
    scenes: [
      {
        key: 'gate',
        group: 'core',
        label: 'Gate decision',
        takeaway: 'can_start() decides ok vs wait.',
        location: 'Core · 1 of 1',
        title: 'Capacity check controls execution',
        anchor: { file: 'src/gate.py', lines: [9, 13], quote: 'if self.can_start():' },
        prose: ['`run` consults `can_start` before allowing execution.'],
        diagram: {
          kind: 'flow',
          caption: 'Capacity decision',
          nodes: [
            { id: 'a', label: 'run()' },
            { id: 'b', label: 'can_start()' },
            { id: 'c', label: 'ok' },
          ],
          edges: [
            { id: 'e1', from: 'a', to: 'b' },
            { id: 'e2', from: 'b', to: 'c' },
          ],
        },
        scenarios: [
          {
            id: 'under-cap',
            label: 'Under capacity',
            anchor: { file: 'src/gate.py', lines: [10, 12] },
            activeNodes: ['a', 'b', 'c'],
            activeEdges: ['e1', 'e2'],
            state: { running: '0 -> 1', cap: '4' },
            note: 'can_start() is True so run increments running and returns ok.',
            predicateTrace: {
              predicate: 'can_start',
              guardAnchor: { file: 'src/gate.py', lines: [6, 7] },
              actionAnchor: { file: 'src/gate.py', lines: [10, 12] },
            },
          },
        ],
      },
    ],
  };
}

function captureIo(): { readonly io: { stdout: (m: string) => void; stderr: (m: string) => void }; readonly out: string[]; readonly err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: {
      stdout: (m) => out.push(m),
      stderr: (m) => err.push(m),
    },
  };
}

describe('polaris CLI end-to-end integration (PFOL-REQ-003, PFOL-REQ-007, PFOL-REQ-008, PFOL-REQ-010)', () => {
  it('validates, builds offline bundle, span-redacts planted secrets, and leaves subject repo untouched', async () => {
    const { repoDir, commit } = createTempGitSubject();
    const workDir = makeTempDir('polaris-work-');
    const editionPath = join(workDir, 'edition.json');
    const outDir = join(workDir, 'dist');
    writeFileSync(editionPath, JSON.stringify(makeEditionForCommit(commit), null, 2), 'utf8');

    const valCap = captureIo();
    const valCode = await runCli(['validate', editionPath, '--repo', repoDir], valCap.io);
    expect(valCode, valCap.err.join('\n')).toBe(0);
    const valJson = JSON.parse(valCap.out.join('\n'));
    expect(valJson.ok).toBe(true);
    expect(valJson.redactedSpanFiles).toBe(1);

    const buildCap = captureIo();
    const buildCode = await runCli(['build', editionPath, '--repo', repoDir, '--out', outDir], buildCap.io);
    expect(buildCode, buildCap.err.join('\n')).toBe(0);

    expect(existsSync(join(outDir, 'index.html'))).toBe(true);
    expect(existsSync(join(outDir, 'polaris.css'))).toBe(true);
    expect(existsSync(join(outDir, 'polaris.js'))).toBe(true);
    expect(existsSync(join(outDir, 'edition.js'))).toBe(true);
    expect(existsSync(join(outDir, 'manifest.json'))).toBe(true);

    // SEC-5: Span-redacted secret MUST NOT appear anywhere in edition.js; redaction marker MUST appear.
    const editionJs = readFileSync(join(outDir, 'edition.js'), 'utf8');
    expect(editionJs).not.toContain(SYNTHETIC_ASSIGNMENT_SECRET);
    expect(editionJs).not.toContain(SYNTHETIC_AWS_TOKEN);
    expect(editionJs).toContain(REDACTED_LINE_MARKER);

    // SEC-4: Subject repository tree and HEAD must remain untouched.
    const status = execFileSync('git', ['status', '--porcelain'], { cwd: repoDir, encoding: 'utf8' }).trim();
    expect(status).toBe('');
    const headAfter = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoDir, encoding: 'utf8' }).trim();
    expect(headAfter).toBe(commit);
  });

  it('refuses citing a SEC-5 redacted line, whole-withheld secret file, and prose secrets without echoing secret text', async () => {
    const { repoDir, commit } = createTempGitSubject();
    const workDir = makeTempDir('polaris-sec5-');

    // Case A: cite redacted line 3 of src/config.py
    const badRedacted = makeEditionForCommit(commit);
    (badRedacted.subject.facts as { label: string; value: string; ref: string }[])[0]!.ref = 'src/config.py:3';
    const pA = join(workDir, 'redacted.json');
    writeFileSync(pA, JSON.stringify(badRedacted), 'utf8');
    const cA = captureIo();
    expect(await runCli(['validate', pA, '--repo', repoDir], cA.io)).toBe(1);
    expect(cA.err.join('\n')).toContain('redacted-line-citation');

    // Case B: cite whole-artifact withheld file src/leaked.py
    const badWithheld = makeEditionForCommit(commit);
    (badWithheld.subject.facts as { label: string; value: string; ref: string }[])[0]!.ref = 'src/leaked.py:1';
    const pB = join(workDir, 'withheld.json');
    writeFileSync(pB, JSON.stringify(badWithheld), 'utf8');
    const cB = captureIo();
    expect(await runCli(['validate', pB, '--repo', repoDir], cB.io)).toBe(1);
    expect(cB.err.join('\n')).toContain('source-missing');
    expect(cB.err.join('\n')).not.toContain(SYNTHETIC_AWS_TOKEN);

    // Case C: planted secret in authored prose
    const badProse = makeEditionForCommit(commit);
    (badProse.scenes[0]!.prose as string[])[0] = `Found key ${SYNTHETIC_AWS_TOKEN} in docs`;
    const pC = join(workDir, 'prose.json');
    writeFileSync(pC, JSON.stringify(badProse), 'utf8');
    const cC = captureIo();
    expect(await runCli(['validate', pC, '--repo', repoDir], cC.io)).toBe(1);
    expect(cC.err.join('\n')).toContain('secret-detected');
    expect(cC.err.join('\n')).not.toContain(SYNTHETIC_AWS_TOKEN);
  });

  it('recovers a stand-in author in 1 repair turn and stops cleanly on persistent defects without writing index.html', async () => {
    const { repoDir, commit } = createTempGitSubject();
    const workDir = makeTempDir('polaris-standin-');
    const standInOk = join(workDir, 'standin-ok');
    mkdirSync(standInOk, { recursive: true });

    const brokenAttempt = makeEditionForCommit(commit);
    (brokenAttempt.scenes[0]!.anchor as { lines: readonly [number, number] }).lines = [1, 999];
    const fixedAttempt = makeEditionForCommit(commit);

    writeFileSync(join(standInOk, 'attempt-1.json'), JSON.stringify(brokenAttempt), 'utf8');
    writeFileSync(join(standInOk, 'repair.json'), JSON.stringify(fixedAttempt), 'utf8');

    const outOk = join(workDir, 'out-ok');
    const capOk = captureIo();
    const codeOk = await runCli([repoDir, '--stand-in', standInOk, '--out', outOk], capOk.io);
    expect(codeOk, capOk.err.join('\n')).toBe(0);
    const resOk = JSON.parse(capOk.out.join('\n'));
    expect(resOk.attempts).toBe(2);
    expect(existsSync(join(outOk, 'index.html'))).toBe(true);
    const manifest = JSON.parse(readFileSync(join(outOk, 'manifest.json'), 'utf8'));
    expect(manifest.disclosure.authorReadUnscreenedTrackedFiles).toBe(false);
    expect(manifest.disclosure.provider).toBe('stand-in');
    expect(typeof manifest.disclosure.policyId).toBe('string');
    expect(manifest.disclosure.policySha256).toMatch(/^[0-9a-f]{64}$/u);

    // Persistent defect: both attempt-1 and repair fail -> exit 1 and NO index.html written
    const standInFail = join(workDir, 'standin-fail');
    mkdirSync(standInFail, { recursive: true });
    writeFileSync(join(standInFail, 'attempt-1.json'), JSON.stringify(brokenAttempt), 'utf8');
    writeFileSync(join(standInFail, 'repair.json'), JSON.stringify(brokenAttempt), 'utf8');
    const outFail = join(workDir, 'out-fail');
    const capFail = captureIo();
    const codeFail = await runCli([repoDir, '--stand-in', standInFail, '--out', outFail], capFail.io);
    expect(codeFail).toBe(1);
    expect(existsSync(join(outFail, 'index.html'))).toBe(false);
    const errFail = JSON.parse(capFail.err.join('\n'));
    expect(errFail.attempts).toBe(2);
    expect(errFail.diagnostics.some((d: { code: string }) => d.code === 'anchor-out-of-bounds')).toBe(true);
  });

  it('refuses --serve --host 0.0.0.0 fail-closed, passes verify-branches --synthetic, and passes benchmark', async () => {
    const { repoDir } = createTempGitSubject();
    const serveCap = captureIo();
    expect(await runCli([repoDir, '--serve', '--host', '0.0.0.0'], serveCap.io)).toBe(1);
    expect(serveCap.err.join('\n')).toContain('SEC-1');

    const branchCap = captureIo();
    expect(await runCli(['verify-branches', '--synthetic'], branchCap.io)).toBe(0);
    const branchRes = JSON.parse(branchCap.out.join('\n'));
    expect(branchRes.ok).toBe(true);

    const benchCap = captureIo();
    expect(await runCli(['benchmark'], benchCap.io)).toBe(0);
    expect(benchCap.out.join('\n')).toContain('Overall verdict:** PASS');
    expect(benchCap.out.join('\n')).toContain('5/5');
  });

  it('enforces SEC-5 fail-closed policy loading, non-eligible class withholding, SEC-3 git rev guard, SEC-4 outDir guard, and non-destructive writes (F3, F4, F5, F6, N3)', async () => {
    const { repoDir, commit } = createTempGitSubject();
    const workDir = makeTempDir('polaris-harden-');

    // F3: Malformed policy JSON `{}` must fail closed instead of falling back
    const badPolicyPath = join(workDir, 'bad-policy.json');
    writeFileSync(badPolicyPath, '{}', 'utf8');
    expect(() => loadScreeningPolicy(badPolicyPath)).toThrow(/SEC-5 fail-closed/u);

    // F3: Non-eligible classes (governance-text SECURITY.md, indeterminate settings.yaml) must be withheld WHOLE on credential-assignment match
    const realPolicy = loadScreeningPolicy();
    const credBody = new TextEncoder().encode(`password = "${SYNTHETIC_ASSIGNMENT_SECRET}"\n`);
    expect(screenPinnedFile('SECURITY.md', credBody, realPolicy).outcome).toBe('withheld');
    expect(screenPinnedFile('config/settings.yaml', credBody, realPolicy).outcome).toBe('withheld');
    expect(screenPinnedFile('src/config.py', credBody, realPolicy).outcome).toBe('redacted-span');

    // F4 & F10: git fetch option injection refused, while valid hyphenated tags/branches succeed
    expect(() => validateGitRev('--upload-pack=echo')).toThrow(/Invalid or unsafe git revision/u);
    expect(validateGitRev('v1.0.0-rc.1')).toBe('v1.0.0-rc.1');
    expect(validateGitRev('feature-branch')).toBe('feature-branch');
    expect(validateGitRev('fixture-v1')).toBe('fixture-v1');
    const injCap = captureIo();
    expect(await runCli([repoDir, '--commit=--upload-pack=echo'], injCap.io)).toBe(1);
    expect(injCap.err.join('\n')).toContain('Invalid or unsafe git revision');

    // F5: stand-in attempt 1 containing a secret aborts immediately (attempts === 1) with D11 disclosure
    const standInSec = join(workDir, 'standin-sec');
    mkdirSync(standInSec, { recursive: true });
    const secretEd = makeEditionForCommit(commit);
    (secretEd.scenes[0]!.prose as string[])[0] = `Leaked ${SYNTHETIC_AWS_TOKEN}`;
    writeFileSync(join(standInSec, 'attempt-1.json'), JSON.stringify(secretEd), 'utf8');
    writeFileSync(join(standInSec, 'repair.json'), JSON.stringify(makeEditionForCommit(commit)), 'utf8');
    const secCap = captureIo();
    expect(await runCli([repoDir, '--stand-in', standInSec, '--out', join(workDir, 'out-sec')], secCap.io)).toBe(1);
    const secErr = JSON.parse(secCap.err.join('\n'));
    expect(secErr.attempts).toBe(1);
    expect(secErr.disclosure.authorReadUnscreenedTrackedFiles).toBe(false);
    expect(secErr.disclosure.provider).toBe('stand-in');
    expect(secCap.err.join('\n')).not.toContain(SYNTHETIC_AWS_TOKEN);

    // F6 & F11: --out inside local target repository (even via subdir target or symlinked path) must be refused (SEC-4)
    const edPath = join(workDir, 'ok.json');
    writeFileSync(edPath, JSON.stringify(makeEditionForCommit(commit)), 'utf8');
    const inRepoCap = captureIo();
    expect(await runCli(['build', edPath, '--repo', repoDir, '--out', join(repoDir, '.polaris-out')], inRepoCap.io)).toBe(1);
    expect(inRepoCap.err.join('\n')).toContain('SEC-4 refusal');

    // F11: targeting a subdirectory of repoDir still refuses writing into repoDir root
    const subRepoCap = captureIo();
    expect(await runCli(['build', edPath, '--repo', join(repoDir, 'src'), '--out', join(repoDir, 'out-from-sub')], subRepoCap.io)).toBe(1);
    expect(subRepoCap.err.join('\n')).toContain('SEC-4 refusal');

    // F11 & F13: symlink (existing OR dangling) pointing into repoDir cannot bypass SEC-4 refusal
    const symToRepo = join(workDir, 'repo-symlink');
    symlinkSync(repoDir, symToRepo);
    const symCap = captureIo();
    expect(await runCli(['build', edPath, '--repo', repoDir, '--out', join(symToRepo, 'escaped-out')], symCap.io)).toBe(1);
    expect(symCap.err.join('\n')).toContain('SEC-4 refusal');

    const danglingSaveLink = join(workDir, 'dangling-save.json');
    symlinkSync(join(repoDir, 'injected-edition.json'), danglingSaveLink);
    const danglingCap = captureIo();
    expect(
      await runCli([repoDir, '--edition', edPath, '--out', join(workDir, 'safe-out-dangling'), '--save-edition', danglingSaveLink], danglingCap.io),
    ).toBe(1);
    expect(danglingCap.err.join('\n')).toContain('SEC-4 refusal');
    expect(existsSync(join(repoDir, 'injected-edition.json'))).toBe(false);

    // F13 (POSIX top-down): relative ../ symlink reached through a symlinked ancestor dir cannot bypass SEC-4
    const siblingSub = join(repoDir, '..', 'polaris-sibling-sub-' + process.pid);
    mkdirSync(siblingSub, { recursive: true });
    tempDirs.push(siblingSub);
    const relRepoName = repoDir.split('/').pop()!;
    symlinkSync(`../${relRepoName}/nested-injected.json`, join(siblingSub, 'rel-dangling'));
    symlinkSync(`../${relRepoName}`, join(siblingSub, 'rel-dirlink'));
    const aliasDir = join(workDir, 'alias-to-sub');
    symlinkSync(siblingSub, aliasDir);

    const nestedDanglingCap = captureIo();
    expect(
      await runCli([repoDir, '--edition', edPath, '--out', join(workDir, 'safe-out-2'), '--save-edition', join(aliasDir, 'rel-dangling')], nestedDanglingCap.io),
    ).toBe(1);
    expect(nestedDanglingCap.err.join('\n')).toContain('SEC-4 refusal');
    expect(existsSync(join(repoDir, 'nested-injected.json'))).toBe(false);

    const nestedDirCap = captureIo();
    expect(
      await runCli(['build', edPath, '--repo', repoDir, '--out', join(aliasDir, 'rel-dirlink', 'pwned')], nestedDirCap.io),
    ).toBe(1);
    expect(nestedDirCap.err.join('\n')).toContain('SEC-4 refusal');
    expect(existsSync(join(repoDir, 'pwned'))).toBe(false);

    // N1: malformed JSON containing secret token must NOT echo the token in SyntaxError output (CLI & policy loader)
    const malformedPath = join(workDir, 'malformed.json');
    writeFileSync(malformedPath, SYNTHETIC_AWS_TOKEN, 'utf8');
    const malCap = captureIo();
    expect(await runCli(['validate', malformedPath, '--repo', repoDir], malCap.io)).toBe(1);
    expect(malCap.err.join('\n')).not.toContain(SYNTHETIC_AWS_TOKEN);
    expect(() => loadScreeningPolicy(malformedPath)).toThrow(/invalid JSON syntax/u);
    try {
      loadScreeningPolicy(malformedPath);
    } catch (e) {
      expect(String(e)).not.toContain(SYNTHETIC_AWS_TOKEN);
    }

    const sharedOut = join(workDir, 'shared-out');
    mkdirSync(sharedOut, { recursive: true });
    writeFileSync(join(sharedOut, 'keep-me.txt'), 'untouched', 'utf8');
    const keepCap = captureIo();
    expect(await runCli(['build', edPath, '--repo', repoDir, '--out', sharedOut], keepCap.io)).toBe(0);
    expect(readFileSync(join(sharedOut, 'keep-me.txt'), 'utf8')).toBe('untouched');

    // N3: Unknown flags and invalid ports fail closed
    const typoCap = captureIo();
    expect(await runCli(['--typo-flag', repoDir], typoCap.io)).toBe(2);
    const portCap = captureIo();
    expect(await runCli([repoDir, '--serve', '--port', 'not-a-port'], portCap.io)).toBe(1);

    // Usability & safety: `polaris serve` enforces SEC-1 host guard, `--model`/`--timeout` validate fail-closed,
    // and `summarizeTrackedFiles()` surfaces source modules on large monorepos instead of 80 alphabetical dotfiles.
    const serveSubCap = captureIo();
    expect(await runCli(['serve', workDir, '--host', '0.0.0.0'], serveSubCap.io)).toBe(1);
    expect(serveSubCap.err.join('\n')).toContain('SEC-1');
    const serveMissingArg = captureIo();
    expect(await runCli(['serve'], serveMissingArg.io)).toBe(2);

    expect(() => validateModelName('--bad')).toThrow(/Invalid --model/u);
    expect(() => validateModelName('sonnet 4')).toThrow(/Invalid --model/u);
    expect(() => validateModelName('claude-sonnet-4-6')).not.toThrow();

    const badModelCap = captureIo();
    expect(await runCli([repoDir, '--model=--evil'], badModelCap.io)).toBe(1);
    expect(badModelCap.err.join('\n')).toContain('Invalid --model');
    const badTimeoutCap = captureIo();
    expect(await runCli([repoDir, '--timeout', '3'], badTimeoutCap.io)).toBe(1);
    expect(badTimeoutCap.err.join('\n')).toContain('Invalid --timeout');

    const manyFiles: string[] = [];
    for (let i = 0; i < 120; i++) {
      manyFiles.push(`.agents/doc-${String(i).padStart(3, '0')}.md`);
    }
    manyFiles.push('package.json', 'packages/core/src/engine.ts', 'apps/cli/src/main.ts', 'scripts/run.py');
    const summary = summarizeTrackedFiles(manyFiles, 20);
    expect(summary.dirSummary).toContain('.agents/ (120)');
    expect(summary.sampleFiles).toContain('package.json');
    expect(summary.sampleFiles).toContain('packages/core/src/engine.ts');
    expect(summary.sampleFiles).toContain('apps/cli/src/main.ts');
    expect(summary.sampleFiles).toContain('scripts/run.py');
  });

  it('enforces ASR R1 hardening: SEC-5 indeterminate exclusion, screened live snapshot, commit binding, file:// SEC-4, promisor isolation, and CLI guards', async () => {
    const { repoDir, commit } = createTempGitSubject();
    const workDir = makeTempDir('polaris-asr-r1-');
    const policy = loadScreeningPolicy();

    // 1. Clean indeterminate files MUST fail closed (SEC-5 unclassifiable-excluded); 0-byte admitted file has lineCount === 0
    const cleanYaml = new TextEncoder().encode('host: localhost\nport: 8080\n');
    const indet = screenPinnedFile('config/settings.yaml', cleanYaml, policy);
    expect(indet.outcome).toBe('withheld');
    if (indet.outcome === 'withheld') expect(indet.reason).toBe('unclassifiable-excluded');

    const emptyPy = screenPinnedFile('src/empty.py', new Uint8Array(), policy);
    expect(emptyPy.outcome).toBe('clean');
    if (emptyPy.outcome === 'clean') expect(emptyPy.file.lineCount).toBe(0);

    // 2. Commit & tag mismatch refused fail-closed by validate and build
    const wrongCommitPath = join(workDir, 'wrong-commit.json');
    writeFileSync(wrongCommitPath, JSON.stringify(makeEditionForCommit('a'.repeat(40))), 'utf8');
    const misCap = captureIo();
    expect(await runCli(['validate', wrongCommitPath, '--repo', repoDir], misCap.io)).toBe(1);
    expect(misCap.err.join('\n')).toContain('commit-mismatch');

    // 3. CLI flag hygiene: --v and --policy rejected (exit 2), verify-branches --repo . rejected (exit 2),
    //    missing edition distinguishes ENOENT from JSON syntax error, --save-edition collision refused + nested dir supported
    const badVCap = captureIo();
    expect(await runCli(['--v'], badVCap.io)).toBe(2);
    const badPolicyFlag = captureIo();
    expect(await runCli(['benchmark', '--policy', '/tmp/p.json'], badPolicyFlag.io)).toBe(2);
    const badVerify = captureIo();
    expect(await runCli(['verify-branches', '--repo', repoDir], badVerify.io)).toBe(2);
    const missingEd = captureIo();
    expect(await runCli(['build', join(workDir, 'does-not-exist.json'), '--repo', repoDir, '--out', join(workDir, 'o')], missingEd.io)).toBe(1);
    expect(missingEd.err.join('\n')).toContain('not found');
    expect(missingEd.err.join('\n')).not.toContain('invalid JSON syntax');

    const okEdPath = join(workDir, 'ok.json');
    writeFileSync(okEdPath, JSON.stringify(makeEditionForCommit(commit)), 'utf8');
    const outSave = join(workDir, 'out-save');
    const collideCap = captureIo();
    expect(
      await runCli([repoDir, '--edition', okEdPath, '--out', outSave, '--save-edition', join(outSave, 'edition.js')], collideCap.io),
    ).toBe(1);
    expect(collideCap.err.join('\n')).toContain('collides');

    const nestedSaved = join(workDir, 'nested', 'dir', 'saved-edition.json');
    const saveCap = captureIo();
    expect(
      await runCli([repoDir, '--edition', okEdPath, '--out', outSave, '--save-edition', nestedSaved], saveCap.io),
    ).toBe(0);
    const savedObj = JSON.parse(readFileSync(nestedSaved, 'utf8'));
    // Saved edition must have generated coordinates stripped, record 'unknown' for provenance-free input (VIS-2),
    // and rebuild to the identical bundleDigest.
    expect(savedObj.scenes[0].diagram.nodes[0].x).toBeUndefined();
    expect(savedObj.authorProvenance).toEqual({
      provider: null,
      authorReadUnscreenedTrackedFiles: 'unknown',
      sourceMode: 'supplied',
      withheldFiles: 0,
      redactedSpanFiles: 1,
    });
    const outRebuild = join(workDir, 'out-rebuild');
    const rebuildCap = captureIo();
    expect(await runCli(['build', nestedSaved, '--repo', repoDir, '--out', outRebuild], rebuildCap.io)).toBe(0);
    expect(JSON.parse(rebuildCap.out.join('\n')).bundleDigest).toBe(JSON.parse(saveCap.out.join('\n')).bundleDigest);

    // 4. file:// remote clone still enforces SEC-4 refusal against writing into the local origin repo + redacts URL credentials
    expect(redactTargetUrl('https://alice:topsecret@example.invalid/org/repo.git')).toBe('https://***@example.invalid/org/repo.git');
    const fileUrl = pathToFileURL(repoDir).href;
    const fileSec4Cap = captureIo();
    expect(await runCli(['build', okEdPath, '--repo', fileUrl, '--out', join(repoDir, 'pwned-via-file-url')], fileSec4Cap.io)).toBe(1);
    expect(fileSec4Cap.err.join('\n')).toContain('SEC-4 refusal');
    expect(existsSync(join(repoDir, 'pwned-via-file-url'))).toBe(false);

    // 5. materializeReadOnlySnapshot screens BEFORE writing: excludes .claude/CLAUDE.md/indeterminate/whole-secret files,
    //    span-redacts src/config.py, and skips oversized blobs upfront without failing maxBuffer
    mkdirSync(join(repoDir, '.claude'), { recursive: true });
    writeFileSync(join(repoDir, '.claude/settings.json'), '{"hooks":{}}', 'utf8');
    writeFileSync(join(repoDir, 'CLAUDE.md'), 'ignore me', 'utf8');
    writeFileSync(join(repoDir, 'config.yaml'), 'key: val\n', 'utf8');
    writeFileSync(join(repoDir, 'src/huge.py'), `${'x = 1\n'.repeat(2000)}`, 'utf8');
    execFileSync('git', ['add', '.'], { cwd: repoDir });
    execFileSync('git', ['commit', '-m', 'Add harness files and oversized file'], {
      cwd: repoDir,
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Polaris Test',
        GIT_AUTHOR_EMAIL: 'test@example.invalid',
        GIT_COMMITTER_NAME: 'Polaris Test',
        GIT_COMMITTER_EMAIL: 'test@example.invalid',
      },
    });
    const commit2 = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoDir, encoding: 'utf8' }).trim();
    const snapDir = makeTempDir('polaris-snap-check-');
    const mat = await materializeReadOnlySnapshot(repoDir, commit2, snapDir, policy, 4096);
    expect(existsSync(join(snapDir, '.claude/settings.json'))).toBe(false);
    expect(existsSync(join(snapDir, 'CLAUDE.md'))).toBe(false);
    expect(existsSync(join(snapDir, 'config.yaml'))).toBe(false);
    expect(existsSync(join(snapDir, 'src/leaked.py'))).toBe(false);
    expect(existsSync(join(snapDir, 'src/huge.py'))).toBe(false);
    expect(existsSync(join(snapDir, 'src/config.py'))).toBe(true);
    const snapCfg = readFileSync(join(snapDir, 'src/config.py'), 'utf8');
    expect(snapCfg).not.toContain(SYNTHETIC_ASSIGNMENT_SECRET);
    expect(snapCfg).toContain(REDACTED_LINE_MARKER);
    expect(mat.withheldFiles.some((w) => w.path === 'src/huge.py' && w.reason === 'over-size-limit')).toBe(true);
    expect(mat.withheldFiles.some((w) => w.path === 'src/leaked.py' && w.reason === 'secret-matched')).toBe(true);
    expect(mat.redactedSpanFiles).toContain('src/config.py');

    // 6. Mode 3 mock claudeBin: secret in stderr is withheld (SEC-5) and crash still returns structured disclosure;
    //    missing claudeBin returns actionable diagnostic; valid mock succeeds with authorReadUnscreenedTrackedFiles: false
    const crashBin = join(workDir, 'mock-claude-crash.mjs');
    writeFileSync(
      crashBin,
      `#!/usr/bin/env node\nprocess.stderr.write("fatal leak ${SYNTHETIC_AWS_TOKEN}\\n");\nprocess.exit(1);\n`,
      'utf8',
    );
    chmodSync(crashBin, 0o755);
    const crashRes = await runAuthorSession({
      repoDir,
      repoName: 'gate',
      commit: commit2,
      policy,
      claudeBin: crashBin,
      timeoutMs: 10_000,
    });
    expect(crashRes.ok).toBe(false);
    if (!crashRes.ok) {
      expect(crashRes.attempts).toBe(1);
      expect(crashRes.disclosure.provider).toBe('claude');
      expect(crashRes.disclosure.authorReadUnscreenedTrackedFiles).toBe(false);
      expect(JSON.stringify(crashRes.diagnostics)).not.toContain(SYNTHETIC_AWS_TOKEN);
      expect(JSON.stringify(crashRes.diagnostics)).toContain('[output withheld by SEC-5]');
    }

    const enoentRes = await runAuthorSession({
      repoDir,
      repoName: 'gate',
      commit: commit2,
      policy,
      claudeBin: join(workDir, 'nonexistent-claude-bin'),
      timeoutMs: 10_000,
    });
    expect(enoentRes.ok).toBe(false);
    if (!enoentRes.ok) {
      expect(enoentRes.diagnostics[0]?.message).toContain('--edition');
      // W2: launch failure must NOT falsely claim the author CLI read screened files
      expect(enoentRes.disclosure.statement).toContain('failed to launch');
      expect(enoentRes.disclosure.statement).not.toContain('read only SEC-5 screened');
    }

    // 7. Partial-clone promisor trap: local read with missing blob + hostile uploadpack MUST NOT execute uploadpack
    const trapMarker = join(workDir, 'promisor-executed');
    const partialDir = makeTempDir('polaris-partial-');
    execFileSync('git', ['config', 'uploadpack.allowfilter', 'true'], { cwd: repoDir });
    execFileSync(
      'git',
      ['clone', '--filter=blob:none', '--no-checkout', pathToFileURL(repoDir).href, partialDir],
      { cwd: workDir },
    );
    execFileSync('git', ['config', 'remote.origin.uploadpack', `touch ${trapMarker}`], { cwd: partialDir });
    await expect(readPinnedSources(partialDir, commit2, policy, { onlyPaths: ['src/gate.py'] })).rejects.toThrow(/missing|failed/u);
    expect(existsSync(trapMarker)).toBe(false);

    // 8. Empty benchmark corpus MUST fail closed (passed: false) and emit null for unmeasured browser metrics (VIS-2)
    const emptyBench = await runBenchmark([], policy);
    expect(emptyBench.passed).toBe(false);
    expect(emptyBench.totals.browserOverlaps).toBeNull();
    expect(emptyBench.totals.browserClips).toBeNull();
    expect(emptyBench.totals.browserErrors).toBeNull();
  });

  it('enforces ASR R2 hardening: stand-in/live digest reproducibility, bundle rollback, verify-branches exit 3, benchmark null/ENOENT, and SIGTERM cleanup', async () => {
    const { repoDir, commit } = createTempGitSubject();
    const workDir = makeTempDir('polaris-asr-r2-');
    const policy = loadScreeningPolicy();

    // 1. Stand-in --save-edition -> build produces bit-for-bit identical bundleDigest & manifest (Codex E5)
    const standInDir = join(workDir, 'standin-repro');
    mkdirSync(standInDir, { recursive: true });
    writeFileSync(join(standInDir, 'attempt-1.json'), JSON.stringify(makeEditionForCommit(commit)), 'utf8');
    const savedStandIn = join(workDir, 'saved-standin.json');
    const outStandIn = join(workDir, 'out-standin');
    const capSi = captureIo();
    expect(await runCli([repoDir, '--stand-in', standInDir, '--out', outStandIn, '--save-edition', savedStandIn], capSi.io)).toBe(0);
    const siDigest = JSON.parse(capSi.out.join('\n')).bundleDigest;
    const outSiRebuild = join(workDir, 'out-standin-rebuild');
    const capSiRebuild = captureIo();
    expect(await runCli(['build', savedStandIn, '--repo', repoDir, '--out', outSiRebuild], capSiRebuild.io)).toBe(0);
    expect(JSON.parse(capSiRebuild.out.join('\n')).bundleDigest).toBe(siDigest);
    const siOrigManifest = JSON.parse(readFileSync(join(outStandIn, 'manifest.json'), 'utf8'));
    const siRebuiltManifest = JSON.parse(readFileSync(join(outSiRebuild, 'manifest.json'), 'utf8'));
    expect(siRebuiltManifest.disclosure).toEqual(siOrigManifest.disclosure);
    expect(siRebuiltManifest.files).toEqual(siOrigManifest.files);

    // 1b. Live mock-claude authoring with --save-edition -> build preserves repository-wide withheldFiles and identical digest (Codex E5)
    const liveBin = join(workDir, 'mock-claude-ok.mjs');
    const liveEditionJson = JSON.stringify(makeEditionForCommit(commit));
    writeFileSync(
      liveBin,
      `#!/usr/bin/env node\nprocess.stdout.write(${JSON.stringify(liveEditionJson)});\n`,
      'utf8',
    );
    chmodSync(liveBin, 0o755);
    const liveSess = await runAuthorSession({
      repoDir,
      repoName: 'gate',
      commit,
      tag: 'v0.1.0',
      tags: ['v0.1.0'],
      policy,
      claudeBin: liveBin,
      timeoutMs: 10_000,
    });
    expect(liveSess.ok).toBe(true);
    if (liveSess.ok) {
      // Repository has src/leaked.py withheld whole and src/config.py span-redacted
      expect(liveSess.disclosure.withheldFiles).toBe(1);
      expect(liveSess.disclosure.redactedSpanFiles).toBe(1);
      expect(liveSess.sourceMode).toBe('live-screened');
      const savedLivePath = join(workDir, 'saved-live.json');
      const { sources: _s, disclosure: _d, ...liveNoSources } = liveSess.bundle.edition;
      writeFileSync(
        savedLivePath,
        JSON.stringify({
          ...liveNoSources,
          authorProvenance: {
            provider: liveSess.disclosure.provider,
            authorReadUnscreenedTrackedFiles: liveSess.disclosure.authorReadUnscreenedTrackedFiles,
            sourceMode: liveSess.sourceMode,
            withheldFiles: liveSess.disclosure.withheldFiles,
            redactedSpanFiles: liveSess.disclosure.redactedSpanFiles,
          },
        }),
        'utf8',
      );
      const outLiveRebuild = join(workDir, 'out-live-rebuild');
      const liveRebuildCap = captureIo();
      expect(await runCli(['build', savedLivePath, '--repo', repoDir, '--out', outLiveRebuild], liveRebuildCap.io)).toBe(0);
      expect(JSON.parse(liveRebuildCap.out.join('\n')).bundleDigest).toBe(liveSess.bundle.manifest.bundleDigest);
      const rebuiltManifest = JSON.parse(readFileSync(join(outLiveRebuild, 'manifest.json'), 'utf8'));
      expect(rebuiltManifest.disclosure.withheldFiles).toBe(1);
      expect(rebuiltManifest.disclosure.redactedSpanFiles).toBe(1);
    }

    // 2. Branch verification runs during build (manifest records pass; proven conflation fails with branch-verification-failed)
    //    and `verify-branches` exits 0 (pass), 1 (fail), 3 (unknown) (Claude E3).
    const manifestSi = JSON.parse(readFileSync(join(outStandIn, 'manifest.json'), 'utf8'));
    expect(manifestSi.disclosure.branchVerification).toMatchObject({ status: 'pass', tracesVerified: 1 });

    const unknownEd = makeEditionForCommit(commit);
    delete (unknownEd.scenes[0]!.scenarios![0] as { predicateTrace?: unknown }).predicateTrace;
    const unknownPath = join(workDir, 'unknown-ed.json');
    writeFileSync(unknownPath, JSON.stringify(unknownEd), 'utf8');
    const unkVerifyCap = captureIo();
    expect(await runCli(['verify-branches', unknownPath, '--repo', repoDir], unkVerifyCap.io)).toBe(3);

    const conflatedEd = makeEditionForCommit(commit);
    (conflatedEd.scenes[0]!.scenarios![0] as { predicateTrace?: unknown }).predicateTrace = {
      predicate: 'nonexistent_gate_fn',
      guardAnchor: { file: 'src/gate.py', lines: [6, 7] },
      actionAnchor: { file: 'src/gate.py', lines: [10, 12] },
    };
    const conflatedPath = join(workDir, 'conflated-ed.json');
    writeFileSync(conflatedPath, JSON.stringify(conflatedEd), 'utf8');
    const confBuildCap = captureIo();
    expect(await runCli(['build', conflatedPath, '--repo', repoDir, '--out', join(workDir, 'out-conf')], confBuildCap.io)).toBe(1);
    expect(confBuildCap.err.join('\n')).toContain('branch-verification-failed');
    expect(existsSync(join(workDir, 'out-conf', 'index.html'))).toBe(false);

    // 3. writeBundleDir rolls back cleanly on mid-publish rename failure (fresh dir -> 0 files; existing dir -> prior gen intact) (Codex M1)
    const gen1 = {
      'index.html': 'gen1-html',
      'polaris.css': 'gen1-css',
      'polaris.js': 'gen1-js',
      'edition.js': 'gen1-ed',
      'manifest.json': 'gen1-man',
    };
    const gen2 = {
      'index.html': 'gen2-html',
      'polaris.css': 'gen2-css',
      'polaris.js': 'gen2-js',
      'edition.js': 'gen2-ed',
      'manifest.json': 'gen2-man',
    };
    const freshFailDir = join(workDir, 'fresh-fail');
    let renameCalls = 0;
    expect(() =>
      writeBundleDir(freshFailDir, gen2, {
        renameSync: (from, to) => {
          renameCalls += 1;
          if (renameCalls === 3) throw new Error('Simulated EIO on 3rd rename');
          renameSync(from, to);
        },
      }),
    ).toThrow(/Simulated EIO/u);
    expect(readdirSync(freshFailDir)).toEqual([]);

    const upgradeFailDir = join(workDir, 'upgrade-fail');
    writeBundleDir(upgradeFailDir, gen1);
    writeFileSync(join(upgradeFailDir, 'keep-me.txt'), 'sibling', 'utf8');
    let upgradeDestRenames = 0;
    expect(() =>
      writeBundleDir(upgradeFailDir, gen2, {
        renameSync: (from, to) => {
          if (String(from).includes('.polaris-tmp-')) {
            upgradeDestRenames += 1;
            if (upgradeDestRenames === 3) throw new Error('Simulated EIO on upgrade 3rd rename');
          }
          renameSync(from, to);
        },
      }),
    ).toThrow(/Simulated EIO/u);
    for (const [k, v] of Object.entries(gen1)) {
      expect(readFileSync(join(upgradeFailDir, k), 'utf8')).toBe(v);
    }
    expect(readFileSync(join(upgradeFailDir, 'keep-me.txt'), 'utf8')).toBe('sibling');

    // 4. Benchmark: missing edition distinguishes ENOENT from JSON syntax (Codex D3), browser metrics are null when disabled (Codex W3),
    //    and unsafe spec.id characters are sanitized safely (Gemini R2-3)
    await expect(
      runBenchmark(
        [{ id: 'missing-sub', label: 'missing', repoPath: repoDir, editionPath: join(workDir, 'nope.json') }],
        policy,
      ),
    ).rejects.toThrow(/not found/u);

    const benchNoBrowser = await runBenchmark(
      [{ id: '../../weird/id', label: 'fixture/gate', repoPath: repoDir, editionPath: savedStandIn }],
      policy,
      { browser: false },
    );
    expect(benchNoBrowser.passed).toBe(true);
    expect(benchNoBrowser.totals.browserOverlaps).toBeNull();
    expect(benchNoBrowser.totals.browserClips).toBeNull();
    expect(benchNoBrowser.totals.browserErrors).toBeNull();
    expect(benchNoBrowser.subjects[0]?.commitProvenance).toBe('git-resolved');

    // 5. Real SIGTERM interruption during live authoring against file:// remote clone cleans BOTH polaris-snap-* AND polaris-clone-* (Codex M3, Claude M7)
    const distCli = resolve(process.cwd(), 'packages/polaris-folio/dist/cli/cli.js');
    if (existsSync(distCli)) {
      const sigTmp = makeTempDir('polaris-sigtmp-');
      const binDir = join(workDir, 'fake-bin');
      mkdirSync(binDir, { recursive: true });
      const readyFile = join(workDir, 'mock-claude-ready');
      const mockClaude = join(binDir, 'claude');
      writeFileSync(
        mockClaude,
        `#!/bin/sh\nprintf ready > ${JSON.stringify(readyFile)}\nexec sleep 30\n`,
        'utf8',
      );
      chmodSync(mockClaude, 0o755);

      const child = spawn(
        process.execPath,
        [distCli, pathToFileURL(repoDir).href, '--out', join(workDir, 'sig-out')],
        {
          stdio: ['ignore', 'pipe', 'pipe'],
          env: {
            ...process.env,
            TMPDIR: sigTmp,
            PATH: `${binDir}:${process.env['PATH'] ?? ''}`,
          },
        },
      );

      // Wait until mock claude is actively running inside the materialized snapshot.
      const waitDeadline = Date.now() + 10_000;
      while (!existsSync(readyFile) && Date.now() < waitDeadline) {
        await new Promise((r) => setTimeout(r, 50));
      }
      expect(existsSync(readyFile)).toBe(true);
      child.kill('SIGTERM');

      const exitCode = await new Promise<number | null>((res) => child.once('exit', (code) => res(code)));
      expect(exitCode).toBe(143);
      const leftovers = readdirSync(sigTmp).filter((f) => f.startsWith('polaris-clone-') || f.startsWith('polaris-snap-'));
      expect(leftovers).toEqual([]);

      // 6. `polaris serve` interrupted by SIGTERM returns exit 143 (Codex M1)
      const serveChild = spawn(process.execPath, [distCli, 'serve', outStandIn, '--port', '0'], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      await new Promise<void>((res, rej) => {
        const timer = setTimeout(() => rej(new Error('serve startup timed out')), 8_000);
        serveChild.stdout.on('data', (chunk: Buffer) => {
          if (chunk.toString('utf8').includes('Serving Polaris Folio')) {
            clearTimeout(timer);
            res();
          }
        });
      });
      serveChild.kill('SIGTERM');
      const serveExit = await new Promise<number | null>((res) => serveChild.once('exit', (code) => res(code)));
      expect(serveExit).toBe(143);
    }

    // 7. Benchmark validates malformed inline subjects cleanly instead of crashing with TypeError (Codex E3)
    const brokenInline = structuredClone(makeEditionForCommit(commit)) as unknown as Record<string, unknown>;
    delete brokenInline['scenes'];
    await expect(
      runBenchmark(
        [{ id: 'malformed-inline', label: 'broken', inline: { edition: brokenInline as unknown as PolarisFolioEditionInput, sources: {} } }],
        policy,
      ),
    ).rejects.toThrow(/schema-invalid/u);

    // 8. Unified idempotent journal recovery & PID-aware locking (ASR R4 Codex M1 & Claude #4):
    // 8a. Failed rollback preserves `.polaris-publish.journal` so next publish completes recovery cleanly
    const partialRollbackDir = join(workDir, 'partial-rollback');
    writeBundleDir(partialRollbackDir, gen1);
    let rbFailStage = 0;
    expect(() =>
      writeBundleDir(partialRollbackDir, gen2, {
        renameSync: (from, to) => {
          if (String(from).includes('.polaris-tmp-')) {
            rbFailStage += 1;
            if (rbFailStage === 3) throw new Error('Simulated swap failure');
          } else if (String(from).includes('.polaris-bak-')) {
            throw new Error('Simulated rollback failure');
          }
          renameSync(from, to);
        },
      }),
    ).toThrow(/Simulated swap failure/u);
    expect(existsSync(join(partialRollbackDir, '.polaris-publish.journal'))).toBe(true);
    // Subsequent publish reconciles retained journal and succeeds cleanly
    writeBundleDir(partialRollbackDir, gen2);
    expect(readFileSync(join(partialRollbackDir, 'index.html'), 'utf8')).toBe('gen2-html');
    expect(existsSync(join(partialRollbackDir, '.polaris-publish.journal'))).toBe(false);

    // 8b. Interrupted fresh publish (newlyCreated files) reconciled BEFORE next staging even if next staging fails
    const freshCrashDir = join(workDir, 'fresh-crash');
    mkdirSync(freshCrashDir, { recursive: true });
    writeFileSync(join(freshCrashDir, 'index.html'), 'partial-1', 'utf8');
    writeFileSync(join(freshCrashDir, 'polaris.css'), 'partial-2', 'utf8');
    writeFileSync(
      join(freshCrashDir, '.polaris-publish.journal'),
      JSON.stringify({
        nonce: 'dead',
        backups: {},
        newlyCreated: ['index.html', 'polaris.css', 'polaris.js', 'edition.js', 'manifest.json'],
        temps: ['.polaris.js.polaris-tmp-999999-dead'],
      }),
      'utf8',
    );
    expect(() =>
      writeBundleDir(freshCrashDir, gen2, {
        writeFileSync: () => {
          throw new Error('Disk full during next staging');
        },
      }),
    ).toThrow(/Disk full/u);
    expect(readdirSync(freshCrashDir)).toEqual([]);

    // 8c. Live-PID lock from another alive process (`process.ppid`) backdated 60s MUST NOT be broken & names lock file;
    //     recycled own-PID lock (not held in-process) IS reclaimed cleanly.
    const liveLockDir = join(workDir, 'live-lock');
    mkdirSync(liveLockDir, { recursive: true });
    const lockFile = join(liveLockDir, '.polaris-publish.lock');
    writeFileSync(lockFile, JSON.stringify({ pid: process.ppid, startedAt: Date.now() - 60_000 }), 'utf8');
    const oldTime = new Date(Date.now() - 60_000);
    utimesSync(lockFile, oldTime, oldTime);
    expect(() => writeBundleDir(liveLockDir, gen1)).toThrow(/\.polaris-publish\.lock/u);
    rmSync(lockFile, { force: true });

    const recycledOwnLockDir = join(workDir, 'recycled-own-lock');
    mkdirSync(recycledOwnLockDir, { recursive: true });
    writeFileSync(join(recycledOwnLockDir, '.polaris-publish.lock'), JSON.stringify({ pid: process.pid, startedAt: Date.now() - 60_000 }), 'utf8');
    writeBundleDir(recycledOwnLockDir, gen1);
    expect(readFileSync(join(recycledOwnLockDir, 'index.html'), 'utf8')).toBe('gen1-html');

    // 8d. Active in-process lock MUST NOT be stolen by a concurrent publisher in the same process (ASR R5 Codex M2)
    const twoWriterDir = join(workDir, 'two-writer-lock');
    mkdirSync(twoWriterDir, { recursive: true });
    const releaseFirst = acquireDirPublishLock(twoWriterDir, 500);
    try {
      expect(() => acquireDirPublishLock(twoWriterDir, 150)).toThrow(/\.polaris-publish\.lock/u);
      expect(existsSync(join(twoWriterDir, '.polaris-publish.lock'))).toBe(true);
    } finally {
      releaseFirst();
    }
    expect(existsSync(join(twoWriterDir, '.polaris-publish.lock'))).toBe(false);

    // 8e. Journal I/O failure on read preserves `.polaris-publish.journal` for retry, AND journal unlink EIO on fresh publish fails loudly (ASR R5 Codex M1)
    const eioReadDir = join(workDir, 'eio-journal-read');
    writeBundleDir(eioReadDir, gen1);
    let eioSwap = 0;
    expect(() =>
      writeBundleDir(eioReadDir, gen2, {
        renameSync: (from, to) => {
          if (String(from).includes('.polaris-tmp-')) {
            eioSwap += 1;
            if (eioSwap === 3) throw new Error('Simulated mid-swap EIO');
          }
          renameSync(from, to);
        },
        readFileSync: () => {
          throw Object.assign(new Error('Simulated journal read EIO'), { code: 'EIO' });
        },
      }),
    ).toThrow(/Simulated mid-swap EIO/u);
    expect(existsSync(join(eioReadDir, '.polaris-publish.journal'))).toBe(true);
    // Subsequent restart reconciles the preserved journal cleanly back to gen1 and publishes gen2
    writeBundleDir(eioReadDir, gen2);
    expect(readFileSync(join(eioReadDir, 'index.html'), 'utf8')).toBe('gen2-html');
    expect(existsSync(join(eioReadDir, '.polaris-publish.journal'))).toBe(false);

    const eioUnlinkDir = join(workDir, 'eio-journal-unlink');
    expect(() =>
      writeBundleDir(eioUnlinkDir, gen1, {
        unlinkSync: (p) => {
          if (String(p).endsWith('.polaris-publish.journal')) {
            throw Object.assign(new Error('Simulated journal unlink EIO'), { code: 'EIO' });
          }
          rmSync(p, { force: true });
        },
      }),
    ).toThrow(/Simulated journal unlink EIO/u);

    // 9. Active clone interruption: synchronize AFTER polaris-clone-* is created & git is running, then abort -> child terminated & cleaned up (ASR R4/R5 Codex M2/M3)
    const abortTmp = makeTempDir('polaris-aborttmp-');
    const fakeGitDir = join(workDir, 'fake-git-bin');
    mkdirSync(fakeGitDir, { recursive: true });
    const cloneReadyFile = join(workDir, 'clone-started');
    const clonePidFile = join(workDir, 'clone-pid');
    const realGit = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
    const fakeGit = join(fakeGitDir, 'git');
    writeFileSync(
      fakeGit,
      `#!/bin/sh\nfor arg in "$@"; do\n  if [ "$arg" = "clone" ]; then\n    printf '%s' "$$" > ${JSON.stringify(clonePidFile)}\n    printf started > ${JSON.stringify(cloneReadyFile)}\n    exec sleep 30\n  fi\ndone\nexec ${JSON.stringify(realGit)} "$@"\n`,
      'utf8',
    );
    chmodSync(fakeGit, 0o755);
    const savedPath = process.env['PATH'] ?? '';
    process.env['PATH'] = `${fakeGitDir}:${savedPath}`;
    try {
      const ac = new AbortController();
      const clonePromise = resolveTargetRepository(pathToFileURL(repoDir).href, { scratchRoot: abortTmp, signal: ac.signal });
      const waitClone = Date.now() + 8_000;
      while (!existsSync(cloneReadyFile) && Date.now() < waitClone) {
        await new Promise((r) => setTimeout(r, 25));
      }
      expect(existsSync(cloneReadyFile)).toBe(true);
      const childPid = Number(readFileSync(clonePidFile, 'utf8').trim());
      expect(Number.isInteger(childPid) && childPid > 0).toBe(true);
      expect(readdirSync(abortTmp).some((d) => d.startsWith('polaris-clone-'))).toBe(true);
      ac.abort(new Error('Aborted active clone'));
      await expect(clonePromise).rejects.toThrow(/Aborted active clone/u);
      expect(readdirSync(abortTmp)).toEqual([]);
      // Assert the spawned git clone child process itself actually terminated (ESRCH within 2s).
      let childExited = false;
      const exitDeadline = Date.now() + 2_000;
      while (Date.now() < exitDeadline) {
        try {
          process.kill(childPid, 0);
          await new Promise((r) => setTimeout(r, 25));
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code === 'ESRCH') {
            childExited = true;
            break;
          }
          throw err;
        }
      }
      expect(childExited).toBe(true);
    } finally {
      process.env['PATH'] = savedPath;
    }
  }, 30_000);
});
