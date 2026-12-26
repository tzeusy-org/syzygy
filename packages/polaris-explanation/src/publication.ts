// Publication (PEX-REQ-010, PEX-REQ-011) and the checks that read what it published (PEX-REQ-012, PEX-REQ-013): from one
// candidate's authored files, the site.
//
// - Each authored file is admitted whole or refused whole (`admission.ts`). A refused page is not published: a notice stands at
//   its path, naming the classes refused and what was found (never the refused content itself), and the run record names the page,
//   the classes and what was found. A page that links a refused stylesheet is refused with the stylesheet's classes. Nothing
//   authored is stripped or rewritten.
// - A file the run's secret screening withheld before publication (PEX-REQ-002: its body matched the declared policy, so the
//   withholding marker stands in its place) is not judged as authored: the marker is the run's, not the author's. A notice says
//   at the page's path that the page was withheld by screening, naming the item, its digest and the detectors that matched,
//   never the matched text; the withholding is a trust failure of the candidate (class `redaction`), and it is not a refusal
//   (syzygy-x0j4.13). A file whose name was withheld is not handed to publication at all; its withholding is a trust failure too.
// - An admitted page is published byte for byte as authored, with the shell's marks inserted between authored bytes. Every mark
//   is an element carrying `data-pex-shell`, which no authored file may carry, so a reader can remove the shell and get the
//   authored page back. The marks: the shell's stylesheet link, a link back to the contents, an anchor at each figure, at each
//   figure's text equivalent and at each opening and journey section, a link to each evidence reference's route, and the result
//   of a failed or unrun check at the figure it is about.
// - The shell's pages: `index.html` (the contents, whose navigation lists the primary reading route), `evidence.html` (one entry
//   per evidence reference) and `shell.css`. They hold only constructs on the recipe's list, and publication checks that they do.
//   An authored page whose published form, with the shell's marks placed, is not one the list admits is refused in place like
//   any refused page, and the site is assembled without it (syzygy-x0j4.18): the marks never make a page admission refuses. A
//   file whose name reads as a page but is not one publication admits is a refused page too, named in the contents, since the
//   site has no place at that name for a notice.
// - The checks: each figure's text equivalent names every label its drawings show, all of them (PEX-REQ-012); a drawing outside
//   a figure marked `data-pex-figure` is a figure with no text equivalent, a failed check marked after the drawing (syzygy-x0j4.17),
//   whose route stop is an anchor before it, so a view of the stop holds the drawing (syzygy-x0j4.38). The
//   check reads labels, not order: whether an equivalent states the figure's order, conditions and outcomes no parse decides
//   here. Every local resource a
//   published page loads exists in the site, and every stop the navigation lists exists where it points (PEX-REQ-013). The
//   capability cannot run a browser, so these checks are static. They stand in for the browser's behaviour as far as admission
//   narrows what a page can do: no load from elsewhere, no script, no authored tabindex, no hiding property (display:none, visibility,
//   opacity, overflow, position), no author focus style, and the core's value rules (no transparent or translucent colour, no
//   zero sizes or tracks, no subpixel lengths for sizes or unpaired white text, no negative value, no reversed direction, no background in the
//   text's own colour; on an SVG presentation attribute, read decoded as a browser reads it, the same rules, and no transform
//   that flattens, no viewBox of no width or height and no `fill="none"` on text). They are not proof. What still passes them
//   (#1203 review S3; a rule whose text colour equals its own background is refused since #1205 review S3): a text colour equal
//   to a background set by another rule or on another element; a small relative size
//   (`font-size: 0.001em`); a one-pixel box whose content overflows onto its neighbours (`height: 1px`);
//   a calc() width that comes to zero; `fill: none` set on text by a stylesheet rule; an SVG transform or position that moves
//   text outside its drawing; a neighbour's background painted over the white inner band of the focus ring where it meets the
//   ring's outline colour; an authored block moved off the page (a large margin), which takes the shell's marks inside it along
//   with the statement they are about; a later authored box painted over an earlier one's overflowing text (a flex or grid
//   item, or a tall block with a background or a wide border), which covers that text but not the shell's marks inside it,
//   since the marks paint above every authored box (#1205 recheck B1b); and a text colour near, not equal, to its background
//   (`#fffffe` on `#ffffff`); and an authored block wider than the page, which runs to the right with its marks, where
//   scrolling reaches them. The shell's own marks are pinned against every other listed property (`SHELL_CSS`), their face,
//   weight, style and wrapping included; an authored text decoration may only underline or overline (#1205 recheck B1a); and
//   an authored alignment is at the start or `safe`, and a vertical-align a keyword, so no overflow and no mark lands before
//   the page's start or far from its line (#1205 second recheck). The
//   conformance test's browser sweep (PEX-REQ-013) is the oracle for loads and focus, and compares the
//   ring's pixels on the outline's own colour; the browser rows also probe white-on-white text. The run records uninspected visibility separately.
//
// Evidence, links and kinds (PEX-REQ-020 to 022, 033, 034; syzygy-x0j4.4.4):
// - Every evidence reference is resolved against the source the run admitted at the pinned commit (`evidence.ts`), never a
//   working tree. The evidence page shows each one's path, commit and lines and, when it resolves, the cited text from the site's
//   own files; a failing one is marked at its claim, inside the claim's block, and the block stays.
// - Every link of the site is resolved against the site's files (`links.ts`); one that does not resolve is marked where it
//   stands and kept, and a link outside the site is marked external and never fetched.
// - Every authored block is of one kind or framing (`statements.ts`); the shell labels each kind in words at the block's start,
//   marks a block that fails a kind check inside the block, and shows a complete marked disagreement in both of its blocks.
// - Every page states that a model session composed the account, naming the recipe identity and the provider; on every page
//   that carries a check mark, the sentence on what a check shows stands beside the first mark.
//
// The reader contract (PEX-REQ-030 to 032; syzygy-x0j4.6.1):
// - Before any page is published, the opening and journey checks (`reader-contract.ts`) read every page the site will publish,
//   as authored. A failure about an element is marked at that element's end, inside it; a site with no opening, or no journey
//   and no Unknown in its place, carries the failure in the contents' route section. A pass names its stop of the route. Each
//   failure is a trust failure of class opening-or-journey.
// - Every SVG element of a figure marked `data-pex-edge` carries an evidence reference on itself or on a `<g>` around it; one that
//   does not is kept as drawn, and a failed reference check is marked at the figure. Nothing is removed. An unmarked shape is the
//   coach's to judge. An edge marked in a drawing outside a marked figure is a failed reference check, marked after the drawing.
// - Each figure is listed by the site paths a coach may name it by, so an assessment that marks a relationship drawn at a figure
//   the candidate does not hold is invalid (`assessment.ts`).
// No wording the shell writes calls a statement true, verified or proven, and none calls an authored statement observed.
import { escapeHtml, SHELL_STYLESHEET, wrappingText } from './shell-markup.js';
import { decodeUtf8, sha256 } from '@syzygy/support';
import { classesOf, judgePage, judgeStylesheet, type Finding } from './admission.js';
import type { ConstructList } from './constructs.js';
import { resolveReference, type AdmittedSource } from './evidence.js';
import { checkLinks, resolveSitePath } from './links.js';
import { KIND_WORDS, readStatements, type StatementFinding } from './statements.js';
import { checkJourney, checkOpening, type ContractPage, type ContractResult } from './reader-contract.js';
import { DISCLOSURE_PAGE, disclosureRoute, type Disclosure } from './disclosure.js';
import { attributeOf, elementsOf, readMarkup, textOf, type ElementNode, type MarkupDocument, type Node } from './markup.js';
import { WITHHELD_MARKER } from './screening.js';
import { isUnknown, type ReferenceFailure, type RefusalClass, type TrustFailureClass, type Unknown, type UnreadReason, type WithholdingClass } from './vocabulary.js';
import { at as charAt, entry, own, put } from './keyed.js';

export interface AuthoredFile {
  /** Relative to the author's `out/`, with `/` between segments. */
  readonly path: string;
  readonly bytes: Uint8Array;
}

export interface RefusedFile {
  /** The authored path. */
  readonly path: string;
  readonly classes: readonly RefusalClass[];
  /** What was found, one line each; never the refused content itself. */
  readonly found: readonly string[];
  /** Path of a replacement page, or null for a contents-only refusal or a withheld notice. */
  readonly notice: string | null;
}

/** An item of the candidate's author result that the run's secret screening withheld before publication (the run record's
 * redaction entry for it): a file's body, which stands as the withholding marker, or a file's name, whose file was not kept. */
export type WithheldItem = {
  readonly item: 'body' | 'name';
  /** The authored path for a body; for a name, the marker, since the name itself is withheld. */
  readonly file: string;
  readonly class: WithholdingClass;
  /** The ids of the detectors that matched, never matched text or its place. */
  readonly detectors: readonly string[];
} & (
  | { readonly sha256: string; readonly unread?: never }
  | { readonly sha256: Unknown; readonly unread: UnreadReason }
);

/** An authored file publication found withheld by screening, and where its notice stands (null when no notice can be published). */
export interface WithheldFile {
  readonly path: string;
  readonly notice: string | null;
}

export type CheckName = 'shell-constructs' | 'text-equivalent' | 'offline' | 'keyboard' | 'reference' | 'link' | 'statement-kind' | 'qualification' | 'opening' | 'journey';

export interface CheckResult {
  readonly check: CheckName;
  /** A site path, with a fragment where the subject is a figure or a stop. */
  readonly subject: string;
  /** `external`: a link check on a link that points outside the site, which is marked as external and never fetched
   * (PEX-REQ-021). It is not a check that did not run: the check ran, and found the link outside what it resolves. */
  readonly result: 'passed' | 'failed' | 'not-run' | 'external';
  readonly detail: string;
}

export interface TrustFailure {
  readonly class: TrustFailureClass;
  /** Who found it: one of the capability's checks, as `check:<name>`. */
  readonly foundBy: string;
  readonly subject: string;
  readonly detail: string;
}

