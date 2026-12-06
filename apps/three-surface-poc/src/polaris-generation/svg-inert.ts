/**
 * Allow-list validator for the draft preview's server-rendered diagrams. This is
 * the security boundary the 2026-09-28 SVG direction names: an SVG reaches the
 * page only when it contains nothing but static shapes, paths, text and styling
 * hooks. It validates; it never repairs. Anything outside the list throws
 * `unsafe-svg`, and the caller renders the asset unresolved instead.
 *
 * The accepted grammar is deliberately the renderer's own output form: one `<svg>`
 * root, double-quoted attributes, balanced tags, text limited to the five entities
 * `escape` emits. It is not a general SVG or XML parser.
 */

// A state figure's numbered badge (version 2.67) is a `circle`: a static shape with a centre and a radius, as inert as a `rect`.
const ELEMENTS = new Set(['svg', 'defs', 'marker', 'g', 'rect', 'path', 'text', 'tspan', 'title', 'circle']);
/** Exactly the attributes `renderDiagramSvg` emits (diagram-layout.ts). */
const ATTRIBUTES = new Set([
  'xmlns', 'viewBox', 'role', 'aria-labelledby', 'aria-describedby', 'id', 'class',
  'x', 'y', 'dy', 'width', 'height', 'rx', 'd',
  // A state figure's badge (version 2.67): its centre and radius, numbers the layout computes.
  'cx', 'cy', 'r',
  'refX', 'refY', 'markerWidth', 'markerHeight', 'orient', 'marker-end', 'text-anchor',
  // The derived figure's element identities (version 2.3): inert data, an identity Syzygy wrote (`_tree-root`, `_tree-unit-<k>`, ...).
  'data-derived-id',
  // A computed map's element identities and an Unknown element's RFC2-24 reason (version 2.9): inert data Syzygy wrote (`_manifest-<k>`, a
  // reason code), never a draft's text.
  'data-manifest-id', 'data-unknown-reason',
  // A schema-v9 graph edge's relation type, and a witnessed edge's witnessing fact, rule and version and its Observed marking (version 2.19):
  // inert data Syzygy wrote from closed lists and its own identities, never a draft's free text.
  'data-relation', 'data-witness-fact', 'data-witness-rule', 'data-witness-rule-version', 'data-epistemic',
  // A corroborated `imports` edge's state (version 2.49): the one literal `corroborated`, beside its import fact's identity, rule and version.
  'data-witness-state',
  // A schema-v12 element or relationship more than one view selects (version 2.24): its identity, which the draft schema's identity
  // pattern bounds and the value pattern below checks again, never a draft's free text.
  'data-element', 'data-relationship',
  // A v15 view's base element and its display-name line (version 2.35): the provenance word (`computed` or `curated`), and the name's
  // claim identity `<diagram>:name:<k>`, built from an identity the value pattern below checks again, never a draft's free text.
  'data-visual-provenance', 'data-name',
  // Quantitative figures use the closed metadata of their screened projection.
  'data-chart-slot', 'data-chart-segment', 'data-chart-from', 'data-chart-to',
  'data-chart-freshness', 'data-challenge-pending', 'data-evidence-tier', 'data-evidence-sibling', 'data-document-role',
  'data-chart-basis', 'data-chart-amount', 'data-chart-anchor', 'data-chart-tiny', 'data-chart-endpoint',
  'data-chart-members', 'data-chart-member-count', 'data-chart-composition', 'data-chart-stack',
  'data-chart-expected-slots', 'data-chart-aggregate-unavailable', 'data-chart-first-unavailable',
  'data-chart-provenance', 'data-citation-state', 'data-surface-state',
  // Committed-profile flamegraphs use closed structural attributes derived by Syzygy's bounded parser.
  'data-flamegraph-frame', 'data-flamegraph-module-slot', 'data-flamegraph-depth', 'data-flamegraph-weight', 'data-flamegraph-share',
]);
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
/** Attribute values the renderer emits: numbers, path commands, ids, class names. */
const VALUE = /^[A-Za-z0-9 #().,_-]*$/u;
/** A display name's claim identity, `<diagram>:name:<k>` (version 2.35): the one attribute value that may hold a colon, so every other
 * attribute, and every drawing of a draft before schema v15, keeps the grammar above byte for byte (R38 finding 3). */
const NAME_VALUE = /^[A-Za-z0-9_.:-]+:name:[1-9]\d*$/u;
const LOCAL_URL = /url\(#([A-Za-z0-9_-]+)\)/gu;
const TOKEN = /<(\/?)([A-Za-z][A-Za-z0-9:-]*)((?:\s+[^\s=/>"']+="[^"]*")*)\s*(\/?)>|[^<>]+/uy;
const ATTRIBUTE = /\s+([^\s=/>"']+)="([^"]*)"/gu;
const TEXT_ENTITY = /&(?!(?:amp|lt|gt|quot|#39);)/u;
const CHART_SLOT = 'chart-[1-9][0-9]*-sample-[1-9][0-9]*-series-[1-9][0-9]*';
const CHART_SLOT_VALUE = new RegExp('^' + CHART_SLOT + '$', 'u');
const CHART_DATA_VALUE = /^%7B(?:[A-Za-z0-9_.-]|%[0-9A-F]{2})+%7D$/u;

/** The one form each witness attribute's value takes: a fact identity Syzygy wrote (`_tree-contains-1`, `_manifest-2`, `_import-3`), a rule
 * identity, a version, and the one state `corroborated` (version 2.49). */
const WITNESS_VALUES: Readonly<Record<string, RegExp>> = {
  'data-witness-fact': /^_[a-z]+(?:-[a-z]+)*(?:-[1-9][0-9]*)?$/u,
  'data-witness-rule': /^[a-z]+(?:-[a-z]+)*$/u,
  'data-witness-rule-version': /^[1-9][0-9]*$/u,
  'data-witness-state': /^corroborated$/u,
  'data-chart-slot': CHART_SLOT_VALUE,
  'data-chart-segment': /^chart-[1-9][0-9]*-segment-[1-9][0-9]*-[1-9][0-9]*$/u,
  'data-chart-from': CHART_SLOT_VALUE,
  'data-chart-to': CHART_SLOT_VALUE,
  'data-chart-first-unavailable': CHART_SLOT_VALUE,
  'data-chart-freshness': /^(?:current-pinned-evaluation|as-of-evaluation|stale|unknown)$/u,
  'data-challenge-pending': /^(?:true|false)$/u,
  'data-evidence-tier': /^(?:gate-backed|report-fact|reduced-fidelity|asserted-by-worker|declared-only|suspended)$/u,
  'data-evidence-sibling': /^(?:dismissed-by-decision|unadopted-draft|editorial-draft)$/u,
  'data-document-role': /^presentation-artifact$/u,
  'data-chart-provenance': /^chart-curated$/u,
  'data-citation-state': /^non-citable$/u,
  'data-surface-state': /^editorial-draft$/u,
  'data-chart-basis': /^(?:computed|authored)$/u,
  'data-chart-amount': /^(?:0|-?(?:(?:[1-9][0-9]{0,11})(?:\.[0-9]{0,17}[1-9])?|0\.[0-9]{0,17}[1-9]))$/u,
  'data-chart-tiny': /^true$/u,
  'data-chart-endpoint': /^chart-[1-9][0-9]*-sample-[1-9][0-9]*-(?:positive|negative)$/u,
  'data-chart-members': new RegExp('^' + CHART_SLOT + '(?: ' + CHART_SLOT + '){0,3}$', 'u'),
  'data-chart-member-count': /^[1-4]$/u,
  'data-chart-stack': /^chart-[1-9][0-9]*-sample-[1-9][0-9]*$/u,
  'data-chart-expected-slots': /^[2-4]$/u,
  'data-chart-aggregate-unavailable': /^(?:member|overlap|bounds)$/u,
  'data-flamegraph-frame': /^flamegraph-[1-9][0-9]*-frame-(?:0|[1-9][0-9]*)$/u,
  'data-flamegraph-module-slot': /^[0-6]$/u,
  'data-flamegraph-depth': /^(?:0|[1-9][0-9]*)$/u,
  'data-flamegraph-weight': /^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,6})?$/u,
  'data-flamegraph-share': /^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,2})?$/u,
};

function unsafe(): never {
  throw new Error('unsafe-svg');
}

function assertAttribute(element: string, name: string, value: string, isRoot: boolean): void {
  const lower = name.toLowerCase();
  if (lower.startsWith('on') || lower === 'style' || lower === 'href' || lower.endsWith(':href')) unsafe();
  if (!ATTRIBUTES.has(name)) unsafe();
  if (name === 'xmlns') {
    if (!isRoot || element !== 'svg' || value !== SVG_NAMESPACE) unsafe();
    return;
  }
  if (/javascript:|vbscript:|data:|https?:/iu.test(value) || value.includes('&')) unsafe();
  const grammar = name === 'data-chart-anchor' || name === 'data-chart-composition' ? CHART_DATA_VALUE : name === 'data-name' ? NAME_VALUE : VALUE;
  if (!grammar.test(value)) unsafe();
  // A witness attribute holds one closed form whatever else `VALUE` admits: words in it would be text no screen read (syzygy-3efd.89).
  const closed = WITNESS_VALUES[name];
  if (closed !== undefined && !closed.test(value)) unsafe();
  const withoutLocal = value.replace(LOCAL_URL, '');
  if (/url\(/iu.test(withoutLocal)) unsafe();
}

/** Throws `unsafe-svg` unless `svg` is exactly one allow-listed, inert `<svg>` element. */
export function assertInertSvg(svg: string): void {
  if (typeof svg !== 'string' || svg.includes('<!') || svg.includes('<?')) unsafe();
  if (!svg.startsWith('<svg') || !svg.endsWith('</svg>')) unsafe();
  const stack: string[] = [];
  const ids = new Set<string>();
  const localReferences: string[] = [];
  let closedRoot = false;
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < svg.length) {
    const start = TOKEN.lastIndex;
    const match = TOKEN.exec(svg);
    if (match === null || match.index !== start) unsafe();
    if (closedRoot) unsafe();
    const [token, closing, name, attributes, selfClosing] = match;
    if (name === undefined) {
      if (stack.length === 0 || TEXT_ENTITY.test(token)) unsafe();
      continue;
    }
    if (!ELEMENTS.has(name)) unsafe();
    if (closing) {
      if (attributes || selfClosing || stack.pop() !== name) unsafe();
      if (stack.length === 0) closedRoot = true;
      continue;
    }
    const isRoot = stack.length === 0;
    if (isRoot !== (name === 'svg') || (isRoot && start !== 0)) unsafe();
    const seen = new Set<string>();
    for (const attribute of (attributes ?? '').matchAll(ATTRIBUTE)) {
      const [, attributeName, value] = attribute as unknown as [string, string, string];
      if (seen.has(attributeName)) unsafe();
      seen.add(attributeName);
      assertAttribute(name, attributeName, value, isRoot);
      if (attributeName === 'id') {
        if (ids.has(value)) unsafe();
        ids.add(value);
      }
      for (const reference of value.matchAll(LOCAL_URL)) localReferences.push(reference[1]!);
    }
    if (!selfClosing) stack.push(name);
    else if (isRoot) unsafe();
  }
  if (stack.length !== 0 || !closedRoot) unsafe();
  if (localReferences.some(id => !ids.has(id))) unsafe();
}
