// Deterministic offline bundler for Polaris Folio editions and multi-Folio Atlases.
// Validates fail-closed, runs auto-layout on all diagrams, computes SHA-256 digests, and
// produces a self-contained static directory with zero external network dependencies.
import { sha256 } from '@syzygy/support';
import {
  FOLIO_EDITION_VERSION,
  type AtlasEntry,
  type DiagramInput,
  type DisclosureRecord,
  type PinnedSourceFile,
  type PolarisFolioEdition,
  type PolarisFolioEditionInput,
  type ValidationDiagnostic,
  type ValidationStats,
} from './edition.js';
import { escapeHtml } from './highlight.js';
import { layoutDiagram, layoutModuleMap } from './layout.js';
import { renderFolioCss, renderFolioHtml, renderFolioJs } from './reader.js';
import {
  isSafeAtlasSlug,
  isSafeRelativeHref,
  screenValueTree,
  validateEdition,
  type ValidateEditionOptions,
} from './validate.js';

export interface FolioBundleFiles {
  readonly 'index.html': string;
  readonly 'polaris.css': string;
  readonly 'polaris.js': string;
  readonly 'edition.js': string;
  readonly 'manifest.json': string;
}

export interface FolioManifest {
  readonly schema: 'polaris-folio-manifest/v1';
  readonly editionVersion: typeof FOLIO_EDITION_VERSION;
  readonly subject: {
    readonly name: string;
    readonly shortName: string;
    readonly commit: string;
    readonly tag?: string;
    readonly language: string;
  };
  readonly stats: ValidationStats & { readonly pinnedFiles: number };
  readonly disclosure: DisclosureRecord;
  readonly files: Readonly<Record<string, { readonly bytes: number; readonly sha256: string }>>;
  readonly bundleDigest: string;
}

export interface BundleFolioOptions extends ValidateEditionOptions {
  readonly disclosure?: DisclosureRecord;
  readonly collectionHref?: string;
}

export type BundleFolioResult =
  | {
      readonly ok: true;
      readonly edition: PolarisFolioEdition;
      readonly manifest: FolioManifest;
      readonly files: FolioBundleFiles;
    }
  | {
      readonly ok: false;
      readonly diagnostics: readonly ValidationDiagnostic[];
    };

/** Serializes JSON for safe embedding inside a `<script>` payload (guards `</script>`, U+2028, U+2029). */
export function serializeScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</gu, '\\u003c')
    .replace(/>/gu, '\\u003e')
    .replace(/&/gu, '\\u0026')
    .replace(/\u2028/gu, '\\u2028')
    .replace(/\u2029/gu, '\\u2029');
}

const DEFAULT_DISCLOSURE: DisclosureRecord = {
  authorReadUnscreenedTrackedFiles: 'unknown',
  provider: null,
  statement:
    'Bundled from a supplied edition without recorded authoring provenance (whether the original author read unscreened tracked files is Unknown); all bundled sources and authored strings were screened fail-closed under SEC-5.',
  withheldFiles: 0,
  redactedSpanFiles: 0,
};

function layoutEdition(
  input: PolarisFolioEditionInput,
  sources: Readonly<Record<string, PinnedSourceFile>>,
  disclosure: DisclosureRecord,
  collectionHref?: string,
): PolarisFolioEdition {
  const sortedSources: Record<string, PinnedSourceFile> = Object.create(null);
  for (const key of Object.keys(sources).sort()) {
    sortedSources[key] = sources[key]!;
  }

  const effectiveCollectionHref = collectionHref ?? input.collectionHref;

  return {
    version: input.version,
    ...(effectiveCollectionHref !== undefined ? { collectionHref: effectiveCollectionHref } : {}),
    subject: input.subject,
    prelude: {
      example: input.prelude.example,
      beats: input.prelude.beats.map(({ diagram, ...rest }) => ({
        ...rest,
        ...(diagram !== undefined ? { diagram: layoutDiagram(diagram) } : {}),
      })),
    },
    groups: input.groups,
    scenes: input.scenes.map(({ diagram, ...rest }) => ({
      ...rest,
      ...(diagram !== undefined ? { diagram: layoutDiagram(diagram) } : {}),
    })),
    symbols: input.symbols ?? {},
    ...(input.map !== undefined ? { map: layoutModuleMap(input.map) } : {}),
    tensions: input.tensions ?? [],
    unknowns: input.unknowns ?? [],
    checks: input.checks ?? [],
    sources: sortedSources,
    disclosure,
  };
}