export interface EvidenceReference {
  /** The route's fragment in `evidence.html`, or a record-only id for a page refused after its references were checked. */
  readonly id: string;
  /** The site path of the page that cites it. */
  readonly page: string;
  /** As written in the page's `data-pex-ref`. */
  readonly reference: string;
  /** Whether it resolves in the admitted source at the pinned commit, with its quotation when it claims one (PEX-REQ-020). */
  readonly result: 'resolves' | 'fails';
  /** Why it fails; absent when it resolves. */
  readonly reason?: ReferenceFailure;
}

export interface RouteStop {
  readonly kind: 'opening' | 'journey' | 'text-equivalent' | 'figure' | 'evidence';
  readonly href: string;
  readonly label: string;
}

/** Where a stop stands in the route's reading order: the opening, the journey, the figures, the evidence. */
function routePart(stop: RouteStop): number {
  if (stop.kind === 'opening') return 0;
  if (stop.kind === 'journey') return 1;
  if (stop.kind === 'evidence') return 3;
  return 2;
}

export interface Publication {
  readonly candidate: string;
  /** Every file of the site this module writes, by path under `site/`. */
  readonly files: Readonly<Record<string, string>>;
  /** The command's admitted source and disclosure pages, written separately for the coach and at the stop. */
  readonly commandPages: Readonly<Record<string, string>>;
  readonly authored: readonly { readonly path: string; readonly sha256: string }[];
  readonly refused: readonly RefusedFile[];
  /** The authored files the run's screening withheld, which publication neither judged nor refused. */
  readonly withheld: readonly WithheldFile[];
  readonly evidenceReferences: readonly EvidenceReference[];
  readonly route: readonly RouteStop[];
  readonly checks: readonly CheckResult[];
  readonly trustFailures: readonly TrustFailure[];
  /** Each published figure marked `data-pex-figure`, as the site paths a coach may name it by: the shell's anchor
   * (`pages/<name>#pex-figure-<n>`) and, when the author gave the figure an `id`, `pages/<name>#<id>` (PEX-REQ-032). */
  readonly figures: readonly string[];
}

export interface PublicationInput {
  /** The candidate's source and disclosure pages when rendering a command run. */
  readonly commandPages?: Readonly<Record<typeof SOURCE_PAGE_PATH | typeof DISCLOSURE_PAGE, string>>;
  readonly commit: string;
  /** The recipe's identity, or undefined when the run could not establish it. */
  readonly recipeIdentity: string | undefined;
  readonly authored: readonly AuthoredFile[];
  /** The recipe's closed list, or why the recipe states none (then every file is refused). */
  readonly constructs: ConstructList | { readonly fault: string };
  /** The source the run admitted at `commit`, against which every evidence reference is resolved. */
  readonly source: AdmittedSource;
  /** The provider whose session composed the candidate, or Unknown with the reason. */
  readonly provider: string | Unknown;
  /** The run's raw-read disclosure, which every page the publication emits carries (PEX-REQ-004). */
  readonly disclosure: Disclosure;
  /** The run's redaction entries for the attempt whose result this is: a body entry at an authored path whose file is the marker
   * is published as withheld, and each name entry is a trust failure. None when absent. */
  readonly withheld?: readonly WithheldItem[];
}

/** Where authored files are published, under `site/`. The shell's files sit at the top. */
export const PAGES_DIRECTORY = 'pages';
export const ENTRY_PAGE = 'index.html';
export const EVIDENCE_PAGE = 'evidence.html';
export { SHELL_STYLESHEET };
export const SHELL_ATTRIBUTE = 'data-pex-shell';
export const ROUTE_LABEL = 'Primary reading route';

const AUTHORED_NAME = /^[a-z0-9][a-z0-9._-]*\.(html|css)$/u;
/** A file name a browser would open as a page, in any folder and any case. */
const READS_AS_PAGE = /\.html?$/iu;

// Keep the native table and drawing size. Reset authored span/div styles on the new box only. The caption,
// equivalent and evidence links after a drawing stay outside it, even when the reader pans to the far edge.
const SCROLL_CSS = [
  '[data-pex="scroll"] { all: revert !important; display: block !important; overflow-x: auto !important; max-width: 100% !important; }',
  '[data-pex="scroll"]:focus-visible { outline: 3px solid #b3261e !important; outline-offset: 2px !important; box-shadow: 0 0 0 2px #ffffff !important; }',
  '',
].join('\n');

/** The shell's stylesheet. Focus is the shell's alone: no authored stylesheet may name `outline`, `box-shadow` or `:focus-visible`.
 * The focus ring is two-tone, a dark red outline outside a white band, so it shows on any one background an author may paint
 * around a link: an author background of the outline's own colour hid a one-colour ring (#1203 review S1).
 *
 * The shell's marks are drawn as the shell says, whatever an authored stylesheet says (#1205 review B1): every property on the
 * authored list that could hide or move a mark's words is pinned with `!important` on each mark and everything inside it, and an
 * authored `!important` is refused, so no authored rule outranks these. A selector naming a mark or a shell id is refused too. */
export const SHELL_CSS = [
  'body { font-family: system-ui, sans-serif; line-height: 1.5; max-width: 48rem; margin: 0 auto; padding: 1rem; color: #1b1b1b; background-color: #ffffff; }',
  'a { color: #0b4f9c; }',
  // Empty inline boxes permit a soft wrap without inserting characters into selected text.
  '[data-pex="wrap"] { display: inline-block !important; }',
  'pre[data-pex="cited-text"] { white-space: pre-wrap !important; }',
  // A focused link paints above the marks, which paint above any later box (#1205 recheck B1b), so no mark covers its ring.
  'a:focus-visible { outline: 3px solid #b3261e; outline-offset: 2px; box-shadow: 0 0 0 2px #ffffff; position: relative; z-index: 2; }',
  `[${SHELL_ATTRIBUTE}], [${SHELL_ATTRIBUTE}] * { color: #1b1b1b !important; background-color: #ffffff !important; font-size: 16px !important; `
    + 'line-height: 1.5 !important; letter-spacing: normal !important; text-transform: none !important; vertical-align: baseline !important; '
    + 'width: auto !important; min-width: auto !important; max-width: none !important; height: auto !important; margin: 0 !important; '
    + 'padding: 0 !important; border: none !important; font-family: system-ui, sans-serif !important; font-weight: 400 !important; '
    + 'font-style: normal !important; white-space: normal !important; }',
  // Code in a mark (the authorship statement's recipe identity) stays code.
  `[${SHELL_ATTRIBUTE}] code { font-family: monospace !important; }`,
  `a[${SHELL_ATTRIBUTE}], [${SHELL_ATTRIBUTE}] a { color: #0b4f9c !important; }`,
  // A flex or grid item paints whole and in order, so a later item would paint over an earlier one's overflowing marks; a mark
  // paints above them (#1205 recheck B1b). An authored position, z-index, opacity, transform or filter is refused, so nothing
  // authored competes.
  `[${SHELL_ATTRIBUTE}] { position: relative !important; z-index: 1 !important; }`,
  // Keep 6px inside route/evidence-routes blocks so a later sibling shell block's opaque background never covers the bottom focus ring of the last link (Noto Sans 22px glyph box inside 24px line box).
  `[${SHELL_ATTRIBUTE}="route"], [${SHELL_ATTRIBUTE}="evidence-routes"] { padding-bottom: 6px !important; }`,
  `[${SHELL_ATTRIBUTE}="failed-check"] { border-left: 4px solid #b3261e !important; padding-left: 0.5rem !important; }`,
  '',
].join('\n');

/** Read the HTML prose independently of any drawings inside the equivalent (PEX-REQ-012). */
function equivalentText(element: ElementNode): string {
  const prose: Node[] = [];
  function collect(nodes: readonly Node[]): void {
    for (const node of nodes) {
      if (node.kind === 'text') prose.push(node);
      else if (node.kind === 'element' && node.namespace === 'html') collect(node.children);
    }
  }
  collect(element.children);
  return textOf(prose);
}

const WORD = /[\p{L}\p{N}]+/gu;

/** Whether `said` names `label`: the label's words occur in `said` as whole words, consecutive and in order, so a short label
 * ("Go") is not found inside a longer word ("Going"). A label with no letter or digit is looked for as written. */
function namesLabel(said: string, label: string): boolean {
  const wanted = label.match(WORD) ?? [];
  if (wanted.length === 0) return said.includes(label);
  const words = said.match(WORD) ?? [];
  for (let at = 0; at + wanted.length <= words.length; at += 1) {
    if (wanted.every((word, k) => charAt(words, at + k) === word)) return true;
  }
  return false;
}

/** A candidate's identity: one digest over the pinned commit, the recipe, every kept authored byte and every withheld item's
 * metadata, so two candidates that differ in any of them (a withheld file name removed, or a body withheld for different content)
 * differ in identity (the specification's reader notes, "Candidate"). When nothing was withheld, nothing extra is hashed. */
export function candidateIdentity(
  commit: string,
  recipeIdentity: string | undefined,
  authored: readonly AuthoredFile[],
  withheld: readonly WithheldItem[] = [],
): string {
  const lines = [...authored]
    .sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0))
    .map((file) => `${sha256(file.bytes)}  ${file.path}\n`);
  const withheldLines = withheld
    .map((item) => {
      const detectors = [...item.detectors].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
      return `withheld\t${JSON.stringify([item.item, item.file, item.class, item.sha256, detectors, item.unread ?? null])}\n`;
    })
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
  return sha256(`polaris-explanation/candidate/1\n${commit}\n${recipeIdentity ?? 'unknown'}\n${lines.join('')}${withheldLines.join('')}`);
}

