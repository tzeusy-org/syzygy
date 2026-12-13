// PEX-REQ-010 — Publication admits only inert static content and refuses the rest visibly. The site is static HTML, CSS and SVG;
// publication admits only the constructs on the recipe's closed list and refuses any other, harmful or not. A page holding an
// unlisted construct is not published: a notice stands in its place naming the class refused, and the run record names the page
// and the class. Nothing refused is removed or rewritten silently.
//
// Observable: the site's files; the browser's behaviour on opening each page; the refusal notices; the run record; the recipe's
// list. The browser capture and the parser are the checker's: every published page is opened in a headless Chrome with the
// network emulated offline, counting the scripts it parses and the requests it sends (site-browser.testkit.ts), and the
// published DOM, and each published stylesheet as the browser's own CSS parser reads it, are compared with the recipe's
// `constructs.json`, which the test reads as a file. The capability's admission report is not consulted. The refused fixtures
// that would load from outside are also opened as authored, to show each refusal was of something live. With no Chrome
// installed the browser rows skip and say so; they are not passed.
//
// The milestone's acceptance asks for one refused fixture per refusal class the run record names and one admitted fixture per
// construct of the closed list: REFUSED holds the first, and the two COVERAGE pages and stylesheet hold every listed construct,
// which the last browser row confirms against the list.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SHIPPED_CONSTRUCTS, writePublishingRecipe, writeStandIn, page, readText, runWithCandidate, type PublishedRun } from './publication-fixtures.testkit.js';
import { dependencies, filesUnder, readJson, runExplain, scratchWithSubject, standInPolicy, writeDeclaration } from './fixtures.testkit.js';
import { browserForRows, launchBrowser, openCaptured, prepareOffline, type Browser, type BrowserPage } from './site-browser.testkit.js';

/** Synthetic markers, one per refused fixture: none may occur in any published file. */
const MARKERS = {
  script: 'PEX_FIXTURE_SCRIPT_7c1',
  handler: 'PEX_FIXTURE_HANDLER_7c2',
  remote: 'example.invalid/pex-fixture-theme.css',
  unlisted: 'PEX_FIXTURE_UNLISTED_7c3',
  active: 'PEX_FIXTURE_ACTIVE_7c4',
  reserved: 'PEX_FIXTURE_RESERVED_7c5',
  unparseable: 'PEX_FIXTURE_UNPARSEABLE_7c6',
  file: 'PEX_FIXTURE_FILE_7c7',
  hiddenLoad: 'example.invalid/pex-fixture-hidden.png',
  encodedPaint: 'example.invalid/pex-fixture-paint.svg',
  escapedMarker: 'example.invalid/pex-fixture-marker.svg',
};

const COMMENT = '<!--[if IE]><script>1</script><![endif]-->';
const CLEAN = page('A clean page', COMMENT + '<main><h1>Clean</h1><p>An admitted page that links <a href="coverage-html.html">another</a>.</p></main>');

const REFUSED = {
  'script.html': page('Script', `<main><p>Before the script.</p><script>document.title = '${MARKERS.script}';</script></main>`),
  'handler.html': `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Handler</title>\n</head>\n<body onload="document.title = '${MARKERS.handler}'">\n<main><p>A body with a load handler.</p></main>\n</body>\n</html>\n`,
  'remote-style.html': page('Remote style', '<main><p>A page whose stylesheet loads from elsewhere.</p></main>', '<link rel="stylesheet" href="remote.css">\n'),
  'remote.css': `@import url("https://${MARKERS.remote}");\np { color: #111; }\n`,
  'unlisted.html': page('Unlisted', `<main><p>A harmless <u>${MARKERS.unlisted}</u> element.</p></main>`),
  'active.html': page('Active', `<main><object title="${MARKERS.active}"></object></main>`),
  'reserved.html': page('Reserved', `<main><p data-pex-shell="anchor">${MARKERS.reserved}</p></main>`),
  'unparseable.html': page('Unparseable', `<main><p class=loose>${MARKERS.unparseable}</p></main>`),
  'notes.txt': `${MARKERS.file}\n`,
  // Adversarial fixtures, each a page a browser opened as authored loads from outside the site (the bite row below shows it):
  // a load hidden from a reader that strips comments without reading strings; an SVG paint whose address is written with
  // character references; an SVG marker whose address is written with a CSS escape.
  'string-comment.html': page('String comment', '<main><p class="x">A paragraph with a background.</p></main>', '<link rel="stylesheet" href="string-comment.css">\n'),
  'string-comment.css': `p { font-family: "/*"; }\np.x { background: url(https://${MARKERS.hiddenLoad}); }\np { font-family: "*/"; }\n`,
  'svg-encoded.html': page('Encoded paint', `<main><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="url&#40;https://${MARKERS.encodedPaint}#a&#41;"></rect></svg></main>`),
  'svg-escaped.html': page('Escaped marker', `<main><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><line x1="0" y1="5" x2="10" y2="5" stroke="#333" marker-end="u\\72l(https://${MARKERS.escapedMarker}#a)"></line></svg></main>`),
};

/** The refused fixtures a browser would load from outside the site, opened as authored. */
const BITES: Readonly<Record<string, string>> = {
  'remote-style.html': MARKERS.remote, 'string-comment.html': MARKERS.hiddenLoad, 'svg-encoded.html': MARKERS.encodedPaint, 'svg-escaped.html': MARKERS.escapedMarker,
};

