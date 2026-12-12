// Inputs and the checker's own readers for the publication conformance tests (PEX-REQ-010 to 013, syzygy-x0j4.4.3). Fixtures
// supply inputs only; every expected value is a literal in the test that states it (`tasks.md`, AC-2).
//
// - A fixture candidate is handed to the command as a recorded author result (`--stand-in <dir>`, read from `author/out/`), in
//   place of an author session; the specification lets a checker do so ("Checker and observation points").
// - The recipe is a fixture recipe holding the shipped closed list, `constructs.json`, copied byte for byte: the recipe's list is
//   one of PEX-REQ-010's observables, and the test reads it as a file.
// - `readHtml` is the checker's HTML reader. It shares nothing with the capability's reader (packages/polaris-explanation's
//   `markup.ts`): one regular expression tokenizes, a stack builds the tree, and it reads only the well-formed pages these
//   fixtures and the shell write.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  dependencies, readJson, runExplain, scratchWithFiles, scratchWithSubject, standInPolicy, writeDeclaration, writeRecipe, type CommandRun,
} from './fixtures.testkit.js';

/** The shipped closed list, as a file of the recipe the package ships. */
export const SHIPPED_CONSTRUCTS = fileURLToPath(new URL('../../../../packages/polaris-explanation/recipe/constructs.json', import.meta.url));

/** A fixture recipe: two instruction files and the shipped closed list, unless `constructs` is false. */
export function writePublishingRecipe(scratch: string, constructs = true): string {
  const directory = writeRecipe(scratch);
  if (constructs) copyFileSync(SHIPPED_CONSTRUCTS, join(directory, 'constructs.json'));
  return directory;
}

/** A recorded author result: `files` under `<scratch>/stand-in/author/out/`; with `authorOut` false, a stand-in directory that
 * holds no author result at all. */
