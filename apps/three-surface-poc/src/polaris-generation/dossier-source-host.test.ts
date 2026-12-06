import { githubBlobBase } from '@syzygy/polaris-generation-core/live';
import { describe, expect, it } from 'vitest';
import { githubSourceHref } from './dossier-source-host.js';

const BLOB_BASE = 'https://github.com/example-co/fixture.repo/blob';
const REVISION = 'a23e6b4079d35fc156c838e25b78cf096c34d19a';

describe('pinned GitHub source URLs', () => {
  it.each(['github.com/example-co/fixture.repo', 'https://github.com/Example-Co/Fixture.Repo', 'https://github.com/example-co/fixture.repo.git'])(
    'recognizes %s', locator => expect(githubBlobBase(locator)).toBe(BLOB_BASE),
  );

  it.each([
    undefined, '', '/tmp/example-co/fixture.repo', 'git.example/example-co/fixture.repo',
    'git@github.com:example-co/fixture.repo.git', 'ssh://git@github.com/example-co/fixture.repo',
    'http://github.com/example-co/fixture.repo', 'https://github.com:443/example-co/fixture.repo',
    'https://github.com@evil.example/example-co/fixture.repo', 'https://github.com.evil.example/example-co/fixture.repo',
    'github.com/example-co/fixture.repo/issues', 'github.com/example-co/fixture.repo/',
    'github.com/example-co/fixture.repo?tab=readme', 'github.com/example-co/fixture.repo#readme',
    'github.com/example-co/fixture.repo\n', 'github.com/example-co/%2e%2e', 'github.com/example-co/..',
    'github.com/example-co/.git', 'github.com/example-co/fixture.re\u212Ao',
  ])('rejects %s', locator => expect(githubBlobBase(locator)).toBeUndefined());

  it('encodes original path segments and selects an inclusive line or range', () => {
    expect(githubSourceHref(BLOB_BASE, REVISION, 'docs/A B#café%.md', { start: 4, end: 9 }))
      .toBe(`${BLOB_BASE}/${REVISION}/docs/A%20B%23caf%C3%A9%25.md#L4-L9`);
    expect(githubSourceHref(BLOB_BASE, 'a'.repeat(64), "src/a!'().c", { start: 9, end: 9 }))
      .toBe(`${BLOB_BASE}/${'a'.repeat(64)}/src/a%21%27%28%29.c#L9`);
  });

  it('uses the same file resource with or without a line fragment', () => {
    const full = githubSourceHref(BLOB_BASE, REVISION, 'docs/readme.md');
    const range = new URL(githubSourceHref(BLOB_BASE, REVISION, 'docs/readme.md', { start: 2, end: 3 })!);
    expect(range.hash).toBe('#L2-L3');
    range.hash = '';
    expect(range.href).toBe(full);
  });

  it.each(['', '/absolute', 'src//file', 'src/../file', 'src/./file', 'src/\uD800.c'])(
    'does not create a destination for malformed path %j', path => expect(githubSourceHref(BLOB_BASE, REVISION, path)).toBeUndefined(),
  );

  it.each(['main', 'a23e6b', `${REVISION}\n`])('rejects an unpinned or malformed revision %j',
    revision => expect(githubSourceHref(BLOB_BASE, revision, 'src/k.c')).toBeUndefined(),
  );

  it.each([{ start: 0, end: 5 }, { start: 1, end: 0 }, { start: 1.5, end: 2 }])(
    'rejects an invalid line range %j', range => expect(githubSourceHref(BLOB_BASE, REVISION, 'src/k.c', range)).toBeUndefined(),
  );
});
