// PEX-REQ-001 — A run pins one commit and records what it admitted and excluded (polaris-explanation 0.2.0).
//
// Observable: the run record's commit, admitted list and exclusion list; the site's statement of the commit and the exclusion
// counts. Expected values come from git and from the checker's own digests, and the digests of the fixture's bytes are written
// here as literals (AC-2). The screening decision is a stand-in for the seam: the detector itself is task 1.2's (PEX-REQ-002).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import {
  FIRST_COMMIT_FILES, PLANTED_MARKER, checkerGit, checkerGitBytes, dependencies, filesUnder, makeRepository, readJson, runExplain,
  scratchWithSubject, sha256Hex, standInPolicy, withholdPlanted, writeDeclaration, writeRecipe,
} from './fixtures.testkit.js';
import { PLANTED_ASSIGNMENT, SYNTHETIC_STEM, declaredDependencies, policyFileBytes } from './sessions.testkit.js';
import { WITHHELD_LINE_MARKER } from '@syzygy/polaris-explanation';

const README_FIRST = '44d21243f32b4646d2f0548f1678808fd5dae2a3de788a562e52e09413b74050';
const MAIN_FIRST = '42c32de975c6e7d1c87b52341e4666c1a2f730968b9f0897e4186a9e4a6c002b';
const PLANTED = '0afab34623f99a9cfca424a4e360f679b7ed15f90ee1bba65738dbce408d7a89';
const POLICY = 'pex-fixture-policy-1';

/** The site's statement of the pinned commit and of the count in each exclusion class, read from its source page. */
function siteStatement(out: string): { commit: string | undefined; counts: Record<string, string> } {
  const page = readFileSync(join(out, 'site', 'source.html'), 'utf8');
  const commit = /<span data-pex="pinned-commit">(.*?)<\/span><\/p>/u.exec(page)?.[1]?.replace(/<[^>]*>/gu, '');
  const counts = Object.fromEntries([...page.matchAll(/<td data-pex-class="([a-z-]+)">([^<]*)<\/td>/gu)].map((match) => [match[1]!, match[2]!]));
  return { commit, counts };
}

async function run(revision: string, decide = withholdPlanted, prepare?: (subject: string) => void) {
  const { scratch, subject } = scratchWithSubject();
  prepare?.(subject);
  const out = join(scratch, 'out');
  const result = await runExplain(
    ['--repo', subject, '--commit', revision, '--out', out, '--declaration', writeDeclaration(scratch), '--budget', '1000', '--recipe', writeRecipe(scratch)],
    dependencies(standInPolicy(POLICY, decide)),
  );
  return { scratch, subject, out, result, record: readJson(join(out, 'run-record.json')) };
}

describe('PEX-REQ-001: the pin and the admitted set are recorded', () => {
  it('names the requested commit, not the later one, and lists every admitted path with the digest of its blob at that commit', async () => {
    const { subject, out, result, record } = await run('HEAD~1');
    expect(result.status).toBe(0);
    const requested = checkerGit(subject, 'rev-parse', 'HEAD~1^{commit}');
    expect(requested).not.toBe(checkerGit(subject, 'rev-parse', 'HEAD'));
    expect((record['subject'] as Record<string, unknown>)['commit']).toBe(requested);
    expect(record['admitted']).toEqual([
      { path: 'README.md', sha256: README_FIRST },
      { path: 'src/main.py', sha256: MAIN_FIRST },
    ]);
    // The checker's own digest of each blob at the pin agrees with the literal above.
    for (const { path, sha256 } of record['admitted'] as { path: string; sha256: string }[]) {
      expect(sha256Hex(checkerGitBytes(subject, 'cat-file', 'blob', `${requested}:${path}`)), path).toBe(sha256);
    }
    expect(siteStatement(out).commit).toBe(requested);
  });

  it('reads the commit and never the working tree: an uncommitted change to an admitted file enters no digest', async () => {
    const { subject, record } = await run('HEAD', withholdPlanted, (clone) => {
      checkerGit(clone, 'checkout', '-q', 'HEAD~1');
      writeFileSync(join(clone, 'README.md'), 'fixture subject, uncommitted working tree\n');
    });
    expect((record['subject'] as Record<string, unknown>)['commit']).toBe(checkerGit(subject, 'rev-parse', 'HEAD^{commit}'));
    expect(record['admitted']).toEqual([
      { path: 'README.md', sha256: README_FIRST },
      { path: 'src/main.py', sha256: MAIN_FIRST },
    ]);
  });
});

