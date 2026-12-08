// Admission (PEX-REQ-010): whether an authored page or stylesheet holds only constructs on the recipe's closed list. A file is
// admitted whole or refused whole, with every class of what was refused; nothing is stripped or rewritten here.
//
// Two layers decide. The recipe's list (`constructs.ts`) names what may appear. Under it, rules of the core refuse what no list
// may admit, whatever the recipe says: a script, an event-handler attribute, embedded active content, a load from outside the
// site's own files, any address-bearing attribute but a link's `href` and a stylesheet link's `href`, and what only the shell
// writes. The shell's own files are judged by the same list with its shell-only part admitted, so a checker that reads the
// published site against the list finds nothing off it.
import { decodeUtf8 } from '@syzygy/support';
import type { ConstructList, CssList, MarkupList } from './constructs.js';
import { readCss } from './css.js';
import { attributeOf, decodeReferences, elementsOf, readMarkup, type ElementNode, type MarkupDocument, type Node } from './markup.js';
import { REFUSAL_CLASSES, type RefusalClass } from './vocabulary.js';

export interface Finding {
  readonly class: RefusalClass;
  readonly detail: string;
}

/** Who wrote the file: an author (fixture or session) or publication's shell. */
export type Writer = 'authored' | 'shell';

/** Elements no list admits: they run or embed content of their own. */
const ACTIVE = new Set(['iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'portal', 'fencedframe', 'foreignobject', 'noembed', 'noframes']);

/** Attributes whose value is an address a browser loads or follows. Only a link's and a stylesheet link's `href` are admitted. */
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
const LOCAL_PAINT = /^url\(#[A-Za-z][A-Za-z0-9_.-]*\)$/u;

/** An address as a browser reads it: references decoded, tabs and line breaks removed, controls and spaces trimmed. */
function addressOf(raw: string): string | undefined {
  const decoded = decodeReferences(raw);
  if (decoded === undefined) return undefined;
  return decoded.replace(/[\t\n\r]/gu, '').replace(/^[\u0000- ]+|[\u0000- ]+$/gu, '');
}

/** The class of an address that is not one this capability admits where it stands. */
function classOfAddress(address: string): RefusalClass {
  if (/^javascript:/iu.test(address)) return 'script';
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//iu.test(address) || /^(?:https?|ftp|ws|wss):/iu.test(address)) return 'external-load';
  return 'unlisted-construct';
}

function listFor(list: ConstructList, element: ElementNode): MarkupList {
  return element.namespace === 'svg' ? list.svg : list.html;
}

function judgeElement(element: ElementNode, list: ConstructList, writer: Writer, findings: Finding[], stylesheets: string[]): void {
  const where = `<${element.name}>`;
  const markup = listFor(list, element);
  const listed = markup.elements.get(element.name);
  if (element.name === 'script') findings.push({ class: 'script', detail: `a ${where} element` });
  else if (ACTIVE.has(element.name)) findings.push({ class: 'active-content', detail: `a ${where} element` });
  else if (listed === undefined) findings.push({ class: 'unlisted-construct', detail: `the ${element.namespace === 'svg' ? 'SVG' : 'HTML'} element ${where}` });

  for (const attribute of element.attributes) {
    const name = attribute.name;
    const said = `${name} on ${where}`;
    if (name.startsWith('on')) {
      findings.push({ class: 'event-handler', detail: `the event-handler attribute ${said}` });
      continue;
    }
    if (writer === 'authored' && list.shellOnly.htmlAttributes.has(name)) {
      findings.push({ class: 'reserved-for-shell', detail: `the shell's attribute ${said}` });
      continue;
    }
    if (writer === 'authored' && name === 'id' && attribute.value.toLowerCase().startsWith('pex-')) {
      findings.push({ class: 'reserved-for-shell', detail: `the id ${attribute.value}, whose prefix pex- is the shell's` });
      continue;
    }
    if (ADDRESS_ATTRIBUTES.has(name)) {
      const address = addressOf(attribute.value);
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
      findings.push({ class: classOfAddress(loaded.trim()), detail: `the address ${JSON.stringify(address)} in ${said}` });
      continue;
    }
    if (/url\(/iu.test(attribute.value) && !LOCAL_PAINT.test(attribute.value.trim())) {
      const inner = /url\(\s*["']?([^"')]*)/iu.exec(attribute.value)?.[1] ?? '';
      findings.push({ class: classOfAddress(inner.trim()), detail: `the address in ${said}` });
      continue;
    }
    if (!markup.globalAttributes.has(name) && !(listed?.has(name) ?? false) && !(writer === 'shell' && list.shellOnly.htmlAttributes.has(name))) {
      findings.push({ class: 'unlisted-construct', detail: `the attribute ${said}` });
      continue;
    }
    if (element.namespace === 'html' && element.name === 'meta' && name === 'charset' && attribute.value.trim().toLowerCase() !== 'utf-8') {
      findings.push({ class: 'unlisted-construct', detail: `a charset other than utf-8 on ${where}` });
    } else if (element.namespace === 'html' && element.name === 'link' && name === 'rel' && attribute.value.trim().toLowerCase() !== 'stylesheet') {
      findings.push({ class: 'unlisted-construct', detail: `a link relation other than stylesheet: ${JSON.stringify(attribute.value)}` });
    } else if (element.namespace === 'svg' && name === 'xmlns' && attribute.value !== SVG_NAMESPACE) {
      findings.push({ class: 'unlisted-construct', detail: `an SVG namespace other than ${SVG_NAMESPACE}` });
    }
  }
  if (element.namespace === 'html' && element.name === 'link' && attributeOf(element, 'href') === undefined) {
    findings.push({ class: 'unlisted-construct', detail: 'a <link> with no href' });
  }
}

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
function judgeStructure(document: MarkupDocument, findings: Finding[]): void {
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
    const allowed = element.namespace === 'html' ? TABLE_CHILDREN[element.name] : undefined;
    if (allowed !== undefined && !element.children.every((node) => isBlank(node) || (node.kind === 'element' && allowed.has(node.name)))) {
      fault(`<${element.name}> holds text or an element a browser would move out of it`);
    }
    if (element.namespace === 'html' && element.name === 'a' && [...elementsOf(element.children)].some((inner) => inner.name === 'a')) {
      fault('a link inside a link');
    }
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
  judgeStructure(read, findings);
  return { findings, stylesheets, document: read };
}

function judgeDeclarations(use: Exclude<ReturnType<typeof readCss>, { fault: string }>, list: CssList, shellOnly: Pick<CssList, 'properties' | 'pseudoClasses'>, writer: Writer, findings: Finding[]): void {
  for (const property of use.declarations) {
    const shellAllowed = shellOnly.properties.get(property.property);
    const allowed = list.properties.get(property.property) ?? (writer === 'shell' ? shellAllowed : undefined);
    if (property.important) findings.push({ class: 'unlisted-construct', detail: `!important on ${property.property}` });
    if (allowed === undefined) {
      findings.push(writer === 'authored' && shellAllowed !== undefined
        ? { class: 'reserved-for-shell', detail: `the shell's property ${property.property}` }
        : { class: 'unlisted-construct', detail: `the property ${property.property}` });
      continue;
    }
    if (allowed !== '*') {
      for (const identifier of property.identifiers) {
        if (!allowed.has(identifier)) findings.push({ class: 'unlisted-construct', detail: `the value ${identifier} of ${property.property}` });
      }
    }
  }
  for (const name of use.pseudoClasses) {
    if (list.pseudoClasses.has(name) || (writer === 'shell' && shellOnly.pseudoClasses.has(name))) continue;
    findings.push(writer === 'authored' && shellOnly.pseudoClasses.has(name)
      ? { class: 'reserved-for-shell', detail: `the shell's pseudo-class :${name}` }
      : { class: 'unlisted-construct', detail: `the pseudo-class :${name}` });
  }
  for (const name of use.pseudoElements) findings.push({ class: 'unlisted-construct', detail: `the pseudo-element ::${name}` });
  for (const name of use.functions) {
    if (name === 'expression') findings.push({ class: 'script', detail: 'an expression() value' });
    else if (!list.functions.has(name)) findings.push({ class: 'unlisted-construct', detail: `the function ${name}()` });
  }
}

/** Judges one stylesheet's bytes against the list. */
export function judgeStylesheet(bytes: Uint8Array, list: ConstructList, writer: Writer = 'authored'): readonly Finding[] {
  const text = decodeUtf8(bytes);
  if (text === undefined) return [{ class: 'unparseable', detail: 'the stylesheet is not UTF-8' }];
  const use = readCss(text);
  if ('fault' in use) return [{ class: 'unparseable', detail: use.fault }];
  const findings: Finding[] = [];
  for (const address of use.addresses) {
    const cls = classOfAddress(address.trim());
    findings.push({ class: cls, detail: `the stylesheet loads ${JSON.stringify(address)}` });
  }
  for (const name of use.atRules) {
    if (name !== 'import' || use.addresses.length === 0) findings.push({ class: 'unlisted-construct', detail: `the at-rule @${name}` });
  }
  judgeDeclarations(use, list.css, list.shellOnly.css, writer, findings);
  return findings;
}

/** The distinct classes of `findings`, in the order the vocabulary gives them. */
export const classesOf = (findings: readonly Finding[]): RefusalClass[] =>
  REFUSAL_CLASSES.filter((cls) => findings.some((finding) => finding.class === cls));
