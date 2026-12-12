import * as fs from 'node:fs';
import * as path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { patchFs } from './fs-patch.testkit.js';
import { resolvePathIntent } from './path-intent.js';
import { tempDir } from '@syzygy/test-kit';

// The daemon entry (main.ts) judges its state directory by where its links land (RTF-1). These rows moved here unchanged from
// the archived Polaris v1 dossier package (packages/polaris-dossier/src/state-directory.test.ts at tag polaris-v1-final).
let base: string;
beforeEach(() => {
  base = tempDir('syzygy-path-intent-');
});
const isRoot = process.getuid?.() === 0;

describe('symbolic-link intent, as the daemon judges its state directory', () => {
  // syzygy-bpyt.8.2: every answer resolvePathIntent gives, one row per arm, written out in full: the reason the daemon prints and
  // the detail both callers print. The rule-6 record kills one mutant per predicate here.
  const at = (relative: string): string => path.join(base, relative);
  beforeEach(() => {
    fs.mkdirSync(at('real/dir'), { recursive: true });
    fs.writeFileSync(at('real/file.txt'), 'file\n');
    fs.symlinkSync(at('nowhere/target'), at('dangling'));
    fs.symlinkSync('real/dir', at('relative'));
    fs.symlinkSync(at('chain-2'), at('chain-1'));
    fs.symlinkSync(at('real/dir'), at('chain-2'));
    fs.symlinkSync(at('loop'), at('loop'));
    fs.symlinkSync(at('loop-b'), at('loop-a'));
    fs.symlinkSync(at('loop-a'), at('loop-b'));
  });

  it('resolves the file system root to itself', () => {
    expect(resolvePathIntent('/')).toEqual({ resolved: true, realPath: '/' });
  });

  it('resolves a directory with no link to itself', () => {
    expect(resolvePathIntent(at('real/dir'))).toEqual({ resolved: true, realPath: at('real/dir') });
  });

  it('resolves a missing path to itself', () => {
    expect(resolvePathIntent(at('real/absent/child'))).toEqual({ resolved: true, realPath: at('real/absent/child') });
  });

  it('resolves a dangling link to where it would land', () => {
    expect(resolvePathIntent(at('dangling'))).toEqual({ resolved: true, realPath: at('nowhere/target') });
  });

  it('resolves a relative link target against the link\'s own directory', () => {
    expect(resolvePathIntent(at('relative/child'))).toEqual({ resolved: true, realPath: at('real/dir/child') });
  });

  it('follows a link that lands on another link', () => {
    expect(resolvePathIntent(at('chain-1/x'))).toEqual({ resolved: true, realPath: at('real/dir/x') });
  });

  it('refuses a link to itself as a loop', () => {
    expect(resolvePathIntent(at('loop/x'))).toEqual({ resolved: false, reason: 'symlink-loop', detail: `symbolic link cycle revisits ${at('loop')}` });
  });

  it('refuses two links to each other as a loop', () => {
    expect(resolvePathIntent(at('loop-a/x'))).toEqual({ resolved: false, reason: 'symlink-loop', detail: `symbolic link cycle revisits ${at('loop-a')}` });
  });

  it('refuses a component below a regular file as unreadable', () => {
    expect(resolvePathIntent(at('real/file.txt/child'))).toEqual({
      resolved: false, reason: 'path-unreadable', detail: `filesystem inspection failed at ${at('real/file.txt/child')} (ENOTDIR)`,
    });
  });

  // Root may search a mode-000 directory, so under root the path reads as missing and no EACCES arises (syzygy-bpyt.8.32).
  it.skipIf(isRoot)('refuses a component below a directory it may not search as unreadable', () => {
    fs.mkdirSync(at('blocked'));
    fs.chmodSync(at('blocked'), 0o000);
    try {
      expect(resolvePathIntent(at('blocked/state'))).toEqual({
        resolved: false, reason: 'path-unreadable', detail: `filesystem inspection failed at ${at('blocked/state')} (EACCES)`,
      });
    } finally {
      fs.chmodSync(at('blocked'), 0o700);
    }
  });

  it('refuses a link whose target cannot be read as unreadable', () => {
    // readlink fails after lstat only in a race, so the test makes it fail for this one link.
    const restore = patchFs('readlinkSync', (original) => ((target: fs.PathLike, ...rest: unknown[]) => {
      if (path.resolve(String(target)) === at('dangling')) throw Object.assign(new Error('permission denied'), { code: 'EACCES' });
      return (original as (...args: unknown[]) => string)(target, ...rest);
    }) as typeof fs.readlinkSync);
    try {
      expect(resolvePathIntent(at('dangling'))).toEqual({
        resolved: false, reason: 'path-unreadable', detail: `symbolic link target could not be read at ${at('dangling')} (EACCES)`,
      });
    } finally {
      restore();
    }
  });
});
