/**
 * The one shape vocabulary of the dossier's figures (REQ-polaris-generation-034 version 2.108, R11 S4): a model element's type names
 * exactly one shape, in every figure kind that draws model elements (a graph view and a containment), and each figure's shape legend is
 * generated from this table for the shapes that figure draws. Every emitter in `diagram-layout.ts` draws a box's outline through
 * `shapeOutline`, so no figure can draw a shape this table, and so its legend, does not name.
 *
 * Each shape fits the box's own bounds, so no layout moves. Every outline is a `<rect>` or a `<path>` inside `assertInertSvg`'s allow-list,
 * a direct child of its `g.node`, so it keeps its marking's line style (solid, dashed, dotted). The one exception is the external
 * system's frame, a dash-dot line that is the shape itself and claims nothing; the box inside it carries the marking.
 *
 * An untyped box (a figure that is no model view, a derived figure, a computed map, a base element) draws the `box` shape byte for byte
 * as every figure drew before version 2.108, so those figures and the provider mode's figures are unchanged.
 */

/** The shapes, in legend order. */
export const SHAPES = Object.freeze(['cut-corner', 'folder', 'banded', 'box', 'pill', 'hexagon', 'cylinder', 'frame', 'shouldered'] as const);
export type ShapeName = typeof SHAPES[number];

/** The nine element types of a v12 model (`ELEMENT_TYPES`, draft schema), each to its one shape. */
export const ELEMENT_SHAPES: Readonly<Record<string, ShapeName>> = Object.freeze({
  system: 'cut-corner',
  directory: 'folder',
  package: 'banded',
  module: 'box',
  service: 'pill',
  job: 'hexagon',
  store: 'cylinder',
  external: 'frame',
  person: 'shouldered',
});

/** The legend's words for each shape: the shape, then the element type it stands for. */
export const SHAPE_WORDS: Readonly<Record<ShapeName, string>> = Object.freeze({
  'cut-corner': 'Cut-corner box: a system',
  folder: 'Tabbed folder: a directory',
  banded: 'Banded box: a package',
  box: 'Rounded box: a module',
  pill: 'Pill: a service',
  hexagon: 'Hexagon: a job',
  cylinder: 'Cylinder: a store',
  frame: 'Box in a dash-dot frame: an external system',
  shouldered: 'Round-shouldered box: a person',
});

/** The shape an element type draws, or undefined for a type outside the table (an untyped box). */
export const shapeOfType = (type: string | undefined): ShapeName | undefined =>
  (type !== undefined && Object.hasOwn(ELEMENT_SHAPES, type) ? ELEMENT_SHAPES[type] : undefined);

import { DOSSIER_STYLE as tokens } from './dossier-style-tokens.js';

const num = (value: number): string => String(Math.round(value * 10) / 10);
const FRAME_GAP = 5;

/** A box's outline in the shape named, at `x`, `y`, `width` by `height`. `undefined` and `box` draw the one rounded `<rect>` every figure
 * drew before version 2.108, byte for byte; every other shape carries `class="shape-<name>"`. */
export function shapeOutline(shape: ShapeName | undefined, x: number, y: number, width: number, height: number): string {
  const right = x + width, bottom = y + height;
  const path = (name: ShapeName, d: string): string => `<path class="shape-${name}" d="${d}"/>`;
  switch (shape) {
    case undefined:
    case 'box':
      return `<rect x="${num(x)}" y="${num(y)}" width="${width}" height="${height}" rx="6"/>`;
    case 'pill':
      return `<rect class="shape-pill" x="${num(x)}" y="${num(y)}" width="${width}" height="${height}" rx="${num(Math.min(28, height / 2, width / 2))}"/>`;
    case 'cut-corner': {
      const c = Math.min(10, width / 4, height / 4);
      return path(shape, `M ${num(x + c)} ${num(y)} H ${num(right - c)} L ${num(right)} ${num(y + c)} V ${num(bottom - c)} L ${num(right - c)} ${num(bottom)} H ${num(x + c)} L ${num(x)} ${num(bottom - c)} V ${num(y + c)} Z`);
    }
    case 'folder': {
      const tab = Math.min(8, height / 5), tabWidth = Math.min(48, width / 3);
      return path(shape, `M ${num(x)} ${num(y)} H ${num(x + tabWidth)} L ${num(x + tabWidth + tab)} ${num(y + tab)} H ${num(right)} V ${num(bottom)} H ${num(x)} Z`);
    }
    case 'banded': {
      const band = Math.min(6, height / 5);
      return path(shape, `M ${num(x)} ${num(y)} H ${num(right)} V ${num(bottom)} H ${num(x)} Z M ${num(x)} ${num(y + band)} H ${num(right)}`);
    }
    case 'hexagon': {
      // At most 8 px, inside a containment's 12 px child inset, so a group's children never cross its sides (R-SHAPE-VOCABULARY-1 F1).
      const c = Math.min(8, width / 6, height / 2);
      const middle = y + height / 2;
      return path(shape, `M ${num(x + c)} ${num(y)} H ${num(right - c)} L ${num(right)} ${num(middle)} L ${num(right - c)} ${num(bottom)} H ${num(x + c)} L ${num(x)} ${num(middle)} Z`);
    }
    case 'cylinder': {
      // Each arc is two quarter arcs, so every extreme point of the outline is a path endpoint (`outlineBounds`).
      const r = Math.min(8, height / 6), rx = width / 2, middle = x + width / 2;
      const arc = (sweep: 0 | 1, toX: number, toY: number): string => `A ${num(rx)} ${num(r)} 0 0 ${sweep} ${num(toX)} ${num(toY)}`;
      return path(shape, `M ${num(x)} ${num(y + r)} ${arc(1, middle, y)} ${arc(1, right, y + r)} V ${num(bottom - r)} ${arc(1, middle, bottom)} ${arc(1, x, bottom - r)} Z`
        + ` M ${num(x)} ${num(y + r)} ${arc(0, middle, y + 2 * r)} ${arc(0, right, y + r)}`);
    }
    case 'frame':
      return path(shape, `M ${num(x)} ${num(y)} H ${num(right)} V ${num(bottom)} H ${num(x)} Z`)
        + `<rect x="${num(x + FRAME_GAP)}" y="${num(y + FRAME_GAP)}" width="${num(width - 2 * FRAME_GAP)}" height="${num(height - 2 * FRAME_GAP)}" rx="4"/>`;
    case 'shouldered': {
      const r = Math.min(16, height / 2, width / 2);
      return path(shape, `M ${num(x)} ${num(bottom)} V ${num(y + r)} A ${num(r)} ${num(r)} 0 0 1 ${num(x + r)} ${num(y)} H ${num(right - r)} A ${num(r)} ${num(r)} 0 0 1 ${num(right)} ${num(y + r)} V ${num(bottom)} Z`);
    }
  }
}

