import { DOSSIER_STYLE as tokens } from './dossier-style-tokens.js';

/** A figure walk's style rules (REQ-polaris-generation-034 version 2.40, syzygy-3efd.88), carried only by a page holding a walk. The layer
 * lies over the drawing from its top-left corner; it takes no pointer itself, and each box takes the pointer over its node, so the box's
 * outline stands for the drawing's own emphasis of a node under the pointer. The box a step's link names is outlined by `:target` alone, in
 * a dashed line, so the highlight is a shape and never a colour alone. A badge sits at its box's top left in the figure's 13 px text; a
 * box's source link fills its box; no box paints its interior, so the drawing shows through every one. */
export const WALK_FIGURE_CSS = `.walk-figure{position:relative;width:max-content}.walk-layer{position:absolute;left:${tokens.length.none};top:${tokens.length.none};`
  + `width:${tokens.length.full};height:${tokens.length.full};pointer-events:none}.walk-node{position:absolute;box-sizing:border-box;pointer-events:auto;`
  + `border-radius:${tokens.radius.hint}}.walk-node:hover{outline:${tokens.line.emphasis} solid var(--accent)}`
  + `.walk-node:target{outline:${tokens.line.emphasis} dashed var(--ink);outline-offset:${tokens.line.focus}}`
  + `.walk-badge{position:absolute;left:${tokens.length.none};top:${tokens.length.none};font-size:${tokens.type.walkBadge};font-weight:${tokens.type.strongWeight};`
  + `line-height:${tokens.type.compactLeading};padding:${tokens.spacing.none} ${tokens.spacing.labelInset};background:var(--panel);color:var(--ink);`
  + `border:${tokens.line.hairline} solid var(--accent)}.walk-source{position:absolute;left:${tokens.length.none};top:${tokens.length.none};`
  + `width:${tokens.length.full};height:${tokens.length.full};cursor:pointer}`;

/** The pairing rules (REQ-polaris-generation-034 version 2.58, syzygy-3efd.34), after the walk rules on a page holding a walk: a step's
 * box is outlined, as `:target` outlines it, while its list item is under the pointer or holds the focus, and the item is outlined while
 * its box is under the pointer or its `walk-source` link holds the focus (a zoom link in the box does not count: R-WALKCOV-SPEC-1 finding 1). Each selects by `:has()` within the step's `<figure>`, pairing the list's item at position n with the box whose id ends in
 * `-n` (every walk id is `walk-<diagram>-<n>`, and a figure holds one walk), so the markup gains no byte. A browser that applies no `:has()`
 * drops each rule whole, and following a step's link still outlines its box by `:target`. Before them, the edge boxes: each over its edge's
 * label, taking the pointer, outlined under the pointer and while its link holds the focus, painting nothing inside. A walk has at most 12 steps,
 * so the two selector lists name positions 1 to 12, written out so the stylesheet guard reads them as literals. */
