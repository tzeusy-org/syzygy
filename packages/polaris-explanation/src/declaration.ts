// The run's declaration (`design.md`, "The command", `--declaration`): the providers the operator declares for the run and, for
// each, the content classes it may receive (PEX-REQ-003). The command reads the file and hands its text here; it reads it again
// before every send, so this parse is the one reading of every copy. The shape is strict: an unknown key, a class outside the
// seven of RFC5-14, a repeated provider or class, or text that is not that JSON is no declaration, and the run stops at
// preparation with *evidence or access blocked*.
import { CONTENT_CLASSES, type ContentClass } from './vocabulary.js';

export interface DeclaredProvider {
  readonly name: string;
  readonly classes: readonly ContentClass[];
}

export interface Declaration {
  readonly providers: readonly DeclaredProvider[];
}

export type DeclarationReading = { readonly declaration: Declaration } | { readonly fault: string };

const PROVIDER_NAME = /^[a-z0-9][a-z0-9._-]{0,63}$/u;
const CLASSES: readonly string[] = CONTENT_CLASSES;

const isPlainObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function onlyKeys(value: Readonly<Record<string, unknown>>, keys: readonly string[], where: string): string | undefined {
  const extra = Object.keys(value).filter((key) => !keys.includes(key));
  return extra.length === 0 ? undefined : `${where} has a key the declaration does not define: ${extra.sort().join(', ')}`;
}

/** The declaration the text holds, or why it holds none. */
export function readDeclaration(text: string): DeclarationReading {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { fault: 'the declaration is not JSON' };
  }
  if (!isPlainObject(parsed)) return { fault: 'the declaration is not a JSON object' };
  const extraTop = onlyKeys(parsed, ['providers'], 'the declaration');
  if (extraTop !== undefined) return { fault: extraTop };
  const providers = parsed['providers'];
  if (!Array.isArray(providers)) return { fault: 'the declaration has no providers list' };
  const seen = new Set<string>();
  const read: DeclaredProvider[] = [];
  for (const [index, provider] of providers.entries()) {
    const where = `provider ${index + 1}`;
    if (!isPlainObject(provider)) return { fault: `${where} is not a JSON object` };
    const extra = onlyKeys(provider, ['name', 'classes'], where);
    if (extra !== undefined) return { fault: extra };
    const name = provider['name'];
    if (typeof name !== 'string' || !PROVIDER_NAME.test(name)) return { fault: `${where} has no name of lowercase letters, digits, '.', '_' or '-'` };
    if (seen.has(name)) return { fault: `provider ${name} is declared twice` };
    seen.add(name);
    const classes = provider['classes'];
    if (!Array.isArray(classes) || classes.some((item) => typeof item !== 'string' || !CLASSES.includes(item))) {
      return { fault: `provider ${name} names a content class outside the seven of RFC5-14` };
    }
    if (new Set(classes).size !== classes.length) return { fault: `provider ${name} names a content class twice` };
    read.push({ name, classes: classes as ContentClass[] });
  }
  return { declaration: { providers: read } };
}
