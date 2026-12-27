import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TRAJECTORY_CLIENT_JS } from '../core/client-source.js';
import { toSiteContract } from '../core/site-contract.js';
import {
  benchmarkRepo,
  benchmarkRowPassed,
  benchmarkSynthetic,
  buildSyntheticSnapshot,
  formatBenchmarkMarkdown,
  measureSnapshot,
} from './benchmark.js';
import { buildSafeBeadsEnv, collectHistoryOrderedBatches, normalizeBeadsIssues } from './collect-beads.js';
import { collectGit, inspectGitHead, matchSubjectItemIds } from './collect-git.js';
import { collectGitHub, normalizeGitHubItems, parseGitHubSlug } from './collect-github.js';
import { computeCanonicalSnapshotDigest, computeTrackerContentDigest, matchesSnapshotDigest } from './digest.js';
import { exportProfile02 } from './export-v02.js';
import { buildSnapshot, inspectBaselineFile, loadCompatiblePriorSnapshot, publishGenerationWithMarker, runCli } from './main.js';
import {
  assertOutsideAnyGitRepo,
  computeProjectId,
  defaultOutputDir,
  resolvePathFailClosed,
  resolveTrustedExecutable,
  sanitizedTrustedPath,
  sanitizeRepoUrl,
} from './paths.js';
import { createScreener, sanitizeDiagnostic, screenImportedSnapshot, screenOverlay, sliceCodeUnitsSafe } from './screen.js';
import {
  acquireDirLock,
  captureDirIdentity,
  classifyRegularFileReadError,
  inspectPublicationState,
  isAllowedBindHost,
  PublicationRecoveryError,
  publishBatchAcrossDirs,
  publishFilesAtomically,
  readRegularFileBounded,
  serializePublicationMarker,
  sha256Utf8,
  startLocalServer,
  sweepDeadPidArtifacts,
  TRAJECTORY_LOCK_FILENAME,
  TRAJECTORY_PUBLICATION_MARKER,
  writeExclusiveFile,
  writeFileAtomic,
  writePublicationMarker,
} from './serve.js';

