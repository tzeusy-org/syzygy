// Unit tests of publication's reader, admission and shell (polaris-explanation 0.2.0, tasks 1.6 to 1.9). The conformance tests
// of PEX-REQ-010 to 013 run the command and read the output directory (apps/syzygy/src/explain/pex-req-01*.test.ts); these pin
// the core's own rules at the function: the classes it refuses by, the rules no recipe can lift, the reader's strict subset, and
// that the shell's own files stay on the recipe's list.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { classesOf, judgePage, judgeStylesheet } from './admission.js';
import { readConstructList, type ConstructList } from './constructs.js';
import { decodeReferences, elementsOf, readAddress, readMarkup, textOf } from './markup.js';
import { checkSite, publish, SHELL_CSS, type AuthoredFile } from './publication.js';
import { disclosureRoute, renderDisclosurePage } from './disclosure.js';

/** A disclosure input, as the command passes it; the pages carry it (PEX-REQ-004 is tested through the command). */
const DISCLOSURE = { unscreenedCloneRead: false, providers: ['p'], statement: 'No session of this run was given the unscreened clone.' } as const;

const shipped = readFileSync(new URL('../recipe/constructs.json', import.meta.url));
const list = readConstructList(shipped) as ConstructList;
const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
/** No admitted source and a named provider: these tests are about publication, not about references (syzygy-x0j4.4.4). */
const SOURCELESS = { source: { admitted: new Map<string, Uint8Array>(), excluded: new Set<string>() }, provider: 'provider-p' };

const page = (body: string, head = ''): string =>
  `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>t</title>\n${head}</head>\n<body>\n${body}\n</body>\n</html>\n`;

const classes = (html: string): string[] => classesOf(judgePage(encode(html), list).findings);
const sheetClasses = (css: string): string[] => classesOf(judgeStylesheet(encode(css), list));

describe('the shipped list reads, and a list that does not read admits nothing', () => {
  it('reads the shipped constructs.json', () => {
    expect('fault' in readConstructList(shipped)).toBe(false);
  });

  it('answers a fault for a missing, non-JSON or wrong-format list', () => {
    expect(readConstructList(undefined)).toEqual({ fault: 'the recipe holds no constructs.json' });
    expect(readConstructList(encode('{'))).toEqual({ fault: 'constructs.json is not JSON' });
    expect(readConstructList(encode('{"format":"other"}'))).toEqual({ fault: 'constructs.json is not of format polaris-explanation/constructs/1' });
  });

  it('refuses every authored file when the recipe states no list', () => {
    const published = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: undefined, constructs: { fault: 'the recipe holds no constructs.json' }, authored: [{ path: 'a.html', bytes: encode(page('<p>x</p>')) }] });
    expect(published.refused).toEqual([{ path: 'a.html', classes: ['unlisted-construct'], found: ['unlisted-construct: the recipe states no closed list: the recipe holds no constructs.json'], notice: null }]);
  });
});

describe('admission refuses by class', () => {
  it('admits a clean page', () => {
    expect(classes(page('<main><p>A <em>plain</em> page &amp; a link to <a href="b.html#x">b</a>.</p></main>'))).toEqual([]);
  });

  it('admits an authored navigation that marks its own page as the current one (x0j4.24), and nothing else new on a link', () => {
    expect(classes(page('<nav aria-label="Site pages"><ul><li><a href="a.html" aria-current="page">A</a></li><li><a href="b.html">B</a></li></ul></nav>'))).toEqual([]);
    expect(classes(page('<p aria-current="page">x</p>'))).toEqual(['unlisted-construct']);
    // Only the value the recipe asks for (#1220 review N2): no other token, no case, no address.
    for (const value of ['true', 'step', 'Page', 'page ', 'javascript:alert(1)']) {
      expect(judgePage(encode(page(`<p><a href="a.html" aria-current="${value}">A</a></p>`)), list).findings, value).toEqual([
        { class: 'unlisted-construct', detail: 'an aria-current other than "page" on <a>' },
      ]);
    }
  });

  it('asks the author, in the shipped recipe, to mark each navigation list\'s own page as the current one (x0j4.24)', () => {
    const author = readFileSync(new URL('../recipe/author.md', import.meta.url), 'utf8');
    expect(author).toContain('mark the entry for that page itself with `aria-current="page"`');
  });

  it('marks the disclosure route as the current page on the disclosure page alone (x0j4.24)', () => {
    expect(renderDisclosurePage(DISCLOSURE, { unknown: 'not read' }, 'p0')).toContain(
      '<nav data-pex-shell="disclosure" data-pex-disclosure="No session of this run was given the unscreened clone."><a href="disclosure.html" aria-current="page">About this run: providers and disclosure</a></nav>');
    expect(disclosureRoute(DISCLOSURE, '../')).toBe(
      '<nav data-pex-shell="disclosure" data-pex-disclosure="No session of this run was given the unscreened clone."><a href="../disclosure.html">About this run: providers and disclosure</a></nav>');
  });

  it.each([
    ['script', page('<p>x</p><script>1</script>'), ['script']],
    ['script in an SVG drawing', page('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'), ['script']],
    ['a javascript address, spelled with references', page('<a href="jav&#x09;ascript&colon;void(0)">x</a>'), ['script']],
    ['an event handler, in any case', page('<p ONCLICK="x">x</p>'), ['event-handler']],
    ['an event handler in SVG', page('<svg xmlns="http://www.w3.org/2000/svg"><rect onload="x"></rect></svg>'), ['event-handler']],
    ['a remote stylesheet', page('<p>x</p>', '<link rel="stylesheet" href="https://example.invalid/a.css">\n'), ['external-load']],
    ['a protocol-relative stylesheet', page('<p>x</p>', '<link rel="stylesheet" href="//example.invalid/a.css">\n'), ['external-load']],
    ['a remote paint', page('<svg xmlns="http://www.w3.org/2000/svg"><rect fill="url(https://example.invalid/p#a)"></rect></svg>'), ['external-load']],
    ['an image', page('<img src="https://example.invalid/a.png" alt="">'), ['external-load', 'unlisted-construct']],
    ['an iframe', page('<iframe></iframe>'), ['active-content']],
    ['an object', page('<object></object>'), ['active-content']],
    ['a foreignObject', page('<svg xmlns="http://www.w3.org/2000/svg"><foreignObject></foreignObject></svg>'), ['active-content']],
    ['the shell\'s attribute', page('<p data-pex-shell="anchor">x</p>'), ['reserved-for-shell']],
    ['the shell\'s id prefix', page('<p id="PEX-text-1">x</p>'), ['reserved-for-shell']],
    ['a harmless unlisted element', page('<p>x <u>y</u></p>'), ['unlisted-construct']],
    ['a style attribute', page('<p style="color: red">x</p>'), ['unlisted-construct']],
    ['a style element', page('<style>p{}</style>'), ['unlisted-construct']],
    ['a details element', page('<details><summary>s</summary>x</details>'), ['unlisted-construct']],
    ['a tabindex', page('<p tabindex="0">x</p>'), ['reserved-for-shell']],
    ['a meta refresh', page('<p>x</p>', '<meta http-equiv="refresh" content="0; url=https://example.invalid/">\n'), ['external-load', 'unlisted-construct']],
    ['an unquoted attribute', page('<p class=a>x</p>'), ['unparseable']],
    ['a self-closed non-void element', page('<div/>x'), ['unparseable']],
    ['a misnested end tag', page('<p><em>x</p></em>'), ['unparseable']],
    ['a CDATA section', page('<svg xmlns="http://www.w3.org/2000/svg"><![CDATA[x]]></svg>'), ['unparseable']],
    ['a comment holding "--"', page('<!-- a -- b -->'), ['unparseable']],
    ['an element inside an SVG title', page('<svg xmlns="http://www.w3.org/2000/svg"><title><a>x</a></title></svg>'), ['unparseable']],
    // Text a reader is claimed to read and does not see, and marks no check reads (syzygy-x0j4.30, syzygy-x0j4.21).
    ['an evidence reference on an SVG title', page('<svg xmlns="http://www.w3.org/2000/svg"><title data-pex-ref="a.py#L1">x</title></svg>'), ['unlisted-construct']],
    ['text in an SVG desc inside a cited group', page('<svg xmlns="http://www.w3.org/2000/svg"><g data-pex-ref="a.py#L1"><desc>x</desc></g></svg>'), ['unlisted-construct']],
    ['text in an SVG title inside a label', page('<svg xmlns="http://www.w3.org/2000/svg"><text>a<title>x</title></text></svg>'), ['unlisted-construct']],
    ['an SVG description in an uncited claim', page('<p data-pex-kind="inference"><svg xmlns="http://www.w3.org/2000/svg"><desc>x</desc></svg></p>'), ['unlisted-construct']],
    ['an SVG title in a qualification', page('<p data-pex-framing=""><span data-pex-condition=""><svg xmlns="http://www.w3.org/2000/svg"><title>x</title></svg></span></p>'), ['unlisted-construct']],
    ['text in an SVG title inside a cited paragraph', page('<p data-pex-ref="a.py#L1">a <svg xmlns="http://www.w3.org/2000/svg"><title>x</title></svg></p>'), ['unlisted-construct']],
    ['a title attribute on a statement', page('<p data-pex-kind="inference" title="x">a</p>'), ['unlisted-construct']],
    ['a title attribute on a qualification', page('<p data-pex-framing="">a <span data-pex-condition="" title="x">b</span></p>'), ['unlisted-construct']],
    ['a title attribute inside a cited statement', page('<p data-pex-ref="a.py#L1">a <em title="x">b</em></p>'), ['unlisted-construct']],
    ['a quotation with no reference of its own', page('<p data-pex-ref="a.py#L1">a <q data-pex-quote="">b</q></p>'), ['unlisted-construct']],
    ['an evidence reference on the body', page('<p>x</p>').replace('<body>', '<body data-pex-ref="a.py#L1">'), ['unlisted-construct']],
    ['a quotation on the html element', page('<p>x</p>').replace('<html lang="en">', '<html lang="en" data-pex-quote="">'), ['unlisted-construct']],
    // The #1235 review: a reference on an element in the head (S2), and text or marks inside SVG definitions or a marker (S1).
    ['an evidence reference on the head\'s title', page('<p>x</p>').replace('<title>t</title>', '<title data-pex-ref="a.py#L1">t</title>'), ['unlisted-construct']],
    ['a cited SVG text inside definitions', page('<svg xmlns="http://www.w3.org/2000/svg"><defs><text data-pex-ref="a.py#L1">x</text></defs></svg>'), ['unlisted-construct']],
    ['a cited group inside definitions', page('<svg xmlns="http://www.w3.org/2000/svg"><defs><g data-pex-ref="a.py#L1"><rect></rect></g></defs></svg>'), ['unlisted-construct']],
    ['an unmarked SVG text inside a marker', page('<svg xmlns="http://www.w3.org/2000/svg"><defs><marker><text>x</text></marker></defs></svg>'), ['unlisted-construct']],
    ['an unmarked SVG tspan inside definitions', page('<svg xmlns="http://www.w3.org/2000/svg"><defs><g><tspan>x</tspan></g></defs></svg>'), ['unlisted-construct']],
    ['a mark on the definitions themselves', page('<svg xmlns="http://www.w3.org/2000/svg"><defs data-pex-edge=""></defs></svg>'), ['unlisted-construct']],
    // Words a screen reader announces and a sighted reader does not see there, on or inside a claim (syzygy-x0j4.37).
    ['an aria-label on a statement', page('<p data-pex-kind="inference" aria-label="x">a</p>'), ['unlisted-construct']],
    ['an aria-label inside a cited statement', page('<p data-pex-ref="a.py#L1">a <em aria-label="x">b</em></p>'), ['unlisted-construct']],
    ['an SVG aria-label inside a cited paragraph', page('<p data-pex-ref="a.py#L1">a <svg xmlns="http://www.w3.org/2000/svg" aria-label="x"><text>b</text></svg></p>'), ['unlisted-construct']],
    ['an aria-labelledby on a qualification', page('<p data-pex-framing="" id="h">a <span data-pex-condition="" aria-labelledby="h">b</span></p>'), ['unlisted-construct']],
    ['an aria-describedby inside a figure\'s text equivalent', page('<p id="h">x</p><figure data-pex-figure=""><svg xmlns="http://www.w3.org/2000/svg"><text>a</text></svg><div data-pex-text-equivalent=""><p aria-describedby="h">a</p></div></figure>'), ['unlisted-construct']],
    ['an aria-label on a marked figure', page('<figure data-pex-figure="" aria-label="x"><svg xmlns="http://www.w3.org/2000/svg"><text>a</text></svg><div data-pex-text-equivalent=""><p>a</p></div></figure>'), ['unlisted-construct']],
    ['an SVG aria-label in a cited paragraph inside a figure', page('<figure data-pex-figure=""><p data-pex-ref="a.py#L1">a <svg xmlns="http://www.w3.org/2000/svg" aria-label="x"><text>b</text></svg></p></figure>'), ['unlisted-construct']],
    ['an SVG aria-label on a cited drawing in a figure', page('<figure data-pex-figure=""><svg xmlns="http://www.w3.org/2000/svg" data-pex-ref="a.py#L1" aria-label="x"><text>a</text></svg><div data-pex-text-equivalent=""><p>a</p></div></figure>'), ['unlisted-construct']],
    ['an aria-description anywhere, on no list', page('<p data-pex-framing="" aria-description="x">a</p>'), ['unlisted-construct']],
    ['a page with no head', '<!DOCTYPE html>\n<html><body><p>x</p></body></html>\n', ['unparseable']],
    ['text loose in a table', page('<table><tr><td>a</td></tr>loose</table>'), ['unparseable']],
    ['a link inside a link', page('<a href="a.html"><span><a href="b.html">x</a></span></a>'), ['unparseable']],
    ['a remote paint spelled with references', page('<svg xmlns="http://www.w3.org/2000/svg"><rect fill="url&#40;https://example.invalid/p#a&#41;"></rect></svg>'), ['external-load']],
    ['a remote marker spelled with a CSS escape', page('<svg xmlns="http://www.w3.org/2000/svg"><line marker-end="u\\72l(https://example.invalid/m#a)"></line></svg>'), ['unlisted-construct']],
    ['an SVG presentation value holding a function', page('<svg xmlns="http://www.w3.org/2000/svg"><rect fill="var(--x)"></rect></svg>'), ['unlisted-construct']],
    ['a block inside a paragraph', page('<p>a<div>b</div></p>'), ['unparseable']],
    ['a table inside a paragraph, deeper', page('<p>a <span><table><tr><td>x</td></tr></table></span></p>'), ['unparseable']],
    ['a list item inside a list item', page('<ul><li>a<li>b</li></li></ul>'), ['unparseable']],
    ['a heading inside a heading', page('<h1>a<h2>b</h2></h1>'), ['unparseable']],
    ['a description term outside a description list', page('<div><dt>a</dt></div>'), ['unparseable']],
    ['a tag name that runs on past what the reader read', page('<em_x="1">y</em>'), ['unparseable']],
    ['bytes that are not UTF-8', '\u00ff', ['unparseable']],
  ])('refuses %s', (_name, html, expected) => {
    const bytes = html === '\u00ff' ? Uint8Array.from([0xff, 0xfe]) : encode(html);
    expect(classesOf(judgePage(bytes, list).findings)).toEqual(expected);
  });

  it('admits SVG presentation values of numbers, keywords, hex colours, a local paint and a transform list', () => {
    expect(classes(page('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect fill="url(#a)" stroke="#333" stroke-width="1.5" transform="translate(1 1) rotate(-5)"></rect></svg>'))).toEqual([]);
  });

  it('reads an HTML title as text to its end tag, as a browser does, so a comment opened in it hides nothing', () => {
    expect(classes(page('<p>x</p>', '').replace('<title>t</title>', '<title><!--</title><img src="x" onerror="1">--></title>'))).not.toEqual([]);
    expect(classes(page('<p>x</p>').replace('<title>t</title>', '<title>a <b> c</title>'))).toEqual([]);
  });

  it('refuses what no recipe can admit, even when the recipe lists it', () => {
    const permissive = readConstructList(encode(JSON.stringify({
      ...JSON.parse(new TextDecoder().decode(shipped)) as object,
      html: { globalAttributes: ['lang', 'onclick', 'src', 'style'], elements: { html: [], head: [], meta: ['charset'], title: [], body: [], p: [], script: [], iframe: [], img: ['src'] } },
    }))) as ConstructList;
    const judge = (body: string): string[] => classesOf(judgePage(encode(page(body)), permissive).findings);
    expect(judge('<p onclick="1">x</p>')).toEqual(['event-handler']);
    expect(judge('<script>1</script>')).toEqual(['script']);
    expect(judge('<iframe></iframe>')).toEqual(['active-content']);
    expect(judge('<img src="https://example.invalid/a.png">')).toEqual(['external-load']);
    expect(judge('<img src="a.png">')).toEqual(['unlisted-construct']);
  });
});

