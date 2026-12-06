import { describe, expect, it } from 'vitest';
import { generationAnchorId, gitBlobObjectId, pageSinkCspFinding, type EvidenceAnchor, type GenerationSource } from '@syzygy/polaris-generation-core';
import { READING_SOURCE, readingInput } from './dossier-reading.testkit.js';
import { PRINT_CSS, renderLocalDossier } from './dossier-site.js';
import { DOSSIER_STYLE } from './dossier-style-tokens.js';

const REVISION = 'c'.repeat(40);

function secondSource(path = 'src/engine.ts', body = 'line one\nline two\nline three\nline four\n'): GenerationSource {
  const base = { repositoryId: 'synthetic:reading', revision: REVISION, path, objectId: gitBlobObjectId(body) };
  return {
    ...base,
    sourceId: 'src-fedcba9876543210fedcba98',
    evaluationId: 'synthetic-evaluation:reading',
    classificationBasis: 'body',
    exclusion: { excluded: false },
    body,
    spans: [{ anchorId: generationAnchorId(base, 0, Buffer.byteLength(body)), start: 0, end: Buffer.byteLength(body), text: body }],
  };
}

function anchorOf(source: GenerationSource, fragment: { readonly start: number; readonly end: number } | null = null): EvidenceAnchor {
  return {
    targetClass: 'evidence-artifact-identifier-with-integrity-digest',
    identifier: source.objectId!,
    algorithm: 'sha1',
    fragment,
    targetState: source.revision,
    pathLabel: source.path,
  };
}