/** Strips generated diagram coordinates so saved editions remain coordinate-free and rebuild identically. */
export function stripEditionGeometry(edition: PolarisFolioEditionInput): PolarisFolioEditionInput {
  const stripNode = (n: Record<string, unknown>): Record<string, unknown> => {
    const out = { ...n };
    delete out['x'];
    delete out['y'];
    delete out['w'];
    delete out['h'];
    return out;
  };
  const stripEdge = (e: Record<string, unknown>): Record<string, unknown> => {
    const out = { ...e };
    delete out['curve'];
    delete out['backEdge'];
    delete out['skipEdge'];
    delete out['selfLoopSide'];
    delete out['selfLoopIndex'];
    delete out['path'];
    delete out['labelX'];
    delete out['labelY'];
    delete out['labelAnchor'];
    return out;
  };
  const stripDiagram = (d: DiagramInput): DiagramInput => {
    if (d.kind === 'sequence') {
      const { width: _w, participantW: _pw, colSpacing: _cs, padX: _px, ...rest } = d;
      return rest;
    }
    const raw = { ...(d as unknown as Record<string, unknown>) };
    delete raw['viewBox'];
    return {
      ...(raw as unknown as typeof d),
      nodes: d.nodes.map((n) => stripNode(n as unknown as Record<string, unknown>) as unknown as (typeof d.nodes)[number]),
      edges: d.edges.map((e) => stripEdge(e as unknown as Record<string, unknown>) as unknown as (typeof d.edges)[number]),
    };
  };

  return {
    ...edition,
    prelude: {
      ...edition.prelude,
      beats: edition.prelude.beats.map(({ diagram, ...rest }) => ({
        ...rest,
        ...(diagram !== undefined ? { diagram: stripDiagram(diagram) } : {}),
      })),
    },
    scenes: edition.scenes.map(({ diagram, ...rest }) => ({
      ...rest,
      ...(diagram !== undefined ? { diagram: stripDiagram(diagram) } : {}),
    })),
    ...(edition.map !== undefined
      ? {
          map: (() => {
            const raw = { ...(edition.map! as unknown as Record<string, unknown>) };
            delete raw['viewBox'];
            return {
              ...(raw as unknown as typeof edition.map),
              nodes: edition.map!.nodes.map((n) => stripNode(n as unknown as Record<string, unknown>) as unknown as (typeof edition.map.nodes)[number]),
              edges: edition.map!.edges.map((e) => stripEdge(e as unknown as Record<string, unknown>) as unknown as (typeof edition.map.edges)[number]),
            };
          })(),
        }
      : {}),
  };
}

export function bundleFolio(
  rawEdition: unknown,
  sources: Readonly<Record<string, PinnedSourceFile>>,
  options: BundleFolioOptions = {},
): BundleFolioResult {
  const validation = validateEdition(rawEdition, sources, options);
  if (!validation.ok) {
    return { ok: false, diagnostics: validation.diagnostics };
  }

  if (options.collectionHref !== undefined && !isSafeRelativeHref(options.collectionHref)) {
    return {
      ok: false,
      diagnostics: [
        {
          code: 'schema-invalid',
          path: '$.options.collectionHref',
          message: 'collectionHref must be a safe relative path without a URI scheme',
        },
      ],
    };
  }

  const disclosure = options.disclosure ?? DEFAULT_DISCLOSURE;
  if (options.screenText !== undefined) {
    const optionScreen = screenValueTree(
      { collectionHref: options.collectionHref, disclosure },
      '$.options',
      options.screenText,
    );
    if (optionScreen.diagnostics.length > 0) {
      return { ok: false, diagnostics: optionScreen.diagnostics };
    }
  }

  const edition = layoutEdition(validation.edition, sources, disclosure, options.collectionHref);

  const indexHtml = renderFolioHtml(`${edition.subject.name} · Polaris`);
  const polarisCss = renderFolioCss();
  const polarisJs = renderFolioJs();
  const editionJs = `window.POLARIS_EDITION = ${serializeScriptJson(edition)};\n`;

  const assetEntries: readonly [keyof Omit<FolioBundleFiles, 'manifest.json'>, string][] = [
    ['edition.js', editionJs],
    ['index.html', indexHtml],
    ['polaris.css', polarisCss],
    ['polaris.js', polarisJs],
  ];

  const fileDigests: Record<string, { readonly bytes: number; readonly sha256: string }> = {};
  for (const [name, content] of assetEntries) {
    const bytes = new TextEncoder().encode(content);
    fileDigests[name] = {
      bytes: bytes.byteLength,
      sha256: sha256(bytes),
    };
  }

  const bundleDigest = sha256(
    assetEntries.map(([name]) => `${name}:${fileDigests[name]!.sha256}`).join('\n'),
  );

  const manifest: FolioManifest = {
    schema: 'polaris-folio-manifest/v1',
    editionVersion: FOLIO_EDITION_VERSION,
    subject: {
      name: edition.subject.name,
      shortName: edition.subject.shortName,
      commit: edition.subject.commit,
      ...(edition.subject.tag !== undefined ? { tag: edition.subject.tag } : {}),
      language: edition.subject.language,
    },
    stats: {
      ...validation.stats,
      pinnedFiles: Object.keys(edition.sources).length,
    },
    disclosure,
    files: fileDigests,
    bundleDigest,
  };

  const manifestJson = `${JSON.stringify(manifest, null, 2)}\n`;

  return {
    ok: true,
    edition,
    manifest,
    files: {
      'index.html': indexHtml,
      'polaris.css': polarisCss,
      'polaris.js': polarisJs,
      'edition.js': editionJs,
      'manifest.json': manifestJson,
    },
  };
}

