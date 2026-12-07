import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { withoutReviewStatusRegion } from '@syzygy/polaris-generation-core';
import { buildDesignPacket, designCriteria, outsideRegion, readLatestSite } from './design-review.js';
import { FIGURE_ABLATION_MARKER_FILE, buildNoFiguresVariant } from './benchmark-figure-ablation.js';
import { tempDir } from '@syzygy/test-kit';

// syzygy-qkea.10 (S9b): the design packet's pure parts. Pages are literals written here; the end-to-end scenario runs in render.test.ts.

const OPEN = '<aside class="review-status" data-review-status-region="review-status" aria-label="Review status">';
const page = (body: string, region = `${OPEN}<h2>Review status</h2><ul><li>Fidelity review: none counts.</li></ul></aside>`): string =>
  `<!doctype html><html><body><main>${body}${region}</main></body></html>`;
const machine = (reviewStatus: unknown): string => `${JSON.stringify({ format: 'polaris-dossier-local-machine-view/1', title: 'Kestrel', reviewStatus, pages: ['index.html'] }, null, 2)}\n`;

describe('the review-status region', () => {
  it('is removed whole, and only when the page holds exactly one', () => {
    expect(withoutReviewStatusRegion(page('<p>Body.</p>'))).toBe('<!doctype html><html><body><main><p>Body.</p></main></body></html>');
    expect(withoutReviewStatusRegion(page('<p>Body.</p>', ''))).toBeUndefined();
    expect(withoutReviewStatusRegion(page('<p>Body.</p>', `${OPEN}</aside>${OPEN}</aside>`))).toBeUndefined();
    expect(withoutReviewStatusRegion(page('<p>Body.</p>', `${OPEN}<ul>`))).toBeUndefined();
    // A look-alike with other attributes is not the region.
    expect(withoutReviewStatusRegion(page('', '<aside class="review-status">x</aside>'))).toBeUndefined();
    // Only the first </aside> after the opening tag closes it; an aside after the region stays.
    expect(withoutReviewStatusRegion(page('', `${OPEN}a</aside><aside>b</aside>`))).toBe('<!doctype html><html><body><main><aside>b</aside></main></body></html>');
  });
});

describe('outsideRegion and buildDesignPacket', () => {
  const site = (region: string, status: unknown): Map<string, string> => new Map([
    ['index.html', page('<p>Overview.</p>', region)], ['sources/a.html', page('<p>A.</p>', region)], ['dossier.json', '{"pages":[]}\n'], ['machine.json', machine(status)],
  ]);
  const input = (files: ReadonlyMap<string, string>) => ({ run: '/state/run-x', runId: 'run-x', pinnedRevision: 'a'.repeat(40), audience: 'an operator', files });

  it('gives the same packet for two renders that differ only in the region and the machine view\'s reviewStatus', () => {
    const one = buildDesignPacket(input(site(`${OPEN}<ul><li>none</li></ul></aside>`, [{ id: 'review-status/design', text: 'none' }])));
    const two = buildDesignPacket(input(site(`${OPEN}<ul><li>one counts, at length</li></ul></aside>`, [{ id: 'review-status/design', text: 'one counts' }])));
    if (!one.ok || !two.ok) throw new Error('packet refused');
    expect(two.sha256).toBe(one.sha256);
    expect(one.pages).toEqual(['index.html', 'sources/a.html']);
    expect(one.files).toEqual(['dossier.json', 'index.html', 'machine.json', 'sources/a.html']);
    const packet = JSON.parse(one.bytes);
    expect(packet.files.find((file: { path: string }) => file.path === 'machine.json').content).toBe(`${JSON.stringify({ format: 'polaris-dossier-local-machine-view/1', title: 'Kestrel', pages: ['index.html'] }, null, 2)}\n`);
    expect(packet).toMatchObject({ format: 'polaris-dossier-design-packet/1', kind: 'design', runId: 'run-x', pinnedRevision: 'a'.repeat(40) });
  });

  it('changes the packet for a change outside the region on any file', () => {
    const base = buildDesignPacket(input(site(`${OPEN}</aside>`, [])));
    const otherAudience = buildDesignPacket({ ...input(site(`${OPEN}</aside>`, [])), audience: 'Operators and integrators deploying Redis' });
    if (!base.ok || !otherAudience.ok) throw new Error('packet refused');
    expect(otherAudience.sha256).not.toBe(base.sha256);
    expect(JSON.parse(otherAudience.bytes).criteria).toContain('"Operators and integrators deploying Redis"');
    for (const [file, change] of [['index.html', (t: string) => t.replace('Overview.', 'Overview!')], ['dossier.json', (t: string) => t.replace('[]', '[1]')], ['machine.json', (t: string) => t.replace('Kestrel', 'Kestrel.')]] as const) {
      const files = site(`${OPEN}</aside>`, []);
      files.set(file, change(files.get(file)!));
      const changed = buildDesignPacket(input(files));
      expect(changed.ok && base.ok && changed.sha256 !== base.sha256, file).toBe(true);
    }
  });

  it('refuses a page without its region, a machine view without the member or out of the renderer\'s form, and a site with no machine view', () => {
    const noRegion = site(`${OPEN}</aside>`, []);
    noRegion.set('sources/a.html', page('<p>A.</p>', ''));
    expect(outsideRegion(noRegion)).toEqual({ ok: false, reason: 'sources/a.html does not hold exactly one review-status region' });
    const noMember = site(`${OPEN}</aside>`, []);
    noMember.set('machine.json', '{"title":"Kestrel"}\n');
    expect(outsideRegion(noMember)).toEqual({ ok: false, reason: 'machine.json is not a machine view with a reviewStatus member' });
    const compact = site(`${OPEN}</aside>`, []);
    compact.set('machine.json', `${JSON.stringify(JSON.parse(machine([])))}\n`);
    expect(outsideRegion(compact)).toEqual({ ok: false, reason: 'machine.json is not in the renderer\'s serialization' });
    const noMachine = site(`${OPEN}</aside>`, []);
    noMachine.delete('machine.json');
    expect(outsideRegion(noMachine)).toEqual({ ok: false, reason: 'the site has no machine.json' });
    expect(buildDesignPacket(input(noRegion))).toEqual({ ok: false, stage: 'region', reason: 'sources/a.html does not hold exactly one review-status region' });
  });
});

