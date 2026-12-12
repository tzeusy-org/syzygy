// A layout capture (A-453): the text rendering of one captured view, read from the browser's DOM snapshot of the laid-out page.
// It names what the view shows: each visible element and run of text, in document order, with its box in the viewport, its
// computed font size and colours, and the text itself. It is text, so it passes the run's generated-text screen like every other
// file of the coach's packet; no image of the page is made or sent (whether one may be is the owner's question, syzygy-p7je).
//
// Pure: it reads the snapshot `DOMSnapshot.captureSnapshot` returns, asked for `LAYOUT_STYLES` in that order, and nothing else.
import { LAYOUT_CAPTURE_FORMAT, VIEWPORTS, viewName, type CaptureTarget } from '@syzygy/polaris-explanation';

/** The computed styles the snapshot is asked for, in the order its style lists hold them. */
export const LAYOUT_STYLES = ['font-size', 'color', 'background-color', 'fill', 'stroke', 'visibility', 'opacity'] as const;

/** The most elements and text runs one layout capture holds; past it the capture says how many it left out. */
export const LAYOUT_ENTRY_LIMIT = 2_000;

const TRANSPARENT = 'rgba(0, 0, 0, 0)';
const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

/** One entry of a layout capture: an element, or a run of text, with its box in the viewport as [x, y, width, height]. */
export type LayoutEntry =
  | {
    readonly element: string;
    readonly id?: string;
    /** The element carries `data-pex-figure`: the shell reads it as a figure (`publication.ts`), so an `svg` within it is a
     * figure's drawing (syzygy-x0j4.34, after the #1236 review's N1). */
    readonly markedFigure?: true;
    readonly depth: number;
    readonly box: readonly [number, number, number, number];
    readonly fontSize: string;
    readonly color: string;
    readonly background?: string;
    readonly fill?: string;
    readonly stroke?: string;
  }
  | {
    readonly text: string;
    readonly depth: number;
    readonly box: readonly [number, number, number, number];
    readonly fontSize: string;
    readonly color: string;
  };

const record = (value: unknown): Record<string, unknown> | undefined => (typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined);
const numbers = (value: unknown): number[] | undefined => (Array.isArray(value) && value.every((entry) => typeof entry === 'number') ? value as number[] : undefined);
const lists = (value: unknown): number[][] | undefined => (Array.isArray(value) && value.every((entry) => numbers(entry) !== undefined) ? value as number[][] : undefined);

/** The layout capture of `target` from the snapshot of its page, as text; throws, saying why, when the snapshot is not one. */
export function layoutCapture(target: CaptureTarget, snapshot: Record<string, unknown>): string {
  const strings = snapshot['strings'];
  const documents = snapshot['documents'];
  if (!Array.isArray(strings) || !strings.every((entry) => typeof entry === 'string') || !Array.isArray(documents)) {
    throw new Error('the browser returned no snapshot of the page');
  }
  const text = (index: number | undefined): string => (index === undefined || index < 0 ? '' : String(strings[index] ?? ''));
  const document = record(documents[0]);
  const nodes = record(document?.['nodes']);
  const layout = record(document?.['layout']);
  const parents = numbers(nodes?.['parentIndex']);
  const types = numbers(nodes?.['nodeType']);
  const names = numbers(nodes?.['nodeName']);
  const attributes = lists(nodes?.['attributes']);
  const indices = numbers(layout?.['nodeIndex']);
  const styles = lists(layout?.['styles']);
  const bounds = lists(layout?.['bounds']);
  const runs = numbers(layout?.['text']);
  if (document === undefined || parents === undefined || types === undefined || names === undefined || attributes === undefined
    || indices === undefined || styles === undefined || bounds === undefined || runs === undefined) {
    throw new Error('the browser returned a snapshot of the page in a shape the command does not read');
  }
  const scrollX = typeof document['scrollOffsetX'] === 'number' ? document['scrollOffsetX'] : 0;
  const scrollY = typeof document['scrollOffsetY'] === 'number' ? document['scrollOffsetY'] : 0;
  const viewport = VIEWPORTS[target.viewport];
  // Depth below <body>: the body itself is 0. A node outside the body (the head, the root) is not shown.
  const depthOf = (node: number): number | undefined => {
    let depth = 0;
    for (let at = node; at >= 0; at = parents[at] ?? -1) {
      if (types[at] === ELEMENT_NODE && text(names[at]) === 'BODY') return depth;
      depth += 1;
    }
    return undefined;
  };
  const entries: LayoutEntry[] = [];
  let left = 0;
  indices.forEach((node, at) => {
    const [x = 0, y = 0, width = 0, height = 0] = bounds[at] ?? [];
    const [fontSize, color, background, fill, stroke, visibility, opacity] = (styles[at] ?? []).map((index) => text(index));
    const depth = depthOf(node);
    const box: [number, number, number, number] = [Math.round(x - scrollX), Math.round(y - scrollY), Math.round(width), Math.round(height)];
    const visible = depth !== undefined && visibility !== 'hidden' && opacity !== '0' && width > 0 && height > 0
      && box[0] < viewport.width && box[1] < viewport.height && box[0] + box[2] > 0 && box[1] + box[3] > 0;
    if (!visible || depth === undefined) return;
    if (entries.length >= LAYOUT_ENTRY_LIMIT) {
      left += 1;
      return;
    }
    const base = { depth, box, fontSize: fontSize ?? '', color: color ?? '' };
    if (types[node] === TEXT_NODE) {
      const run = text(runs[at]).replace(/\s+/gu, ' ');
      if (run.trim() !== '') entries.push({ text: run, ...base });
      return;
    }
    if (types[node] !== ELEMENT_NODE) return;
    const name = text(names[node]);
    const pairs = attributes[node] ?? [];
    let id: string | undefined;
    let markedFigure = false;
    for (let pair = 0; pair + 1 < pairs.length; pair += 2) {
      const attribute = text(pairs[pair]);
      if (attribute === 'id') id = text(pairs[pair + 1]);
      if (attribute === 'data-pex-figure') markedFigure = true;
    }
    // An SVG element's name keeps its case; an HTML element's comes upper case and is shown lower case.
    const svg = name !== name.toUpperCase();
    entries.push({
      element: svg ? name : name.toLowerCase(),
      ...(id === undefined ? {} : { id }),
      ...(markedFigure && !svg ? { markedFigure: true as const } : {}),
      ...base,
      ...(background !== undefined && background !== TRANSPARENT ? { background } : {}),
      ...(svg && fill !== undefined ? { fill } : {}),
      ...(svg && stroke !== undefined && stroke !== 'none' ? { stroke } : {}),
    });
  });
  return `${JSON.stringify({
    format: LAYOUT_CAPTURE_FORMAT,
    view: viewName(target),
    viewport: { name: target.viewport, ...viewport },
    scroll: { x: Math.round(scrollX), y: Math.round(scrollY) },
    elements: entries,
    ...(left === 0 ? {} : { leftOut: `${left} further visible entries, past the limit of ${LAYOUT_ENTRY_LIMIT}` }),
  }, null, 1)}\n`;
}