describe('character references decode as a browser decodes them', () => {
  // #1203 review N2: HTML's named references are case-sensitive, so `&Colon;` is U+2237 and never a colon; this reader holds a
  // short table, and a name outside it, in any case, is a reference it does not decode.
  it('decodes a named reference only in the case HTML\'s table holds it', () => {
    expect(readAddress('a&Tab;b&NewLine;c')).toBe('abc');
    expect(readAddress('a&tab;b')).toBeUndefined();
    expect(readAddress('a&newline;b')).toBeUndefined();
    expect(decodeReferences('a&colon;b')).toEqual('a:b');
    expect(decodeReferences('a&Colon;b')).toEqual(undefined);
    expect(decodeReferences('a&AMP;b')).toEqual(undefined);
    expect(decodeReferences('a&constructor;b')).toEqual(undefined);
  });

  it('refuses undecodable text before comparing quotations, reasons or conditions (syzygy-x0j4.48)', () => {
    for (const html of [
      page('<p><q data-pex-ref="a.py#L1" data-pex-quote="">&pound;5 &copy;</q></p>'),
      page('<p><span data-pex-reason="">&ensp;</span></p>'),
      page('<p><span data-pex-condition="">&ZeroWidthSpace;&zwj;</span></p>'),
      page('<svg><text>&hellip;</text></svg>'),
      page('').replace('<title>t', '<title>&privateName;'),
      page('') + '&copy',
      page('<p>&#128;</p>'),
      page('<p>&#x9f;</p>'),
    ]) {
      const findings = judgePage(encode(html), list).findings;
      expect(classesOf(findings), html).toEqual(['unparseable']);
      expect(JSON.stringify(findings)).not.toContain('privateName');
    }
    const raw = '<p>🐳 R&D &amp;copy; & &#65; &Tab;x</p>';
    const read = readMarkup(raw);
    if ('fault' in read) throw new Error(read.fault);
    expect(textOf(read.children)).toBe('🐳 R&D &copy; & A x');
    expect(read.children[0]).toMatchObject({ close: { start: raw.indexOf('</p>'), end: raw.length } });
  });

  it('refuses an address whose colon is written &Colon;, which a browser does not read as a colon', () => {
    expect(classes(page('<p><a href="https&Colon;//example.invalid/">x</a></p>'))).toEqual(['unparseable']);
  });
});

describe('refusal classes and details name what a browser would do', () => {
  // #1203 review N3: each case below was refused or admitted for a reason other than the one a browser gives it.
  const sheetFindings = (css: string): string[] => judgeStylesheet(encode(css), list).map((finding) => `${finding.class}: ${finding.detail}`);

  it('classes a quoted address after spaces or a comment by the address it names', () => {
    expect(sheetClasses(`p { background-color: url(${' '.repeat(70)}"https://example.invalid/x"); }`)).toEqual(['external-load']);
    expect(sheetClasses('p { background-color: url(/**/"https://example.invalid/x"); }')).toEqual(['external-load']);
  });

  it('reads xurl() as a function of its own, which loads nothing', () => {
    expect(sheetFindings('p { color: xurl(a); }')).toEqual(['unlisted-construct: an unlisted CSS function']);
  });

  it('reads a number with an exponent as one number, so 1E-2px is not negative and -1E-2px is', () => {
    expect(sheetFindings('p { margin-left: 1E-2px; }')).toEqual([]);
    expect(sheetFindings('p { margin-left: -1E-2px; }')).toEqual(['unlisted-construct: a negative value in margin-left']);
  });

  it('admits a local paint written with a reference or in capitals, as a browser reads it', () => {
    expect(classes(page('<svg xmlns="http://www.w3.org/2000/svg"><rect fill="url(&#35;a)"></rect><rect fill="URL(#a)"></rect></svg>'))).toEqual([]);
  });

  it('admits terms and descriptions grouped in a <div> of a <dl>, and no deeper', () => {
    expect(classes(page('<dl><div><dt>a</dt><dd>b</dd></div></dl>'))).toEqual([]);
    expect(classes(page('<dl><div><div><dt>a</dt></div></div></dl>'))).toEqual(['unparseable']);
  });
});

describe('the cases the M1-C review found no fixture for', () => {
  // #1203 review N1: a reviewer mutant of each rule below survived the M1-C tests (X4, X7, X8, X12, X13; X10 is PEX-REQ-012's).
  const sheetFindings = (css: string): string[] => judgeStylesheet(encode(css), list).map((finding) => `${finding.class}: ${finding.detail}`);

  it('refuses a heading inside a heading through an inline element between them (X4)', () => {
    expect(classes(page('<h1>a <em><h2>b</h2></em></h1>'))).toEqual(['unparseable']);
  });

  it('admits an opaque colour whose alpha follows a slash (X7)', () => {
    expect(sheetFindings('a { color: rgb(0 0 0 / 1); }')).toEqual([]);
  });

  it('refuses calc() in a font size (X8)', () => {
    expect(sheetFindings('p { font-size: calc(1rem + 1px); }')).toEqual(['unlisted-construct: calc() outside a width or height in font-size']);
  });

  it('refuses a tag name run on by a vertical tab or a no-break space, which HTML does not end a name at (X12)', () => {
    // By the run-on rule itself: read as a space, the same bytes would be refused anyway, for an unquoted attribute.
    const runOn = (html: string): string[] => judgePage(encode(html), list).findings.map((finding) => `${finding.class}: ${finding.detail}`);
    expect(runOn(page('<p><em\u000bx>y</em></p>'))).toEqual(['unparseable: a tag name that runs on as a browser reads it']);
    expect(runOn(page('<p><em\u00a0x>y</em></p>'))).toEqual(['unparseable: a tag name that runs on as a browser reads it']);
  });

  it('refuses a zero maximum width (X13)', () => {
    expect(sheetFindings('p { max-width: 0; }')).toEqual(['unlisted-construct: a zero size in max-width']);
  });
});