export interface BundleAtlasOptions {
  readonly title?: string;
  readonly subtitle?: string;
  readonly entries: readonly AtlasEntry[];
}

export function bundleAtlas(options: BundleAtlasOptions): string {
  const title = options.title ?? 'Polaris Folios';
  const subtitle = options.subtitle ?? 'Interactive, source-grounded readings built from one shared offline reader.';

  const rows = options.entries
    .map((item) => {
      if (!isSafeAtlasSlug(item.slug)) {
        throw new Error(`Unsafe atlas entry slug: ${JSON.stringify(item.slug)}`);
      }
      const safeSlug = encodeURIComponent(item.slug);
      const tagPart = item.tag !== undefined && item.tag.length > 0 ? `${item.tag} · ` : '';
      const meta = `${tagPart}${item.commit.slice(0, 7)} · ${item.language} · ${item.scenes} scenes · ${item.anchors} verified anchors`;
      return `      <a class="folio-row" href="${safeSlug}/index.html">
        <div class="row-top">
          <span class="row-name">${escapeHtml(item.name)}</span>
          <span class="row-meta">${escapeHtml(meta)}</span>
        </div>
        <p class="row-desc">${escapeHtml(item.tagline)}</p>
      </a>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      --paper: #faf7f0; --ink: #17160f; --soft: #3d3a32; --muted: #6d665a;
      --hair: #dcd5c6; --rubric: #b32b16;
      --serif: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif;
      --mono: "JetBrains Mono", "SFMono-Regular", ui-monospace, Menlo, monospace;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0; background: var(--paper); color: var(--ink);
      font: 17px/1.6 var(--serif); padding: clamp(32px, 7vh, 72px) 24px;
    }
    main { max-width: 720px; margin: 0 auto; }
    h1 { font: 400 clamp(30px, 4vw, 44px)/1.1 var(--serif); letter-spacing: -0.02em; margin: 0 0 10px; }
    .sub { color: var(--soft); margin: 0 0 36px; }
    .folio-row {
      display: block; text-decoration: none; color: inherit;
      border-top: 1px solid var(--hair); padding: 20px 0;
    }
    .folio-row:last-child { border-bottom: 1px solid var(--hair); }
    .folio-row:hover .row-name { color: var(--rubric); }
    .row-top { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; flex-wrap: wrap; }
    .row-name { font: 400 1.35rem/1.2 var(--serif); }
    .row-meta { font: 11.5px/1.2 var(--mono); color: var(--muted); }
    .row-desc { margin: 8px 0 0; color: var(--soft); font-size: 0.98rem; }
  </style>
</head>
<body>
  <main>
    <h1>${escapeHtml(title)}</h1>
    <p class="sub">${escapeHtml(subtitle)}</p>
${rows}
  </main>
</body>
</html>
`;
}