describe('PEX-REQ-001: an exclusion is recorded by digest and shown by count', () => {
  it('lists the excluded file by path, digest, policy identity and class, without its content, and the site counts one', async () => {
    const { out, record } = await run('HEAD~1');
    expect(record['excluded']).toEqual([
      { path: 'secrets/planted.env', sha256: PLANTED, policy: POLICY, class: 'excluded-artifact' },
    ]);
    expect(siteStatement(out).counts).toEqual({ 'excluded-artifact': '1', 'unclassifiable-excluded': '0', 'redacted-span': '0' });
    const holding = filesUnder(out).filter((file) => readFileSync(join(out, file), 'utf8').includes(PLANTED_MARKER));
    expect(filesUnder(out).length).toBeGreaterThanOrEqual(3);
    expect(holding).toEqual([]);
  });

  it('withholds a file the policy cannot decide as unclassifiable-excluded, one of the three classes, and counts it', async () => {
    const { out, record } = await run('HEAD~1', (path) => {
      if (path === 'secrets/planted.env') throw new Error('the stand-in policy cannot place this file');
      return { admit: true };
    });
    expect(record['excluded']).toEqual([
      { path: 'secrets/planted.env', sha256: PLANTED, policy: POLICY, class: 'unclassifiable-excluded' },
    ]);
    expect(siteStatement(out).counts).toEqual({ 'excluded-artifact': '0', 'unclassifiable-excluded': '1', 'redacted-span': '0' });
  });

  it('withholds a file whose decision names a class outside the two that withhold a file, as unclassifiable-excluded', async () => {
    const { record } = await run('HEAD~1', (path) => (path === 'secrets/planted.env' ? { admit: false, class: 'redacted-span' } : { admit: true }));
    expect(record['excluded']).toEqual([
      { path: 'secrets/planted.env', sha256: PLANTED, policy: POLICY, class: 'unclassifiable-excluded' },
    ]);
  });

  it('records a redacted-span source file with raw digest, detectors and withheld lines in excluded, redacted digest in admitted, and counts it on source.html (0.2.13)', async () => {
    const scratch = tempDir('pex-001-redacted-span-');
    const subject = join(scratch, 'subject');
    const guardBefore = 'GUARD_BEFORE_001_a7b2';
    const guardAfter = 'GUARD_AFTER_001_c9d4';
    const rawSettings = `line 1\n# ${guardBefore}\n${PLANTED_ASSIGNMENT}\n# ${guardAfter}\nline 5\n`;
    const redactedSettings = `line 1\n${WITHHELD_LINE_MARKER}\n${WITHHELD_LINE_MARKER}\n${WITHHELD_LINE_MARKER}\nline 5\n`;
    makeRepository(subject, { 'README.md': 'fixture subject\n', 'src/settings.py': rawSettings });
    const out = join(scratch, 'out');
    const result = await runExplain(
      ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch), '--budget', '1000', '--recipe', writeRecipe(scratch)],
      declaredDependencies(),
    );
    expect(result.status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    const policy = sha256Hex(policyFileBytes());
    expect(record['admitted']).toEqual([
      { path: 'README.md', sha256: sha256Hex('fixture subject\n'), class: 'project-documentation' },
      { path: 'src/settings.py', sha256: sha256Hex(redactedSettings), class: 'code-content', redactedLines: 3 },
    ]);
    expect(record['excluded']).toEqual([
      {
        path: 'src/settings.py',
        sha256: sha256Hex(rawSettings),
        policy,
        class: 'redacted-span',
        detectors: ['credential-assignment'],
        withheldLines: [2, 3, 4],
      },
    ]);
    expect(siteStatement(out).counts).toEqual({ 'excluded-artifact': '0', 'unclassifiable-excluded': '0', 'redacted-span': '1' });
    const sourceHtml = readFileSync(join(out, 'site', 'source.html'), 'utf8');
    expect(sourceHtml).toContain('<section data-pex="redacted-span-files">');
    expect(sourceHtml).toContain('<tr><td><code>src/settings.py</code></td><td>3</td><td><code>credential-assignment</code></td></tr>');
    for (const needle of [SYNTHETIC_STEM, guardBefore, guardAfter]) {
      expect(filesUnder(out).filter((file) => readFileSync(join(out, file), 'utf8').includes(needle)), needle).toEqual([]);
    }
  });
});