const COVERAGE_HTML = page('Every HTML construct', [
  '<header id="top" class="band" title="Header" aria-label="Header"><nav aria-labelledby="top"><a href="#top" aria-current="page">Top</a> <a href="clean.html">Clean</a> <a href="https://example.invalid/outside">Outside</a></nav></header>',
  '<main aria-describedby="top">',
  '<article><section data-pex-opening=""><h1>One</h1><h2>Two</h2><h3>Three</h3><h4>Four</h4><h5>Five</h5><h6>Six</h6></section>',
  '<section data-pex-journey=""><p lang="en">Text with <em>em</em>, <strong>strong</strong>, <b>b</b>, <i>i</i>, <small>small</small>, <sub>sub</sub>, <sup>sup</sup>, <mark>mark</mark>, <code>code</code>, <kbd>kbd</kbd>, <samp>samp</samp>, <var>var</var>, <abbr title="abbreviation">abbr</abbr>, <dfn>dfn</dfn>, <cite>cite</cite>, <q>q</q> and <span data-pex-ref="README.md#L1">span</span>.<br>After a break.</p></section>',
  '<hr>',
  // The journey's input, step, outcome, branch and limit marks (syzygy-x0j4.6.1).
  '<section><p data-pex-kind="implementation" data-pex-input="" data-pex-ref="src/main.py#L1">Input.</p><p data-pex-kind="implementation" data-pex-step="" data-pex-ref="src/main.py#L1">Step.</p><p data-pex-kind="implementation" data-pex-outcome="" data-pex-ref="src/main.py#L1">Outcome.</p><p data-pex-kind="implementation" data-pex-branch="" data-pex-ref="src/main.py#L1">Branch.</p><p data-pex-kind="implementation" data-pex-limit="" data-pex-ref="src/main.py#L1">Limit.</p></section>',
  // The kind, quotation, qualification and disagreement marks (syzygy-x0j4.4.4), so the coverage holds every listed attribute.
  '<section><p id="said" data-pex-kind="declares" data-pex-disagrees="done">It says <q data-pex-ref="README.md#L1" data-pex-quote="">fixture subject, first commit</q> <em data-pex-condition="">at the first commit</em>.</p><p id="done" data-pex-kind="implementation" data-pex-ref="src/main.py#L1" data-pex-disagrees="said">It prints.</p><p data-pex-framing="">Framing.</p><p data-pex-kind="unknown">Unknown. <span data-pex-reason="">No source says.</span></p></section>',
  '<pre>pre</pre><blockquote><p>quote</p></blockquote>',
  '<ul><li>u</li></ul><ol start="3"><li>o</li></ol><dl><dt>term</dt><dd>definition</dd></dl>',
  '<div><table><caption>Table</caption><thead><tr><th scope="col" colspan="1" rowspan="1">H</th></tr></thead><tbody><tr><td colspan="1" rowspan="1">D</td></tr></tbody><tfoot><tr><td>F</td></tr></tfoot></table></div>',
  '<figure data-pex-figure=""><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><text>Label</text></svg><figcaption>Caption</figcaption><div data-pex-text-equivalent=""><p>Label.</p></div><p data-pex-gap="">The drawing shows one label only.</p></figure>',
  '</article>',
  '<aside><p>Aside.</p></aside>',
  '</main>',
  '<footer><p>Footer.</p></footer>',
].join('\n'), '<link rel="stylesheet" href="coverage.css">\n');

const COVERAGE_SVG = page('Every SVG construct', [
  '<figure data-pex-figure="">',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="200" height="100" role="img" aria-labelledby="t1" aria-label="Every shape" preserveAspectRatio="xMidYMid meet">',
  '<title id="t1">Every shape</title><desc>Shapes</desc>',
  '<defs><marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto" markerUnits="strokeWidth"><path d="M0 0 L10 5 L0 10 z" fill="#333"></path></marker></defs>',
  '<g class="shapes" transform="translate(1 1)" fill="none" stroke="#333" stroke-width="1" stroke-dasharray="2 1" stroke-linecap="round" stroke-linejoin="round">',
  '<rect x="1" y="1" width="20" height="10" rx="1" ry="1"></rect>',
  '<circle cx="40" cy="10" r="5"></circle>',
  '<ellipse cx="60" cy="10" rx="6" ry="3"></ellipse>',
  // A marked edge, with its reference (syzygy-x0j4.6.1).
  '<line x1="70" y1="10" x2="90" y2="10" marker-start="url(#arrow)" marker-mid="url(#arrow)" marker-end="url(#arrow)" data-pex-edge="" data-pex-ref="src/main.py#L1"></line>',
  '<polyline points="0,20 10,30 20,20"></polyline>',
  '<polygon points="30,20 40,30 50,20"></polygon>',
  '</g>',
  '<text x="1" y="60" dx="1" dy="1" text-anchor="start" dominant-baseline="middle" font-size="10" font-family="sans-serif" font-weight="bold" data-pex-ref="src/main.py#L1">Start<tspan x="40" y="60" dx="1" dy="1">Span</tspan></text>',
  '</svg>',
  '<figcaption>Every shape</figcaption>',
  '<div data-pex-text-equivalent=""><p>StartSpan, a rectangle, a circle, an ellipse, an arrow, a polyline and a polygon.</p></div>',
  '</figure>',
].join('\n'), '<link rel="stylesheet" href="coverage.css">\n');

const COVERAGE_CSS = [
  '/* every listed property, pseudo-class and function */',
  'body { color: rgb(20, 20, 20); background-color: rgba(255, 255, 255, 1); font-family: "Georgia", serif; font-size: 1rem; font-style: normal; font-weight: 400; line-height: 1.5; letter-spacing: 0; }',
  'p { text-align: left; text-decoration: none; text-transform: none; white-space: normal; vertical-align: baseline; }',
  'main { margin: 0; margin-top: 0; margin-right: 0; margin-bottom: 0; margin-left: 0; padding: 0; padding-top: 0; padding-right: 0; padding-bottom: 0; padding-left: 0; }',
  'table { border: 1px solid hsl(0, 0%, 50%); border-top: 1px solid #999; border-right: 1px solid #999; border-bottom: 1px solid #999; border-left: 1px solid #999; border-color: hsla(0, 0%, 50%, 1); border-style: solid; border-width: 1px; border-radius: 2px; border-collapse: collapse; border-spacing: 0; caption-side: top; }',
  'figure { width: calc(100% - 2rem); min-width: 10rem; max-width: 40rem; height: auto; box-sizing: border-box; display: block; }',
  'nav { display: flex; flex-direction: row; flex-wrap: wrap; justify-content: flex-start; align-items: safe center; gap: 1rem; }',
  'dl { display: grid; grid-template-columns: repeat(2, minmax(5rem, 1fr)); }',
  'ul { list-style-type: disc; list-style-position: outside; }',
  'li:first-child, li:last-child, tr:nth-child(2n+1), section:target { color: #000; }',
  'svg { fill: #333; stroke: #333; stroke-width: 1; }',
  '',
].join('\n');

const FILES = {
  'clean.html': CLEAN,
  'coverage-html.html': COVERAGE_HTML,
  'coverage-svg.html': COVERAGE_SVG,
  'coverage.css': COVERAGE_CSS,
  ...REFUSED,
};

interface ListFile {
  html: { globalAttributes: string[]; elements: Record<string, string[]> };
  svg: { globalAttributes: string[]; elements: Record<string, string[]> };
  css: { properties: Record<string, unknown>; pseudoClasses: string[]; functions: string[] };
  shellOnly: { html: { attributes: string[] }; css: { properties: Record<string, unknown>; pseudoClasses: string[] } };
}

const candidateOf = (run: PublishedRun): Record<string, unknown> => (run.record['candidates'] as Record<string, unknown>[])[0]!;

