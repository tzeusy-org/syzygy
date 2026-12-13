// Admission (PEX-REQ-010): whether an authored page or stylesheet holds only constructs on the recipe's closed list. A file is
// admitted whole or refused whole, with every class of what was refused; nothing is stripped or rewritten here.
//
// Two layers decide. The recipe's list (`constructs.ts`) names what may appear. Under it, rules of the core refuse what no list
// may admit, whatever the recipe says: a script, an event-handler attribute, embedded active content, a load from outside the
// site's own files, any address-bearing attribute but a link's `href` and a stylesheet link's `href`, an SVG presentation value
// outside a plain grammar, a stylesheet value that hides text or a focus ring or reorders a box (`valueRules`), a nesting a
// browser would end early by an implied end tag, an HTML title in the body, which a browser never shows, a page that does not
// declare its encoding within the bytes a browser looks in (syzygy-x0j4.18), a marked figure inside another (#1224 review S1), and what only the shell writes. The shell's own files are judged by the same list with its shell-only part admitted, so a checker that reads the
// published site against the list finds nothing off it.
import { decodeUtf8 } from '@syzygy/support';
import type { ConstructList, CssList, MarkupList } from './constructs.js';
import { readCss, readDeclaration, type Declaration } from './css.js';
import { attributeOf, decodeReferences, elementsOf, readAddress, readMarkup, STOP_ELEMENTS, type ElementNode, type MarkupDocument, type Node } from './markup.js';
import { REFUSAL_CLASSES, type RefusalClass } from './vocabulary.js';
import { own } from './keyed.js';

export interface Finding {
  readonly class: RefusalClass;
  readonly detail: string;
}

/** Who wrote the file: an author (fixture or session) or publication's shell. */
export type Writer = 'authored' | 'shell';