describe('print stylesheet and numbered citation notes (R13 S1)', () => {
  it('prints every citation mark on a page as a matching numbered note with file, lines, and commit', () => {
    const base = readingInput();
    const extra = secondSource();
    const draft = {
      ...base.local.draft,
      introduction: { ...base.local.draft.introduction, sourceIds: [READING_SOURCE.sourceId, extra.sourceId] },
    };
    const citationLines = new Map([
      ['introduction', new Map([
        [READING_SOURCE.sourceId, [{ start: 1, end: 3 }]],
        [extra.sourceId, [{ start: 2, end: 4 }]],
      ])],
      ['forms', new Map([
        [READING_SOURCE.sourceId, [{ start: 1, end: 1 }]],
      ])],
    ]);
    const files = renderLocalDossier({
      sources: [...base.sources, extra],
      local: {
        ...base.local,
        draft,
        citationLines,
        sourceAnchors: new Map([...base.local.sourceAnchors, [extra.sourceId, anchorOf(extra)]]),
      },
    }).files;

    const index = files.get('index.html')!;
    const citeNumbers = new Set([...index.matchAll(/<a class="(?:anchor-link )?cite"[^>]*>\[(\d+)\]/gu)].map(m => Number(m[1])));
    expect(citeNumbers).toEqual(new Set([1, 2]));

    const sectionMatch = /<section id="print-citations" class="print-citations" aria-label="Citations"><h2>Citations<\/h2><ol>(.*?)<\/ol><\/section>/su.exec(index);
    expect(sectionMatch).not.toBeNull();
    const items = [...sectionMatch![1]!.matchAll(/<li value="(\d+)">(.*?)<\/li>/gu)];
    expect(items).toHaveLength(citeNumbers.size);
    expect(items.map(m => Number(m[1]))).toEqual([1, 2]);
    expect(items[0]![2]).toBe(
      `<span class="print-cite-number">[1]</span> <code>docs/reading.md</code>, line 1, lines 1–3, commit <code>${REVISION}</code>`,
    );
    expect(items[1]![2]).toBe(
      `<span class="print-cite-number">[2]</span> <code>src/engine.ts</code>, lines 2–4, commit <code>${REVISION}</code>`,
    );
  });

  it('combines line ranges and unmapped byte fragments for the same source on one page instead of dropping byte fragments', () => {
    const base = readingInput();
    const blocks = new Map(base.local.blocks);
    // Quotation whose byte range falls outside the numbered span produces a byteFragment without a line range;
    // introduction on the same page cites READING_SOURCE with lines 1–3. Both must appear in the note.
    blocks.set('quoted', {
      marking: 'inferred',
      unknownReason: null,
      basis: 'fixture',
      executions: [],
      segments: [{
        kind: 'quotation',
        sourceId: READING_SOURCE.sourceId,
        start: 500,
        end: 520,
        text: 'out-of-span excerpt',
        anchor: anchorOf(READING_SOURCE, { start: 500, end: 520 }),
      }],
    });
    const files = renderLocalDossier({
      sources: base.sources,
      local: { ...base.local, blocks },
    }).files;

    const index = files.get('index.html')!;
    expect(index).toContain(
      `<li value="1"><span class="print-cite-number">[1]</span> <code>docs/reading.md</code>, lines 1–3, bytes 500–520, commit <code>${REVISION}</code></li>`,
    );
  });

  it('omits the print-citations section on pages with zero citations and falls back to whole file when no line range is recorded', () => {
    const base = readingInput();
    const files = renderLocalDossier(base).files;

    // Glossary has no sourceIds in readingInput -> no print-citations section.
    expect(files.get('glossary.html')!).not.toContain('class="print-citations"');
    // Understanding page cites READING_SOURCE without a citationLines entry -> whole file + commit.
    const understanding = files.get('understanding.html')!;
    expect(understanding).toContain(
      `<section id="print-citations" class="print-citations" aria-label="Citations"><h2>Citations</h2><ol><li value="1"><span class="print-cite-number">[1]</span> <code>docs/reading.md</code>, whole file, commit <code>${REVISION}</code></li></ol></section>`,
    );
  });

  it('entity-encodes source paths in print notes, emits no script, and keeps CSP intact', () => {
    const base = readingInput();
    const tricky = secondSource('src/<unsafe>&"file".ts');
    const files = renderLocalDossier({
      sources: [...base.sources, tricky],
      local: {
        ...base.local,
        draft: {
          ...base.local.draft,
          introduction: { ...base.local.draft.introduction, sourceIds: [tricky.sourceId] },
        },
        citationLines: new Map([['introduction', new Map([[tricky.sourceId, [{ start: 1, end: 2 }]]])]]),
        sourceAnchors: new Map([...base.local.sourceAnchors, [tricky.sourceId, anchorOf(tricky)]]),
      },
    }).files;

    const index = files.get('index.html')!;
    expect(pageSinkCspFinding(index)).toBeNull();
    expect(index).not.toMatch(/<script\b/iu);
    expect(index).toContain('<code>src/&lt;unsafe&gt;&amp;&quot;file&quot;.ts</code>, lines 1–2, commit');
    expect(index).not.toContain('<unsafe>');
  });

  it('scopes Pole page breaks to Poles following preceding document content, covering Pole 7+ without breaking standalone Pole or deep-dive pages', () => {
    const base = readingInput();
    const labels = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];
    const sections = [['one'], ['two'], ['three'], ['four'], ['five'], ['six'], ['seven', 'nine', 'eight']];
    const files = renderLocalDossier({
      sources: base.sources,
      local: {
        ...base.local,
        poles: {
          whySection: 'seven',
          poles: labels.map((label, i) => ({ label, sections: sections[i]! })),
        },
      },
    }).files;

    const index = files.get('index.html')!;
    // Pole 7 has hue: null (no data-hue attribute), yet still follows .pole-map so .pole-map~section[id^="section-"] matches it.
    expect(index).toContain('<nav class="pole-map"');
    expect(index).toMatch(/<section id="section-seven" data-reading-level="1" data-topics="[^"]*">/u);
    expect(index).not.toContain('id="section-seven" data-reading-level="1" data-topics="" data-hue=');
    // Standalone Pole pages carry no .pole-map and only one section[data-pole].
    const pole2 = files.get('poles/2.html')!;
    expect(pole2).not.toContain('class="pole-map"');
    expect(pole2.match(/data-pole=/gu)).toHaveLength(1);
  });

  it('declares light-palette print rules, scoped Pole page breaks, flattened panels/details, whole figures, hidden reading switches, and reduced-motion rules', () => {
    expect(PRINT_CSS).toContain('.print-citations{display:none}');
    expect(PRINT_CSS).toContain('@media (prefers-reduced-motion:reduce){');
    expect(PRINT_CSS).toContain(`transition-duration:${DOSSIER_STYLE.timing.immediate}!important`);
    expect(PRINT_CSS).toContain(`transition-delay:${DOSSIER_STYLE.timing.immediate}!important`);
    expect(PRINT_CSS).toContain('@media print{');
    expect(PRINT_CSS).toContain(`--void:${DOSSIER_STYLE.light.canvas}`);
    expect(PRINT_CSS).toContain(`--ink:${DOSSIER_STYLE.light.ink}`);
    expect(PRINT_CSS).toContain('color-scheme:light');
    expect(PRINT_CSS).toContain('.reading-legend>p{display:none!important}');
    expect(PRINT_CSS).toContain('.pole-map~section[id^="section-"],header~section[data-pole],section[data-pole]~section[data-pole]{break-before:page;page-break-before:always}');
    expect(PRINT_CSS).not.toContain('section[data-pole],section[data-hue]{break-before:page');
    expect(PRINT_CSS).toContain('details,details.details,main aside,main aside[aria-label="Analogy"],main nav,main nav[aria-label="On this page"],.unresolved-asset,blockquote.exact-source{position:static;border-radius:0;box-shadow:none;overflow:visible;max-height:none}');
    expect(PRINT_CSS).toContain('details::details-content{display:block;content-visibility:visible}');
    expect(PRINT_CSS).toContain('figure,.diagram-scroll,.figure-html,figure.code-excerpt{break-inside:avoid;page-break-inside:avoid;overflow:visible}');
    expect(PRINT_CSS).toContain('.print-citations{display:block;');
  });
});