describe('PEX-REQ-010: refusal is visible, in the site and the run record', () => {
  let run: PublishedRun;
  beforeAll(async () => {
    run = await runWithCandidate(FILES);
  });

  it('names each refused file and its class in the run record, one refused fixture per class', () => {
    expect((candidateOf(run)['refused'] as Record<string, unknown>[]).map((file) => [file['path'], file['classes'], file['notice']])).toEqual([
      ['active.html', ['active-content'], 'pages/active.html'],
      ['handler.html', ['event-handler'], 'pages/handler.html'],
      ['notes.txt', ['unlisted-file'], null],
      ['remote-style.html', ['external-load'], 'pages/remote-style.html'],
      ['remote.css', ['external-load'], null],
      ['reserved.html', ['reserved-for-shell'], 'pages/reserved.html'],
      ['script.html', ['script'], 'pages/script.html'],
      ['string-comment.css', ['unparseable'], null],
      ['string-comment.html', ['unparseable'], 'pages/string-comment.html'],
      ['svg-encoded.html', ['external-load'], 'pages/svg-encoded.html'],
      ['svg-escaped.html', ['unlisted-construct'], 'pages/svg-escaped.html'],
      ['unlisted.html', ['unlisted-construct'], 'pages/unlisted.html'],
      ['unparseable.html', ['unparseable'], 'pages/unparseable.html'],
    ]);
  });

  it('puts a notice naming the class refused and safe structural diagnostics in each refused page\'s place', () => {
    const notices: Record<string, [string, string]> = {
      'active.html': ['active-content', 'active-content: a &lt;object&gt; element'],
      'handler.html': ['event-handler', 'event-handler: an event-handler attribute on &lt;body&gt;'],
      'remote-style.html': ['external-load', 'external-load: through its stylesheet remote.css: a resource load (url() or @import)'],
      'reserved.html': ['reserved-for-shell', "reserved-for-shell: the shell&#39;s attribute data-pex-shell on &lt;p&gt;"],
      'script.html': ['script', 'script: a &lt;script&gt; element, whose content is not read'],
      'unlisted.html': ['unlisted-construct', 'unlisted-construct: an unlisted HTML element'],
      'unparseable.html': ['unparseable', 'unparseable: an unquoted attribute value in a start tag'],
      'string-comment.html': ['unparseable', 'unparseable: through its stylesheet string-comment.css: a string holding a character other than letters, digits, spaces and &quot;,._-&quot;'],
      'svg-encoded.html': ['external-load', 'external-load: the address in fill on &lt;rect&gt;'],
      'svg-escaped.html': ['unlisted-construct', 'unlisted-construct: a value of marker-end on &lt;line&gt; that is not numbers, keywords, a hex colour, a local paint or a transform'],
    };
    for (const [name, [cls, expectedFound]] of Object.entries(notices)) {
      const notice = readText(join(run.site, 'pages', name));
      expect(notice, name).toContain('<h1>This page was refused at publication</h1>');
      expect(notice, name).toContain(`<span data-pex-class="${cls}">${cls}</span>`);
      expect(notice, name).toContain('<h2>What was found</h2>');
      expect(notice, name).toContain(`<li>${expectedFound}</li>`);
    }
    const contents = readText(join(run.site, 'index.html'));
    expect(contents).toContain('<li><code>notes.txt</code>: <span data-pex-class="unlisted-file">unlisted-file</span></li>');
    expect(contents).toContain('<li><code>remote.css</code>: <span data-pex-class="external-load">external-load</span></li>');
  });

  it('publishes no byte of any refused construct: no fixture marker occurs in any published file', () => {
    const published = filesUnder(run.site).map((file) => [file, readText(join(run.site, file))] as const);
    expect(published.map(([file]) => file)).toEqual([
      'disclosure.html', 'evidence.html', 'index.html',
      'pages/active.html', 'pages/clean.html', 'pages/coverage-html.html', 'pages/coverage-svg.html', 'pages/coverage.css', 'pages/handler.html',
      'pages/remote-style.html', 'pages/reserved.html', 'pages/script.html', 'pages/string-comment.html', 'pages/svg-encoded.html',
      'pages/svg-escaped.html', 'pages/unlisted.html', 'pages/unparseable.html',
      'shell.css', 'source.html',
    ]);
    for (const marker of Object.values(MARKERS)) expect(published.filter(([, text]) => text.includes(marker)).map(([file]) => file), marker).toEqual([]);
  });

  it('admits the clean page and every coverage fixture', () => {
    const admitted = (candidateOf(run)['authored'] as { path: string }[]).map((file) => file.path)
      .filter((path) => !(candidateOf(run)['refused'] as { path: string }[]).some((file) => file.path === path));
    expect(readText(join(run.site, 'pages/clean.html'))).toContain(COMMENT);
    expect(admitted).toEqual(['clean.html', 'coverage-html.html', 'coverage-svg.html', 'coverage.css']);
  });

  it('records the refused page and withholds the entire shell without a closed list (PEX-REQ-010, PEX-REQ-051)', async () => {
    const bare = await runWithCandidate({ 'clean.html': CLEAN }, { constructs: false });
    expect(filesUnder(bare.site)).toEqual([]);
    expect(candidateOf(bare)['refused']).toEqual([
      { path: 'clean.html', classes: ['unlisted-construct'], found: ['unlisted-construct: the recipe states no closed list: the recipe holds no constructs.json'], notice: null },
    ]);
    expect(bare.record['stop']).toMatchObject({ reason: 'recipe defect' });
    expect(bare.record['files']).toEqual({ 'manifest.json': expect.any(String) });
    expect(readJson(join(bare.out, 'manifest.json'))['pages']).toEqual([]);
    const failed = (bare.record['checks'] as Record<string, unknown>[]).filter((check) => check['check'] === 'shell-constructs' && check['result'] === 'failed');
    expect(failed.map((check) => check['subject']).sort()).toEqual(['disclosure.html', 'evidence.html', 'index.html', 'pages/clean.html', 'shell.css', 'source.html']);
  });

  it('surfaces stylesheet construct refusal diagnostics in refusal notices and trust failures while leaking no refused marker bytes (syzygy-x0j4.43)', async () => {
    const marker = 'PEX_FIXTURE_TRANSPARENT_MARKER_9z1';
    const transparent = await runWithCandidate({
      'index.html': page('Home', `<main><p data-pex-framing="">${marker}</p></main>`, '<link rel="stylesheet" href="style.css">\n'),
      'style.css': `/* ${marker} */\nbody { background-color: transparent; }\n`,
    });
    const candidate = candidateOf(transparent);
    expect(candidate['refused']).toEqual([
      {
        path: 'index.html',
        classes: ['unlisted-construct'],
        found: ['unlisted-construct: through its stylesheet style.css: a transparent colour in background-color'],
        notice: 'pages/index.html',
      },
      {
        path: 'style.css',
        classes: ['unlisted-construct'],
        found: ['unlisted-construct: a transparent colour in background-color'],
        notice: null,
      },
    ]);
    expect((candidate['trustFailures'] as Record<string, unknown>[]).filter((failure) => failure['class'] === 'refused-page')).toEqual([{
      class: 'refused-page',
      foundBy: 'check:publication',
      subject: 'pages/index.html',
      detail: 'the page was refused (unlisted-construct): unlisted-construct: through its stylesheet style.css: a transparent colour in background-color',
    }]);
    const notice = readText(join(transparent.site, 'pages', 'index.html'));
    expect(notice).toContain('<h2>What was found</h2>\n<ul>\n<li>unlisted-construct: through its stylesheet style.css: a transparent colour in background-color</li>\n</ul>');
    const published = filesUnder(transparent.site).map((file) => [file, readText(join(transparent.site, file))] as const);
    expect(published.filter(([, text]) => text.includes(marker)).map(([file]) => file)).toEqual([]);
    const shell = (transparent.record['checks'] as Record<string, unknown>[]).filter((check) => check['check'] === 'shell-constructs');
    expect(shell.filter((check) => check['result'] !== 'passed')).toEqual([]);
  });

  it('publishes zero bytes of author-invented CSS, HTML, SVG, or markup identifiers in refusal notices or run-record.json (syzygy-x0j4.43)', async () => {
    const probes = [
      'leak-disp-3', 'leak-prop-1', 'leak-prop-val-2', 'leak-imp-15', 'leak-pclass-4', 'leak-pelem-5',
      'leak-fn-6', 'leak-atrule-7', 'leak-tag-8', 'leak-svgtag-14', 'leak-parent-16', 'leak-dupid-17',
      'leak-attr-9', 'leak-on-10', 'leak-pex-13', 'leak-void-18', 'leak-unq-21', 'leak-end-23',
    ];
    const crafted = await runWithCandidate({
      'css-all.css': [
        'p { display: leak-disp-3; --leak-prop-1: 1px; --leak-imp-15: 1 !important; color: leak-fn-6(1); }',
        'p:leak-pclass-4 { color: #111; }',
        'p::leak-pelem-5 { color: #111; }',
      ].join('\n'),
      'css-all.html': page('CSS all', '<main><p>x</p></main>', '<link rel="stylesheet" href="css-all.css">\n'),
      'css-val.css': 'p { --leak-prop-val-2: $bad; }\n',
      'css-val.html': page('CSS val', '<main><p>x</p></main>', '<link rel="stylesheet" href="css-val.css">\n'),
      'css-at.css': '@leak-atrule-7 { p { color: #111; } }\n',
      'css-at.html': page('CSS at', '<main><p>x</p></main>', '<link rel="stylesheet" href="css-at.css">\n'),
      'html-all.html': page('HTML all', [
        '<main>',
        '<leak-tag-8>x</leak-tag-8>',
        '<svg xmlns="http://www.w3.org/2000/svg"><leak-svgtag-14></leak-svgtag-14></svg>',
        '<leak-parent-16><li>x</li></leak-parent-16>',
        '<leak-dupid-17 id="d">a</leak-dupid-17><leak-dupid-17 id="d">b</leak-dupid-17>',
        '<p data-leak-attr-9="1" onleak-on-10="1" data-pex-leak-pex-13="1">x</p>',
        '<hr data-pex-leak-void-18="1">',
        '</main>',
      ].join('\n')),
      'markup-unq.html': page('Unquoted', '<main><leak-unq-21 data-leak-unq-21=loose>x</leak-unq-21></main>'),
      'markup-end.html': page('End tag', '<main><p></leak-end-23></p></main>'),
    });
    const published = filesUnder(crafted.site).map((file) => [file, readText(join(crafted.site, file))] as const);
    const recordText = JSON.stringify(crafted.record);
    for (const probe of probes) {
      expect(published.filter(([, text]) => text.toLowerCase().includes(probe)).map(([file]) => file), probe).toEqual([]);
      expect(recordText.toLowerCase(), probe).not.toContain(probe);
    }
    expect(readText(join(crafted.site, 'pages', 'css-all.html'))).toContain('<li>unlisted-construct: through its stylesheet css-all.css: an unlisted value of display</li>');
    const shell = (crafted.record['checks'] as Record<string, unknown>[]).filter((check) => check['check'] === 'shell-constructs');
    expect(shell.filter((check) => check['result'] !== 'passed')).toEqual([]);
  });

  it('withholds rejected shell files from staging and the final site, retaining the defect and accurate manifest (x0j4.47)', async () => {
    const { scratch, subject } = scratchWithSubject();
    const recipe = writePublishingRecipe(scratch);
    const list = JSON.parse(readText(SHIPPED_CONSTRUCTS)) as { html: { elements: Record<string, string[]> } };
    // Only generated pages use these constructs in this fixture.
    for (const name of ['pre', 'section', 'caption']) delete list.html.elements[name];
    writeFileSync(join(recipe, 'constructs.json'), JSON.stringify(list));
    const standIn = writeStandIn(scratch, {
      'claim.html': page('Claim', '<p data-pex-kind="declares" data-pex-ref="README.md#L1">Claim.</p>'),
    });
    const out = join(scratch, 'out');
    const result = await runExplain([
      '--repo', subject, '--commit', 'HEAD~1', '--out', out, '--declaration', writeDeclaration(scratch),
      '--budget', '1000', '--recipe', recipe, '--stand-in', standIn,
    ], dependencies(standInPolicy('fixture', () => ({ admit: true }))));
    expect(result.status, result.stderr).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    const rejected = ['evidence.html', 'index.html', 'source.html'];
    const checks = record['checks'] as { check: string; subject: string; result: string }[];
    expect(checks.filter((check) => check.check === 'shell-constructs' && check.result === 'failed').map((check) => check.subject).sort()).toEqual(rejected);
    expect(record['stop']).toMatchObject({ reason: 'recipe defect' });
    expect(checks).toContainEqual(expect.objectContaining({ check: 'link', result: 'failed' }));
    expect(record['candidates']).toMatchObject([{ trustFailures: expect.arrayContaining([expect.objectContaining({ class: 'link' })]) }]);
    const kept = String(record['keptCandidate']);
    expect(filesUnder(join(out, 'candidates', kept, 'site'))).toEqual(['pages/claim.html', 'shell.css']);
    const retained = ['disclosure.html', 'pages/claim.html', 'shell.css'];
    expect(filesUnder(join(out, 'site'))).toEqual(retained);
    const manifest = readJson(join(out, 'manifest.json'));
    expect((manifest['pages'] as { path: string }[]).map((file) => file.path)).toEqual(retained);
    expect(Object.keys(record['files'] as object).sort()).toEqual(['manifest.json', ...retained.map((file) => `site/${file}`)]);
  });

  it('publishes an empty author result as an empty candidate whose contents say so, and records no refusal', async () => {
    const empty = await runWithCandidate({});
    expect(candidateOf(empty)['authored']).toEqual([]);
    expect(candidateOf(empty)['refused']).toEqual([]);
    const contents = readText(join(empty.site, 'index.html'));
    expect(contents).toContain('<p>No stop: the published pages mark no opening, journey or figure.</p>');
    expect(contents).toContain('<p>No authored page was published.</p>');
  });

  it('stops "recipe defect" with no candidate when the stand-in holds no author result, and says why', async () => {
    const missing = await runWithCandidate({}, { authorOut: false });
    expect(missing.record['candidates']).toEqual([]);
    expect(missing.record['checks']).toEqual([]);
    expect((missing.record['stop'] as Record<string, unknown>)['reason']).toBe('recipe defect');
    expect(String((missing.record['stop'] as Record<string, unknown>)['detail']))
      .toMatch(/^no candidate was published: the stand-in author result \/.+\/stand-in\/author\/out cannot be read \(ENOENT\)$/u);
    const published = await runWithCandidate({ 'clean.html': CLEAN });
    // A candidate published with no coach result handed in stops for want of that input, not as a recipe defect (syzygy-x0j4.11).
    expect(published.record['stop']).toMatchObject({
      reason: 'evidence or access blocked',
      detail: `candidate ${String(candidateOf(published)['identity'])} was published, and the run had no coach to assess it: no coach result was handed in with --stand-in; an assessment needs a coach, so the run could not go on`,
    });
  });
});

