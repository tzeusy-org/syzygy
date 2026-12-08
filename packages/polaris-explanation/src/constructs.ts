// The closed list publication admits (PEX-REQ-010), as the recipe states it in `constructs.json` (`design.md`, "The recipe").
// This module reads the file into a list and nothing else; what the list admits is decided in `admission.ts`. A file that is not
// a well-formed list is no list: publication then admits nothing, and every page is refused (fail closed).
import { decodeUtf8, isRecord } from '@syzygy/support';

export const CONSTRUCTS_FILE = 'constructs.json';
export const CONSTRUCTS_FORMAT = 'polaris-explanation/constructs/1';

export interface MarkupList {
  readonly globalAttributes: ReadonlySet<string>;
  /** Element name, lowercased, to the attributes it admits beyond the global ones, lowercased. */
  readonly elements: ReadonlyMap<string, ReadonlySet<string>>;
}

export interface CssList {
  /** Property to `*` (any value this reader reads) or the identifiers its value may hold. */
  readonly properties: ReadonlyMap<string, '*' | ReadonlySet<string>>;
  readonly pseudoClasses: ReadonlySet<string>;
  readonly functions: ReadonlySet<string>;
}

export interface ConstructList {
  readonly html: MarkupList;
  readonly svg: MarkupList;
  readonly css: CssList;
  readonly shellOnly: {
    readonly htmlAttributes: ReadonlySet<string>;
    readonly css: Pick<CssList, 'properties' | 'pseudoClasses'>;
  };
}

const lower = (values: readonly string[]): Set<string> => new Set(values.map((value) => value.toLowerCase()));

const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string');

function readMarkupList(value: unknown, where: string): MarkupList | string {
  if (!isRecord(value) || !isStringList(value['globalAttributes']) || !isRecord(value['elements'])) return `${where} must hold globalAttributes and elements`;
  const elements = new Map<string, ReadonlySet<string>>();
  for (const [name, attributes] of Object.entries(value['elements'])) {
    if (!isStringList(attributes)) return `${where}.elements.${name} must be a list of attribute names`;
    elements.set(name.toLowerCase(), lower(attributes));
  }
  return { globalAttributes: lower(value['globalAttributes']), elements };
}

function readProperties(value: unknown, where: string): Map<string, '*' | ReadonlySet<string>> | string {
  if (!isRecord(value)) return `${where} must be an object`;
  const properties = new Map<string, '*' | ReadonlySet<string>>();
  for (const [name, allowed] of Object.entries(value)) {
    if (allowed === '*') properties.set(name.toLowerCase(), '*');
    else if (isStringList(allowed)) properties.set(name.toLowerCase(), lower(allowed));
    else return `${where}.${name} must be "*" or a list of identifiers`;
  }
  return properties;
}

/** The list the recipe's `constructs.json` states, or why it states none. */
export function readConstructList(bytes: Uint8Array | undefined): ConstructList | { readonly fault: string } {
  if (bytes === undefined) return { fault: `the recipe holds no ${CONSTRUCTS_FILE}` };
  const text = decodeUtf8(bytes);
  if (text === undefined) return { fault: `${CONSTRUCTS_FILE} is not UTF-8` };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { fault: `${CONSTRUCTS_FILE} is not JSON` };
  }
  if (!isRecord(value) || value['format'] !== CONSTRUCTS_FORMAT) return { fault: `${CONSTRUCTS_FILE} is not of format ${CONSTRUCTS_FORMAT}` };
  const html = readMarkupList(value['html'], 'html');
  if (typeof html === 'string') return { fault: html };
  const svg = readMarkupList(value['svg'], 'svg');
  if (typeof svg === 'string') return { fault: svg };
  const css = value['css'];
  if (!isRecord(css) || !isStringList(css['pseudoClasses']) || !isStringList(css['functions'])) return { fault: 'css must hold properties, pseudoClasses and functions' };
  const properties = readProperties(css['properties'], 'css.properties');
  if (typeof properties === 'string') return { fault: properties };
  const shell = value['shellOnly'];
  if (!isRecord(shell) || !isRecord(shell['html']) || !isStringList(shell['html']['attributes']) || !isRecord(shell['css'])
    || !isStringList(shell['css']['pseudoClasses'])) {
    return { fault: 'shellOnly must hold html.attributes, css.properties and css.pseudoClasses' };
  }
  const shellProperties = readProperties(shell['css']['properties'], 'shellOnly.css.properties');
  if (typeof shellProperties === 'string') return { fault: shellProperties };
  return {
    html,
    svg,
    css: { properties, pseudoClasses: lower(css['pseudoClasses']), functions: lower(css['functions']) },
    shellOnly: {
      htmlAttributes: lower(shell['html']['attributes']),
      css: { properties: shellProperties, pseudoClasses: lower(shell['css']['pseudoClasses']) },
    },
  };
}