export const WALK_PAIRING_CSS = `.walk-edge{position:absolute;box-sizing:border-box;pointer-events:auto;border-radius:${tokens.radius.hint}}`
  + `.walk-edge:hover,.walk-edge:focus-within{outline:${tokens.line.emphasis} solid var(--accent)}`
  + 'figure:has(.figure-walk>li:nth-child(1):is(:hover,:focus-within)) .walk-node[id$="-1"],figure:has(.figure-walk>li:nth-child(2):is(:hover,:focus-within)) .walk-node[id$="-2"],figure:has(.figure-walk>li:nth-child(3):is(:hover,:focus-within)) .walk-node[id$="-3"],figure:has(.figure-walk>li:nth-child(4):is(:hover,:focus-within)) .walk-node[id$="-4"],figure:has(.figure-walk>li:nth-child(5):is(:hover,:focus-within)) .walk-node[id$="-5"],figure:has(.figure-walk>li:nth-child(6):is(:hover,:focus-within)) .walk-node[id$="-6"],figure:has(.figure-walk>li:nth-child(7):is(:hover,:focus-within)) .walk-node[id$="-7"],figure:has(.figure-walk>li:nth-child(8):is(:hover,:focus-within)) .walk-node[id$="-8"],figure:has(.figure-walk>li:nth-child(9):is(:hover,:focus-within)) .walk-node[id$="-9"],figure:has(.figure-walk>li:nth-child(10):is(:hover,:focus-within)) .walk-node[id$="-10"],figure:has(.figure-walk>li:nth-child(11):is(:hover,:focus-within)) .walk-node[id$="-11"],figure:has(.figure-walk>li:nth-child(12):is(:hover,:focus-within)) .walk-node[id$="-12"]'
  + `{outline:${tokens.line.emphasis} dashed var(--ink);outline-offset:${tokens.line.focus}}`
  + 'figure:has(.walk-node[id$="-1"]:hover,.walk-node[id$="-1"]>.walk-source:focus) .figure-walk>li:nth-child(1),figure:has(.walk-node[id$="-2"]:hover,.walk-node[id$="-2"]>.walk-source:focus) .figure-walk>li:nth-child(2),figure:has(.walk-node[id$="-3"]:hover,.walk-node[id$="-3"]>.walk-source:focus) .figure-walk>li:nth-child(3),figure:has(.walk-node[id$="-4"]:hover,.walk-node[id$="-4"]>.walk-source:focus) .figure-walk>li:nth-child(4),figure:has(.walk-node[id$="-5"]:hover,.walk-node[id$="-5"]>.walk-source:focus) .figure-walk>li:nth-child(5),figure:has(.walk-node[id$="-6"]:hover,.walk-node[id$="-6"]>.walk-source:focus) .figure-walk>li:nth-child(6),figure:has(.walk-node[id$="-7"]:hover,.walk-node[id$="-7"]>.walk-source:focus) .figure-walk>li:nth-child(7),figure:has(.walk-node[id$="-8"]:hover,.walk-node[id$="-8"]>.walk-source:focus) .figure-walk>li:nth-child(8),figure:has(.walk-node[id$="-9"]:hover,.walk-node[id$="-9"]>.walk-source:focus) .figure-walk>li:nth-child(9),figure:has(.walk-node[id$="-10"]:hover,.walk-node[id$="-10"]>.walk-source:focus) .figure-walk>li:nth-child(10),figure:has(.walk-node[id$="-11"]:hover,.walk-node[id$="-11"]>.walk-source:focus) .figure-walk>li:nth-child(11),figure:has(.walk-node[id$="-12"]:hover,.walk-node[id$="-12"]>.walk-source:focus) .figure-walk>li:nth-child(12)'
  + `{outline:${tokens.line.emphasis} dashed var(--ink);outline-offset:${tokens.line.focus}}`;

/** The rules that position a layer over its drawing (REQ-polaris-generation-034 version 2.50): the wrapper the layer is placed against, the
 * layer from the drawing's top-left corner, each box at its stated position and size, and no box painting its interior. A page holding a
 * walk carries them once, inside `WALK_FIGURE_CSS`. */
export const LAYER_POSITIONING_CSS = `.walk-figure{position:relative;width:max-content}.walk-layer{position:absolute;left:${tokens.length.none};top:${tokens.length.none};`
  + `width:${tokens.length.full};height:${tokens.length.full}}.walk-node{position:absolute;box-sizing:border-box;border-radius:${tokens.radius.hint}}`;
/** The zoom rules (version 2.50): a zoom link at its box's top right in the figure's 13 px text, the pointer cursor over it, and a solid
 * outline offset from it while it has the keyboard focus, a shape and never a colour alone; it covers only its own corner of the box. */
