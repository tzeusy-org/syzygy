// The statement reader's cases the conformance fixtures of PEX-REQ-033 and 034 do not hold (syzygy-x0j4.4.4): an Unknown with no
// reason, a block with both marks, a kind the conventions do not name, a disagreement mark on an element that is not a block,
// nested blocks, unmarked text owned by its outermost block element, a qualification outside any block, and the authorship
// statement when the recipe or the provider is Unknown. Expected values are literals.
import { describe, expect, it } from 'vitest';
import { readMarkup, type ElementNode, type MarkupDocument, type Node } from './markup.js';
import { authorshipStatement } from './publication.js';
import { readStatements } from './statements.js';

const read = (markup: string): ReturnType<typeof readStatements> => {
  const document = readMarkup(`<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>t</title>\n</head>\n<body>\n${markup}\n</body>\n</html>\n`);
  if ('fault' in document) throw new Error(document.fault);
  const parentOf = new Map<ElementNode, ElementNode | null>();
  const link = (nodes: readonly Node[], parent: ElementNode | null): void => {
    for (const node of nodes) {
      if (node.kind !== 'element') continue;
      parentOf.set(node, parent);
      link(node.children, node);
    }
  };
  link((document as MarkupDocument).children, null);
  const html = (document as MarkupDocument).children.find((node): node is ElementNode => node.kind === 'element')!;
  const body = html.children.filter((node): node is ElementNode => node.kind === 'element')[1]!;
  return readStatements(body, parentOf);
};

const findings = (body: string): string[][] => read(body).findings.map((finding) => [finding.check, finding.element.name, finding.detail]);