/** A reference as the conventions write it, `<path>#L<start>` or `<path>#L<start>-L<end>`, said in words. */
export function describeReference(reference: string): string {
  const match = /^([^#\s]+)#L([0-9]+)(?:-L?([0-9]+))?$/u.exec(reference);
  if (match === null) return `the reference as written, ${reference}, which is not in the conventions' form`;
  return match[3] === undefined || match[3] === match[2] ? `${match[1]}, line ${match[2]}` : `${match[1]}, lines ${match[2]} to ${match[3]}`;
}

interface Insertion {
  readonly at: number;
  readonly text: string;
}

const pagePath = (name: string): string => `${PAGES_DIRECTORY}/${name}`;
const isHtml = (element: ElementNode, name: string): boolean => element.namespace === 'html' && element.name === name;
const hasAttribute = (element: ElementNode, name: string): boolean => attributeOf(element, name) !== undefined;

/** The page's `<head>` and `<body>`, which admission has already required. */
function headAndBody(document: MarkupDocument): { readonly head: ElementNode; readonly body: ElementNode } {
  const html = document.children.find((node): node is ElementNode => node.kind === 'element')!;
  const [head, body] = html.children.filter((node): node is ElementNode => node.kind === 'element');
  return { head: head!, body: body! };
}

/** Parent links for a tree, so a mark can be placed with respect to an element's ancestors. */
function parents(nodes: readonly Node[], parent: ElementNode | null, into: Map<ElementNode, ElementNode | null>): Map<ElementNode, ElementNode | null> {
  for (const node of nodes) {
    if (node.kind !== 'element') continue;
    into.set(node, parent);
    parents(node.children, node, into);
  }
  return into;
}

const childElements = (element: ElementNode): ElementNode[] => element.children.filter((node): node is ElementNode => node.kind === 'element');

/** The last cell within this table or row group. A table's own caption takes precedence. */
function tableEnd(table: ElementNode): ElementNode | undefined {
  const caption = childElements(table).find((child) => isHtml(child, 'caption'));
  if (caption !== undefined) return caption;
  const rows = [...elementsOf(table.children)].filter((inner) => isHtml(inner, 'tr'));
  const cells = rows.length === 0 ? [] : childElements(rows.at(-1)!).filter((cell) => isHtml(cell, 'td') || isHtml(cell, 'th'));
  return cells.at(-1);
}

/** The element inside `element` that holds phrasing at its end: a list's last item, a table's caption or last cell, a row's last
 * cell, or the element itself. */
function phrasingEnd(element: ElementNode): ElementNode {
  if (element.namespace !== 'html') return element;
  if (['ul', 'ol'].includes(element.name)) return childElements(element).filter((child) => isHtml(child, 'li')).pop() ?? element;
  if (element.name === 'dl') return termsOf(element).pop() ?? element;
  if (element.name === 'tr') return childElements(element).filter((cell) => isHtml(cell, 'td') || isHtml(cell, 'th')).pop() ?? element;
  if (['table', 'thead', 'tbody', 'tfoot'].includes(element.name)) {
    return tableEnd(element) ?? element;
  }
  return element;
}

/** A description list's terms and descriptions in order, those grouped in a `<div>` of the list included (#1220 review N1). */
const termsOf = (list: ElementNode): ElementNode[] => childElements(list)
  .flatMap((child) => (isHtml(child, 'div') ? childElements(child) : [child]))
  .filter((child) => isHtml(child, 'dt') || isHtml(child, 'dd'));

/** The element inside `element` that holds phrasing at its start, as `phrasingEnd` for the end: a list's first item, a
 * description list's first term or description (in a group too), a table's caption or first row's first cell, a row group's or
 * row's first cell. A container with none of these holds the mark itself: a browser keeps an element written in a list where it
 * stands, and one written in a table or row group outside the table, which publication's own check then refuses (syzygy-x0j4.18,
 * #1220 review N1). */
function phrasingStart(element: ElementNode): ElementNode {
  if (element.namespace !== 'html') return element;
  const first = (names: readonly string[]): ElementNode | undefined => childElements(element).find((child) => child.namespace === 'html' && names.includes(child.name));
  if (['ul', 'ol'].includes(element.name)) return first(['li']) ?? element;
  if (element.name === 'dl') return termsOf(element)[0] ?? element;
  if (element.name === 'tr') return first(['td', 'th']) ?? element;
  if (['thead', 'tbody', 'tfoot'].includes(element.name)) {
    const row = first(['tr']);
    return row === undefined ? element : phrasingStart(row);
  }
  if (element.name === 'table') {
    const caption = first(['caption']);
    if (caption !== undefined) return caption;
    const row = [...elementsOf(element.children)].find((inner) => isHtml(inner, 'tr'));
    return row === undefined ? element : phrasingStart(row);
  }
  return element;
}

/** Whether `element` or one of its ancestors is the named HTML element. */
function inHtml(element: ElementNode, parentOf: ReadonlyMap<ElementNode, ElementNode | null>, name: string): boolean {
  for (let at: ElementNode | null = element; at !== null; at = parentOf.get(at) ?? null) if (isHtml(at, name)) return true;
  return false;
}

/** Where an inline mark about `element` goes: inside it, before its end tag, or inside the list item, caption or cell that ends
 * it, so the mark stays inside the block (PEX-REQ-034); after a link that holds it, since a link may hold no link; after a void
 * element. */
function inlinePlace(element: ElementNode, parentOf: ReadonlyMap<ElementNode, ElementNode | null>): number {
  let outerLink: ElementNode | undefined;
  for (let at: ElementNode | null = element; at !== null; at = parentOf.get(at) ?? null) {
    if (isHtml(at, 'a')) outerLink = at;
  }
  if (outerLink !== undefined) return outerLink.close!.end;
  const holder = phrasingEnd(element);
  return holder.close === null ? holder.open.end : holder.close.start;
}

function applyInsertions(text: string, insertions: readonly Insertion[]): string {
  const ordered = insertions.map((insertion, index) => ({ ...insertion, index })).sort((left, right) => left.at - right.at || left.index - right.index);
  let out = '';
  let from = 0;
  for (const insertion of ordered) {
    out += text.slice(from, insertion.at) + insertion.text;
    from = insertion.at;
  }
  return out + text.slice(from);
}

/** What a site holds as it is assembled: its files, its refusals, its trust failures, and the site paths that stand as a notice in
 * place of an authored page, with what a link into one should say. */
interface SiteState {
  readonly files: Record<string, string>;
  readonly refused: RefusedFile[];
  readonly trustFailures: TrustFailure[];
  readonly notices: Map<string, string>;
}

interface PageOutcome {
  readonly text: string;
  readonly route: RouteStop[];
  readonly checks: CheckResult[];
  readonly references: EvidenceReference[];
  readonly entries: ResolvedEntry[];
  readonly trustFailures: TrustFailure[];
  readonly figures: string[];
}

/** A failed opening or journey check to mark inside the page that holds what it is about (PEX-REQ-030, PEX-REQ-031). */
interface ContractMark {
  readonly check: 'opening' | 'journey';
  readonly element: ElementNode;
  readonly detail: string;
}

interface PageContext {
  readonly scrollRegions: boolean;
  readonly nextReference: () => number;
  readonly source: AdmittedSource;
  /** The authorship statement, as the shell writes it on every page. */
  readonly authorship: string;
  /** The run's raw-read disclosure, which every page carries (PEX-REQ-004). */
  readonly disclosure: Disclosure;
  /** The failed opening and journey checks that stand on this page, each marked inside the element it is about. */
  readonly contract: readonly ContractMark[];
}

const MARKED_CHECKS: Readonly<Record<StatementFinding['check'], TrustFailureClass>> = { 'statement-kind': 'statement-kind', qualification: 'qualification' };

const EXTERNAL_HREF = /^(?:[A-Za-z][A-Za-z0-9+.-]*:|\/\/)/u;

/** The opening and journey checks (PEX-REQ-030, PEX-REQ-031) over the pages the site publishes, in site order, read as authored:
 * a reference resolves as publication resolves it, and a page links to another when one of its links reaches that page and, with
 * a fragment, an element with that id in it. Each failure that is about an element is returned as a mark for its page. */
function readerContract(
  pages: readonly { readonly site: string; readonly document: MarkupDocument }[],
  source: AdmittedSource,
): { readonly results: readonly ContractResult[]; readonly marks: readonly (ContractMark & { readonly page: string })[] } {
  const ids = new Map(pages.map(({ site, document }) => [site, new Set([...elementsOf(document.children)].map((element) => attributeOf(element, 'id')).filter((id): id is string => id !== undefined))]));
  const read: ContractPage[] = pages.map(({ site, document }) => {
    const { body } = headAndBody(document);
    const parentOf = parents(document.children, null, new Map());
    const linksTo = new Set<string>();
    for (const element of elementsOf(body.children)) {
      const href = isHtml(element, 'a') ? attributeOf(element, 'href') : undefined;
      if (href === undefined || EXTERNAL_HREF.test(href)) continue;
      const [path = '', fragment] = href.split('#');
      const target = path === '' ? site : resolveSitePath(site, path);
      if (target === undefined || !ids.has(target)) continue;
      if (fragment !== undefined && fragment !== '' && !ids.get(target)!.has(fragment)) continue;
      if (target !== site) linksTo.add(target);
    }
    const resolves = (element: ElementNode): boolean => {
      const reference = attributeOf(element, 'data-pex-ref');
      if (reference === undefined) return false;
      const quotation = attributeOf(element, 'data-pex-quote') === undefined ? null : textOf(element);
      return resolveReference(reference, quotation, source).result === 'resolves';
    };
    return { site, body, statements: readStatements(body, parentOf), resolves, linksTo: [...linksTo] };
  });
  const results = [checkOpening(read), checkJourney(read)];
  const marks = results.flatMap((result) => (result.result === 'failed' && result.at !== undefined
    ? [{ page: result.at.page, check: result.check, element: result.at.element, detail: result.detail }]
    : []));
  return { results, marks };
}

/** One admitted page with the shell's marks inserted, its route stops, its checks and its evidence references. */
function publishPage(name: string, text: string, document: MarkupDocument, context: PageContext): PageOutcome {
  const site = pagePath(name);
  const { head, body } = headAndBody(document);
  const parentOf = parents(document.children, null, new Map());
  const insertions: Insertion[] = [
    { at: head.close!.start, text: `<link rel="stylesheet" href="../${SHELL_STYLESHEET}" ${SHELL_ATTRIBUTE}="style">` },
    { at: body.open.end, text: `${disclosureRoute(context.disclosure, '../')}<p ${SHELL_ATTRIBUTE}="navigation"><a href="../${ENTRY_PAGE}">Contents of this explanation</a></p>${context.authorship}` },
  ];
  const route: RouteStop[] = [];
  const checks: CheckResult[] = [];
  const references: EvidenceReference[] = [];
  const entries: ResolvedEntry[] = [];
  const trustFailures: TrustFailure[] = [];
  const figures: string[] = [];
  let markCount = 0;
  let citeCount = 0;
  /** A failed check's mark, with an anchor so the run record can name where it stands. */
  const failedMark = (check: CheckName, detail: string, element: 'span' | 'p' = 'span'): { mark: string; subject: string } => {
    markCount += 1;
    const id = `pex-check-${markCount}`;
    return {
      mark: `<${element} ${SHELL_ATTRIBUTE}="failed-check" data-pex-check="${check}" id="${id}"> Check failed: ${wrappingText(detail)}.</${element}>`,
      subject: `${site}#${id}`,
    };
  };
  const anchor = (id: string): string => `<span ${SHELL_ATTRIBUTE}="anchor" id="${id}"></span>`;
  /** An evidence reference's route mark, its entry and its checks. `citedAt` is the fragment where the citing statement begins
   * in this page, which the entry's "cited by" link targets: the figure's anchor for a figure's reference, else an anchor the
   * caller inserts at the statement's start. */
  const evidenceMark = (element: ElementNode, figure: ElementNode | undefined, citedAt: string): { mark: string; stop: RouteStop } => {
    const reference = attributeOf(element, 'data-pex-ref')!;
    const id = `pex-ref-${context.nextReference()}`;
    const quotation = attributeOf(element, 'data-pex-quote') === undefined ? null : textOf(element);
    const outcome = resolveReference(reference, quotation, context.source);
    const subject = `${EVIDENCE_PAGE}#${id}`;
    const recorded: EvidenceReference = outcome.result === 'resolves'
      ? { id, page: site, reference, result: 'resolves' }
      : { id, page: site, reference, result: 'fails', reason: outcome.reason };
    references.push(recorded);
    entries.push({
      reference: recorded,
      citedAt,
      outcome: outcome.result === 'resolves'
        ? { cited: outcome.cited, ...(outcome.redactedLines === undefined ? {} : { redactedLines: outcome.redactedLines }) }
        : { failure: `${outcome.reason}: ${outcome.detail}` },
    });
    const words = describeReference(reference);
    const label = figure === undefined ? `Evidence: ${words}` : `Evidence of the figure: ${words}`;
    const linkText = wrappingText(`[evidence: ${words}]`, inHtml(element, parentOf, 'table') ? 'table' : 'page');
    let mark = `<span ${SHELL_ATTRIBUTE}="evidence-route"> <a href="../${EVIDENCE_PAGE}#${id}">${linkText}</a></span>`;
    if (outcome.result === 'resolves') {
      checks.push({ check: 'reference', subject, result: 'passed', detail: quotation === null ? 'the cited lines exist in the admitted source at the pinned commit' : 'the cited lines exist in the admitted source at the pinned commit, and the quotation matches them' });
    } else {
      const detail = `this reference does not resolve at the pinned commit (${outcome.reason}): ${outcome.detail}`;
      const failed = failedMark('reference', detail);
      mark += failed.mark;
      checks.push({ check: 'reference', subject, result: 'failed', detail: `${outcome.reason}: ${outcome.detail}` });
      trustFailures.push({ class: 'reference', foundBy: 'check:reference', subject: failed.subject, detail: `${outcome.reason}: ${outcome.detail}` });
    }
    return { mark, stop: { kind: 'evidence', href: `${EVIDENCE_PAGE}#${id}`, label } };
  };

  // Kinds (PEX-REQ-033): a label in words at each kind block's start; a failed kind or qualification check marked at its block.
  const statements = readStatements(body, parentOf);
  for (const { element, kind } of statements.kinds) {
    const start = phrasingStart(element);
    insertions.push({ at: start.open.end, text: `<span ${SHELL_ATTRIBUTE}="kind">[${escapeHtml(entry(KIND_WORDS, kind))}] </span>` });
  }
  for (const finding of statements.findings) {
    const failed = failedMark(finding.check, finding.detail);
    const at = finding.after ? (finding.element.close ?? finding.element.open).end : inlinePlace(finding.element, parentOf);
    insertions.push({ at, text: failed.mark });
    checks.push({ check: finding.check, subject: failed.subject, result: 'failed', detail: finding.detail });
    trustFailures.push({ class: entry(MARKED_CHECKS, finding.check), foundBy: `check:${finding.check}`, subject: failed.subject, detail: finding.detail });
  }
  for (const check of ['statement-kind', 'qualification'] as const) {
    if (statements.findings.some((finding) => finding.check === check)) continue;
    checks.push({
      check, subject: site, result: 'passed',
      detail: check === 'statement-kind' ? 'every block of the page is marked with one kind the conventions name, or as framing' : 'every qualification of the page stands inside a block',
    });
  }
  for (const side of statements.disagreements) {
    const other = inHtml(side.element, parentOf, 'a')
      ? `the statement of ${escapeHtml(entry(KIND_WORDS, side.otherKind))} marked <code>${wrappingText(side.otherId)}</code>`
      : `<a href="#${escapeHtml(side.otherId)}">the statement of ${escapeHtml(entry(KIND_WORDS, side.otherKind))}</a>`;
    insertions.push({
      at: inlinePlace(side.element, parentOf),
      text: `<span ${SHELL_ATTRIBUTE}="disagreement"> Marked disagreement: this statement of ${escapeHtml(entry(KIND_WORDS, side.kind))} disagrees with ${other}.</span>`,
    });
  }

  // The opening and journey checks (PEX-REQ-030, PEX-REQ-031) are read over the whole site before any page is published; a
  // failure that is about an element of this page is marked inside it, at its end, after the shell's other marks there: the
  // opening's or journey's anchor stays at its start.
  const contractInsertions: Insertion[] = [];
  for (const mark of context.contract) {
    const failed = failedMark(mark.check, mark.detail);
    contractInsertions.push({ at: inlinePlace(mark.element, parentOf), text: failed.mark });
    checks.push({ check: mark.check, subject: failed.subject, result: 'failed', detail: mark.detail });
    trustFailures.push({ class: 'opening-or-journey', foundBy: `check:${mark.check}`, subject: failed.subject, detail: mark.detail });
  }

  const counters = { opening: 0, journey: 0, figure: 0, drawing: 0 };
  const inFigure = new Set<ElementNode>();
  for (const element of elementsOf(body.children)) {
    const drawing = element.namespace === 'svg' && element.name === 'svg' && parentOf.get(element)?.namespace !== 'svg';
    if (context.scrollRegions && (isHtml(element, 'table') || (drawing && inFigure.has(element)))) {
      const tag = drawing ? 'span' : 'div';
      insertions.push(
        { at: element.open.start, text: `<${tag} data-pex="scroll" tabindex="0">` },
        { at: element.close?.end ?? element.open.end, text: `</${tag}>` },
      );
    }
    // A drawing outside a figure marked data-pex-figure is a figure with no text equivalent: its check fails at the drawing, and
    // it is a stop of the route like every figure (syzygy-x0j4.17). Elements are visited in document order, so a marked figure's
    // drawings are in `inFigure` before they are reached.
    if (drawing && !inFigure.has(element)) {
      counters.drawing += 1;
      const detail = 'the drawing stands outside a figure marked data-pex-figure, so it has no text equivalent';
      const failed = failedMark('text-equivalent', detail);
      insertions.push({ at: element.close!.end, text: failed.mark });
      checks.push({ check: 'text-equivalent', subject: failed.subject, result: 'failed', detail });
      // The route's stop is an anchor before the drawing, not the failed mark after it: a view scrolled to the mark puts the
      // drawing above the viewport, so a capture of the stop would not show it (syzygy-x0j4.38, the #1236 review's S1 carry).
      const drawingId = `pex-drawing-${counters.drawing}`;
      insertions.push({ at: element.open.start, text: anchor(drawingId) });
      route.push({ kind: 'figure', href: `${site}#${drawingId}`, label: `Drawing ${counters.drawing} of ${name}, outside a marked figure (no text equivalent: check failed)` });
      // An edge marked outside a marked figure: no figure's edge check reads it, so its reference check fails where it stands,
      // after the drawing (x0j4.6.1 review N3).
      const strays = [...elementsOf(element.children)].filter((inner) => inner.namespace === 'svg' && hasAttribute(inner, 'data-pex-edge'));
      strays.forEach((_edge, index) => {
        const strayDetail = `the drawing's marked edge ${index + 1} of ${strays.length} stands outside a figure marked data-pex-figure, so no figure's edge check reads its evidence reference`;
        const stray = failedMark('reference', strayDetail);
        insertions.push({ at: element.close!.end, text: stray.mark });
        checks.push({ check: 'reference', subject: stray.subject, result: 'failed', detail: strayDetail });
        trustFailures.push({ class: 'reference', foundBy: 'check:reference', subject: stray.subject, detail: strayDetail });
      });
      continue;
    }
    if (element.namespace !== 'html') continue;
    for (const kind of ['opening', 'journey'] as const) {
      if (hasAttribute(element, `data-pex-${kind}`) && element.close !== null) {
        put(counters, kind, entry(counters, kind) + 1);
        const id = `pex-${kind}-${entry(counters, kind)}`;
        // At the element's first phrasing, so a table, list or row never holds the anchor as a child (syzygy-x0j4.18).
        insertions.push({ at: phrasingStart(element).open.end, text: anchor(id) });
        route.push({ kind, href: `${site}#${id}`, label: `${kind === 'opening' ? 'Opening' : 'Journey'} (${name})` });
      }
    }
    if (!isHtml(element, 'figure') || !hasAttribute(element, 'data-pex-figure') || element.close === null) continue;
    counters.figure += 1;
    const n = counters.figure;
    const figureId = `pex-figure-${n}`;
    const caption = [...elementsOf(element.children)].find((inner) => isHtml(inner, 'figcaption'));
    const title = caption === undefined ? `Figure ${n} of ${name}` : `Figure ${n} of ${name}: ${textOf(caption)}`;
    insertions.push({ at: element.open.end, text: anchor(figureId) });
    const descendants = [...elementsOf(element.children)];
    for (const inner of descendants) inFigure.add(inner);
    const equivalent = descendants.find((inner) => inner.namespace === 'html' && hasAttribute(inner, 'data-pex-text-equivalent') && inner.close !== null);
    // Every drawing of the figure is read, not its first alone (syzygy-x0j4.17).
    const drawings = descendants.filter((inner) => inner.namespace === 'svg' && inner.name === 'svg' && parentOf.get(inner)?.namespace !== 'svg');
    const labels = descendants.filter((inner) => inner.namespace === 'svg' && inner.name === 'text').map((inner) => textOf(inner)).filter((label) => label !== '');
    const subject = `${site}#${figureId}`;
    const authoredId = attributeOf(element, 'id');
    figures.push(subject, ...(authoredId === undefined || authoredId === '' ? [] : [`${site}#${authoredId}`]));
    const atEnd: string[] = [];
    const said = equivalent === undefined ? '' : equivalentText(equivalent);
    if (equivalent === undefined || said === '') {
      route.push({ kind: 'figure', href: subject, label: `${title} (no text equivalent: check failed)` });
      checks.push({ check: 'text-equivalent', subject, result: 'failed', detail: 'the figure has no text equivalent' });
      atEnd.push(`<p ${SHELL_ATTRIBUTE}="failed-check" data-pex-check="text-equivalent">Check failed: this figure has no text equivalent.</p>`);
    } else {
      const textId = `pex-text-${n}`;
      insertions.push({ at: phrasingStart(equivalent).open.end, text: anchor(textId) });
      route.push({ kind: 'text-equivalent', href: `${site}#${textId}`, label: `${title} (text equivalent)` });
      if (labels.length === 0) {
        const why = drawings.length === 0 ? 'the figure holds no SVG drawing' : drawings.length === 1 ? 'the drawing has no label a parser reads as text' : 'no drawing of the figure has a label a parser reads as text';
        checks.push({ check: 'text-equivalent', subject, result: 'not-run', detail: `label check not run: ${why}` });
        atEnd.push(`<p ${SHELL_ATTRIBUTE}="check-not-run" data-pex-check="text-equivalent">Label check not run: ${why}.</p>`);
      } else {
        const missing = labels.filter((label) => !namesLabel(said, label));
        if (missing.length > 0) {
          const list = missing.map((label) => JSON.stringify(label)).join(', ');
          checks.push({ check: 'text-equivalent', subject, result: 'failed', detail: `the text equivalent does not name ${list}` });
          atEnd.push(`<p ${SHELL_ATTRIBUTE}="failed-check" data-pex-check="text-equivalent">Check failed: the text equivalent does not name ${wrappingText(list)}, which the figure shows.</p>`);
        } else {
          const of = drawings.length === 1 ? 'the drawing' : `its ${drawings.length} drawings`;
          checks.push({ check: 'text-equivalent', subject, result: 'passed', detail: `the text equivalent names all ${labels.length} labels of ${of}` });
        }
      }
    }
    // Every edge, condition and transition the conventions mark (`data-pex-edge`) carries an evidence reference, on itself or on
    // a group around it inside the drawing (PEX-REQ-032). One with none is kept as drawn, and a failed reference check is marked
    // at the figure: the capability never removes an edge. Whether an unmarked shape draws one is the coach's judgment.
    const edges = descendants.filter((inner) => inner.namespace === 'svg' && hasAttribute(inner, 'data-pex-edge'));
    const supported = (edge: ElementNode): boolean => {
      for (let at: ElementNode | null = edge; at !== null && at.namespace === 'svg'; at = parentOf.get(at) ?? null) {
        if (hasAttribute(at, 'data-pex-ref') && (at === edge || at.name === 'g')) return true;
      }
      return false;
    };
    edges.forEach((edge, index) => {
      if (supported(edge)) return;
      const detail = `the figure's marked edge ${index + 1} of ${edges.length} carries no evidence reference, on itself or on a group around it`;
      const failed = failedMark('reference', detail, 'p');
      atEnd.push(failed.mark);
      checks.push({ check: 'reference', subject: failed.subject, result: 'failed', detail });
      trustFailures.push({ class: 'reference', foundBy: 'check:reference', subject: failed.subject, detail });
    });
    if (edges.length > 0 && edges.every(supported)) {
      checks.push({ check: 'reference', subject, result: 'passed', detail: `each of the figure's ${edges.length} marked ${edges.length === 1 ? 'edge' : 'edges'} carries an evidence reference` });
    }
    // A reference on the drawing's parts or on the figure itself: its route sits in the figure, after the drawing.
    const figureReferences = [element, ...descendants].filter((inner) => hasAttribute(inner, 'data-pex-ref') && (inner === element || inner.namespace === 'svg'));
    const marks = figureReferences.map((inner) => evidenceMark(inner, element, figureId));
    if (marks.length > 0) atEnd.unshift(`<p ${SHELL_ATTRIBUTE}="evidence-routes">${marks.map((mark) => mark.mark).join('')}</p>`);
    route.push(...marks.map((mark) => mark.stop));
    insertions.push({ at: element.close.start, text: atEnd.join('') });
  }
  for (const element of elementsOf(body.children)) {
    if (!hasAttribute(element, 'data-pex-ref') || isHtml(element, 'figure') && hasAttribute(element, 'data-pex-figure')) continue;
    if (inFigure.has(element) && element.namespace === 'svg') continue;
    let place: ElementNode = element;
    // A reference inside a drawing outside a figure: its route goes after the drawing.
    if (element.namespace === 'svg') while (place.name !== 'svg' || parentOf.get(place)?.namespace === 'svg') place = parentOf.get(place)!;
    // The way back from the evidence page: an anchor where the citing statement begins, before a drawing it is in (x0j4.24).
    citeCount += 1;
    const citedAt = `pex-cite-${citeCount}`;
    insertions.push({ at: place.namespace === 'svg' ? place.open.start : phrasingStart(element).open.end, text: anchor(citedAt) });
    const mark = evidenceMark(element, undefined, citedAt);
    insertions.push({ at: place.namespace === 'svg' ? place.close!.end : inlinePlace(place, parentOf), text: mark.mark });
    // The route holds the evidence routes of its own stops: a figure's, a drawing's outside a figure, an opening's and a journey's.
    let onRoute = inFigure.has(element) || element.namespace === 'svg';
    for (let at: ElementNode | null = element; at !== null && !onRoute; at = parentOf.get(at) ?? null) {
      onRoute = at.namespace === 'html' && (hasAttribute(at, 'data-pex-opening') || hasAttribute(at, 'data-pex-journey'));
    }
    if (onRoute) route.push(mark.stop);
  }
  return { text: applyInsertions(text, [...insertions, ...contractInsertions]), route, checks, references, entries, trustFailures, figures };
}

/** The statement every page of a published candidate carries (PEX-REQ-033): a model session composed the account, under this
 * recipe, through this provider. Either may be Unknown, with its reason. */
export function authorshipStatement(recipeIdentity: string | Unknown | undefined, provider: string | Unknown): string {
  const named = (value: string | Unknown): string => (isUnknown(value)
    ? `<span data-pex-unknown="">Unknown: ${wrappingText(value.unknown)}</span>`
    : `<code>${wrappingText(value)}</code>`);
  const recipe = named(recipeIdentity ?? { unknown: 'the run could not establish the recipe\'s identity' });
  return `<p ${SHELL_ATTRIBUTE}="authorship">This account was composed by a model session: recipe ${recipe}, provider ${named(provider)}. Each statement in it is the author's reading of the source, whatever kind it is marked.</p>`;
}

/** A page of the shell's own, with the disclosure's route and machine form first in its body, then the authorship statement. */
const shellPage = (title: string, stylesheet: string, body: string, disclosure: Disclosure, authorship: string): string => [
  '<!DOCTYPE html>',
  '<html lang="en">',
  '<head>',
  '<meta charset="utf-8">',
  `<title>${escapeHtml(title)}</title>`,
  `<link rel="stylesheet" href="${stylesheet}">`,
  '</head>',
  '<body>',
  disclosureRoute(disclosure, stylesheet.startsWith('../') ? '../' : ''),
  authorship,
  body,
  '</body>',
  '</html>',
  '',
].join('\n');

function refusalNotice(
  name: string,
  classes: readonly RefusalClass[],
  found: readonly string[],
  disclosure: Disclosure,
  authorship: string,
  marked = false,
): string {
  const named = classes.map((cls) => `<span data-pex-class="${cls}">${cls}</span>`).join(', ');
  const why = marked
    ? 'was admitted, but with the shell\'s marks placed in it the page holds what publication does not admit, so it is not published'
    : 'holds what publication does not admit, so it is not published';
  const details = found.length === 0
    ? []
    : [
      '<h2>What was found</h2>',
      '<ul>',
      ...found.map((line) => `<li>${wrappingText(line)}</li>`),
      '</ul>',
    ];
  return shellPage(`Refused at publication: ${name}`, `../${SHELL_STYLESHEET}`, [
    `<main ${SHELL_ATTRIBUTE}="refusal">`,
    '<h1>This page was refused at publication</h1>',
    `<p>The authored page <code>${wrappingText(name)}</code> ${why}, and nothing of it was removed or rewritten to make it publishable. Refused: ${named}. The run record names the page and what was found.</p>`,
    ...details,
    `<p><a href="../${ENTRY_PAGE}">Contents of this explanation</a></p>`,
    '</main>',
  ].join('\n'), disclosure, authorship);
}

/** Why an item withheld unread was not read, in words (x0j4.16). */
function unreadBecause(reason: UnreadReason): string {
  if (reason === 'not-a-regular-file') return 'it is not a regular file (a link, or another kind of entry)';
  if (reason === 'past-the-file-limit') return "it lies past the result's limit on its count of files";
  return "it would take the result past its limit on bytes";
}

/** A withheld item's digest in words: Unknown for an item not read, which has none recorded. */
const digestOf = (item: WithheldItem): string => (item.unread === undefined ? `its digest ${item.sha256}` : 'its digest is Unknown, since no byte of it was read');

/** What a withheld item's notice and trust failure say: why it was withheld, by class and detector ids, never the matched text. */
function withheldBecause(item: WithheldItem): string {
  if (item.unread !== undefined) return `${unreadBecause(item.unread)}, so it was neither read nor screened, and was withheld as unclassifiable`;
  if (item.class === 'unclassifiable-excluded') return 'it could not be screened (it is not UTF-8 text, or the policy could not be applied to it), so it was withheld as unclassifiable';
  return item.detectors.length === 0
    ? 'it matched the secret-detection policy (no detector is recorded for it)'
    : `it matched the secret-detection policy, by the detector${item.detectors.length === 1 ? '' : 's'} ${item.detectors.join(', ')}`;
}

function withheldNotice(name: string, item: WithheldItem, disclosure: Disclosure, authorship: string): string {
  const detectors = item.detectors.length === 0
    ? ''
    : ` Detector${item.detectors.length === 1 ? '' : 's'} that matched: ${item.detectors.map((id) => `<code>${wrappingText(id)}</code>`).join(', ')}.`;
  // Line positions are not recorded: the policy retains detectorId, not a position, for an item excluded whole (syzygy-x0j4.13).
  const where = item.class === 'excluded-artifact'
    ? ' Where in the page it matched is Unknown: for an item withheld whole the declared policy keeps the detector ids and no position, so no line is recorded.'
    : '';
  const digest = item.unread === undefined
    ? `The author's page had the digest <code>${wrappingText(item.sha256)}</code>.`
    : 'The page digest is Unknown because the file was not read.';
  return shellPage(`Withheld by screening: ${name}`, `../${SHELL_STYLESHEET}`, [
    `<main ${SHELL_ATTRIBUTE}="withheld">`,
    '<h1>This page was withheld by secret screening</h1>',
    `<p>The page <code>${wrappingText(name)}</code> that the author wrote was withheld whole before publication, because ${wrappingText(withheldBecause(item))}. Nothing of it is published or kept, and it was not judged or refused by publication. ${digest}${detectors} The run record names the page, its digest and the detectors; the matched text is recorded nowhere.${where}</p>`,
    `<p><a href="../${ENTRY_PAGE}">Contents of this explanation</a></p>`,
    '</main>',
  ].join('\n'), disclosure, authorship);
}

function entryPage(
  route: readonly RouteStop[], pages: readonly string[], refused: readonly RefusedFile[], withheld: readonly WithheldFile[], disclosure: Disclosure, authorship: string,
  routeMarks: readonly string[] = [],
): string {
  const stops = route.length === 0
    ? '<p>No stop: the published pages mark no opening, journey or figure.</p>'
    : `<ol>\n${route.map((stop) => `<li><a href="${escapeHtml(stop.href)}">${wrappingText(stop.label)}</a></li>`).join('\n')}\n</ol>`;
  const published = pages.length === 0
    ? '<p>No authored page was published.</p>'
    : `<ul>\n${pages.map((name) => `<li><a href="${PAGES_DIRECTORY}/${escapeHtml(name)}">${wrappingText(name)}</a></li>`).join('\n')}\n</ul>`;
  const refusals = refused.length === 0
    ? '<p>Nothing was refused.</p>'
    : `<ul>\n${refused.map((file) => {
      const what = file.notice === null ? `<code>${wrappingText(file.path)}</code>` : `<a href="${escapeHtml(file.notice)}">${wrappingText(file.path)}</a>`;
      return `<li>${what}: ${file.classes.map((cls) => `<span data-pex-class="${cls}">${cls}</span>`).join(', ')}</li>`;
    }).join('\n')}\n</ul>`;
  const withheldList = withheld.length === 0
    ? '<p>Nothing was withheld by screening.</p>'
    : `<ul>\n${withheld.map((file) => `<li>${file.notice === null ? `<code>${wrappingText(file.path)}</code>` : `<a href="${escapeHtml(file.notice)}">${wrappingText(file.path)}</a>`}</li>`).join('\n')}\n</ul>`;
  return shellPage('Contents of this explanation', SHELL_STYLESHEET, [
    `<main ${SHELL_ATTRIBUTE}="contents">`,
    '<h1>Contents of this explanation</h1>',
    `<nav aria-label="${ROUTE_LABEL}" ${SHELL_ATTRIBUTE}="route">`,
    `<h2>${ROUTE_LABEL}</h2>`,
    stops,
    ...routeMarks,
    '</nav>',
    `<section ${SHELL_ATTRIBUTE}="pages">`,
    '<h2>Published pages</h2>',
    published,
    '</section>',
    `<section ${SHELL_ATTRIBUTE}="refused">`,
    '<h2>Refused at publication</h2>',
    refusals,
    '</section>',
    `<section ${SHELL_ATTRIBUTE}="withheld">`,
    '<h2>Withheld by secret screening</h2>',
    withheldList,
    '</section>',
    `<p><a href="${SOURCE_PAGE_PATH}">The source this explanation reads</a></p>`,
    '</main>',
  ].join('\n'), disclosure, authorship);
}

/** What a check shows, said beside the first check mark of every page that carries one (PEX-REQ-022). */
export const WHAT_A_CHECK_SHOWS = 'What a check shows: a resolving reference shows only that the cited text exists at the pinned commit, not that a statement is right.';

/** The site path of the run's source page, written when the run stops (`shell-pages.ts`). */
const SOURCE_PAGE_PATH = 'source.html';

interface ResolvedEntry {
  readonly reference: EvidenceReference;
  /** The fragment, in the citing page, of where the citing statement begins: the way back from the entry (syzygy-x0j4.24). */
  readonly citedAt: string;
  /** The cited lines when the reference resolves (plus withheld-line count for a `redacted-span` file), or why it fails. */
  readonly outcome: { readonly cited: string; readonly redactedLines?: number } | { readonly failure: string };
}

function evidencePage(commit: string, entries: readonly ResolvedEntry[], disclosure: Disclosure, authorship: string): string {
  const entry = ({ reference: ref, citedAt, outcome }: ResolvedEntry): string => {
    const where = `<code>${wrappingText(describeReference(ref.reference))}</code> at the pinned commit <code>${wrappingText(commit)}</code>, cited by <a href="${escapeHtml(ref.page)}#${citedAt}">${wrappingText(ref.page.slice(PAGES_DIRECTORY.length + 1))}</a>`;
    let result: string;
    if ('cited' in outcome) {
      const disclosureNote = outcome.redactedLines === undefined
        ? ''
        : `\n<p data-pex="redacted-lines">Note: this file has ${outcome.redactedLines} ${outcome.redactedLines === 1 ? 'line' : 'lines'} withheld by secret screening (outside this cited range).</p>`;
      result = `<p>The cited text exists at the pinned commit:</p>${disclosureNote}\n<pre data-pex="cited-text">${wrappingText(outcome.cited)}</pre>`;
    } else {
      result = `<p ${SHELL_ATTRIBUTE}="failed-check" data-pex-check="reference">Check failed: this reference does not resolve at the pinned commit (${wrappingText(outcome.failure)}).</p>`;
    }
    return `<li id="${ref.id}">${where}\n${result}</li>`;
  };
  const items = entries.length === 0
    ? '<p>No page cites an evidence reference.</p>'
    : `<ol>\n${entries.map(entry).join('\n')}\n</ol>`;
  return shellPage('Evidence routes', SHELL_STYLESHEET, [
    `<main ${SHELL_ATTRIBUTE}="evidence">`,
    '<h1>Evidence routes</h1>',
    `<p>Each entry names a path of the subject at the pinned commit <code>${wrappingText(commit)}</code>, the lines a statement cites and, where the reference resolves, the text of those lines in the source the run admitted. This page says where a statement points; it does not say that the statement is right.</p>`,
    items,
    // The way back to the contents, in one step (syzygy-x0j4.24).
    `<p><a href="${ENTRY_PAGE}">Contents of this explanation</a></p>`,
    '</main>',
  ].join('\n'), disclosure, authorship);
}

/** Every local stylesheet a published HTML file links, resolved to a site path. */
function linkedStylesheets(sitePath: string, document: MarkupDocument): string[] {
  const directory = sitePath.includes('/') ? sitePath.slice(0, sitePath.lastIndexOf('/') + 1) : '';
  const found: string[] = [];
  for (const element of elementsOf(document.children)) {
    if (!isHtml(element, 'link')) continue;
    const href = attributeOf(element, 'href');
    if (href === undefined) continue;
    const segments = `${directory}${href}`.split('/');
    const resolved: string[] = [];
    for (const segment of segments) {
      if (segment === '..') resolved.pop();
      else if (segment !== '.' && segment !== '') resolved.push(segment);
    }
    found.push(resolved.join('/'));
  }
  return found;
}

/** Checks every link of the site (PEX-REQ-021), marks each that does not resolve where it stands and each external one as
 * external, and keeps every link. */
function markLinks(files: Record<string, string>, notices: ReadonlyMap<string, string>, commandPaths: readonly string[]): { readonly checks: CheckResult[]; readonly trustFailures: TrustFailure[] } {
  const checks: CheckResult[] = [];
  const trustFailures: TrustFailure[] = [];
  const byPage = new Map<string, Insertion[]>();
  let count = 0;
  for (const link of checkLinks(files, commandPaths)) {
    const subject = `${link.page}: ${link.href}`;
    if (link.result === 'resolves') {
      checks.push({ check: 'link', subject, result: 'passed', detail: link.detail });
      continue;
    }
    let text: string;
    if (link.result === 'external') {
      checks.push({ check: 'link', subject, result: 'external', detail: link.detail });
      text = `<span ${SHELL_ATTRIBUTE}="external"> (an external link, outside this explanation: not fetched)</span>`;
    } else {
      count += 1;
      const id = `pex-link-${count}`;
      // A link into a page that stands as a notice says why the page is not there, so a withheld page does not read as a page
      // the author wrote without the target (syzygy-x0j4.13).
      const target = resolveSitePath(link.page, link.href.split('#')[0] ?? '');
      const instead = target === undefined ? undefined : notices.get(target);
      const detail = instead === undefined ? link.detail : `${link.detail}; ${instead}`;
      checks.push({ check: 'link', subject: `${link.page}#${id}`, result: 'failed', detail: `the link to ${link.href} does not resolve: ${detail}` });
      trustFailures.push({ class: 'link', foundBy: 'check:link', subject: `${link.page}#${id}`, detail: `the link to ${link.href} does not resolve: ${detail}` });
      text = `<span ${SHELL_ATTRIBUTE}="failed-check" data-pex-check="link" id="${id}"> Check failed: this link does not resolve in the site (${wrappingText(detail)}).</span>`;
    }
    const list = byPage.get(link.page) ?? [];
    list.push({ at: link.at, text });
    byPage.set(link.page, list);
  }
  for (const [page, insertions] of byPage) put(files, page, applyInsertions(own(files, page)!, insertions));
  return { checks, trustFailures };
}

/** `text` with the sentence on what a check shows beside its first check mark, a failed or unrun check's, when it has one. */
function besideFirstMark(text: string): string {
  const document = readMarkup(text);
  if ('fault' in document) return text;
  for (const element of elementsOf(document.children)) {
    const value = attributeOf(element, SHELL_ATTRIBUTE);
    if (value !== 'failed-check' && value !== 'check-not-run') continue;
    const tag = element.name === 'p' ? 'p' : 'span';
    const at = (element.close ?? element.open).end;
    return `${text.slice(0, at)}<${tag} ${SHELL_ATTRIBUTE}="what-a-check-shows"> ${WHAT_A_CHECK_SHOWS}</${tag}>${text.slice(at)}`;
  }
  return text;
}

/** Publishes one candidate. */
export function publish(input: PublicationInput): Publication {
  const candidate = candidateIdentity(input.commit, input.recipeIdentity, input.authored, input.withheld);
  const authorship = authorshipStatement(input.recipeIdentity, input.provider);
  const authored = [...input.authored].sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  // What classifying the authored files decides, before any page is published: notices, refusals and trust failures.
  const classified: SiteState = { files: {}, refused: [], trustFailures: [], notices: new Map() };
  const { files, refused, trustFailures, notices } = classified;
  const refuseIn = (into: SiteState, path: string, findings: readonly Finding[], page: boolean, marked = false): void => {
    const classes = classesOf(findings);
    const found = findings.map((finding) => `${finding.class}: ${finding.detail}`);
    const notice = page ? pagePath(path) : null;
    into.refused.push({ path, classes, found, notice });
    if (notice !== null) {
      put(into.files, notice, refusalNotice(path, classes, found, input.disclosure, authorship, marked));
      into.notices.set(notice, `${notice} stands as a notice in place of the page, which publication refused (${classes.join(', ')})`);
      const detail = found.length === 0
        ? `the page was refused: ${classes.join(', ')}`
        : `the page was refused (${classes.join(', ')}): ${found.join('; ')}`;
      into.trustFailures.push({ class: 'refused-page', foundBy: 'check:publication', subject: notice, detail });
    } else if (READS_AS_PAGE.test(path)) {
      // A page refused for its name has no place in the site to hold a notice: the contents name it, and it is a refused page all
      // the same (syzygy-x0j4.18). Its subject is the authored path, since it is published nowhere.
      into.trustFailures.push({ class: 'refused-page', foundBy: 'check:publication', subject: path, detail: `the page was refused for its name, so its notice belongs in the contents: ${classes.join(', ')}` });
    }
  };
  const refuse = (path: string, findings: readonly Finding[], page: boolean): void => refuseIn(classified, path, findings, page);

  // What the run's screening withheld from this result. A body item is recognised only where the authored file is the marker
  // itself and the run recorded the withholding at that path: a page the author wrote to read like the marker is judged as
  // authored, and a recorded withholding never hides an authored page.
  const withheld: WithheldFile[] = [];
  const withheldBodies = new Map<string, WithheldItem>();
  for (const item of input.withheld ?? []) {
    if (item.item === 'body') {
      withheldBodies.set(item.file, item);
    } else {
      trustFailures.push({ class: 'redaction', foundBy: 'check:screening', subject: 'a file name', detail: `a file of the attempt was not kept, because its name was withheld: ${withheldBecause(item)}; ${digestOf(item)}` });
      // The contents list it by the marker that stands for its name, so the site shows the withholding as well as the record
      // (PEX-REQ-002 as 0.2.7 settles it; syzygy-x0j4.20 item 1).
      withheld.push({ path: item.file, notice: null });
    }
  }
  const isMarker = (bytes: Uint8Array): boolean => decodeUtf8(bytes) === WITHHELD_MARKER;
  const matched = new Set<string>();

  const list = 'fault' in input.constructs ? undefined : input.constructs;
  // Older, explicitly selected recipes must still publish under their own closed lists.
  const overflow = list?.shellOnly.css.properties.get('overflow-x');
  const reset = list?.shellOnly.css.properties.get('all');
  const scrollRegions = list?.shellOnly.htmlAttributes.has('tabindex') === true
    && (overflow === '*' || overflow?.has('auto') === true)
    && (reset === '*' || reset?.has('revert') === true);
  const stylesheets = new Map<string, readonly Finding[]>();
  const pages: AuthoredFile[] = [];
  for (const file of authored) {
    const kind = AUTHORED_NAME.exec(file.path)?.[1];
    const screened = withheldBodies.get(file.path);
    if (screened !== undefined && isMarker(file.bytes)) {
      const notice = kind === 'html' ? pagePath(file.path) : null;
      withheld.push({ path: file.path, notice });
      matched.add(file.path);
      // A file with no notice is published nowhere, so its subject is the authored path, not a site path (#1213 review N1).
      trustFailures.push({ class: 'redaction', foundBy: 'check:screening', subject: notice ?? file.path, detail: `the file was withheld by screening before publication: ${withheldBecause(screened)}; ${digestOf(screened)}` });
      if (notice !== null) {
        put(files, notice, withheldNotice(file.path, screened, input.disclosure, authorship));
        notices.set(notice, `${notice} stands as a notice in place of the page, which secret screening withheld`);
      }
      // A withheld name of a kind publication does not admit is still refused for its name, which is the author's.
      if (kind === undefined) refuse(file.path, [{ class: 'unlisted-file', detail: 'a file publication does not admit: one flat name ending .html or .css' }], false);
      continue;
    }
    if (kind === undefined) {
      refuse(file.path, [{ class: 'unlisted-file', detail: 'a file publication does not admit: one flat name ending .html or .css' }], false);
    } else if (list === undefined) {
      refuse(file.path, [{ class: 'unlisted-construct', detail: `the recipe states no closed list: ${(input.constructs as { fault: string }).fault}` }], kind === 'html');
    } else if (kind === 'css') {
      const findings = judgeStylesheet(file.bytes, list);
      stylesheets.set(file.path, findings);
      if (findings.length > 0) refuse(file.path, findings, false);
      else put(files, pagePath(file.path), decodeUtf8(file.bytes)!);
    } else {
      pages.push(file);
    }
  }

  // A body withholding of the attempt that no marker file answers is still a redaction in generated content: a file the run
  // built for the working directory, one intake did not read past the result's limits, or one recorded withheld whose file
  // publication received is not the marker (then judged as authored above). Each is a trust failure and a line of the contents
  // (#1213 review S1).
  const kept = new Set(authored.map((file) => file.path));
  for (const [path, item] of withheldBodies) {
    if (matched.has(path)) continue;
    withheld.push({ path, notice: null });
    const where = kept.has(path)
      ? 'the run recorded it withheld by screening, but the file publication received is not the marker, so publication judged it as authored'
      : 'it was withheld by screening and is not among the files publication received';
    trustFailures.push({ class: 'redaction', foundBy: 'check:screening', subject: path, detail: `${where}: ${withheldBecause(item)}; ${digestOf(item)}` });
  }

  // PEX-REQ-010 and PEX-REQ-051: a missing or malformed list cannot admit the shell, even a refusal
  // notice. Keep the classification and diagnostic for each intended output, without emitting unchecked files.
  if ('fault' in input.constructs) {
    const detail = `the recipe states no closed list: ${input.constructs.fault}`;
    const paths = [ENTRY_PAGE, EVIDENCE_PAGE, SHELL_STYLESHEET, ...notices.keys(), ...Object.keys(input.commandPages ?? {})];
    return {
      candidate, files: {}, commandPages: {},
      authored: authored.map((file) => ({ path: file.path, sha256: sha256(file.bytes) })),
      refused: refused.map((file) => ({ ...file, notice: null })),
      withheld: withheld.map((file) => ({ ...file, notice: null })),
      evidenceReferences: [], route: [], figures: [], trustFailures,
      checks: paths.sort().map((subject) => constructCheck(subject, [{ class: 'unlisted-construct', detail }])),
    };
  }

  // The site is assembled from the admitted pages. A page whose published form, with every mark of the shell placed, is not one
  // the list admits is refused in place, and the site is assembled again without it, so no published page holds what admission
  // refuses (syzygy-x0j4.18). Once authored pages settle, withhold offending shell files and rebuild links and
  // checks against the remaining files. Each retry removes another page or shell file, so the rounds end.
  const commandPages: Record<string, string> = {};
  const commandChecks: CheckResult[] = [];
  if (input.commandPages !== undefined) {
    for (const name of [SOURCE_PAGE_PATH, DISCLOSURE_PAGE] as const) {
      const text = entry(input.commandPages, name);
      if (list !== undefined) {
        const check = constructCheck(name, judgePage(encodeUtf8(text), list, 'shell').findings);
        commandChecks.push(check);
        if (check.result === 'failed') continue;
      }
      put(commandPages, name, text);
    }
  }
  const commandPaths = input.commandPages === undefined ? [SOURCE_PAGE_PATH, DISCLOSURE_PAGE] : Object.keys(commandPages);
  const rejectedShell = new Map<string, CheckResult>();
  const late = new Map<string, readonly Finding[]>();
  const refusedReferences: EvidenceReference[] = [];
  const refusedChecks: CheckResult[] = [];
  const refusedFailures: TrustFailure[] = [];
  for (;;) {
    const site = assemble(late);
    const marked = list === undefined ? [] : site.published.filter((path) => site.checks.some((check) => check.check === 'shell-constructs' && check.result === 'failed' && check.subject === pagePath(path)));
    if (marked.length === 0) {
      const failed = site.checks.filter((check) => check.check === 'shell-constructs' && check.result === 'failed');
      if (failed.length > 0) {
        for (const check of failed) rejectedShell.set(check.subject, check);
        continue;
      }
      return {
        candidate,
        files: site.files,
        commandPages,
        authored: authored.map((file) => ({ path: file.path, sha256: sha256(file.bytes) })),
        refused: site.refused,
        withheld: site.withheld,
        evidenceReferences: [...site.references, ...refusedReferences],
        route: site.route,
        checks: [...site.checks, ...refusedChecks, ...rejectedShell.values(), ...commandChecks],
        trustFailures: [...site.trustFailures, ...refusedFailures],
        figures: site.figures,
      };
    }
    // Preserve results already obtained on admitted bytes. The rebuilt site has no evidence route for the
    // refused page, so its checks name the notice and a record-only id, never a reused evidence fragment.
    const notices = new Set(marked.map(pagePath));
    const bySubject = new Map(site.checks.filter((check) => check.check === 'reference').map((check) => [check.subject, check]));
    for (const ref of site.references) {
      if (!notices.has(ref.page)) continue;
      const id = `pex-ref-refused-${refusedReferences.length + 1}`;
      const check = bySubject.get(`${EVIDENCE_PAGE}#${ref.id}`)!;
      refusedReferences.push({ ...ref, id });
      const detail = `${id} (before publication refused the page): ${check.detail}`;
      refusedChecks.push({ ...check, subject: ref.page, detail });
      if (ref.result === 'fails') refusedFailures.push({ class: 'reference', foundBy: 'check:reference', subject: ref.page, detail });
    }
    for (const path of marked) {
      const findings = judgePage(encodeUtf8(own(site.files, pagePath(path))!), list!, 'shell').findings;
      late.set(path, findings.map((finding) => ({ class: finding.class, detail: `with the shell's marks placed: ${finding.detail}` })));
    }
  }

  /** The site from the classified files and every admitted page but those `lateRefusals` refuses in place. */
  function assemble(lateRefusals: ReadonlyMap<string, readonly Finding[]>) {
    const site: SiteState = { files: { ...files }, refused: [...refused], trustFailures: [...trustFailures], notices: new Map(notices) };
    const checks: CheckResult[] = [];
    const references: EvidenceReference[] = [];
    const route: RouteStop[] = [];
    const entries: ResolvedEntry[] = [];
    const published: string[] = [];
    const figures: string[] = [];
    let referenceCount = 0;
    // The pages this site publishes, each with its parsed document, decided before any is published: the opening and journey
    // checks read them together.
    const admitted: { readonly file: AuthoredFile; readonly document: MarkupDocument }[] = [];
    for (const file of pages) {
      if (list === undefined) break;
      const refusedLate = lateRefusals.get(file.path);
      if (refusedLate !== undefined) {
        refuseIn(site, file.path, refusedLate, true, true);
        continue;
      }
      const judgment = judgePage(file.bytes, list);
      const inherited = judgment.stylesheets.flatMap((sheet) => (stylesheets.get(sheet) ?? [])
        .map((finding) => ({ class: finding.class, detail: `through its stylesheet ${sheet}: ${finding.detail}` })));
      const findings = [...judgment.findings, ...inherited];
      if (findings.length > 0 || judgment.document === undefined) {
        refuseIn(site, file.path, findings, true);
        continue;
      }
      admitted.push({ file, document: judgment.document });
    }
    const contract = readerContract(admitted.map((one) => ({ site: pagePath(one.file.path), document: one.document })), input.source);
    for (const { file, document } of admitted) {
      const outcome = publishPage(file.path, decodeUtf8(file.bytes)!, document, {
        scrollRegions,
        nextReference: () => (referenceCount += 1),
        source: input.source,
        authorship,
        disclosure: input.disclosure,
        contract: contract.marks.filter((mark) => mark.page === pagePath(file.path)),
      });
      put(site.files, pagePath(file.path), outcome.text);
      published.push(file.path);
      route.push(...outcome.route);
      checks.push(...outcome.checks);
      references.push(...outcome.references);
      entries.push(...outcome.entries);
      site.trustFailures.push(...outcome.trustFailures);
      figures.push(...outcome.figures);
    }
    // The route in reading order (syzygy-x0j4.24): every opening, then every journey, then the figures with their text
    // equivalents, then the evidence routes, each part in page order, so no evidence entry stands between the opening and the
    // journey. The sort is stable.
    route.sort((left, right) => routePart(left) - routePart(right));
    // A passed opening or journey check names its stop of the route: the first of its kind, as the check read the first one. A
    // failure with nowhere on a page to stand is marked in the contents' route section.
    const routeMarks: string[] = [];
    for (const result of contract.results) {
      if (result.result === 'passed') {
        const stop = route.find((one) => one.kind === result.check);
        checks.push({ check: result.check, subject: stop?.href ?? ENTRY_PAGE, result: 'passed', detail: result.detail });
      } else if (result.at === undefined) {
        const id = `pex-check-${result.check}`;
        const subject = `${ENTRY_PAGE}#${id}`;
        routeMarks.push(`<p ${SHELL_ATTRIBUTE}="failed-check" data-pex-check="${result.check}" id="${id}"> Check failed: ${wrappingText(result.detail)}.</p>`);
        checks.push({ check: result.check, subject, result: 'failed', detail: result.detail });
        site.trustFailures.push({ class: 'opening-or-journey', foundBy: `check:${result.check}`, subject, detail: result.detail });
      }
    }
    for (const check of checks) {
      if (check.check === 'text-equivalent' && check.result === 'failed') site.trustFailures.push({ class: 'text-equivalent', foundBy: 'check:text-equivalent', subject: check.subject, detail: check.detail });
    }

    site.refused.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
    withheld.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
    const retainedNotice = <T extends WithheldFile>(file: T): T =>
      file.notice !== null && rejectedShell.has(file.notice) ? { ...file, notice: null } : file;
    const retainedWithheld = withheld.map(retainedNotice);
    const retainedRefused = site.refused.map(retainedNotice);
    put(site.files, ENTRY_PAGE, entryPage(route, published, retainedRefused, retainedWithheld, input.disclosure, authorship, routeMarks));
    put(site.files, EVIDENCE_PAGE, evidencePage(input.commit, entries, input.disclosure, authorship));
    put(site.files, SHELL_STYLESHEET, scrollRegions ? SHELL_CSS + SCROLL_CSS : SHELL_CSS);

    const retained = Object.fromEntries(Object.entries(site.files).filter(([path]) => !rejectedShell.has(path)));
    for (const path of rejectedShell.keys()) site.notices.delete(path);
    const links = markLinks(retained, site.notices, commandPaths);
    checks.push(...links.checks);
    site.trustFailures.push(...links.trustFailures);
    for (const path of Object.keys(retained)) {
      if (path.endsWith('.html')) put(retained, path, besideFirstMark(own(retained, path)!));
    }

    // A stylesheet the run's screening withheld is not in the site; a page that loads it says so (x0j4.16).
    const whole = checkSite(retained, route, list, new Set(withheld.filter((file) => file.path.endsWith('.css')).map((file) => pagePath(file.path))));
    checks.push(...whole.checks);
    site.trustFailures.push(...whole.trustFailures);
    return { ...site, files: retained, refused: retainedRefused, withheld: retainedWithheld, checks, references, route, published, figures };
  }
}

const constructCheck = (subject: string, findings: readonly Finding[]): CheckResult => (findings.length === 0
  ? { check: 'shell-constructs', subject, result: 'passed', detail: 'every construct of the published file is on the recipe\'s list' }
  : { check: 'shell-constructs', subject, result: 'failed', detail: findings.map((finding) => `${finding.class}: ${finding.detail}`).join('; ') });

/** The checks that read a published site as a whole: every file it publishes is on the recipe's list (the shell's included);
 * every local resource a page loads is a file of the site (offline); every stop of the route exists where the contents' link
 * points (keyboard). Each failure of the last two is a trust failure of the candidate. `withheld` holds the site paths of the
 * stylesheets the run's secret screening withheld: a page that loads one is told that is why the site lacks it (x0j4.16). */
export function checkSite(
  files: Readonly<Record<string, string>>,
  route: readonly RouteStop[],
  list: ConstructList | undefined,
  withheld: ReadonlySet<string> = new Set(),
): { readonly checks: CheckResult[]; readonly trustFailures: TrustFailure[] } {
  const checks: CheckResult[] = [];
  const trustFailures: TrustFailure[] = [];
  const read = new Map<string, MarkupDocument>();
  for (const [path, text] of Object.entries(files).sort(([left], [right]) => (left < right ? -1 : 1))) {
    if (path.endsWith('.html')) {
      const document = readMarkup(text);
      if (!('fault' in document)) read.set(path, document);
      if (list !== undefined) checks.push(constructCheck(path, judgePage(encodeUtf8(text), list, 'shell').findings));
    } else if (path.endsWith('.css') && list !== undefined) {
      checks.push(constructCheck(path, judgeStylesheet(encodeUtf8(text), list, 'shell')));
    }
  }
  for (const [path, document] of read) {
    const missing = linkedStylesheets(path, document).filter((sheet) => own(files, sheet) === undefined);
    const result: CheckResult = missing.length === 0
      ? { check: 'offline', subject: path, result: 'passed', detail: 'every resource the page loads is a file of the site' }
      : { check: 'offline', subject: path, result: 'failed', detail: `the page loads ${missing.map((sheet) => (withheld.has(sheet) ? `${sheet} (withheld by secret screening before publication)` : sheet)).join(', ')}, which the site does not hold` };
    checks.push(result);
    if (result.result === 'failed') trustFailures.push({ class: 'offline-or-keyboard', foundBy: 'check:offline', subject: path, detail: result.detail });
  }
  for (const stop of route) {
    const [page, fragment] = stop.href.split('#') as [string, string];
    const target = read.get(page);
    const found = target !== undefined && [...elementsOf(target.children)].some((element) => attributeOf(element, 'id') === fragment);
    const result: CheckResult = found
      ? { check: 'keyboard', subject: stop.href, result: 'passed', detail: 'the stop is a link of the contents\' navigation, and its target exists' }
      : { check: 'keyboard', subject: stop.href, result: 'failed', detail: 'the stop\'s target does not exist in the site' };
    checks.push(result);
    if (!found) trustFailures.push({ class: 'offline-or-keyboard', foundBy: 'check:keyboard', subject: stop.href, detail: result.detail });
  }
  return { checks, trustFailures };
}

/** UTF-8 bytes of a string, by code point, so the core needs no encoder global. */
function encodeUtf8(text: string): Uint8Array {
  const out: number[] = [];
  for (const char of text) {
    const code = char.codePointAt(0)!;
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return Uint8Array.from(out);
}