describe('PEX-REQ-001: what a run did not establish is Unknown, and an empty admitted set is an observed empty', () => {
  it.each([
    ['a revision that names no commit', 'no-such-revision'],
    ['a revision that names a tree, not a commit', 'HEAD^{tree}'],
    ['a revision that names a blob, not a commit', 'HEAD:README.md'],
  ])('%s stops the run blocked, with the commit, the lists and the site counts Unknown, never zero', async (_case, revision) => {
    const { out, result, record } = await run(revision);
    expect(result.status).toBe(0);
    expect((record['stop'] as Record<string, unknown>)['reason']).toBe('evidence or access blocked');
    const commit = (record['subject'] as Record<string, unknown>)['commit'] as Record<string, string>;
    expect(commit['unknown']).toContain(JSON.stringify(revision));
    expect(Object.keys(record['admitted'] as object)).toEqual(['unknown']);
    expect(Object.keys(record['excluded'] as object)).toEqual(['unknown']);
    const statement = siteStatement(out);
    expect(statement.commit).toMatch(/^Unknown: /u);
    expect(Object.keys(statement.counts)).toEqual(['excluded-artifact', 'unclassifiable-excluded', 'redacted-span']);
    for (const count of Object.values(statement.counts)) expect(count).toMatch(/^Unknown: /u);
  });

  it('a run whose policy withholds every file records an empty admitted set and counts each withheld file', async () => {
    const { out, record } = await run('HEAD~1', () => ({ admit: false, class: 'excluded-artifact' }));
    expect(record['admitted']).toEqual([]);
    expect((record['excluded'] as unknown[]).length).toBe(3);
    expect(siteStatement(out).counts).toEqual({ 'excluded-artifact': '3', 'unclassifiable-excluded': '0', 'redacted-span': '0' });
  });
});