describe('the value rules judge an SVG attribute as the CSS a browser reads it as', () => {
  // #1203 review S3: SVG presentation attributes bypassed the value rules, so a drawing's text could be hidden by its own
  // attributes. They are judged decoded, by the same rules as a stylesheet's declarations, and a few drawing-only rules beside.
  const svg = (inner: string, attributes = ''): string => page(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 20"${attributes}>${inner}</svg>`);
  const details = (html: string): string[] => judgePage(encode(html), list).findings.map((finding) => `${finding.class}: ${finding.detail}`);

  it.each([
    ['a transparent fill', svg('<text x="1" y="15" fill="transparent">Hidden</text>'), 'unlisted-construct: a transparent colour in fill on <text>'],
    ['a transparent fill spelled with a reference', svg('<text x="1" y="15" fill="&#116;ransparent">Hidden</text>'), 'unlisted-construct: a transparent colour in fill on <text>'],
    ['a tiny SVG font', svg('<text font-size="0.001">Hidden</text>'), 'unlisted-construct: a subpixel size in font-size on <text>'],
    ['a fill with an alpha digit', svg('<text x="1" y="15" fill="#0000">Hidden</text>'), 'unlisted-construct: a colour with an alpha channel in fill on <text>'],
    ['a zero font size', svg('<text x="1" y="15" font-size="0">Hidden</text>'), 'unlisted-construct: a zero size in font-size on <text>'],
    ['a zero scale', svg('<text x="1" y="15" transform="scale(0)">Hidden</text>'), 'unlisted-construct: a zero scale in transform on <text>'],
    ['a matrix with no area', svg('<text x="1" y="15" transform="matrix(1 0 0 0 0 0)">Hidden</text>'), 'unlisted-construct: a matrix that flattens in transform on <text>'],
    ['a skew of a right angle', svg('<text x="1" y="15" transform="skewX(90)">Hidden</text>'), 'unlisted-construct: a skew of a right angle in transform on <text>'],
    ['no fill on text', svg('<text x="1" y="15" fill="none">Hidden</text>'), 'unlisted-construct: no fill on text in fill on <text>'],
    ['no fill on a group that holds text', svg('<g fill="none"><text x="1" y="15">Hidden</text></g>'), 'unlisted-construct: no fill on text in fill on <g>'],
    ['a zero drawing width', svg('<text x="1" y="15">Hidden</text>', ' width="0"'), 'unlisted-construct: a zero size in width on <svg>'],
  ])('refuses %s', (_name, html, expected) => {
    expect(details(html)).toEqual([expected]);
  });

  it('refuses a viewBox of no width, which disables rendering', () => {
    expect(details(page('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 0 20"><text x="1" y="15">Hidden</text></svg>'))).toEqual(['unlisted-construct: a viewBox of no width or height in viewbox on <svg>']);
  });

  it('admits negative geometry, a turned or moved drawing, no fill on a shape, and text in its current colour', () => {
    expect(details(svg('<rect x="-5" y="-5" width="10" height="10" fill="none" stroke="#333"></rect><text x="1" y="15" fill="currentColor" transform="translate(-5 0) rotate(-5) scale(2)">Shown</text>'))).toEqual([]);
  });
});

describe('the value rules close the residuals a stylesheet rule can name', () => {
  // #1203 review S3: the residuals the reviewer found that one value names alone. A colour equal to a background set elsewhere,
  // a tiny but non-zero size and a one-pixel box whose content overflows stay residuals (publication.ts and the evidence record).
  it.each([
    ['a subpixel font', 'p { font-size: 0.001px; }', 'a subpixel size in font-size'],
    ['a subpixel width', 'p { max-width: 0.0001px; }', 'a subpixel size in max-width'],
    ['a zero line height', 'p { line-height: 0; }', 'a zero size in line-height'],
    ['zero grid tracks', 'main { display: grid; grid-template-columns: 0 0; }', 'a zero track in grid-template-columns'],
    ['repeated zero grid tracks', 'main { display: grid; grid-template-columns: repeat(3, 0px); }', 'a zero track in grid-template-columns'],
    ['a background in the text\'s own colour', 'p { background-color: currentcolor; }', 'a background the colour of the text in background-color'],
  ])('refuses %s', (_name, css, expected) => {
    expect(judgeStylesheet(encode(css), list).map((finding) => `${finding.class}: ${finding.detail}`)).toEqual([`unlisted-construct: ${expected}`]);
  });

  it('admits a zero minimum inside minmax(), which is not a zero track', () => {
    expect(sheetClasses('main { display: grid; grid-template-columns: minmax(0, 1fr) 2fr; }')).toEqual([]);
  });
});

describe('the #1205 review: what an authored page or stylesheet may not do to the shell', () => {
  const details = (html: string): string[] => judgePage(encode(html), list).findings.map((finding) => `${finding.class}: ${finding.detail}`);
  const sheetDetails = (css: string): string[] => judgeStylesheet(encode(css), list).map((finding) => `${finding.class}: ${finding.detail}`);

  it('refuses a selector naming a shell mark or a shell id, in any case (B1)', () => {
    expect(sheetDetails('main p [data-pex-shell="failed-check"] { color: #112233; }')).toEqual(['reserved-for-shell: a selector naming the shell\'s attribute [data-pex-shell]']);
    expect(sheetDetails('[DATA-PEX-CHECK] { color: #112233; }')).toEqual(['reserved-for-shell: a selector naming the shell\'s attribute [data-pex-check]']);
    expect(sheetDetails('#pex-check-1 { color: #112233; }')).toEqual(["reserved-for-shell: a selector naming an id with the shell's prefix pex-"]);
    expect(sheetDetails('[id="PEX-check-1"] { color: #112233; }')).toEqual(['reserved-for-shell: a selector naming the shell\'s attribute [id]']);
    expect(sheetDetails('span { color: #112233; } #mine { color: #333333; }')).toEqual([]);
  });

  it('admits the shell\'s own stylesheet, whose pins on its marks are the only !important a stylesheet may carry (B1)', () => {
    expect(judgeStylesheet(encode(SHELL_CSS), list, 'shell')).toEqual([]);
    expect(SHELL_CSS).toContain('[data-pex-shell], [data-pex-shell] * { color: #1b1b1b !important; background-color: #ffffff !important;');
    expect(sheetDetails('span { color: #1b1b1b !important; }')).toEqual(['unlisted-construct: !important on color']);
  });

  it('refuses a block, or a mark, inside a link, and a mark on a link (B2)', () => {
    expect(details(page('<main><a href="b.html"><p data-pex-kind="declares">x</p></a></main>'))).toEqual([
      'unlisted-construct: <p> inside a link, where the shell could not mark it',
      'unlisted-construct: the mark data-pex-kind on or inside a link, where the shell could not place its marks',
    ]);
    expect(details(page('<main><p data-pex-framing=""><a href="b.html"><span data-pex-ref="a.py#L1">x</span></a></p></main>'))).toEqual([
      'unlisted-construct: the mark data-pex-ref on or inside a link, where the shell could not place its marks',
    ]);
    expect(details(page('<main><a href="b.html" data-pex-kind="declares">x</a></main>'))).toEqual([
      'unlisted-construct: the mark data-pex-kind on or inside a link, where the shell could not place its marks',
    ]);
    expect(details(page('<main><p data-pex-framing="">See <a href="b.html"><em>b</em></a>.</p></main>'))).toEqual([]);
  });

  it('refuses a character reference in an id or a mark the shell reads as written (B3)', () => {
    expect(details(page('<main><p data-pex-framing="" id="pex&#45;check-1">x</p></main>'))).toEqual(['unparseable: a character reference in id on <p>, which the shell reads as written']);
    expect(details(page('<main><p data-pex-kind="decl&#97;res" data-pex-ref="a.py#L1">x</p></main>'))).toEqual(['unparseable: a character reference in data-pex-kind on <p>, which the shell reads as written']);
  });

  it('refuses one id on two elements (N3)', () => {
    expect(details(page('<main><p data-pex-framing="" id="a">x</p><p data-pex-framing="" id="a">y</p></main>'))).toEqual(['unparseable: a duplicate id attribute on <p>']);
  });

  it('refuses a mark on an element that holds no text (N2)', () => {
    expect(details(page('<main><hr data-pex-kind="declares"><p data-pex-framing="">after</p></main>'))).toEqual(['unlisted-construct: the mark data-pex-kind on <hr>, an element that holds no text']);
  });

  it('refuses authored text that reads as the shell\'s, across an element boundary too (N1)', () => {
    expect(details(page('<main><p data-pex-framing="">Check failed: nothing.</p></main>'))).toEqual(['reserved-for-shell: text that reads as the shell\'s: "Check failed:"']);
    expect(details(page('<main><p data-pex-framing="">This account was <em>composed by a model session</em>: mine.</p></main>'))).toEqual(['reserved-for-shell: text that reads as the shell\'s: "This account was composed by a model session"']);
    expect(details(page('<main><p data-pex-framing="">[the author&#39;s inference] x</p></main>'))).toEqual(['reserved-for-shell: text that reads as the shell\'s: "[the author\'s inference]"']);
    expect(details(page('<main><p data-pex-framing="">A check failed once; it is Unknown why.</p></main>'))).toEqual([]);
  });

  it('reads the shell\'s words case folded, across a line break, a hyphen and spaces beside a colon or bracket (#1205 recheck N1, V6)', () => {
    const reads = (text: string): string[] => details(page(`<main><p data-pex-framing="">${text}</p></main>`));
    expect(reads('Check\nfailed: nothing.')).toEqual(['reserved-for-shell: text that reads as the shell\'s: "Check failed:"']);
    expect(reads('check  failed : nothing.')).toEqual(['reserved-for-shell: text that reads as the shell\'s: "Check failed:"']);
    expect(reads('This account was composed by a model-session.')).toEqual(['reserved-for-shell: text that reads as the shell\'s: "This account was composed by a model session"']);
    expect(reads('See [evidence : a.py, line 1].')).toEqual(['reserved-for-shell: text that reads as the shell\'s: "[evidence:"']);
    expect(reads('[UNKNOWN] owner')).toEqual(['reserved-for-shell: text that reads as the shell\'s: "[Unknown]"']);
    expect(reads('The evidence: a.py, line 1.')).toEqual([]);
  });

  it('catches matching colours on a simple ancestor and its text without banning unrelated palette reuse', () => {
    const background = 'figure { background-color: #eee; }';
    expect(sheetClasses(background + 'figure p { color: rgb(238,238,238); }')).toEqual(['unlisted-construct']);
    expect(sheetClasses('figure>p { color: #eee; }' + background)).toEqual(['unlisted-construct']);
    expect(sheetClasses(background + 'figure { color: #eee; }')).toEqual(['unlisted-construct']);
    expect(sheetClasses(background + 'figure p { background-color: #111; } figure p { color: #eee; }')).toEqual([]);
    expect(sheetClasses(background + 'figure p { color: #eee; } figure p { background-color: #111; }')).toEqual([]);
    expect(sheetClasses(background + 'aside p { color: #eee; }')).toEqual([]);
    expect(sheetClasses(background + 'figure p { color: #eee; background-color: #111; }')).toEqual([]);
  });

  it('refuses a rule whose text colour equals its own background, however each is spelled (S3)', () => {
    expect(sheetDetails('p { color: white; background-color: #fff; }')).toEqual(['unlisted-construct: a text colour equal to its background in one rule']);
    expect(sheetDetails('p { color: #000000; background-color: rgb(0, 0, 0); }')).toEqual(['unlisted-construct: a text colour equal to its background in one rule']);
    for (const pair of [
      'color: rgb(100%,100%,100%); background-color: #fff',
      'color: red; background-color: hsl(0,100%,50%)',
      'color: rebeccapurple; background-color: #663399',
      'color: papayawhip; background-color: #ffefd5',
      'color: #ff0; background-color: hsl(60deg 100% 50%)',
      'color: #0f0; background-color: hsl(120deg 100% 50%)',
      'color: #0ff; background-color: hsl(180deg 100% 50%)',
      'color: #00f; background-color: hsl(240deg 100% 50%)',
      'color: #f0f; background-color: hsl(300deg 100% 50%)',
      'color: #fff; background-color: rgb(300,300,300)',
    ]) expect(sheetClasses(`p { ${pair}; }`), pair).toEqual(['unlisted-construct']);
    expect(sheetClasses('p { color: rebeccapurple; background-color: hsl(0,0%,100%); }')).toEqual([]);
    expect(sheetClasses('p { color: rgb(10%,20%,30%); background-color: #fff; }')).toEqual([]);
    expect(sheetClasses('p { color: #ffffff; } main { background-color: #ffffff; }')).toEqual(['unlisted-construct']);
    expect(sheetClasses('p { color: white; }')).toEqual(['unlisted-construct']);
    expect(sheetClasses('p { color: white; background-color: #123; font-size: 0.875rem; width: calc(100% - 0.5px); }')).toEqual([]);
    expect(sheetDetails('p { color: #1b1b1b; background-color: #ffffff; }')).toEqual([]);
  });

  it('admits a text decoration only as a line under or over the text, with its style (#1205 recheck B1a)', () => {
    const decoration = 'unlisted-construct: a decoration other than a line under or over the text in text-decoration';
    expect(sheetDetails('body { text-decoration: line-through #ffffff 60px; }')).toEqual([decoration]);
    expect(sheetDetails('body { text-decoration: line-through; }')).toEqual([decoration]);
    expect(sheetDetails('body { text-decoration: underline #1b1b1b; }')).toEqual([decoration]);
    expect(sheetDetails('body { text-decoration: underline 9px; }')).toEqual([decoration]);
    expect(sheetDetails('body { text-decoration: underline overline wavy; }')).toEqual([]);
    expect(sheetDetails('a { text-decoration: none; }')).toEqual([]);
  });

  it('admits alignment only at the start, or safe, and vertical-align only by keyword (#1205 second recheck)', () => {
    const alignment = (property: string): string => `unlisted-construct: an alignment that can put overflow before the page's start in ${property}`;
    expect(sheetDetails('div { display: flex; justify-content: flex-end; } p.c { white-space: nowrap; }')).toEqual([alignment('justify-content')]);
    expect(sheetDetails('div { display: grid; justify-content: end; } p.c { width: 5000px; }')).toEqual([alignment('justify-content')]);
    expect(sheetDetails('div { display: grid; justify-content: center; }')).toEqual([alignment('justify-content')]);
    expect(sheetDetails('div { display: flex; height: 1px; align-items: center; } p.c { width: 1px; }')).toEqual([alignment('align-items')]);
    expect(sheetDetails('div { justify-content: space-around; align-items: unsafe center; }')).toEqual([alignment('justify-content'), alignment('align-items')]);
    expect(sheetDetails('p.c { display: inline; vertical-align: 9000px; }')).toEqual(['unlisted-construct: a raise or drop by a length in vertical-align']);
    expect(sheetDetails('em { vertical-align: 50%; }')).toEqual(['unlisted-construct: a raise or drop by a length in vertical-align']);
    expect(sheetDetails('div { display: flex; justify-content: safe center; align-items: stretch; } em { vertical-align: super; }')).toEqual([]);
    expect(sheetDetails('div { display: grid; justify-content: start; align-items: normal; }')).toEqual([]);
  });

  it('refuses an authored position or z-index, which the shell keeps to raise its marks (#1205 recheck B1b)', () => {
    expect(sheetDetails('p { position: relative; z-index: 9; }')).toEqual([
      'reserved-for-shell: the shell\'s property position',
      'reserved-for-shell: the shell\'s property z-index',
    ]);
  });

  it('refuses a skew of a right angle in either direction (E12)', () => {
    expect(details(page('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 20"><text x="1" y="15" transform="skewX(-90)">a</text><text x="1" y="15" transform="skewY(270)">b</text></svg>'))).toEqual([
      'unlisted-construct: a skew of a right angle in transform on <text>',
      'unlisted-construct: a skew of a right angle in transform on <text>',
    ]);
  });
});

describe('stylesheets are judged by the same list', () => {
  it('admits an opaque colour function and a string of plain words', () => {
    expect(sheetClasses('p { color: rgba(0, 0, 0, 1); background-color: hsl(0, 0%, 90%); font-family: "Iowan Old Style", serif; }')).toEqual([]);
  });

  it('admits a plain stylesheet', () => {
    expect(sheetClasses('/* c */ main p.note > em, h1:first-child { color: #333; margin: 0 auto; display: block; width: calc(100% - 2rem); }')).toEqual([]);
  });

  it.each([
    ['a remote import', '@import "https://example.invalid/a.css";', ['external-load']],
    ['a remote url()', 'p { background-color: url(//example.invalid/x); }', ['external-load']],
    ['a local url()', 'p { background-color: url(x.png); }', ['unlisted-construct']],
    ['an expression()', 'p { width: expression(1); }', ['script']],
    ['an at-rule', '@media print { p { color: red; } }', ['unlisted-construct']],
    ['an unlisted property', 'p { float: left; }', ['unlisted-construct']],
    ['a value outside its list', 'p { display: none; }', ['unlisted-construct']],
    ['a pseudo-element', 'p::before { color: red; }', ['unlisted-construct']],
    ['a forged scroll region', 'div { overflow-x: auto; }', ['reserved-for-shell']],
    ['a clipped region', 'table { overflow-x: hidden; }', ['reserved-for-shell']],
    ['the shell\'s focus rule', 'a:focus-visible { outline: none; }', ['reserved-for-shell']],
    ['the shell\'s focus band', 'a { box-shadow: 0 0 0 2px #b3261e; }', ['reserved-for-shell']],
    ['!important', 'p { color: red !important; }', ['unlisted-construct']],
    ['an escape', 'p { color: \\72 ed; }', ['unparseable']],
    ['a load hidden behind a comment opened in a string', 'p{font-family:"/*"}p{background-color:url(https://example.invalid/x)}p{font-family:"*/"}', ['unparseable']],
    ['a string holding an address outside url()', 'p { font-family: "https://example.invalid/x"; }', ['unparseable']],
    ['an unquoted url() holding a comment opener', 'p { background-color: url(https://example.invalid/*); } /* */', ['external-load']],
    ['a transparent colour', 'a { color: transparent; }', ['unlisted-construct']],
    ['a colour function that is not opaque', 'a { color: rgba(0, 0, 0, 0.5); }', ['unlisted-construct']],
    ['a colour with a slash alpha', 'a { color: rgb(0 0 0 / 0); }', ['unlisted-construct']],
    ['a hex colour with an alpha pair', 'a { color: #00000000; }', ['unlisted-construct']],
    ['a short hex colour with an alpha digit', 'a { color: #0000; }', ['unlisted-construct']],
    ['a zero font size', 'a { font-size: 0; }', ['unlisted-construct']],
    ['a zero width', 'a { display: inline-block; width: 0px; }', ['unlisted-construct']],
    ['a negative margin', 'a { margin-left: -999px; }', ['unlisted-construct']],
    ['a reversed direction', 'nav { display: flex; flex-direction: row-reverse; }', ['unlisted-construct']],
    ['calc() outside a width or height', 'a { margin: calc(0px - 9px); }', ['unlisted-construct']],
  ])('refuses %s', (_name, css, expected) => {
    expect(sheetClasses(css)).toEqual(expected);
  });
});

describe('the reader keeps offsets into the authored text', () => {
  it('reads a page with inline SVG into elements whose tags sit where the text has them', () => {
    const text = page('<figure data-pex-figure=""><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><text x="1" y="1">A</text></svg></figure>');
    const read = readMarkup(text);
    expect('fault' in read).toBe(false);
    const svgAt = text.indexOf('<svg');
    const svg = JSON.stringify(read).includes(`"start":${svgAt}`);
    expect(svg).toBe(true);
  });
});

describe('publication', () => {
  const figurePage = page([
    '<main>',
    '<section data-pex-opening=""><p>What it is for.</p></section>',
    '<figure data-pex-figure="">',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 20"><text x="1" y="10" data-pex-ref="src/a.py#L1-L2">Read</text><text x="50" y="10">Write</text></svg>',
    '<figcaption>Read, then write</figcaption>',
    '<div data-pex-text-equivalent=""><p>First Read, then Write.</p></div>',
    '</figure>',
    '<figure data-pex-figure=""><svg xmlns="http://www.w3.org/2000/svg"><text>Lonely</text></svg><figcaption>No equivalent</figcaption></figure>',
    '<p data-pex-ref="src/b.py#L3">A statement.</p>',
    '</main>',
  ].join('\n'), '<link rel="stylesheet" href="style.css">\n<link rel="stylesheet" href="missing.css">\n');
  const authored: AuthoredFile[] = [
    { path: 'a.html', bytes: encode(figurePage) },
    { path: 'style.css', bytes: encode('p { color: #222; }\n') },
    { path: 'bad.html', bytes: encode(page('<script>1</script>')) },
    { path: 'notes.txt', bytes: encode('x') },
  ];
  const result = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c0ffee', recipeIdentity: 'r', constructs: list, authored });

  it('honors a legacy recipe that lacks local scrolling without refusing its content', () => {
    const legacy = JSON.parse(shipped.toString('utf8'));
    legacy.shellOnly.html.attributes = legacy.shellOnly.html.attributes.filter((name: string) => name !== 'tabindex');
    delete legacy.shellOnly.css.properties['overflow-x'];
    delete legacy.shellOnly.css.properties.all;
    const constructs = readConstructList(encode(JSON.stringify(legacy))) as ConstructList;
    const old = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c0ffee', recipeIdentity: 'old', constructs, authored });
    expect(old.files['shell.css']).toBe(SHELL_CSS);
    expect(old.files['pages/a.html']).toContain('<svg');
    expect(old.files['pages/a.html']).not.toContain('tabindex');
    expect(result.files['pages/a.html']).toContain('data-pex="scroll" tabindex="0"');
    expect(judgeStylesheet(encode(result.files['shell.css']!), list, 'shell')).toEqual([]);
  });

  it('keeps every authored byte of an admitted page, in order, around the shell\'s marks', () => {
    const published = result.files['pages/a.html']!;
    let at = 0;
    for (const char of figurePage) {
      at = published.indexOf(char, at);
      expect(at).toBeGreaterThanOrEqual(0);
      at += 1;
    }
    const read = readMarkup(published);
    if ('fault' in read) throw new Error(read.fault);
    const cuts: { start: number; end: number }[] = [];
    for (const element of elementsOf(read.children)) {
      if (element.attributes.some((attribute) => attribute.name === 'data-pex-shell')) {
        cuts.push({ start: element.open.start, end: (element.close ?? element.open).end });
      } else if (element.attributes.some((attribute) => attribute.name === 'data-pex' && attribute.value === 'scroll')) {
        cuts.push(element.open, element.close!);
      }
    }
    cuts.sort((a, b) => a.start - b.start);
    let shellless = '';
    let from = 0;
    for (const { start, end } of cuts) {
      if (start < from) continue;
      shellless += published.slice(from, start);
      from = end;
    }
    expect(shellless + published.slice(from)).toBe(figurePage);
  });

  it('links each evidence entry back to where its citing statement begins, never to the top of the page (x0j4.24)', () => {
    const evidence = result.files['evidence.html']!;
    const citedBy = [...evidence.matchAll(/<li id="(pex-ref-\d+)">[^\n]*?cited by <a href="([^"]*)">/gu)].map((match) => [match[1], match[2]]);
    expect(citedBy).toEqual([['pex-ref-1', 'pages/a.html#pex-figure-1'], ['pex-ref-2', 'pages/a.html#pex-cite-1']]);
    // A figure's reference goes back to the figure's anchor; a statement's to an anchor at the statement's start, which adds no text.
    expect(result.files['pages/a.html']).toContain('<figure data-pex-figure=""><span data-pex-shell="anchor" id="pex-figure-1"></span>');
    expect(result.files['pages/a.html']).toContain('<p data-pex-ref="src/b.py#L3"><span data-pex-shell="anchor" id="pex-cite-1"></span>A statement.');
    // The link check passes the new links: each target exists in the site.
    expect(result.checks.filter((check) => check.check === 'link' && check.subject.startsWith('evidence.html')).map((check) => [check.subject, check.result, check.detail])).toEqual([
      ['evidence.html: disclosure.html', 'passed', 'the link reaches disclosure.html'],
      ['evidence.html: pages/a.html#pex-figure-1', 'passed', 'the link reaches the element pex-figure-1 of pages/a.html'],
      ['evidence.html: pages/a.html#pex-cite-1', 'passed', 'the link reaches the element pex-cite-1 of pages/a.html'],
      ['evidence.html: index.html', 'passed', 'the link reaches index.html'],
    ]);
    // The evidence page's one way back to the contents.
    expect(evidence).toContain('<p><a href="index.html">Contents of this explanation</a></p>\n</main>');
  });

  it('refuses the script page with a notice in its place, and names the file it does not publish at all', () => {
    expect(result.refused.map((file) => [file.path, file.classes, file.notice])).toEqual([
      ['bad.html', ['script'], 'pages/bad.html'],
      ['notes.txt', ['unlisted-file'], null],
    ]);
    expect(result.files['pages/bad.html']).toContain('This page was refused at publication');
    expect(result.files['pages/bad.html']).not.toContain('<script');
    expect(Object.keys(result.files).sort()).toEqual(['evidence.html', 'index.html', 'pages/a.html', 'pages/bad.html', 'pages/style.css', 'shell.css']);
  });

  it('checks each figure\'s text equivalent and each published page\'s loads, and records each failure as a trust failure', () => {
    // The checks of PEX-REQ-012 and 013; those of the evidence, link and kind checks are the conformance tests' (syzygy-x0j4.4.4).
    expect(result.checks.filter((check) => check.check === 'text-equivalent' || check.check === 'offline')).toEqual([
      { check: 'text-equivalent', subject: 'pages/a.html#pex-figure-1', result: 'passed', detail: 'the text equivalent names all 2 labels of the drawing' },
      { check: 'text-equivalent', subject: 'pages/a.html#pex-figure-2', result: 'failed', detail: 'the figure has no text equivalent' },
      { check: 'offline', subject: 'evidence.html', result: 'passed', detail: 'every resource the page loads is a file of the site' },
      { check: 'offline', subject: 'index.html', result: 'passed', detail: 'every resource the page loads is a file of the site' },
      { check: 'offline', subject: 'pages/a.html', result: 'failed', detail: 'the page loads pages/missing.css, which the site does not hold' },
      { check: 'offline', subject: 'pages/bad.html', result: 'passed', detail: 'every resource the page loads is a file of the site' },
    ]);
    expect(result.trustFailures.filter((failure) => ['refused-page', 'text-equivalent', 'offline-or-keyboard'].includes(failure.class))
      .map((failure) => [failure.class, failure.subject])).toEqual([
      ['refused-page', 'pages/bad.html'],
      ['text-equivalent', 'pages/a.html#pex-figure-2'],
      ['offline-or-keyboard', 'pages/a.html'],
    ]);
  });

  it('keeps every file it publishes on the recipe\'s list, the shell\'s included', () => {
    expect(result.checks.filter((check) => check.check === 'shell-constructs').map((check) => [check.subject, check.result])).toEqual([
      ['evidence.html', 'passed'], ['index.html', 'passed'], ['pages/a.html', 'passed'], ['pages/bad.html', 'passed'], ['pages/style.css', 'passed'],
      ['shell.css', 'passed'],
    ]);
  });

  it('lists the route\'s stops in the contents, and finds each stop\'s target', () => {
    expect(result.route.map((stop) => [stop.kind, stop.href])).toEqual([
      ['opening', 'pages/a.html#pex-opening-1'],
      ['text-equivalent', 'pages/a.html#pex-text-1'],
      ['figure', 'pages/a.html#pex-figure-2'],
      ['evidence', 'evidence.html#pex-ref-1'],
    ]);
    expect(result.checks.filter((check) => check.check === 'keyboard').map((check) => check.result)).toEqual(['passed', 'passed', 'passed', 'passed']);
    expect(result.evidenceReferences).toEqual([
      { id: 'pex-ref-1', page: 'pages/a.html', reference: 'src/a.py#L1-L2', result: 'fails', reason: 'path-absent' },
      { id: 'pex-ref-2', page: 'pages/a.html', reference: 'src/b.py#L3', result: 'fails', reason: 'path-absent' },
    ]);
  });

  it('marks a figure\'s missing labels at the figure, and records a drawing with no text label as a check not run', () => {
    const missing = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: [{ path: 'm.html', bytes: encode(page([
      '<figure data-pex-figure=""><svg xmlns="http://www.w3.org/2000/svg"><text>Alpha</text><text>Beta</text></svg><div data-pex-text-equivalent=""><p>Alpha only.</p></div></figure>',
      '<figure data-pex-figure=""><svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"></rect></svg><div data-pex-text-equivalent=""><p>A square.</p></div></figure>',
    ].join('\n'))) }] });
    expect(missing.checks.filter((check) => check.check === 'text-equivalent')).toEqual([
      { check: 'text-equivalent', subject: 'pages/m.html#pex-figure-1', result: 'failed', detail: 'the text equivalent does not name "Beta"' },
      { check: 'text-equivalent', subject: 'pages/m.html#pex-figure-2', result: 'not-run', detail: 'label check not run: the drawing has no label a parser reads as text' },
    ]);
    expect(missing.files['pages/m.html']).toContain('<p data-pex-shell="failed-check" data-pex-check="text-equivalent">Check failed: the text equivalent does not name &quot;Beta&quot;, which the figure shows.</p></figure>');
  });

  it('gives two candidates that differ in one authored byte, the commit or the recipe different identities', () => {
    const one = [{ path: 'a.html', bytes: encode('a') }];
    const base = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: one }).candidate;
    expect(publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: [{ path: 'a.html', bytes: encode('b') }] }).candidate).not.toBe(base);
    expect(publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'd', recipeIdentity: 'r', constructs: list, authored: one }).candidate).not.toBe(base);
    expect(publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 's', constructs: list, authored: one }).candidate).not.toBe(base);
    expect(publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: one }).candidate).toBe(base);
  });

  it('gives two candidates that differ in their withheld items different identities, independent of item or detector order', () => {
    const marker = '[withheld: this content matched the secret-detection policy]';
    const one = [{ path: 'a.html', bytes: encode('a') }];
    const markerFile = [{ path: 'a.html', bytes: encode(marker) }];
    const clean = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: one }).candidate;
    expect(publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: one, withheld: [] }).candidate).toBe(clean);
    const nameItem = { item: 'name' as const, file: marker, class: 'excluded-artifact' as const, sha256: 'a'.repeat(64), detectors: ['d2', 'd1'] };
    const nameReordered = { ...nameItem, detectors: ['d1', 'd2'] };
    const withName = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: one, withheld: [nameItem] }).candidate;
    expect(withName).not.toBe(clean);
    expect(publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: one, withheld: [nameReordered] }).candidate).toBe(withName);
    const bodyA = { item: 'body' as const, file: 'a.html', class: 'excluded-artifact' as const, sha256: '1'.repeat(64), detectors: ['d1'] };
    const bodyB = { ...bodyA, sha256: '2'.repeat(64) };
    const bodyUnread = { item: 'body' as const, file: 'a.html', class: 'unclassifiable-excluded' as const, sha256: { unknown: 'not-a-regular-file' }, detectors: [], unread: 'not-a-regular-file' as const };
    const bodyPastLimit = { ...bodyUnread, sha256: { unknown: 'past-the-byte-limit' }, unread: 'past-the-byte-limit' as const };
    const idBodyA = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: markerFile, withheld: [bodyA] }).candidate;
    const idBodyB = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: markerFile, withheld: [bodyB] }).candidate;
    const idUnread = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: markerFile, withheld: [bodyUnread] }).candidate;
    const idPastLimit = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: markerFile, withheld: [bodyPastLimit] }).candidate;
    expect(idBodyA).not.toBe(idBodyB);
    expect(idBodyA).not.toBe(idUnread);
    expect(idUnread).not.toBe(idPastLimit);
    // Order of withheld items does not change the digest.
    const bothAB = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: markerFile, withheld: [nameItem, bodyA] }).candidate;
    const bothBA = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: markerFile, withheld: [bodyA, nameItem] }).candidate;
    expect(bothAB).toBe(bothBA);
    expect(bothAB).not.toBe(idBodyA);
  });
});