// Hidden text routes (syzygy-x0j4.30, from the #1224 review N1) and marks no check reads (syzygy-x0j4.21, PEX-REQ-020): text a
// reader is claimed to read and does not see. Each refused page holds a marker that must reach no published file.
const UNSEEN_MARKERS = {
  svgTitle: 'PEX_FIXTURE_SVG_TITLE_8a1', svgDesc: 'PEX_FIXTURE_SVG_DESC_8a2', citedTitle: 'PEX_FIXTURE_CITED_TITLE_8a3', labelTitle: 'PEX_FIXTURE_LABEL_TITLE_8a4',
  claimTitle: 'PEX_FIXTURE_CLAIM_TITLE_8a5', innerTitle: 'PEX_FIXTURE_INNER_TITLE_8a6', quote: 'PEX_FIXTURE_LONE_QUOTE_8a7', body: 'PEX_FIXTURE_BODY_REF_8a8',
  defs: 'PEX_FIXTURE_DEFS_TEXT_8a9', marker: 'PEX_FIXTURE_MARKER_TEXT_8b0',
};
const drawing = (inner: string): string => `<figure data-pex-figure="" data-pex-kind="implementation"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40">${inner}<text x="1" y="20" data-pex-ref="src/main.py#L1">Read</text></svg><div data-pex-text-equivalent=""><p>Read.</p></div></figure>`;
const UNSEEN = {
  'svg-title-marked.html': page('SVG title marked', `<main>${drawing(`<title data-pex-ref="src/main.py#L1">${UNSEEN_MARKERS.svgTitle}</title>`)}</main>`),
  'svg-desc-marked.html': page('SVG desc marked', `<main>${drawing(`<desc data-pex-edge="">${UNSEEN_MARKERS.svgDesc}</desc>`)}</main>`),
  'svg-title-cited.html': page('SVG title cited', `<main>${drawing(`<g data-pex-ref="src/main.py#L1"><title>${UNSEEN_MARKERS.citedTitle}</title><rect x="1" y="1" width="10" height="10"></rect></g>`)}</main>`),
  'svg-title-in-label.html': page('SVG title in a label', `<main>${drawing(`<text x="60" y="20">Print<title>${UNSEEN_MARKERS.labelTitle}</title></text>`)}</main>`),
  'title-on-claim.html': page('Title on a claim', `<main><p data-pex-kind="implementation" data-pex-ref="src/main.py#L1" title="${UNSEEN_MARKERS.claimTitle}">It prints one line.</p></main>`),
  'title-in-claim.html': page('Title in a claim', `<main><p data-pex-kind="implementation" data-pex-ref="src/main.py#L1">It prints <span title="${UNSEEN_MARKERS.innerTitle}">one line</span>.</p></main>`),
  'lone-quote.html': page('Lone quote', `<main><p data-pex-kind="declares" data-pex-ref="README.md#L1">It says <q data-pex-quote="">${UNSEEN_MARKERS.quote}</q>.</p></main>`),
  // The #1235 review S1: SVG definitions and a marker are not drawn where they stand.
  'svg-defs-cited.html': page('SVG definitions cited', `<main>${drawing(`<defs><text data-pex-ref="src/main.py#L1">${UNSEEN_MARKERS.defs}</text></defs>`)}</main>`),
  'svg-marker-text.html': page('SVG marker text', `<main>${drawing(`<defs><marker id="m"><text>${UNSEEN_MARKERS.marker}</text></marker></defs>`)}</main>`),
  'body-ref.html': page('Body reference', `<main><p data-pex-framing="">${UNSEEN_MARKERS.body}</p></main>`).replace('<body>', '<body data-pex-ref="src/main.py#L1">'),
  // Admitted: a plain title naming a drawing no reference cites, and a title attribute on framing.
  'plain-title.html': page('Plain title', '<main><figure data-pex-figure="" data-pex-kind="implementation"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40"><title>A drawing</title><text x="1" y="20">Read</text></svg><div data-pex-text-equivalent=""><p>Read.</p></div></figure><p data-pex-framing="" title="About this page">Framing.</p></main>'),
};

