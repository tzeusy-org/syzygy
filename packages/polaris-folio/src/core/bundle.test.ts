import { describe, expect, it } from 'vitest';
import { bundleAtlas, bundleFolio, serializeScriptJson, stripEditionGeometry } from './bundle.js';
import { findNodeOverlaps } from './layout.js';
import {
  makeSampleSources,
  makeValidEdition,
  PASS_THROUGH_SCREENER,
  SYNTHETIC_SECRET_SCREENER,
} from './fixtures.testkit.js';

describe('offline Folio and Atlas bundler (PFOL-REQ-005)', () => {
  it('bundles a coordinate-free edition deterministically with zero external requests and zero overlaps', () => {
    const edition = makeValidEdition();
    const sources = makeSampleSources();

    const r1 = bundleFolio(edition, sources, { screenText: SYNTHETIC_SECRET_SCREENER });
    const r2 = bundleFolio(edition, sources, { screenText: SYNTHETIC_SECRET_SCREENER });

    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;

    expect(r1.manifest.bundleDigest).toBe(r2.manifest.bundleDigest);
    expect(r1.files).toEqual(r2.files);
    expect(r1.manifest.stats.pinnedFiles).toBe(2);
    // VIS-2: without explicit provenance disclosure, unscreened-read history must be 'unknown' (never false).
    expect(r1.manifest.disclosure.authorReadUnscreenedTrackedFiles).toBe('unknown');

    // Every emitted asset must avoid loading external http(s) resources.
    for (const [name, content] of Object.entries(r1.files)) {
      if (name === 'manifest.json') continue;
      expect(content).not.toMatch(/https?:\/\//u);
    }

    // Auto-layout must have populated geometry on every graph diagram and map with zero overlaps.
    const d0 = r1.edition.scenes[0]!.diagram;
    expect(d0).toBeDefined();
    if (d0 && d0.kind !== 'sequence') {
      expect(findNodeOverlaps(d0.nodes, 1)).toEqual([]);
    }
    expect(r1.edition.map).toBeDefined();
    expect(findNodeOverlaps(r1.edition.map!.nodes, 1)).toEqual([]);
  });

  it('escapes </script> safely inside edition.js payload', () => {
    const serialized = serializeScriptJson({ danger: '</script><img src=x>' });
    expect(serialized).not.toContain('</script>');
    expect(serialized).toContain('\\u003c/script\\u003e');
  });

  it('refuses to emit a bundle when validation fails', () => {
    const broken = structuredClone(makeValidEdition());
    (broken.scenes[0]!.prose as string[])[0] = 'Contains SYNTH_SECRET_TOKEN_99999';
    const res = bundleFolio(broken, makeSampleSources(), { screenText: SYNTHETIC_SECRET_SCREENER });
    expect(res.ok).toBe(false);
  });

  it('renders an HTML-escaped Atlas collection linking multiple Folios', () => {
    const html = bundleAtlas({
      entries: [
        {
          slug: 'chi',
          name: 'go-chi/chi',
          tag: 'v5.2.5',
          commit: '3a33ba578e0d',
          tagline: 'Lightweight Go router <safe>',
          scenes: 8,
          anchors: 56,
          language: 'go',
        },
        {
          slug: 'p-queue',
          name: 'sindresorhus/p-queue',
          tag: 'v9.1.0',
          commit: '7f272ab5ff22',
          tagline: 'Promise queue with concurrency & rate limits',
          scenes: 6,
          anchors: 46,
          language: 'ts',
        },
      ],
    });
    expect(html).toContain('href="chi/index.html"');
    expect(html).toContain('href="p-queue/index.html"');
    expect(html).toContain('&lt;safe&gt;');
    expect(html).toContain('&amp; rate limits');
    expect(html).not.toMatch(/https?:\/\//u);
  });

  it('propagates collectionHref and disclosure metadata into manifest and edition.js', () => {
    const res = bundleFolio(makeValidEdition(), makeSampleSources(), {
      screenText: PASS_THROUGH_SCREENER,
      collectionHref: '../index.html',
      disclosure: {
        authorReadUnscreenedTrackedFiles: true,
        provider: 'claude-code',
        statement: 'Author read tracked repository files directly under D11.',
        withheldFiles: 1,
        redactedSpanFiles: 1,
      },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.edition.collectionHref).toBe('../index.html');
    expect(res.manifest.disclosure.authorReadUnscreenedTrackedFiles).toBe(true);
    expect(res.manifest.disclosure.withheldFiles).toBe(1);
    expect(res.files['edition.js']).toContain('claude-code');
  });

  it('refuses unsafe options.collectionHref, secrets in options.disclosure, and traversal slugs in bundleAtlas (F1, F2, N4)', () => {
    const badHref = bundleFolio(makeValidEdition(), makeSampleSources(), {
      screenText: SYNTHETIC_SECRET_SCREENER,
      collectionHref: 'javascript:alert(1)',
    });
    expect(badHref.ok).toBe(false);

    const badDisc = bundleFolio(makeValidEdition(), makeSampleSources(), {
      screenText: SYNTHETIC_SECRET_SCREENER,
      disclosure: {
        authorReadUnscreenedTrackedFiles: false,
        provider: null,
        statement: 'Leaked AKIAIOSFODNN7EXAMPLE in disclosure',
        withheldFiles: 0,
        redactedSpanFiles: 0,
      },
    });
    expect(badDisc.ok).toBe(false);
    if (!badDisc.ok) {
      expect(JSON.stringify(badDisc.diagnostics)).not.toContain('AKIAIOSFODNN7EXAMPLE');
    }

    expect(() =>
      bundleAtlas({
        entries: [{ slug: '..', name: 'x', commit: 'abc1234', tagline: 't', scenes: 1, anchors: 1, language: 'go' }],
      }),
    ).toThrow(/Unsafe atlas entry slug/u);
  });

  it('stripEditionGeometry strips generated coordinates so saved editions rebuild to the identical bundleDigest (ASR R1)', () => {
    const sources = makeSampleSources();
    const r1 = bundleFolio(makeValidEdition(), sources, { screenText: PASS_THROUGH_SCREENER });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;

    const { sources: _s, disclosure: _d, ...withLayout } = r1.edition;
    const stripped = stripEditionGeometry(withLayout);
    const r2 = bundleFolio(stripped, sources, { screenText: PASS_THROUGH_SCREENER });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.manifest.bundleDigest).toBe(r1.manifest.bundleDigest);
  });
});