describe('the contents route in reading order (x0j4.24)', () => {
  it('lists the opening, then the journey on its own page, then the evidence routes, never evidence between them', () => {
    const opening = page('<main><section data-pex-opening=""><p data-pex-ref="src/a.py#L1">One.</p><p data-pex-ref="src/a.py#L2">Two.</p></section></main>');
    const journey = page('<main><section data-pex-journey=""><p data-pex-ref="src/a.py#L3">Three.</p></section></main>');
    const site = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: [
      { path: 'index.html', bytes: encode(opening) }, { path: 'journey.html', bytes: encode(journey) },
    ] });
    expect(site.route.map((stop) => [stop.kind, stop.href])).toEqual([
      ['opening', 'pages/index.html#pex-opening-1'],
      ['journey', 'pages/journey.html#pex-journey-1'],
      ['evidence', 'evidence.html#pex-ref-1'],
      ['evidence', 'evidence.html#pex-ref-2'],
      ['evidence', 'evidence.html#pex-ref-3'],
    ]);
    expect(site.files['index.html']).toContain([
      '<li><a href="pages/index.html#pex-opening-1">Opening (index.html)</a></li>',
      '<li><a href="pages/journey.html#pex-journey-1">Journey (journey.html)</a></li>',
    ].join('\n'));
  });
});