describe('PEX-REQ-010: text a reader would not see, and marks no check reads, are refused, each a refused page (syzygy-x0j4.30, syzygy-x0j4.21)', () => {
  let run: PublishedRun;
  beforeAll(async () => {
    run = await runWithCandidate(UNSEEN);
  });

  it('refuses a marked or cited SVG title or desc, one inside a label, a title attribute on or inside a claim, a lone quotation and a reference on the body', () => {
    expect((candidateOf(run)['refused'] as Record<string, unknown>[]).map((file) => [file['path'], file['found']])).toEqual([
      ['body-ref.html', ['unlisted-construct: the mark data-pex-ref on <body>, which cites no block, so no check reads it']],
      ['lone-quote.html', ['unlisted-construct: a quotation (data-pex-quote) on <q> with no evidence reference of its own, so no check compares it with any source']],
      ['svg-defs-cited.html', ['unlisted-construct: the mark data-pex-ref on <text> inside an SVG <defs>, which a browser does not draw where it stands']],
      ['svg-desc-marked.html', ['unlisted-construct: the mark data-pex-edge on an SVG <desc>, which a browser does not render']],
      ['svg-marker-text.html', ['unlisted-construct: an SVG <text> inside an SVG <marker>, which a browser does not draw where it stands']],
      ['svg-title-cited.html', ['unlisted-construct: text in an SVG <title> inside an element that carries an evidence reference: a browser does not render it, so it would be claimed and unseen']],
      ['svg-title-in-label.html', ['unlisted-construct: text in an SVG <title> inside an SVG text, whose label the checks read: a browser does not render it, so it would be claimed and unseen']],
      ['svg-title-marked.html', ['unlisted-construct: the mark data-pex-ref on an SVG <title>, which a browser does not render']],
      ['title-in-claim.html', ['unlisted-construct: a title attribute on <span> inside a statement\'s block, whose words a reader sees only on hover']],
      ['title-on-claim.html', ['unlisted-construct: a title attribute on <p> carrying a claim\'s mark, whose words a reader sees only on hover']],
    ]);
    for (const name of Object.keys(UNSEEN).filter((file) => file !== 'plain-title.html')) {
      expect(readText(join(run.site, 'pages', name)), name).toContain('<h1>This page was refused at publication</h1>');
    }
    const published = filesUnder(run.site).map((file) => [file, readText(join(run.site, file))] as const);
    for (const marker of Object.values(UNSEEN_MARKERS)) expect(published.filter(([, text]) => text.includes(marker)).map(([file]) => file), marker).toEqual([]);
  });

  it('records each refused page as a trust failure, and admits a plain title of an uncited drawing and a title on framing', () => {
    expect((candidateOf(run)['trustFailures'] as Record<string, unknown>[]).filter((failure) => failure['class'] === 'refused-page').map((failure) => failure['subject'])).toEqual(
      Object.keys(UNSEEN).filter((file) => file !== 'plain-title.html').sort().map((file) => `pages/${file}`),
    );
    expect(readText(join(run.site, 'pages', 'plain-title.html'))).toContain('<title>A drawing</title>');
  });
});