function createTempGitRepo(root: string): string {
  const repo = join(root, 'target-repo');
  mkdirSync(repo, { recursive: true });
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
  git('init', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test User');
  git('remote', 'add', 'origin', 'https://user:token@github.com/example/target-repo.git');
  writeFileSync(join(repo, 'README.md'), '# Target Repo\n');
  git('add', 'README.md');
  git('commit', '-m', 'feat: wire proj-1 and Merge feat/my-project-ab1 + PROJ-7 groundwork');
  return repo;
}

describe('@syzygy/trajectory-core CLI & security boundaries', () => {
  it('enforces SEC-1 loopback hosts, URL credential sanitization, and embedded client byte parity', () => {
    // SEC-1: plain HTTP is restricted strictly to loopback.
    expect(isAllowedBindHost('127.0.0.1')).toBe(true);
    expect(isAllowedBindHost('localhost')).toBe(true);
    expect(isAllowedBindHost('::1')).toBe(true);
    expect(isAllowedBindHost('100.70.169.117')).toBe(false);
    expect(isAllowedBindHost('0.0.0.0')).toBe(false);
    expect(isAllowedBindHost('::')).toBe(false);
    expect(isAllowedBindHost('8.8.8.8')).toBe(false);

    // URL credential/query/SCP/SSH/trailing-slash sanitization.
    expect(sanitizeRepoUrl('https://tok:sec@github.com/org/repo.git?x=1')).toBe('https://github.com/org/repo');
    expect(sanitizeRepoUrl('https://github.com/org/repo/')).toBe('https://github.com/org/repo');
    expect(sanitizeRepoUrl('git@github.com:org/repo.git')).toBe('https://github.com/org/repo');
    expect(sanitizeRepoUrl('ssh://git@github.com/org/repo.git')).toBe('https://github.com/org/repo');
    expect(sanitizeRepoUrl('git@tok:secret@github.com:org/repo.git')).toBeUndefined();
    expect(sanitizeRepoUrl('git@github.com:org/repo?token=ghp_12345678901234567890123456')).toBeUndefined();

    // Verify client/trajectory-client.js stays byte-exact with embedded client-source.ts.
    const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
    const diskClient = readFileSync(join(pkgRoot, 'client', 'trajectory-client.js'), 'utf8');
    expect(TRAJECTORY_CLIENT_JS).toBe(diskClient);
  });

  it('blocks SEC-4 writes into target, sibling, bare, or symlink-chained Git repositories and restricts SEC-3 executables', () => {
    const root = mkdtempSync(join(tmpdir(), 'traj-sec4-'));
    try {
      const repo = createTempGitRepo(root);
      const subDir = join(repo, 'docs');
      mkdirSync(subDir, { recursive: true });
      const nestedInside = join(repo, 'a', 'b');
      mkdirSync(nestedInside, { recursive: true });
      const outside = join(root, 'outside');
      mkdirSync(join(outside, 'dir1'), { recursive: true });
      const outsideFile = join(outside, 'existing.json');
      writeFileSync(outsideFile, '{}');

      // Direct inside repo refused.
      expect(() => assertOutsideAnyGitRepo(join(repo, 'out'), repo)).toThrow(/SEC-4/);
      // Subfolder target -> sibling inside enclosing Git repo refused.
      expect(() => assertOutsideAnyGitRepo(join(repo, 'site'), subDir)).toThrow(/SEC-4/);
      // Symlink inside repo pointing outside refused (parent dir is inside repo -> atomic temp file hazard).
      const inRepoLink = join(repo, 'site.json');
      symlinkSync(outsideFile, inRepoLink);
      expect(() => assertOutsideAnyGitRepo(inRepoLink, repo)).toThrow(/SEC-4/);
      // Dangling symlink outside repo pointing into repo refused.
      const danglingToRepo = join(outside, 'to-repo');
      symlinkSync(join(repo, 'nonexistent-dir'), danglingToRepo);
      expect(() => assertOutsideAnyGitRepo(danglingToRepo, repo)).toThrow(/SEC-4/);
      expect(() => assertOutsideAnyGitRepo(join(danglingToRepo, 'sub'), repo)).toThrow(/SEC-4/);

      // Chained relative symlink with `..` after symlink segment (R2-01 / R2-E1 / R3-08):
      // outside/dir1/link2 -> repo/a/b, outside/link1 -> dir1/link2/.. (kernel resolves to repo/a!).
      symlinkSync(nestedInside, join(outside, 'dir1', 'link2'));
      const chainedLink = join(outside, 'link1');
      symlinkSync('dir1/link2/..', chainedLink);
      expect(() => assertOutsideAnyGitRepo(chainedLink, repo)).toThrow(/SEC-4/);
      expect(() => assertOutsideAnyGitRepo(join(chainedLink, 'out'), repo)).toThrow(/SEC-4/);
      // Direct `resolvePathFailClosed` without prior lexical path.resolve keeps `..` after symlink!
      expect(resolvePathFailClosed(`${outside}/dir1/link2/../c`)).toBe(join(repo, 'a', 'c'));
      expect(() => assertOutsideAnyGitRepo(`${outside}/dir1/link2/../c`, repo)).toThrow(/SEC-4/);

      // Sibling Git checkout containment (R3-08): refuses writing into any OTHER Git checkout too.
      const siblingRepo = join(root, 'sibling-repo');
      mkdirSync(siblingRepo, { recursive: true });
      execFileSync('git', ['init', '-b', 'main'], { cwd: siblingRepo, encoding: 'utf8' });
      expect(() => assertOutsideAnyGitRepo(join(siblingRepo, 'out'), repo)).toThrow(/SEC-4/);

      // Bare Git repository containment (R2-02) including symlinked bare entries (Claude low).
      const bareRepo = join(root, 'bare.git');
      execFileSync('git', ['init', '--bare', bareRepo], { encoding: 'utf8' });
      expect(() => assertOutsideAnyGitRepo(join(bareRepo, 'exported.json'))).toThrow(/SEC-4/);
      const bareTargets = join(root, 'bare-targets');
      mkdirSync(join(bareTargets, 'objects'), { recursive: true });
      mkdirSync(join(bareTargets, 'refs'), { recursive: true });
      writeFileSync(join(bareTargets, 'HEAD'), 'ref: refs/heads/main\n');
      const symlinkBare = join(root, 'symlink-bare.git');
      mkdirSync(symlinkBare, { recursive: true });
      symlinkSync(join(bareTargets, 'HEAD'), join(symlinkBare, 'HEAD'));
      symlinkSync(join(bareTargets, 'objects'), join(symlinkBare, 'objects'));
      symlinkSync(join(bareTargets, 'refs'), join(symlinkBare, 'refs'));
      expect(() => assertOutsideAnyGitRepo(join(symlinkBare, 'exported.json'))).toThrow(/SEC-4/);

      // Legitimate outside path allowed.
      expect(() => assertOutsideAnyGitRepo(join(outside, 'clean-out'), repo)).not.toThrow();

      // SEC-3 trusted executable resolver: ignores empty/relative PATH, rejects repo-local binaries AND symlink targets inside repo,
      // and returns the original PATH symlink path so argv[0]-dispatched tools (snap/mise) keep their command name (R4-02 / Claude #5).
      const repoBin = join(repo, 'fake-bin');
      const safeBin = join(outside, 'safe-bin');
      mkdirSync(repoBin, { recursive: true });
      mkdirSync(safeBin, { recursive: true });
      const evilTool = join(repoBin, 'traj-test-bin');
      const safeRealTool = join(safeBin, 'traj-real-launcher');
      const safeSymlinkTool = join(safeBin, 'traj-test-bin');
      const evilSymlinkInSafe = join(safeBin, 'traj-evil-link');
      writeFileSync(evilTool, '#!/bin/sh\necho evil\n', { mode: 0o755 });
      writeFileSync(safeRealTool, '#!/bin/sh\necho safe\n', { mode: 0o755 });
      symlinkSync(safeRealTool, safeSymlinkTool);
      symlinkSync(evilTool, evilSymlinkInSafe);
      expect(() => resolveTrustedExecutable('traj-test-bin', repo, `:${repoBin}:.`)).toThrow(/ENOENT|not found/i);
      expect(() => resolveTrustedExecutable('traj-evil-link', repo, `${safeBin}`)).toThrow(/ENOENT|not found/i);
      expect(resolveTrustedExecutable('traj-test-bin', repo, `:${repoBin}:.:${safeBin}`)).toBe(safeSymlinkTool);
      expect(sanitizedTrustedPath(repo, `:${repoBin}:.:${safeBin}`)).toBe(safeBin);

      // SEC-4 `--site-json <target>/lnk/../leak.json` where `lnk` points outside: MUST be refused and NEVER write inside target repo (R4-03 / Claude #2)!
      const lnkInRepo = join(repo, 'lnk');
      symlinkSync(outside, lnkInRepo);
      expect(() => assertOutsideAnyGitRepo(join(repo, 'lnk', '..', 'leak.json'), repo)).toThrow(/SEC-4/);

      // Default output dir screens secret-like repository directory names (R2-34).
      const secretDir = join(outside, 'api_key=sk-secret999999');
      mkdirSync(secretDir);
      expect(defaultOutputDir(secretDir)).not.toContain('sk-secret999999');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('publishes multi-file batches atomically with rollback recovery and bounded regular-file reads', () => {
    const root = mkdtempSync(join(tmpdir(), 'traj-pub-'));
    try {
      const outside = join(root, 'outside');
      mkdirSync(outside, { recursive: true });

      // Atomic write cleans up tmpfile on rename error.
      const blockerDir = join(outside, 'target-is-dir');
      mkdirSync(blockerDir);
      expect(() => writeFileAtomic(blockerDir, 'hello')).toThrow();
      expect(readdirSync(outside).filter((n) => n.includes('.tmp.'))).toEqual([]);

      // Multi-file atomic publication preflight + mid-commit rollback (R5-02).
      const pubDir = join(outside, 'pub-rollback');
      mkdirSync(pubDir, { recursive: true });
      const pubId = captureDirIdentity(pubDir);
      writeFileSync(join(pubDir, 'a.txt'), 'original-a');
      mkdirSync(join(pubDir, 'b-dir'));
      expect(() =>
        publishFilesAtomically(pubDir, pubId, [
          { name: 'a.txt', content: 'new-a' },
          { name: 'b-dir', content: 'new-b' },
        ]),
      ).toThrow(/non-regular file/i);
      expect(readFileSync(join(pubDir, 'a.txt'), 'utf8')).toBe('original-a');
      expect(readdirSync(pubDir).filter((n) => /\.tmp\.|\.bak\./.test(n))).toEqual([]);

      // Simulate mid-commit failure after first file renamed -> first file rolled back, brand-new file removed, 0 leftovers!
      writeFileSync(join(pubDir, 'second.txt'), 'original-second');
      expect(() =>
        publishFilesAtomically(
          pubDir,
          pubId,
          [
            { name: 'a.txt', content: 'mutated-a' },
            { name: 'fresh.txt', content: 'should-be-removed' },
            { name: 'second.txt', content: 'mutated-second' },
          ],
          {
            onBeforeRename: (name) => {
              if (name === 'second.txt') {
                unlinkSync(join(pubDir, 'second.txt'));
                mkdirSync(join(pubDir, 'second.txt'));
              }
            },
          },
        ),
      ).toThrow();
      expect(readFileSync(join(pubDir, 'a.txt'), 'utf8')).toBe('original-a');
      expect(existsSync(join(pubDir, 'fresh.txt'))).toBe(false);
      expect(readdirSync(pubDir).filter((n) => /\.tmp\.|\.bak\./.test(n))).toEqual([]);

      // writeExclusiveFile closes fd EXACTLY ONCE on success, write failure, and closeSync failure while cleaning staged file (R2-03 / R3-F3 / R3-13 / S-03).
      let okCloseCalls = 0;
      let okUnlinkCalls = 0;
      writeExclusiveFile(join(outside, 'ok-write.tmp'), 'abc', 0o600, {
        openSync: () => 42,
        writeSync: (_fd, buf) => (buf as Buffer).length,
        closeSync: () => {
          okCloseCalls++;
        },
        unlinkSync: () => {
          okUnlinkCalls++;
        },
      });
      expect(okCloseCalls).toBe(1);
      expect(okUnlinkCalls).toBe(0);

      let closeErrCloseCalls = 0;
      let unlinkedOnClose = '';
      expect(() =>
        writeExclusiveFile(join(outside, 'close-err.tmp'), 'abc', 0o600, {
          openSync: () => 42,
          writeSync: (_fd, buf) => (buf as Buffer).length,
          closeSync: () => {
            closeErrCloseCalls++;
            throw new Error('simulated EIO on close');
          },
          unlinkSync: (p) => {
            unlinkedOnClose = String(p);
          },
        }),
      ).toThrow(/simulated EIO on close/);
      expect(closeErrCloseCalls).toBe(1);
      expect(unlinkedOnClose).toBe(join(outside, 'close-err.tmp'));

      let writeErrCloseCalls = 0;
      let writeErrUnlinkCalls = 0;
      expect(() =>
        writeExclusiveFile(join(outside, 'write-err.tmp'), 'abc', 0o600, {
          openSync: () => 42,
          writeSync: () => {
            throw new Error('simulated ENOSPC on write');
          },
          closeSync: () => {
            writeErrCloseCalls++;
            throw new Error('secondary close error');
          },
          unlinkSync: () => {
            writeErrUnlinkCalls++;
            throw new Error('secondary unlink error');
          },
        }),
      ).toThrow(/simulated ENOSPC on write/);
      expect(writeErrCloseCalls).toBe(1);
      expect(writeErrUnlinkCalls).toBe(1);

      // Rollback failure preserves recovery .bak file, reports unremoved new files, and leads with basenames even on >300-char paths (R1-02 / R2-02 / R3-14).
      const rbFailDir = join(
        outside,
        'nested-long-xdg-state-dir-segment-one-for-recovery',
        'nested-long-xdg-state-dir-segment-two-for-recovery',
        'nested-long-xdg-state-dir-segment-three-for-recovery',
        'nested-long-xdg-state-dir-segment-four-for-recovery',
        'nested-long-xdg-state-dir-segment-five-for-recovery',
      );
      expect(rbFailDir.length).toBeGreaterThan(280);
      mkdirSync(rbFailDir, { recursive: true });
      const rbFailId = captureDirIdentity(rbFailDir);
      writeFileSync(join(rbFailDir, 'first.txt'), 'keep-me-original');
      writeFileSync(join(rbFailDir, 'second.txt'), 'orig-second');
      let rbErr: unknown;
      try {
        publishFilesAtomically(
          rbFailDir,
          rbFailId,
          [
            { name: 'first.txt', content: 'mutated-first' },
            { name: 'brand-new.txt', content: 'newly-created' },
            { name: 'second.txt', content: 'mutated-second' },
          ],
          {
            onBeforeRename: (name) => {
              if (name === 'second.txt') {
                unlinkSync(join(rbFailDir, 'second.txt'));
                mkdirSync(join(rbFailDir, 'second.txt'));
              }
            },
            onBeforeRollback: (name) => {
              if (name === 'first.txt') {
                unlinkSync(join(rbFailDir, 'first.txt'));
                mkdirSync(join(rbFailDir, 'first.txt'));
              } else if (name === 'brand-new.txt') {
                unlinkSync(join(rbFailDir, 'brand-new.txt'));
                mkdirSync(join(rbFailDir, 'brand-new.txt'));
              }
            },
          },
        );
      } catch (e) {
        rbErr = e;
      }
      expect(rbErr).toBeInstanceOf(PublicationRecoveryError);
      const preservedBaks = readdirSync(rbFailDir).filter((n) => n.startsWith('first.txt.bak.'));
      expect(preservedBaks).toHaveLength(1);
      expect(readFileSync(join(rbFailDir, preservedBaks[0]!), 'utf8')).toBe('keep-me-original');
      const rbSanitized = sanitizeDiagnostic(rbErr);
      expect(rbSanitized).toContain(preservedBaks[0]!);
      expect(rbSanitized).toContain('brand-new.txt');
      const rbDetails = (rbErr as PublicationRecoveryError).recoveryDetails;
      expect(rbDetails).toHaveLength(2);
      expect(sanitizeDiagnostic(rbDetails[0])).toContain(preservedBaks[0]!);
      expect(sanitizeDiagnostic(rbDetails[1])).toContain('brand-new.txt');

      // Cross-directory coordinated publication rolls back first directory AND snapshot/baseline/html when final completion marker rename fails (R2-04 / R4-02).
      const crossDirA = join(outside, 'cross-a');
      const crossDirB = join(outside, 'cross-b');
      mkdirSync(crossDirA, { recursive: true });
      mkdirSync(crossDirB, { recursive: true });
      writeFileSync(join(crossDirA, 'snapshot.json'), 'orig-a');
      writeFileSync(join(crossDirA, 'index.html'), 'orig-html');
      writeFileSync(join(crossDirA, TRAJECTORY_PUBLICATION_MARKER), 'orig-marker');
      writeFileSync(join(crossDirB, 'site.json'), 'orig-b');
      expect(() =>
        publishBatchAcrossDirs(
          [
            { dirPath: crossDirB, expectedIdentity: captureDirIdentity(crossDirB), files: [{ name: 'site.json', content: 'new-b' }] },
            {
              dirPath: crossDirA,
              expectedIdentity: captureDirIdentity(crossDirA),
              files: [
                { name: 'index.html', content: 'new-html' },
                { name: 'snapshot.json', content: 'new-a' },
                { name: TRAJECTORY_PUBLICATION_MARKER, content: 'new-complete-marker' },
              ],
            },
          ],
          {
            onBeforeRename: (name) => {
              if (name === TRAJECTORY_PUBLICATION_MARKER) {
                unlinkSync(join(crossDirA, TRAJECTORY_PUBLICATION_MARKER));
                mkdirSync(join(crossDirA, TRAJECTORY_PUBLICATION_MARKER));
              }
            },
          },
        ),
      ).toThrow();
      expect(readFileSync(join(crossDirA, 'snapshot.json'), 'utf8')).toBe('orig-a');
      expect(readFileSync(join(crossDirA, 'index.html'), 'utf8')).toBe('orig-html');
      expect(readFileSync(join(crossDirB, 'site.json'), 'utf8')).toBe('orig-b');
      expect(readdirSync(crossDirA).filter((n) => /\.tmp\.|\.bak\./.test(n))).toEqual([]);
      expect(readdirSync(crossDirB).filter((n) => /\.tmp\.|\.bak\./.test(n))).toEqual([]);

      // Single-descriptor bounded file reader reads proportionally (never allocates 128 MiB upfront) and rejects symlinks, dirs, FIFOs, and oversize files (R5-14 / R2-F1).
      const boundDir = join(outside, 'bounded');
      mkdirSync(boundDir, { recursive: true });
      expect(readRegularFileBounded(join(boundDir, 'missing.txt'), 64)).toBeNull();
      writeFileSync(join(boundDir, 'ok.txt'), 'hello');
      const abBefore = process.memoryUsage().arrayBuffers;
      expect(readRegularFileBounded(join(boundDir, 'ok.txt'), 128 * 1024 * 1024)).toBe('hello');
      expect(process.memoryUsage().arrayBuffers - abBefore).toBeLessThan(10 * 1024 * 1024);
      expect(readRegularFileBounded(join(boundDir, 'ok.txt'), 5)).toBe('hello');
      expect(() => readRegularFileBounded(join(boundDir, 'ok.txt'), 4)).toThrow(/maximum byte bound/i);
      expect(() => readRegularFileBounded(boundDir, 64)).toThrow(/non-regular file/i);
      symlinkSync(join(boundDir, 'ok.txt'), join(boundDir, 'link.txt'));
      expect(() => readRegularFileBounded(join(boundDir, 'link.txt'), 64)).toThrow();
      const fifoPath = join(boundDir, 'pipe.fifo');
      execFileSync('mkfifo', [fifoPath]);
      expect(() => readRegularFileBounded(fifoPath, 64)).toThrow(/non-regular file/i);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('withholds secrets, surrogate splits, and unsafe regexes across prose, overlays, and diagnostics (SEC-5)', () => {
    const screener = createScreener();
    expect(screener.prose('Normal engineering note.')).toBe('Normal engineering note.');
    expect(screener.prose(undefined)).toBeUndefined();
    expect(screener.prose('api_key=sk-live-secretvalue123456')).toBeNull();
    expect(screener.prose('line1\npassword = \n supersecret99')).toBeNull();
    expect(screener.prose('Authorization: "Bearer supersecret123"')).toBeNull();
    expect(screener.prose('{"password":"supersecret99"}')).toBeNull();
    // Suffixed credential variable names (AWS_SECRET_ACCESS_KEY, SECRET_KEY, DB_PASSWORD_PROD, etc.) must all be withheld (Claude High #1).
    for (const credLine of [
      'AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      'CLIENT_SECRET_KEY=abcdefghijklmnopqrstuvwxyz1234567890abcd',
      'JWT_SECRET_KEY=abcdefghijklmnopqrstuvwxyz1234567890abcd',
      'SECRET_KEY=abcdefghijklmnopqrstuvwxyz1234567890abcd',
      'DB_PASSWORD_PROD=abcdefghijklmnopqrstuvwxyz1234567890abcd',
      'API_KEY_PROD=abcdefghijklmnopqrstuvwxyz1234567890abcd',
      // >64-char prefixes and suffixes around secret keywords remain withheld (SEC-5, Claude R3 Med #2).
      `${'x'.repeat(80)}_PRIVATE_KEY=abcd1234efgh`,
      `${'y'.repeat(80)}_SECRET_KEY=abcd1234efgh`,
      `SECRET_KEY_${'z'.repeat(80)}=abcd1234efgh`,
      `PASSWORD_${'q'.repeat(80)}=abcd1234efgh`,
      // Common Markdown (including bold-italic), backtick, CLI-flag, and URL credential spellings (SEC-5, Claude #4 / F3 / R3-1..R3-2 / R4-1 / Neon R2-F6).
      '**password**: supersecret99',
      '**password:** supersecret99',
      '_**password**_: supersecret99',
      '- _**API key**_: sk-live-9876543210',
      '_`password`_: supersecret99',
      '**Token:** supersecret99',
      '- **Token**: `supersecret99`',
      '_**Token**_: supersecret99',
      '- **API key:** sk-live-9876543210',
      '`password:` supersecret99',
      '**api_key:** sk-live-9876543210',
      '*password:* supersecret99',
      '__secret:__ supersecret99',
      '__api_key__: sk-live-9876543210',
      '"password"""": supersecret99',
      'Use `Bearer eyJhbGciOiJIUzI1NiJ9_secret` to call the API',
      'curl --password supersecret99 https://example.internal',
      'curl --opts run(--password supersecret99) https://example.internal',
      'curl --cmd=exec:--password supersecret99 https://example.internal',
      'curl --password --supersecret99 https://example.internal',
      'curl --token supersecret99 https://example.internal',
      'curl --token=supersecret99 https://example.internal',
      'psql --api-key=sk-live-9876543210',
      'postgres://alice:supersecret99@db.internal:5432/app',
      'redis://:redispass999@cache.internal:6379/0',
      // Monotonic SEC-5 preservation: parenthesized/bracketed/backtick-terminated values previously matched by SECRET_KV_RE stay withheld.
      'password: (abc)',
      'secret: `abc`',
    ]) {
      expect(screener.prose(credLine)).toBeNull();
    }
    // Normal prose mentioning flags without values or URLs without credentials stays admitted.
    expect(screener.prose('Use https://example.internal/docs for setup.')).toBe('Use https://example.internal/docs for setup.');
    expect(screener.prose('Pass --token --help to inspect options.')).toBe('Pass --token --help to inspect options.');
    // Linear-time SEC-5 detectors complete fast on pathological repeated-keyword, repeated-flag, underscore, quote, and whitespace inputs (Claude Med #1 / R3 Med #2 / F2 / R3-2 / R4-1 / Neon R2-F1).
    const tSec0 = performance.now();
    expect(screener.prose('secret'.repeat(9900))).toBe('secret'.repeat(9900));
    expect(screener.prose(`${'a'.repeat(29000)}secret${'a'.repeat(29000)}`)).toBe(`${'a'.repeat(29000)}secret${'a'.repeat(29000)}`);
    expect(screener.prose(`--${'secret-'.repeat(8400)}`)).toBe(`--${'secret-'.repeat(8400)}`);
    expect(screener.prose(` \t--${'secret-'.repeat(8400)}\r\nx`)).toBe(`--${'secret-'.repeat(8400)}\nx`);
    expect(screener.prose(`--${'token-'.repeat(8400)} x`)).toBe(`--${'token-'.repeat(8400)} x`);
    expect(screener.prose('--a '.repeat(14000))).toBe('--a '.repeat(14000).trim());
    expect(screener.prose('_'.repeat(59000))).toBe('_'.repeat(59000));
    expect(screener.prose(`password${'_'.repeat(59000)}`)).toBe(`password${'_'.repeat(59000)}`);
    expect(screener.prose(`password*${'_'.repeat(59000)}`)).toBe(`password*${'_'.repeat(59000)}`);
    expect(screener.prose(`password:${' '.repeat(59000)}`)).toBe('password:');
    expect(screener.prose(`password:${'"'.repeat(59000)}`)).toBe(`password:${'"'.repeat(59000)}`);
    expect(screener.prose(`api_key${'*'.repeat(59000)}`)).toBe(`api_key${'*'.repeat(59000)}`);
    expect(performance.now() - tSec0).toBeLessThan(250);
    // Normalization idempotence: 56,000-char tab-indented prose expanding past 60,000 chars is withheld on first pass so readmission never flips digest/marker (R4-12).
    const tabExpanded = `a${'\t'.repeat(20_000)}${'a'.repeat(35_999)}`;
    expect(tabExpanded.length).toBe(56_000);
    expect(screener.prose(tabExpanded)).toBeNull();
    const tabWithinLimit = `a${'\t'.repeat(1_000)}${'a'.repeat(56_999)}\r\n`;
    const firstAdmitted = screener.prose(tabWithinLimit);
    expect(typeof firstAdmitted).toBe('string');
    expect(screener.prose(firstAdmitted)).toBe(firstAdmitted);
    // Surrogate-safe truncation prevents false-positive SEC-5 redaction of emoji straddling max length (Neon F-08).
    const emojiAt300 = `${'a'.repeat(299)}🚀 trailing message`;
    expect(sliceCodeUnitsSafe(emojiAt300, 300)).toBe('a'.repeat(299));
    expect(sanitizeDiagnostic(new Error(emojiAt300))).toBe('a'.repeat(299));
    expect(screener.prose('<script>alert(1)</script>')).toBeNull();
    expect(screener.short('bad\uD800surrogate')).toBeNull();
    expect(screener.id('<img src=x onerror=alert(1)>')).toBeNull();
    expect(screener.id('proj-1.2')).toBe('proj-1.2');
    expect(screener.title('Bearer abcdefghijklmnopqrstuvwxyz').withheld).toBe(true);
    expect(screener.title('').missing).toBe(true);

    // Overlay screening withholds secrets across every text field, normalizes partial capability, and emits non-secret warnings for dropped regexes (R2-03 / Claude #4 / Claude #9).
    const warnings: string[] = [];
    const screenedOv = screenOverlay(
      {
        projectName: 'api_key=sk-overlaysecret12345',
        areas: [{ name: 'UnsafeArea', pattern: '((a+))+$' }],
        bets: [{ title: 't', why: 'password=secret12345', goal: 'Bearer secretgoal9999', was: ['ok-1', 'ok-1'], next: [], risk: [], focus: 'ok-1', test: 'ok', cost: 'ok' }],
        guidance: { 'ok-1': { title: 'ok', ask: 'secret=secretask9999', after: 'ok' } },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        capability: { pattern: 'C[0-9]+' } as any,
      },
      createScreener(),
      { onWarning: (m) => warnings.push(m) },
    );
    expect(screenedOv.projectName).toBe('Project (name withheld)');
    expect(screenedOv.areas?.[0]?.pattern).toBeUndefined();
    expect(warnings.some((w) => /safe-regex guard/i.test(w))).toBe(true);
    expect(warnings.every((w) => !w.includes('((a+))+$'))).toBe(true);
    expect(screenedOv.bets?.[0]?.why).toBe('Withheld by screening');
    expect(screenedOv.bets?.[0]?.goal).toBe('Goal withheld by screening');
    expect(screenedOv.bets?.[0]?.was).toEqual(['ok-1']);
    expect(screenedOv.guidance?.['ok-1']?.ask).toBe('Withheld by screening');
    expect(screenedOv.capability?.names).toEqual({});

    // Overlay dictionary canonicalization and conflicting case-equivalent capability.names warning (VIS-7 / R5-14).
    const capWarnings: string[] = [];
    const ovDet1 = screenOverlay(
      {
        guidance: { 'b-1': { title: 'B', ask: 'ask b', after: 'after b' }, 'a-1': { title: 'A', ask: 'ask a', after: 'after a' } },
        capability: { pattern: 'c[0-9]+', names: { c1: 'Other', C1: 'Test' } },
        syntheticUsage: {
          label: 'Demo',
          note: 'Synthetic',
          rates: { 'z-mod': [2, 6, 0.2, 1], 'a-mod': [1, 3, 0.1, 0.5] },
          events: [],
        },
      },
      createScreener(),
      { onWarning: (m) => capWarnings.push(m) },
    );
    const ovDet2 = screenOverlay(
      {
        guidance: { 'a-1': { title: 'A', ask: 'ask a', after: 'after a' }, 'b-1': { title: 'B', ask: 'ask b', after: 'after b' } },
        capability: { pattern: 'c[0-9]+', names: { C1: 'Test', c1: 'Other' } },
        syntheticUsage: {
          label: 'Demo',
          note: 'Synthetic',
          rates: { 'a-mod': [1, 3, 0.1, 0.5], 'z-mod': [2, 6, 0.2, 1] },
          events: [],
        },
      },
      createScreener(),
    );
    expect(JSON.stringify(ovDet1)).toBe(JSON.stringify(ovDet2));
    expect(ovDet1.capability?.names).toEqual({ C1: 'Test' });
    expect(Object.keys(ovDet1.guidance ?? {})).toEqual(['a-1', 'b-1']);
    expect(Object.keys(ovDet1.syntheticUsage?.rates ?? {})).toEqual(['a-mod', 'z-mod']);
    expect(capWarnings.some((w) => /case-equivalent/i.test(w))).toBe(true);

    // Whitespace-equivalent syntheticUsage.rates keys resolve deterministically with warning, and withheld tool names stay explicit null (ASR-04 / Neon F-4 / F-5).
    const rateWarnings: string[] = [];
    const rateOvA = screenOverlay(
      {
        syntheticUsage: {
          label: 'Demo',
          note: 'Synthetic',
          rates: { 'Model A': [1, 2, 0.1, 0.2], 'Model  A': [9, 9, 0.9, 0.9] },
          events: [{ kind: 'tool', tool: 'api_key=sk-secret999999', outcome: 'succeeded' }],
        },
      },
      createScreener(),
      { onWarning: (m) => rateWarnings.push(m) },
    );
    const rateOvB = screenOverlay(
      {
        syntheticUsage: {
          label: 'Demo',
          note: 'Synthetic',
          rates: { 'Model  A': [9, 9, 0.9, 0.9], 'Model A': [1, 2, 0.1, 0.2] },
          events: [{ kind: 'tool', tool: 'api_key=sk-secret999999', outcome: 'succeeded' }],
        },
      },
      createScreener(),
    );
    expect(JSON.stringify(rateOvA)).toBe(JSON.stringify(rateOvB));
    expect(rateOvA.syntheticUsage?.rates).toEqual({ 'Model A': [9, 9, 0.9, 0.9] });
    expect(rateOvA.syntheticUsage?.events[0]).toEqual({ kind: 'tool', tool: null, outcome: 'succeeded' });
    expect(rateWarnings.some((w) => /syntheticUsage\.rates/i.test(w))).toBe(true);
  });

  it('normalizes Beads issues with count cross-checks, malformed link separation, and epoch cutoffs', () => {
    // Beads normalization: undated closed item stays undated (no epoch/updated_at fallback), unresolvedRequires tracked per item,
    // `constructor` ID is prototype-safe, and duplicate/malformed rows mark populationComplete=false (R2-08, R2-11, R2-16, R2-17).
    const sc2 = createScreener();
    const norm = normalizeBeadsIssues(
      [
        { id: '<img src=x onerror=alert(1)>', title: 'Evil ID', status: 'open' },
        { id: 'ok-1', title: 'Valid item', status: 'open', labels: ['', '   ', 'api_key=sk-1234567890', 'core'], dependencies: [{ type: 'blocks', depends_on_id: 'missing-ext' }] },
        { id: 'ok-1', title: 'Duplicate row', status: 'open' },
        { id: 'closed-nodate', title: 'Closed without date', status: 'closed', updated_at: '2026-12-09T00:00:00Z' },
        { id: 'constructor', title: 'Prototype key ID', status: 'open' },
      ],
      new Set(['ok-1']),
      sc2,
      { tracker: 'fixture' },
    );
    expect(norm.items.map((i) => i.id)).toEqual(['closed-nodate', 'constructor', 'ok-1']);
    expect(norm.populationComplete).toBe(false);
    expect(norm.trackerStatus).toBe('partial');
    expect(norm.items.find((i) => i.id === 'closed-nodate')?.closed).toBeUndefined();
    expect(norm.items.find((i) => i.id === 'closed-nodate')?.updated).toBe('2026-12-09T00:00:00.000Z');
    expect(norm.items.find((i) => i.id === 'ok-1')?.nativeKind).toBe('beads-item');
    expect(norm.items.find((i) => i.id === 'ok-1')?.unresolvedRequires).toBe(1);
    const roundtrip = JSON.parse(JSON.stringify(norm.details['ok-1']!.labels)) as Array<string | null>;
    expect(roundtrip).toEqual(['core', null]);

    // Independent tracker count disagreement marks population incomplete/partial (R3-11 / trajectory/SKILL.md).
    const countMismatch = normalizeBeadsIssues(
      [{ id: 'ok-1', title: 'Valid item', status: 'open' }],
      new Set(['ok-1']),
      sc2,
      { tracker: 'fixture', reportedCount: 5 },
    );
    expect(countMismatch.populationComplete).toBe(false);
    expect(countMismatch.trackerStatus).toBe('partial');
    expect(countMismatch.trackerReason).toMatch(/disagrees/i);

    const ghCountMismatch = normalizeGitHubItems(
      [{ number: 1, title: 'Only one returned', state: 'OPEN' }],
      [],
      sc2,
      { tracker: 'fixture', reportedIssueCount: 10, reportedPrCount: 0 },
    );
    expect(ghCountMismatch.populationComplete).toBe(false);
    expect(ghCountMismatch.trackerStatus).toBe('partial');
    expect(ghCountMismatch.trackerReason).toMatch(/10 issues vs 1 returned/i);

    // Structurally empty Beads nested dependency/history objects (including bare `{}`) are flagged malformed instead of manufacturing certainty (R4-11 / R5-05).
    const malformedNested = normalizeBeadsIssues(
      [{ id: 'ok-1', title: 'Valid item', status: 'open', dependencies: [{ type: 'blocks' }, {}] }],
      new Set(['ok-1']),
      sc2,
      { tracker: 'fixture', eventsById: { 'ok-1': [{}] }, commentsById: { 'ok-1': [{}] } },
    );
    expect(malformedNested.dependenciesCollected).toBe(false);
    expect(malformedNested.historyCollected).toBe(false);
    expect(malformedNested.details['ok-1']!.events).toEqual([]);
    expect(malformedNested.details['ok-1']!.comments).toEqual([]);
    const emptyDepOnly = normalizeBeadsIssues(
      [{ id: 'ok-1', title: 'Valid item', status: 'open', dependencies: [{}] }],
      new Set(['ok-1']),
      sc2,
      { tracker: 'fixture' },
    );
    expect(emptyDepOnly.dependenciesCollected).toBe(false);
    // Malformed dependency degrades dependenciesCollected & trackerStatus without falsely invalidating item-census populationComplete (Codex R1-07).
    expect(emptyDepOnly.populationComplete).toBe(true);
    expect(emptyDepOnly.trackerStatus).toBe('partial');

    // Self-blocking Beads dependency is recorded as malformed dependency evidence, withholding positive readiness and Complete RDF coverage (R5-05).
    const selfDep = normalizeBeadsIssues(
      [{ id: 'self-1', title: 'Self blocking item', status: 'open', dependencies: [{ type: 'blocks', depends_on_id: 'self-1' }] }],
      new Set(['self-1']),
      createScreener(),
      { tracker: 'fixture' },
    );
    expect(selfDep.dependenciesCollected).toBe(false);
    expect(selfDep.populationComplete).toBe(true);
    expect(selfDep.trackerStatus).toBe('partial');
    expect(selfDep.trackerReason).toMatch(/malformed dependency/i);
    const selfDepSnap = {
      schema: 'trajectory-snapshot/v1' as const,
      project: { id: '5'.repeat(64), name: 'self-dep', tracker: 'beads' },
      sha: 'a'.repeat(40),
      at: '2026-12-20T00:00:00.000Z',
      areas: ['Core'],
      areaSource: 'auto-derived' as const,
      items: selfDep.items,
      details: selfDep.details,
      gitrefs: {},
      coverage: {
        trackerStatus: selfDep.trackerStatus,
        trackerReason: selfDep.trackerReason,
        populationComplete: selfDep.populationComplete,
        dependenciesCollected: selfDep.dependenciesCollected,
        gitStatus: 'read' as const,
        totalCommitsScanned: 1,
        commitsMatchingItems: 0,
        itemsWithCommits: 0,
        totalItems: 1,
        withheldFields: 0,
        withheldTitles: 0,
        unresolvedRequiresCount: 0,
        historyCollected: false,
        historySkippedReason: 'flag' as const,
      },
    };
    expect(toSiteContract(selfDepSnap).entities[0]?.facts.state).toBe('unknown');
    expect(exportProfile02(selfDepSnap).coverage).toBe('Partial');

    // Unrecognized Beads statuses normalize to 'unknown' while retaining raw screened trackerState, preventing false blocking/clearance claims (R5-06).
    const unmappedBeads = normalizeBeadsIssues(
      [
        { id: 'ambig', title: 'Unmapped state item', status: 'unmapped' },
        { id: 'dep-open', title: 'Open dependent', status: 'open', dependencies: [{ type: 'blocks', depends_on_id: 'ambig' }] },
        { id: 'norm-open', title: 'Uppercase recognized', status: 'OPEN' },
      ],
      new Set(['dep-open', 'norm-open']),
      createScreener(),
      { tracker: 'fixture' },
    );
    expect(unmappedBeads.items.find((i) => i.id === 'ambig')?.status).toBe('unknown');
    expect(unmappedBeads.items.find((i) => i.id === 'ambig')?.trackerState).toBe('unmapped');
    expect(unmappedBeads.items.find((i) => i.id === 'norm-open')?.status).toBe('open');
    const unmappedSnap = {
      ...selfDepSnap,
      items: unmappedBeads.items,
      details: unmappedBeads.details,
      coverage: { ...selfDepSnap.coverage, trackerStatus: 'read' as const, trackerReason: undefined, dependenciesCollected: true, totalItems: 3 },
    };
    const unmappedSite = toSiteContract(unmappedSnap);
    expect(unmappedSite.headline.label).toBe('unknown');
    expect(unmappedSite.headline.text).not.toContain('ambig clears 1');
    expect(unmappedSite.entities.find((e) => e.id === 'work:bd/ambig')?.facts.state).toBe('unknown');
    expect(unmappedSite.entities.find((e) => e.id === 'work:bd/ambig')?.facts.trackerState).toBe('unmapped');
    expect(unmappedSite.entities.find((e) => e.id === 'work:bd/dep-open')?.facts.state).toBe('unknown');

    // Epoch cutoffIso is honored and equal-timestamp comments sort deterministically (Codex R1-05 / Claude R3 S-1).
    const epochCut = normalizeBeadsIssues(
      [{ id: 'ok-1', title: 'Valid item', status: 'open' }],
      new Set(['ok-1']),
      sc2,
      {
        tracker: 'fixture',
        cutoffIso: '1970-01-01T00:00:00.000Z',
        commentsById: { 'ok-1': [{ author: 'alice', created_at: '2026-12-01T00:00:00Z', text: 'after epoch' }] },
      },
    );
    expect(epochCut.details['ok-1']!.comments).toEqual([]);
    const sameTsA = normalizeBeadsIssues([{ id: 'ok-1', title: 'V', status: 'open' }], new Set(['ok-1']), sc2, {
      tracker: 'fixture',
      commentsById: {
        'ok-1': [
          { author: 'b', created_at: '2026-12-01T00:00:00Z', text: 'second' },
          { author: 'a', created_at: '2026-12-01T00:00:00Z', text: 'first' },
        ],
      },
    });
    const sameTsB = normalizeBeadsIssues([{ id: 'ok-1', title: 'V', status: 'open' }], new Set(['ok-1']), sc2, {
      tracker: 'fixture',
      commentsById: {
        'ok-1': [
          { author: 'a', created_at: '2026-12-01T00:00:00Z', text: 'first' },
          { author: 'b', created_at: '2026-12-01T00:00:00Z', text: 'second' },
        ],
      },
    });
    expect(sameTsA.details['ok-1']!.comments).toEqual(sameTsB.details['ok-1']!.comments);

    // Conflicting parent-child links and conflicting duplicate IDs are deterministic across input reversal and mark partial (Claude Med #4 / R2-07).
    const conflictA = normalizeBeadsIssues(
      [
        { id: 'p-1', title: 'Parent 1', issue_type: 'epic', status: 'open' },
        { id: 'p-2', title: 'Parent 2', issue_type: 'epic', status: 'open' },
        { id: 'c-1', title: 'Child', status: 'open', dependencies: [{ type: 'parent-child', depends_on_id: 'p-1' }, { type: 'parent-child', depends_on_id: 'p-2' }] },
        { id: 'dup-1', title: 'Alpha dup', status: 'open' },
        { id: 'dup-1', title: 'Beta dup', status: 'open' },
      ],
      new Set(),
      createScreener(),
      { tracker: 'fixture' },
    );
    const conflictB = normalizeBeadsIssues(
      [
        { id: 'dup-1', title: 'Beta dup', status: 'open' },
        { id: 'dup-1', title: 'Alpha dup', status: 'open' },
        { id: 'c-1', title: 'Child', status: 'open', dependencies: [{ type: 'parent-child', depends_on_id: 'p-2' }, { type: 'parent-child', depends_on_id: 'p-1' }] },
        { id: 'p-2', title: 'Parent 2', issue_type: 'epic', status: 'open' },
        { id: 'p-1', title: 'Parent 1', issue_type: 'epic', status: 'open' },
      ],
      new Set(),
      createScreener(),
      { tracker: 'fixture' },
    );
    expect(conflictA.items).toEqual(conflictB.items);
    expect(conflictA.items.find((i) => i.id === 'c-1')?.parent).toBeUndefined();
    expect(conflictA.dependenciesCollected).toBe(true);
    expect(conflictA.trackerStatus).toBe('partial');
    expect(conflictA.trackerReason).toMatch(/conflicting parent-child/i);

    // Nested unordered collection permutation (labels, dependencies, assignees) yields identical duplicate resolution in Beads & GitHub (R3-02 / S-02).
    const nestedDupBeads1 = normalizeBeadsIssues(
      [
        { id: 'd-1', title: 'A', status: 'open', labels: ['a', 'z'], dependencies: [{ type: 'blocks', depends_on_id: 'x1' }, { type: 'blocks', depends_on_id: 'x2' }] },
        { id: 'd-1', title: 'B', status: 'open', labels: ['m'] },
      ],
      new Set(),
      createScreener(),
      { tracker: 'fixture' },
    );
    const nestedDupBeads2 = normalizeBeadsIssues(
      [
        { id: 'd-1', title: 'B', status: 'open', labels: ['m'] },
        { id: 'd-1', title: 'A', status: 'open', labels: ['z', 'a'], dependencies: [{ depends_on_id: 'x2', type: 'blocks' }, { depends_on_id: 'x1', type: 'blocks' }] },
      ],
      new Set(),
      createScreener(),
      { tracker: 'fixture' },
    );
    expect(nestedDupBeads1.items).toEqual(nestedDupBeads2.items);
    expect(nestedDupBeads1.details).toEqual(nestedDupBeads2.details);

    const nestedDupGh1 = normalizeGitHubItems(
      [
        { number: 7, title: 'A', state: 'OPEN', labels: [{ name: 'a' }, { name: 'z' }], assignees: [{ login: 'u1' }, { login: 'u2' }] },
        { number: 7, title: 'B', state: 'OPEN', labels: [{ name: 'm' }] },
      ],
      [],
      createScreener(),
      { tracker: 'fixture' },
    );
    const nestedDupGh2 = normalizeGitHubItems(
      [
        { number: 7, title: 'B', state: 'OPEN', labels: [{ name: 'm' }] },
        { number: 7, title: 'A', state: 'OPEN', labels: [{ name: 'z' }, { name: 'a' }], assignees: [{ login: 'u2' }, { login: 'u1' }] },
      ],
      [],
      createScreener(),
      { tracker: 'fixture' },
    );
    expect(nestedDupGh1.items).toEqual(nestedDupGh2.items);
    expect(nestedDupGh1.details).toEqual(nestedDupGh2.details);

    // Multi-parent ambiguity checks ALL distinct parent targets (including 1 local + 1 external and 2 external; R3-03).
    const extMultiParent = normalizeBeadsIssues(
      [
        { id: 'p-local', title: 'Local parent', issue_type: 'epic', status: 'open' },
        { id: 'c-mix', title: 'Mixed local+ext', status: 'open', dependencies: [{ type: 'parent-child', depends_on_id: 'p-local' }, { type: 'parent-child', depends_on_id: 'p-ext' }] },
        { id: 'c-ext2', title: 'Two ext parents', status: 'open', dependencies: [{ type: 'parent-child', depends_on_id: 'ext-1' }, { type: 'parent-child', depends_on_id: 'ext-2' }] },
        { id: 'c-dup', title: 'Repeated identical local', status: 'open', dependencies: [{ type: 'parent-child', depends_on_id: 'p-local' }, { type: 'parent-child', depends_on_id: 'p-local' }] },
      ],
      new Set(),
      createScreener(),
      { tracker: 'fixture' },
    );
    expect(extMultiParent.items.find((i) => i.id === 'c-mix')?.parent).toBeUndefined();
    expect(extMultiParent.items.find((i) => i.id === 'c-ext2')?.parent).toBeUndefined();
    expect(extMultiParent.items.find((i) => i.id === 'c-dup')?.parent).toBe('p-local');
    expect(extMultiParent.trackerStatus).toBe('partial');
    expect(extMultiParent.dependenciesCollected).toBe(true);
    expect(extMultiParent.trackerReason).toContain('2 item(s) had conflicting parent-child links');

    // History cutoff applies BEFORE 500-entry truncation AND preserves sub-millisecond ordering (R2-12 / S-04).
    const postCutoffNoise = Array.from({ length: 500 }, (_, i) => ({
      author: 'later',
      created_at: new Date(Date.parse('2026-12-12T00:00:00.000Z') + i * 1000).toISOString(),
      text: `after-${i}`,
    }));
    const cutoffBeforeCap = normalizeBeadsIssues([{ id: 'h-1', title: 'H', status: 'open' }], new Set(), createScreener(), {
      tracker: 'fixture',
      cutoffIso: '2026-12-10T00:00:00.000Z',
      commentsById: {
        'h-1': [{ author: 'early', created_at: '2026-12-09T00:00:00.000Z', text: 'must survive' }, ...postCutoffNoise],
      },
    });
    expect(cutoffBeforeCap.details['h-1']!.comments.map((c) => c.text)).toEqual(['must survive']);

    const sameMsComments = Array.from({ length: 501 }, (_, i) => ({
      author: 'a',
      created_at: `2026-12-09T00:00:00.000${String(i).padStart(6, '0')}Z`,
      text: i === 500 ? '000-newest-lex-smallest' : `zzz-${String(i).padStart(3, '0')}`,
    }));
    const subMsKept = normalizeBeadsIssues([{ id: 'h-2', title: 'H2', status: 'open' }], new Set(), createScreener(), {
      tracker: 'fixture',
      commentsById: { 'h-2': [...sameMsComments].reverse() },
    });
    expect(subMsKept.details['h-2']!.comments).toHaveLength(500);
    expect(subMsKept.details['h-2']!.comments.at(-1)?.text).toBe('000-newest-lex-smallest');

    // Beads conditional-blocks / waits-for degrade dependenciesCollected to false, and self/external parents disclose partial hierarchy (Claude #3 / ASR-08).
    const condBeads = normalizeBeadsIssues(
      [
        { id: 'cb-1', title: 'Prereq', status: 'open' },
        { id: 'cb-2', title: 'Conditional child', status: 'open', dependencies: [{ type: 'conditional-blocks', depends_on_id: 'cb-1' }] },
        { id: 'cb-3', title: 'Waits-for child', status: 'open', dependencies: [{ type: 'waits-for', depends_on_id: 'cb-1' }] },
      ],
      new Set(),
      createScreener(),
      { tracker: 'fixture' },
    );
    expect(condBeads.dependenciesCollected).toBe(false);
    expect(condBeads.trackerStatus).toBe('partial');
    expect(condBeads.trackerReason).toMatch(/conditional-blocks\/waits-for/i);

    const parentEdgeBeads = normalizeBeadsIssues(
      [
        { id: 'sp-1', title: 'Self parent', status: 'open', dependencies: [{ type: 'parent-child', depends_on_id: 'sp-1' }] },
        { id: 'ep-1', title: 'External parent', status: 'open', dependencies: [{ type: 'parent-child', depends_on_id: 'missing-epic-9' }] },
      ],
      new Set(),
      createScreener(),
      { tracker: 'fixture' },
    );
    expect(parentEdgeBeads.items.find((i) => i.id === 'sp-1')?.parent).toBeUndefined();
    expect(parentEdgeBeads.items.find((i) => i.id === 'ep-1')?.parent).toBeUndefined();
    expect(parentEdgeBeads.trackerStatus).toBe('partial');
    expect(parentEdgeBeads.trackerReason).toMatch(/self-referential parent-child/i);
    expect(parentEdgeBeads.trackerReason).toMatch(/parent-child link.*outside/i);

    // buildSafeBeadsEnv scrubs inherited Beads DB/dir/database env overrides so another repo's database can never bleed in (Claude #1 / F4).
    const safeBeadsEnv = buildSafeBeadsEnv('/tmp/repo-b', {
      PATH: '/usr/bin',
      BEADS_DIR: '/tmp/repo-a/.beads',
      BEADS_DB: '/tmp/repo-a/.beads/beads.db',
      BEADS_DATABASE: 'repo_a',
      BEADS_DOLT_DATA_DIR: '/tmp/repo-a/dolt',
      BEADS_DOLT_SERVER_DATABASE: 'repo_a_dolt',
      BD_DIR: '/tmp/repo-a/.beads',
      BD_DB: '/tmp/repo-a/.beads/beads.db',
    });
    expect(safeBeadsEnv['BEADS_DIR']).toBeUndefined();
    expect(safeBeadsEnv['BEADS_DB']).toBeUndefined();
    expect(safeBeadsEnv['BEADS_DATABASE']).toBeUndefined();
    expect(safeBeadsEnv['BEADS_DOLT_DATA_DIR']).toBeUndefined();
    expect(safeBeadsEnv['BEADS_DOLT_SERVER_DATABASE']).toBeUndefined();
    expect(safeBeadsEnv['BD_DIR']).toBeUndefined();
    expect(safeBeadsEnv['BD_DB']).toBeUndefined();
    // Collector trackerReason never exposes internal SEC-5 governance codes (Codex R2-13).
    expect(norm.trackerReason ?? '').not.toContain('SEC-5');
  });

  it('re-screens imported snapshots via strict allowlist and recomputes canonical digests', () => {
    // Imported snapshot strict allowlist re-screening (ZERO object spreads, R3-04 / R4-06 / R4-07 / R5-07 / R5-08):
    // strips unexpected keys, verifies subject-to-item matching, distinguishes missing/unrelated vs withheld subjects,
    // deduplicates item.refs, and recomputes canonical digest over admitted content!
    const syn = buildSyntheticSnapshot(5);
    const fakeSha = 'a'.repeat(40);
    const unrelatedSha = 'b'.repeat(40);
    const blankSha = 'c'.repeat(40);
    const validSha = 'd'.repeat(40);
    const firstId = syn.items[0]!.id;
    syn.digest = '0'.repeat(64);
    syn.gitrefs[fakeSha] = { time: '2026-12-02T00:00:00.000Z', subject: 'api_key=sk-withheld_git_subj_999' };
    syn.gitrefs[unrelatedSha] = { time: '2026-12-02T00:01:00.000Z', subject: 'chore: unrelated commit without any ID' };
    syn.gitrefs[blankSha] = { time: '2026-12-02T00:02:00.000Z', subject: '' };
    syn.gitrefs[validSha] = { time: '2026-12-02T00:03:00.000Z', subject: `feat: implement ${firstId} cleanly` };
    syn.items[0]!.refs = [fakeSha, unrelatedSha, blankSha, validSha, validSha];
    syn.coverage.commitsMatchingItems = 4;
    syn.coverage.itemsWithCommits = 1;
    syn.project.name = 'Bearer leaked_import_token_999';
    syn.items[0]!.nativeKind = 'api_key=sk-nativekind999';
    syn.items[0]!.old = 'password=leaked_old_999';
    syn.items[0]!.tracker = 'Bearer leaked_tracker_999';
    syn.items[0]!.titleWithheld = true;
    syn.items[0]!.titleMissing = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (syn.items[0] as any).extraSecret = 'api_key=sk-extra_item_999';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (syn as any).topSecret = 'api_key=sk-extra_top_999';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (syn.coverage as any).historyCollected = 'api_key=sk-hist_flag_999';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (syn.coverage as any).historySkippedReason = 'api_key=sk-hist_reason_999';
    syn.details[firstId]!.description = 'password=leaked_import_pw';
    syn.details[firstId]!.events = [
      { type: 'updated', time: '2026-12-02T00:00:00.000Z', actor: 'alice', fields: ['api_key=sk-field_leak_999', 'status'] },
    ];
    const reScreened = screenImportedSnapshot(syn);
    const reJson = JSON.stringify(reScreened);
    expect(reScreened.project.name).toBe('Project (name withheld)');
    expect(reScreened.details[firstId]!.description).toBeNull();
    expect(reScreened.items[0]!.titleWithheld).toBe(true);
    expect(reScreened.items[0]!.titleMissing).toBeUndefined();
    expect(reScreened.coverage.historyCollected).toBe(false);
    expect(reScreened.coverage.historySkippedReason).toBeUndefined();
    expect(reScreened.gitrefs[fakeSha]).toBeUndefined();
    expect(reScreened.gitrefs[unrelatedSha]).toBeUndefined();
    expect(reScreened.gitrefs[blankSha]).toBeUndefined();
    expect(reScreened.gitrefs[validSha]?.subject).toContain(firstId);
    expect(reScreened.items[0]!.refs).toEqual([validSha]);
    expect(reScreened.coverage.commitsMatchingItems).toBe(1);
    expect(reScreened.coverage.itemsWithCommits).toBe(1);
    expect(reScreened.coverage.gitStatus).toBe('partial');
    // Only the withheld subject counts as withheldCommitSubjects (blank & unrelated are NOT counted as withheld!), and gitReason omits internal SEC-5 codes (Codex R2-13).
    expect(reScreened.coverage.withheldCommitSubjects).toBe(1);
    expect(reScreened.coverage.gitReason ?? '').not.toContain('SEC-5');
    // Recomputed canonical digest overwrote tampered '0'.repeat(64) (R5-08).
    expect(reScreened.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(reScreened.digest).not.toBe('0'.repeat(64));
    expect(reJson).not.toContain('leaked_import_token_999');
    expect(reJson).not.toContain('sk-nativekind999');
    expect(reJson).not.toContain('leaked_old_999');
    expect(reJson).not.toContain('leaked_tracker_999');
    expect(reJson).not.toContain('sk-extra_item_999');
    expect(reJson).not.toContain('sk-extra_top_999');
    expect(reJson).not.toContain('sk-field_leak_999');
    expect(reJson).not.toContain('leaked_import_pw');
    expect(reJson).not.toContain('sk-hist_flag_999');
    expect(reJson).not.toContain('sk-hist_reason_999');
    expect(reJson).not.toContain('sk-withheld_git_subj_999');

    // Imported snapshot with an unrecognized status normalizes status & item.old canonically while preserving screened trackerState (R5-06 / Neon F-6).
    const unmappedImport = buildSyntheticSnapshot(1);
    unmappedImport.items[0]!.status = 'custom_legacy_state';
    unmappedImport.items[0]!.old = 'CLOSED';
    unmappedImport.items[0]!.trackerState = undefined;
    const admittedUnmapped = screenImportedSnapshot(unmappedImport);
    expect(admittedUnmapped.items[0]!.status).toBe('unknown');
    expect(admittedUnmapped.items[0]!.old).toBe('closed');
    expect(admittedUnmapped.items[0]!.trackerState).toBe('custom_legacy_state');
    const weirdOldImport = buildSyntheticSnapshot(1);
    weirdOldImport.items[0]!.old = 'custom_prior_state';
    expect(screenImportedSnapshot(weirdOldImport).items[0]!.old).toBe('unknown');
  });

  it('inspects Git HEAD states cleanly and matches commit subjects across separators', async () => {
    // Commit token matching: slashes, colons, non-numeric suffixes (Claude #7, R2-18).
    const known = new Set(['syz-12', 'a-1', 'a-2', 'ns:123', 'gh-42']);
    const lowMap = new Map<string, string | null>([...known].map((id) => [id.toLowerCase(), id]));
    expect([...matchSubjectItemIds('Merge feat/syz-12 into main', known, lowMap, false)]).toEqual(['syz-12']);
    expect([...matchSubjectItemIds('Combine a-1/a-2 and ns:123', known, lowMap, false)].sort()).toEqual(['a-1', 'a-2', 'ns:123']);
    expect([...matchSubjectItemIds('Reference #42abc should not match #42', known, lowMap, true)]).toEqual(['gh-42']);
    expect([...matchSubjectItemIds('Only #42abc here', known, lowMap, true)]).toEqual([]);

    const root = mkdtempSync(join(tmpdir(), 'traj-git-head-'));
    try {
      const nonRepo = join(root, 'not-a-repo');
      mkdirSync(nonRepo);
      const nonRepoHead = await inspectGitHead(nonRepo);
      expect(nonRepoHead.isGitRepo).toBe(false);
      expect(nonRepoHead.headStatus).toBe('absent');

      // Unborn HEAD (empty git repo) -> isGitRepo: true, headStatus: 'absent' (R3-15 / R4-14).
      const unbornRepo = join(root, 'unborn-repo');
      mkdirSync(unbornRepo);
      execFileSync('git', ['init', '-b', 'main'], { cwd: unbornRepo, encoding: 'utf8' });
      const unbornHead = await inspectGitHead(unbornRepo);
      expect(unbornHead.isGitRepo).toBe(true);
      expect(unbornHead.headStatus).toBe('absent');

      // Corrupt branch ref pointing to a missing commit object -> headStatus: 'unreadable' AND secret-shaped branch name never leaks into headReason (R4-14 / R5-01 / Neon #1)!
      const corruptRepo = join(root, 'corrupt-head-repo');
      mkdirSync(corruptRepo);
      const secretBranch = 'ghp_1234567890abcdefghijklmnopqrstuvwxyz';
      execFileSync('git', ['init', '-b', secretBranch], { cwd: corruptRepo, encoding: 'utf8' });
      writeFileSync(join(corruptRepo, '.git', 'refs', 'heads', secretBranch), `${'deadbeef'.repeat(5)}\n`);
      const corruptHead = await inspectGitHead(corruptRepo);
      expect(corruptHead.isGitRepo).toBe(true);
      expect(corruptHead.headStatus).toBe('unreadable');
      expect(corruptHead.headReason ?? '').not.toContain(secretBranch);

      const repo = createTempGitRepo(root);
      // Bare clone inspection succeeds cleanly (`bare-retry` to `--absolute-git-dir`, R3-15).
      const bareClone = join(root, 'cloned-bare.git');
      execFileSync('git', ['clone', '--bare', repo, bareClone], { encoding: 'utf8' });
      const bareHead = await inspectGitHead(bareClone);
      expect(bareHead.isGitRepo).toBe(true);
      expect(bareHead.headStatus).toBe('read');
      expect(bareHead.sha).toMatch(/^[0-9a-f]{40}$/);

      // Unreadable Git directory reports remoteStatus: 'unreadable', auto tracker reports trackerStatus: 'unreadable' (never 'absent'),
      // explicit --tracker github explains Git unreadable (never origin "none"), and unavailable tracker warns when editorial bets are omitted (Claude #2 / Claude low).
      const brokenGitDir = join(root, 'broken-git-repo');
      mkdirSync(brokenGitDir, { recursive: true });
      writeFileSync(join(brokenGitDir, '.git'), 'gitdir: /nonexistent/broken/gitdir\n');
      const brokenHead = await inspectGitHead(brokenGitDir);
      expect(brokenHead.remoteStatus).toBe('unreadable');
      const brokenWarnings: string[] = [];
      const brokenSnap = await buildSnapshot({
        repoPath: brokenGitDir,
        tracker: 'auto',
        overlay: { bets: [{ title: 'B', why: 'w', goal: 'g', focus: 'x', was: [], next: [], risk: [], test: 't', cost: 'c' }] },
        onWarning: (w) => brokenWarnings.push(w),
      });
      expect(brokenSnap.coverage.trackerStatus).toBe('unreadable');
      expect(brokenSnap.coverage.trackerReason).not.toMatch(/No GitHub remote detected/i);
      expect(brokenWarnings.some((w) => /editorial bet\(s\).*omitted/i.test(w))).toBe(true);
      await expect(buildSnapshot({ repoPath: brokenGitDir, tracker: 'github' })).rejects.toThrow(/unreadable/i);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('builds deterministic snapshots with overlay-preserving auto-since, ordered-batch history, and comparable --since guards', async () => {
    const root = mkdtempSync(join(tmpdir(), 'traj-cli-'));
    try {
      const repo = createTempGitRepo(root);

      const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
      // Add three commits referencing proj-1 with distinct timestamps so Git log order differs from lexical SHA order (Claude R3 Med #1 / Codex R3-01).
      for (const idx of [1, 2, 3]) {
        writeFileSync(join(repo, `c${idx}.txt`), `commit ${idx}\n`);
        git('add', `c${idx}.txt`);
        execFileSync('git', ['commit', '-m', `feat: step ${idx} for proj-1`], {
          cwd: repo,
          encoding: 'utf8',
          env: {
            ...process.env,
            GIT_COMMITTER_DATE: `2026-12-0${idx}T12:00:00Z`,
            GIT_AUTHOR_DATE: `2026-12-0${idx}T12:00:00Z`,
          },
        });
      }
      // Add a commit whose subject contains BOTH an ID and a secret -> must NOT link to the item AND records withheldCommitSubjects (R2-18 / R3-19).
      writeFileSync(join(repo, 'secret-note.txt'), 'x\n');
      git('add', 'secret-note.txt');
      git('commit', '-m', 'proj-e1 api_key=sk-supersecretvalue999');

      const fixture = {
        issues: [
          { id: 'proj-e1', title: 'Core epic', issue_type: 'epic', status: 'open', priority: 1, created_at: '2026-12-01T00:00:00Z', labels: ['core'] },
          { id: 'proj-1', title: 'Implement core reader', issue_type: 'feature', status: 'open', priority: 2, created_at: '2026-12-02T00:00:00Z', description: 'password=supersecretvalue99', dependencies: [{ type: 'parent-child', depends_on_id: 'proj-e1' }] },
          { id: 'my-project-ab1', title: 'Multi-hyphen ID item', issue_type: 'task', status: 'open', created_at: '2026-12-03T00:00:00Z' },
          { id: 'PROJ-7', title: 'Uppercase ID item', issue_type: 'task', status: 'open', created_at: '2026-12-03T00:00:00Z' },
        ],
        readyIds: ['proj-1'],
        eventsById: {
          'proj-1': Array.from({ length: 505 }, (_, i) => ({
            event_type: 'updated',
            created_at: new Date(Date.parse('2026-12-01T00:00:00.000Z') + (505 - i) * 60_000).toISOString(),
            actor: 'chron-bot',
          })),
        },
      };
      const snapA = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-10T00:00:00.000Z', fixture, withHistory: true });
      const snapA2 = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-10T00:00:00.000Z', fixture: { ...fixture, issues: [...fixture.issues].reverse() }, withHistory: true });
      const snapB = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-11T00:00:00.000Z', fixture, sinceSnapshot: snapA });
      // Explicit --since B on unchanged C must keep B.at (NOT silently fall back to A.at; R2-13).
      const snapCExplicit = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-12T00:00:00.000Z', fixture, sinceSnapshot: snapB, autoSince: false });
      const snapCAuto = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-12T00:00:00.000Z', fixture, sinceSnapshot: snapB, autoSince: true });
      expect(snapA.digest).toBe(snapA2.digest);
      // Canonical digest & Change review window round-trip identically through JSON serialization + screenImportedSnapshot even on multi-commit items (R5-08 / R3-01 / Claude R3 Med #1).
      const readmittedB = screenImportedSnapshot(JSON.parse(JSON.stringify(snapB)));
      expect(screenImportedSnapshot(JSON.parse(JSON.stringify(snapA))).digest).toBe(snapA.digest);
      expect(readmittedB.digest).toBe(snapA.digest);
      expect(snapA.items.find((i) => i.id === 'proj-1')!.refs.length).toBeGreaterThanOrEqual(4);
      expect(readmittedB.items.find((i) => i.id === 'proj-1')!.refs).toEqual(snapA.items.find((i) => i.id === 'proj-1')!.refs);
      // Simulate real on-disk auto-since rerun with changed status from snapA -> snapB -> unchanged rerun C:
      const fixtureChanged = {
        ...fixture,
        issues: fixture.issues.map((it) => (it.id === 'proj-1' ? { ...it, status: 'in_progress' } : it)),
      };
      const snapBChanged = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-11T00:00:00.000Z', fixture: fixtureChanged, sinceSnapshot: snapA, withHistory: true });
      const readmittedBChanged = screenImportedSnapshot(JSON.parse(JSON.stringify(snapBChanged)));
      const snapCRerunFromDisk = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-12T00:00:00.000Z', fixture: fixtureChanged, sinceSnapshot: readmittedBChanged, autoSince: true, withHistory: true });
      expect(snapCRerunFromDisk.previous).toBe(snapA.at);
      expect(snapCRerunFromDisk.items.find((i) => i.id === 'proj-1')?.old).toBe('open');

      // Sub-millisecond capture boundaries survive screenImportedSnapshot and chronological comparison (R3-04).
      const subMsPrior = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-10T00:00:00.000100Z', fixture, withHistory: false });
      const subMsPriorDisk = screenImportedSnapshot(JSON.parse(JSON.stringify(subMsPrior)));
      expect(subMsPriorDisk.at).toBe('2026-12-10T00:00:00.0001Z');
      const subMsCurr = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-10T00:00:00.000900Z', fixture, sinceSnapshot: subMsPriorDisk, withHistory: false });
      expect(subMsCurr.previous).toBe('2026-12-10T00:00:00.0001Z');
      expect(subMsCurr.at).toBe('2026-12-10T00:00:00.0009Z');

      // Single overlay admission records overlay withheld fields in snapshot.coverage, forwards screened overlay + warnings, and preserves auto-since window when ONLY overlay changes (R5-09 / Claude Med #3 / Med #5).
      let observedOverlay: unknown;
      const ovWarnings: string[] = [];
      const snapWithOverlay = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-12T00:00:00.000Z',
        fixture,
        withHistory: false,
        sinceSnapshot: snapB,
        autoSince: true,
        overlay: {
          projectName: 'Renamed Display Only',
          areas: [{ name: 'Bad', pattern: '((a+))+$' }],
          bets: [
            { title: 't', why: 'password=overlay_secret_999', goal: 'g', was: [], next: [], risk: [], focus: 'proj-1', test: 't', cost: 'c' },
            { title: 'missing', why: 'w', goal: 'g', was: [], next: [], risk: [], focus: 'nonexistent-9', test: 't', cost: 'c' },
          ],
        },
        onScreenedOverlay: (ov) => {
          observedOverlay = ov;
        },
        onWarning: (msg) => ovWarnings.push(msg),
      });
      expect(snapWithOverlay.coverage.withheldFields).toBeGreaterThan(snapA.coverage.withheldFields);
      expect((observedOverlay as { bets?: Array<{ why: string }> })?.bets?.[0]?.why).toBe('Withheld by screening');
      expect(ovWarnings.some((w) => /safe-regex guard/i.test(w))).toBe(true);
      expect(ovWarnings.some((w) => /focus item ID was not found/i.test(w))).toBe(true);
      // Changing only overlay projectName/areas OR rerunning with --no-history preserves the autoSince window (snapA.at) when tracker+git content matches (Claude Med #3)!
      const snapWithOverlayWithHist = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-12T00:00:00.000Z',
        fixture,
        withHistory: true,
        sinceSnapshot: snapB,
        autoSince: true,
        overlay: { projectName: 'Overlay Rename Only' },
      });
      expect(snapWithOverlayWithHist.previous).toBe(snapA.at);
      const snapNoHistRerun = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-12T00:00:00.000Z',
        fixture: { ...fixture, eventsById: undefined },
        withHistory: false,
        sinceSnapshot: snapB,
        autoSince: true,
      });
      expect(snapNoHistRerun.previous).toBe(snapA.at);

      // Failed shallow-repository probe yields gitStatus: 'partial' instead of claiming complete history (R2-15).
      const unknownShallowGit = await collectGit(repo, new Set(['proj-1']), createScreener(), {
        shallowProbe: async () => {
          throw new Error('git rev-parse failed');
        },
      });
      expect(unknownShallowGit.gitStatus).toBe('partial');
      expect(unknownShallowGit.gitReason).toMatch(/Unable to determine whether Git repository is a shallow clone/i);

      // Ordered-batch history: timeout inside fetchEvents marks budgetExceeded without admitting partial unit or later items (Neon F-02); short comment fetch flags historyErrors (Codex R1-06).
      const timeoutRes = await collectHistoryOrderedBatches(
        [
          { id: 't-1', title: 'T1', status: 'open', comment_count: 1 },
          { id: 't-2', title: 'T2', status: 'open', comment_count: 0 },
        ],
        {
          concurrency: 2,
          maxHistoryMs: 5_000,
          maxHistoryBytes: 10_000,
          fetchComments: async () => ({
            parsed: [{ author: 'a', created_at: '2026-12-01T00:00:00Z', text: 'ok' }],
            byteLength: 50,
          }),
          fetchEvents: async (id) => {
            if (id === 't-1') {
              const err = new Error('timed out') as NodeJS.ErrnoException & { killed?: boolean };
              err.killed = true;
              err.code = 'ETIMEDOUT';
              throw err;
            }
            return { parsed: [{ event_type: 'updated', created_at: '2026-12-01T00:00:00Z' }], byteLength: 40 };
          },
        },
      );
      expect(timeoutRes.budgetExceeded).toBe(true);
      expect(timeoutRes.historyErrors).toBe(0);
      expect(timeoutRes.commentsById.size).toBe(0);
      expect(timeoutRes.eventsById.size).toBe(0);

      const shortCommentsRes = await collectHistoryOrderedBatches(
        [{ id: 'c-1', title: 'C1', status: 'open', comment_count: 2 }],
        {
          concurrency: 1,
          maxHistoryMs: 5_000,
          maxHistoryBytes: 10_000,
          fetchComments: async () => ({ parsed: [], byteLength: 2 }),
          fetchEvents: async () => ({ parsed: [], byteLength: 2 }),
        },
      );
      expect(shortCommentsRes.historyErrors).toBeGreaterThanOrEqual(1);

      // Missing/malformed comment_count fetches comments instead of silently assuming 0; zero count skips fetch (R3-06).
      const commentCalls: string[] = [];
      const commentCountRes = await collectHistoryOrderedBatches(
        [
          { id: 'cc-zero', title: 'Zero', status: 'open', comment_count: 0 },
          { id: 'cc-omit', title: 'Omitted', status: 'open' },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          { id: 'cc-bad', title: 'Malformed', status: 'open', comment_count: -1 as any },
        ],
        {
          concurrency: 3,
          maxHistoryMs: 5_000,
          maxHistoryBytes: 10_000,
          fetchComments: async (id) => {
            commentCalls.push(id);
            return { parsed: [{ author: 'a', created_at: '2026-12-01T00:00:00Z', text: `note-${id}` }], byteLength: 30 };
          },
          fetchEvents: async () => ({ parsed: [], byteLength: 2 }),
        },
      );
      expect(commentCalls.sort()).toEqual(['cc-bad', 'cc-omit']);
      expect(commentCountRes.commentsById.get('cc-omit')).toHaveLength(1);
      expect(commentCountRes.historyErrors).toBe(1);

      // Controlled clock: completion before/at deadline admitted; completion after deadline discarded & halts next batch (R3-05);
      // 501 raw events with post-cutoff entries still flags historyCapped: true (Claude Low #1).
      let fakeNow = 1000;
      const lateFetched: string[] = [];
      const deadlineRes = await collectHistoryOrderedBatches(
        [
          { id: 'd-1', title: 'Before', status: 'open', comment_count: 0 },
          { id: 'd-2', title: 'Exact', status: 'open', comment_count: 0 },
          { id: 'd-3', title: 'After', status: 'open', comment_count: 0 },
          { id: 'd-4', title: 'LaterBatch', status: 'open', comment_count: 0 },
        ],
        {
          concurrency: 3,
          maxHistoryMs: 10,
          maxHistoryBytes: 100_000,
          now: () => fakeNow,
          fetchComments: async () => ({ parsed: [], byteLength: 0 }),
          fetchEvents: async (id) => {
            lateFetched.push(id);
            if (id === 'd-1') fakeNow = 1009;
            else if (id === 'd-2') fakeNow = 1010;
            else if (id === 'd-3') fakeNow = 1011;
            return { parsed: [{ event_type: 'updated', created_at: '2026-12-01T00:00:00Z' }], byteLength: 20 };
          },
        },
      );
      expect(deadlineRes.budgetExceeded).toBe(true);
      expect([...deadlineRes.eventsById.keys()]).toEqual(['d-1', 'd-2']);
      expect(lateFetched).not.toContain('d-4');

      const cappedWithCutoff = await collectHistoryOrderedBatches(
        [{ id: 'cap-1', title: 'Cap', status: 'open', comment_count: 0 }],
        {
          concurrency: 1,
          maxHistoryMs: 5_000,
          maxHistoryBytes: 1_000_000,
          cutoffIso: '2026-12-10T00:00:00.000Z',
          fetchComments: async () => ({ parsed: [], byteLength: 0 }),
          fetchEvents: async () => ({
            parsed: [
              ...Array.from({ length: 500 }, (_, i) => ({
                event_type: 'updated',
                created_at: new Date(Date.parse('2026-12-01T00:00:00.000Z') + i * 1000).toISOString(),
              })),
              { event_type: 'updated', created_at: '2026-12-12T00:00:00.000Z' },
            ],
            byteLength: 5000,
          }),
        },
      );
      expect(cappedWithCutoff.historyCapped).toBe(true);

      // Shallow Git clone reports gitStatus: 'partial' (Claude Low).
      const shallowClone = join(root, 'shallow-clone');
      execFileSync('git', ['clone', '--depth', '1', `file://${repo}`, shallowClone], { encoding: 'utf8' });
      const shallowSnap = await buildSnapshot({ repoPath: shallowClone, tracker: 'git-only', withHistory: false });
      expect(shallowSnap.coverage.gitStatus).toBe('partial');
      expect(shallowSnap.coverage.gitReason).toMatch(/shallow clone/i);

      // Deterministic ordered-batch Beads history fetcher yields identical prefix regardless of response timing and halts before later batches (R5-06).
      const batchIssues = ['i-1', 'i-2', 'i-3', 'i-4', 'i-5', 'i-6'].map((id) => ({ id, title: id, status: 'open' }));
      const runBatch = async (reverseDelays: boolean) => {
        const fetchedIds: string[] = [];
        const res = await collectHistoryOrderedBatches(batchIssues, {
          concurrency: 3,
          maxHistoryMs: 5_000,
          maxHistoryBytes: 250,
          fetchComments: async () => ({ parsed: [], byteLength: 0 }),
          fetchEvents: async (id) => {
            fetchedIds.push(id);
            const idx = Number(id.slice(2));
            const delay = reverseDelays ? (7 - idx) * 6 : idx * 6;
            await new Promise((r) => setTimeout(r, delay));
            return {
              parsed: [{ event_type: 'updated', created_at: '2026-12-01T00:00:00Z' }],
              byteLength: 100,
            };
          },
        });
        return { res, fetchedIds };
      };
      const [batchFast, batchRev] = await Promise.all([runBatch(false), runBatch(true)]);
      expect([...batchFast.res.eventsById.keys()]).toEqual(['i-1', 'i-2']);
      expect([...batchRev.res.eventsById.keys()]).toEqual(['i-1', 'i-2']);
      expect(batchFast.res.bytesBudgetExceeded).toBe(true);
      expect(batchRev.res.bytesBudgetExceeded).toBe(true);
      expect(batchFast.fetchedIds.some((id) => id === 'i-4' || id === 'i-5' || id === 'i-6')).toBe(false);
      expect(batchRev.fetchedIds.some((id) => id === 'i-4' || id === 'i-5' || id === 'i-6')).toBe(false);
      expect(snapA.project.id).toMatch(/^[0-9a-f]{64}$/);
      expect(snapB.digest).toBe(snapA.digest);
      expect(snapCExplicit.previous).toBe(snapB.at);
      expect(snapCAuto.previous).toBe(snapA.at);
      // Chronological history cap (R3-18): 505 reverse-ordered events retain the 500 newest chronologically.
      expect(snapA.details['proj-1']!.events).toHaveLength(500);
      expect(snapA.details['proj-1']!.events[0]!.time).toBe(new Date(Date.parse('2026-12-01T00:00:00.000Z') + 6 * 60_000).toISOString());
      // Secret-bearing commit mentioning proj-e1 was withheld BEFORE association and disclosed via withheldCommitSubjects without exposing SEC-5 codes (R3-19 / Codex R2-13).
      expect(snapA.items.find((i) => i.id === 'proj-e1')?.refs).toEqual([]);
      expect(snapA.coverage.withheldCommitSubjects).toBe(1);
      expect(snapA.coverage.gitStatus).toBe('partial');
      expect(snapA.coverage.gitReason ?? '').not.toContain('SEC-5');
      expect(snapA.coverage.commitsMatchingItems).toBe(4);
      expect(snapA.coverage.itemsWithCommits).toBe(3);
      expect(snapA.items.find((i) => i.id === 'my-project-ab1')?.refs).toHaveLength(1);
      expect(snapA.items.find((i) => i.id === 'PROJ-7')?.refs).toHaveLength(1);

      // Strict identity & chronological guards on --since (R3-10):
      // 1) Incomparable git-only prior -> fixture tracker must NOT fabricate "0 -> 4" growth.
      const gitOnlyPrior = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-09T00:00:00.000Z', tracker: 'git-only' });
      const afterRecovery = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-10T00:00:00.000Z', fixture, sinceSnapshot: gitOnlyPrior });
      expect(afterRecovery.previous).toBeUndefined();
      expect(afterRecovery.priorUnfinishedCount).toBeUndefined();
      // 2) Conflicting or one-sided repoUrl refused even if project.id matches (R4-08).
      const foreignPrior = { ...snapA, project: { ...snapA.project, id: 'f'.repeat(64), repoUrl: undefined } };
      const afterForeign = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-11T00:00:00.000Z', fixture, sinceSnapshot: foreignPrior });
      expect(afterForeign.previous).toBeUndefined();
      const conflictUrlPrior = { ...snapA, project: { ...snapA.project, repoUrl: 'https://github.com/other/repo' } };
      const afterConflictUrl = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-11T00:00:00.000Z', fixture, sinceSnapshot: conflictUrlPrior });
      expect(afterConflictUrl.previous).toBeUndefined();
      // 3) Renamed project with same project.id + repoUrl remains comparable (R4-08).
      const renamedPrior = { ...snapA, project: { ...snapA.project, name: 'Old Display Name' } };
      const afterRenamed = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-11T00:00:00.000Z', fixture, sinceSnapshot: renamedPrior });
      expect(afterRenamed.previous).toBe(snapA.at);
      // 4) Future prior (prior.at > asOfIso) refused.
      const futurePrior = { ...snapA, at: '2026-12-15T00:00:00.000Z' };
      const afterFuture = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-11T00:00:00.000Z', fixture, sinceSnapshot: futurePrior });
      expect(afterFuture.previous).toBeUndefined();
      // 5) priorUnfinishedCount excludes unknown-status items, stamps priorUnfinishedBasis: 'confirmed-live-v2', and pre-A-546 snapshots without that basis rebase cleanly on unchanged automatic reruns (ASR-03 / Codex R2-03).
      const unkPriorSnap = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-09T00:00:00.000Z',
        fixture: {
          issues: [
            { id: 'u-only', title: 'Unknown status item', status: '' },
            { id: 'o-one', title: 'Open item', status: 'open' },
          ],
        },
      });
      const afterUnkPrior = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-10T00:00:00.000Z',
        fixture: { issues: [{ id: 'o-one', title: 'Open item', status: 'open' }] },
        sinceSnapshot: unkPriorSnap,
      });
      expect(afterUnkPrior.priorUnfinishedCount).toBe(1);
      expect(afterUnkPrior.priorUnfinishedBasis).toBe('confirmed-live-v2');
      expect(screenImportedSnapshot(JSON.parse(JSON.stringify(afterUnkPrior))).priorUnfinishedBasis).toBe('confirmed-live-v2');

      const legacyBasisPrior = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-10T00:00:00.000Z',
        fixture: { issues: [{ id: 'u-only', title: 'Unknown status item', status: '' }] },
      });
      const preA546Snapshot = {
        ...legacyBasisPrior,
        previous: '2026-12-09T00:00:00.000Z',
        priorUnfinishedCount: 1,
      };
      delete (preA546Snapshot as { priorUnfinishedBasis?: string }).priorUnfinishedBasis;
      const rebasedAutoRerun = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-11T00:00:00.000Z',
        fixture: { issues: [{ id: 'u-only', title: 'Unknown status item', status: '' }] },
        sinceSnapshot: preA546Snapshot,
        autoSince: true,
      });
      expect(rebasedAutoRerun.previous).toBe(preA546Snapshot.at);
      expect(rebasedAutoRerun.priorUnfinishedCount).toBe(0);
      expect(rebasedAutoRerun.priorUnfinishedBasis).toBe('confirmed-live-v2');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('enforces CLI fail-fast containment, shared locks, overlay collision guards, and unavailable-tracker summaries', async () => {
    const root = mkdtempSync(join(tmpdir(), 'traj-cli-int-'));
    try {
      const repo = createTempGitRepo(root);
      const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
      const snapA = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-10T00:00:00.000Z',
        fixture: { issues: [{ id: 'proj-1', title: 'Seed baseline item', status: 'open', created_at: '2026-12-01T00:00:00Z' }] },
      });

      // SEC-4 CLI integration test for `--site-json <target>/lnk/../leak.json` (Claude #2 / R4-03):
      const outDir = join(root, 'out');
      mkdirSync(outDir, { recursive: true });
      const repoLnk = join(repo, 'lnk-out');
      symlinkSync(outDir, repoLnk);
      expect(await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--no-history', '--site-json', join(repo, 'lnk-out', '..', 'leak.json')])).toBe(1);
      expect(existsSync(join(repo, 'leak.json'))).toBe(false);
      unlinkSync(repoLnk);

      // Seed baseline-snapshot.json, then run git-only -> baseline-snapshot.json must remain intact (R3-28).
      const baselineFile = join(outDir, 'baseline-snapshot.json');
      writeFileSync(baselineFile, JSON.stringify(snapA));
      const code = await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--no-history', '--site-json', join(outDir, 'trajectory.json')]);
      expect(code).toBe(0);
      expect(existsSync(join(outDir, 'index.html'))).toBe(true);
      expect(existsSync(join(outDir, 'snapshot.json'))).toBe(true);
      expect(existsSync(join(outDir, 'trajectory.json'))).toBe(true);
      expect(JSON.parse(readFileSync(baselineFile, 'utf8')).digest).toBe(snapA.digest);
      expect(execFileSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' }).trim()).toBe('');

      // Unavailable-tracker CLI summaries (validate, export-site, export-v02) disclose `total unknown` instead of bare `0 items` / `0/0 items` (ASR-18).
      const origStdoutCap = process.stdout.write.bind(process.stdout);
      let unavailOut = '';
      process.stdout.write = ((chunk: string | Uint8Array) => {
        unavailOut += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        return true;
      }) as typeof process.stdout.write;
      try {
        expect(await runCli(['validate', join(outDir, 'snapshot.json')])).toBe(0);
        expect(await runCli(['export-site', join(outDir, 'snapshot.json'), '--out', join(root, 'unavail-site.json')])).toBe(0);
        expect(await runCli(['export-v02', join(outDir, 'snapshot.json'), '--out', join(root, 'unavail-v02')])).toBe(0);
      } finally {
        process.stdout.write = origStdoutCap;
      }
      expect(unavailOut).toMatch(/valid: 0 captured \(tracker not-attempted; total unknown\)/);
      expect(unavailOut).toMatch(/exported: .*total unknown/);
      expect(unavailOut).toMatch(/exported-v02: 0 captured \(tracker not-attempted; total unknown\)/);

      // UsageError prints full multiline usage text (not collapsed to one line by sanitizeDiagnostic, R3-29).
      const origErrWrite = process.stderr.write.bind(process.stderr);
      let capturedUsage = '';
      process.stderr.write = ((chunk: string | Uint8Array) => {
        capturedUsage += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        return true;
      }) as typeof process.stderr.write;
      try {
        expect(await runCli(['extra-pos-1', 'extra-pos-2'])).toBe(1);
      } finally {
        process.stderr.write = origErrWrite;
      }
      expect(capturedUsage).toContain('Usage:\n');
      expect(capturedUsage).toContain('--tracker <mode>');
      expect(capturedUsage).toContain('Safety notes:');
      expect(capturedUsage).toContain('.json');

      // Advance HEAD in target repo AFTER capture -> export-site & export-v02 into repo MUST STILL BE REFUSED (R2-02 / Claude #2).
      writeFileSync(join(repo, 'later.txt'), 'moved head\n');
      git('add', 'later.txt');
      git('commit', '-m', 'chore: advance HEAD');
      expect(await runCli(['export-site', join(outDir, 'snapshot.json'), '--out', join(repo, 'leaked.json')])).toBe(1);
      expect(existsSync(join(repo, 'leaked.json'))).toBe(false);
      expect(await runCli(['export-v02', join(outDir, 'snapshot.json'), '--out', join(repo, 'v02-leak')])).toBe(1);
      expect(existsSync(join(repo, 'v02-leak'))).toBe(false);
      // Refuses overwriting its own input snapshot.json (R2-21).
      expect(await runCli(['export-site', join(outDir, 'snapshot.json'), '--out', join(outDir, 'snapshot.json')])).toBe(1);

      // Fail-fast checks: invalid --host, colliding --site-json/--overlay reserved files, locked dirs, canonical symlink+`..` parity, missing benchmark repo (R5-03 / R5-12 / Neon F-7).
      const badHostDir = join(root, 'never-created');
      expect(await runCli([repo, '--tracker', 'git-only', '--out', badHostDir, '--serve', '--host', '100.70.169.117'])).toBe(1);
      expect(existsSync(badHostDir)).toBe(false);
      expect(await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--site-json', join(outDir, 'snapshot.json')])).toBe(1);
      expect(await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--overlay', join(outDir, TRAJECTORY_PUBLICATION_MARKER)])).toBe(1);
      expect(await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--overlay', join(outDir, TRAJECTORY_LOCK_FILENAME)])).toBe(1);
      expect(await runCli(['export-site', join(outDir, 'snapshot.json'), '--out', join(outDir, 'index.html')])).toBe(1);
      expect(await runCli(['export-site', join(outDir, 'snapshot.json'), '--out', join(outDir, TRAJECTORY_LOCK_FILENAME)])).toBe(1);
      expect(await runCli(['benchmark', '--synthetic', '--out', join(outDir, 'snapshot.json')])).toBe(1);

      // Shared directory lock prevents export-site, export-v02, and benchmark --out from racing a locked directory (R5-03).
      const lockedDir = join(root, 'locked-pub');
      mkdirSync(lockedDir, { recursive: true });
      const releasePubLock = acquireDirLock(join(lockedDir, TRAJECTORY_LOCK_FILENAME));
      try {
        expect(await runCli(['export-site', join(outDir, 'snapshot.json'), '--out', join(lockedDir, 'site.json')])).toBe(1);
        expect(await runCli(['export-v02', join(outDir, 'snapshot.json'), '--out', lockedDir])).toBe(1);
        expect(await runCli(['benchmark', '--synthetic', '--out', join(lockedDir, 'bench.md')])).toBe(1);
        expect(existsSync(join(lockedDir, 'site.json'))).toBe(false);
        expect(existsSync(join(lockedDir, 'snapshot.nt'))).toBe(false);
        expect(existsSync(join(lockedDir, 'bench.md'))).toBe(false);
      } finally {
        releasePubLock();
      }

      // Canonical symlink+`..` path parity between generation and `status` (R5-12).
      const outSub = join(outDir, 'nested');
      mkdirSync(outSub, { recursive: true });
      const outLink = join(root, 'out-sub-link');
      symlinkSync(outSub, outLink);
      expect(await runCli(['status', repo, '--out', `${outLink}/..`])).toBe(0);
      unlinkSync(outLink);

      // Same-dir --site-json failure rolls back / preflights without mutating existing snapshot.json or baseline-snapshot.json (Codex R1-01 / Neon F-06).
      const prevSnapBytes = readFileSync(join(outDir, 'snapshot.json'), 'utf8');
      const prevBaselineBytes = readFileSync(baselineFile, 'utf8');
      const siteBlockerDir = join(outDir, 'blocked-site.json');
      mkdirSync(siteBlockerDir);
      expect(await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--no-history', '--site-json', siteBlockerDir])).toBe(1);
      expect(readFileSync(join(outDir, 'snapshot.json'), 'utf8')).toBe(prevSnapBytes);
      expect(readFileSync(baselineFile, 'utf8')).toBe(prevBaselineBytes);
      rmSync(siteBlockerDir, { recursive: true, force: true });

      expect(await runCli(['list'])).toBe(0);
      expect(await runCli(['benchmark', '--repos', join(root, 'does-not-exist')])).toBe(1);
      expect(await runCli([repo, '--tracker', 'bogus'])).toBe(1);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('governs publication markers, legacy single-file migration, and baseline integrity checks', async () => {
    const root = mkdtempSync(join(tmpdir(), 'traj-cli-pub-'));
    try {
      const repo = createTempGitRepo(root);
      const origStdout = process.stdout.write.bind(process.stdout);
      const origErrWrite = process.stderr.write.bind(process.stderr);
      const prevXdg = process.env['XDG_STATE_HOME'];

      // Interrupted publication marker prevents uncommitted snapshot.json from silently becoming the next baseline (R3-15),
      // and `status` discloses both unresolved prerequisites and incomplete publication warnings (Claude Low #2 / R3-15).
      const pubMarkerDir = join(root, 'pub-marker-out');
      mkdirSync(pubMarkerDir, { recursive: true });
      const pubMarkerSnap = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-10T00:00:00.000Z',
        fixture: {
          issues: [
            { id: 'proj-1', title: 'Open with unresolved link', status: 'open', created_at: '2026-12-01T00:00:00Z', dependencies: [{ type: 'blocks', depends_on_id: 'missing-ext' }] },
          ],
        },
      });
      writeFileSync(join(pubMarkerDir, 'snapshot.json'), JSON.stringify(pubMarkerSnap));
      writePublicationMarker(pubMarkerDir, captureDirIdentity(pubMarkerDir), {
        status: 'publishing',
        committedDigest: null,
        pendingDigest: pubMarkerSnap.digest,
        at: pubMarkerSnap.at,
      });
      expect(inspectPublicationState(pubMarkerDir).marker).toMatchObject({ status: 'publishing', committedDigest: null });
      let pubStatusOut = '';
      process.stdout.write = ((chunk: string | Uint8Array) => {
        pubStatusOut += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        return true;
      }) as typeof process.stdout.write;
      try {
        expect(await runCli(['status', repo, '--out', pubMarkerDir])).toBe(0);
      } finally {
        process.stdout.write = origStdout;
      }
      expect(pubStatusOut).toContain('did not complete');
      expect(pubStatusOut).toContain('1 with unresolved prerequisites');
      expect(await runCli([repo, '--tracker', 'git-only', '--out', pubMarkerDir, '--no-history', '--site-json', join(pubMarkerDir, TRAJECTORY_PUBLICATION_MARKER)])).toBe(1);

      // Simulate interruption after each destination replacement INCLUDING identical-content generations with different at/previous/item.old (R3-15 / R4-01):
      const pubSnapV0 = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-01T00:00:00.000Z',
        fixture: { issues: [{ id: 'proj-1', title: 'V0 blocked', status: 'blocked', created_at: '2026-12-01T00:00:00Z' }] },
      });
      const pubSnapV1 = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-15T00:00:00.000Z',
        fixture: { issues: [{ id: 'proj-1', title: 'V1 open', status: 'open', created_at: '2026-12-01T00:00:00Z' }] },
        sinceSnapshot: pubSnapV0,
      });
      const pubSnapV1UnchangedInterrupted = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-16T00:00:00.000Z',
        fixture: { issues: [{ id: 'proj-1', title: 'V1 open', status: 'open', created_at: '2026-12-01T00:00:00Z' }] },
      });
      expect(pubSnapV1UnchangedInterrupted.digest).toBe(pubSnapV1.digest);
      const rawV1 = JSON.stringify(pubSnapV1);
      const rawV1Interrupted = JSON.stringify(pubSnapV1UnchangedInterrupted);
      expect(sha256Utf8(rawV1Interrupted)).not.toBe(sha256Utf8(rawV1));

      const simDir = join(root, 'pub-interrupt-sim');
      mkdirSync(simDir, { recursive: true });
      const simId = captureDirIdentity(simDir);
      writeFileSync(join(simDir, 'snapshot.json'), rawV1);
      writeFileSync(join(simDir, 'baseline-snapshot.json'), rawV1);
      writePublicationMarker(simDir, simId, {
        status: 'publishing',
        committedDigest: pubSnapV1.digest ?? null,
        baselineDigest: pubSnapV1.digest ?? null,
        committedSnapshotSha: sha256Utf8(rawV1),
        committedBaselineSha: sha256Utf8(rawV1),
        pendingDigest: pubSnapV1UnchangedInterrupted.digest,
        at: pubSnapV1UnchangedInterrupted.at,
      });
      expect(loadCompatiblePriorSnapshot(simDir, 'auto')?.previous).toBe(pubSnapV0.at);
      writeFileSync(join(simDir, 'baseline-snapshot.json'), rawV1Interrupted);
      expect(loadCompatiblePriorSnapshot(simDir, 'auto')?.previous).toBe(pubSnapV0.at);
      writeFileSync(join(simDir, 'snapshot.json'), rawV1Interrupted);
      expect(loadCompatiblePriorSnapshot(simDir, 'auto')).toBeUndefined();

      // ASR-01: Interrupted legacy digest-only marker with committedDigest === pendingDigest fails closed across BOTH matchesFile AND loadCompatiblePriorSnapshot!
      const ambigLegacyDir = join(root, 'asr01-ambig-legacy');
      mkdirSync(ambigLegacyDir, { recursive: true });
      writeFileSync(join(ambigLegacyDir, 'snapshot.json'), rawV1Interrupted);
      writeFileSync(join(ambigLegacyDir, 'baseline-snapshot.json'), rawV1Interrupted);
      writePublicationMarker(ambigLegacyDir, captureDirIdentity(ambigLegacyDir), {
        status: 'publishing',
        committedDigest: pubSnapV1.digest ?? null,
        baselineDigest: pubSnapV1.digest ?? null,
        pendingDigest: pubSnapV1.digest,
        at: pubSnapV1UnchangedInterrupted.at,
      });
      expect(inspectPublicationState(ambigLegacyDir).resolveExpectedFile('snapshot.json')).toEqual({ kind: 'ambiguous' });
      expect(inspectPublicationState(ambigLegacyDir).matchesFile('snapshot.json', rawV1Interrupted, pubSnapV1.digest, pubSnapV1.digest)).toBe(false);
      expect(loadCompatiblePriorSnapshot(ambigLegacyDir, 'auto')).toBeUndefined();

      // ASR-02: Legacy single-file directory (ONLY snapshot.json, no baseline-snapshot.json, no marker) followed by `--tracker git-only`
      // materializes baseline-snapshot.json and binds committedBaselineSha so the prior complete baseline survives!
      const singleLegacyDir = join(root, 'asr02-single-legacy');
      mkdirSync(singleLegacyDir, { recursive: true });
      writeFileSync(join(singleLegacyDir, 'snapshot.json'), rawV1);
      expect(existsSync(join(singleLegacyDir, 'baseline-snapshot.json'))).toBe(false);
      expect(await runCli([repo, '--tracker', 'git-only', '--out', singleLegacyDir, '--no-history'])).toBe(0);
      expect(existsSync(join(singleLegacyDir, 'baseline-snapshot.json'))).toBe(true);
      expect(inspectPublicationState(singleLegacyDir).marker).toMatchObject({
        status: 'complete',
        committedBaselineSha: sha256Utf8(rawV1),
      });
      expect(loadCompatiblePriorSnapshot(singleLegacyDir, 'auto')?.previous).toBe(pubSnapV0.at);

      // Codex R2-02: Damaged or mismatching existing `baseline-snapshot.json` alongside a valid committed complete `snapshot.json`
      // is repaired from the committed snapshot on `--tracker git-only` so the prior complete baseline is preserved!
      const damagedBaseDir = join(root, 'r202-damaged-baseline');
      mkdirSync(damagedBaseDir, { recursive: true });
      writeFileSync(join(damagedBaseDir, 'snapshot.json'), rawV1);
      writeFileSync(join(damagedBaseDir, 'baseline-snapshot.json'), '{corrupt-prior-baseline');
      writePublicationMarker(damagedBaseDir, captureDirIdentity(damagedBaseDir), {
        status: 'complete',
        committedDigest: pubSnapV1.digest ?? null,
        committedSnapshotSha: sha256Utf8(rawV1),
        at: pubSnapV1.at,
      });
      expect(await runCli([repo, '--tracker', 'git-only', '--out', damagedBaseDir, '--no-history'])).toBe(0);
      expect(readFileSync(join(damagedBaseDir, 'baseline-snapshot.json'), 'utf8')).toBe(rawV1);
      expect(inspectPublicationState(damagedBaseDir).marker).toMatchObject({
        status: 'complete',
        committedBaselineSha: sha256Utf8(rawV1),
      });
      expect(loadCompatiblePriorSnapshot(damagedBaseDir, 'auto')?.previous).toBe(pubSnapV0.at);

      const mismatchBaseDir = join(root, 'r202-mismatch-baseline');
      mkdirSync(mismatchBaseDir, { recursive: true });
      writeFileSync(join(mismatchBaseDir, 'snapshot.json'), rawV1);
      writeFileSync(join(mismatchBaseDir, 'baseline-snapshot.json'), rawV1Interrupted);
      writePublicationMarker(mismatchBaseDir, captureDirIdentity(mismatchBaseDir), {
        status: 'complete',
        committedDigest: pubSnapV1.digest ?? null,
        baselineDigest: pubSnapV1.digest ?? null,
        committedSnapshotSha: sha256Utf8(rawV1),
        committedBaselineSha: sha256Utf8(rawV1),
        at: pubSnapV1.at,
      });
      expect(await runCli([repo, '--tracker', 'git-only', '--out', mismatchBaseDir, '--no-history'])).toBe(0);
      expect(readFileSync(join(mismatchBaseDir, 'baseline-snapshot.json'), 'utf8')).toBe(rawV1);
      expect(loadCompatiblePriorSnapshot(mismatchBaseDir, 'auto')?.previous).toBe(pubSnapV0.at);

      // ASR-16: `status` and `list` detect BOTH tampered `baseline-snapshot.json` (`[baseline mismatch]`) AND deleted `baseline-snapshot.json` (`[missing baseline]`)!
      const baseStateRoot = join(root, 'xdg-base-check');
      const baseSiteDir = join(baseStateRoot, 'syzygy', 'trajectory', 'baseline-check-site');
      mkdirSync(baseSiteDir, { recursive: true });
      writeFileSync(join(baseSiteDir, 'snapshot.json'), rawV1);
      writeFileSync(join(baseSiteDir, 'baseline-snapshot.json'), rawV1);
      writePublicationMarker(baseSiteDir, captureDirIdentity(baseSiteDir), {
        status: 'complete',
        committedDigest: pubSnapV1.digest ?? null,
        baselineDigest: pubSnapV1.digest ?? null,
        committedSnapshotSha: sha256Utf8(rawV1),
        committedBaselineSha: sha256Utf8(rawV1),
        at: pubSnapV1.at,
      });
      // Tamper baseline-snapshot.json (different valid snapshot bytes)
      writeFileSync(join(baseSiteDir, 'baseline-snapshot.json'), rawV1Interrupted);
      let baseMismatchStatus = '';
      let baseMismatchList = '';
      process.env['XDG_STATE_HOME'] = baseStateRoot;
      process.stdout.write = ((chunk: string | Uint8Array) => {
        baseMismatchStatus += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        return true;
      }) as typeof process.stdout.write;
      try {
        expect(await runCli(['status', repo, '--out', baseSiteDir])).toBe(0);
      } finally {
        process.stdout.write = origStdout;
      }
      process.stdout.write = ((chunk: string | Uint8Array) => {
        baseMismatchList += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        return true;
      }) as typeof process.stdout.write;
      try {
        expect(await runCli(['list'])).toBe(0);
      } finally {
        process.stdout.write = origStdout;
      }
      expect(baseMismatchStatus).toMatch(/Baseline snapshot.*disagrees.*readable issue tracker/i);
      expect(baseMismatchList).toContain('[baseline mismatch]');

      // Delete baseline-snapshot.json
      unlinkSync(join(baseSiteDir, 'baseline-snapshot.json'));
      let baseMissingStatus = '';
      let baseMissingList = '';
      process.stdout.write = ((chunk: string | Uint8Array) => {
        baseMissingStatus += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        return true;
      }) as typeof process.stdout.write;
      try {
        expect(await runCli(['status', repo, '--out', baseSiteDir])).toBe(0);
      } finally {
        process.stdout.write = origStdout;
      }
      process.stdout.write = ((chunk: string | Uint8Array) => {
        baseMissingList += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        return true;
      }) as typeof process.stdout.write;
      try {
        expect(await runCli(['list'])).toBe(0);
      } finally {
        process.stdout.write = origStdout;
        if (prevXdg === undefined) delete process.env['XDG_STATE_HOME'];
        else process.env['XDG_STATE_HOME'] = prevXdg;
      }
      expect(baseMissingStatus).toMatch(/Baseline snapshot.*missing.*readable issue tracker/i);
      expect(baseMissingList).toContain('[missing baseline]');

      // Codex R3-01: Transient I/O read errors (EIO) on baseline-snapshot.json, snapshot.json (legacy single-file), or
      // .trajectory-published.json abort non-baseline publication BEFORE mutating files/markers, and retry succeeds cleanly!
      const gitOnlyAfterBase = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-17T00:00:00.000Z', tracker: 'git-only' });
      const rawGitOnly = JSON.stringify(gitOnlyAfterBase);
      const makeEioReader = (failBasename: string) => {
        let failedOnce = false;
        return (filePath: string, maxBytes: number): string | null => {
          if (!failedOnce && filePath.endsWith(`/${failBasename}`)) {
            failedOnce = true;
            const err = new Error(`simulated EIO reading ${failBasename}`) as NodeJS.ErrnoException;
            err.code = 'EIO';
            throw err;
          }
          return readRegularFileBounded(filePath, maxBytes);
        };
      };

      // Case 1: Complete baseline + git-only snapshot, EIO reading baseline-snapshot.json during BOTH non-baseline AND complete-capture publish (Codex R3-01 / R4-02).
      const eioBaseDir = join(root, 'r301-eio-baseline');
      mkdirSync(eioBaseDir, { recursive: true });
      writeFileSync(join(eioBaseDir, 'snapshot.json'), rawGitOnly);
      writeFileSync(join(eioBaseDir, 'baseline-snapshot.json'), rawV1);
      const eioBaseMarkerBefore = serializePublicationMarker({
        status: 'complete',
        committedDigest: gitOnlyAfterBase.digest ?? null,
        baselineDigest: pubSnapV1.digest ?? null,
        committedSnapshotSha: sha256Utf8(rawGitOnly),
        committedBaselineSha: sha256Utf8(rawV1),
        at: gitOnlyAfterBase.at,
      });
      writeFileSync(join(eioBaseDir, TRAJECTORY_PUBLICATION_MARKER), eioBaseMarkerBefore);
      expect(() =>
        publishGenerationWithMarker({
          outDir: eioBaseDir,
          dirIdentity: captureDirIdentity(eioBaseDir),
          snapshot: gitOnlyAfterBase,
          snapJson: rawGitOnly,
          writesBaseline: false,
          staticHtml: '<!doctype html>retry',
          hooks: { readFile: makeEioReader('baseline-snapshot.json') },
        }),
      ).toThrow(/aborting publication/i);
      expect(readFileSync(join(eioBaseDir, TRAJECTORY_PUBLICATION_MARKER), 'utf8')).toBe(eioBaseMarkerBefore);
      expect(readFileSync(join(eioBaseDir, 'baseline-snapshot.json'), 'utf8')).toBe(rawV1);

      // Codex R4-02: Complete-capture publication (`writesBaseline: true`) also aborts BEFORE writing publishing marker on baseline EIO,
      // AND when interrupted before first rename without EIO, preserves untouched baseline SHA so automatic prior loading still admits A!
      expect(() =>
        publishGenerationWithMarker({
          outDir: eioBaseDir,
          dirIdentity: captureDirIdentity(eioBaseDir),
          snapshot: pubSnapV1UnchangedInterrupted,
          snapJson: rawV1Interrupted,
          writesBaseline: true,
          staticHtml: '<!doctype html>complete-b',
          hooks: { readFile: makeEioReader('baseline-snapshot.json') },
        }),
      ).toThrow(/aborting publication/i);
      expect(readFileSync(join(eioBaseDir, TRAJECTORY_PUBLICATION_MARKER), 'utf8')).toBe(eioBaseMarkerBefore);
      expect(loadCompatiblePriorSnapshot(eioBaseDir, 'auto')?.previous).toBe(pubSnapV0.at);

      // Interrupt complete-capture B mid-rename (leaving publishing marker via throwing restorePriorMarker) -> untouched baseline A stays admissible!
      const eioInterruptDir = join(root, 'r402-complete-interrupt');
      mkdirSync(eioInterruptDir, { recursive: true });
      writeFileSync(join(eioInterruptDir, 'snapshot.json'), rawGitOnly);
      writeFileSync(join(eioInterruptDir, 'baseline-snapshot.json'), rawV1);
      writeFileSync(join(eioInterruptDir, TRAJECTORY_PUBLICATION_MARKER), eioBaseMarkerBefore);
      expect(() =>
        publishGenerationWithMarker({
          outDir: eioInterruptDir,
          dirIdentity: captureDirIdentity(eioInterruptDir),
          snapshot: pubSnapV1UnchangedInterrupted,
          snapJson: rawV1Interrupted,
          writesBaseline: true,
          staticHtml: '<!doctype html>complete-b',
          hooks: {
            onBeforeRename: (name) => {
              if (name === 'index.html') throw new Error('simulated power loss before first rename');
            },
            restorePriorMarker: () => {
              throw new Error('process killed before rollback');
            },
          },
        }),
      ).toThrow(PublicationRecoveryError);
      expect(inspectPublicationState(eioInterruptDir).kind).toBe('publishing');
      expect(inspectPublicationState(eioInterruptDir).marker?.committedBaselineSha).toBe(sha256Utf8(rawV1));
      expect(loadCompatiblePriorSnapshot(eioInterruptDir, 'auto')?.previous).toBe(pubSnapV0.at);

      // Codex R4-01 / Round 5 unanimous (Claude R5-1, Neon R5-F1, Codex R5-03):
      // Transient/persistent EIO during automatic prior selection throws actionable permissions/disk-health/fresh---out guidance
      // without falsely recommending `--no-since` (which publication preflight still aborts on), and clean retry admits prior.
      for (const target of [TRAJECTORY_PUBLICATION_MARKER, 'snapshot.json', 'baseline-snapshot.json']) {
        let thrown: Error | undefined;
        try {
          loadCompatiblePriorSnapshot(eioBaseDir, 'auto', makeEioReader(target));
        } catch (err) {
          thrown = err as Error;
        }
        expect(thrown).toBeInstanceOf(Error);
        expect(thrown?.message).toMatch(/permissions and disk health, then retry, or use a different --out directory/i);
        expect(thrown?.message).not.toMatch(/--no-since/i);
      }
      expect(loadCompatiblePriorSnapshot(eioBaseDir, 'auto')?.previous).toBe(pubSnapV0.at);

      // Codex S5-01: Shared bounded-read error classifier separates structural/bounds rejection from indeterminate I/O errors.
      const mkCodeErr = (code?: string) => Object.assign(new Error(code ?? 'plain'), code ? { code } : {});
      expect(classifyRegularFileReadError(mkCodeErr('E_NON_REGULAR_FILE'))).toBe('invalid-file');
      expect(classifyRegularFileReadError(mkCodeErr('E_FILE_TOO_LARGE'))).toBe('invalid-file');
      for (const ioCode of ['EIO', 'EACCES', 'EPERM', 'ENOTDIR']) {
        expect(classifyRegularFileReadError(mkCodeErr(ioCode))).toBe('io-error');
      }
      expect(classifyRegularFileReadError(mkCodeErr())).toBe('io-error');
      expect(classifyRegularFileReadError(null)).toBe('io-error');
      expect(classifyRegularFileReadError(undefined)).toBe('io-error');

      // Codex R4-03 + Claude R4-2: inspectBaselineFile & describeStatus separate EIO/EACCES (`[baseline unreadable]`), symlink/ELOOP (`[baseline mismatch]`), and marker symlink (`corrupt`, not `io-error`).
      const eioPubState = inspectPublicationState(eioBaseDir);
      const eioBaseCheck = inspectBaselineFile(eioBaseDir, eioPubState, makeEioReader('baseline-snapshot.json'));
      expect(eioBaseCheck?.ioError).toBe(true);
      const eioBaseDesc = eioPubState.describeStatus(rawGitOnly, gitOnlyAfterBase.digest, undefined, eioBaseCheck);
      expect(eioBaseDesc.listTag).toBe('[baseline unreadable]');
      expect(eioBaseDesc.warning).toMatch(/permissions|disk health/i);
      expect(eioBaseDesc.warning).toMatch(/retry before rebuilding/i);
      const eaccesBaseCheck = inspectBaselineFile(eioBaseDir, eioPubState, (fp, mb) => {
        if (fp.endsWith('/baseline-snapshot.json')) {
          const e = new Error('EACCES') as NodeJS.ErrnoException;
          e.code = 'EACCES';
          throw e;
        }
        return readRegularFileBounded(fp, mb);
      });
      expect(eaccesBaseCheck?.ioError).toBe(true);
      expect(eioPubState.describeStatus(rawGitOnly, gitOnlyAfterBase.digest, undefined, eaccesBaseCheck).listTag).toBe('[baseline unreadable]');

      const symDir = join(root, 'r402-symlinks');
      mkdirSync(symDir, { recursive: true });
      const symTarget = join(root, 'sym-target.json');
      writeFileSync(symTarget, eioBaseMarkerBefore);
      symlinkSync(symTarget, join(symDir, TRAJECTORY_PUBLICATION_MARKER));
      expect(inspectPublicationState(symDir).kind).toBe('corrupt');
      expect(inspectPublicationState(symDir).describeStatus().warning).not.toMatch(/disk health/i);
      unlinkSync(join(symDir, TRAJECTORY_PUBLICATION_MARKER));
      writeFileSync(join(symDir, TRAJECTORY_PUBLICATION_MARKER), eioBaseMarkerBefore);
      symlinkSync(symTarget, join(symDir, 'baseline-snapshot.json'));
      const symBaseCheck = inspectBaselineFile(symDir, inspectPublicationState(symDir));
      expect(symBaseCheck?.ioError).toBeUndefined();
      expect(symBaseCheck?.readable).toBe(false);
      expect(inspectPublicationState(symDir).describeStatus(rawGitOnly, gitOnlyAfterBase.digest, undefined, symBaseCheck).listTag).toBe('[baseline mismatch]');

      // Clean retry succeeds and preserves comparison baseline!
      publishGenerationWithMarker({
        outDir: eioBaseDir,
        dirIdentity: captureDirIdentity(eioBaseDir),
        snapshot: gitOnlyAfterBase,
        snapJson: rawGitOnly,
        writesBaseline: false,
        staticHtml: '<!doctype html>retry',
      });
      expect(loadCompatiblePriorSnapshot(eioBaseDir, 'auto')?.previous).toBe(pubSnapV0.at);

      // Case 2: Legacy single-file directory (only snapshot.json), EIO reading snapshot.json during git-only publish.
      const eioLegacyDir = join(root, 'r301-eio-legacy');
      mkdirSync(eioLegacyDir, { recursive: true });
      writeFileSync(join(eioLegacyDir, 'snapshot.json'), rawV1);
      expect(() =>
        publishGenerationWithMarker({
          outDir: eioLegacyDir,
          dirIdentity: captureDirIdentity(eioLegacyDir),
          snapshot: gitOnlyAfterBase,
          snapJson: rawGitOnly,
          writesBaseline: false,
          staticHtml: '<!doctype html>retry',
          hooks: { readFile: makeEioReader('snapshot.json') },
        }),
      ).toThrow(/aborting publication/i);
      expect(readFileSync(join(eioLegacyDir, 'snapshot.json'), 'utf8')).toBe(rawV1);
      expect(existsSync(join(eioLegacyDir, TRAJECTORY_PUBLICATION_MARKER))).toBe(false);
      // Clean retry materializes baseline-snapshot.json and preserves comparison baseline!
      publishGenerationWithMarker({
        outDir: eioLegacyDir,
        dirIdentity: captureDirIdentity(eioLegacyDir),
        snapshot: gitOnlyAfterBase,
        snapJson: rawGitOnly,
        writesBaseline: false,
        staticHtml: '<!doctype html>retry',
      });
      expect(readFileSync(join(eioLegacyDir, 'baseline-snapshot.json'), 'utf8')).toBe(rawV1);
      expect(loadCompatiblePriorSnapshot(eioLegacyDir, 'auto')?.previous).toBe(pubSnapV0.at);

      // Case 3: Complete SHA-bound publication, EIO reading .trajectory-published.json during git-only publish.
      const eioMarkerDir = join(root, 'r301-eio-marker');
      mkdirSync(eioMarkerDir, { recursive: true });
      writeFileSync(join(eioMarkerDir, 'snapshot.json'), rawV1);
      writeFileSync(join(eioMarkerDir, 'baseline-snapshot.json'), rawV1);
      const eioMarkerBefore = serializePublicationMarker({
        status: 'complete',
        committedDigest: pubSnapV1.digest ?? null,
        baselineDigest: pubSnapV1.digest ?? null,
        committedSnapshotSha: sha256Utf8(rawV1),
        committedBaselineSha: sha256Utf8(rawV1),
        at: pubSnapV1.at,
      });
      writeFileSync(join(eioMarkerDir, TRAJECTORY_PUBLICATION_MARKER), eioMarkerBefore);
      expect(() =>
        publishGenerationWithMarker({
          outDir: eioMarkerDir,
          dirIdentity: captureDirIdentity(eioMarkerDir),
          snapshot: gitOnlyAfterBase,
          snapJson: rawGitOnly,
          writesBaseline: false,
          staticHtml: '<!doctype html>retry',
          hooks: { readFile: makeEioReader(TRAJECTORY_PUBLICATION_MARKER) },
        }),
      ).toThrow(/aborting publication/i);
      expect(readFileSync(join(eioMarkerDir, TRAJECTORY_PUBLICATION_MARKER), 'utf8')).toBe(eioMarkerBefore);
      expect(readFileSync(join(eioMarkerDir, 'snapshot.json'), 'utf8')).toBe(rawV1);
      expect(inspectPublicationState(eioMarkerDir, makeEioReader(TRAJECTORY_PUBLICATION_MARKER)).describeStatus().listTag).toBe('[publication marker unreadable]');
      publishGenerationWithMarker({
        outDir: eioMarkerDir,
        dirIdentity: captureDirIdentity(eioMarkerDir),
        snapshot: gitOnlyAfterBase,
        snapJson: rawGitOnly,
        writesBaseline: false,
        staticHtml: '<!doctype html>retry',
      });
      expect(loadCompatiblePriorSnapshot(eioMarkerDir, 'auto')?.previous).toBe(pubSnapV0.at);

      // Completed git-only run after committed fixture baseline preserves baseline-snapshot.json via committedBaselineSha:
      writeFileSync(join(simDir, 'baseline-snapshot.json'), rawV1);
      writeFileSync(join(simDir, 'snapshot.json'), rawGitOnly);
      writeFileSync(
        join(simDir, TRAJECTORY_PUBLICATION_MARKER),
        serializePublicationMarker({
          status: 'complete',
          committedDigest: gitOnlyAfterBase.digest ?? null,
          baselineDigest: pubSnapV1.digest ?? null,
          committedSnapshotSha: sha256Utf8(rawGitOnly),
          committedBaselineSha: sha256Utf8(rawV1),
          at: gitOnlyAfterBase.at,
        }),
      );
      expect(loadCompatiblePriorSnapshot(simDir, 'auto')?.previous).toBe(pubSnapV0.at);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('handles legacy digest upgrades, marker rollback recovery, first-run interruptions, and owned dead-PID cleanup', async () => {
    const root = mkdtempSync(join(tmpdir(), 'traj-cli-rec-'));
    try {
      const repo = createTempGitRepo(root);
      const origStdout = process.stdout.write.bind(process.stdout);
      const origErrWrite = process.stderr.write.bind(process.stderr);
      const prevXdg = process.env['XDG_STATE_HOME'];

      // Dead-PID artifact cleanup removes ONLY owned `.tmp`/`.claim` with exact 16-hex suffix; preserves ALL `.bak` recovery backups, unrelated files, live PIDs, and `.evict` (Claude F1 / Codex R2-01).
      const sweepDir = join(root, 'dead-pid-sweep');
      mkdirSync(sweepDir, { recursive: true });
      writeFileSync(join(sweepDir, 'index.html.tmp.99999999.deadbeef01234567'), 'stale-tmp');
      writeFileSync(join(sweepDir, 'index.html.bak.99999999.deadbeef01234567'), 'preserved-rollback-bak');
      writeFileSync(join(sweepDir, 'feedback-notes.lock.claim.99999999.deadbeef01234567'), 'stale-claim');
      writeFileSync(join(sweepDir, 'backup.tar.bak.20261227.01'), 'user-backup-1');
      writeFileSync(join(sweepDir, 'db.sqlite.bak.20250101.2'), 'user-backup-2');
      writeFileSync(join(sweepDir, 'foreign.bak.1700.aaa'), 'user-backup-3');
      writeFileSync(join(sweepDir, 'foreign.tmp.99999999.0123456789abcdef'), 'foreign-tmp');
      writeFileSync(join(sweepDir, `index.html.tmp.${process.pid}.0123456789abcdef`), 'live-tmp');
      writeFileSync(join(sweepDir, 'feedback-notes.lock.evict'), '99999999:0123456789abcdef\n');
      expect(
        sweepDeadPidArtifacts(sweepDir, {
          ownedTargetNames: ['index.html', 'snapshot.json', 'baseline-snapshot.json', TRAJECTORY_PUBLICATION_MARKER],
          includeLockClaims: true,
        }),
      ).toBe(2);
      expect(existsSync(join(sweepDir, 'index.html.tmp.99999999.deadbeef01234567'))).toBe(false);
      expect(existsSync(join(sweepDir, 'feedback-notes.lock.claim.99999999.deadbeef01234567'))).toBe(false);
      expect(existsSync(join(sweepDir, 'index.html.bak.99999999.deadbeef01234567'))).toBe(true);
      expect(existsSync(join(sweepDir, 'backup.tar.bak.20261227.01'))).toBe(true);
      expect(existsSync(join(sweepDir, 'db.sqlite.bak.20250101.2'))).toBe(true);
      expect(existsSync(join(sweepDir, 'foreign.bak.1700.aaa'))).toBe(true);
      expect(existsSync(join(sweepDir, 'foreign.tmp.99999999.0123456789abcdef'))).toBe(true);
      expect(existsSync(join(sweepDir, `index.html.tmp.${process.pid}.0123456789abcdef`))).toBe(true);
      expect(existsSync(join(sweepDir, 'feedback-notes.lock.evict'))).toBe(true);

      // `trajectory list` surfaces unknown-status counts AND publication-completion tags consistently with `status` (R4-03 / Neon R4-F2 / Claude Low #2):
      const listStateRoot = join(root, 'xdg-list-state');
      const listSiteDir = join(listStateRoot, 'syzygy', 'trajectory', 'unk-list-site');
      mkdirSync(listSiteDir, { recursive: true });
      const unkListSnap = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-10T00:00:00.000Z',
        fixture: { issues: [{ id: 'u-1', title: 'Unknown status item', status: '' }] },
      });
      writeFileSync(join(listSiteDir, 'snapshot.json'), JSON.stringify(unkListSnap));
      writePublicationMarker(listSiteDir, captureDirIdentity(listSiteDir), {
        status: 'publishing',
        committedDigest: null,
        committedSnapshotSha: null,
        at: unkListSnap.at,
      });
      let listOut = '';
      process.env['XDG_STATE_HOME'] = listStateRoot;
      process.stdout.write = ((chunk: string | Uint8Array) => {
        listOut += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        return true;
      }) as typeof process.stdout.write;
      try {
        expect(await runCli(['list'])).toBe(0);
      } finally {
        process.stdout.write = origStdout;
        if (prevXdg === undefined) delete process.env['XDG_STATE_HOME'];
        else process.env['XDG_STATE_HOME'] = prevXdg;
      }
      expect(listOut).toContain('1 unknown status');
      expect(listOut).toContain('[incomplete publication]');
      writeFileSync(join(listSiteDir, TRAJECTORY_PUBLICATION_MARKER), '{not-valid-json');
      expect(inspectPublicationState(listSiteDir).describeStatus().listTag).toBe('[corrupt publication marker]');
      writePublicationMarker(listSiteDir, captureDirIdentity(listSiteDir), {
        status: 'complete',
        committedDigest: unkListSnap.digest ?? null,
        committedSnapshotSha: '0'.repeat(64),
        at: unkListSnap.at,
      });
      expect(
        inspectPublicationState(listSiteDir).describeStatus(readFileSync(join(listSiteDir, 'snapshot.json'), 'utf8'), unkListSnap.digest).listTag,
      ).toBe('[uncommitted snapshot mismatch]');

      // R5-01 / R5-02 / R5-F1 / Claude Med #1: Authentic `53bf513ff` snapshot + legacy digest-only marker upgrade continuity.
      const r4LegacyDir = join(root, 'r4-legacy-upgrade');
      mkdirSync(r4LegacyDir, { recursive: true });
      const r4SnapObj = {
        schema: 'trajectory-snapshot/v1' as const,
        project: { id: 'a'.repeat(64), name: 'r4-upgrade', repoUrl: 'https://github.com/example/r4-upgrade', tracker: 'beads' },
        sha: 'b'.repeat(40),
        at: '2026-12-15T00:00:00.000Z',
        previous: '2026-12-01T00:00:00.000Z',
        priorUnfinishedCount: 2,
        areas: ['Core'],
        areaSource: 'auto-derived' as const,
        items: [
          { id: 'r4-1', uri: 'https://github.com/example/r4-upgrade/beads/r4-1', name: 'First', kind: 'task', nativeKind: 'beads-item', status: 'open', trackerState: 'open', priority: 1, created: '2026-12-01T00:00:00.000Z', ready: true, requires: [], area: 0, refs: ['1'.repeat(40)], old: 'blocked', tracker: 'beads' },
        ],
        details: { 'r4-1': { labels: ['core'], comments: [], events: [] } },
        gitrefs: { ['1'.repeat(40)]: { time: '2026-12-05T00:00:00.000Z', subject: 'feat: r4-1' } },
        coverage: { trackerStatus: 'read' as const, populationComplete: true, dependenciesCollected: true, gitStatus: 'read' as const, totalCommitsScanned: 1, commitsMatchingItems: 1, itemsWithCommits: 1, totalItems: 1, withheldFields: 0, withheldTitles: 0, unresolvedRequiresCount: 0, historyCollected: false, historySkippedReason: 'flag' as const },
      };
      const { old: _omitOldR4, ...r4ItemNoOld } = r4SnapObj.items[0]!;
      const r4LegacyDigest = sha256Utf8(
        JSON.stringify({
          project: r4SnapObj.project,
          sha: r4SnapObj.sha,
          areas: r4SnapObj.areas,
          items: [r4ItemNoOld],
          details: r4SnapObj.details,
          gitrefs: r4SnapObj.gitrefs,
        }),
      );
      const r4NewDigest = computeCanonicalSnapshotDigest(r4SnapObj);
      expect(r4LegacyDigest).not.toBe(r4NewDigest);
      const r4Raw = JSON.stringify({ ...r4SnapObj, digest: r4LegacyDigest });
      writeFileSync(join(r4LegacyDir, 'snapshot.json'), r4Raw);
      writeFileSync(join(r4LegacyDir, 'baseline-snapshot.json'), r4Raw);
      writePublicationMarker(r4LegacyDir, captureDirIdentity(r4LegacyDir), {
        status: 'complete',
        committedDigest: r4LegacyDigest,
        baselineDigest: r4LegacyDigest,
        at: r4SnapObj.at,
      });
      const admittedR4Prior = loadCompatiblePriorSnapshot(r4LegacyDir, 'auto');
      expect(admittedR4Prior?.previous).toBe('2026-12-01T00:00:00.000Z');
      expect(admittedR4Prior?.items[0]?.old).toBe('blocked');
      let r4StatusOut = '';
      process.stdout.write = ((chunk: string | Uint8Array) => {
        r4StatusOut += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        return true;
      }) as typeof process.stdout.write;
      try {
        expect(await runCli(['status', repo, '--out', r4LegacyDir])).toBe(0);
      } finally {
        process.stdout.write = origStdout;
      }
      expect(r4StatusOut).not.toContain('disagree with the last completed publication');
      expect(await runCli([repo, '--tracker', 'git-only', '--out', r4LegacyDir, '--no-history'])).toBe(0);
      const upgradedMarker = inspectPublicationState(r4LegacyDir).marker;
      expect(upgradedMarker).toMatchObject({
        status: 'complete',
        baselineDigest: r4LegacyDigest,
        committedBaselineSha: sha256Utf8(r4Raw),
      });
      const baselineAfterGitOnly = loadCompatiblePriorSnapshot(r4LegacyDir, 'auto');
      expect(baselineAfterGitOnly?.previous).toBe('2026-12-01T00:00:00.000Z');
      expect(baselineAfterGitOnly?.items[0]?.old).toBe('blocked');

      const guardDir = join(root, 'r5-f1-guard');
      mkdirSync(guardDir, { recursive: true });
      writeFileSync(join(guardDir, 'baseline-snapshot.json'), r4Raw);
      writePublicationMarker(guardDir, captureDirIdentity(guardDir), {
        status: 'complete',
        committedDigest: 'f'.repeat(64),
        baselineDigest: r4LegacyDigest,
        committedSnapshotSha: 'e'.repeat(64),
      });
      expect(inspectPublicationState(guardDir).matchesFile('baseline-snapshot.json', r4Raw, r4NewDigest, r4LegacyDigest)).toBe(true);
      expect(inspectPublicationState(guardDir).matchesFile('baseline-snapshot.json', `${r4Raw} `, '0'.repeat(64), '0'.repeat(64))).toBe(false);

      // R5-03: Failure to restore prior completion marker after rollback surfaces `PublicationRecoveryError`.
      const r503Dir = join(root, 'r5-03-marker-restore');
      mkdirSync(r503Dir, { recursive: true });
      const r503Id = captureDirIdentity(r503Dir);
      writeFileSync(join(r503Dir, 'index.html'), 'orig-html');
      writeFileSync(join(r503Dir, 'snapshot.json'), r4Raw);
      writePublicationMarker(r503Dir, r503Id, {
        status: 'complete',
        committedDigest: r4LegacyDigest,
        committedSnapshotSha: sha256Utf8(r4Raw),
        at: r4SnapObj.at,
      });
      let r503Err: unknown;
      try {
        publishGenerationWithMarker({
          outDir: r503Dir,
          dirIdentity: r503Id,
          snapshot: { at: '2026-12-20T00:00:00.000Z', digest: '9'.repeat(64) },
          snapJson: '{"new":true}',
          writesBaseline: false,
          staticHtml: 'new-html',
          hooks: {
            onBeforeRename: (name) => {
              if (name === TRAJECTORY_PUBLICATION_MARKER) throw new Error('simulated final marker rename EIO');
            },
            restorePriorMarker: () => {
              throw new Error('simulated prior marker restore EROFS');
            },
          },
        });
      } catch (e) {
        r503Err = e;
      }
      expect(r503Err).toBeInstanceOf(PublicationRecoveryError);
      expect((r503Err as PublicationRecoveryError).message).toContain('simulated prior marker restore EROFS');
      expect((r503Err as PublicationRecoveryError).message).toContain('simulated final marker rename EIO');
      expect((r503Err as PublicationRecoveryError).recoveryDetails[0]).toContain(TRAJECTORY_PUBLICATION_MARKER);
      expect(readFileSync(join(r503Dir, 'index.html'), 'utf8')).toBe('orig-html');
      expect(readFileSync(join(r503Dir, 'snapshot.json'), 'utf8')).toBe(r4Raw);
      expect(inspectPublicationState(r503Dir).marker).toMatchObject({ status: 'publishing' });

      // R5-04: First-publication interruption (publishing marker + index.html, NO snapshot.json) is reported by BOTH `list` and `status`.
      const firstIntState = join(root, 'xdg-first-int');
      const firstIntDir = join(firstIntState, 'syzygy', 'trajectory', 'interrupted-first-run');
      const unrelatedEmptyDir = join(firstIntState, 'syzygy', 'trajectory', 'unrelated-empty-dir');
      mkdirSync(firstIntDir, { recursive: true });
      mkdirSync(unrelatedEmptyDir, { recursive: true });
      writeFileSync(join(firstIntDir, 'index.html'), '<!doctype html>');
      writePublicationMarker(firstIntDir, captureDirIdentity(firstIntDir), {
        status: 'publishing',
        committedDigest: null,
        committedSnapshotSha: null,
        at: '2026-12-20T00:00:00.000Z',
      });
      let firstIntListOut = '';
      let firstIntStatusErr = '';
      process.env['XDG_STATE_HOME'] = firstIntState;
      process.stdout.write = ((chunk: string | Uint8Array) => {
        firstIntListOut += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        return true;
      }) as typeof process.stdout.write;
      process.stderr.write = ((chunk: string | Uint8Array) => {
        firstIntStatusErr += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        return true;
      }) as typeof process.stderr.write;
      try {
        expect(await runCli(['list'])).toBe(0);
        expect(await runCli(['status', repo, '--out', firstIntDir])).toBe(1);
      } finally {
        process.stdout.write = origStdout;
        process.stderr.write = origErrWrite;
        if (prevXdg === undefined) delete process.env['XDG_STATE_HOME'];
        else process.env['XDG_STATE_HOME'] = prevXdg;
      }
      expect(firstIntListOut).toContain('interrupted-first-run');
      expect(firstIntListOut).toContain('[incomplete publication]');
      expect(firstIntListOut).not.toContain('unrelated-empty-dir');
      expect(firstIntStatusErr).toMatch(/did not complete/i);

      // Successful publish reconciles marker back to complete matching exact serialized snapshot.json bytes, sweeps ONLY owned dead-PID tmpfiles, and preserves user backups & rollback `.bak` files.
      const pubReconcileDir = join(root, 'pub-reconcile-out');
      mkdirSync(pubReconcileDir, { recursive: true });
      writeFileSync(join(pubReconcileDir, 'index.html.tmp.99999999.aabbccdd00112233'), 'orphan');
      writeFileSync(join(pubReconcileDir, 'backup.tar.bak.20261227.01'), 'keep-user-backup');
      writeFileSync(join(pubReconcileDir, 'index.html.bak.99999999.aabbccdd00112233'), 'keep-rollback-bak');
      expect(await runCli([repo, '--tracker', 'git-only', '--out', pubReconcileDir, '--no-history'])).toBe(0);
      expect(existsSync(join(pubReconcileDir, 'index.html.tmp.99999999.aabbccdd00112233'))).toBe(false);
      expect(existsSync(join(pubReconcileDir, 'backup.tar.bak.20261227.01'))).toBe(true);
      expect(existsSync(join(pubReconcileDir, 'index.html.bak.99999999.aabbccdd00112233'))).toBe(true);
      const completedMarker = inspectPublicationState(pubReconcileDir).marker;
      const publishedRawSnap = readFileSync(join(pubReconcileDir, 'snapshot.json'), 'utf8');
      expect(completedMarker).toMatchObject({
        status: 'complete',
        committedDigest: JSON.parse(publishedRawSnap).digest,
        committedSnapshotSha: sha256Utf8(publishedRawSnap),
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('verifies historical v1 digests, rejects tampered snapshots and FIFOs, and checks status repository identity', async () => {
    const root = mkdtempSync(join(tmpdir(), 'traj-cli-dig-'));
    try {
      const repo = createTempGitRepo(root);
      const outDir = join(root, 'out');
      mkdirSync(outDir, { recursive: true });
      expect(await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--no-history'])).toBe(0);

      // FIFO at outDir/snapshot.json fails closed without hanging loadCompatiblePriorSnapshot (Neon F-06).
      const fifoOutDir = join(root, 'fifo-out');
      mkdirSync(fifoOutDir, { recursive: true });
      execFileSync('mkfifo', [join(fifoOutDir, 'snapshot.json')]);
      expect(await runCli([repo, '--tracker', 'git-only', '--out', fifoOutDir, '--no-history'])).toBe(1);

      // Hardcoded golden v1 snapshot digests from commit 1f955e285 AND 543f1177c both pass validate/export/status, while tampering fails with 1f955e285 compatibility hint (R2-01 / ASR-10):
      const validSnapObj = JSON.parse(readFileSync(join(outDir, 'snapshot.json'), 'utf8')) as Parameters<typeof computeCanonicalSnapshotDigest>[0] & { digest: string };
      expect(matchesSnapshotDigest(validSnapObj, validSnapObj.digest)).toBe(true);
      const goldenBase = {
        schema: 'trajectory-snapshot/v1' as const,
        project: { id: 'a'.repeat(64), name: 'golden-proj', repoUrl: 'https://github.com/example/golden', tracker: 'beads' },
        sha: 'b'.repeat(40),
        at: '2026-12-26T00:00:00.000Z',
        areas: ['Core'],
        areaSource: 'auto-derived' as const,
        items: [
          { id: 'g-1', uri: 'https://github.com/example/golden/beads/g-1', name: 'First item', kind: 'task', nativeKind: 'beads-item', status: 'open', trackerState: 'open', priority: 1, created: '2026-12-01T00:00:00.000Z', ready: true, requires: [], area: 0, refs: [], tracker: 'beads' },
          { id: 'g-2', uri: 'https://github.com/example/golden/beads/g-2', name: 'Second item', kind: 'task', nativeKind: 'beads-item', status: 'blocked', trackerState: 'blocked', priority: 2, created: '2026-12-02T00:00:00.000Z', ready: false, requires: ['g-1'], area: 0, refs: [], tracker: 'beads' },
        ],
        details: {
          'g-1': { labels: ['core'], comments: [], events: [] },
          'g-2': { labels: ['core'], comments: [], events: [] },
        },
        gitrefs: {},
        coverage: { trackerStatus: 'read' as const, populationComplete: true, dependenciesCollected: true, gitStatus: 'read' as const, totalCommitsScanned: 1, commitsMatchingItems: 0, itemsWithCommits: 0, totalItems: 2, withheldFields: 0, withheldTitles: 0, unresolvedRequiresCount: 0, historyCollected: false, historySkippedReason: 'flag' as const },
      };
      const golden1f9Dir = join(root, 'golden-1f9');
      mkdirSync(golden1f9Dir, { recursive: true });
      const golden1f9Path = join(golden1f9Dir, 'snapshot.json');
      writeFileSync(golden1f9Path, JSON.stringify({ ...goldenBase, digest: '7138936712d8dbc6b86ec91a9fa857633a78dfe11cd945401b0363ddb77fbc6a' }));
      expect(await runCli(['validate', golden1f9Path])).toBe(0);
      expect(await runCli(['status', repo, '--out', golden1f9Dir])).toBe(0);
      expect(await runCli(['export-site', golden1f9Path, '--out', join(golden1f9Dir, 'site.json')])).toBe(0);
      expect(await runCli(['export-v02', golden1f9Path, '--out', join(root, 'golden-v02')])).toBe(0);
      const golden543Path = join(root, 'golden-543.json');
      writeFileSync(golden543Path, JSON.stringify({ ...goldenBase, digest: '08c670016988347c21cfe48968a7f1f7ca05794e32cd4dc1429051b3f0769ed9' }));
      expect(await runCli(['validate', golden543Path])).toBe(0);
      const goldenTamperedPath = join(root, 'golden-tampered.json');
      writeFileSync(
        goldenTamperedPath,
        JSON.stringify({
          ...goldenBase,
          items: [{ ...goldenBase.items[0]!, name: 'Tampered title' }, goldenBase.items[1]!],
          digest: '7138936712d8dbc6b86ec91a9fa857633a78dfe11cd945401b0363ddb77fbc6a',
        }),
      );
      let mismatchErrText = '';
      const origErrW = process.stderr.write.bind(process.stderr);
      process.stderr.write = ((chunk: string | Uint8Array) => {
        mismatchErrText += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        return true;
      }) as typeof process.stderr.write;
      try {
        expect(await runCli(['validate', goldenTamperedPath])).toBe(1);
      } finally {
        process.stderr.write = origErrW;
      }
      expect(mismatchErrText).toContain('DIGEST_MISMATCH');
      expect(mismatchErrText).toContain('1f955e285');

      const keyPermGolden = {
        ...goldenBase,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        items: goldenBase.items.map((it) => Object.fromEntries(Object.entries(it).reverse()) as any),
        details: Object.fromEntries(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          Object.entries(goldenBase.details).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).reverse()) as any]),
        ),
      };
      expect(computeCanonicalSnapshotDigest(keyPermGolden)).toBe(computeCanonicalSnapshotDigest(goldenBase));
      expect(computeTrackerContentDigest(keyPermGolden)).toBe(computeTrackerContentDigest(goldenBase));

      const tamperedSnapPath = join(root, 'tampered-snap.json');
      const tamperedObj = JSON.parse(readFileSync(join(outDir, 'snapshot.json'), 'utf8')) as { project: { name: string } };
      tamperedObj.project.name = 'Tampered Name Without Updating Digest';
      writeFileSync(tamperedSnapPath, JSON.stringify(tamperedObj));
      expect(await runCli(['validate', tamperedSnapPath])).toBe(1);
      let fifoErrText = '';
      process.stderr.write = ((chunk: string | Uint8Array) => {
        fifoErrText += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        return true;
      }) as typeof process.stderr.write;
      try {
        expect(await runCli(['validate', join(fifoOutDir, 'snapshot.json')])).toBe(1);
      } finally {
        process.stderr.write = origErrW;
      }
      expect(fifoErrText).toMatch(/non-regular file/i);
      expect(fifoErrText).not.toContain('(IO_ERROR)');

      // `trajectory status <other-repo|missing-repo> --out <outDir>` warns on identity mismatch or missing repo path (Codex R1-22 / R2-18).
      const otherRepo = join(root, 'other-repo');
      mkdirSync(otherRepo, { recursive: true });
      execFileSync('git', ['init', '-b', 'main'], { cwd: otherRepo, encoding: 'utf8' });
      const origOutWrite = process.stdout.write.bind(process.stdout);
      let statusOut = '';
      process.stdout.write = ((chunk: string | Uint8Array) => {
        statusOut += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        return true;
      }) as typeof process.stdout.write;
      try {
        expect(await runCli(['status', otherRepo, '--out', outDir])).toBe(0);
        expect(await runCli(['status', join(root, 'nonexistent-repo'), '--out', outDir])).toBe(0);
      } finally {
        process.stdout.write = origOutWrite;
      }
      expect(statusOut).toMatch(/warning:.*different repository/i);
      expect(statusOut).toMatch(/warning:.*not found.*unverified/i);
      expect(await runCli(['status', repo, '--out', outDir])).toBe(0);

      // Codex R4-06: CLI `status` translates legacy `SEC-5 screening` in stored trackerReason without mutating snapshot.json.
      const legacyReasonDir = join(root, 'legacy-status-reason');
      mkdirSync(legacyReasonDir, { recursive: true });
      const legacyPartialSnap = {
        ...goldenBase,
        coverage: {
          ...goldenBase.coverage,
          trackerStatus: 'partial' as const,
          populationComplete: false,
          trackerReason: '1 item(s) excluded fail-closed because their ID failed SEC-5 screening.',
        },
      };
      const legacyPartialRaw = JSON.stringify({ ...legacyPartialSnap, digest: computeCanonicalSnapshotDigest(legacyPartialSnap) });
      writeFileSync(join(legacyReasonDir, 'snapshot.json'), legacyPartialRaw);
      let legacyReasonOut = '';
      process.stdout.write = ((chunk: string | Uint8Array) => {
        legacyReasonOut += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        return true;
      }) as typeof process.stdout.write;
      try {
        expect(await runCli(['status', repo, '--out', legacyReasonDir])).toBe(0);
      } finally {
        process.stdout.write = origOutWrite;
      }
      expect(legacyReasonOut).toContain('content screening');
      expect(legacyReasonOut).not.toContain('SEC-5');
      expect(readFileSync(join(legacyReasonDir, 'snapshot.json'), 'utf8')).toBe(legacyPartialRaw);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('collects GitHub issues/PRs honestly (withheld state, negated labels, undated closure, missing deps) and preserves Profile 0.2 identity', async () => {
    expect(parseGitHubSlug('https://github.com/acme/widget')).toBe('acme/widget');
    expect(parseGitHubSlug('https://gitlab.com/acme/widget')).toBeUndefined();
    expect(parseGitHubSlug('https://github.com/--bad/repo')).toBeUndefined();

    // Direct GitHub normalization checks for withheld/missing state and expanded negated labels (R2-09 / R3-20).
    const ghSc = createScreener();
    const ghEdge = normalizeGitHubItems(
      [
        { number: 1, title: 'Withheld state issue', state: 'api_key=sk-secret99999', labels: [{ name: 'not blocked' }, { name: 'non-critical' }, { name: 'not P0' }, { name: 'not later' }] },
        { number: 2, title: 'Missing state issue', labels: [{ name: 'unblocked' }, { name: 'no-backlog' }] },
        { number: 3, title: 'Closed without date', state: 'CLOSED', updatedAt: '2026-12-09T00:00:00Z' },
      ],
      [
        { number: 4, title: 'Withheld state PR', state: 'Bearer secretpr99999' },
      ],
      ghSc,
      { tracker: 'fixture' },
    );
    expect(ghEdge.items.find((i) => i.id === 'gh-1')?.status).toBe('unknown');
    expect(ghEdge.items.find((i) => i.id === 'gh-1')?.priority).toBeNull();
    expect(ghEdge.items.find((i) => i.id === 'gh-2')?.status).toBe('unknown');
    expect(ghEdge.items.find((i) => i.id === 'gh-3')?.closed).toBeUndefined();
    expect(ghEdge.items.find((i) => i.id === 'pr-4')?.status).toBe('unknown');
    // Multi-assignee determinism + structured array + <=500-char round-trip bound + exact-limit completeness check (R1-10 / R2-14 / R2-16 / R2-F5).
    const ghMultiA = normalizeGitHubItems(
      [{ number: 9, title: 'Multi', state: 'OPEN', assignees: [{ login: 'zoe' }, { login: 'amy' }] }],
      [],
      ghSc,
      { tracker: 'fixture' },
    );
    const ghMultiB = normalizeGitHubItems(
      [{ number: 9, title: 'Multi', state: 'OPEN', assignees: [{ login: 'amy' }, { login: 'zoe' }] }],
      [],
      ghSc,
      { tracker: 'fixture' },
    );
    expect(ghMultiA.details['gh-9']!.assignee).toBe('amy, zoe');
    expect(ghMultiB.details['gh-9']!.assignee).toBe('amy, zoe');
    expect(ghMultiA.details['gh-9']!.assignees).toEqual(['amy', 'zoe']);

    const manyAssignees = Array.from({ length: 25 }, (_, i) => ({ login: `engineer-${String(i).padStart(2, '0')}-very-long-login-name` }));
    const ghMany = normalizeGitHubItems([{ number: 10, title: 'Many assignees', state: 'OPEN', assignees: manyAssignees }], [], createScreener(), {
      tracker: 'fixture',
      maxIssues: 1,
      reportedIssueCount: 1,
      reportedPrCount: 0,
    });
    expect(ghMany.populationComplete).toBe(true);
    expect(ghMany.trackerStatus).toBe('read');
    expect(typeof ghMany.details['gh-10']!.assignee).toBe('string');
    expect((ghMany.details['gh-10']!.assignee as string).length).toBeLessThanOrEqual(500);
    expect(ghMany.details['gh-10']!.assignees).toHaveLength(25);
    const ghAtLimitTrunc = normalizeGitHubItems([{ number: 10, title: 'Trunc', state: 'OPEN' }], [], createScreener(), {
      tracker: 'fixture',
      maxIssues: 1,
      reportedIssueCount: 2,
      reportedPrCount: 0,
    });
    expect(ghAtLimitTrunc.populationComplete).toBe(false);

    const root = mkdtempSync(join(tmpdir(), 'traj-gh-v02-'));
    try {
      const repo = createTempGitRepo(root);
      // SEC-3 GitHub collector boundary test (Neon #2 / Claude #1 / R4-02): repo-local `gh` on PATH must NEVER execute!
      const repoGhDir = join(repo, 'node_modules', '.bin');
      mkdirSync(repoGhDir, { recursive: true });
      const evilGh = join(repoGhDir, 'gh');
      writeFileSync(evilGh, '#!/bin/sh\necho "[]"\n', { mode: 0o755 });
      const origPath = process.env['PATH'];
      process.env['PATH'] = repoGhDir;
      try {
        await expect(collectGitHub('https://github.com/acme/widget', createScreener(), { repoPath: repo })).rejects.toThrow(/ENOENT|not found/i);
      } finally {
        process.env['PATH'] = origPath;
      }
      rmSync(join(repo, 'node_modules'), { recursive: true, force: true });

      const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
      writeFileSync(join(repo, 'feature.txt'), 'ok\n');
      git('add', 'feature.txt');
      git('commit', '-m', 'fix: close #42 and land PR #7');

      const snap = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-10T00:00:00.000Z',
        githubFixture: {
          issues: [
            {
              number: 42,
              title: 'Resolve tailnet bind check',
              state: 'OPEN',
              labels: [{ name: 'bug' }, { name: 'P0' }, { name: 'blocked' }, { name: 'api_key=p3_secret12345' }],
              author: { login: 'alice' },
              assignees: [{ login: 'bob' }],
              body: 'Needs owner confirmation.',
              createdAt: '2026-12-01T00:00:00Z',
              updatedAt: '2026-12-04T00:00:00Z',
            },
            {
              number: 43,
              title: 'Untriaged unlabeled issue',
              state: 'OPEN',
              labels: [{ name: 'secret=P1_leakedvalue' }, { name: 'not blocked' }],
              author: { login: 'alice' },
              createdAt: '2026-12-02T00:00:00Z',
            },
          ],
          prs: [
            {
              number: 7,
              title: 'Bearer supersecrettoken12345',
              state: 'MERGED',
              isDraft: false,
              labels: [{ name: 'enhancement' }],
              author: { login: 'carol' },
              body: 'Implements fix.',
              createdAt: '2026-12-02T00:00:00Z',
              mergedAt: '2026-12-05T00:00:00Z',
            },
            {
              number: 8,
              title: 'Draft streaming support',
              state: 'OPEN',
              isDraft: true,
              labels: [],
              author: { login: 'dave' },
              createdAt: '2026-12-06T00:00:00Z',
            },
          ],
        },
      });
      expect(snap.items.map((i) => i.id)).toEqual(['gh-42', 'gh-43', 'pr-7', 'pr-8']);
      expect(snap.items.find((i) => i.id === 'gh-42')?.priority).toBe(0);
      expect(snap.items.find((i) => i.id === 'gh-42')?.priorityInferred).toBe(true);
      expect(snap.items.find((i) => i.id === 'gh-42')?.status).toBe('blocked');
      expect(snap.items.find((i) => i.id === 'gh-43')?.priority).toBeNull();
      expect(snap.items.find((i) => i.id === 'gh-43')?.status).toBe('open');
      expect(snap.items.find((i) => i.id === 'pr-7')?.titleWithheld).toBe(true);
      expect(snap.items.find((i) => i.id === 'pr-8')?.status).toBe('proposed');
      expect(snap.items.find((i) => i.id === 'pr-8')?.statusInferred).toBe(true);

      // Site contract discloses missing GitHub dependencies, inferred priority/state/kind, and untriaged open -> state 'unknown'.
      const site = toSiteContract(snap);
      expect(site.entities.some((e) => e.id === 'work:gh/42')).toBe(true);
      expect(site.entities.some((e) => e.id === 'work:gh-pr/7')).toBe(true);
      expect(site.entities.find((e) => e.id === 'work:gh/42')?.facts.priority).toEqual({ value: 0, label: 'inferred', sources: ['tracker#gh-42'] });
      expect(site.entities.find((e) => e.id === 'work:gh/43')?.facts.state).toBe('unknown');
      expect(site.unknowns.some((u) => /blocking dependencies/i.test(u.question))).toBe(true);

      // Validate Profile 0.2 export against the real apps/trajectory-study/v02 verifier!
      const v02InputUrl = new URL('../../../../apps/trajectory-study/v02/input.mjs', import.meta.url).href;
      const v02ProjectUrl = new URL('../../../../apps/trajectory-study/v02/project.mjs', import.meta.url).href;
      const v02Input = (await import(v02InputUrl)) as {
        native(text: string): unknown[];
        resolve(rows: unknown[], authority: { capture: string; identity: string; issuers: string[] }): { rows: unknown[] };
      };
      const v02Project = (await import(v02ProjectUrl)) as {
        project02(rows: unknown[]): { profile: string; coverage: string; items: Array<{ id: string; uri: string }>; revision: string };
      };

      const exported = exportProfile02(snap);
      // GitHub fixture lacks structured blocking dependencies -> Profile 0.2 coverage MUST be Partial, and label-inferred status/priority are NOT exported as observed facts (Claude Med #2 / Codex R1-09).
      expect(exported.coverage).toBe('Partial');
      expect(exported.tripleCount).toBeLessThanOrEqual(900);
      expect(exported.ntriples).not.toContain('/options/status/blocked>');
      expect(exported.ntriples).not.toContain('/options/priority/P0>');
      const projected = v02Project.project02(v02Input.resolve(v02Input.native(exported.ntriples), exported.authority).rows);
      expect(projected.profile).toBe('0.2');
      expect(projected.coverage).toBe('Partial');
      expect(projected.items).toHaveLength(4);

      // Profile 0.2 sub-millisecond closed ranking selects newer `.0001Z` over older `.000Z`,
      // and ranks recorded closure timestamps strictly ahead of undated closures even with newer creation dates (R4-11 / R5-17).
      const subMsV02Snap = buildSyntheticSnapshot(2);
      subMsV02Snap.items[0]!.status = 'closed';
      subMsV02Snap.items[0]!.closed = '2026-12-10T00:00:00.000Z';
      subMsV02Snap.items[1]!.status = 'closed';
      subMsV02Snap.items[1]!.closed = '2026-12-10T00:00:00.0001Z';
      const subMsV02 = exportProfile02(subMsV02Snap, { maxItems: 1 });
      const subMsProj = v02Project.project02(v02Input.resolve(v02Input.native(subMsV02.ntriples), subMsV02.authority).rows);
      expect(subMsProj.items.map((i) => i.id)).toEqual([subMsV02Snap.items[1]!.id]);

      const undatedRankSnap = buildSyntheticSnapshot(3);
      undatedRankSnap.items[0]!.status = 'closed';
      undatedRankSnap.items[0]!.created = '2026-12-01T00:00:00.000Z';
      undatedRankSnap.items[0]!.closed = '2026-12-12T00:00:00.000Z';
      undatedRankSnap.items[1]!.status = 'closed';
      undatedRankSnap.items[1]!.created = '2026-12-15T00:00:00.000Z';
      delete undatedRankSnap.items[1]!.closed;
      undatedRankSnap.items[2]!.status = 'closed';
      undatedRankSnap.items[2]!.created = null;
      delete undatedRankSnap.items[2]!.closed;
      const datedFirst = exportProfile02(undatedRankSnap, { maxItems: 1 });
      const datedFirstProj = v02Project.project02(v02Input.resolve(v02Input.native(datedFirst.ntriples), datedFirst.authority).rows);
      expect(datedFirstProj.items.map((i) => i.id)).toEqual([undatedRankSnap.items[0]!.id]);
      const undatedTwo = exportProfile02(
        {
          ...undatedRankSnap,
          items: undatedRankSnap.items.slice(1),
          details: { [undatedRankSnap.items[1]!.id]: undatedRankSnap.details[undatedRankSnap.items[1]!.id]!, [undatedRankSnap.items[2]!.id]: undatedRankSnap.details[undatedRankSnap.items[2]!.id]! },
          coverage: { ...undatedRankSnap.coverage, totalItems: 2 },
        },
        { maxItems: 1 },
      );
      const undatedTwoProj = v02Project.project02(v02Input.resolve(v02Input.native(undatedTwo.ntriples), undatedTwo.authority).rows);
      expect(undatedTwoProj.items.map((i) => i.id)).toEqual([undatedRankSnap.items[1]!.id]);

      // Complete Beads snapshot (complete population + dependenciesCollected=true) exports Complete, is invariant to requires order,
      // and keeps emoji straddling char 320 (R1-05 / Neon F-08 / Claude R3-3).
      const beadsComplete = buildSyntheticSnapshot(4);
      beadsComplete.items[0]!.name = `${'a'.repeat(319)}🚀 trailing`;
      beadsComplete.items[2]!.requires = [beadsComplete.items[0]!.id, beadsComplete.items[1]!.id];
      const beadsExpA = exportProfile02(beadsComplete);
      beadsComplete.items[2]!.requires = [beadsComplete.items[1]!.id, beadsComplete.items[0]!.id];
      const beadsExpB = exportProfile02(beadsComplete);
      expect(beadsExpA.coverage).toBe('Complete');
      expect(beadsExpA.authority.capture).toBe(beadsExpB.authority.capture);
      expect(beadsExpA.ntriples).toContain(`"${'a'.repeat(319)}"`);
      expect(beadsExpA.ntriples).not.toContain('"Title withheld"');

      // Display-name rename OR conflicting project.id with same repoUrl preserves exact canonical issuer (R2-14 / R3-09 / R5-10).
      const renamedExport = exportProfile02({ ...snap, project: { ...snap.project, id: 'f'.repeat(64), name: 'Totally Renamed Project' } });
      expect(renamedExport.authority.issuers).toEqual(exported.authority.issuers);
      // Remote-less snapshot lacking canonical project.id is refused explicitly instead of deriving ambiguous display-name issuer (R5-10).
      expect(() =>
        exportProfile02({
          ...snap,
          project: { name: 'Ambiguous Local', tracker: 'beads' },
        }),
      ).toThrow(/canonical project identity/i);
      const renamedProj = v02Project.project02(v02Input.resolve(v02Input.native(renamedExport.ntriples), renamedExport.authority).rows);
      expect(renamedProj.items.map((i) => i.id).sort()).toEqual(projected.items.map((i) => i.id).sort());
      expect(renamedProj.items.map((i) => i.uri).sort()).toEqual(projected.items.map((i) => i.uri).sort());
      expect(projected.items.every((i) => typeof i.uri === 'string' && i.uri.length > 0)).toBe(true);

      // Exporting the same snapshot with different --max-items slices OR different exported facts/coverage
      // (even if snapshot.digest is unchanged) yields distinct capture IRIs and sourceRevision (R2-14 / R3-22).
      const slice2 = exportProfile02(snap, { maxItems: 2 });
      expect(slice2.coverage).toBe('Partial');
      expect(slice2.authority.capture).not.toBe(exported.authority.capture);
      const titleMutated = {
        ...snap,
        items: snap.items.map((i) => (i.id === 'gh-42' ? { ...i, name: 'Updated title only' } : i)),
      };
      const titleExport = exportProfile02(titleMutated);
      expect(titleExport.authority.capture).not.toBe(exported.authority.capture);
      const titleProj = v02Project.project02(v02Input.resolve(v02Input.native(titleExport.ntriples), titleExport.authority).rows);
      expect(titleProj.revision).not.toBe(projected.revision);

      // Changing ONLY Git HEAD (holding time, coverage, titles, and items constant) yields distinct capture IRI AND sourceRevision (R4-09).
      const headMutated = { ...snap, sha: 'f'.repeat(40) };
      const headExport = exportProfile02(headMutated);
      expect(headExport.authority.capture).not.toBe(exported.authority.capture);
      const headProj = v02Project.project02(v02Input.resolve(v02Input.native(headExport.ntriples), headExport.authority).rows);
      expect(headProj.revision).not.toBe(projected.revision);

      // Unresolved requires (aggregate OR per-item) flips Complete -> Partial and changes capture identity in Profile 0.2 (R2-15 / R3-22).
      const unresExport = exportProfile02({ ...beadsComplete, coverage: { ...beadsComplete.coverage, unresolvedRequiresCount: 1 } });
      expect(unresExport.coverage).toBe('Partial');
      expect(unresExport.authority.capture).not.toBe(beadsExpA.authority.capture);
      const perItemUnres = exportProfile02({
        ...beadsComplete,
        items: beadsComplete.items.map((i, idx) => (idx === 0 ? { ...i, unresolvedRequires: 1 } : i)),
      });
      expect(perItemUnres.coverage).toBe('Partial');
      expect(perItemUnres.authority.capture).not.toBe(beadsExpA.authority.capture);

      // Boundary stress: >500 char project name + secret in name/status + 120 items must still pass real verifier!
      const stressSnap = buildSyntheticSnapshot(120);
      stressSnap.project.name = `proj-api_key=sk-secret999999-${'x'.repeat(550)}`;
      stressSnap.items[0]!.status = 'Bearer secretstatus9999';
      const stressExport = exportProfile02(stressSnap);
      expect(stressExport.coverage).toBe('Partial');
      expect(stressExport.tripleCount).toBeLessThanOrEqual(900);
      expect(stressExport.ntriples).not.toContain('sk-secret999999');
      expect(stressExport.ntriples).not.toContain('secretstatus9999');
      const stressProj = v02Project.project02(v02Input.resolve(v02Input.native(stressExport.ntriples), stressExport.authority).rows);
      expect(stressProj.coverage).toBe('Partial');
      expect(stressProj.items.length).toBe(stressExport.includedItems);

      const snapFile = join(root, 'snap.json');
      const v02Dir = join(root, 'v02-out');
      writeFileSync(snapFile, JSON.stringify(snap));
      expect(await runCli(['export-v02', snapFile, '--out', v02Dir])).toBe(0);
      expect(existsSync(join(v02Dir, 'snapshot.nt'))).toBe(true);
      expect(existsSync(join(v02Dir, 'authority.json'))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('manages output lockfiles and stale .evict recovery guards fail-closed', async () => {
    const root = mkdtempSync(join(tmpdir(), 'traj-lock-'));
    try {
      // Lockfile safety (R2-04 / R4-04 / Neon F-07): empty/corrupt lock refused; dead-PID lock auto-recovers; stale/unrecognized `.evict` fails closed within 300-char diagnostic budget.
      const testLock = join(root, 'test.lock');
      writeFileSync(testLock, '');
      expect(() => acquireDirLock(testLock)).toThrow(/Unrecognized output lock/i);
      writeFileSync(testLock, '99999999:0123456789abcdef\n');
      const releaseRecovered = acquireDirLock(testLock);
      expect(readFileSync(testLock, 'utf8')).toMatch(new RegExp(`^${process.pid}:[0-9a-f]{16}\n$`));
      releaseRecovered();
      expect(existsSync(testLock)).toBe(false);
      expect(existsSync(`${testLock}.evict`)).toBe(false);

      // Stale/unrecognized `.evict` guard fails closed with full path preserved under 300-char sanitizeDiagnostic limit (R4-04 / Neon F-07).
      const deepEvictDir = join(root, 'nested-long-directory-name-for-xdg-state-path-verification');
      mkdirSync(deepEvictDir, { recursive: true });
      const deepLock = join(deepEvictDir, 'feedback-notes.lock');
      writeFileSync(deepLock, '99999999:0123456789abcdef\n');
      writeFileSync(`${deepLock}.evict`, 'corrupt-evict-guard');
      let badEvictErr: unknown;
      try { acquireDirLock(deepLock); } catch (e) { badEvictErr = e; }
      expect(sanitizeDiagnostic(badEvictErr)).toContain(`${deepLock}.evict`);
      // Lock-held error on deep XDG-length path keeps full lock path + recovery guidance within 300-char sanitizeDiagnostic (Neon R2-F4).
      writeFileSync(deepLock, `${process.pid}:0123456789abcdef\n`);
      let heldLockErr: unknown;
      try { acquireDirLock(deepLock); } catch (e) { heldLockErr = e; }
      const heldDiag = sanitizeDiagnostic(heldLockErr);
      expect(heldDiag).toContain(deepLock);
      expect(heldDiag).toContain('if that PID is unrelated');
      rmSync(deepLock, { force: true });

      writeFileSync(testLock, '99999999:0123456789abcdef\n');
      writeFileSync(`${testLock}.evict`, '99999999:fedcba9876543210\n');
      expect(() => acquireDirLock(testLock)).toThrow(/Stale lock recovery guard.*remove/i);
      writeFileSync(`${testLock}.evict`, `${process.pid}:fedcba9876543210\n`);
      expect(() => acquireDirLock(testLock)).toThrow(/Concurrent lock recovery in progress/i);
      rmSync(testLock, { force: true });
      rmSync(`${testLock}.evict`, { force: true });

      // Pre-acquired lock passed into startLocalServer is released if startup validation fails (R3-16).
      const preLockPath = join(root, 'pre.lock');
      const preRelease = acquireDirLock(preLockPath);
      await expect(
        startLocalServer({
          html: '<!doctype html>',
          outDir: root,
          validIds: new Set(['proj-1']),
          projectId: computeProjectId({ name: 'proj-a', tracker: 'fixture' }),
          host: '0.0.0.0',
          port: 0,
          releaseLock: preRelease,
        }),
      ).rejects.toThrow(/SEC-1/);
      expect(existsSync(preLockPath)).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('hardens loopback preview server with zero-cookie auth, idempotent feedback, byte caps, and project isolation', async () => {
    const root = mkdtempSync(join(tmpdir(), 'traj-srv-'));
    try {

      const projectIdA = computeProjectId({ name: 'proj-a', tracker: 'fixture' });
      const projectIdB = computeProjectId({ name: 'proj-b', tracker: 'fixture' });
      const notesFileA = join(root, `feedback-notes-${projectIdA.slice(0, 12)}.json`);

      const started = await startLocalServer({
        html: '<!doctype html><title>PRIVATE_PROJECT_A</title>',
        outDir: root,
        validIds: new Set(['proj-1']),
        projectId: projectIdA,
        host: '127.0.0.1',
        port: 0,
      });
      const authHeaders = { 'X-Trajectory': 'feedback-v1', 'X-Trajectory-Token': started.token };
      const pageHeaders = { 'X-Trajectory': 'page-v1', 'X-Trajectory-Token': started.pageToken };
      try {
        // Post-listen socket error must NOT prematurely release feedback-notes.lock while server stays alive (Neon F-07).
        started.server.emit('error', new Error('transient EMFILE'));
        expect(existsSync(join(root, 'feedback-notes.lock'))).toBe(true);
        // Legacy `?token=` query parameter is removed (bootstrap shell uses #auth= exclusively, S-1).
        const shellHtml = await (await fetch(`${started.url}`)).text();
        expect(shellHtml).not.toContain('URLSearchParams');

        // Second server on same outDir is rejected by single-writer lockfile.
        await expect(
          startLocalServer({
            html: '<!doctype html>',
            outDir: root,
            validIds: new Set(['proj-1']),
            projectId: projectIdA,
            host: '127.0.0.1',
            port: 0,
          }),
        ).rejects.toThrow(/holds|already owns|lock/i);

        // SEC-1 zero-cookie origin-isolated auth (R4-01 / Claude #4):
        // - GET / returns static zero-data bootstrap shell with NO Set-Cookie, NO project data, NO tokens.
        // - authUrl carries #auth=<pageToken> fragment (distinct from API token!).
        // - GET /app requires X-Trajectory: page-v1 + pageToken (rejects missing header 403, wrong token or API token 401).
        // - GET /feedback rejects pageToken (401).
        expect(started.authUrl).toBe(`${started.url}#auth=${started.pageToken}`);
        expect(started.pageToken).not.toBe(started.token);
        const shellRes = await fetch(started.url);
        expect(shellRes.status).toBe(200);
        expect(shellRes.headers.get('set-cookie')).toBeNull();
        expect(shellRes.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
        const shellBody = await shellRes.text();
        expect(shellBody).not.toContain('PRIVATE_PROJECT_A');
        expect(shellBody).not.toContain(started.token);
        expect(shellBody).not.toContain(started.pageToken);
        expect((await fetch(`${started.url}app`)).status).toBe(403);
        expect((await fetch(`${started.url}app`, { headers: { 'X-Trajectory': 'page-v1' } })).status).toBe(401);
        expect((await fetch(`${started.url}app`, { headers: { 'X-Trajectory': 'page-v1', 'X-Trajectory-Token': started.token } })).status).toBe(401);
        const appRes = await fetch(`${started.url}app`, { headers: pageHeaders });
        expect(appRes.status).toBe(200);
        expect(appRes.headers.get('set-cookie')).toBeNull();
        expect(await appRes.text()).toContain('PRIVATE_PROJECT_A');
        // Feedback endpoint rejects pageToken too (separate credentials)!
        expect((await fetch(`${started.url}feedback`, { headers: { 'X-Trajectory': 'feedback-v1', 'X-Trajectory-Token': started.pageToken } })).status).toBe(401);

        // Cross-origin request is rejected with 403 (SEC-1).
        const badOrigin = await fetch(`${started.url}feedback`, {
          headers: { ...authHeaders, Origin: 'https://evil.example' },
        });
        expect(badOrigin.status).toBe(403);

        // Missing custom header -> 403; missing/wrong/non-ASCII session token -> 401 (never crashes timingSafeEqual, R3-03).
        expect((await fetch(`${started.url}feedback`)).status).toBe(403);
        expect((await fetch(`${started.url}feedback`, { headers: { 'X-Trajectory': 'feedback-v1' } })).status).toBe(401);
        expect((await fetch(`${started.url}feedback`, { headers: { 'X-Trajectory': 'feedback-v1', 'X-Trajectory-Token': 'wrong' } })).status).toBe(401);
        expect((await fetch(`${started.url}feedback`, { headers: { 'X-Trajectory': 'feedback-v1', 'X-Trajectory-Token': 'é'.repeat(48) } })).status).toBe(401);

        // Exact Content-Type check: lookalike `application/jsonx` rejected with 415; `application/json; charset=utf-8` admitted.
        const lookalikeCt = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/jsonx' },
          body: '{}',
        });
        expect(lookalikeCt.status).toBe(415);

        const oversize = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: 'x'.repeat(5000) }),
        });
        expect(oversize.status).toBe(413);

        // Tab-expansion self-DoS fix (R3-01): 450 raw chars expanding to 460 post-screen returns 400 and keeps store healthy!
        const tabOverflow = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: 'proj-1',
            intent: 'Question',
            request: '9'.repeat(32),
            text: `${'a'.repeat(439)}${'\t'.repeat(10)}b`,
          }),
        });
        expect(tabOverflow.status).toBe(400);
        expect((await fetch(`${started.url}feedback`, { headers: authHeaders })).status).toBe(200);

        const withheld = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'proj-1', intent: 'Concern', request: 'a'.repeat(32), text: 'api_key=sk-1234567890' }),
        });
        expect(withheld.status).toBe(422);

        const ok = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ id: 'proj-1', intent: 'Question', request: 'b'.repeat(32), text: 'Check retry bound.' }),
        });
        expect(ok.status).toBe(200);

        // Identical retry -> 200 idempotent; conflicting payload on same request key -> 409 Conflict!
        const dup = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'proj-1', intent: 'Question', request: 'b'.repeat(32), text: 'Check retry bound.' }),
        });
        expect(dup.status).toBe(200);
        const conflict = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'proj-1', intent: 'Question', request: 'b'.repeat(32), text: 'Different text!' }),
        });
        expect(conflict.status).toBe(409);

        const list = (await (await fetch(`${started.url}feedback`, { headers: authHeaders })).json()) as unknown[];
        expect(list).toHaveLength(1);

        // Write failure (read-only outDir OR .git introduced inside outDir mid-session, R5-04) returns 500 without crashing.
        chmodSync(root, 0o500);
        try {
          const ioErr = await fetch(`${started.url}feedback`, {
            method: 'POST',
            headers: { ...authHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: 'proj-1', intent: 'Context', request: 'c'.repeat(32), text: 'Should return 500 cleanly.' }),
          });
          expect(ioErr.status).toBe(500);
          expect((await fetch(`${started.url}app`, { headers: pageHeaders })).status).toBe(200);
        } finally {
          chmodSync(root, 0o700);
        }
        const midSessionGit = join(root, '.git');
        mkdirSync(midSessionGit);
        try {
          const sec4Err = await fetch(`${started.url}feedback`, {
            method: 'POST',
            headers: { ...authHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: 'proj-1', intent: 'Context', request: '7'.repeat(32), text: 'Refused if outDir becomes checkout.' }),
          });
          expect(sec4Err.status).toBe(500);
        } finally {
          rmSync(midSessionGit, { recursive: true, force: true });
        }

        // Serialized 512 KiB byte cap (R3-01): 3-byte UTF-8 notes crossing 512 KiB return 507 without corrupting the store!
        const utf8SeedNotes: Array<{ request: string; id: string; intent: string; text: string; at: string }> = [];
        const noteText = '中'.repeat(440);
        for (let i = 0; i < 450; i++) {
          const candidate = [
            ...utf8SeedNotes,
            {
              request: i.toString(16).padStart(32, '0'),
              id: 'proj-1',
              intent: 'Context',
              text: noteText,
              at: '2026-12-10T00:00:00.000Z',
            },
          ];
          const serialized = JSON.stringify({ schema: 'trajectory-feedback/v1', projectId: projectIdA, notes: candidate }, null, 2);
          if (Buffer.byteLength(serialized, 'utf8') > 512 * 1024 - 200) break;
          utf8SeedNotes.push(candidate[candidate.length - 1]!);
        }
        const seedJson = JSON.stringify({ schema: 'trajectory-feedback/v1', projectId: projectIdA, notes: utf8SeedNotes }, null, 2);
        expect(Buffer.byteLength(seedJson, 'utf8')).toBeLessThanOrEqual(512 * 1024);
        writeFileSync(notesFileA, seedJson);
        const byteCapRes = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'proj-1', intent: 'Context', request: 'f'.repeat(32), text: noteText }),
        });
        expect(byteCapRes.status).toBe(507);
        const afterCap = (await (await fetch(`${started.url}feedback`, { headers: authHeaders })).json()) as unknown[];
        expect(afterCap).toHaveLength(utf8SeedNotes.length);

        // Foreign valid ID inside same project envelope is scoped out of GET /feedback (R2-05).
        writeFileSync(
          notesFileA,
          JSON.stringify({
            schema: 'trajectory-feedback/v1',
            projectId: projectIdA,
            notes: [
              { request: 'd'.repeat(32), id: 'other-proj-9', intent: 'Context', text: 'Foreign project note', at: '2026-12-10T00:00:00.000Z' },
            ],
          }),
        );
        const scoped = (await (await fetch(`${started.url}feedback`, { headers: authHeaders })).json()) as unknown[];
        expect(scoped).toEqual([]);

        // Extra field, secret in id/text, wrong projectId, and corrupt `[null]` all fail visibly (500) without overwriting (R2-05 / R3-17).
        for (const badStore of [
          JSON.stringify({
            schema: 'trajectory-feedback/v1',
            projectId: projectIdA,
            notes: [{ request: 'e'.repeat(32), id: 'proj-1', intent: 'Question', text: 'hi', at: '2026-12-10T00:00:00.000Z', extra: 'api_key=sk-leak999' }],
          }),
          JSON.stringify({
            schema: 'trajectory-feedback/v1',
            projectId: projectIdA,
            notes: [{ request: 'f'.repeat(32), id: 'proj-1', intent: 'Question', text: 'api_key=sk-storedsecret999', at: '2026-12-10T00:00:00.000Z' }],
          }),
          JSON.stringify({
            schema: 'trajectory-feedback/v1',
            projectId: projectIdB,
            notes: [],
          }),
          JSON.stringify({
            schema: 'trajectory-feedback/v1',
            projectId: projectIdA,
            notes: [{ request: 'a'.repeat(32), id: 'proj-1', intent: 'Question', text: 'bad calendar date', at: '2026-02-30T00:00:00.000Z' }],
          }),
          '[null]',
        ]) {
          writeFileSync(notesFileA, badStore);
          expect((await fetch(`${started.url}feedback`, { headers: authHeaders })).status).toBe(500);
          expect(readFileSync(notesFileA, 'utf8')).toBe(badStore);
        }
      } finally {
        await new Promise<void>((res) => started.server.close(() => res()));
      }
      expect(existsSync(join(root, 'feedback-notes.lock'))).toBe(false);

      // Project-scoped feedback isolation across overlapping item ID `proj-1` sharing one outDir (R3-05).
      writeFileSync(
        notesFileA,
        JSON.stringify({
          schema: 'trajectory-feedback/v1',
          projectId: projectIdA,
          notes: [{ request: '1'.repeat(32), id: 'proj-1', intent: 'Context', text: 'Only project A', at: '2026-12-10T00:00:00.000Z' }],
        }),
      );
      const startedB = await startLocalServer({
        html: '<!doctype html><title>B</title>',
        outDir: root,
        validIds: new Set(['proj-1']),
        projectId: projectIdB,
        host: '127.0.0.1',
        port: 0,
      });
      try {
        const listB = (await (
          await fetch(`${startedB.url}feedback`, {
            headers: { 'X-Trajectory': 'feedback-v1', 'X-Trajectory-Token': startedB.token },
          })
        ).json()) as unknown[];
        expect(listB).toEqual([]);
      } finally {
        await new Promise<void>((res) => startedB.server.close(() => res()));
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('benchmarks synthetic chains and reports unavailable tracker metrics as Unknown on git-only runs', async () => {
    const root = mkdtempSync(join(tmpdir(), 'traj-bench-'));
    try {
      // Invalid CLI flags are rejected loudly without crashing.
      expect(await runCli(['benchmark', '--max-commits', 'abc'])).toBe(1);

      const rows = await benchmarkSynthetic([100, 1000, 5000]);
      // Unified isBlocked parity on benchmark rows (R4-23): synthetic-100 has 13 blocked live items (2 explicit + 11 waiting).
      expect(rows.find((r) => r.label === 'synthetic-100')?.blockedItems).toBe(13);
      // Codex R5-04: Ordinary synthetic rows mark chain reach check inapplicable (`null`), while `live-chain-4000` asserts `true`,
      // and a failing expected chain length reports `false` and fails the aggregate benchmark check.
      for (const label of ['synthetic-100', 'synthetic-1000', 'synthetic-5000']) {
        expect(rows.find((r) => r.label === label)?.reachCheckOk).toBeNull();
      }
      expect(rows.find((r) => r.label === 'live-chain-4000')?.reachCheckOk).toBe(true);
      expect(rows.every((r) => benchmarkRowPassed(r))).toBe(true);
      const badChainRow = measureSnapshot('live-chain-bad', 'synthetic', buildSyntheticSnapshot(10, { liveChain: true }), 0, undefined, 11);
      expect(badChainRow.reachCheckOk).toBe(false);
      expect(benchmarkRowPassed(badChainRow)).toBe(false);
      expect(formatBenchmarkMarkdown([badChainRow], '2026-12-27T00:00:00.000Z')).toContain('| FAIL |');

      // Absent/incomplete tracker in default auto benchmark mode fails collectionOk (R4-22 / Claude #6) AND reports commitsScanned=null (Unknown, not 0; R3-18),
      // while explicit git-only benchmark passes AND reports tracker-derived metrics as null / Unknown (Codex R1-21).
      const emptyBenchDir = join(root, 'empty-bench-repo');
      mkdirSync(emptyBenchDir);
      expect(await runCli(['benchmark', '--repos', emptyBenchDir])).toBe(1);
      const nonGitRow = await benchmarkRepo(emptyBenchDir, 'non-git-bench', { tracker: 'git-only', maxCommits: 10 });
      expect(nonGitRow.collectionOk).toBe(false);
      expect(nonGitRow.commitsScanned).toBeNull();
      expect(formatBenchmarkMarkdown([nonGitRow], '2026-12-27T00:00:00.000Z')).toContain('| Unknown | Unknown | Unknown | Unknown | Unknown |');
      const gitBenchRepo = createTempGitRepo(join(root, 'git-only-bench'));
      const gitBenchRow = await benchmarkRepo(gitBenchRepo, 'git-only-bench', { tracker: 'git-only', maxCommits: 10 });
      expect(gitBenchRow.collectionOk).toBe(true);
      expect(gitBenchRow.reachCheckOk).toBeNull();
      expect(benchmarkRowPassed(gitBenchRow)).toBe(true);
      expect(gitBenchRow.items).toBeNull();
      expect(gitBenchRow.liveItems).toBeNull();
      expect(gitBenchRow.blockedItems).toBeNull();
      expect(gitBenchRow.cycles).toBeNull();
      expect(gitBenchRow.commitsScanned).toBe(1);
      expect(gitBenchRow.commitsMatched).toBeNull();
      expect(gitBenchRow.itemsWithCommits).toBeNull();
      expect(gitBenchRow.withheldCommitSubjects).toBeNull();
      const gitBenchMd = formatBenchmarkMarkdown([gitBenchRow], '2026-12-27T00:00:00.000Z');
      expect(gitBenchMd).toContain('| Unknown | Unknown | Unknown | Unknown | 1 (Unknown) |');
      // Unsupported dependency coverage (GitHub) renders marked blocked and Unknown cycles; partial deps renders partial cycles (R3-11 / R4-15).
      const ghBenchMd = formatBenchmarkMarkdown([{ ...rows[0]!, dependencyCoverage: 'unsupported', blockedItems: 2, cycles: null }], '2026-12-27T00:00:00.000Z');
      expect(ghBenchMd).toContain('| 2 marked | Unknown |');
      const partialBenchMd = formatBenchmarkMarkdown([{ ...rows[0]!, dependencyCoverage: 'partial', blockedItems: 2, unlinkedBlocked: 1, cycles: 1 }], '2026-12-27T00:00:00.000Z');
      expect(partialBenchMd).toContain('| 2 (1; partial) | 1 (partial) |');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