describe('the site-wide checks', () => {
  const shell = (body: string): string => `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>t</title>\n<link rel="stylesheet" href="shell.css">\n</head>\n<body>\n${body}\n</body>\n</html>\n`;

  it('records a stop whose target the site lacks as a failed keyboard check and a trust failure', () => {
    const site = checkSite(
      { 'index.html': shell('<p><a href="pages/a.html#pex-text-1">x</a></p>'), 'shell.css': 'a { color: #000; }\n', 'pages/a.html': shell('<p id="other">x</p>').replace('href="shell.css"', 'href="../shell.css"') },
      [{ kind: 'text-equivalent', href: 'pages/a.html#pex-text-1', label: 'x' }, { kind: 'evidence', href: 'evidence.html#pex-ref-1', label: 'y' }],
      list,
    );
    expect(site.checks.filter((check) => check.check === 'keyboard').map((check) => [check.subject, check.result])).toEqual([
      ['pages/a.html#pex-text-1', 'failed'], ['evidence.html#pex-ref-1', 'failed'],
    ]);
    expect(site.trustFailures).toEqual([
      { class: 'offline-or-keyboard', foundBy: 'check:keyboard', subject: 'pages/a.html#pex-text-1', detail: 'the stop\'s target does not exist in the site' },
      { class: 'offline-or-keyboard', foundBy: 'check:keyboard', subject: 'evidence.html#pex-ref-1', detail: 'the stop\'s target does not exist in the site' },
    ]);
  });

  it('still checks loads and stops when the recipe states no list, and judges no file against a list it lacks', () => {
    const site = checkSite({ 'index.html': shell('<p>x</p>').replace('shell.css', 'gone.css') }, [], undefined);
    expect(site.checks).toEqual([
      { check: 'offline', subject: 'index.html', result: 'failed', detail: 'the page loads gone.css, which the site does not hold' },
    ]);
  });

  it('says a stylesheet the screening withheld was withheld, and only that one, where a page loads it (x0j4.16)', () => {
    const page = shell('<p>x</p>').replace('<link rel="stylesheet" href="shell.css">', '<link rel="stylesheet" href="kept.css">\n<link rel="stylesheet" href="screened.css">\n<link rel="stylesheet" href="gone.css">');
    const site = checkSite({ 'index.html': page, 'kept.css': 'a { color: #000; }\n' }, [], undefined, new Set(['screened.css']));
    expect(site.checks).toEqual([
      { check: 'offline', subject: 'index.html', result: 'failed', detail: 'the page loads screened.css (withheld by secret screening before publication), gone.css, which the site does not hold' },
    ]);
  });
});