// Words a screen reader announces and a sighted reader does not see there (syzygy-x0j4.37, from the #1235 review N5): an announced
// name on or inside a claim. Each refused page holds its marker in the announced words, which must reach no published file.
const ANNOUNCED_MARKERS = {
  onClaim: 'PEX_FIXTURE_ARIA_ON_CLAIM_9c1', inClaim: 'PEX_FIXTURE_ARIA_IN_CLAIM_9c2', svgInCited: 'PEX_FIXTURE_ARIA_SVG_CITED_9c3',
  labelledby: 'PEX_FIXTURE_ARIA_LABELLEDBY_9c4', describedby: 'PEX_FIXTURE_ARIA_DESCRIBEDBY_9c5',
};
const ANNOUNCED = {
  'aria-on-claim.html': page('Announced name on a claim', `<main><p data-pex-kind="implementation" data-pex-ref="src/main.py#L1" aria-label="${ANNOUNCED_MARKERS.onClaim}">It prints one line.</p></main>`),
  'aria-in-claim.html': page('Announced name in a claim', `<main><p data-pex-kind="implementation" data-pex-ref="src/main.py#L1">It prints <span aria-label="${ANNOUNCED_MARKERS.inClaim}">one line</span>.</p></main>`),
  'aria-svg-in-cited.html': page('Drawing name in a cited paragraph', `<main><p data-pex-kind="implementation" data-pex-ref="src/main.py#L1">It prints <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" role="img" aria-label="${ANNOUNCED_MARKERS.svgInCited}"><rect x="1" y="1" width="10" height="10"></rect></svg>.</p></main>`),
  'aria-labelledby-in-claim.html': page('Labelled by elsewhere', `<main><p data-pex-framing="" id="far">${ANNOUNCED_MARKERS.labelledby}</p><p data-pex-kind="implementation" data-pex-ref="src/main.py#L1">It prints <a href="#far" aria-labelledby="far">one line</a>.</p></main>`),
  'aria-describedby-on-claim.html': page('Described by elsewhere', `<main><p data-pex-framing="" id="far">${ANNOUNCED_MARKERS.describedby}</p><p data-pex-kind="implementation" data-pex-ref="src/main.py#L1" aria-describedby="far">It prints one line.</p></main>`),
  // Admitted: a marked figure's drawing named for a screen reader, and a framing section named by its heading.
  'figure-drawing-name.html': page('Figure drawing name', `<main><section data-pex-framing="" aria-labelledby="s"><h2 id="s">One run</h2><figure data-pex-figure="" data-pex-kind="implementation" data-pex-ref="src/main.py#L1"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40" role="img" aria-label="Read, then print"><text x="1" y="20">Read</text></svg><figcaption>Read, then print</figcaption><div data-pex-text-equivalent=""><p>Read.</p></div></figure></section></main>`),
};
const ANNOUNCED_REFUSED = Object.keys(ANNOUNCED).filter((file) => file !== 'figure-drawing-name.html').sort();

describe('PEX-REQ-010: words a screen reader announces and a sighted reader does not see, on or inside a claim, are refused (syzygy-x0j4.37)', () => {
  let run: PublishedRun;
  beforeAll(async () => {
    run = await runWithCandidate(ANNOUNCED);
  });

  it('refuses an aria-label, aria-labelledby or aria-describedby on or inside a statement, and a drawing named inside a cited paragraph', () => {
    const said = (attribute: string, where: string, how: string): string => `unlisted-construct: the attribute ${attribute} on ${where} ${how}, whose words a screen reader announces and a sighted reader does not see there`;
    expect((candidateOf(run)['refused'] as Record<string, unknown>[]).map((file) => [file['path'], file['found']])).toEqual([
      ['aria-describedby-on-claim.html', [said('aria-describedby', '<p>', 'carrying a claim\'s mark')]],
      ['aria-in-claim.html', [said('aria-label', '<span>', 'inside a claim\'s block')]],
      ['aria-labelledby-in-claim.html', [said('aria-labelledby', '<a>', 'inside a claim\'s block')]],
      ['aria-on-claim.html', [said('aria-label', '<p>', 'carrying a claim\'s mark')]],
      ['aria-svg-in-cited.html', [said('aria-label', '<svg>', 'inside a claim\'s block')]],
    ]);
    for (const name of ANNOUNCED_REFUSED) expect(readText(join(run.site, 'pages', name)), name).toContain('<h1>This page was refused at publication</h1>');
    const published = filesUnder(run.site).map((file) => [file, readText(join(run.site, file))] as const);
    for (const marker of Object.values(ANNOUNCED_MARKERS)) expect(published.filter(([, text]) => text.includes(marker)).map(([file]) => file), marker).toEqual([]);
  });

  it('records each refused page as a trust failure, and publishes a marked figure\'s drawing with its name', () => {
    expect((candidateOf(run)['trustFailures'] as Record<string, unknown>[]).filter((failure) => failure['class'] === 'refused-page').map((failure) => failure['subject'])).toEqual(
      ANNOUNCED_REFUSED.map((file) => `pages/${file}`),
    );
    expect(readText(join(run.site, 'pages', 'figure-drawing-name.html'))).toContain('role="img" aria-label="Read, then print"');
  });
});

// The 2026-12-08 audit (syzygy-x0j4.18): what publication used to publish, or refuse with no trust failure.
const AUDIT_MARKERS = { title: 'PEX_FIXTURE_BODY_TITLE_7d1', charset: 'PEX_FIXTURE_NO_CHARSET_7d2', table: 'PEX_FIXTURE_EMPTY_TABLE_7d3', nested: 'PEX_FIXTURE_NESTED_FIGURE_7d4' };
const AUDIT = {
  'body-title.html': page('Body title', `<main><p data-pex-framing="">Shown.</p><title>${AUDIT_MARKERS.title}</title></main>`),
  'no-charset.html': `<!DOCTYPE html>\n<html lang="en">\n<head>\n<title>No charset</title>\n</head>\n<body>\n<main><p data-pex-framing="">${AUDIT_MARKERS.charset} caf\u00e9</p></main>\n</body>\n</html>\n`,
  'empty-table.html': page('Empty table', `<main><p data-pex-framing="">${AUDIT_MARKERS.table}</p><table data-pex-opening=""></table></main>`),
  'nested-figure.html': page('Nested figure', `<main><figure data-pex-figure=""><svg xmlns="http://www.w3.org/2000/svg"><text>${AUDIT_MARKERS.nested}</text></svg><figure data-pex-figure=""><svg xmlns="http://www.w3.org/2000/svg"><text>Inner</text></svg><p data-pex-text-equivalent="">Inner.</p></figure></figure></main>`),
  'table-opening.html': page('Table opening', '<main><table data-pex-opening=""><tr data-pex-framing=""><td>The opening, in a table.</td></tr></table></main>'),
  'Upper.HTML': page('Upper', '<main><p data-pex-framing="">A page named in capitals.</p></main>'),
  'short.htm': page('Short', '<main><p data-pex-framing="">A page named .htm.</p></main>'),
  'y.xhtml': '<html></html>',
  'z.svg': '<svg></svg>',
  'sub/deep.html': page('Deep', '<main><p data-pex-framing="">A page in a folder.</p></main>'),
};

