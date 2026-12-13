// The clone check behind PEX-REQ-003's author's view (polaris-explanation 0.2.11, syzygy-x0j4.41; introduced at 0.2.10,
// syzygy-x0j4.10): an author attempt is given the clone's working tree, read-only, only when that tree is exactly the pinned
// commit's tracked files and safe in-tree tracked symbolic links. Each case below tests one admission or refusal condition; the
// expected reasons are written out here, never imported.
import { chmodSync, mkdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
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

  it('refuses an empty untracked directory even below a tracked one', async () => {
    const { clone, pin } = clean();
    mkdirSync(join(clone, 'docs', 'empty'));
    expect(await viewOfClone(clone, pin)).toEqual({ fault: 'the working tree holds a directory the pinned commit does not track (untracked or ignored)' });
  });

  it('checks the executable bit in both directions even when Git ignores mode changes', async () => {
    const { clone, pin } = clean();
    checkerGit(clone, 'config', 'core.fileMode', 'false');
    const file = join(clone, 'src', 'main.py');
    const changed = { fault: 'a tracked file has a different executable bit from the pinned commit' };
    chmodSync(file, 0o755);
    expect(await viewOfClone(clone, pin)).toEqual(changed);
    checkerGit(clone, 'update-index', '--chmod=+x', 'src/main.py');
    checkerGit(clone, 'commit', '-q', '-m', 'executable');
    const next = checkerGit(clone, 'rev-parse', 'HEAD');
    expect(await viewOfClone(clone, next)).toEqual({ view: realpathSync(clone) });
    chmodSync(file, 0o644);
    expect(await viewOfClone(clone, next)).toEqual(changed);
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
    }, 'the working tree holds a directory the pinned commit does not track (untracked or ignored)'],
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
    }, 'the working tree holds a directory the pinned commit does not track (untracked or ignored)'],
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

  it.each([
    ['relative symbolic link to a tracked regular file', (clone: string) => {
      symlinkSync('README.md', join(clone, 'readme-link'));
    }],
    ['relative symbolic links to a tracked directory with and without trailing slash (psf/requests shape)', (clone: string) => {
      mkdirSync(join(clone, 'tests', 'certs', 'expired', 'ca'), { recursive: true });
      writeFileSync(join(clone, 'tests', 'certs', 'expired', 'ca', 'ca.pem'), 'fixture cert\n');
      mkdirSync(join(clone, 'tests', 'certs', 'mtls', 'client'), { recursive: true });
      symlinkSync('../../expired/ca/', join(clone, 'tests', 'certs', 'mtls', 'client', 'ca'));
      mkdirSync(join(clone, 'tests', 'certs', 'valid'), { recursive: true });
      symlinkSync('../expired/ca', join(clone, 'tests', 'certs', 'valid', 'ca'));
    }],
    ['chained safe relative symbolic links through a directory link to a tracked file', (clone: string) => {
      mkdirSync(join(clone, 'links'));
      symlinkSync('../docs', join(clone, 'links', 'dir-link'));
      symlinkSync('chain-b', join(clone, 'links', 'chain-a'));
      symlinkSync('dir-link/guide.md', join(clone, 'links', 'chain-b'));
    }],
    ['relative symbolic link to a tracked file with a non-ASCII UTF-8 name', (clone: string) => {
      writeFileSync(join(clone, 'caf\u00e9.txt'), 'utf-8 file\n');
      symlinkSync('caf\u00e9.txt', join(clone, 'cafe-link'));
    }],
  ])('admits a safe tracked %s', async (_case, addLinks) => {
    const { clone } = clean();
    addLinks(clone);
    checkerGit(clone, 'add', '-A');
    checkerGit(clone, 'commit', '-q', '-m', 'safe links');
    expect(await viewOfClone(clone, checkerGit(clone, 'rev-parse', 'HEAD'))).toEqual({ view: realpathSync(clone) });
  });

  it.each<readonly [string, (clone: string) => void | 'staged', string]>([
    ['an absolute symbolic link outside the clone', (clone: string) => {
      symlinkSync('/etc/hosts', join(clone, 'abs-etc'));
    }, 'a tracked symbolic link has an absolute target'],
    ['an absolute symbolic link pointing back into the clone', (clone: string) => {
      symlinkSync(join(realpathSync(clone), 'README.md'), join(clone, 'abs-in'));
    }, 'a tracked symbolic link has an absolute target'],
    ['an escaping relative symbolic link', (clone: string) => {
      writeFileSync(join(clone, '..', 'outside.txt'), 'outside\n');
      symlinkSync('../outside.txt', join(clone, 'escape'));
    }, 'a tracked symbolic link leaves the pinned tree'],
    ['an intermediate-escape-then-return symbolic link', (clone: string) => {
      mkdirSync(join(clone, 'sub'));
      symlinkSync(`../../${basename(realpathSync(clone))}/README.md`, join(clone, 'sub', 'bounce'));
    }, 'a tracked symbolic link leaves the pinned tree'],
    ['a symbolic link into .git at root', (clone: string) => {
      symlinkSync('.git/HEAD', join(clone, 'git-head'));
    }, 'a tracked symbolic link enters .git'],
    ['a symbolic link into .git through ..', (clone: string) => {
      mkdirSync(join(clone, 'sub'));
      symlinkSync('../.git/config', join(clone, 'sub', 'git-cfg'));
    }, 'a tracked symbolic link enters .git'],
    ['a symbolic link traversing .git and returning to a tracked file', (clone: string) => {
      symlinkSync('.git/../README.md', join(clone, 'via-git'));
    }, 'a tracked symbolic link enters .git'],
    ['a chained symbolic link into .git', (clone: string) => {
      mkdirSync(join(clone, 'sub'));
      symlinkSync('sub/hop2', join(clone, 'hop1'));
      symlinkSync('../.git/HEAD', join(clone, 'sub', 'hop2'));
    }, 'a tracked symbolic link enters .git'],
    ['a dangling relative symbolic link', (clone: string) => {
      symlinkSync('./does-not-exist', join(clone, 'dangling'));
    }, 'a tracked symbolic link has a dangling target'],
    ['a symbolic link targeting an untracked empty directory', (clone: string) => {
      mkdirSync(join(clone, 'empty'));
      symlinkSync('empty', join(clone, 'to-empty'));
    }, 'a tracked symbolic link has a dangling target'],
    ['a symbolic link traversing an untracked empty directory back to a tracked file', (clone: string) => {
      mkdirSync(join(clone, 'empty'));
      symlinkSync('empty/../README.md', join(clone, 'via-empty'));
    }, 'a tracked symbolic link has a dangling target'],
    ['a symbolic link targeting a submodule directory', (clone: string) => {
      const inner = join(clone, '..', 'submod-target');
      makeRepository(inner, { 'inner.txt': 'inner\n' });
      checkerGit(clone, 'update-index', '--add', '--cacheinfo', `160000,${checkerGit(inner, 'rev-parse', 'HEAD')},vendor/inner`);
      mkdirSync(join(clone, 'vendor', 'inner'), { recursive: true });
      writeFileSync(join(clone, 'vendor', 'README.md'), 'vendor\n');
      symlinkSync('vendor/inner', join(clone, 'to-sub'));
    }, 'a tracked symbolic link has a dangling target'],
    ['cyclic symbolic links (a -> b, b -> a)', (clone: string) => {
      symlinkSync('b', join(clone, 'a'));
      symlinkSync('a', join(clone, 'b'));
    }, 'a tracked symbolic link forms a cycle'],
    ['a symbolic link chain exceeding the maximum hop cap', (clone: string) => {
      for (let i = 0; i < 16; i++) symlinkSync(`l${i + 1}`, join(clone, `l${i}`));
      symlinkSync('README.md', join(clone, 'l16'));
    }, 'a tracked symbolic link exceeds the maximum link depth'],
    ['a symbolic link resolving to the repository root (sub/up -> ..)', (clone: string) => {
      mkdirSync(join(clone, 'sub'));
      symlinkSync('..', join(clone, 'sub', 'up'));
    }, 'a tracked symbolic link resolves to the repository root'],
    ['a symbolic link pointing to a tracked ancestor directory (a/b/up -> ..)', (clone: string) => {
      mkdirSync(join(clone, 'a', 'b'), { recursive: true });
      writeFileSync(join(clone, 'a', 'b', 'file.txt'), 'nested\n');
      symlinkSync('..', join(clone, 'a', 'b', 'up'));
    }, 'a tracked symbolic link points to an ancestor directory'],
    ['mutual directory symbolic links forming a traversal cycle', (clone: string) => {
      mkdirSync(join(clone, 'dir1'));
      mkdirSync(join(clone, 'dir2'));
      writeFileSync(join(clone, 'dir1', 'a.txt'), 'a\n');
      writeFileSync(join(clone, 'dir2', 'b.txt'), 'b\n');
      symlinkSync('../dir2', join(clone, 'dir1', 'to2'));
      symlinkSync('../dir1', join(clone, 'dir2', 'to1'));
    }, 'a tracked symbolic link forms a directory cycle'],
    ['a trailing-slash symbolic link pointing to a regular file', (clone: string) => {
      symlinkSync('README.md/', join(clone, 'file-slash'));
    }, 'a tracked symbolic link with a trailing slash does not resolve to a directory'],
    ['a chained symbolic link whose trailing slash targets a regular file', (clone: string) => {
      symlinkSync('link2/', join(clone, 'link1'));
      symlinkSync('README.md', join(clone, 'link2'));
    }, 'a tracked symbolic link with a trailing slash does not resolve to a directory'],
    ['a tracked symbolic link with an empty target blob', (clone: string) => {
      const blobFile = join(clone, '..', 'empty-target.bin');
      writeFileSync(blobFile, Buffer.alloc(0));
      const oid = checkerGit(clone, 'hash-object', '-w', blobFile);
      checkerGit(clone, 'update-index', '--add', '--cacheinfo', `120000,${oid},empty-link`);
      return 'staged' as const;
    }, 'a tracked symbolic link has an empty target'],
    ['a tracked symbolic link whose target blob contains a NUL byte', (clone: string) => {
      const blobFile = join(clone, '..', 'nul-target.bin');
      writeFileSync(blobFile, Buffer.from('README.md\0'));
      const oid = checkerGit(clone, 'hash-object', '-w', blobFile);
      checkerGit(clone, 'update-index', '--add', '--cacheinfo', `120000,${oid},nul-link`);
      return 'staged' as const;
    }, 'a tracked symbolic link target contains a NUL byte'],
    ['a tracked symbolic link whose target blob is not valid UTF-8', (clone: string) => {
      symlinkSync(Buffer.from([0x61, 0xff]), join(clone, 'bad-utf8'));
    }, 'a tracked symbolic link target is not valid UTF-8'],
  ])('refuses an unsafe tracked symbolic link: %s', async (_case, addBadLink, reason) => {
    const { clone } = clean();
    if (addBadLink(clone) !== 'staged') checkerGit(clone, 'add', '-A');
    checkerGit(clone, 'commit', '-q', '-m', 'unsafe link');
    expect(await viewOfClone(clone, checkerGit(clone, 'rev-parse', 'HEAD'))).toEqual({ fault: reason });
  });

  it.each([
    ['swapped on disk to another tracked file', (clone: string) => {
      rmSync(join(clone, 'readme-link'));
      symlinkSync('docs/guide.md', join(clone, 'readme-link'));
    }, 'a tracked symbolic link in the working tree differs from its blob at the pinned commit'],
    ['swapped on disk to an equivalent relative spelling of the same target', (clone: string) => {
      rmSync(join(clone, 'readme-link'));
      symlinkSync('./README.md', join(clone, 'readme-link'));
    }, 'a tracked symbolic link in the working tree differs from its blob at the pinned commit'],
    ['deleted from the working tree', (clone: string) => {
      rmSync(join(clone, 'readme-link'));
    }, 'a tracked symbolic link of the pinned commit is missing from the working tree'],
    ['replaced on disk by a regular file', (clone: string) => {
      rmSync(join(clone, 'readme-link'));
      writeFileSync(join(clone, 'readme-link'), 'README.md');
    }, 'the working tree holds a file the pinned commit does not track (untracked or ignored)'],
    ['a tracked regular file replaced on disk by a symbolic link', (clone: string) => {
      rmSync(join(clone, 'README.md'));
      symlinkSync('docs/guide.md', join(clone, 'README.md'));
    }, 'the working tree holds a symbolic link or another entry that is neither a file nor a directory'],
    ['an untracked safe-looking relative symbolic link added on disk', (clone: string) => {
      symlinkSync('README.md', join(clone, 'untracked-rel'));
    }, 'the working tree holds a symbolic link or another entry that is neither a file nor a directory'],
  ])('refuses working-tree symbolic link drift: %s', async (_case, drift, reason) => {
    const { clone } = clean();
    symlinkSync('README.md', join(clone, 'readme-link'));
    checkerGit(clone, 'add', '-A');
    checkerGit(clone, 'commit', '-q', '-m', 'safe link');
    const pin = checkerGit(clone, 'rev-parse', 'HEAD');
    drift(clone);
    expect(await viewOfClone(clone, pin)).toEqual({ fault: reason });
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