describe('the publication checks the 2026-12-08 audit found escaping (syzygy-x0j4.17, syzygy-x0j4.18)', () => {
  const one = (body: string, path = 'a.html') => publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: [{ path, bytes: encode(page(body)) }] });
  const textEquivalent = (published: ReturnType<typeof publish>) => published.checks.filter((check) => check.check === 'text-equivalent').map((check) => [check.subject, check.result, check.detail]);

  it('fails the text-equivalent check of a drawing outside a marked figure, at the drawing, as a route stop and a trust failure (x0j4.17 item 1)', () => {
    const published = one([
      '<p data-pex-framing="">The flow: <svg xmlns="http://www.w3.org/2000/svg"><text>Send</text></svg> as drawn.</p>',
      '<figure data-pex-framing=""><svg xmlns="http://www.w3.org/2000/svg"><text>Done</text></svg><figcaption>Unmarked</figcaption></figure>',
    ].join('\n'));
    const detail = 'the drawing stands outside a figure marked data-pex-figure, so it has no text equivalent';
    expect(textEquivalent(published)).toEqual([['pages/a.html#pex-check-1', 'failed', detail], ['pages/a.html#pex-check-2', 'failed', detail]]);
    expect(published.trustFailures.filter((failure) => failure.class === 'text-equivalent').map((failure) => failure.subject)).toEqual(['pages/a.html#pex-check-1', 'pages/a.html#pex-check-2']);
    expect(published.route.map((stop) => [stop.kind, stop.href, stop.label])).toEqual([
      ['figure', 'pages/a.html#pex-drawing-1', 'Drawing 1 of a.html, outside a marked figure (no text equivalent: check failed)'],
      ['figure', 'pages/a.html#pex-drawing-2', 'Drawing 2 of a.html, outside a marked figure (no text equivalent: check failed)'],
    ]);
    expect(published.files['pages/a.html']).toContain('<p data-pex-framing="">The flow: <span data-pex-shell="anchor" id="pex-drawing-1"></span><svg xmlns="http://www.w3.org/2000/svg"><text>Send</text></svg><span data-pex-shell="failed-check" data-pex-check="text-equivalent" id="pex-check-1"> Check failed: the drawing stands outside a figure marked data-pex-figure, so it has no text equivalent.</span><span data-pex-shell="what-a-check-shows"> What a check shows: a resolving reference shows only that the cited text exists at the pinned commit, not that a statement is right.</span> as drawn.</p>');
  });

  it('puts the evidence route of a drawing outside a marked figure on the route after the drawing\'s stop (x0j4.17 item 1)', () => {
    const published = one('<p data-pex-framing="">See <svg xmlns="http://www.w3.org/2000/svg"><text data-pex-ref="src/a.py#L1">Send</text></svg>.</p>');
    expect(published.route.map((stop) => [stop.kind, stop.href])).toEqual([['figure', 'pages/a.html#pex-drawing-1'], ['evidence', 'evidence.html#pex-ref-1']]);
  });

  it('puts the route stop of a drawing outside a marked figure before the drawing, its failed marks after it (syzygy-x0j4.38)', () => {
    // A view scrolled to the stop has the drawing below it in view; the failed checks' marks, which the run record names as
    // subjects, stay after the drawing, the stray edge's among them.
    const published = one('<p data-pex-framing="">See <svg xmlns="http://www.w3.org/2000/svg"><line data-pex-edge="" data-pex-ref="src/a.py#L1"/><text>Send</text></svg>.</p>');
    const text = published.files['pages/a.html']!;
    const stop = published.route.find((one) => one.kind === 'figure')!;
    expect(stop.href).toBe('pages/a.html#pex-drawing-1');
    const at = (id: string) => text.indexOf(`id="${id}"`);
    const drawing = text.indexOf('<svg');
    expect([at('pex-drawing-1') >= 0, at('pex-drawing-1') < drawing]).toEqual([true, true]);
    expect([at('pex-check-1') > drawing, at('pex-check-2') > drawing]).toEqual([true, true]);
    expect(published.checks.filter((check) => check.result === 'failed' && check.subject.startsWith('pages/')).map((check) => [check.check, check.subject])).toEqual([
      ['text-equivalent', 'pages/a.html#pex-check-1'],
      ['reference', 'pages/a.html#pex-check-2'],
    ]);
  });

  it('reads every drawing of a figure for its labels, not its first alone (x0j4.17 item 2)', () => {
    const two = '<svg xmlns="http://www.w3.org/2000/svg"><text>Alpha</text></svg><svg xmlns="http://www.w3.org/2000/svg"><text>Beta</text></svg>';
    expect(textEquivalent(one(`<figure data-pex-figure="">${two}<div data-pex-text-equivalent=""><p>Alpha only.</p></div></figure>`))).toEqual([
      ['pages/a.html#pex-figure-1', 'failed', 'the text equivalent does not name "Beta"'],
    ]);
    expect(textEquivalent(one(`<figure data-pex-figure="">${two}<div data-pex-text-equivalent=""><p>Alpha, then Beta.</p></div></figure>`))).toEqual([
      ['pages/a.html#pex-figure-1', 'passed', 'the text equivalent names all 2 labels of its 2 drawings'],
    ]);
    expect(textEquivalent(one('<figure data-pex-figure=""><svg xmlns="http://www.w3.org/2000/svg"></svg><svg xmlns="http://www.w3.org/2000/svg"></svg><div data-pex-text-equivalent=""><p>Two shapes.</p></div></figure>'))).toEqual([
      ['pages/a.html#pex-figure-1', 'not-run', 'label check not run: no drawing of the figure has a label a parser reads as text'],
    ]);
  });

  it('requires equivalent text independent of the drawing, even without readable labels (x0j4.47)', () => {
    const svg = '<svg><text>Gamma</text> <text>Delta</text></svg>';
    const figure = (body: string) => one(`<figure data-pex-figure=""><div data-pex-text-equivalent="">${body}</div></figure>`);
    for (const body of [`<div>${svg}</div>`, '<svg></svg>  ']) {
      const published = figure(body);
      expect(textEquivalent(published)).toEqual([['pages/a.html#pex-figure-1', 'failed', 'the figure has no text equivalent']]);
      expect(published.files['pages/a.html']).toContain('data-pex-check="text-equivalent"');
      expect(published.route.map((stop) => stop.kind)).toEqual(['figure']);
    }
    expect(textEquivalent(figure(`${svg}Gamma`))).toEqual([['pages/a.html#pex-figure-1', 'failed', 'the text equivalent does not name "Delta"']]);
    expect(textEquivalent(figure(`${svg}<p>Gam<em>ma</em> and Delta.</p>`))[0]?.[1]).toBe('passed');
  });

  it('refuses a page holding a marked figure inside another, so the outer never borrows the inner\'s equivalent or labels (#1224 review S1)', () => {
    const inner = '<figure data-pex-figure=""><svg xmlns="http://www.w3.org/2000/svg"><text>Alpha</text></svg><p data-pex-text-equivalent="">Alpha.</p></figure>';
    const nested = `<figure data-pex-figure=""><svg xmlns="http://www.w3.org/2000/svg"><text>Beta</text></svg>${inner}</figure>`;
    expect(judgePage(encode(page(nested)), list).findings).toEqual([
      { class: 'unlisted-construct', detail: 'a figure marked data-pex-figure inside another, where each would lend the other its text equivalent and labels' },
    ]);
    const published = one(nested);
    expect(published.refused.map((file) => [file.path, file.classes])).toEqual([['a.html', ['unlisted-construct']]]);
    expect(textEquivalent(published)).toEqual([]);
    expect(published.route).toEqual([]);
    // Deeper still, and with an unmarked figure between: each marked figure holding a marked one is named.
    const deep = `<figure data-pex-figure=""><figure data-pex-framing="">${nested}</figure></figure>`;
    expect(judgePage(encode(page(deep)), list).findings.map((finding) => finding.class)).toEqual(['unlisted-construct', 'unlisted-construct']);
    // Siblings, and a marked figure inside an unmarked one, stay admitted.
    expect(classes(page(`${inner}${inner}`))).toEqual([]);
    expect(classes(page(`<figure data-pex-framing="">${inner}</figure>`))).toEqual([]);
  });

  it('reads an SVG nested in a figure\'s drawing as part of that one drawing, with its labels (#1224 review N5)', () => {
    const drawing = '<svg xmlns="http://www.w3.org/2000/svg"><text>Outer</text><svg viewBox="0 0 10 10"><text>Inner</text></svg></svg>';
    expect(judgePage(encode(page(drawing)), list).findings).toEqual([]);
    expect(textEquivalent(one(`<figure data-pex-figure="">${drawing}<p data-pex-text-equivalent="">Outer holds Inner.</p></figure>`))).toEqual([
      ['pages/a.html#pex-figure-1', 'passed', 'the text equivalent names all 2 labels of the drawing'],
    ]);
    expect(textEquivalent(one(`<figure data-pex-figure="">${drawing}<p data-pex-text-equivalent="">Outer only.</p></figure>`))).toEqual([
      ['pages/a.html#pex-figure-1', 'failed', 'the text equivalent does not name "Inner"'],
    ]);
  });

  it('refuses an HTML title in the body, which a browser never shows, and admits one in the head (x0j4.18 item 1)', () => {
    expect(judgePage(encode(page('<p>x</p><title>The cache is never cleared.</title>')), list).findings).toEqual([
      { class: 'unlisted-construct', detail: 'a <title> in <body>, which a browser never shows' },
    ]);
    expect(classes(page('<p>x</p>'))).toEqual([]);
    expect(classes(page('<svg xmlns="http://www.w3.org/2000/svg"><title>A drawing</title><text>x</text></svg>'))).toEqual([]);
    // A title naming a drawing no reference cites (above), and a title attribute outside every claim, are admitted (syzygy-x0j4.30).
    expect(classes(page('<p data-pex-framing="" title="About">a <abbr title="HyperText">HTML</abbr></p>'))).toEqual([]);
    expect(classes(page('<p data-pex-ref="a.py#L1">a <q data-pex-ref="a.py#L1" data-pex-quote="">b</q></p>'))).toEqual([]);
    // Definitions and a marker holding only shapes are admitted (the #1235 review S1).
    expect(classes(page('<svg xmlns="http://www.w3.org/2000/svg"><defs><marker id="m"><path d="M0 0 L1 1"></path></marker></defs><line marker-end="url(#m)"></line></svg>'))).toEqual([]);
  });

  it('refuses an announced name on or inside a claim, naming the attribute and where it stands, and admits a figure\'s drawing name and one outside every claim (syzygy-x0j4.37)', () => {
    expect(judgePage(encode(page('<p data-pex-kind="inference" aria-label="x" aria-describedby="h">a <a href="b.html" aria-labelledby="h">b</a></p><h2 id="h">h</h2>')), list).findings).toEqual([
      { class: 'unlisted-construct', detail: 'the attribute aria-label on <p> carrying a claim\'s mark, whose words a screen reader announces and a sighted reader does not see there' },
      { class: 'unlisted-construct', detail: 'the attribute aria-describedby on <p> carrying a claim\'s mark, whose words a screen reader announces and a sighted reader does not see there' },
      { class: 'unlisted-construct', detail: 'the attribute aria-labelledby on <a> inside a claim\'s block, whose words a screen reader announces and a sighted reader does not see there' },
    ]);
    // A marked figure's drawing keeps its accessible name, by aria-label or by aria-labelledby naming its own title.
    expect(classes(page('<figure data-pex-figure="" data-pex-kind="implementation" data-pex-ref="a.py#L1"><svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Two steps"><text>a</text></svg><div data-pex-text-equivalent=""><p>a</p></div></figure>'))).toEqual([]);
    expect(classes(page('<figure data-pex-figure=""><svg xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="t"><title id="t">Two steps</title><text>a</text></svg><figcaption>Two steps</figcaption><div data-pex-text-equivalent=""><p>a</p></div></figure>'))).toEqual([]);
    // Outside every claim: a navigation's name, a framing section named by its heading, a drawing outside any figure.
    expect(classes(page('<nav aria-label="Site pages"><a href="b.html">B</a></nav><section data-pex-framing="" aria-labelledby="s"><h2 id="s">S</h2><p data-pex-kind="inference">a</p></section><svg xmlns="http://www.w3.org/2000/svg" aria-label="x"><text>a</text></svg>'))).toEqual([]);
    // The recipe says so to the author (recipe version 9).
    const conventions = readFileSync(new URL('../recipe/conventions.md', import.meta.url), 'utf8').replace(/\s+/gu, ' ');
    expect(conventions).toContain('`aria-label`, `aria-labelledby` or `aria-describedby` on or inside any element carrying such a mark');
    expect(conventions).toContain('an unmarked `<svg>` whose nearest marked ancestor is a figure marked `data-pex-figure` may name the drawing');
  });

  it('places an opening, journey or equivalent anchor at the first phrasing of a table, a row group or a list, never as its child (x0j4.18 item 2)', () => {
    const published = one([
      '<table data-pex-opening=""><tr data-pex-framing=""><td>first</td></tr></table>',
      '<table><tbody data-pex-journey=""><tr data-pex-framing=""><th>step</th></tr></tbody></table>',
      '<figure data-pex-figure="" data-pex-framing=""><svg xmlns="http://www.w3.org/2000/svg"><text>A</text></svg><ul data-pex-text-equivalent=""><li>A</li></ul></figure>',
    ].join('\n'));
    const text = published.files['pages/a.html']!;
    // The opening and the journey hold no block of a kind, so their checks fail, marked at the end of the same cell (x0j4.6.1).
    expect(text).toContain('<table data-pex-opening=""><tr data-pex-framing=""><td><span data-pex-shell="anchor" id="pex-opening-1"></span>first<span data-pex-shell="failed-check" data-pex-check="opening" id="pex-check-1">');
    expect(text).toContain('<tbody data-pex-journey=""><tr data-pex-framing=""><th><span data-pex-shell="anchor" id="pex-journey-1"></span>step<span data-pex-shell="failed-check" data-pex-check="journey" id="pex-check-2">');
    expect(text).toContain('<ul data-pex-text-equivalent=""><li><span data-pex-shell="anchor" id="pex-text-1"></span>A</li>');
    expect(published.refused).toEqual([]);
    expect(published.checks.filter((check) => check.check === 'shell-constructs' && check.result === 'failed')).toEqual([]);
  });

  it('keeps each failed reference and its evidence link in its own row group (x0j4.47)', () => {
    const groups = ['thead', 'tbody', 'tfoot'];
    const row = (tag: string) => `<${tag} data-pex-kind="declares" data-pex-ref="a#L1"><tr><td>Unsupported</td></tr></${tag}>`;
    const published = one(`<table><caption data-pex-framing="">Summary</caption>${row('thead')}${row('tbody')}<tbody data-pex-framing=""><tr><td>Other</td></tr></tbody>${row('tfoot')}</table>`);
    expect(published.refused).toEqual([]);
    const text = published.files['pages/a.html']!;
    for (const group of groups) {
      const block = text.split(`<${group} `)[1]!.split(`</${group}>`)[0]!;
      expect(block).toContain('data-pex-shell="evidence-route"');
      expect(block).toContain('data-pex-check="reference"');
    }
    expect(text).toContain('Other</td>');
    expect(text).toContain('Summary</caption>');
  });

  it('places a start anchor in a description list\'s first grouped term, in an empty list as written, and refuses an empty row group\'s page (#1220 review N1)', () => {
    const published = one([
      '<dl data-pex-opening=""><div><dt data-pex-framing="">Term</dt><dd data-pex-framing="">Its meaning.</dd></div></dl>',
      '<ul data-pex-journey=""></ul>',
    ].join('\n'));
    const text = published.files['pages/a.html']!;
    expect(text).toContain('<dl data-pex-opening=""><div><dt data-pex-framing=""><span data-pex-shell="anchor" id="pex-opening-1"></span>Term</dt>');
    // The empty journey fails its check, marked after its anchor (x0j4.6.1).
    expect(text).toContain('<ul data-pex-journey=""><span data-pex-shell="anchor" id="pex-journey-1"></span><span data-pex-shell="failed-check" data-pex-check="journey" id="pex-check-2">');
    expect(published.refused).toEqual([]);
    const empty = one('<table><tbody data-pex-opening=""></tbody></table>');
    expect(empty.refused.map((file) => [file.path, file.found])).toEqual([
      ['a.html', ['unparseable: with the shell\'s marks placed: <tbody> holds text or an element a browser would move out of it']],
    ]);
  });

  it('refuses in place a page the shell\'s marks would make one admission refuses, and publishes the rest without it (x0j4.18 item 2)', () => {
    const source = { admitted: new Map([['src/admitted.py', encode('kept off the site')]]), excluded: new Set<string>() };
    const published = publish({ ...SOURCELESS, source, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: [
      { path: 'a.html', bytes: encode(page('<table data-pex-opening=""></table><p data-pex-kind="declares" data-pex-ref="src/a.py#L1">x</p><p data-pex-kind="declares" data-pex-ref="src/admitted.py#L1">z</p>')) },
      { path: 'b.html', bytes: encode(page('<section data-pex-opening=""><p data-pex-kind="declares" data-pex-ref="src/b.py#L1">y</p></section>')) },
    ] });
    expect(published.refused).toEqual([{
      path: 'a.html', classes: ['unparseable'], notice: 'pages/a.html',
      found: ['unparseable: with the shell\'s marks placed: <table> holds text or an element a browser would move out of it'],
    }]);
    expect(published.files['pages/a.html']).toContain('The authored page <code>a.html</code> was admitted, but with the shell\'s marks placed in it the page holds what publication does not admit, so it is not published, and nothing of it was removed or rewritten to make it publishable.');
    expect(published.trustFailures.filter((failure) => failure.class === 'refused-page').map((failure) => [failure.subject, failure.detail])).toEqual([
      ['pages/a.html', 'the page was refused (unparseable): unparseable: with the shell\'s marks placed: <table> holds text or an element a browser would move out of it'],
    ]);
    // The refused page leaves nothing on the route or the evidence page, and the next page's references are numbered from one.
    expect(published.route.map((stop) => stop.href)).toEqual(['pages/b.html#pex-opening-1', 'evidence.html#pex-ref-1']);
    expect(published.evidenceReferences.map((ref) => [ref.id, ref.page, ref.reference, ref.result])).toEqual([
      ['pex-ref-1', 'pages/b.html', 'src/b.py#L1', 'fails'],
      ['pex-ref-refused-1', 'pages/a.html', 'src/a.py#L1', 'fails'],
      ['pex-ref-refused-2', 'pages/a.html', 'src/admitted.py#L1', 'resolves'],
    ]);
    expect(published.files['evidence.html']).not.toContain('src/a.py');
    expect(published.files['evidence.html']).not.toContain('kept off the site');
    expect(published.checks.filter((check) => check.check === 'reference').map((check) => [check.subject, check.result])).toEqual([
      ['evidence.html#pex-ref-1', 'failed'], ['pages/a.html', 'failed'], ['pages/a.html', 'passed'],
    ]);
    expect(published.trustFailures.filter((failure) => failure.class === 'reference' && failure.subject === 'pages/a.html')).toHaveLength(1);
    expect(published.checks.filter((check) => check.check === 'shell-constructs').map((check) => [check.subject, check.result])).toEqual([
      ['evidence.html', 'passed'], ['index.html', 'passed'], ['pages/a.html', 'passed'], ['pages/b.html', 'passed'], ['shell.css', 'passed'],
    ]);
  });

  it('records a page refused for its name as a refused page, and a file that is not a page only as refused (x0j4.18)', () => {
    const published = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored: ['sub/x.html', 'X.HTML', 'x.htm', 'notes.txt'].map((path) => ({ path, bytes: encode(page('<p>x</p>')) })) });
    expect(published.refused.map((file) => [file.path, file.classes, file.notice])).toEqual([
      ['X.HTML', ['unlisted-file'], null], ['notes.txt', ['unlisted-file'], null], ['sub/x.html', ['unlisted-file'], null], ['x.htm', ['unlisted-file'], null],
    ]);
    expect(published.trustFailures.map((failure) => [failure.class, failure.subject, failure.detail])).toEqual([
      ...['X.HTML', 'sub/x.html', 'x.htm'].map((path) => [
        'refused-page', path, 'the page was refused for its name, so its notice belongs in the contents: unlisted-file',
      ]),
      // No page is published, so the site has no opening and no journey (x0j4.6.1).
      ['opening-or-journey', 'index.html#pex-check-opening', 'the site marks no opening: no element carries data-pex-opening'],
      ['opening-or-journey', 'index.html#pex-check-journey', 'the site marks no journey, and no Unknown stands in its place: no element carries data-pex-journey'],
    ]);
  });

  it('refuses a page that does not declare its encoding within its first 1024 bytes, counted in bytes (x0j4.18)', () => {
    const bare = '<!DOCTYPE html>\n<html lang="en">\n<head>\n<title>t</title>\n</head>\n<body>\n<p>caf\u00e9</p>\n</body>\n</html>\n';
    expect(judgePage(encode(bare), list).findings).toEqual([{ class: 'unparseable', detail: 'the page does not declare its encoding: no <meta charset="utf-8"> in <head>' }]);
    // The declaration's end at byte 1024 is admitted, at byte 1025 refused; a two-byte letter counts as two.
    const at = (title: string): string => `<!DOCTYPE html>\n<html lang="en">\n<head>\n<title>${title}</title>\n<meta charset="utf-8">\n</head>\n<body>\n<p>x</p>\n</body>\n</html>\n`;
    const fixed = '<!DOCTYPE html>\n<html lang="en">\n<head>\n<title></title>\n<meta charset="utf-8">'.length;
    expect(classes(at('a'.repeat(1024 - fixed)))).toEqual([]);
    expect(judgePage(encode(at('a'.repeat(1025 - fixed))), list).findings).toEqual([{ class: 'unparseable', detail: 'the page declares its encoding past its first 1024 bytes, where a browser no longer looks for it' }]);
    expect(classes(at(`${'a'.repeat(1022 - fixed)}\u00e9`))).toEqual([]);
    expect(classes(at(`${'a'.repeat(1023 - fixed)}\u00e9`))).toEqual(['unparseable']);
  });
});

