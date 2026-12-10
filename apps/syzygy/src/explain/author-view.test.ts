// The clone check behind PEX-REQ-003's author's view (polaris-explanation 0.2.10, syzygy-x0j4.10): an author attempt is given the
// clone's working tree, read-only, only when that tree is exactly the pinned commit's tracked files. Each case below changes one
// thing about a clean clone and expects the check to refuse it; the expected reasons are written out here, never imported.
import { chmodSync, mkdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { viewOfClone } from './git-source.js';
import { checkerGit, makeRepository } from './fixtures.testkit.js';

const FILES = { 'README.md': 'a subject\n', 'src/main.py': "print('subject')\n", 'docs/guide.md': 'a guide\n' };

function clean(files: Readonly<Record<string, string>> = FILES): { readonly clone: string; readonly pin: string } {
  const clone = join(tempDir('pex-view-'), 'subject');
  makeRepository(clone, files);
  return { clone, pin: checkerGit(clone, 'rev-parse', 'HEAD') };
}

describe('the author\'s view is given only on a clone whose working tree is the pinned commit (PEX-REQ-003)', () => {
  it('answers the clone\'s real path when its working tree is exactly the pinned commit\'s tracked files', async () => {
    const { clone, pin } = clean();
    expect(await viewOfClone(clone, pin)).toEqual({ view: realpathSync(clone) });
  });

  it('accepts an empty directory, which holds no file', async () => {
    const { clone, pin } = clean();
    mkdirSync(join(clone, 'empty'));
    expect(await viewOfClone(clone, pin)).toEqual({ view: realpathSync(clone) });
  });

  it('reads a file name that is not UTF-8 by its bytes', async () => {
    const { clone } = clean();
    const name = Buffer.concat([Buffer.from(`${clone}/latin-`), Buffer.from([0xe9]), Buffer.from('.txt')]);
    writeFileSync(name, 'not utf-8 named\n');
    checkerGit(clone, 'add', '-A');
    checkerGit(clone, 'commit', '-q', '-m', 'second');
    expect(await viewOfClone(clone, checkerGit(clone, 'rev-parse', 'HEAD'))).toEqual({ view: realpathSync(clone) });
  });

  it.each([
    ['an untracked file', (clone: string) => writeFileSync(join(clone, 'notes.txt'), 'untracked\n'),
      'the working tree holds a file the pinned commit does not track (untracked or ignored)'],
    ['an ignored file', (clone: string) => {
      writeFileSync(join(clone, '.git', 'info', 'exclude'), '*.log\n');
      writeFileSync(join(clone, 'run.log'), 'ignored\n');
    }, 'the working tree holds a file the pinned commit does not track (untracked or ignored)'],
    ['an untracked file in an untracked directory', (clone: string) => {
      mkdirSync(join(clone, 'build'));
      writeFileSync(join(clone, 'build', 'out.bin'), 'built\n');
    }, 'the working tree holds a file the pinned commit does not track (untracked or ignored)'],
    ['a changed tracked file', (clone: string) => writeFileSync(join(clone, 'src', 'main.py'), "print('changed')\n"),
      'a tracked file in the working tree differs from its blob at the pinned commit'],
    ['a changed tracked file git is told to assume unchanged', (clone: string) => {
      checkerGit(clone, 'update-index', '--assume-unchanged', 'README.md');
      writeFileSync(join(clone, 'README.md'), 'changed behind the index\n');
    }, 'a tracked file in the working tree differs from its blob at the pinned commit'],
    // Only the top-level .git is the clone's own: a .git below it is never a tracked path, so the walk judges what it holds.
    ['a git directory below the top, as a nested clone leaves', (clone: string) => {
      mkdirSync(join(clone, 'src', '.git'));
      writeFileSync(join(clone, 'src', '.git', 'HEAD'), 'ref: refs/heads/main\n');
    }, 'the working tree holds a file the pinned commit does not track (untracked or ignored)'],
    ['a missing tracked file', (clone: string) => rmSync(join(clone, 'docs', 'guide.md')),
      'a tracked file of the pinned commit is missing from the working tree'],
    ['an untracked symbolic link', (clone: string) => symlinkSync('/etc/hostname', join(clone, 'link')),
      'the working tree holds a symbolic link or another entry that is neither a file nor a directory'],
    ['a tracked directory replaced by a symbolic link to a copy of it', (clone: string) => {
      renameSync(join(clone, 'docs'), join(clone, '..', 'docs-elsewhere'));
      symlinkSync(join(clone, '..', 'docs-elsewhere'), join(clone, 'docs'));
    }, 'the working tree holds a symbolic link or another entry that is neither a file nor a directory'],
    ['a .git that is a file, as a worktree\'s is', (clone: string) => {
      renameSync(join(clone, '.git'), join(clone, '..', 'git-directory'));
      writeFileSync(join(clone, '.git'), `gitdir: ${join(clone, '..', 'git-directory')}\n`);
    }, "the clone's .git is not a directory"],
  ])('refuses %s', async (_case, change, reason) => {
    const { clone, pin } = clean();
    change(clone);
    expect(await viewOfClone(clone, pin)).toEqual({ fault: reason });
  });

  it('refuses a clone whose HEAD is not the pinned commit, even when the two trees hold the same files', async () => {
    const { clone, pin } = clean();
    checkerGit(clone, 'commit', '-q', '--allow-empty', '-m', 'same tree');
    expect(await viewOfClone(clone, pin)).toEqual({ fault: "the clone's HEAD is not the pinned commit" });
  });

  it('refuses a pinned tree that holds a symbolic link, wherever it points', async () => {
    const { clone } = clean();
    symlinkSync('README.md', join(clone, 'readme-link'));
    checkerGit(clone, 'add', '-A');
    checkerGit(clone, 'commit', '-q', '-m', 'a link');
    expect(await viewOfClone(clone, checkerGit(clone, 'rev-parse', 'HEAD'))).toEqual({ fault: 'the pinned tree holds a symbolic link' });
  });

  it('refuses a submodule whose directory holds anything, and accepts it empty', async () => {
    const { clone } = clean();
    const inner = join(clone, '..', 'inner');
    makeRepository(inner, { 'inner.txt': 'inner\n' });
    // A gitlink entry in the index, as `git submodule add` leaves one, without fetching anything.
    checkerGit(clone, 'update-index', '--add', '--cacheinfo', `160000,${checkerGit(inner, 'rev-parse', 'HEAD')},vendor/inner`);
    checkerGit(clone, 'commit', '-q', '-m', 'a submodule');
    const pin = checkerGit(clone, 'rev-parse', 'HEAD');
    mkdirSync(join(clone, 'vendor', 'inner'), { recursive: true });
    expect(await viewOfClone(clone, pin)).toEqual({ view: realpathSync(clone) });
    writeFileSync(join(clone, 'vendor', 'inner', 'inner.txt'), 'inner\n');
    expect(await viewOfClone(clone, pin)).toEqual({ fault: "a submodule's directory in the working tree is not empty" });
  });

  it('refuses a working tree it cannot read whole', async () => {
    const { clone, pin } = clean();
    chmodSync(join(clone, 'docs'), 0o000);
    try {
      expect(await viewOfClone(clone, pin)).toEqual({ fault: 'the working tree could not be read whole (EACCES)' });
    } finally {
      chmodSync(join(clone, 'docs'), 0o755);
    }
  });

  it('refuses a bare repository, which has no working tree', async () => {
    const { clone, pin } = clean();
    const bare = join(clone, '..', 'bare.git');
    checkerGit(clone, 'clone', '-q', '--bare', clone, bare);
    expect(await viewOfClone(bare, pin)).toEqual({ fault: 'the clone has no working tree' });
  });
});