describe('the statement reader', () => {
  it('fails an Unknown with no reason, or with an empty one', () => {
    expect(findings('<p data-pex-kind="unknown">Unknown.</p><p data-pex-kind="unknown">Unknown: <span data-pex-reason=""> </span></p>')).toEqual([
      ['statement-kind', 'p', 'the Unknown block states no reason'],
      ['statement-kind', 'p', 'the Unknown block states no reason'],
      // The empty reason is also a qualification a reader cannot see (syzygy-x0j4.20 item 9).
      ['qualification', 'span', 'the qualification (data-pex-reason) holds no character but whitespace, format characters, combining marks or blank fillers'],
    ]);
  });

  // syzygy-x0j4.20 item 9: a qualification inside its block that holds no character but whitespace, format characters,
  // combining marks or blank fillers (empty, a no-break space, a zero-width character, or words only in a title shown on hover)
  // is a failed qualification check; one with words passes.
  it('fails a qualification that holds no character a reader could see as text', () => {
    expect(findings([
      '<p data-pex-kind="inference" data-pex-ref="a#L1">x <span data-pex-condition="" title="only on Linux"></span></p>',
      '<p data-pex-kind="inference" data-pex-ref="a#L1">y <span data-pex-gap="">&#xa0;\u200b</span></p>',
      '<p data-pex-kind="inference" data-pex-ref="a#L1">z <span data-pex-condition="">only on Linux</span></p>',
    ].join(''))).toEqual([
      ['qualification', 'span', 'the qualification (data-pex-condition) holds no character but whitespace, format characters, combining marks or blank fillers'],
      ['qualification', 'span', 'the qualification (data-pex-gap) holds no character but whitespace, format characters, combining marks or blank fillers'],
    ]);
  });

  // #1233 S2: characters that render blank though they are neither whitespace nor format characters. Each alone fails; one
  // ordinary letter beside them passes. Text a style hides is not read here (the coach's, and the checker's browser run's).
  it.each([
    ['SVG metadata', '<svg xmlns="http://www.w3.org/2000/svg"><title>x</title><desc>y</desc></svg>'],
    ['the Hangul choseong filler U+115F', '\u115F'],
    ['the Hangul jungseong filler U+1160', '\u1160'],
    ['the Hangul filler U+3164', '\u3164'],
    ['the halfwidth Hangul filler U+FFA0', '\uFFA0'],
    ['the blank braille pattern U+2800', '\u2800'],
    ['a combining grapheme joiner U+034F alone', '\u034F'],
    ['combining marks alone', '\u0301\u0308'],
  ])('fails a qualification holding only %s', (_name, text) => {
    expect(findings(`<p data-pex-kind="inference" data-pex-ref="a#L1">x <span data-pex-reason="">${text}</span></p>`)).toEqual([
      ['qualification', 'span', 'the qualification (data-pex-reason) holds no character but whitespace, format characters, combining marks or blank fillers'],
    ]);
    expect(findings(`<p data-pex-kind="inference" data-pex-ref="a#L1">x <span data-pex-reason="">${text}e</span></p>`)).toEqual([]);
  });

  it('fails a block with both marks, and a kind the conventions do not name', () => {
    expect(findings('<p data-pex-kind="unknown" data-pex-framing="">x <span data-pex-reason="">r</span></p><p data-pex-kind="observed" data-pex-ref="a#L1">y</p>')).toEqual([
      ['statement-kind', 'p', 'the block is marked with a kind and as framing, so its kind cannot be told'],
      ['statement-kind', 'p', 'the block names the kind "observed", which the conventions do not name'],
    ]);
  });

  it('fails a disagreement mark on an element that is not a block, and one whose other side is not of the other kind', () => {
    expect(findings([
      '<p data-pex-framing="">x <span data-pex-disagrees="b">y</span></p>',
      '<p id="a" data-pex-kind="declares" data-pex-ref="r#L1" data-pex-disagrees="b">a</p>',
      '<p id="b" data-pex-kind="work" data-pex-ref="r#L1" data-pex-disagrees="a">b</p>',
    ].join(''))).toEqual([
      ['statement-kind', 'p', 'the block is marked as disagreeing with "b", and no block of the other side of a declares and implementation pair marks it back'],
      ['statement-kind', 'p', 'the block is marked as disagreeing with "a", and no block of the other side of a declares and implementation pair marks it back'],
      ['statement-kind', 'span', 'the element is marked as disagreeing but is not a block of a recognised kind'],
    ]);
  });

  it('counts a reference for the nearest block only, so a nested block needs its own', () => {
    expect(findings('<section data-pex-kind="implementation" data-pex-ref="a#L1"><p data-pex-kind="inference">inner</p></section>')).toEqual([
      ['statement-kind', 'p', 'the inference carries no evidence reference: a statement that rests on no source is Unknown'],
    ]);
  });

  it('gives unmarked text to its outermost block element, or else to its nearest HTML element that is not phrasing', () => {
    expect(findings('<figure><figcaption>c</figcaption><div><p>d</p></div></figure><div>loose <em>words</em></div><ul><li>one</li><li>two</li></ul>')).toEqual([
      ['statement-kind', 'figure', 'the block is marked with no kind of statement and not as framing'],
      ['statement-kind', 'div', 'the block is marked with no kind of statement and not as framing'],
      ['statement-kind', 'li', 'the block is marked with no kind of statement and not as framing'],
      ['statement-kind', 'li', 'the block is marked with no kind of statement and not as framing'],
    ]);
  });

  it('fails a qualification with no block around it, and passes one inside a block element', () => {
    expect(read('<main><p data-pex-framing="">x</p><div><em data-pex-gap="" data-pex-framing="">g</em></div><p><em data-pex-condition="">c</em></p></main>').findings
      .filter((finding) => finding.check === 'qualification').map((finding) => [finding.element.name, finding.after, finding.detail])).toEqual([
      ['em', true, 'the qualification (data-pex-gap) stands outside the block of any statement or figure'],
    ]);
  });

  it('passes a gap statement inside the figure it names, and fails one outside it or naming no figure, where it stands (PEX-REQ-032)', () => {
    const figure = '<figure id="flow" data-pex-figure="" data-pex-framing=""><svg xmlns="http://www.w3.org/2000/svg"><text>A</text></svg><p data-pex-text-equivalent="">A.</p>';
    const qualifications = (body: string): (string | boolean)[][] => read(body).findings
      .filter((finding) => finding.check === 'qualification').map((finding) => [finding.element.name, finding.after, finding.detail]);
    expect(qualifications(`${figure}<p data-pex-gap="flow">The retry edge is left out.</p></figure>`)).toEqual([]);
    expect(qualifications(`${figure}</figure><p data-pex-framing=""><span data-pex-gap="flow">The retry edge is left out.</span></p>`)).toEqual([
      ['span', false, 'the gap statement speaks of the figure "flow" but stands outside its block'],
    ]);
    expect(qualifications(`${figure}</figure><p data-pex-framing="" id="other"><span data-pex-gap="other">Left out.</span></p>`)).toEqual([
      ['span', false, 'the gap statement speaks of "other", which is no figure marked data-pex-figure on this page'],
    ]);
    expect(qualifications(`${figure}<p data-pex-gap="gone">Left out.</p></figure>`)).toEqual([
      ['p', false, 'the gap statement speaks of "gone", which is no figure marked data-pex-figure on this page'],
    ]);
    expect(qualifications(`${figure}<p data-pex-gap="">Left out.</p></figure>`)).toEqual([]);
    expect(qualifications(`${figure}</figure><p data-pex-framing=""><span data-pex-gap="">Left out.</span></p>`)).toEqual([
      ['span', false, 'the unnamed gap statement stands outside a marked figure'],
    ]);
  });

  it('reads a complete disagreement pair at both sides', () => {
    const statements = read('<p id="a" data-pex-kind="declares" data-pex-ref="r#L1" data-pex-disagrees="b">a</p><p id="b" data-pex-kind="implementation" data-pex-ref="r#L2" data-pex-disagrees="a">b</p>');
    expect(statements.findings).toEqual([]);
    expect(statements.disagreements.map((side) => [side.kind, side.otherId, side.otherKind])).toEqual([['declares', 'b', 'implementation'], ['implementation', 'a', 'declares']]);
  });
});

describe('the authorship statement', () => {
  it('names an Unknown recipe or provider with its reason', () => {
    expect(authorshipStatement({ unknown: 'the recipe cannot be read' }, 'p1')).toBe(
      '<p data-pex-shell="authorship">This account was composed by a model session: recipe <span data-pex-unknown="">Unknown: the recipe cannot be read</span>, provider <code>p1</code>. Each statement in it is the author\'s reading of the source, whatever kind it is marked.</p>',
    );
    expect(authorshipStatement(undefined, { unknown: 'the declaration names no provider' })).toBe(
      '<p data-pex-shell="authorship">This account was composed by a model session: recipe <span data-pex-unknown="">Unknown: the run could not establish the recipe&#39;s identity</span>, provider <span data-pex-unknown="">Unknown: the declaration names no provider</span>. Each statement in it is the author\'s reading of the source, whatever kind it is marked.</p>',
    );
  });
});
