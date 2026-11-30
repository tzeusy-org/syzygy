import { describe, expect, it } from 'vitest';
import type { LocalPageItem } from '@syzygy/polaris-generation-core/live';
import { readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

// Glossary terms (REQ-polaris-generation-034 version 2.76, syzygy-ea4w.8): a v25 entry carries `term` and `aliases` and is titled and
// linked by them, never by its id; an entry without them (an earlier draft's) renders as before. The linking clauses the version states
// are checked here over both forms, with dossier-reading.test.ts's "glossary terms in agent prose", which pins the same clauses for an
// earlier draft. Every expected string is a literal written from the requirement's text.

const claim = (text: string) => ({ marking: 'inferred' as const, unknownReason: null, basis: 'fixture', executions: [], segments: [{ kind: 'prose' as const, text }] });
const entry = (id: string, over: Partial<LocalPageItem> = {}): LocalPageItem => ({ id: `glossary/${id}`, marking: 'inferred', unknownReason: null, title: id,
  text: 'An entry the fixture writes.', details: [], sourceIds: [], ...over });
const termed = (id: string, term: string, aliases?: readonly string[]): LocalPageItem => entry(id, { title: term, term, ...(aliases === undefined ? {} : { aliases }) });

/** The reading dossier with `glossary` and each named block's prose replaced. */
function render(glossary: readonly LocalPageItem[], texts: Readonly<Record<string, string>>): ReadonlyMap<string, string> {
  const input = readingInput();
  const blocks = new Map(input.local.blocks);
  for (const [id, text] of Object.entries(texts)) blocks.set(id, claim(text) as never);
  return renderLocalDossier({ ...input, local: { ...input.local, glossary, blocks } }).files;
}
const main = (html: string): string => html.slice(html.indexOf('<main'));
const section = (files: ReadonlyMap<string, string>, id: string): string => {
  const index = main(files.get('index.html')!);
  const start = index.indexOf(`<section id="section-${id}"`);
  return index.slice(start, index.indexOf('</section>', start));
};
const links = (html: string): string[] => [...html.matchAll(/<a class="term" href="([^"]+)" aria-label="([^"]+)">([^<]+)<span/gu)]
  .map(match => `${match[3]} -> ${match[1]!.replace('glossary.html#term-glossary/', '')}`);
/** Visible text: scripts, styles and tags (so every attribute) removed. */
const visible = (html: string): string => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gu, ' ').replace(/<[^>]+>/gu, ' ');

