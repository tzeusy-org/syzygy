// The stop's audit of the site (syzygy-x0j4.19): at the stop, `site/` may hold only what publication and the command wrote there,
// as they wrote them. Observable: the paths the audit lets the manifest publish, with their digests, the paths it names as
// foreign, and the stop it leads to. Oracle: digests the checker computes itself from the bytes it wrote; the stop reasons by
// PEX-REQ-051's table, where *evidence or access blocked* and *budget exhausted* rank above *recipe defect*.
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { auditSite, auditedStop } from './site-audit.js';

const sha = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');
const SHELL = ['source.html', 'disclosure.html'];
const WRITTEN: Readonly<Record<string, string>> = { 'index.html': '<p>index</p>\n', 'pages/journey.html': '<p>journey</p>\n' };
const DIGESTS = Object.fromEntries(Object.entries(WRITTEN).map(([name, text]) => [name, sha(text)]));

/** A site holding exactly what publication wrote and the two shell pages; `change` then alters it. */
function site(change: (directory: string) => void = () => undefined): string {
  const directory = join(tempDir('pex-site-audit-'), 'site');
  for (const [name, text] of Object.entries(WRITTEN)) {
    mkdirSync(join(directory, name, '..'), { recursive: true });
    writeFileSync(join(directory, name), text);
  }
  for (const name of SHELL) writeFileSync(join(directory, name), '<p>shell</p>\n');
  change(directory);
  return directory;
}

describe('the site audit: only what publication and the command wrote, as written', () => {
  it('finds nothing foreign in a site holding exactly what was written, and lets each written file be published', async () => {
    expect(await auditSite(site(), DIGESTS, SHELL)).toEqual({ pages: DIGESTS, foreign: [] });
  });

  it('finds an absent site empty of what publication wrote: every written file is foreign', async () => {
    const directory = join(tempDir('pex-site-audit-'), 'site');
    expect(await auditSite(directory, DIGESTS, SHELL)).toEqual({ pages: {}, foreign: ['index.html', 'pages/journey.html'] });
  });

  it.each([
    ['a file nobody wrote', (d: string) => writeFileSync(join(d, 'stray.html'), '<p>stray</p>\n'), ['stray.html'], DIGESTS],
    ['a file nobody wrote in a directory publication made', (d: string) => writeFileSync(join(d, 'pages', 'stray.html'), 'x'), ['pages/stray.html'], DIGESTS],
    ['a written file changed', (d: string) => writeFileSync(join(d, 'index.html'), '<p>changed</p>\n'), ['index.html'], { 'pages/journey.html': DIGESTS['pages/journey.html'] }],
    ['a written file replaced by a link to the same bytes', (d: string) => {
      writeFileSync(join(d, '..', 'elsewhere.html'), WRITTEN['index.html']!);
      rmSync(join(d, 'index.html'));
      symlinkSync(join(d, '..', 'elsewhere.html'), join(d, 'index.html'));
    }, ['index.html'], { 'pages/journey.html': DIGESTS['pages/journey.html'] }],
    ['an empty directory nobody made', (d: string) => mkdirSync(join(d, 'assets')), ['assets'], DIGESTS],
  ])('names %s as foreign and leaves it out of what is published', async (_name, change, foreign, pages) => {
    expect(await auditSite(site(change), DIGESTS, SHELL)).toEqual({ pages, foreign });
  });

  it('names a written file that is gone, and one replaced by a directory', async () => {
    const directory = site((d) => mkdirSync(join(d, 'gone')));
    const audited = await auditSite(directory, { ...DIGESTS, 'gone': sha('x'), 'missing.html': sha('y') }, SHELL);
    expect(audited).toEqual({ pages: DIGESTS, foreign: ['gone', 'missing.html'] });
  });

  it('does not judge a shell page, which the stop writes again whole, unless a directory stands at its path', async () => {
    const replaced = site((d) => writeFileSync(join(d, 'source.html'), '<p>planted</p>\n'));
    expect(await auditSite(replaced, DIGESTS, SHELL)).toEqual({ pages: DIGESTS, foreign: [] });
    const directory = join(tempDir('pex-site-audit-'), 'site');
    mkdirSync(join(directory, 'source.html'), { recursive: true });
    expect((await auditSite(directory, {}, SHELL)).foreign).toEqual(['source.html']);
  });
});

describe('the stop once the audit is in', () => {
  const FOUND = 'the site holds what neither publication nor the command wrote there, or not as written, left out of the manifest and the record: a.html, b.html';

  it('leaves the stop as it is when nothing is foreign', () => {
    const stop = { reason: 'ready within inspected scope' as const, detail: 'ready' };
    expect(auditedStop(stop, [])).toBe(stop);
  });

  it.each(['ready within inspected scope', 'plateau', 'recipe defect'] as const)('turns %s into recipe defect naming the paths', (reason) => {
    expect(auditedStop({ reason, detail: 'before' }, ['a.html', 'b.html'])).toEqual({ reason: 'recipe defect', detail: FOUND });
  });

  it.each(['evidence or access blocked', 'budget exhausted'] as const)('keeps %s, which ranks above, and names the paths in its detail', (reason) => {
    expect(auditedStop({ reason, detail: 'before' }, ['a.html', 'b.html'])).toEqual({ reason, detail: `before; ${FOUND}` });
  });
});