describe('readLatestSite', () => {
  const run = (): string => {
    const dir = tempDir('dossier-design-site-');
    return dir;
  };
  const write = (file: string, text: string | Uint8Array): void => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

  it('reads the highest-numbered site whole, by path within it, and nothing beside it', () => {
    const dir = run();
    write(path.join(dir, 'site', '2', 'index.html'), 'two');
    write(path.join(dir, 'site', '10', 'index.html'), 'ten');
    write(path.join(dir, 'site', '10', 'sources', 'a.html'), 'a');
    write(path.join(dir, 'site', '.partial-ab', 'index.html'), 'partial');
    const read = readLatestSite(dir);
    expect(read).toMatchObject({ ok: true, number: 10, directory: path.join(dir, 'site', '10') });
    expect(read.ok && [...read.files]).toEqual([['index.html', 'ten'], ['sources/a.html', 'a']]);
  });

  it('refuses no site, a file the renderer would not write, and text that is not UTF-8', () => {
    const dir = run();
    expect(readLatestSite(dir)).toMatchObject({ ok: false });
    fs.mkdirSync(path.join(dir, 'site'));
    expect(readLatestSite(dir)).toEqual({ ok: false, reason: `no site has been rendered: run \`syzygy dossier render ${dir}\` first` });
    write(path.join(dir, 'site', '0', 'index.html'), new Uint8Array([0xff]));
    expect(readLatestSite(dir)).toEqual({ ok: false, reason: 'index.html in site 0 is not UTF-8 text' });
    write(path.join(dir, 'site', '1', 'a\\b.html'), 'x');
    expect(readLatestSite(dir)).toMatchObject({ ok: false, reason: 'a\\b.html in site 1 is not a path the renderer writes' });
  });

  it('refuses symlinked site directories, figure-ablation markers, and stripped-marker no-figures HTML pages', () => {
    const ext = tempDir('dossier-design-ext-');
    write(path.join(ext, 'index.html'), '<html><body>ok</body></html>');

    const symRoot = run();
    fs.symlinkSync(ext, path.join(symRoot, 'site'));
    expect(readLatestSite(symRoot)).toMatchObject({ ok: false });

    const symChild = run();
    fs.mkdirSync(path.join(symChild, 'site'), { recursive: true });
    fs.symlinkSync(ext, path.join(symChild, 'site', '0'));
    expect(readLatestSite(symChild)).toMatchObject({ ok: false, reason: 'site 0 is not a real directory' });

    const built = buildNoFiguresVariant({
      subject: { corpusId: 'C01', repository: 'https://github.com/redis/redis', commit: '498ecd0d6d007db11ddb3aea9428552598a78622' },
      pages: { 'index.html': '<!doctype html><html><head></head><body><main><figure><figcaption>x</figcaption></figure></main></body></html>' },
    });
    if (!built.ok) throw new Error(built.refusals.join('; '));

    const markerSite = run();
    write(path.join(markerSite, 'site', '0', 'index.html'), '<html><body>clean</body></html>');
    write(path.join(markerSite, 'site', '0', FIGURE_ABLATION_MARKER_FILE), built.markerJson);
    const markerRead = readLatestSite(markerSite);
    expect(markerRead.ok).toBe(false);
    if (!markerRead.ok) expect(markerRead.reason).toContain('figure-ablation');

    const htmlOnlySite = run();
    write(path.join(htmlOnlySite, 'site', '0', 'index.html'), built.files.get('index.html')!);
    const htmlOnlyRead = readLatestSite(htmlOnlySite);
    expect(htmlOnlyRead.ok).toBe(false);
    if (!htmlOnlyRead.ok) expect(htmlOnlyRead.reason).toContain('HTML marker');
  });
});

