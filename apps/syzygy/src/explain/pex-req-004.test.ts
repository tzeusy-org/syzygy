// PEX-REQ-004 — an author session's unscreened read is disclosed wherever it occurs. Three runs, as the requirement's case names
// them: one configured with that access that publishes its site, one so configured that ends before any page is rendered, and
// one configured without it. A recorded stop renders the stop's pages, so the run that ends before any page is a command that
// fails part way (its record left incomplete), not a recorded stop. The configured runs use a stand-in author only: the access is a field of the stand-in's recorded
// configuration, and no input of the command gives a session started on a provider the clone (task 1.4).
//
// The configured run that publishes hands the command a stand-in author result of one admitted page and one refused page, so its
// site holds every kind of page publication emits (the contents, the evidence page, a published page, a refusal notice) beside
// the stop's own (source, disclosure).
//
// Observable: the run record's configuration and statement; each page's route to the disclosure page, resolved from the page's
// own place, and its machine-readable form (the route's `data-pex-disclosure` attribute). The denominator is every page under
// `site/`.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { filesUnder, listing, makeRepository, readJson, runExplain, writeDeclaration, writeRecipe } from './fixtures.testkit.js';
import { page, writePublishingRecipe } from './publication-fixtures.testkit.js';
import { declaredDependencies } from './sessions.testkit.js';

const READ_STATEMENT = 'An author session of this run read the raw clone unscreened. A secret in the clone may have reached each provider it names: fixture-provider.';
const NONE_STATEMENT = 'No session of this run was given the unscreened clone: a session reads only the screened working directory the command builds for it.';

/** The stand-in author's result of the publishing run: one page publication admits and one it refuses (a script). */
const AUTHORED: Readonly<Record<string, string>> = {
  'guide.html': page('A guide', '<h1>A guide</h1>\n<p>What the subject does.</p>'),
  'refused.html': page('Refused', '<script>void 0</script>\n<p>A page publication refuses.</p>'),
};

function fixture(configuration: string | undefined, authored?: Readonly<Record<string, string>>) {
  const scratch = tempDir('pex-004-');
  const subject = join(scratch, 'subject');
  makeRepository(subject, { 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
  const declaration = writeDeclaration(scratch, '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation"]}]}\n');
  const recipe = authored === undefined ? writeRecipe(scratch) : writePublishingRecipe(scratch);
  const standIn = join(scratch, 'stand-in');
  mkdirSync(standIn);
  for (const [name, body] of Object.entries(authored ?? {})) {
    mkdirSync(join(standIn, 'author', 'out'), { recursive: true });
    writeFileSync(join(standIn, 'author', 'out', name), body);
  }
  if (configuration !== undefined) writeFileSync(join(standIn, 'configuration.json'), configuration);
  const out = join(scratch, 'out');
  const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', declaration, '--budget', '1000', '--recipe', recipe, '--stand-in', standIn];
  return { scratch, out, args };
}

/** The statement a page carries in its machine-readable form, and whether its route resolves, from the page's own place under
 * `site/`, to the disclosure page. */
function pageDisclosure(html: string, page: string): { readonly meta: string | undefined; readonly routes: boolean } {
  // On the disclosure page the route's link is to the current page and says so (aria-current, syzygy-x0j4.24).
  const route = /<nav data-pex-shell="disclosure" data-pex-disclosure="([^"]*)"><a href="([^"]*)"(?: aria-current="page")?>/u.exec(html);
  const resolved = route === null ? undefined : posix.normalize(posix.join(posix.dirname(page), route[2]!));
  return { meta: route?.[1], routes: resolved === 'disclosure.html' };
}

describe('PEX-REQ-004: a run configured with the unscreened read discloses it in the record and on every page', () => {
  it('states the read and the provider in the record, in every page\'s machine form, and on the page every page links to', async () => {
    const { out, args } = fixture('{"authorReadsUnscreenedClone": true}\n', AUTHORED);
    expect((await runExplain(args, declaredDependencies())).status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    expect((record['configuration'] as Record<string, unknown>)['authorReadsUnscreenedClone']).toBe(true);
    expect(record['disclosure']).toEqual({ unscreenedCloneRead: true, providers: ['fixture-provider'], statement: READ_STATEMENT });
    expect((record['candidates'] as unknown[]).length).toBe(1);
    const pages = filesUnder(join(out, 'site')).filter((file) => file.endsWith('.html'));
    expect(pages).toEqual(['disclosure.html', 'evidence.html', 'index.html', 'pages/guide.html', 'pages/refused.html', 'source.html']);
    for (const page of pages) {
      expect(pageDisclosure(readFileSync(join(out, 'site', page), 'utf8'), page), page).toEqual({ meta: READ_STATEMENT, routes: true });
    }
    expect(readFileSync(join(out, 'site/disclosure.html'), 'utf8')).toContain(`<p data-pex="disclosure">${READ_STATEMENT}</p>`);
    expect(readJson(join(out, 'manifest.json'))['disclosure']).toEqual({ unscreenedCloneRead: true, providers: ['fixture-provider'], statement: READ_STATEMENT });
  });
});

describe('PEX-REQ-004: a run that publishes nothing still discloses', () => {
  it('holds the statement and the provider in the record of a configured run whose command fails before any page is rendered', async () => {
    const { out, args } = fixture('{"authorReadsUnscreenedClone": true}\n');
    const sessions = async () => {
      throw new Error('the stand-in session step fails before any page is rendered');
    };
    expect((await runExplain(args, declaredDependencies(sessions))).status).toBe(1);
    expect(existsSync(join(out, 'site'))).toBe(false);
    const record = readJson(join(out, 'run-record.json'));
    expect(record['state']).toBe('incomplete');
    expect(record['disclosure']).toEqual({ unscreenedCloneRead: true, providers: ['fixture-provider'], statement: READ_STATEMENT });
  });
});

describe('PEX-REQ-004: a run that gives no session the access records that it gave none', () => {
  it.each([
    ['with no stand-in configuration', undefined],
    ['with a stand-in configured without the access', '{"authorReadsUnscreenedClone": false}\n'],
  ])('%s', async (_case, configuration) => {
    const { out, args } = fixture(configuration);
    expect((await runExplain(args, declaredDependencies())).status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    expect((record['configuration'] as Record<string, unknown>)['authorReadsUnscreenedClone']).toBe(false);
    expect(record['disclosure']).toEqual({ unscreenedCloneRead: false, providers: ['fixture-provider'], statement: NONE_STATEMENT });
    for (const page of filesUnder(join(out, 'site'))) {
      expect(pageDisclosure(readFileSync(join(out, 'site', page), 'utf8'), page), page).toEqual({ meta: NONE_STATEMENT, routes: true });
    }
  });

  it('refuses to start, creating nothing, when the stand-in configuration says nothing either way', async () => {
    const { scratch, args } = fixture('{"authorReadsUnscreenedClone": "perhaps"}\n');
    const before = listing(scratch);
    const result = await runExplain(args, declaredDependencies());
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('must hold exactly {"authorReadsUnscreenedClone": true|false}');
    expect(listing(scratch)).toEqual(before);
  });
});