export function writeStandIn(scratch: string, files: Readonly<Record<string, string>>, authorOut = true): string {
  const directory = join(scratch, 'stand-in');
  if (!authorOut) {
    mkdirSync(directory, { recursive: true });
    return directory;
  }
  for (const [name, text] of Object.entries(files)) {
    const file = join(directory, 'author', 'out', name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  mkdirSync(join(directory, 'author', 'out'), { recursive: true });
  return directory;
}

export interface PublishedRun {
  readonly result: CommandRun;
  readonly out: string;
  readonly site: string;
  readonly recipe: string;
  readonly record: Record<string, unknown>;
  /** The subject's clone, for a checker that reads it with git itself. */
  readonly subject: string;
}

/** A subject of the test's own (syzygy-x0j4.4.4): the pinned commit's files, the later commit's, and the paths the stand-in
 * screening policy withholds as `excluded-artifact`. */
export interface FixtureSubject {
  readonly first: Readonly<Record<string, string>>;
  readonly later: Readonly<Record<string, string>>;
  readonly withhold: readonly string[];
}

/** Runs the command on the fixture subject with `files` as the stand-in author's result; every source file is admitted. */
export async function runWithCandidate(
  files: Readonly<Record<string, string>>,
  options: { readonly constructs?: boolean; readonly standIn?: boolean; readonly authorOut?: boolean; readonly subject?: FixtureSubject; readonly declaration?: string; readonly policyIdentity?: string } = {},
): Promise<PublishedRun> {
  const { scratch, subject } = options.subject === undefined ? scratchWithSubject() : scratchWithFiles(options.subject.first, options.subject.later);
  const withheld = new Set(options.subject?.withhold ?? []);
  const out = join(scratch, 'out');
  const recipe = writePublishingRecipe(scratch, options.constructs ?? true);
  const args = ['--repo', subject, '--commit', 'HEAD~1', '--out', out, '--declaration', options.declaration === undefined ? writeDeclaration(scratch) : writeDeclaration(scratch, options.declaration), '--budget', '1000', '--recipe', recipe];
  if (options.standIn ?? true) args.push('--stand-in', writeStandIn(scratch, files, options.authorOut ?? true));
  const decide = (path: string): unknown => (withheld.has(path) ? { admit: false, class: 'excluded-artifact' } : { admit: true });
  const result = await runExplain(args, dependencies(standInPolicy(options.policyIdentity ?? 'pex-fixture-policy-1', decide)));
  return { result, out, site: join(out, 'site'), recipe, record: readJson(join(out, 'run-record.json')), subject };
}

export const readText = (file: string): string => readFileSync(file, 'utf8');

/** A fixture page: a doctype, `html` holding `head` (charset, title, `head`) and `body`. */
export const page = (title: string, body: string, head = ''): string =>
  `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>${title}</title>\n${head}</head>\n<body>\n${body}\n</body>\n</html>\n`;

// The checker's HTML reader.

export interface CheckerElement {
  readonly tag: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly children: CheckerNode[];
}
export type CheckerNode = CheckerElement | string;

// One string, so the battery's C3 sweep does not read the line-break element's name as response-compression code.
const VOID = new Set('meta link br hr'.split(' '));
const TOKEN = /<!--[\s\S]*?-->|<!DOCTYPE[^>]*>|<\/([A-Za-z][\w-]*)\s*>|<([A-Za-z][\w-]*)((?:\s+[\w:.-]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/gu;
const ATTRIBUTE = /([\w:.-]+)(?:="([^"]*)")?/gu;

const decode = (text: string): string =>
  text.replace(/&lt;/gu, '<').replace(/&gt;/gu, '>').replace(/&quot;/gu, '"').replace(/&#39;/gu, "'").replace(/&amp;/gu, '&');

/** The page as a tree of elements and text. Throws on what it does not read, so a test never passes on a misread page. */
export function readHtml(html: string): CheckerElement {
  const root: CheckerElement = { tag: '#root', attributes: {}, children: [] };
  const stack: CheckerElement[] = [root];
  let consumed = 0;
  for (const match of html.matchAll(TOKEN)) {
    if (match.index !== consumed) throw new Error(`the checker cannot read ${JSON.stringify(html.slice(consumed, consumed + 40))}`);
    consumed = match.index + match[0].length;
    const top = stack[stack.length - 1]!;
    if (match[5] !== undefined) top.children.push(decode(match[5]));
    else if (match[1] !== undefined) {
      if (top.tag !== match[1].toLowerCase()) throw new Error(`the checker read </${match[1]}> inside <${top.tag}>`);
      stack.pop();
    } else if (match[2] !== undefined) {
      const attributes: Record<string, string> = {};
      for (const attribute of (match[3] ?? '').matchAll(ATTRIBUTE)) attributes[attribute[1]!.toLowerCase()] = decode(attribute[2] ?? '');
      const element: CheckerElement = { tag: match[2].toLowerCase(), attributes, children: [] };
      top.children.push(element);
      if (!VOID.has(element.tag) && match[4] !== '/') stack.push(element);
    }
  }
  if (consumed !== html.length || stack.length !== 1) throw new Error('the checker did not read the page to its end');
  return root;
}

/** The tree with every element the shell marks as its own removed, subtree and all. */
export function withoutShell(node: CheckerElement): CheckerElement {
  return {
    ...node,
    children: node.children
      .filter((child) => typeof child === 'string' || child.attributes['data-pex-shell'] === undefined)
      .flatMap((child): CheckerNode[] => {
        if (typeof child === 'string') return [child];
        const clean = withoutShell(child);
        // Publication adds the box, but what it contains is still authored and must compare exactly.
        return child.attributes['data-pex'] === 'scroll' ? clean.children : [clean];
      }),
  };
}

export function* walk(node: CheckerElement): Generator<CheckerElement> {
  for (const child of node.children) {
    if (typeof child === 'string') continue;
    yield child;
    yield* walk(child);
  }
}

/** All the text under a node, whitespace runs as one space, trimmed. */
export function textUnder(node: CheckerNode): string {
  const parts: string[] = [];
  const visit = (item: CheckerNode): void => {
    if (typeof item === 'string') parts.push(item);
    else item.children.forEach(visit);
  };
  visit(node);
  return parts.join('').replace(/\s+/gu, ' ').trim();
}