describe('glossary terms: a v25 entry is shown by its term (version 2.76)', () => {
  it('titles each entry by its term in a dfn, its aliases after it, never by the id', () => {
    const files = render([termed('u-aof', 'append-only file', ['AOF']), termed('u-io', 'I/O')], { forms: 'The AOF records every write, and I/O is batched; u-aof is a handle.' });
    const glossary = files.get('glossary.html')!;
    expect(glossary).toContain('<dt id="term-glossary/u-aof"><dfn>append-only file</dfn> <span class="term-aliases">(also AOF)</span></dt>');
    expect(glossary).toContain('<dt id="term-glossary/u-io"><dfn>I/O</dfn></dt>');
    expect(links(section(files, 'one'))).toEqual(['AOF -> u-aof', 'I/O -> u-io']);
    // The Index titles each entry by its term; machine.json's name index carries the same names.
    const names = (JSON.parse(files.get('machine.json')!) as { nameIndex: { names: { kind: string; name: string }[] } }).nameIndex.names;
    expect(names.filter(name => name.kind === 'term').map(name => name.name).sort()).toEqual(['I/O', 'append-only file']);
  });

  it('names a v25 entry in the Index by its term as written, never by the spelling made from a handle', () => {
    const files = render([termed('snake', 'snake_case'), entry('old_name')], { forms: 'Use snake_case.' });
    const names = (JSON.parse(files.get('machine.json')!) as { nameIndex: { names: { kind: string; name: string }[] } }).nameIndex.names;
    expect(names.filter(name => name.kind === 'term').map(name => name.name)).toEqual(['old name', 'snake_case']);
    expect(files.get('name-index.html')!).toContain('<span class="index-name">snake_case</span>');
    // The glossary's dfn holds the term as written too: an underscore is never written as a space.
    expect(files.get('glossary.html')!).toContain('<dt id="term-glossary/snake"><dfn>snake_case</dfn></dt>');
    // The Index lists the blocks naming a v25 entry by its term or an alias, never a hyphen-as-space spelling (R-EA8 code review note 10).
    const blocks = (built: ReadonlyMap<string, string>, name: string) => (JSON.parse(built.get('machine.json')!) as { nameIndex: { names: { kind: string; name: string; blocks: { fragment: string }[] }[] } })
      .nameIndex.names.find(entry => entry.kind === 'term' && entry.name === name)!.blocks.map(block => block.fragment);
    expect(blocks(render([termed('aof', 'append-only file', ['AOF'])], { forms: 'The AOF.', plural: 'The append only file.' }), 'append-only file')).toEqual(['block-forms']);
    // No page shows the handle but where the draft's own prose writes it.
    for (const [path, html] of files) {
      if (!path.endsWith('.html')) continue;
      const shown = visible(html);
      expect(shown.includes('u-io'), `${path}: ${shown.slice(Math.max(0, shown.indexOf('u-io') - 80), shown.indexOf('u-io') + 20)}`).toBe(false);
      if (path !== 'index.html') expect(shown.includes('u-aof'), path).toBe(false);
    }
  });

  it('escapes the term and each alias wherever a page writes them', () => {
    const files = render([termed('rd', 'R&D', ['<R&D>'])], { forms: 'Spend on R&D grows.' });
    expect(files.get('glossary.html')!).toContain('<dt id="term-glossary/rd"><dfn>R&amp;D</dfn> <span class="term-aliases">(also &lt;R&amp;D&gt;)</span></dt>');
    expect(section(files, 'one')).toContain('aria-label="R&amp;D, glossary entry">R&amp;D<span');
    // The Index writes the term escaped, in its name and its attribute (R-EA8 code review note 7).
    expect(files.get('name-index.html')!).toContain('data-index-name="R&amp;D"><span class="index-name">R&amp;D</span>');
    for (const [path, html] of files) expect(html.includes('<R&D>'), path).toBe(false);
  });

  it('links the longest form, keeps a punctuated term\'s boundaries, and links each entry once in a section', () => {
    const files = render([termed('file', 'file'), termed('aof', 'append-only file'), termed('io', 'I/O')],
      { forms: 'The append-only file grows; each file is small. I/O-bound work waits on I/O. Another file.' });
    expect(links(section(files, 'one'))).toEqual(['append-only file -> aof', 'file -> file', 'I/O -> io']);
    // Where a shorter form is a prefix of a longer one at the same position, the longer is taken, the shorter entry first in draft order
    // (R-EA8 code review finding 2). Two forms of equal length matching at one position are one string, held by one entry (the first),
    // so the order among equal lengths cannot change a link.
    const pair = render([termed('ao', 'append-only'), termed('aof', 'append-only file')], { forms: 'The append-only file grows.' });
    expect(links(section(pair, 'one'))).toEqual(['append-only file -> aof']);
    const prefix = render([termed('event', 'event'), termed('loop', 'event loop')], { forms: 'The event loop runs; an event fires.' });
    expect(links(section(prefix, 'one'))).toEqual(['event loop -> loop', 'event -> event']);
  });

  it('links by the five forms of the term and of each alias, case for case, and the earlier entry takes a shared form', () => {
    const files = render([termed('rep', 'replica', ['mirror']), termed('dup', 'Replica')],
      { forms: 'REPLICA and Mirrors agree.', plural: 'Replicas, then replicas.', literal: 'A replica.' });
    // `Replica`, the capitalised form of the first entry's term, is the first entry's: the second entry is reached by none of its forms.
    expect(links(section(files, 'one'))).toEqual(['REPLICA -> rep']);
    expect(links(section(files, 'two'))).toEqual(['Replicas -> rep']);
    expect(links(section(files, 'three'))).toEqual(['replica -> rep']);
    // An alias takes the same five forms: `Mirrors` is its capitalised plural.
    const mirrors = render([termed('rep', 'replica', ['mirror'])], { forms: 'Mirrors agree.' });
    expect(links(section(mirrors, 'one'))).toEqual(['Mirrors -> rep']);
  });

  it('never links a term that holds an entity-like literal, which fails safe as text (R-EA8 code review note 3)', () => {
    const files = render([termed('lt', 'x&lt;y')], { forms: 'We write x&lt;y here.' });
    expect(links(section(files, 'one'))).toEqual([]);
    expect(section(files, 'one')).toContain('We write x&amp;lt;y here.');
  });

  it('never links the id, and drops the hyphen-as-space spelling for a term', () => {
    const files = render([termed('event-loop', 'event-loop')], { forms: 'The event loop and event-loop.' });
    expect(links(section(files, 'one'))).toEqual(['event-loop -> event-loop']);
    const handle = render([termed('aof-handle', 'AOF')], { forms: 'The aof-handle and the AOF.' });
    expect(links(section(handle, 'one'))).toEqual(['AOF -> aof-handle']);
  });

  it('links nothing in code, in a table, in a non-normative block or for an Unknown entry', () => {
    const files = render([termed('rep', 'replica'), { ...termed('mys', 'mystery'), marking: 'unknown', unknownReason: 'missing-evidence' }],
      { near: 'Only `replica` as code.', cell: 'A replica in a cell.', unknown: 'The mystery stays plain.' });
    // The fixture's `aside` block, in section six, is non-normative and writes "A replica in an aside.".
    expect(links(section(files, 'four'))).toEqual([]);
    expect(links(section(files, 'eight'))).toEqual([]);
    expect(links(section(files, 'six'))).toEqual([]);
  });

  it('renders an entry without a term, an earlier draft\'s, from its id as before', () => {
    const files = render([entry('append-only_file'), entry('AOF')], { forms: 'The append-only file and the AOF.' });
    const glossary = files.get('glossary.html')!;
    expect(glossary).toContain('<dt id="term-glossary/append-only_file"><dfn>append-only file</dfn></dt>');
    expect(glossary).toContain('<dt id="term-glossary/AOF"><dfn>AOF</dfn></dt>');
    expect(glossary).not.toContain('term-aliases');
    expect(links(section(files, 'one'))).toEqual(['append-only file -> append-only_file', 'AOF -> AOF']);
  });
});
