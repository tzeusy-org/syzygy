import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FOLIO_EDITION_VERSION, type PolarisFolioEditionInput } from '../core/edition.js';
import { runCli } from './cli.js';
import { validateGitRev } from './git-pin.js';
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
    expect(manifest.disclosure.authorReadUnscreenedTrackedFiles).toBe(true);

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
    expect(secErr.disclosure.authorReadUnscreenedTrackedFiles).toBe(true);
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
  });
});