describe('refusal notices and refused-page trust failures surface safe structural diagnostics (syzygy-x0j4.43)', () => {
  it('surfaces stylesheet construct refusal diagnostics in both the HTML refusal notice and refused-page trust failure', () => {
    const published = publish({
      ...SOURCELESS,
      disclosure: DISCLOSURE,
      commit: 'c',
      recipeIdentity: 'r',
      constructs: list,
      authored: [
        { path: 'index.html', bytes: encode(page('<main><p data-pex-framing="">Body.</p></main>', '<link rel="stylesheet" href="style.css">\n')) },
        { path: 'style.css', bytes: encode('body { background-color: transparent; }\n') },
      ],
    });
    expect(published.refused).toEqual([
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
    const notice = published.files['pages/index.html']!;
    expect(notice).toContain([
      '<h2>What was found</h2>',
      '<ul>',
      '<li>unlisted-construct: through its stylesheet style.css: a transparent colour in background-color</li>',
      '</ul>',
    ].join('\n'));
    expect(published.trustFailures.filter((failure) => failure.class === 'refused-page')).toEqual([{
      class: 'refused-page',
      foundBy: 'check:publication',
      subject: 'pages/index.html',
      detail: 'the page was refused (unlisted-construct): unlisted-construct: through its stylesheet style.css: a transparent colour in background-color',
    }]);
    expect(published.checks.filter((check) => check.check === 'shell-constructs' && check.subject === 'pages/index.html')).toEqual([
      { check: 'shell-constructs', subject: 'pages/index.html', result: 'passed', detail: 'every construct of the published file is on the recipe\'s list' },
    ]);
  });

  it('escapes HTML element names in refusal notices so active or unlisted tags render as text only and pass shell-constructs', () => {
    const published = publish({
      ...SOURCELESS,
      disclosure: DISCLOSURE,
      commit: 'c',
      recipeIdentity: 'r',
      constructs: list,
      authored: [
        { path: 'script.html', bytes: encode(page('<main><script>alert("PEX_UNIT_SCRIPT_MARKER")</script></main>')) },
        { path: 'tag.html', bytes: encode(page('<main><p>A <u>PEX_UNIT_TAG_MARKER</u> word.</p></main>')) },
      ],
    });
    const scriptNotice = published.files['pages/script.html']!;
    expect(scriptNotice).toContain('<li>script: a &lt;script&gt; element, whose content is not read</li>');
    expect(scriptNotice).not.toContain('<script');
    expect(scriptNotice).not.toContain('PEX_UNIT_SCRIPT_MARKER');

    const tagNotice = published.files['pages/tag.html']!;
    expect(tagNotice).toContain('<li>unlisted-construct: an unlisted HTML element</li>');
    expect(tagNotice).not.toContain('<u>');
    expect(tagNotice).not.toContain('PEX_UNIT_TAG_MARKER');

    // A known unlisted HTML element (<details>) still names <details>, escaped as &lt;details&gt; in the refusal notice.
    const knownUnlisted = publish({
      ...SOURCELESS,
      disclosure: DISCLOSURE,
      commit: 'c',
      recipeIdentity: 'r',
      constructs: list,
      authored: [
        { path: 'details.html', bytes: encode(page('<main><details><summary>S</summary>PEX_UNIT_DETAILS_MARKER</details></main>')) },
      ],
    });
    const detailsNotice = knownUnlisted.files['pages/details.html']!;
    expect(detailsNotice).toContain('<li>unlisted-construct: the HTML element &lt;details&gt;</li>');
    expect(detailsNotice).not.toContain('<details');
    expect(detailsNotice).not.toContain('PEX_UNIT_DETAILS_MARKER');

    expect(published.checks.filter((check) => check.check === 'shell-constructs' && check.result !== 'passed')).toEqual([]);
    expect(knownUnlisted.checks.filter((check) => check.check === 'shell-constructs' && check.result !== 'passed')).toEqual([]);
  });

  it('echoes no raw URLs, attribute values, selector payloads, or CSS string/value bytes in found or refusal notices', () => {
    const markers = [
      'PEX_SAFE_LINK_1', 'PEX_SAFE_JS_2', 'PEX_SAFE_REL_3', 'PEX_SAFE_ID_4', 'PEX_SAFE_DUP_5',
      'PEX_SAFE_CSSURL_6', 'PEX_SAFE_STR_7', 'PEX_SAFE_RGBA_8', 'PEX_SAFE_CSSID_9', 'PEX_SAFE_DECL_10',
      'PEX_SAFE_PROP_11', 'PEX_SAFE_VAL_12', 'PEX_SAFE_SEL_13', 'PEX_SAFE_NTH_14', 'PEX_SAFE_SEMI_15',
      'PEX_SAFE_SEL_DOT_16', 'PEX_SAFE_SEL_PELEM_17', 'PEX_SAFE_SEL_PCLASS_18', 'PEX_SAFE_SEL_CHAR_19',
    ];
    const authored: AuthoredFile[] = [
      { path: 'link.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="https://example.invalid/PEX_SAFE_LINK_1.css">\n')) },
      { path: 'js.html', bytes: encode(page('<main><p><a href="javascript:alert(\'PEX_SAFE_JS_2\')">x</a></p></main>')) },
      { path: 'rel.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="PEX_SAFE_REL_3" href="a.css">\n')) },
      { path: 'shell-id.html', bytes: encode(page('<main><p id="pex-PEX_SAFE_ID_4">x</p></main>')) },
      { path: 'dup-id.html', bytes: encode(page('<main><p id="PEX_SAFE_DUP_5">a</p><p id="PEX_SAFE_DUP_5">b</p></main>')) },
      { path: 'css-url.css', bytes: encode('@import url("https://example.invalid/PEX_SAFE_CSSURL_6.css");\n') },
      { path: 'css-url.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="css-url.css">\n')) },
      { path: 'css-str.css', bytes: encode('p { font-family: "PEX_SAFE_STR_7/"; }\n') },
      { path: 'css-str.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="css-str.css">\n')) },
      { path: 'css-rgba.css', bytes: encode('p { color: rgba(0, 0, 0, PEX_SAFE_RGBA_8); }\n') },
      { path: 'css-rgba.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="css-rgba.css">\n')) },
      { path: 'css-id.css', bytes: encode('#pex-PEX_SAFE_CSSID_9 { color: #111; }\n') },
      { path: 'css-id.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="css-id.css">\n')) },
      { path: 'css-decl.css', bytes: encode('p { PEX_SAFE_DECL_10 }\n') },
      { path: 'css-decl.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="css-decl.css">\n')) },
      { path: 'css-prop.css', bytes: encode('p { PEX_SAFE_PROP_11!: #111; }\n') },
      { path: 'css-prop.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="css-prop.css">\n')) },
      { path: 'css-val.css', bytes: encode('p { color: $PEX_SAFE_VAL_12; }\n') },
      { path: 'css-val.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="css-val.css">\n')) },
      { path: 'css-sel.css', bytes: encode('p[x=PEX_SAFE_SEL_13] { color: #111; }\n') },
      { path: 'css-sel.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="css-sel.css">\n')) },
      { path: 'css-nth.css', bytes: encode('p:nth-child(PEX_SAFE_NTH_14) { color: #111; }\n') },
      { path: 'css-nth.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="css-nth.css">\n')) },
      { path: 'css-semi.css', bytes: encode('p; PEX_SAFE_SEMI_15 { color: #111; }\n') },
      { path: 'css-semi.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="css-semi.css">\n')) },
      // All four readSelectors fault sites (css.ts:167, 180, 186, 196).
      { path: 'css-sel-dot.css', bytes: encode('.1PEX_SAFE_SEL_DOT_16 { color: #111; }\n') },
      { path: 'css-sel-dot.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="css-sel-dot.css">\n')) },
      { path: 'css-sel-pelem.css', bytes: encode('p::1PEX_SAFE_SEL_PELEM_17 { color: #111; }\n') },
      { path: 'css-sel-pelem.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="css-sel-pelem.css">\n')) },
      { path: 'css-sel-pclass.css', bytes: encode('p:1PEX_SAFE_SEL_PCLASS_18 { color: #111; }\n') },
      { path: 'css-sel-pclass.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="css-sel-pclass.css">\n')) },
      { path: 'css-sel-char.css', bytes: encode('p$PEX_SAFE_SEL_CHAR_19 { color: #111; }\n') },
      { path: 'css-sel-char.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="css-sel-char.css">\n')) },
    ];
    const published = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored });
    const byPath = new Map(published.refused.map((entry) => [entry.path, entry.found]));
    expect(byPath.get('link.html')).toEqual(['external-load: the address in href on <link>']);
    expect(byPath.get('js.html')).toEqual(['script: the address in href on <a>']);
    expect(byPath.get('rel.html')).toEqual(['unlisted-construct: a link relation other than stylesheet on <link>']);
    expect(byPath.get('shell-id.html')).toEqual(["reserved-for-shell: an id on <p> whose prefix pex- is the shell's"]);
    expect(byPath.get('dup-id.html')).toEqual(['unparseable: a duplicate id attribute on <p>']);
    expect(byPath.get('css-url.html')).toEqual(['external-load: through its stylesheet css-url.css: a resource load (url() or @import)']);
    expect(byPath.get('css-str.html')).toEqual(['unparseable: through its stylesheet css-str.css: a string holding a character other than letters, digits, spaces and ",._-"']);
    expect(byPath.get('css-rgba.html')).toEqual(['unlisted-construct: through its stylesheet css-rgba.css: a colour that is not opaque (rgba()) in color']);
    expect(byPath.get('css-id.html')).toEqual(["reserved-for-shell: through its stylesheet css-id.css: a selector naming an id with the shell's prefix pex-"]);
    expect(byPath.get('css-decl.html')).toEqual(['unparseable: through its stylesheet css-decl.css: a declaration with no ":"']);
    expect(byPath.get('css-prop.html')).toEqual(['unparseable: through its stylesheet css-prop.css: a property name this reader does not read']);
    expect(byPath.get('css-val.html')).toEqual(['unparseable: through its stylesheet css-val.css: a declaration value: a token this reader does not read']);
    expect(byPath.get('css-sel.html')).toEqual(['unparseable: through its stylesheet css-sel.css: an attribute selector this reader does not read']);
    expect(byPath.get('css-nth.html')).toEqual(['unparseable: through its stylesheet css-nth.css: a pseudo-class argument this reader does not read']);
    expect(byPath.get('css-semi.html')).toEqual(['unparseable: through its stylesheet css-semi.css: a selector list that holds "}" or ";"']);
    expect(byPath.get('css-sel-dot.html')).toEqual(['unparseable: through its stylesheet css-sel-dot.css: a selector this reader does not read']);
    expect(byPath.get('css-sel-pelem.html')).toEqual(['unparseable: through its stylesheet css-sel-pelem.css: a selector this reader does not read']);
    expect(byPath.get('css-sel-pclass.html')).toEqual(['unparseable: through its stylesheet css-sel-pclass.css: a selector this reader does not read']);
    expect(byPath.get('css-sel-char.html')).toEqual(['unparseable: through its stylesheet css-sel-char.css: a selector this reader does not read']);

    const serialized = JSON.stringify({ refused: published.refused, trustFailures: published.trustFailures, files: published.files });
    for (const marker of markers) {
      expect(serialized, marker).not.toContain(marker);
      expect(serialized.toLowerCase(), marker).not.toContain(marker.toLowerCase());
    }
    expect(published.checks.filter((check) => check.check === 'shell-constructs' && check.result !== 'passed')).toEqual([]);
  });

  it('enforces closed-vocabulary diagnostics so author-invented CSS, HTML, SVG, and markup identifiers never leak into found or notices (syzygy-x0j4.43)', () => {
    const probes = [
      'leak-prop-1', 'leak-prop-plain-1', 'leak-prop-val-2', 'leak-disp-3', 'leak-pclass-4', 'leak-pelem-5',
      'leak-fn-6', 'leak-atrule-7', 'leak-tag-8', 'leak-attr-9', 'leak-on-10', 'leak-pex-13', 'leak-svgtag-14',
      'leak-imp-15', 'leak-parent-16', 'leak-dupid-17', 'leak-void-18', 'leak-link-19', 'leak-defs-20',
      'leak-unq-21', 'leak-uval-22', 'leak-end-23', 'leak-self-24', 'leak-open-25', 'leak-runon-26', 'leak-dup-27',
      'leak-gt-28', 'leak-sl-29', 'leak-badattr-30',
    ];
    const authored: AuthoredFile[] = [
      { path: 'c-prop.css', bytes: encode('p { --leak-prop-1: 1px; leak-prop-plain-1: 1px; }\n') },
      { path: 'c-prop.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="c-prop.css">\n')) },
      { path: 'c-prop-val.css', bytes: encode('p { --leak-prop-val-2: $bad; }\n') },
      { path: 'c-prop-val.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="c-prop-val.css">\n')) },
      { path: 'c-disp.css', bytes: encode('p { display: leak-disp-3; }\n') },
      { path: 'c-disp.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="c-disp.css">\n')) },
      { path: 'c-pclass.css', bytes: encode('p:leak-pclass-4 { color: #111; }\n') },
      { path: 'c-pclass.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="c-pclass.css">\n')) },
      { path: 'c-pelem.css', bytes: encode('p::leak-pelem-5 { color: #111; }\n') },
      { path: 'c-pelem.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="c-pelem.css">\n')) },
      { path: 'c-fn.css', bytes: encode('p { color: leak-fn-6(1); }\n') },
      { path: 'c-fn.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="c-fn.css">\n')) },
      { path: 'c-atrule.css', bytes: encode('@leak-atrule-7 { p { color: #111; } }\n') },
      { path: 'c-atrule.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="c-atrule.css">\n')) },
      { path: 'c-imp.css', bytes: encode('p { --leak-imp-15: 1 !important; }\n') },
      { path: 'c-imp.html', bytes: encode(page('<main><p>x</p></main>', '<link rel="stylesheet" href="c-imp.css">\n')) },
      { path: 'h-tag.html', bytes: encode(page('<main><leak-tag-8>x</leak-tag-8></main>')) },
      { path: 'h-svgtag.html', bytes: encode(page('<main><svg xmlns="http://www.w3.org/2000/svg"><leak-svgtag-14></leak-svgtag-14></svg></main>')) },
      { path: 'h-parent.html', bytes: encode(page('<main><leak-parent-16><li>x</li></leak-parent-16></main>')) },
      { path: 'h-dupid.html', bytes: encode(page('<main><leak-dupid-17 id="x">a</leak-dupid-17><leak-dupid-17 id="x">b</leak-dupid-17></main>')) },
      { path: 'h-attr.html', bytes: encode(page('<main><p data-leak-attr-9="1">x</p></main>')) },
      { path: 'h-on.html', bytes: encode(page('<main><p onleak-on-10="1">x</p></main>')) },
      { path: 'h-pex.html', bytes: encode(page('<main><p data-pex-leak-pex-13="1">x</p></main>')) },
      { path: 'h-void.html', bytes: encode(page('<main><hr data-pex-leak-void-18="1"></main>')) },
      { path: 'h-link.html', bytes: encode(page('<main><a href="other.html" data-pex-leak-link-19="1">x</a></main>')) },
      { path: 'h-defs.html', bytes: encode(page('<main><svg xmlns="http://www.w3.org/2000/svg"><defs><rect data-pex-leak-defs-20="1"></rect></defs></svg></main>')) },
      { path: 'm-unq.html', bytes: encode(page('<main><leak-unq-21 data-leak-unq-21=loose>x</leak-unq-21></main>')) },
      { path: 'm-uval.html', bytes: encode(page('<main><leak-uval-22 data-leak-uval-22="open></main>')) },
      { path: 'm-end.html', bytes: encode(page('<main><p></leak-end-23></p></main>')) },
      { path: 'm-self.html', bytes: encode(page('<main><leak-self-24/></main>')) },
      { path: 'm-open.html', bytes: encode('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>t</title></head><body><leak-open-25>x') },
      { path: 'm-runon.html', bytes: encode(page('<main><leak-runon-26_x="1">y</leak-runon-26></main>')) },
      { path: 'm-dup.html', bytes: encode(page('<main><leak-dup-27 data-leak-dup-27="1" data-leak-dup-27="2"></leak-dup-27></main>')) },
      { path: 'm-gt.html', bytes: encode('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>t</title></head><body><leak-gt-28') },
      { path: 'm-sl.html', bytes: encode(page('<main><leak-sl-29 / a="1">x</leak-sl-29></main>')) },
      { path: 'm-badattr.html', bytes: encode(page('<main><leak-badattr-30 !="1">x</leak-badattr-30></main>')) },
    ];
    const published = publish({ ...SOURCELESS, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored });
    const byPath = new Map(published.refused.map((entry) => [entry.path, entry.found]));
    expect(byPath.get('c-prop.html')).toEqual([
      'unlisted-construct: through its stylesheet c-prop.css: a CSS custom property (--*)',
      'unlisted-construct: through its stylesheet c-prop.css: an unlisted CSS property',
    ]);
    expect(byPath.get('c-prop-val.html')).toEqual(['unparseable: through its stylesheet c-prop-val.css: a declaration value: a token this reader does not read']);
    expect(byPath.get('c-disp.html')).toEqual(['unlisted-construct: through its stylesheet c-disp.css: an unlisted value of display']);
    expect(byPath.get('c-pclass.html')).toEqual(['unlisted-construct: through its stylesheet c-pclass.css: an unlisted pseudo-class']);
    expect(byPath.get('c-pelem.html')).toEqual(['unlisted-construct: through its stylesheet c-pelem.css: an unlisted pseudo-element']);
    expect(byPath.get('c-fn.html')).toEqual(['unlisted-construct: through its stylesheet c-fn.css: an unlisted CSS function']);
    expect(byPath.get('c-atrule.html')).toEqual(['unlisted-construct: through its stylesheet c-atrule.css: an unlisted at-rule']);
    expect(byPath.get('c-imp.html')).toEqual([
      'unlisted-construct: through its stylesheet c-imp.css: !important on an unlisted property',
      'unlisted-construct: through its stylesheet c-imp.css: a CSS custom property (--*)',
    ]);
    expect(byPath.get('h-tag.html')).toEqual(['unlisted-construct: an unlisted HTML element']);
    expect(byPath.get('h-svgtag.html')).toEqual(['unlisted-construct: an unlisted SVG element']);
    expect(byPath.get('h-parent.html')).toEqual([
      'unlisted-construct: an unlisted HTML element',
      'unparseable: <li> whose parent is an unlisted HTML element, not <ul> or <ol>',
    ]);
    expect(byPath.get('h-dupid.html')).toEqual([
      'unlisted-construct: an unlisted HTML element',
      'unlisted-construct: an unlisted HTML element',
      'unparseable: a duplicate id attribute on an unlisted HTML element',
    ]);
    expect(byPath.get('h-attr.html')).toEqual(['unlisted-construct: an unlisted attribute on <p>']);
    expect(byPath.get('h-on.html')).toEqual(['event-handler: an event-handler attribute on <p>']);
    expect(byPath.get('h-pex.html')).toEqual(['unlisted-construct: an unlisted data-pex-* attribute on <p>']);
    expect(byPath.get('h-void.html')).toEqual(['unlisted-construct: an unlisted data-pex-* attribute on <hr>, an element that holds no text']);
    expect(byPath.get('h-link.html')).toEqual([
      'unlisted-construct: an unlisted data-pex-* attribute on <a>',
      'unlisted-construct: an unlisted data-pex-* attribute on or inside a link, where the shell could not place its marks',
    ]);
    expect(byPath.get('h-defs.html')).toEqual([
      'unlisted-construct: an unlisted data-pex-* attribute on <rect>',
      'unlisted-construct: an unlisted data-pex-* attribute on <rect> inside an SVG <defs>, which a browser does not draw where it stands',
    ]);
    expect(byPath.get('m-unq.html')).toEqual(['unparseable: an unquoted attribute value in a start tag']);
    expect(byPath.get('m-uval.html')).toEqual(['unparseable: an unclosed attribute value in a start tag']);
    expect(byPath.get('m-end.html')).toEqual(['unparseable: an end tag that does not close the open element']);
    expect(byPath.get('m-self.html')).toEqual(['unparseable: a self-closed non-void HTML element, which a browser leaves open']);
    expect(byPath.get('m-open.html')).toEqual(['unparseable: an unclosed element']);
    expect(byPath.get('m-runon.html')).toEqual(['unparseable: a tag name that runs on as a browser reads it']);
    expect(byPath.get('m-dup.html')).toEqual(['unparseable: a repeated attribute in a start tag']);
    expect(byPath.get('m-gt.html')).toEqual(['unparseable: a start tag is not closed by ">"']);
    expect(byPath.get('m-sl.html')).toEqual(['unparseable: a "/" inside a start tag that does not end it']);
    expect(byPath.get('m-badattr.html')).toEqual(['unparseable: an attribute name in a start tag this reader does not read']);

    const serialized = JSON.stringify({ refused: published.refused, trustFailures: published.trustFailures, files: published.files });
    for (const probe of probes) {
      expect(serialized, probe).not.toContain(probe);
      expect(serialized.toLowerCase(), probe).not.toContain(probe.toLowerCase());
    }
    expect(published.checks.filter((check) => check.check === 'shell-constructs' && check.result !== 'passed')).toEqual([]);
  });

  it('records a malformed-list diagnostic, withholding even the refusal notice, and records nothing refused for clean pages', () => {
    const missingList = publish({
      ...SOURCELESS,
      disclosure: DISCLOSURE,
      commit: 'c',
      recipeIdentity: undefined,
      constructs: readConstructList(encode('{')),
      authored: [{ path: 'a.html', bytes: encode(page('<p>x</p>')) }],
    });
    expect(missingList.files).toEqual({});
    expect(missingList.commandPages).toEqual({});
    expect(missingList.trustFailures.filter((failure) => failure.class === 'refused-page')).toEqual([{
      class: 'refused-page',
      foundBy: 'check:publication',
      subject: 'pages/a.html',
      detail: 'the page was refused (unlisted-construct): unlisted-construct: the recipe states no closed list: constructs.json is not JSON',
    }]);

    const clean = publish({
      ...SOURCELESS,
      disclosure: DISCLOSURE,
      commit: 'c',
      recipeIdentity: 'r',
      constructs: list,
      authored: [{ path: 'a.html', bytes: encode(page('<main><p data-pex-framing="">Clean.</p></main>')) }],
    });
    expect(clean.refused).toEqual([]);
    expect(clean.trustFailures.filter((failure) => failure.class === 'refused-page')).toEqual([]);
  });

  it('rejects every range of a NUL body even if handed as admitted source (x0j4.47)', () => {
    const source = { admitted: new Map([['a', encode('PEX_MARKER_A\nPEX_MARKER_B\u0000')]]), excluded: new Set<string>() };
    const claims = [1, 2].map((line) => `<p data-pex-kind="declares" data-pex-ref="a#L${line}">Claim</p>`);
    const authored = [{ path: 'a.html', bytes: encode(page(claims.join(''))) }];
    const published = publish({ ...SOURCELESS, source, disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored });
    expect(published.evidenceReferences.map((ref) => ref.reason)).toEqual(['excluded-content', 'excluded-content']);
    expect(JSON.stringify(published)).not.toContain('PEX_MARKER');
    expect(published.files['evidence.html']).toContain('excluded-content');
    expect(published.files['evidence.html']).not.toContain('data-pex="cited-text"');
  });

  it('discloses the withheld line count on evidence.html for a redacted-span citation and fails a citation overlapping a withheld line', () => {
    const marker = '[withheld: line redacted by screening policy]';
    const body = `line 1\n${marker}\n${marker}\n${marker}\nline 5\n`;
    const oneLine = `safe\n${marker}\n`;
    const source = {
      admitted: new Map([['src/a.py', encode(body)], ['src/one.py', encode(oneLine)]]),
      excluded: new Set<string>(),
      withheldLines: new Map<string, ReadonlySet<number>>([['src/a.py', new Set([2, 3, 4])], ['src/one.py', new Set([2])]]),
    };
    const authored: AuthoredFile[] = [{
      path: 'index.html',
      bytes: encode(page(
        '<main><h1 data-pex-framing="">Guide</h1>'
        + '<p data-pex-kind="implementation" data-pex-ref="src/a.py#L1">Line one.</p>'
        + '<p data-pex-kind="implementation" data-pex-ref="src/one.py#L1">Single withheld.</p>'
        + '<p data-pex-kind="implementation" data-pex-ref="src/a.py#L2-L3">Overlaps withheld.</p></main>',
      )),
    }];
    const published = publish({ source, provider: 'provider-p', disclosure: DISCLOSURE, commit: 'c', recipeIdentity: 'r', constructs: list, authored });
    expect(published.checks.filter((check) => check.check === 'shell-constructs' && check.result !== 'passed')).toEqual([]);
    expect(published.evidenceReferences.map((ref) => [ref.reference, ref.result, ref.reason ?? null])).toEqual([
      ['src/a.py#L1', 'resolves', null],
      ['src/one.py#L1', 'resolves', null],
      ['src/a.py#L2-L3', 'fails', 'excluded-content'],
    ]);
    const evidencePage = published.files['evidence.html']!;
    expect(evidencePage).toContain('<p data-pex="redacted-lines">Note: this file has 3 lines withheld by secret screening (outside this cited range).</p>');
    expect(evidencePage).toContain('<p data-pex="redacted-lines">Note: this file has 1 line withheld by secret screening (outside this cited range).</p>');
    expect(evidencePage).toContain('excluded-content');
    expect(evidencePage).not.toContain(marker);
  });
});