export const ZOOM_LINK_CSS = `.zoom-link{position:absolute;right:${tokens.length.none};top:${tokens.length.none};font-size:${tokens.type.walkBadge};`
  + `font-weight:${tokens.type.strongWeight};line-height:${tokens.type.compactLeading};padding:${tokens.spacing.none} ${tokens.spacing.labelInset};`
  + `background:var(--panel);color:var(--ink);border:${tokens.line.hairline} solid var(--accent);text-decoration:none;cursor:pointer}`
  + `.zoom-link:focus-visible{outline:${tokens.line.emphasis} solid var(--ink);outline-offset:${tokens.line.focus}}`;
/** The pass-through rules (version 2.50): inside a `zoom-only` wrapper the layer and every box let the pointer through to the drawing, which
 * keeps its own emphasis of a node under the pointer, and only a zoom link takes it; the walk rules' outline under the pointer and `:target`
 * highlight are overridden there, by selectors more specific than theirs. */
export const ZOOM_PASS_THROUGH_CSS = '.zoom-only .walk-layer,.zoom-only .walk-node{pointer-events:none}'
  + '.zoom-only .walk-node:hover,.zoom-only .walk-node:target{outline:none}.zoom-only .zoom-link{pointer-events:auto}';

/** The hero region rules (REQ-polaris-generation-034 version 2.59, syzygy-3efd.61): a region's Pole link fills its box, takes the pointer
 * through the pass-through rules, and draws a 2 px border in its Pole's line colour (the neutral line colour for a Pole with no hue); the
 * Pole's name sits at the box's top left in the figure's 13 px text on the panel colour, so it stays legible over the drawing in both
 * schemes, on one line no wider than the box (short of the zoom link, which keeps the top right, where the box holds one), cut with an
 * ellipsis while the link's text keeps the whole name; and the box is outlined, dashed and offset, while its link
 * is under the pointer or holds the focus, a shape and never a colour alone. The link paints no interior, so the drawing shows through. */
export const HERO_POLE_CSS = `.hero-pole{position:absolute;left:${tokens.length.none};top:${tokens.length.none};width:${tokens.length.full};`
  + `height:${tokens.length.full};box-sizing:border-box;border:${tokens.line.focus} solid var(--line);border-radius:${tokens.radius.hint};`
  + `cursor:pointer;text-decoration:none;color:var(--ink)}[data-hue]>.hero-pole{border-color:var(--accent)}.zoom-only .hero-pole{pointer-events:auto}`
  + `.hero-pole:hover,.hero-pole:focus-visible{outline:${tokens.line.emphasis} dashed var(--ink);outline-offset:${tokens.line.focus}}`
  + `.hero-pole-name{position:absolute;left:${tokens.length.none};top:${tokens.length.none};max-width:${tokens.length.full};box-sizing:border-box;`
  + `white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:${tokens.type.walkBadge};`
  + `font-weight:${tokens.type.strongWeight};line-height:${tokens.type.compactLeading};padding:${tokens.spacing.none} ${tokens.spacing.labelInset};`
  + `background:var(--panel);color:var(--ink);border:${tokens.line.hairline} solid var(--line)}`
  + `.hero-pole:has(~.zoom-link) .hero-pole-name{max-width:${tokens.length.heroPoleNameBesideZoom}}`;

/** A page's layer rules: version 2.40's walk rules byte for byte where it holds a walk, then version 2.58's pairing and edge-box rules, else
 * the positioning rules where it holds a zoom link or a hero Pole link; then, where it holds a zoom link, the zoom and pass-through rules,
 * and where it holds a hero Pole link and no zoom link, the pass-through rules; then, where it holds a hero Pole link, the region rules
 * (version 2.59). */
export const figureLayerCss = (walk: boolean, zoom: boolean, heroPole = false): string =>
  `${walk ? `${WALK_FIGURE_CSS}${WALK_PAIRING_CSS}` : zoom || heroPole ? LAYER_POSITIONING_CSS : ''}${zoom ? `${ZOOM_LINK_CSS}${ZOOM_PASS_THROUGH_CSS}` : heroPole ? ZOOM_PASS_THROUGH_CSS : ''}`
  + `${heroPole ? HERO_POLE_CSS : ''}`;
