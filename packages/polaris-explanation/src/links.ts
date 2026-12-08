// Links of a published site (PEX-REQ-021). Every link that points inside the site resolves to a file of the site, and every
// fragment to an element of that file with that id; one that does not is a failed check, recorded and marked where the link
// stands, and the link is kept. A link with a scheme, or one that starts `//`, points outside the site: it is marked as external
// and nothing here fetches it or reads it further.
import { attributeOf, decodeReferences, elementsOf, readAddress, readMarkup, type MarkupDocument } from './markup.js';
import { own } from './keyed.js';

export interface LinkResult {
  /** The site path of the page that holds the link. */
  readonly page: string;
  readonly href: string;
  readonly result: 'resolves' | 'fails' | 'external';
  readonly detail: string;
  /** Just past the link's end tag in the page's text: where its mark goes. */
  readonly at: number;
}

const EXTERNAL = /^(?:[A-Za-z][A-Za-z0-9+.-]*:|\/\/)/u;

/** `href` from the page at `page`, as a site path, or undefined when it climbs out of the site. */
export function resolveSitePath(page: string, href: string): string | undefined {
  const directory = page.includes('/') ? page.slice(0, page.lastIndexOf('/') + 1) : '';
  const resolved: string[] = [];
  for (const segment of `${directory}${href}`.split('/')) {
    if (segment === '..') {
      if (resolved.length === 0) return undefined;
      resolved.pop();
    } else if (segment !== '.' && segment !== '') {
      resolved.push(segment);
    }
  }
  return resolved.join('/');
}

/** The ids each HTML file of the site holds; a file that is not HTML, or not read, holds none. */
function idsOf(documents: ReadonlyMap<string, MarkupDocument>): Map<string, Set<string>> {
  const ids = new Map<string, Set<string>>();
  for (const [path, document] of documents) {
    const found = new Set<string>();
    for (const element of elementsOf(document.children)) {
      const id = attributeOf(element, 'id');
      if (id !== undefined) found.add(decodeReferences(id) ?? id);
    }
    ids.set(path, found);
  }
  return ids;
}

/** Every link of every HTML file in `files`, judged against `files` and `others`, site paths written after publication whose
 * ids are not known here (a fragment into one of them fails). */
export function checkLinks(files: Readonly<Record<string, string>>, others: readonly string[]): LinkResult[] {
  const documents = new Map<string, MarkupDocument>();
  for (const [path, text] of Object.entries(files)) {
    if (!path.endsWith('.html')) continue;
    const document = readMarkup(text);
    if (!('fault' in document)) documents.set(path, document);
  }
  const ids = idsOf(documents);
  const results: LinkResult[] = [];
  for (const [page, document] of [...documents].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))) {
    for (const element of elementsOf(document.children)) {
      if (element.namespace !== 'html' || element.name !== 'a' || element.close === null) continue;
      const written = attributeOf(element, 'href');
      if (written === undefined) continue;
      const at = element.close.end;
      // The address a browser follows: decoded and trimmed, as admission reads it (#1205 review S1).
      const href = readAddress(written);
      if (href === undefined) {
        results.push({ page, href: written, result: 'fails', detail: 'the link holds a character reference this checker does not decode', at });
        continue;
      }
      if (EXTERNAL.test(href)) {
        results.push({ page, href: written, result: 'external', detail: 'a link outside the site: marked as external, and neither fetched nor resolved', at });
        continue;
      }
      const hash = href.indexOf('#');
      const pathPart = hash < 0 ? href : href.slice(0, hash);
      const fragment = hash < 0 ? '' : href.slice(hash + 1);
      const target = pathPart === '' ? page : resolveSitePath(page, pathPart);
      const fail = (detail: string): void => { results.push({ page, href: written, result: 'fails', detail, at }); };
      if (target === undefined) {
        fail('the link climbs out of the site');
      } else if (own(files, target) === undefined && !others.includes(target)) {
        fail(`the site holds no file ${target}`);
      } else if (fragment !== '' && !(ids.get(target)?.has(fragment) ?? false)) {
        fail(`${target} holds no element with the id ${fragment}`);
      } else {
        results.push({ page, href: written, result: 'resolves', detail: fragment === '' ? `the link reaches ${target}` : `the link reaches the element ${fragment} of ${target}`, at });
      }
    }
  }
  return results;
}