/** Elements no list admits: they run or embed content of their own. */
const ACTIVE = new Set(['iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'portal', 'fencedframe', 'foreignobject', 'noembed', 'noframes']);

/** Attributes whose value is an address a browser loads or follows. Only a link's and a stylesheet link's `href` are admitted. */
/** Attributes the shell and its checks read as written: their values may hold no character reference. */
const READ_AS_WRITTEN: ReadonlySet<string> = new Set([
  'id', 'data-pex-kind', 'data-pex-framing', 'data-pex-ref', 'data-pex-disagrees', 'data-pex-figure', 'data-pex-text-equivalent',
  'data-pex-opening', 'data-pex-journey', 'data-pex-condition', 'data-pex-reason', 'data-pex-gap',
  'data-pex-input', 'data-pex-step', 'data-pex-outcome', 'data-pex-branch', 'data-pex-limit', 'data-pex-edge',
]);
/** HTML's void elements, which hold no text and so can be no block of a statement. */
const VOID: ReadonlySet<string> = new Set('area base br col embed hr img input link meta source track wbr'.split(' '));
/** Elements that make a block, which the shell could not mark inside a link: its marks after a link stand after the whole link. */
const BLOCKS_IN_LINK: ReadonlySet<string> = new Set([
  'address', 'article', 'aside', 'blockquote', 'details', 'dialog', 'div', 'dl', 'dt', 'dd', 'fieldset', 'figcaption', 'figure', 'footer',
  'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr', 'li', 'main', 'menu', 'nav', 'ol', 'p', 'pre', 'search', 'section',
  'table', 'ul',
]);
/** Words only the shell writes: the openings of its marks and its kind labels. Authored text that holds one would pass for the
 * shell (#1205 review N1). */
const SHELL_WORDS: readonly string[] = [
  'Check failed:', 'What a check shows:', 'This account was composed by a model session', 'Marked disagreement:', 'Label check not run',
  '[evidence:', 'an external link, outside this explanation', '[what the subject declares]', '[what the implementation holds]',
  '[what the work record shows]', "[the author's inference]", '[Unknown]',
];

const ADDRESS_ATTRIBUTES = new Set([
  'href', 'src', 'srcset', 'srcdoc', 'action', 'formaction', 'xlink:href', 'poster', 'data', 'background', 'ping', 'codebase',
  'lowsrc', 'dynsrc', 'manifest', 'cite', 'longdesc', 'usemap', 'archive', 'classid', 'profile', 'icon', 'imagesrcset', 'content',
]);

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const FRAGMENT = /^#[A-Za-z][A-Za-z0-9_.:-]*$/u;
const LOCAL_PAGE = /^[a-z0-9][a-z0-9._-]*\.html(?:#[A-Za-z][A-Za-z0-9_.:-]*)?$/u;
const LOCAL_STYLESHEET = /^[a-z0-9][a-z0-9._-]*\.css$/u;
const OUTSIDE_LINK = /^https?:\/\/[^\s"'<>\\]+$/iu;
const SHELL_LEVEL = /^(?:\.\.\/|pages\/)/u;
const LOCAL_PAINT = /^url\(#[A-Za-z][A-Za-z0-9_.-]*\)$/iu;
/** The SVG attributes that are text, names or references, never read as CSS; xmlns is compared whole below. */
const SVG_TEXT_ATTRIBUTES: ReadonlySet<string> = new Set([
  'id', 'class', 'role', 'lang', 'title', 'aria-label', 'aria-labelledby', 'aria-describedby', 'data-pex-ref', 'data-pex-figure',
  'data-pex-text-equivalent', 'data-pex-opening', 'data-pex-journey', 'data-pex-edge', 'xmlns',
]);
const SVG_PLAIN_VALUE = /^[A-Za-z0-9#%., +-]*$/u;
const SVG_TRANSFORM = /^(?:(?:matrix|translate|scale|rotate|skewx|skewy)\([0-9eE., +-]*\)[ ,]*)+$/iu;
/** The SVG attributes a browser reads as CSS properties, so the core's value rules judge their decoded values as they judge a
 * stylesheet's (#1203 review S3). Geometry (x, y, d, points and the like) may be negative and is not among them. */
const SVG_PRESENTATION: ReadonlySet<string> = new Set([
  'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'font-size', 'font-family', 'font-weight', 'width', 'height',
]);
/** The SVG elements that draw text, which `fill="none"` on them or an ancestor makes invisible. */
const SVG_TEXT_ELEMENTS: ReadonlySet<string> = new Set(['text', 'tspan']);


/** The class of an address that is not one this capability admits where it stands. */
function classOfAddress(address: string): RefusalClass {
  if (/^javascript:/iu.test(address)) return 'script';
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//iu.test(address) || /^(?:https?|ftp|ws|wss):/iu.test(address)) return 'external-load';
  return 'unlisted-construct';
}

function listFor(list: ConstructList, element: ElementNode): MarkupList {
  return element.namespace === 'svg' ? list.svg : list.html;
}

/** Whether `element.name` is in the core's closed known set or the recipe's list, so diagnostics never echo arbitrary authored tag names. */
function isKnownElement(element: ElementNode, list: ConstructList): boolean {
  const name = element.name;
  if (listFor(list, element).elements.has(name)) return true;
  if (name === 'script' || ACTIVE.has(name) || STOP_ELEMENTS.has(name)) return true;
  if (element.namespace === 'svg') {
    return SVG_TEXT_ELEMENTS.has(name) || SVG_UNRENDERED.has(name) || SVG_UNDRAWN.has(name);
  }
  return VOID.has(name) || BLOCKS_IN_LINK.has(name) || CLOSES_P.has(name) || HEADINGS.has(name)
    || own(TABLE_CHILDREN, name) !== undefined || own(REQUIRED_PARENT, name) !== undefined;
}

/** Closed-vocabulary element label: `<name>` only when `name` is known, else a generic unlisted label. */
function safeElement(element: ElementNode, list: ConstructList): string {
  if (isKnownElement(element, list)) return `<${element.name}>`;
  return element.namespace === 'svg' ? 'an unlisted SVG element' : 'an unlisted HTML element';
}

/** Whether attribute `name` is in the core's closed known set or the recipe's list, so diagnostics never echo arbitrary authored attribute names. */
function isKnownAttribute(name: string, element: ElementNode, list: ConstructList): boolean {
  const markup = listFor(list, element);
  if (markup.globalAttributes.has(name)) return true;
  if (markup.elements.get(element.name)?.has(name) === true) return true;
  if (list.shellOnly.htmlAttributes.has(name)) return true;
  if (ADDRESS_ATTRIBUTES.has(name) || READ_AS_WRITTEN.has(name)) return true;
  if (CLAIM_MARKS.includes(name) || ANNOUNCED_NAMES.includes(name)) return true;
  if (element.namespace === 'svg' && (SVG_TEXT_ATTRIBUTES.has(name) || SVG_PRESENTATION.has(name))) return true;
  return name === 'id' || name === 'style' || name === 'tabindex' || name === 'charset'
    || name === 'aria-current' || name === 'rel' || name === 'xmlns' || name === 'transform' || name === 'viewbox';
}

/** Closed-vocabulary attribute label: the literal name only when known, else a generic class label. */
function safeAttribute(name: string, element: ElementNode, list: ConstructList): string {
  if (isKnownAttribute(name, element, list)) return name;
  if (name.startsWith('on')) return 'an event-handler attribute';
  if (name.startsWith('data-pex-')) return 'an unlisted data-pex-* attribute';
  return 'an unlisted attribute';
}

function judgeElement(element: ElementNode, list: ConstructList, writer: Writer, findings: Finding[], stylesheets: string[]): void {
  const where = safeElement(element, list);
  const markup = listFor(list, element);
  const listed = markup.elements.get(element.name);
  if (element.name === 'script') findings.push({ class: 'script', detail: `a ${where} element` });
  else if (ACTIVE.has(element.name)) findings.push({ class: 'active-content', detail: `a ${where} element` });
  else if (listed === undefined) {
    findings.push({ class: 'unlisted-construct', detail: isKnownElement(element, list) ? `the ${element.namespace === 'svg' ? 'SVG' : 'HTML'} element ${where}` : where });
  }

  for (const attribute of element.attributes) {
    const name = attribute.name;
    const knownAttr = isKnownAttribute(name, element, list);
    const attr = safeAttribute(name, element, list);
    const said = `${attr} on ${where}`;
    if (name.startsWith('on')) {
      findings.push({ class: 'event-handler', detail: `an event-handler attribute on ${where}` });
      continue;
    }
    if (writer === 'authored' && list.shellOnly.htmlAttributes.has(name)) {
      findings.push({ class: 'reserved-for-shell', detail: `the shell's attribute ${said}` });
      continue;
    }
    if (READ_AS_WRITTEN.has(name) && attribute.value.includes('&')) {
      // The shell and its checks read these as written, and a browser decodes them: `pex&#45;check-1` would be a second
      // `pex-check-1` (#1205 review B3). Refused rather than decoded in every reader.
      findings.push({ class: 'unparseable', detail: `a character reference in ${said}, which the shell reads as written` });
      continue;
    }
    if (writer === 'authored' && name.startsWith('data-pex-') && element.namespace === 'html' && VOID.has(element.name)) {
      findings.push({ class: 'unlisted-construct', detail: knownAttr ? `the mark ${said}, an element that holds no text` : `${said}, an element that holds no text` });
      continue;
    }
    if (writer === 'authored' && name === 'id' && attribute.value.toLowerCase().startsWith('pex-')) {
      findings.push({ class: 'reserved-for-shell', detail: `an id on ${where} whose prefix pex- is the shell's` });
      continue;
    }
    if (ADDRESS_ATTRIBUTES.has(name)) {
      const address = readAddress(attribute.value);
      if (address === undefined) {
        findings.push({ class: 'unparseable', detail: `a character reference in ${said} this reader does not decode` });
        continue;
      }
      if (name === 'srcdoc') {
        findings.push({ class: 'active-content', detail: `the attribute ${said}` });
        continue;
      }
      const isLink = element.namespace === 'html' && element.name === 'a' && name === 'href';
      const isStylesheet = element.namespace === 'html' && element.name === 'link' && name === 'href';
      // The shell links across the site's two levels; an authored page links only its siblings.
      const local = writer === 'shell' ? address.replace(SHELL_LEVEL, '') : address;
      if (isLink && (FRAGMENT.test(local) || LOCAL_PAGE.test(local) || OUTSIDE_LINK.test(address))) continue;
      if (isStylesheet && LOCAL_STYLESHEET.test(local)) {
        stylesheets.push(address);
        continue;
      }
      if (name === 'content' && !(element.namespace === 'html' && element.name === 'meta')) {
        findings.push({ class: 'unlisted-construct', detail: `the attribute ${said}` });
        continue;
      }
      const loaded = name === 'content' ? (/url\s*=\s*['"]?([^'";]*)/iu.exec(address)?.[1] ?? address) : address;
      findings.push({ class: classOfAddress(loaded.trim()), detail: `the address in ${said}` });
      continue;
    }
    // The value a browser reads: an SVG presentation attribute's decoded value, else the value as written.
    let read = attribute.value.trim();
    if (element.namespace === 'svg' && !SVG_TEXT_ATTRIBUTES.has(name)) {
      // A browser reads an SVG presentation attribute as CSS, after decoding its character references: so the decoded value
      // must be numbers, keywords and hex colours alone, a local paint `url(#id)`, or a transform list. No escape, no other
      // function, no string.
      const decoded = decodeReferences(attribute.value);
      if (decoded === undefined) {
        findings.push({ class: 'unparseable', detail: `a character reference in ${said} this reader does not decode` });
        continue;
      }
      const value = decoded.trim();
      if (!(SVG_PLAIN_VALUE.test(value) || LOCAL_PAINT.test(value) || (name === 'transform' && SVG_TRANSFORM.test(value)))) {
        const inner = /url\(\s*["']?([^"')]*)/iu.exec(decoded)?.[1];
        findings.push(inner !== undefined
          ? { class: classOfAddress(inner.trim()), detail: `the address in ${said}` }
          : { class: 'unlisted-construct', detail: `a value of ${said} that is not numbers, keywords, a hex colour, a local paint or a transform` });
        continue;
      }
      read = value;
      for (const detail of svgValueRules(element, name, value)) findings.push({ class: 'unlisted-construct', detail: `${detail} in ${said}` });
    }
    if (/url\(/iu.test(read) && !LOCAL_PAINT.test(read)) {
      const inner = /url\(\s*["']?([^"')]*)/iu.exec(read)?.[1] ?? '';
      findings.push({ class: classOfAddress(inner.trim()), detail: `the address in ${said}` });
      continue;
    }
    if (!markup.globalAttributes.has(name) && !(listed?.has(name) ?? false) && !(writer === 'shell' && list.shellOnly.htmlAttributes.has(name))) {
      findings.push({ class: 'unlisted-construct', detail: knownAttr ? `the attribute ${said}` : said });
      continue;
    }
    if (element.namespace === 'html' && element.name === 'meta' && name === 'charset' && attribute.value.trim().toLowerCase() !== 'utf-8') {
      findings.push({ class: 'unlisted-construct', detail: `a charset other than utf-8 on ${where}` });
    } else if (name === 'aria-current' && attribute.value !== 'page') {
      // The one value the recipe asks for: a navigation entry marks the page it stands on (#1220 review N2).
      findings.push({ class: 'unlisted-construct', detail: `an aria-current other than "page" on ${where}` });
    } else if (element.namespace === 'html' && element.name === 'link' && name === 'rel' && attribute.value.trim().toLowerCase() !== 'stylesheet') {
      findings.push({ class: 'unlisted-construct', detail: `a link relation other than stylesheet on ${where}` });
    } else if (element.namespace === 'svg' && name === 'xmlns' && attribute.value !== SVG_NAMESPACE) {
      findings.push({ class: 'unlisted-construct', detail: `an SVG namespace other than ${SVG_NAMESPACE}` });
    }
  }
  if (element.namespace === 'html' && element.name === 'link' && attributeOf(element, 'href') === undefined) {
    findings.push({ class: 'unlisted-construct', detail: 'a <link> with no href' });
  }
}

/** A figure the shell reads as one (`publication.ts`): an HTML `figure` carrying `data-pex-figure`. */
const isMarkedFigure = (element: ElementNode): boolean => element.namespace === 'html' && element.name === 'figure' && attributeOf(element, 'data-pex-figure') !== undefined;
const isBlank = (node: Node): boolean => node.kind === 'comment' || (node.kind === 'text' && /^[\t\n\f\r ]*$/u.test(node.text));
const elementChildren = (nodes: readonly Node[]): ElementNode[] => nodes.filter((node): node is ElementNode => node.kind === 'element');

const TABLE_CHILDREN: Readonly<Record<string, ReadonlySet<string>>> = {
  table: new Set(['caption', 'thead', 'tbody', 'tfoot', 'tr']),
  thead: new Set(['tr']),
  tbody: new Set(['tr']),
  tfoot: new Set(['tr']),
  tr: new Set(['th', 'td']),
};

/** The page's shape, which publication needs to place the shell: a doctype, then `html` holding `head` then `body`; and the
 * structures a browser would rebuild differently from the text (text loose in a table, a link inside a link). */
function judgeStructure(document: MarkupDocument, list: ConstructList, findings: Finding[], writer: Writer): void {
  const fault = (detail: string): void => { findings.push({ class: 'unparseable', detail }); };
  if (!document.doctype) fault('the page does not open with <!DOCTYPE html>');
  if (!document.children.every((node) => node.kind === 'element' || isBlank(node))) fault('text outside the <html> element');
  const roots = elementChildren(document.children);
  const html = roots[0];
  if (roots.length !== 1 || html === undefined || html.name !== 'html') {
    fault('the page is not one <html> element');
    return;
  }
  const parts = elementChildren(html.children);
  if (!html.children.every((node) => node.kind === 'element' || isBlank(node)) || parts.length !== 2 || parts[0]!.name !== 'head' || parts[1]!.name !== 'body') {
    fault('<html> does not hold <head> then <body> and nothing else');
    return;
  }
  const head = parts[0]!;
  if (!head.children.every((node) => isBlank(node) || (node.kind === 'element' && ['meta', 'title', 'link'].includes(node.name)))) {
    fault('<head> holds something other than <meta>, <title> and <link>');
  }
  for (const element of elementsOf(parts[1]!.children)) {
    // A browser reads an HTML title in the body as text and never shows it, so a statement there would be claimed and unseen, and
    // the shell's marks inside it would be read as literal text (syzygy-x0j4.18).
    if (element.namespace === 'html' && element.name === 'title') findings.push({ class: 'unlisted-construct', detail: 'a <title> in <body>, which a browser never shows' });
    // A marked figure is one block (conventions.md, "Figures"). One inside another would lend the outer figure its text
    // equivalent, its labels and its evidence routes, so the outer would pass on the inner's words (#1224 review S1).
    if (isMarkedFigure(element) && [...elementsOf(element.children)].some(isMarkedFigure)) {
      findings.push({ class: 'unlisted-construct', detail: 'a figure marked data-pex-figure inside another, where each would lend the other its text equivalent and labels' });
    }
    const allowed = element.namespace === 'html' ? own(TABLE_CHILDREN, element.name) : undefined;
    if (allowed !== undefined && !element.children.every((node) => isBlank(node) || (node.kind === 'element' && allowed.has(node.name)))) {
      fault(`<${element.name}> holds text or an element a browser would move out of it`);
    }
    if (element.namespace === 'html' && element.name === 'a' && [...elementsOf(element.children)].some((inner) => inner.name === 'a')) {
      fault('a link inside a link');
    }
    if (writer === 'authored' && element.name === 'a') judgeLink(element, list, findings);
  }
  judgeImpliedEnds(parts[1]!, [], fault, list);
  if (writer === 'authored') judgeUnseenMarks(html, { cited: false, claim: false, inSvgText: false, outsideBody: true }, list, findings);
  const seen = new Set<string>();
  for (const element of elementsOf(html.children)) {
    const id = attributeOf(element, 'id');
    if (id === undefined) continue;
    if (seen.has(id)) fault(`a duplicate id attribute on ${safeElement(element, list)}`);
    seen.add(id);
  }
  if (writer === 'authored') {
    const said = foldWords(textOf(parts[1]!.children));
    for (const words of SHELL_WORDS) {
      if (said.includes(foldWords(words))) findings.push({ class: 'reserved-for-shell', detail: `text that reads as the shell's: ${JSON.stringify(words)}` });
    }
  }
}

/** Marks a claim carries: every `data-pex-` mark of the conventions but framing. A `title` attribute on an element carrying one
 * is refused. */
const CLAIM_MARKS: readonly string[] = [
  'data-pex-kind', 'data-pex-ref', 'data-pex-quote', 'data-pex-condition', 'data-pex-reason', 'data-pex-gap', 'data-pex-disagrees',
  'data-pex-figure', 'data-pex-text-equivalent', 'data-pex-opening', 'data-pex-journey', 'data-pex-edge', 'data-pex-input',
  'data-pex-step', 'data-pex-outcome', 'data-pex-branch', 'data-pex-limit',
];
/** The SVG elements a browser does not render as text: a drawing's name and description, read only as a tooltip or by a screen
 * reader. */
const SVG_UNRENDERED: ReadonlySet<string> = new Set(['title', 'desc']);
/** The SVG containers a browser does not draw where they stand: definitions, and a marker, drawn only where a line names it (the
 * #1235 review S1). */
const SVG_UNDRAWN: ReadonlySet<string> = new Set(['defs', 'marker']);

interface UnseenContext {
  /** Inside an element that carries an evidence reference or a quotation: its text is cited. */
  readonly cited: boolean;
  /** Inside an element that carries a kind or an evidence reference: a statement's block. */
  readonly claim: boolean;
  /** Inside an SVG text, whose label the checks read. */
  readonly inSvgText: boolean;
  /** In `<html>` or `<head>`, outside `<body>`, where the shell places no mark. */
  readonly outsideBody: boolean;
  /** The SVG `<defs>` or `<marker>` this element is inside, if any. */
  readonly undrawnIn?: string;
  /** The nearest element around this one that carries a claim's mark: a marked figure, or any other block (syzygy-x0j4.37). */
  readonly markedBy?: 'figure' | 'block';
}

/** The attributes that give an element words a screen reader announces in place of, or beside, the text a sighted reader sees
 * there: its own words (`aria-label`), or another element's (`aria-labelledby`, `aria-describedby`). `aria-description` is on no
 * list, so it is refused as unlisted wherever it stands. */
const ANNOUNCED_NAMES: readonly string[] = ['aria-label', 'aria-labelledby', 'aria-describedby'];
/** The two a marked figure's drawing may carry: the drawing's own accessible name, beside the text equivalent publication checks. */
const DRAWING_NAMES: ReadonlySet<string> = new Set(['aria-label', 'aria-labelledby']);

/** Text a reader is claimed to read and does not see, and marks no check reads (syzygy-x0j4.21, syzygy-x0j4.30). Refused whole:
 * - an evidence reference or a quotation on `<html>`, `<head>`, `<body>` or anything in the head, which cites no block, so no
 *   check resolved it;
 * - a quotation (`data-pex-quote`) on an element that carries no evidence reference of its own: the conventions quote on the
 *   element that carries both, and no check would compare the quotation with any source;
 * - an SVG `<title>` or `<desc>` that carries a mark, or that holds text inside a cited element, claim block or SVG text: a browser
 *   does not render it, so the cited statement or label would be claimed and unseen;
 * - a `title` attribute on an element carrying a claim's mark, or on any element inside a statement's block: its words are seen
 *   only on hover (conventions.md, "Qualifications");
 * - an `aria-label`, `aria-labelledby` or `aria-describedby` on an element carrying a claim's mark, or on any element inside one:
 *   a screen reader announces words a sighted reader does not see there (syzygy-x0j4.37). Refused rather than compared with the
 *   visible text: what a screen reader announces depends on the element's role, which this reader does not compute, and a claim's
 *   visible text is already its name. The one exception is a marked figure's drawing, an `<svg>` whose nearest claim-bearing
 *   ancestor is the figure: its `aria-label` or `aria-labelledby` names the drawing, whose words a reader sees in the figure's
 *   caption and text equivalent;
 * - any mark on an SVG `<defs>` or `<marker>` or inside one, and any SVG text inside one: a browser draws neither where it
 *   stands, so a cited statement or a label there would be claimed and unseen (the #1235 review S1).
 * A plain `<title>` naming an uncited figure drawing, and a `title` or an announced name outside every claim, are admitted. */
function judgeUnseenMarks(element: ElementNode, context: UnseenContext, list: ConstructList, findings: Finding[]): void {
  const where = safeElement(element, list);
  const has = (name: string): boolean => attributeOf(element, name) !== undefined;
  const outsideBody = context.outsideBody && element.name !== 'body';
  if ((context.outsideBody || element.name === 'body') && element.namespace === 'html') {
    for (const mark of ['data-pex-ref', 'data-pex-quote']) {
      if (has(mark)) findings.push({ class: 'unlisted-construct', detail: `the mark ${mark} on ${where}, which cites no block, so no check reads it` });
    }
  }
  if (has('data-pex-quote') && !has('data-pex-ref')) {
    findings.push({ class: 'unlisted-construct', detail: `a quotation (data-pex-quote) on ${where} with no evidence reference of its own, so no check compares it with any source` });
  }
  const undrawn = element.namespace === 'svg' && SVG_UNDRAWN.has(element.name) ? element.name : undefined;
  const undrawnIn = undrawn ?? context.undrawnIn;
  const pexMarks = [...new Set(element.attributes.filter((attribute) => attribute.name.startsWith('data-pex-')).map((attribute) => safeAttribute(attribute.name, element, list)))];
  const markPhrase = pexMarks.length === 1 && pexMarks[0] === 'an unlisted data-pex-* attribute' ? pexMarks[0]! : `the mark ${pexMarks.join(', ')}`;
  const unrendered = element.namespace === 'svg' && SVG_UNRENDERED.has(element.name);
  if (undrawnIn !== undefined && pexMarks.length > 0) {
    findings.push({ class: 'unlisted-construct', detail: `${markPhrase} on ${undrawn !== undefined ? `an SVG ${where}` : `${where} inside an SVG <${undrawnIn}>`}, which a browser does not draw where it stands` });
  } else if (context.undrawnIn !== undefined && element.namespace === 'svg' && SVG_TEXT_ELEMENTS.has(element.name)) {
    findings.push({ class: 'unlisted-construct', detail: `an SVG ${where} inside an SVG <${context.undrawnIn}>, which a browser does not draw where it stands` });
  } else if (unrendered) {
    const worded = /\S/u.test(textOf(element.children));
    if (pexMarks.length > 0) {
      findings.push({ class: 'unlisted-construct', detail: `${markPhrase} on an SVG ${where}, which a browser does not render` });
    } else if (worded && (context.cited || context.inSvgText || context.markedBy === 'block')) {
      const why = context.cited ? 'inside an element that carries an evidence reference'
        : context.inSvgText ? 'inside an SVG text, whose label the checks read' : 'inside a claim or qualification';
      findings.push({ class: 'unlisted-construct', detail: `text in an SVG ${where} ${why}: a browser does not render it, so it would be claimed and unseen` });
    }
  }
  const carriesClaim = CLAIM_MARKS.some(has);
  if (has('title') && (carriesClaim || context.claim)) {
    findings.push({ class: 'unlisted-construct', detail: `a title attribute on ${where} ${carriesClaim ? 'carrying a claim\'s mark' : 'inside a statement\'s block'}, whose words a reader sees only on hover` });
  }
  if (carriesClaim || context.markedBy !== undefined) {
    // A marked figure's drawing keeps its accessible name: the figure's words a reader sees are its caption and its text
    // equivalent, which publication checks against the drawing's labels.
    const drawing = !carriesClaim && context.markedBy === 'figure' && element.namespace === 'svg' && element.name === 'svg';
    for (const name of ANNOUNCED_NAMES) {
      if (!has(name) || (drawing && DRAWING_NAMES.has(name))) continue;
      findings.push({ class: 'unlisted-construct', detail: `the attribute ${name} on ${where} ${carriesClaim ? 'carrying a claim\'s mark' : 'inside a claim\'s block'}, whose words a screen reader announces and a sighted reader does not see there` });
    }
  }
  const inner: UnseenContext = {
    cited: context.cited || has('data-pex-ref') || has('data-pex-quote'),
    claim: context.claim || has('data-pex-kind') || has('data-pex-ref'),
    inSvgText: context.inSvgText || (element.namespace === 'svg' && SVG_TEXT_ELEMENTS.has(element.name)),
    outsideBody,
    ...(undrawnIn === undefined ? {} : { undrawnIn }),
    ...(carriesClaim ? { markedBy: isMarkedFigure(element) ? 'figure' : 'block' } : context.markedBy === undefined ? {} : { markedBy: context.markedBy }),
  };
  for (const child of elementChildren(element.children)) judgeUnseenMarks(child, inner, list, findings);
}

/** Text as the shell-words check compares it (#1205 recheck): case folded, a hyphen or dash read as a space, every run of
 * spaces one space, and no space beside a colon or a square bracket; so `check  failed :`, `model-session` and `[evidence : x]`
 * read as the shell's words do. */
function foldWords(text: string): string {
  return text.toLowerCase().replace(/[-\u2010-\u2015\u2212]/gu, ' ').replace(/\s+/gu, ' ').replace(/ ?([:[\]]) ?/gu, '$1');
}

/** A link holds no block and carries no mark, on itself or inside it: the shell places a block's marks after any link the block
 * holds, which for a block inside a link is after the block (#1205 review B2). */
function judgeLink(link: ElementNode, list: ConstructList, findings: Finding[]): void {
  for (const element of [link, ...elementsOf(link.children)]) {
    if (element !== link && element.namespace === 'html' && BLOCKS_IN_LINK.has(element.name)) {
      findings.push({ class: 'unlisted-construct', detail: `<${element.name}> inside a link, where the shell could not mark it` });
    }
    for (const attribute of element.attributes) {
      if (attribute.name.startsWith('data-pex-')) {
        const label = isKnownAttribute(attribute.name, element, list) ? `the mark ${attribute.name}` : 'an unlisted data-pex-* attribute';
        findings.push({ class: 'unlisted-construct', detail: `${label} on or inside a link, where the shell could not place its marks` });
      }
    }
  }
}

/** The text a reader reads under `nodes`, references decoded, element boundaries joined. */
function textOf(nodes: readonly Node[]): string {
  let text = '';
  for (const node of nodes) {
    if (node.kind === 'text') text += node.text;
    else if (node.kind === 'element') text += textOf(node.children);
  }
  return text;
}

/** Elements whose start tag closes an open `<p>` (HTML's parsing rules), so a browser would end the paragraph before them. */
const CLOSES_P: ReadonlySet<string> = new Set([
  'address', 'article', 'aside', 'blockquote', 'details', 'dialog', 'div', 'dl', 'fieldset', 'figcaption', 'figure', 'footer', 'form',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr', 'main', 'menu', 'nav', 'ol', 'p', 'pre', 'search', 'section', 'table', 'ul',
]);
const HEADINGS: ReadonlySet<string> = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const REQUIRED_PARENT: Readonly<Record<string, ReadonlySet<string>>> = { li: new Set(['ul', 'ol']), dt: new Set(['dl']), dd: new Set(['dl']) };
/** A term or description may also stand in a `<div>` that is itself a child of `<dl>`, as HTML allows for grouping. */
const GROUPED_IN_DL: ReadonlySet<string> = new Set(['dt', 'dd']);

/** The nestings a browser ends early by an implied end tag, so that its tree would differ from the text's: a block inside a
 * paragraph, a heading inside a heading, a list item outside a list, a term or description outside a description list. Refused
 * as unparseable, since the shell's marks are placed by the text's tree. */
function judgeImpliedEnds(element: ElementNode, ancestors: readonly string[], fault: (detail: string) => void, list: ConstructList): void {
  for (const child of elementChildren(element.children)) {
    if (child.namespace === 'html') {
      if (CLOSES_P.has(child.name) && ancestors.concat(element.name).includes('p')) fault(`<${child.name}> inside a <p>, which a browser ends before it`);
      if (HEADINGS.has(child.name) && ancestors.concat(element.name).some((name) => HEADINGS.has(name))) fault(`<${child.name}> inside a heading`);
      const parents = own(REQUIRED_PARENT, child.name);
      const grouped = GROUPED_IN_DL.has(child.name) && element.name === 'div' && ancestors.at(-1) === 'dl';
      if (parents !== undefined && !parents.has(element.name) && !grouped) fault(`<${child.name}> whose parent is ${safeElement(element, list)}, not ${[...parents].map((name) => `<${name}>`).join(' or ')}`);
    }
    judgeImpliedEnds(child, ancestors.concat(element.name), fault, list);
  }
}

export interface PageJudgment {
  readonly findings: readonly Finding[];
  /** The local stylesheets the page links, as written. */
  readonly stylesheets: readonly string[];
  /** The page as read, when the reader read it whole. */
  readonly document?: MarkupDocument;
}

/** Judges one page's bytes against the list. */
export function judgePage(bytes: Uint8Array, list: ConstructList, writer: Writer = 'authored'): PageJudgment {
  const text = decodeUtf8(bytes);
  if (text === undefined) return { findings: [{ class: 'unparseable', detail: 'the page is not UTF-8' }], stylesheets: [] };
  const read = readMarkup(text);
  if ('fault' in read) return { findings: [{ class: 'unparseable', detail: read.fault }], stylesheets: [] };
  const findings: Finding[] = [];
  const stylesheets: string[] = [];
  for (const element of elementsOf(read.children)) judgeElement(element, list, writer, findings, stylesheets);
  if (read.stop !== undefined) {
    const name = read.stop.name;
    const cls: RefusalClass = name === 'script' ? 'script' : ACTIVE.has(name) ? 'active-content' : 'unlisted-construct';
    findings.push({ class: cls, detail: `a <${name}> element, whose content is not read` });
    return { findings, stylesheets };
  }
  judgeStructure(read, list, findings, writer);
  judgeEncoding(text, read, findings);
  return { findings, stylesheets, document: read };
}

/** How far into a page a browser looks for its encoding before it reads text (HTML's prescan): the declaration must end within it. */
export const ENCODING_PRESCAN_BYTES = 1024;

/** A page declares its encoding as `<meta charset="utf-8">` in `<head>`, ending within the first 1024 bytes: without it a browser
 * opening the file from disk guesses the encoding and reads a UTF-8 page's non-ASCII text wrongly (syzygy-x0j4.18). The value
 * itself is judged with the attribute. */
function judgeEncoding(text: string, document: MarkupDocument, findings: Finding[]): void {
  const html = elementChildren(document.children)[0];
  const head = html === undefined ? undefined : elementChildren(html.children)[0];
  if (head === undefined || head.name !== 'head') return;
  const meta = elementChildren(head.children).find((element) => element.name === 'meta' && attributeOf(element, 'charset') !== undefined);
  if (meta === undefined) {
    findings.push({ class: 'unparseable', detail: 'the page does not declare its encoding: no <meta charset="utf-8"> in <head>' });
  } else if (utf8Length(text.slice(0, meta.open.end)) > ENCODING_PRESCAN_BYTES) {
    findings.push({ class: 'unparseable', detail: `the page declares its encoding past its first ${ENCODING_PRESCAN_BYTES} bytes, where a browser no longer looks for it` });
  }
}

/** The length in UTF-8 bytes of `text`, by code point. */
function utf8Length(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

function judgeDeclarations(use: Exclude<ReturnType<typeof readCss>, { fault: string }>, list: CssList, shellOnly: Pick<CssList, 'properties' | 'pseudoClasses'>, writer: Writer, findings: Finding[]): void {
  for (const property of use.declarations) {
    const shellAllowed = shellOnly.properties.get(property.property);
    const allowed = list.properties.get(property.property) ?? (writer === 'shell' ? shellAllowed : undefined);
    if (property.important && writer !== 'shell') {
      findings.push({ class: 'unlisted-construct', detail: `!important on ${allowed !== undefined ? property.property : 'an unlisted property'}` });
    }
    if (allowed === undefined) {
      findings.push(writer === 'authored' && shellAllowed !== undefined
        ? { class: 'reserved-for-shell', detail: `the shell's property ${property.property}` }
        : { class: 'unlisted-construct', detail: property.property.startsWith('--') ? 'a CSS custom property (--*)' : 'an unlisted CSS property' });
      continue;
    }
    if (allowed !== '*') {
      for (const identifier of property.identifiers) {
        if (!allowed.has(identifier)) findings.push({ class: 'unlisted-construct', detail: `an unlisted value of ${property.property}` });
      }
    }
    for (const detail of valueRules(property)) findings.push({ class: 'unlisted-construct', detail: `${detail} in ${property.property}` });
  }
  for (const name of use.pseudoClasses) {
    if (list.pseudoClasses.has(name) || (writer === 'shell' && shellOnly.pseudoClasses.has(name))) continue;
    findings.push(writer === 'authored' && shellOnly.pseudoClasses.has(name)
      ? { class: 'reserved-for-shell', detail: `the shell's pseudo-class :${name}` }
      : { class: 'unlisted-construct', detail: 'an unlisted pseudo-class' });
  }
  for (const _name of use.pseudoElements) findings.push({ class: 'unlisted-construct', detail: 'an unlisted pseudo-element' });
  for (const name of use.functions) {
    if (name === 'expression') findings.push({ class: 'script', detail: 'an expression() value' });
    else if (!list.functions.has(name)) findings.push({ class: 'unlisted-construct', detail: 'an unlisted CSS function' });
  }
}

/** What the value rules refuse in an SVG attribute's decoded value: those of a stylesheet for a presentation attribute; a
 * transform that flattens what it draws; a viewBox of no width or height, which disables rendering; and no fill on an element
 * that draws text or holds one. */
function svgValueRules(element: ElementNode, name: string, value: string): string[] {
  const refused: string[] = [];
  if (SVG_PRESENTATION.has(name) && !LOCAL_PAINT.test(value)) {
    const declaration = readDeclaration(name, value);
    if ('fault' in declaration) refused.push(`a value this reader does not read (${declaration.fault})`);
    else refused.push(...valueRules(declaration));
  }
  if (name === 'transform') refused.push(...transformRules(value));
  if (name === 'viewbox') {
    const numbers = value.split(/[\s,]+/u).filter((part) => part !== '').map(Number.parseFloat);
    if (numbers.length === 4 && (numbers[2] === 0 || numbers[3] === 0)) refused.push('a viewBox of no width or height');
  }
  if (name === 'fill' && value.toLowerCase() === 'none'
    && (SVG_TEXT_ELEMENTS.has(element.name) || [...elementsOf(element.children)].some((inner) => SVG_TEXT_ELEMENTS.has(inner.name)))) {
    refused.push('no fill on text');
  }
  return refused;
}

/** A transform list's functions that flatten what they draw to a line or a point: a zero scale, a matrix with no area, a skew of
 * a right angle. */
function transformRules(value: string): string[] {
  const refused: string[] = [];
  for (const call of value.matchAll(/([A-Za-z]+)\(([^)]*)\)/gu)) {
    const name = call[1]!.toLowerCase();
    const numbers = call[2]!.split(/[\s,]+/u).filter((part) => part !== '').map(Number.parseFloat);
    if (name === 'scale' && numbers.some((number) => number === 0)) refused.push('a zero scale');
    if (name === 'matrix' && numbers.length === 6 && numbers[0]! * numbers[3]! - numbers[1]! * numbers[2]! === 0) refused.push('a matrix that flattens');
    if ((name === 'skewx' || name === 'skewy') && numbers.length === 1 && Math.abs(numbers[0]!) % 180 === 90) refused.push('a skew of a right angle');
  }
  return refused;
}

/** The basic named colours, as hex, so that a rule writing one colour two ways is read as one colour. */
const NAMED_COLOURS: Readonly<Record<string, string>> = {
  black: '#000000', silver: '#c0c0c0', gray: '#808080', grey: '#808080', white: '#ffffff', maroon: '#800000', red: '#ff0000',
  purple: '#800080', fuchsia: '#ff00ff', green: '#008000', lime: '#00ff00', olive: '#808000', yellow: '#ffff00', navy: '#000080',
  blue: '#0000ff', teal: '#008080', aqua: '#00ffff', rebeccapurple: '#663399',
};

/** Compare the opaque colours we can resolve as 8-bit sRGB. An unsupported spelling is not evidence of contrast. */
function colourKey(value: string): string | null {
  const v = value.trim().toLowerCase();
  const named = own(NAMED_COLOURS, v);
  if (named !== undefined) return named;
  if (/^#[0-9a-f]{6}$/u.test(v)) return v;
  if (/^#[0-9a-f]{3}$/u.test(v)) return '#' + [...v.slice(1)].map((digit) => digit + digit).join('');
  const fn = /^(rgb|hsl)a?\(([^()]*)\)$/u.exec(v);
  if (fn === null) return null;
  const parts = fn[2]!.trim().split(/[\s,/]+/u);
  if (parts.length === 4 && OPAQUE.test(parts[3]!)) parts.pop();
  if (parts.length !== 3) return null;
  const clamp = (part: number): number => part < 0 ? 0 : part > 1 ? 1 : part;
  const hex = (channels: number[]): string | null => {
    const bytes = channels.map((channel) => Number((clamp(channel) * 255).toFixed(0)));
    return bytes.every(Number.isInteger) ? '#' + bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('') : null;
  };
  if (fn[1] === 'rgb') return hex(parts.map((part) => part.endsWith('%') ? Number(part.slice(0, -1)) / 100 : Number(part) / 255));
  if (!parts[1]!.endsWith('%') || !parts[2]!.endsWith('%')) return null;
  // HSL hue in degrees, split into six sectors. Other angle units stay uncomparable.
  const sector = (Number(parts[0]!.replace(/deg$/u, '')) % 360) / 60;
  const saturation = clamp(Number(parts[1]!.slice(0, -1)) / 100);
  const lightness = clamp(Number(parts[2]!.slice(0, -1)) / 100);
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const middle = chroma * (1 - Math.abs(sector % 2 - 1));
  if (!(sector >= 0 && sector < 6)) return null;
  const channels = sector < 1 ? [chroma, middle, 0]
    : sector < 2 ? [middle, chroma, 0]
    : sector < 3 ? [0, chroma, middle]
    : sector < 4 ? [0, middle, chroma]
    : sector < 5 ? [middle, 0, chroma]
    : [chroma, 0, middle];
  return hex(channels.map((channel) => channel + lightness - chroma / 2));
}

/** A simple type, class or id can supply the background for a descendant in the same sheet.
 * Limit this check to explicit descendant and child paths. Other selectors and sheets may
 * still change the contrast. Admission does not compute the cascade. */
function textColours(declarations: readonly Declaration[]): Finding[] {
  const findings: Finding[] = [];
  const rules = new Map<number, { selectors: string; color?: string | null; background?: string | null }>();
  for (const declaration of declarations) {
    const entry = rules.get(declaration.rule) ?? { selectors: declaration.selectors ?? '' };
    if (declaration.property === 'color') entry.color = colourKey(declaration.value);
    if (declaration.property === 'background-color') entry.background = colourKey(declaration.value);
    rules.set(declaration.rule, entry);
  }
  const simple = (selector: string): string => /^[a-z][a-z0-9-]*$/iu.test(selector) ? selector.toLowerCase() : selector;
  const backgrounds = new Map<string, string>();
  for (const { selectors, background } of rules.values()) {
    if (background) backgrounds.set(simple(selectors), background);
  }
  for (const entry of rules.values()) {
    if (entry.color !== undefined && entry.background !== undefined && (entry.color === null || entry.background === null)) {
      findings.push({ class: 'unlisted-construct', detail: 'a text and background colour pair that cannot be compared' });
    } else if (entry.color !== undefined && entry.color === entry.background) {
      findings.push({ class: 'unlisted-construct', detail: 'a text colour equal to its background in one rule' });
    } else if (entry.color === '#ffffff' && entry.background === undefined) {
      findings.push({ class: 'unlisted-construct', detail: 'white text without a background in the same rule on the white shell' });
    } else if (entry.color && entry.background === undefined && /^[.\w#>\s-]+$/u.test(entry.selectors)) {
      const path = entry.selectors.split(/[\s>]+/u);
      const nearest = backgrounds.get(entry.selectors) ?? path.reverse().map((part) => backgrounds.get(simple(part))).find((value) => value !== undefined);
      if (nearest === entry.color) findings.push({ class: 'unlisted-construct', detail: 'a text colour matching a background on its selector path' });
    }
  }
  return findings;
}

/** The words a text decoration may carry: a line under or over the text and its style. Line-through strikes the text, and a
 * thickness or a colour can paint over it; a decoration propagates to every inline descendant, the shell's marks included, and
 * no descendant rule removes it (#1205 recheck B1a). */
/** The alignment properties, and the words one may carry: alignment at the start, or `safe` alignment, which falls back to the
 * start when the content overflows. Any other alignment (`end`, `center`, `flex-end`, `space-around`, ...) puts the overflow of
 * a wide or tall item, and the marks in it, before the page's start, where scrolling cannot reach it (#1205 second recheck). */
const ALIGNMENTS = new Set([
  'justify-content', 'justify-items', 'justify-self', 'align-content', 'align-items', 'align-self', 'place-content', 'place-items', 'place-self',
]);
const ALIGNMENT_WORDS = new Set(['normal', 'start', 'flex-start', 'stretch']);
const DECORATION_WORDS = new Set(['none', 'underline', 'overline', 'solid', 'double', 'dotted', 'dashed', 'wavy']);
const SIZES = new Set(['font-size', 'width', 'height', 'max-width', 'max-height', 'line-height']);
/** Properties whose zero tracks lay boxes over one another; a zero minimum inside `minmax()` is not a zero track. */
const TRACKS = new Set(['grid-template-columns']);
const BACKGROUNDS = new Set(['background-color']);
const CALC_ALLOWED = new Set(['width', 'min-width', 'max-width', 'height']);
const COLOUR_FUNCTIONS = new Set(['rgb', 'rgba', 'hsl', 'hsla']);
const OPAQUE = /^(?:1(?:\.0+)?|100(?:\.0+)?%)$/u;

/** The values the core refuses whatever the recipe lists, because they hide text or a focus ring, move a box over another or
 * reorder what is read. They narrow what an admitted stylesheet can do, so the static offline and keyboard checks hold for more
 * of what admission lets through; they are not proof, and `publication.ts` names the residuals that pass them. A negative number;
 * a reversed direction; a colour that is not opaque (`transparent`, a hex colour with an alpha digit pair, a colour function's
 * fourth component other than 1); `calc()` outside a width or height; a zero font size, width, height or line height; a zero grid
 * track; a background in the text's own colour (`currentcolor`); a text decoration other than an underline or overline and its
 * style (a line-through, a thickness or a colour); an alignment other than at the start, unless `safe`; a `vertical-align` by a
 * length or percentage. */
function valueRules(declaration: Declaration): string[] {
  const refused: string[] = [];
  if (declaration.numbers.some((number) => number.startsWith('-'))) refused.push('a negative value');
  if (declaration.identifiers.some((identifier) => identifier.endsWith('-reverse'))) refused.push('a reversed direction');
  if (declaration.identifiers.includes('transparent')) refused.push('a transparent colour');
  if (declaration.hexColours.some((hex) => hex.length === 5 || hex.length === 9)) refused.push('a colour with an alpha channel');
  for (const call of declaration.calls) {
    if (COLOUR_FUNCTIONS.has(call.name)) {
      const components = call.arguments.split(/[\s,/]+/u).filter((part) => part !== '');
      if (components.length > 3 && !OPAQUE.test(components[3]!)) refused.push(`a colour that is not opaque (${call.name}())`);
    }
    if (call.name === 'calc' && !CALC_ALLOWED.has(declaration.property)) refused.push('calc() outside a width or height');
  }
  if (SIZES.has(declaration.property)) {
    if (declaration.numbers.some((number) => Number.parseFloat(number) === 0)) refused.push('a zero size');
    // Only direct sizes. A fractional term in calc() need not imply a fractional result.
    // SVG accepts bare user units. In CSS only line-height takes a unitless multiplier.
    const token = declaration.value.trim();
    const size = Number.parseFloat(token);
    const pixels = /px$/iu.test(token) || (Number(token) === size && declaration.property !== 'line-height');
    if (pixels && size > 0 && size < 1) refused.push('a subpixel size');
  }
  if (TRACKS.has(declaration.property)) {
    const zeros = declaration.numbers.filter((number) => Number.parseFloat(number) === 0).length;
    const minima = declaration.calls.filter((call) => call.name === 'minmax' && Number.parseFloat(call.arguments.split(',')[0]!.trim()) === 0).length;
    if (zeros > minima) refused.push('a zero track');
  }
  if (BACKGROUNDS.has(declaration.property) && declaration.identifiers.includes('currentcolor')) refused.push('a background the colour of the text');
  if (ALIGNMENTS.has(declaration.property)) {
    const words = declaration.value.trim().toLowerCase().split(/\s+/u);
    if (!words.includes('safe') && !words.every((word) => ALIGNMENT_WORDS.has(word))) refused.push('an alignment that can put overflow before the page\'s start');
  }
  if (declaration.property === 'vertical-align' && (declaration.numbers.length > 0 || declaration.calls.length > 0)) refused.push('a raise or drop by a length');
  if (declaration.property === 'text-decoration' && !declaration.value.trim().toLowerCase().split(/\s+/u).every((word) => DECORATION_WORDS.has(word))) {
    refused.push('a decoration other than a line under or over the text');
  }
  return refused;
}

/** Judges one stylesheet's bytes against the list. */
export function judgeStylesheet(bytes: Uint8Array, list: ConstructList, writer: Writer = 'authored'): readonly Finding[] {
  const text = decodeUtf8(bytes);
  if (text === undefined) return [{ class: 'unparseable', detail: 'the stylesheet is not UTF-8' }];
  const use = readCss(text);
  if ('fault' in use) return [{ class: 'unparseable', detail: use.fault }];
  const findings: Finding[] = [];
  for (const address of use.addresses) {
    // Classed by what it names: an address read as unquoted may still open with spaces, a comment or a quote (`url(/**/"x")`).
    const cls = classOfAddress(address.replace(/^(?:\s|\/\*[\s\S]*?\*\/)*["']?/u, '').trim());
    findings.push({ class: cls, detail: 'a resource load (url() or @import)' });
  }
  for (const name of use.atRules) {
    if (name !== 'import' || use.addresses.length === 0) findings.push({ class: 'unlisted-construct', detail: 'an unlisted at-rule' });
  }
  if (writer === 'authored') {
    // Selectors that name the shell's marks or ids: the shell's presentation is its own (#1205 review B1).
    for (const attribute of use.selectorAttributes) {
      if (list.shellOnly.htmlAttributes.has(attribute.name) || (attribute.name === 'id' && (attribute.value ?? '').toLowerCase().startsWith('pex-'))) {
        findings.push({ class: 'reserved-for-shell', detail: `a selector naming the shell's attribute [${attribute.name}]` });
      }
    }
    for (const id of use.selectorIds) {
      if (id.toLowerCase().startsWith('pex-')) findings.push({ class: 'reserved-for-shell', detail: "a selector naming an id with the shell's prefix pex-" });
    }
  }
  judgeDeclarations(use, list.css, list.shellOnly.css, writer, findings);
  findings.push(...textColours(use.declarations));
  return findings;
}

/** The distinct classes of `findings`, in the order the vocabulary gives them. */
export const classesOf = (findings: readonly Finding[]): RefusalClass[] =>
  REFUSAL_CLASSES.filter((cls) => findings.some((finding) => finding.class === cls));
