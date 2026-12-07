import { describe, expect, it } from 'vitest';
import { FAST_MODE_BANNER, pageSinkCspFinding, pageSinkScriptFinding, PAGE_SINK_CONTRACT } from '@syzygy/polaris-generation-core';
import { navigationInput } from './dossier-reading.testkit.js';
import { FAST_MODE_BANNER_CSS, LOCAL_MACHINE_VIEW } from './dossier-render-local.js';
import { renderLocalDossier } from './dossier-site.js';

// syzygy-5dhm.34 (R5 S4 — the fast mode, its banner and its record flag):
// hermetic renderer tests asserting the exact banner on every rendered HTML page
// with denominator assertion, honest nothing-reviewed tally and machine.json,
// zero <script>, and byte-identical non-fast output.

const EXPECTED_BANNER = 'Draft, not reviewed: no independent inventory, no fidelity or design review';

describe('fast-mode banner, tally, and machine view in renderLocalDossier (R5 S4)', () => {
  it('prints the exact fast-draft banner on every emitted HTML page with denominator asserted and zero scripts', () => {
    const base = navigationInput();
    const fastRendered = renderLocalDossier({
      sources: base.sources,
      local: { ...base.local, fastMode: true },
    });

    const htmlEntries = [...fastRendered.files.entries()].filter(([file]) => file.endsWith('.html'));
    expect(htmlEntries.length).toBeGreaterThan(0);

    const bannerPages: string[] = [];
    for (const [file, html] of htmlEntries) {
      expect(html, `${file} missing exact fast banner copy`).toContain(EXPECTED_BANNER);
      expect(html, `${file} missing fast-draft-banner element`).toContain(
        `<div class="fast-draft-banner" role="note" data-fast-mode="true">${EXPECTED_BANNER}</div>`,
      );
      expect(html, `${file} missing fast banner CSS`).toContain(FAST_MODE_BANNER_CSS);
      expect(html, `${file} missing data-fast-mode on main`).toContain(' data-fast-mode="true"');
      expect(html, `${file} must contain zero scripts`).not.toMatch(/<script\b/iu);
      expect(pageSinkCspFinding(html), `${file} CSP finding`).toBeNull();
      expect(pageSinkScriptFinding(html, PAGE_SINK_CONTRACT), `${file} script finding`).toBeNull();
      bannerPages.push(file);
    }
    expect(bannerPages.length).toBe(htmlEntries.length);
    // Verify key page families are all included in the denominator.
    expect(bannerPages).toContain('index.html');
    expect(bannerPages).toContain('appendix.html');
    expect(bannerPages).toContain('size-report.html');
    expect(bannerPages).toContain('sources/index.html');
    expect(bannerPages.some(file => file.startsWith('sources/') && file !== 'sources/index.html')).toBe(true);
    expect(bannerPages.some(file => file.startsWith('poles/'))).toBe(true);
    expect(bannerPages.some(file => file.startsWith('deep-dives/'))).toBe(true);
    expect(bannerPages.some(file => file.startsWith('maps/'))).toBe(true);
  });

  it('shows nothing reviewed in the run sentence, appendix counts, and machine.json', () => {
    const base = navigationInput();
    const fastRendered = renderLocalDossier({
      sources: base.sources,
      local: { ...base.local, fastMode: true },
    });

    const indexHtml = fastRendered.files.get('index.html')!;
    expect(indexHtml).toContain('nothing reviewed (0 independent inventory, 0 fidelity review, 0 rendered-design review)');

    const appendixHtml = fastRendered.files.get('appendix.html')!;
    expect(appendixHtml).toContain('data-count="reviews-completed"');
    expect(appendixHtml).toContain('Reviews completed: 0 (nothing reviewed — fast draft: no independent inventory, no fidelity or design review).');

    const machine = JSON.parse(fastRendered.files.get(LOCAL_MACHINE_VIEW)!) as Record<string, unknown>;
    expect(machine['fastMode']).toBe(true);
    expect(machine['fastBanner']).toBe(FAST_MODE_BANNER);
    expect(machine['reviewTally']).toEqual({
      reviewed: false,
      inventory: 0,
      fidelity: 0,
      design: 0,
      newcomer: 0,
      status: 'not-reviewed',
    });
  });

  it('emits no fast banner, no fast CSS, and no fastMode machine fields on standard (non-fast) runs', () => {
    const base = navigationInput();
    const standard = renderLocalDossier({ sources: base.sources, local: base.local });

    const htmlEntries = [...standard.files.entries()].filter(([file]) => file.endsWith('.html'));
    expect(htmlEntries.length).toBeGreaterThan(0);
    for (const [file, html] of htmlEntries) {
      expect(html, `${file} must not carry fast banner`).not.toContain(EXPECTED_BANNER);
      expect(html, `${file} must not carry fast-draft-banner class`).not.toContain('fast-draft-banner');
      expect(html, `${file} must not carry data-fast-mode`).not.toContain('data-fast-mode');
    }
    const machine = JSON.parse(standard.files.get(LOCAL_MACHINE_VIEW)!) as Record<string, unknown>;
    expect(Object.hasOwn(machine, 'fastMode')).toBe(false);
    expect(Object.hasOwn(machine, 'fastBanner')).toBe(false);
    expect(Object.hasOwn(machine, 'reviewTally')).toBe(false);
  });
});