describe('PEX-REQ-001: the run reads the clone it is named and fetches nothing (syzygy-x0j4.21)', () => {
  /** A partial clone of `origin` that holds no blob: every blob is left at its promisor remote, whose upload-pack writes a marker
   * whenever anything contacts it, then serves as git's own would. */
  function partialClone(): { scratch: string; subject: string; contacted: string; missing: string } {
    const scratch = tempDir('pex-001-promisor-');
    const origin = join(scratch, 'origin');
    makeRepository(origin, FIRST_COMMIT_FILES);
    checkerGit(origin, 'config', 'uploadpack.allowFilter', 'true');
    checkerGit(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
    const subject = join(scratch, 'subject');
    checkerGit(scratch, 'clone', '-q', '--no-local', '--filter=blob:none', '--no-checkout', pathToFileURL(origin).href, subject);
    const contacted = join(scratch, 'promisor-contacted');
    const uploadPack = join(scratch, 'upload-pack.sh');
    writeFileSync(uploadPack, `#!/bin/sh\necho contacted >> '${contacted}'\nexec git-upload-pack "$@"\n`, { mode: 0o755 });
    checkerGit(subject, 'config', 'remote.origin.uploadpack', uploadPack);
    const missing = checkerGit(subject, 'rev-parse', 'HEAD:README.md');
    return { scratch, subject, contacted, missing };
  }
  const held = (subject: string, oid: string): boolean => {
    try {
      execFileSync('git', ['-C', subject, 'cat-file', '-e', oid], { env: { PATH: process.env['PATH'] ?? '', GIT_NO_LAZY_FETCH: '1' }, stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  };

  it('the trap is armed: a plain git read of the missing blob contacts the promisor and fetches it', () => {
    const { subject, contacted, missing } = partialClone();
    expect(held(subject, missing)).toBe(false);
    expect(checkerGit(subject, 'cat-file', '-p', missing)).toBe('fixture subject, first commit');
    expect(existsSync(contacted)).toBe(true);
    expect(held(subject, missing)).toBe(true);
  });

  it('stops blocked on a blob only its promisor holds: the promisor is never contacted, and the blob is still not in the clone', async () => {
    const { scratch, subject, contacted, missing } = partialClone();
    const out = join(scratch, 'out');
    const result = await runExplain(
      ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch), '--budget', '1000', '--recipe', writeRecipe(scratch)],
      dependencies(standInPolicy(POLICY, withholdPlanted)),
    );
    expect(result.status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    expect((record['stop'] as Record<string, unknown>)['reason']).toBe('evidence or access blocked');
    expect(Object.keys(record['admitted'] as object)).toEqual(['unknown']);
    expect(existsSync(contacted)).toBe(false);
    expect(held(subject, missing)).toBe(false);
  });

  it('a directory inside a clone is not a clone: the run stops blocked rather than pinning the enclosing repository', async () => {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const result = await runExplain(
      ['--repo', join(subject, 'src'), '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch), '--budget', '1000', '--recipe', writeRecipe(scratch)],
      dependencies(standInPolicy(POLICY, withholdPlanted)),
    );
    expect(result.status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    expect((record['stop'] as Record<string, unknown>)['reason']).toBe('evidence or access blocked');
    expect(Object.keys((record['subject'] as Record<string, unknown>)['commit'] as object)).toEqual(['unknown']);
    expect(Object.keys(record['admitted'] as object)).toEqual(['unknown']);
    // The enclosing repository's files are in no output.
    expect(filesUnder(out).filter((file) => readFileSync(join(out, file), 'utf8').includes('fixture subject, '))).toEqual([]);
  });

  // git splits GIT_CEILING_DIRECTORIES at ':', so under a parent named a:b the ceiling does not hold; the run still checks that the
  // repository git found is the path named (the #1235 review N1).
  it('a directory inside a clone, under a parent whose name holds a colon, is not a clone either', async () => {
    const { scratch, subject } = scratchWithSubject();
    const inner = join(subject, 'a:b', 'plain');
    mkdirSync(inner, { recursive: true });
    const out = join(scratch, 'out');
    const result = await runExplain(
      ['--repo', inner, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch), '--budget', '1000', '--recipe', writeRecipe(scratch)],
      dependencies(standInPolicy(POLICY, withholdPlanted)),
    );
    expect(result.status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    expect(record['stop']).toMatchObject({ reason: 'evidence or access blocked', detail: 'the path named is not a clone: git finds no repository whose top is that path' });
    expect(Object.keys((record['subject'] as Record<string, unknown>)['commit'] as object)).toEqual(['unknown']);
    expect(filesUnder(out).filter((file) => readFileSync(join(out, file), 'utf8').includes('fixture subject, '))).toEqual([]);
  });

  it('the clone itself, named by its own path, is still read', async () => {
    const { subject, record } = await run('HEAD~1');
    expect((record['subject'] as Record<string, unknown>)['commit']).toBe(checkerGit(subject, 'rev-parse', 'HEAD~1^{commit}'));
  });
});