describe('PEX-REQ-010: the audit\'s cases are refused, each a refused page (syzygy-x0j4.18)', () => {
  let run: PublishedRun;
  beforeAll(async () => {
    run = await runWithCandidate(AUDIT);
  });

  it('refuses a title in the body, a page with no declared encoding, a marked figure inside another, and a page the shell\'s marks would break, each in its place', () => {
    expect((candidateOf(run)['refused'] as Record<string, unknown>[]).map((file) => [file['path'], file['found'], file['notice']])).toEqual([
      ['Upper.HTML', ['unlisted-file: a file publication does not admit: one flat name ending .html or .css'], null],
      ['body-title.html', ['unlisted-construct: a <title> in <body>, which a browser never shows'], 'pages/body-title.html'],
      ['empty-table.html', ['unparseable: with the shell\'s marks placed: <table> holds text or an element a browser would move out of it'], 'pages/empty-table.html'],
      ['nested-figure.html', ['unlisted-construct: a figure marked data-pex-figure inside another, where each would lend the other its text equivalent and labels'], 'pages/nested-figure.html'],
      ['no-charset.html', ['unparseable: the page does not declare its encoding: no <meta charset="utf-8"> in <head>'], 'pages/no-charset.html'],
      ['short.htm', ['unlisted-file: a file publication does not admit: one flat name ending .html or .css'], null],
      ['sub/deep.html', ['unlisted-file: a file publication does not admit: one flat name ending .html or .css'], null],
      ['y.xhtml', ['unlisted-file: a file publication does not admit: one flat name ending .html or .css'], null],
      ['z.svg', ['unlisted-file: a file publication does not admit: one flat name ending .html or .css'], null],
    ]);
    for (const name of ['body-title.html', 'empty-table.html', 'nested-figure.html', 'no-charset.html']) expect(readText(join(run.site, 'pages', name)), name).toContain('<h1>This page was refused at publication</h1>');
    const published = filesUnder(run.site).map((file) => [file, readText(join(run.site, file))] as const);
    for (const marker of Object.values(AUDIT_MARKERS)) expect(published.filter(([, text]) => text.includes(marker)).map(([file]) => file), marker).toEqual([]);
  });

  it('records every refused page as a trust failure, a page refused for its name at its authored path', () => {
    const contents = readText(join(run.site, 'index.html'));
    for (const path of ['Upper.HTML', 'short.htm', 'sub/deep.html', 'y.xhtml', 'z.svg']) {
      expect(contents).toContain(`<code>${path}</code>: <span data-pex-class="unlisted-file">unlisted-file</span>`);
      expect(filesUnder(run.site)).not.toContain(`pages/${path}`);
    }
    expect((candidateOf(run)['trustFailures'] as Record<string, unknown>[]).filter((failure) => failure['class'] === 'refused-page').map((failure) => failure['subject'])).toEqual([
      'Upper.HTML', 'short.htm', 'sub/deep.html', 'pages/body-title.html', 'pages/empty-table.html', 'pages/nested-figure.html', 'pages/no-charset.html',
    ]);
  });

  it('publishes a table opening with its anchor in the first cell, and every published file passes the list', () => {
    // The opening holds no block of a kind, so its check fails, marked at the end of the same cell (x0j4.6.1).
    expect(readText(join(run.site, 'pages', 'table-opening.html'))).toContain('<table data-pex-opening=""><tr data-pex-framing=""><td><span data-pex-shell="anchor" id="pex-opening-1"></span>The opening, in a table.<span data-pex-shell="failed-check" data-pex-check="opening" id="pex-check-1">');
    const shell = (run.record['checks'] as Record<string, unknown>[]).filter((check) => check['check'] === 'shell-constructs');
    expect(shell.filter((check) => check['result'] !== 'passed')).toEqual([]);
    expect(shell.map((check) => check['subject'])).toContain('pages/table-opening.html');
  });
});

const executable = browserForRows('PEX-REQ-010');

