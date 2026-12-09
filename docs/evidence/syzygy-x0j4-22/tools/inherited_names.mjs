// The #1215 review's S3 (syzygy-x0j4.22): what the polaris-explanation core did, before and after #1215, with a link to a name
// every object inherits and with an element named like one. For each commit named, the core's source at that commit is taken
// from git (never the working tree), bundled with esbuild (the `source` condition, as the tests load it) and run on two inputs:
//
//   1. checkLinks over a site whose page links to ../constructor, ../__proto__, ../hasOwnProperty and ../toString, none of which
//      the site holds (the hrefs the shell's level allows; admission refuses them on an authored page);
//   2. publish of one authored page holding a <constructor> element, beside one plain page.
//
// It prints one JSON record: per commit, the core's tree id, each link's result and detail, and publish's outcome (refused,
// published or threw, with the error's name and message).
//
// Usage, from the repository root: node docs/evidence/syzygy-x0j4-22/tools/inherited_names.mjs <commit> [<commit> ...]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const ROOT = resolve(import.meta.dirname, '../../../..');
const CORE = 'packages/polaris-explanation/src';
const git = (...args) => execFileSync('git', args, { cwd: ROOT });

const page = (body) => `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>t</title>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
const HREFS = ['../constructor', '../__proto__', '../hasOwnProperty', '../toString'];
const LINKING = page(`<main><p>${HREFS.map((href, at) => `<a href="${href}">${at}</a>`).join(' ')}</p></main>`);
const NAMED = page('<main><p data-pex-framing="">A <constructor>b</constructor> c.</p></main>');
const PLAIN = page('<main><p data-pex-framing="">Plain.</p></main>');
const DISCLOSURE = { unscreenedCloneRead: false, providers: ['p'], statement: 'No session of this run was given the unscreened clone.' };

async function atCommit(commit) {
  const work = mkdtempSync(join(tmpdir(), 'x0j4-22-'));
  try {
    execFileSync('tar', ['-x', '-C', work], { input: git('archive', commit, CORE, 'packages/polaris-explanation/recipe/constructs.json') });
    const bundle = join(work, 'core.mjs');
    await build({
      entryPoints: [join(work, CORE, 'index.ts')], bundle: true, platform: 'node', format: 'esm', outfile: bundle,
      conditions: ['source'], nodePaths: [join(ROOT, 'node_modules')], logLevel: 'silent',
    });
    const core = await import(pathToFileURL(bundle).href);
    const links = core.checkLinks({ 'pages/a.html': LINKING }, []).map((result) => ({ href: result.href, result: result.result, detail: result.detail }));
    const list = core.readConstructList(readFileSync(join(work, 'packages/polaris-explanation/recipe/constructs.json')));
    let published;
    try {
      const site = core.publish({
        source: { admitted: new Map(), excluded: new Set() }, provider: 'provider-p', disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r',
        constructs: list, authored: [{ path: 'named.html', bytes: new TextEncoder().encode(NAMED) }, { path: 'plain.html', bytes: new TextEncoder().encode(PLAIN) }],
      });
      published = { outcome: 'returned', refused: site.refused.map((file) => ({ path: file.path, classes: file.classes, found: file.found })), pages: Object.keys(site.files).filter((name) => name.startsWith('pages/')).sort() };
    } catch (cause) {
      published = { outcome: 'threw', name: cause?.name, message: cause?.message };
    }
    return { commit: git('rev-parse', commit).toString().trim(), coreTree: git('rev-parse', `${commit}:${CORE}`).toString().trim(), links, publish: published };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const commits = process.argv.slice(2);
if (commits.length === 0) throw new Error('name at least one commit');
const results = [];
for (const commit of commits) results.push(await atCommit(commit));
writeFileSync(1, `${JSON.stringify({ tool: 'docs/evidence/syzygy-x0j4-22/tools/inherited_names.mjs', hrefs: HREFS, results }, null, 2)}\n`);