/** An outline's bounds: a `<rect>`'s own, or the extremes of a shape path's endpoints, which every shape above passes through. The
 * frame's bounds are its outer path's, the first element of its outline. */
export function outlineBounds(outline: string): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
  const rect = /^<rect(?: class="[^"]*")? x="([^"]*)" y="([^"]*)" width="([^"]*)" height="([^"]*)"/u.exec(outline);
  if (rect !== null) return { x: Number(rect[1]), y: Number(rect[2]), width: Number(rect[3]), height: Number(rect[4]) };
  const d = /^<path class="shape-[a-z-]+" d="([^"]*)"/u.exec(outline);
  if (d === null) throw new Error('not an outline');
  const xs: number[] = [], ys: number[] = [], words = d[1]!.split(' ');
  for (let i = 0; i < words.length;) {
    const command = words[i++];
    if (command === 'M' || command === 'L') { xs.push(Number(words[i++])); ys.push(Number(words[i++])); }
    else if (command === 'H') xs.push(Number(words[i++]));
    else if (command === 'V') ys.push(Number(words[i++]));
    else if (command === 'A') { i += 5; xs.push(Number(words[i++])); ys.push(Number(words[i++])); }
  }
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  return { x: left, y: top, width: Math.round((Math.max(...xs) - left) * 10) / 10, height: Math.round((Math.max(...ys) - top) * 10) / 10 };
}

/** The shapes `drawn` holds, once each, in legend order. */
export const shapesDrawn = (drawn: readonly (ShapeName | undefined)[]): readonly ShapeName[] => SHAPES.filter(shape => drawn.includes(shape));

/** A figure's shape legend: one entry for each shape it draws, in legend order, each with a sample drawn by `shapeOutline` and the words
 * the table gives it. Empty where the figure draws no shape but the plain box, whose meaning every figure has always had: such a figure,
 * and so a draft migrated to a model with no unit, keeps its bytes. */
export function shapeLegend(drawn: readonly (ShapeName | undefined)[]): string {
  const shapes = shapesDrawn(drawn);
  if (shapes.every(shape => shape === 'box')) return '';
  const sample = (shape: ShapeName): string =>
    `<span class="shape-sample" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 22" width="36" height="22">${shapeOutline(shape, 1, 1, 34, 20)}</svg></span>`;
  return `<ul class="diagram-legend shape-legend" aria-label="Shapes">${shapes.map(shape => `<li data-shape="${shape}">${sample(shape)}${SHAPE_WORDS[shape]}</li>`).join('')}</ul>`;
}

/** The rules a page drawing a typed shape carries: a path outline is filled and stroked like a box, the external frame is dash-dot
 * whatever its marking, and a sample sits on the legend's line. Every visual value is a dossier token. */
export const SHAPE_CSS = `svg path[class^="shape-"]{fill:var(--panel-raised);stroke:var(--accent);stroke-width:${tokens.line.svgLabel}}`
  + '.diagram-scroll svg path[class^="shape-"]{fill:var(--accent-tint);stroke:var(--accent)}'
  + `svg .node>path.shape-frame,svg path.shape-frame{fill:none;stroke-dasharray:${tokens.line.svgFrameDash}}`
  + `.diagram-scroll g.node:hover path[class^="shape-"]{stroke-width:${tokens.line.svgEmphasis}}`
  + `.shape-sample{display:inline-block;vertical-align:middle;margin-right:${tokens.spacing.labelGap}}.shape-sample svg{display:block}`
  // A containment's shape legend sits in its forms box after the drawing, and hides with it where the outline form shows (F2).
  + tokens.containmentFormWidths.map(w => `@container (width < ${w}px){.figure-forms[data-figure-width="${w}"]>.shape-legend{display:none}}`).join('');