describe('designCriteria', () => {
  it('flags status-like colour on navigation items (syzygy-ea4w.9)', () => {
    expect(designCriteria('/run', 'an operator').join('\n')).toContain(
      'Flag status-like colour on navigation items (such as coloured dots or status indicators on sidebar links) as a finding against the page.',
    );
  });
});

// syzygy-5dhm.150 (REQ-polaris-generation-034 version 2.121): the rendered-design review turns each purpose or limits gap of the review
// page's question-kind coverage group into an advisory finding. Expected values are literals, never read from the module.
describe('the question-kind gap criterion', () => {
  const GAP_CRITERION_START = 'Question kinds: the Review page\'s "Question kinds per major unit" group names, for each major unit, the kinds of newcomer question no place of the dossier answers. For each purpose or limits gap it names, give one advisory finding against index.html, deficient subject understanding, whose message begins "question-kind gap:"';
  const REVIEW_WITH_GROUP = page('<section id="review-top-units"><h2>Top units</h2></section><section id="review-question-kinds"><h2>Question kinds per major unit</h2><p>10 of 18 pairs of a major unit and a question kind are answered by some place of the reading content; 8 are coverage gaps.</p></section>');
  const REVIEW_WITHOUT_GROUP = page('<section id="review-top-units"><h2>Top units</h2></section>');
  const files = (review: string | undefined): Map<string, string> => new Map([
    ['index.html', page('<p>Overview.</p>')], ...(review === undefined ? [] : [['review.html', review] as [string, string]]),
    ['dossier.json', '{"pages":[]}\n'], ['machine.json', machine([])],
  ]);
  const input = (site: ReadonlyMap<string, string>) => ({ run: '/state/run-x', runId: 'run-x', pinnedRevision: 'a'.repeat(40), audience: 'an operator', files: site });
  const criteriaOf = (site: ReadonlyMap<string, string>): readonly string[] => {
    const built = buildDesignPacket(input(site));
    if (!built.ok) throw new Error(built.reason);
    return (JSON.parse(built.bytes) as { criteria: string[] }).criteria;
  };

  it('is carried, once and before the pages instruction, when the review page states the group', () => {
    const criteria = criteriaOf(files(REVIEW_WITH_GROUP));
    const at = criteria.findIndex((line) => line.startsWith(GAP_CRITERION_START));
    expect(at).toBeGreaterThan(-1);
    expect(criteria.filter((line) => line.startsWith('Question kinds:'))).toHaveLength(1);
    expect(criteria[at + 1]!.startsWith('Pages: for every HTML page of the packet')).toBe(true);
    expect(criteria[at]).toContain('Never make such a finding blocking');
    expect(criteria[at]).toContain('When the group says the coverage is Unknown, give no such finding.');
    expect(criteria[at]).toContain('citing a file inside it');
  });

  it('is absent, and every other criterion byte unchanged, when the review page has no such group or there is no review page', () => {
    const without = criteriaOf(files(REVIEW_WITHOUT_GROUP));
    const none = criteriaOf(files(undefined));
    expect(without.some((line) => line.startsWith('Question kinds:'))).toBe(false);
    expect(none).toEqual(without);
    expect(criteriaOf(files(REVIEW_WITH_GROUP)).filter((line) => !line.startsWith('Question kinds:'))).toEqual(without);
    expect(designCriteria('/state/run-x', 'an operator')).toEqual(without);
  });

  it('reads only the review page, and only the group\'s own id attribute', () => {
    // The group's heading as prose, or its id on another page, is not the group.
    const prose = page('<p>The Question kinds per major unit group, id review-question-kinds, is described here.</p>');
    expect(criteriaOf(files(prose)).some((line) => line.startsWith('Question kinds:'))).toBe(false);
    const elsewhere = new Map([...files(REVIEW_WITHOUT_GROUP), ['sources/a.html', page('<section id="review-question-kinds"></section>')]]);
    expect(criteriaOf(elsewhere).some((line) => line.startsWith('Question kinds:'))).toBe(false);
  });

  it('changes the packet digest only for a packet whose review page states the group', () => {
    const a = buildDesignPacket(input(files(REVIEW_WITHOUT_GROUP)));
    const b = buildDesignPacket(input(files(REVIEW_WITH_GROUP)));
    expect(a.ok && b.ok && a.sha256 !== b.sha256).toBe(true);
  });
});
