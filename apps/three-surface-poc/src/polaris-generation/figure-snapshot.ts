import type { DossierDraft } from '@syzygy/polaris-generation-core/live';
import { sha256 } from '@syzygy/support';
import type { BrowserPage } from '../cdp-browser.js';

/** Figure snapshots for the readability round trip (pursuit 2026-11-21 Q11 S5, syzygy-3efd.65). A dossier figure, drawn by the renderer
 * on its own page with the page's own stylesheet, is captured to a PNG, and its model (the boxes and arrows the draft gave it) is written
 * beside it, named by the PNG's SHA-256, so a reader's transcription of the image can be graded against what the figure holds
 * (`packages/polaris-dossier/src/figure-readability.ts`). This module renders nothing and sends nothing anywhere: the caller renders the
 * site, serves it to a local browser from disk, and keeps the files. No product page calls it. */

export const FIGURE_MODEL_FORMAT = 'polaris-figure-model/1';

export interface FigureShape {
  readonly figure: string;
  readonly boxes: readonly { readonly id: string; readonly label: string }[];
  readonly arrows: readonly { readonly id: string; readonly from: string; readonly to: string; readonly label: string }[];
}
export interface FigureModelRecord extends FigureShape { readonly format: typeof FIGURE_MODEL_FORMAT; readonly image: string }
export interface FigureClip { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** Each produced diagram of the draft, in draft order, as the boxes and arrows it holds; a diagram with any other disposition draws
 * nothing, so it has no figure to read. */
export function figureShapes(draft: Pick<DossierDraft, 'diagrams'>): FigureShape[] {
  return draft.diagrams.filter((d) => d.disposition.kind === 'produced').map((d) => ({
    figure: d.id,
    boxes: d.nodes.map((n) => ({ id: n.id, label: n.label })),
    arrows: d.edges.map((e) => ({ id: e.id, from: e.from, to: e.to, label: e.label })),
  }));
}

/** The figure's element id on its page: the renderer gives every operator-agent figure `figure-<diagram id>`. */
export const figureElementId = (figure: string): string => `figure-${figure}`;

/** The site page that draws `figure`: the first page, in path order, holding its element id; undefined when none does. */
export function figurePage(files: ReadonlyMap<string, string | Uint8Array>, figure: string): string | undefined {
  const needle = `id="${figureElementId(figure)}"`;
  return [...files.keys()].filter((path) => path.endsWith('.html')).sort().find((path) => {
    const body = files.get(path)!;
    return typeof body === 'string' && body.includes(needle);
  });
}

/** Page script (it runs in the browser harness only, never in a rendered page) giving the document-space box of the figure's drawn SVG,
 * widened by `margin` px a side and cut at the document's left and top edges, or null where the figure is absent or shows its text form instead. */
export const figureClipExpression = (figure: string, margin: number): string => `(() => {
  const figure = document.getElementById(${JSON.stringify(figureElementId(figure))});
  const svg = figure === null ? null : figure.querySelector('.diagram-scroll svg');
  if (svg === null || getComputedStyle(svg.closest('.diagram-scroll')).display === 'none') return null;
  const box = svg.getBoundingClientRect();
  const left = box.left + scrollX - ${margin}, top = box.top + scrollY - ${margin}, x = Math.max(0, left), y = Math.max(0, top);
  return { x, y, width: box.width + ${2 * margin} - (x - left), height: box.height + ${2 * margin} - (y - top) };
})()`;

/** Captures `figure` from the page already open: the PNG of its drawing, or undefined where the page shows no drawing of it. */
export async function captureFigure(page: BrowserPage, figure: string, margin = 16): Promise<Uint8Array | undefined> {
  const clip = await page.evaluate<FigureClip | null>(figureClipExpression(figure, margin));
  if (clip === null || clip.width <= 0 || clip.height <= 0) return undefined;
  return page.screenshot(clip);
}

/** The model record written beside a figure's PNG: its shape, named by the image's SHA-256. */
export const figureModelRecord = (shape: FigureShape, png: Uint8Array): FigureModelRecord => ({ format: FIGURE_MODEL_FORMAT, ...shape, image: sha256(png) });

/** One figure's snapshot: its PNG and model, or why there is none (no page draws it, or its page shows its text form at this width). */
export type FigureSnapshot =
  | { readonly figure: string; readonly page: string; readonly png: Uint8Array; readonly model: FigureModelRecord }
  | { readonly figure: string; readonly page: string | null; readonly missing: 'no-page' | 'not-drawn' };

/** Snapshots every figure in `shapes` from a site whose `files` are already written under the file URL `siteUrl` (ending in `/`), with
 * the page at `width` by 900 CSS pixels. Each page is opened from disk with its own CSP, so no script of its own runs. */
export async function snapshotFigures(page: BrowserPage, siteUrl: string, files: ReadonlyMap<string, string | Uint8Array>, shapes: readonly FigureShape[],
  width = 1440): Promise<FigureSnapshot[]> {
  const out: FigureSnapshot[] = [];
  await page.setViewport(width, 900);
  for (const shape of shapes) {
    const at = figurePage(files, shape.figure);
    if (at === undefined) { out.push({ figure: shape.figure, page: null, missing: 'no-page' }); continue; }
    await page.navigate(new URL(at, siteUrl).href);
    const png = await captureFigure(page, shape.figure);
    out.push(png === undefined ? { figure: shape.figure, page: at, missing: 'not-drawn' } : { figure: shape.figure, page: at, png, model: figureModelRecord(shape, png) });
  }
  return out;
}

/** A stored render input: a dossier's render input as JSON, each Map written as `{"$map": [[key, value], ...]}` (the local layer keeps
 * three: blocks, source anchors and citation lines). It lets a script re-render a committed figure with no run and no model. */
export const FIGURE_RENDER_INPUT_FORMAT = 'polaris-figure-render-input/1';

const encodeValue = (value: unknown): unknown => {
  if (value instanceof Map) return { $map: [...value].map(([k, v]) => [encodeValue(k), encodeValue(v)]) };
  if (Array.isArray(value)) return value.map(encodeValue);
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encodeValue(v)]));
  return value;
};
const decodeValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(decodeValue);
  if (value === null || typeof value !== 'object') return value;
  const entries = Object.entries(value);
  if (entries.length === 1 && entries[0]![0] === '$map') {
    const pairs = entries[0]![1];
    if (!Array.isArray(pairs) || !pairs.every((p) => Array.isArray(p) && p.length === 2)) throw new Error('figure render input: a $map is not a list of pairs');
    return new Map(pairs.map(([k, v]: [unknown, unknown]) => [decodeValue(k), decodeValue(v)]));
  }
  return Object.fromEntries(entries.map(([k, v]) => [k, decodeValue(v)]));
};

/** The stored text of `input`: one JSON document, one space of indent, ending in a newline. */
export const encodeRenderInput = (input: unknown): string => `${JSON.stringify({ format: FIGURE_RENDER_INPUT_FORMAT, input: encodeValue(input) }, null, 1)}\n`;

/** The render input a stored text holds; throws where the text is not one. The renderer checks the input itself. */
export function decodeRenderInput(text: string): unknown {
  const stored: unknown = JSON.parse(text);
  if (stored === null || typeof stored !== 'object' || Array.isArray(stored) || (stored as Record<string, unknown>)['format'] !== FIGURE_RENDER_INPUT_FORMAT) {
    throw new Error(`figure render input: format is not ${FIGURE_RENDER_INPUT_FORMAT}`);
  }
  return decodeValue((stored as Record<string, unknown>)['input']);
}
