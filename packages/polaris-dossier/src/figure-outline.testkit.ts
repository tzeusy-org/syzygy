/**
 * Test support for figures drawn with the shape vocabulary (REQ-polaris-generation-034 version 2.103). A model element's box is drawn in
 * its type's shape, at the bounds the plain box had, so a test about a figure's layout reads an outline's bounds whatever its shape, and a
 * parity test compares two drawings with every outline written as its bounds and the shape legend left out.
 */

/** Every node outline a drawing holds, after its `<title>`: the plain box, a pill, a framed box (its frame then its box) or a shape path. */
const OUTLINE = /<\/title>(<rect (?:class="shape-pill" )?x="[^"]*" y="[^"]*" width="[^"]*" height="[^"]*" rx="[^"]*"\/>|<path class="shape-frame" d="[^"]*"\/><rect [^>]*\/>|<path class="shape-[a-z-]+" d="[^"]*"\/>)/gu;
const SHAPE_LEGEND = /<ul class="diagram-legend shape-legend" aria-label="Shapes">.*?<\/ul>/gu;

/** An outline's bounds as `[x, y, width, height]`: a `<rect>`'s own attributes, or the extremes of a shape path's endpoints. */
export function outlineBox(outline: string): readonly [string, string, string, string] {
  const rect = /^<rect(?: class="[^"]*")? x="([^"]*)" y="([^"]*)" width="([^"]*)" height="([^"]*)"/u.exec(outline);
  if (rect !== null) return [rect[1]!, rect[2]!, rect[3]!, rect[4]!];
  const d = /^<path class="shape-[a-z-]+" d="([^"]*)"/u.exec(outline);
  if (d === null) throw new Error(`not an outline: ${outline.slice(0, 40)}`);
  const words = d[1]!.split(' '), xs: number[] = [], ys: number[] = [];
  for (let i = 0; i < words.length;) {
    const command = words[i++];
    if (command === 'M' || command === 'L') { xs.push(Number(words[i++])); ys.push(Number(words[i++])); }
    else if (command === 'H') xs.push(Number(words[i++]));
    else if (command === 'V') ys.push(Number(words[i++]));
    else if (command === 'A') { i += 5; xs.push(Number(words[i++])); ys.push(Number(words[i++])); }
  }
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return [String(x), String(y), String(Math.round((Math.max(...xs) - x) * 10) / 10), String(Math.round((Math.max(...ys) - y) * 10) / 10)];
}

/** The node outlines of `html`, in document order. */
export const outlinesOf = (html: string): readonly string[] => [...html.matchAll(OUTLINE)].map(match => match[1]!);

/** `html` with each node outline written as its bounds and every shape legend left out: two drawings of one layout that differ only in
 * their boxes' shapes are then equal. */
export const unshaped = (html: string): string =>
  html.replace(SHAPE_LEGEND, '').replace(OUTLINE, (_, outline: string) => `</title><outline ${outlineBox(outline).join(' ')}/>`);