describe.skipIf(executable === undefined)('PEX-REQ-010: what a browser does with the published site', () => {
  let browser: Browser;
  let run: PublishedRun;
  let list: ListFile;
  beforeAll(async () => {
    run = await runWithCandidate(FILES);
    list = JSON.parse(readFileSync(join(run.recipe, 'constructs.json'), 'utf8')) as ListFile;
    expect(readFileSync(join(run.recipe, 'constructs.json'))).toEqual(readFileSync(SHIPPED_CONSTRUCTS));
    browser = await launchBrowser(executable!);
    process.stdout.write(`PEX-REQ-010 browser build: ${browser.version} (${executable})\n`);
  }, 60_000);
  afterAll(async () => {
    await browser?.close();
  });

  async function withTab<T>(use: (tab: BrowserPage) => Promise<T>): Promise<T> {
    const tab = await browser.newPage();
    try {
      return await use(tab);
    } finally {
      await tab.close();
    }
  }

  const htmlPages = (): string[] => filesUnder(run.site).filter((file) => file.endsWith('.html'));

  interface DomElement { readonly ns: string; readonly name: string; readonly attributes: readonly string[] }

  /** Opens every published page offline: the scripts each parsed, the requests outside the site, and each element of its DOM. */
  async function openAll(): Promise<Map<string, { scripts: number; outside: string[]; elements: DomElement[] }>> {
    const prefix = `${pathToFileURL(run.site).href}/`;
    const seen = new Map<string, { scripts: number; outside: string[]; elements: DomElement[] }>();
    for (const name of htmlPages()) {
      const tab = await browser.newPage();
      try {
        await prepareOffline(tab);
        const load = await openCaptured(tab, join(run.site, name));
        const elements = await tab.evaluate<DomElement[]>(`[...document.querySelectorAll('*')].map((e) => ({
          ns: e.namespaceURI === 'http://www.w3.org/2000/svg' ? 'svg' : 'html', name: e.localName, attributes: [...e.attributes].map((a) => a.name) }))`);
        seen.set(name, { scripts: load.scripts, outside: load.requests.filter((url) => !url.startsWith(prefix)), elements });
      } finally {
        await tab.close();
      }
    }
    return seen;
  }

  let opened: Awaited<ReturnType<typeof openAll>>;
  beforeAll(async () => {
    opened = await openAll();
  }, 120_000);

  it('runs no script and requests nothing outside the site\'s own files, on any published page', () => {
    // Every page of the site, disclosure.html (PEX-REQ-003, 004) among them.
    expect([...opened.keys()].length).toBe(17);
    for (const [name, page] of opened) {
      expect(page.scripts, name).toBe(0);
      expect(page.outside, name).toEqual([]);
    }
  });

  it('finds, in every published page, only elements and attributes on the recipe\'s list', () => {
    const off: string[] = [];
    for (const [name, page] of opened) {
      for (const element of page.elements) {
        const markup = element.ns === 'svg' ? list.svg : list.html;
        const key = Object.keys(markup.elements).find((listed) => listed.toLowerCase() === element.name.toLowerCase());
        if (key === undefined) {
          off.push(`${name}: <${element.name}>`);
          continue;
        }
        const allowed = [...markup.globalAttributes, ...markup.elements[key]!, ...(element.ns === 'html' ? list.shellOnly.html.attributes : [])].map((a) => a.toLowerCase());
        for (const attribute of element.attributes) if (!allowed.includes(attribute.toLowerCase())) off.push(`${name}: ${attribute} on <${element.name}>`);
      }
    }
    expect(off).toEqual([]);
  });

  type ParsedSheet = { longhands: string[]; rules: ({ selector: string; declarations: [string, string][] } | { other: string })[] };

  /** Hands a stylesheet's bytes to the browser's own parser in a <style> element of a blank page and reads back the rules it
   * built. A style rule that holds rules of its own (CSS nesting) is read back as other, with its selector, since its nested
   * rules' declarations are not in its own style (#1203 review N4). */
  const browserParse = (text: string): Promise<ParsedSheet> => withTab(async (tab) => {
    const listed = [...Object.keys(list.css.properties), ...Object.keys(list.shellOnly.css.properties)];
    await tab.navigate('about:blank');
    return tab.evaluate<ParsedSheet>(`(() => {
      const probe = document.createElement('div').style;
      const longhands = ${JSON.stringify(listed)}.flatMap((property) => { probe.cssText = ''; probe.setProperty(property, 'initial'); return [...probe]; });
      const style = document.createElement('style');
      style.textContent = ${JSON.stringify(text)};
      document.head.appendChild(style);
      const rules = [...style.sheet.cssRules].map((rule) => !(rule instanceof CSSStyleRule)
        ? { other: rule.cssText }
        : rule.cssRules.length > 0
          ? { other: 'a rule holding nested rules: ' + rule.selectorText }
          : { selector: rule.selectorText, declarations: [...rule.style].map((property) => [property, rule.style.getPropertyValue(property)]) });
      return { longhands, rules };
    })()`);
  });

  /** What of `parsed` is off the recipe's list, each entry prefixed with the stylesheet's name. */
  const offList = (name: string, parsed: ParsedSheet): string[] => {
    const pseudo = [...list.css.pseudoClasses, ...list.shellOnly.css.pseudoClasses];
    const off: string[] = [];
    if (parsed.rules.length === 0) off.push(`${name}: no rule the browser read`);
    for (const rule of parsed.rules) {
      if ('other' in rule) {
        off.push(`${name}: ${rule.other}`);
        continue;
      }
      for (const pseudoClass of rule.selector.matchAll(/(?<!:):([a-z-]+)/gu)) if (!pseudo.includes(pseudoClass[1]!)) off.push(`${name}: :${pseudoClass[1]}`);
      if (rule.selector.includes('::')) off.push(`${name}: a pseudo-element`);
      for (const [property, value] of rule.declarations) {
        if (!parsed.longhands.includes(property)) off.push(`${name}: ${property}`);
        for (const fn of value.matchAll(/([a-z-]+)\(/gu)) if (!list.css.functions.includes(fn[1]!)) off.push(`${name}: ${fn[1]}()`);
      }
    }
    return off;
  };

  it('finds, in every published stylesheet as the browser parses it, only rules, properties, pseudo-classes and functions on the recipe\'s list', async () => {
    // Chrome refuses a file page the rules of a linked file stylesheet, so each published stylesheet's bytes are handed to the
    // browser's own parser in a <style> element of a blank page, and the rules it builds are read back.
    const sheets = filesUnder(run.site).filter((file) => file.endsWith('.css'));
    expect(sheets).toEqual(['pages/coverage.css', 'shell.css']);
    const off: string[] = [];
    for (const name of sheets) off.push(...offList(name, await browserParse(readText(join(run.site, name)))));
    expect(off).toEqual([]);
  });

  it('flags, in the browser\'s parse, a rule holding nested rules, whose nested declarations its own style does not show', async () => {
    expect(offList('nested.css', await browserParse('p { color: #333333; em { position: absolute; } }'))).toEqual(['nested.css: a rule holding nested rules: p']);
    expect(offList('flat.css', await browserParse('p { color: #333333; }'))).toEqual([]);
  });

  it('opens each adversarial and remote-loading fixture, as authored, and sees it load from outside: the refusals were live', async () => {
    const identity = String(candidateOf(run)['identity']);
    const authored = join(run.out, 'candidates', identity, 'authored');
    const loaded: Record<string, boolean> = {};
    for (const [file, marker] of Object.entries(BITES)) {
      loaded[file] = await withTab(async (tab) => {
        await prepareOffline(tab);
        const load = await openCaptured(tab, join(authored, file));
        return load.requests.some((url) => url.includes(marker));
      });
    }
    expect(loaded).toEqual({ 'remote-style.html': true, 'string-comment.html': true, 'svg-encoded.html': true, 'svg-escaped.html': true });
  });

  it('uses, across the admitted coverage fixtures, every construct the list admits from an author', () => {
    const elements = [...opened.get('pages/coverage-html.html')!.elements, ...opened.get('pages/coverage-svg.html')!.elements];
    const missing: string[] = [];
    for (const ns of ['html', 'svg'] as const) {
      const markup = list[ns];
      const used = elements.filter((element) => element.ns === ns);
      for (const [name, attributes] of Object.entries(markup.elements)) {
        const instances = used.filter((element) => element.name.toLowerCase() === name.toLowerCase());
        if (instances.length === 0) missing.push(`${ns} <${name}>`);
        for (const attribute of attributes) {
          if (!instances.some((element) => element.attributes.some((a) => a.toLowerCase() === attribute.toLowerCase()))) missing.push(`${ns} ${attribute} on <${name}>`);
        }
      }
      for (const attribute of markup.globalAttributes) {
        if (!used.some((element) => element.attributes.some((a) => a.toLowerCase() === attribute.toLowerCase()))) missing.push(`${ns} global ${attribute}`);
      }
    }
    const css = readText(join(run.site, 'pages', 'coverage.css'));
    for (const property of Object.keys(list.css.properties)) if (!new RegExp(`[{;\\s]${property}:`, 'u').test(css)) missing.push(`css ${property}`);
    for (const pseudoClass of list.css.pseudoClasses) if (!css.includes(`:${pseudoClass}`)) missing.push(`css :${pseudoClass}`);
    for (const fn of list.css.functions) if (!css.includes(`${fn}(`)) missing.push(`css ${fn}()`);
    expect(missing).toEqual([]);
    expect(readdirSync(join(run.site, 'pages')).includes('coverage.css')).toBe(true);
  });
});
