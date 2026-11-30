import { isRecord } from '@syzygy/support';
import { QUOTE_LEAD_IN } from '@syzygy/polaris-generation-core/live';
import { type CheckFinding, list } from './check-model.js';
import { ALIASES_FIELD, LOCAL_DRAFT_SCHEMA_VERSION_V25, LOCAL_DRAFT_SCHEMA_VERSIONS, TERM_FIELD, TERM_MEMBERS, hasTermForm } from './draft-schema.js';

/**
 * Glossary terms (REQ-polaris-generation-034 version 2.76, syzygy-ea4w.8). A v25 terminology item carries `term`, the term as a reader
 * writes it, and may carry `aliases`; its `id` stays a handle. This module holds what check reads of them: the `field-version` findings of
 * an earlier draft, the `glossary-term` findings of a v25 draft, and rule `glossary-coverage` version 1, the report's `glossaryAdvice`.
 * Pure: it reads the draft and a screen's answer for a name, never a blob, a model or the network.
 */

type Doc = Readonly<Record<string, unknown>>;

export const GLOSSARY_COVERAGE = Object.freeze({ id: 'glossary-coverage', version: 1 } as const);

/** How many undefined names the advice lists; the rest are counted. */
export const UNDEFINED_LIMIT = 20;
/** A name used this many times or more and defined by no entry is advised. */
export const UNDEFINED_MIN_USES = 3;

/** The stop words of rule `glossary-coverage` version 1, matched exactly, dropped from the head of a capitalised run. */
export const STOP_WORDS: ReadonlySet<string> = new Set(['A', 'An', 'And', 'As', 'At', 'But', 'By', 'Each', 'Every', 'For', 'From', 'If', 'In', 'It',
  'Its', 'Note', 'Of', 'On', 'Or', 'See', 'Syzygy', 'That', 'The', 'These', 'They', 'This', 'Those', 'To', 'Use', 'We', 'When', 'Where', 'While',
  'With', 'Without', 'You']);
/** Code span contents that are never a code name. */
export const STOP_CODE_NAMES: ReadonlySet<string> = new Set(['true', 'false', 'null', 'undefined', 'id']);

/** Fold a term, an alias or a name: Unicode NFC, lower case by the default case mapping, each run of White_Space as one space, and no space
 * at either end. Two strings are the same term where their folded forms are equal. */
export function fold(value: string): string {
  return value.normalize('NFC').toLowerCase().replace(/\p{White_Space}+/gu, ' ').replace(/^ | $/gu, '');
}

const terminologyOf = (doc: Doc): readonly unknown[] => (isRecord(doc['understanding']) ? list(doc['understanding']['terminology']) : []);
const words = (value: string): string => JSON.stringify(value);

/** The `field-version` findings of a draft of a known schema before v25 (version 2.76): at each terminology item's `term`, then its
 * `aliases`, where it carries the member, each in place of the schema finding at that path. None in a v25 draft or one of an unknown
 * version. */
export function termFieldVersionFindings(doc: Doc): CheckFinding[] {
  const version = doc['schemaVersion'];
  if (hasTermForm(version) || !LOCAL_DRAFT_SCHEMA_VERSIONS.some((known) => known === version)) return [];
  return terminologyOf(doc).flatMap((item, i): CheckFinding[] => (!isRecord(item) ? [] : TERM_MEMBERS.flatMap((member) => (Object.hasOwn(item, member)
    ? [{ kind: 'field-version' as const, at: `$.understanding.terminology[${i}].${member}`, detail: `\`${member}\` needs draft schema ${LOCAL_DRAFT_SCHEMA_VERSION_V25}` }]
    : []))));
}

/** The paths of those findings, for the schema check to read as reported. */
export const termFieldVersionPaths = (doc: Doc): string[] => termFieldVersionFindings(doc).map((finding) => finding.at);

/** A line break ends no bold span: LF, CR, U+2028 and U+2029. */
const BOLD_SPAN = /\*\*([^*\n\r\u2028\u2029]+)\*\*/gu;

/** The terms a statement or scope declares: each bold span's text, read from the start with no span overlapping another. */
export function declaredTerms(value: string): string[] {
  return [...value.matchAll(BOLD_SPAN)].map((match) => match[1]!);
}

/** The `glossary-term` findings of a v25 draft (version 2.76), in item order: within an item its `term`, then each alias, where it is the
 * same term as a member of an earlier item or an earlier member of its own; then at most one finding at its `statement` or `scope`, the
 * first bold span that is neither its term nor an alias. An item whose `term` is not a string is the schema's, and takes none. */
export function glossaryTermFindings(doc: Doc): CheckFinding[] {
  if (!hasTermForm(doc['schemaVersion'])) return [];
  const findings: CheckFinding[] = [];
  const held = new Map<string, string>();
  terminologyOf(doc).forEach((item, i) => {
    if (!isRecord(item) || typeof item[TERM_FIELD] !== 'string') return;
    const term = item[TERM_FIELD];
    const id = typeof item['id'] === 'string' ? item['id'] : `$.understanding.terminology[${i}]`;
    const at = `$.understanding.terminology[${i}]`;
    const members = [{ value: term, path: `${at}.${TERM_FIELD}` }, ...list(item[ALIASES_FIELD]).flatMap((alias, k) => (typeof alias === 'string'
      ? [{ value: alias, path: `${at}.${ALIASES_FIELD}[${k}]` }] : []))];
    const own = new Set<string>();
    for (const { value, path } of members) {
      const folded = fold(value);
      const owner = own.has(folded) ? id : held.get(folded);
      if (owner !== undefined) findings.push({ kind: 'glossary-term', at: path, detail: `the term ${words(term)}: ${words(value)} is already a term of the entry \`${owner}\`` });
      own.add(folded);
    }
    for (const folded of own) if (!held.has(folded)) held.set(folded, id);
    for (const member of ['statement', 'scope'] as const) {
      const value = item[member];
      if (typeof value !== 'string') continue;
      const declared = declaredTerms(value).find((candidate) => !own.has(fold(candidate)));
      if (declared === undefined) continue;
      findings.push({ kind: 'glossary-term', at: `${at}.${member}`,
        detail: `the term ${words(term)}: its ${member} declares a second term ${words(declared)}; give each term its own entry, or list another spelling of the same term in \`aliases\`` });
      break;
    }
  });
  return findings;
}

export interface UndefinedTerm { readonly name: string; readonly kind: 'code' | 'phrase'; readonly uses: number }

export type GlossaryAdvice =
  | { readonly rule: typeof GLOSSARY_COVERAGE; readonly state: 'termless'; readonly entries: number }
  | { readonly rule: typeof GLOSSARY_COVERAGE; readonly state: 'empty' }
  | {
    readonly rule: typeof GLOSSARY_COVERAGE;
    readonly state: 'derived';
    readonly entries: number;
    readonly contentPages: number;
    readonly floor: number;
    readonly belowFloor: boolean;
    readonly undefinedTerms: readonly UndefinedTerm[];
    readonly undefinedNotListed: number;
    readonly undefinedWithheld: number;
  }
  | { readonly rule: typeof GLOSSARY_COVERAGE; readonly state: 'unknown'; readonly reason: 'computation-failed' };

/** The parts of a draft whose `text` members the rule reads: the argument. */
const READ_PARTS = ['introduction', 'sections', 'deepDives', 'taskRoutes'] as const;

/** Every string at a member named `text`, at any depth, of `value`, in document order (an object's members in the order it writes them,
 * a list's items in index order). The reading keeps its own stack, so a deep draft cannot exhaust the call stack. */
function textsOf(value: unknown, out: string[]): void {
  const stack: ({ readonly value: unknown } | { readonly text: string })[] = [{ value }];
  while (stack.length > 0) {
    const next = stack.pop()!;
    if ('text' in next) { out.push(next.text); continue; }
    const current = next.value;
    if (Array.isArray(current)) { for (let k = current.length - 1; k >= 0; k--) stack.push({ value: current[k] }); continue; }
    if (!isRecord(current)) continue;
    const entries = Object.entries(current);
    for (let k = entries.length - 1; k >= 0; k--) {
      const [key, member] = entries[k]!;
      stack.push(key === 'text' && typeof member === 'string' ? { text: member } : { value: member });
    }
  }
}

/** The author's own words in `text`: the pieces left when each quotation is taken out by the lead-in rule (from the straight quote after
 * the lead-in to the last straight quote before the next lead-in or the end; an unterminated quotation is taken out to the next lead-in or
 * the end; a lead-in with no quote takes out nothing). */
export function ownPieces(text: string, leadIn: string = QUOTE_LEAD_IN): string[] {
  const pieces: string[] = [];
  let from = 0;
  for (let at = text.indexOf(leadIn); at !== -1;) {
    const open = /^\s*"/u.exec(text.slice(at + leadIn.length));
    const nextAfterLeadIn = text.indexOf(leadIn, at + leadIn.length);
    if (open === null) { at = nextAfterLeadIn; continue; }
    const start = at + leadIn.length + open[0].length - 1;
    const next = text.indexOf(leadIn, start);
    const limit = next === -1 ? text.length : next;
    const last = text.lastIndexOf('"', limit - 1);
    pieces.push(text.slice(from, start));
    from = last <= start ? limit : last + 1;
    at = next;
  }
  pieces.push(text.slice(from));
  return pieces;
}

const CODE_SPAN = /`([^`\n]+)`/gu;
const CODE_NAME = /^[A-Za-z_][A-Za-z0-9_-]{1,39}$/u;
const WORD = /[A-Za-z0-9'-]+/gu;
const SENTENCE_END = /[.!?:]$/u;

/** The code names and capitalised names one piece uses, in order, each once per occurrence. */
export function namesOf(piece: string): { readonly name: string; readonly kind: 'code' | 'phrase' }[] {
  const out: { name: string; kind: 'code' | 'phrase' }[] = [];
  const spans: [number, number][] = [];
  for (const match of piece.matchAll(CODE_SPAN)) {
    spans.push([match.index!, match.index! + match[0].length]);
    const content = match[1]!;
    if (CODE_NAME.test(content) && !STOP_CODE_NAMES.has(content)) out.push({ name: content, kind: 'code' });
  }
  const inSpan = (at: number): boolean => spans.some(([start, end]) => at >= start && at < end);
  const runs: { words: string[]; start: number }[] = [];
  let run: { words: string[]; start: number; end: number } | null = null;
  for (const match of piece.matchAll(WORD)) {
    const start = match.index!, word = match[0];
    const capitalised = !inSpan(start) && /^[A-Z]/u.test(word);
    if (capitalised && run !== null && piece.slice(run.end, start) === ' ') { run.words.push(word); run.end = start + word.length; continue; }
    if (run !== null) runs.push(run);
    run = capitalised ? { words: [word], start, end: start + word.length } : null;
  }
  if (run !== null) runs.push(run);
  for (const { words: runWords, start } of runs) {
    const before = piece.slice(0, start).replace(/\p{White_Space}+$/u, '');
    let kept = before === '' || SENTENCE_END.test(before) ? runWords.slice(1) : runWords;
    while (kept.length > 0 && STOP_WORDS.has(kept[0]!)) kept = kept.slice(1);
    if (kept.length >= 2 && kept.length <= 4) out.push({ name: kept.join(' '), kind: 'phrase' });
  }
  return out;
}

const codeUnitOrder = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Rule `glossary-coverage` version 1 over a draft that parses: `termless` or `empty` for an earlier schema, `derived` for v25, and
 * `unknown` where the computation throws. `admit` is the run's screen's answer for a name; a name it does not admit, or for which it
 * throws, is withheld and counted (fail closed). */
export function glossaryAdvice(doc: Doc, admit: (value: string) => 'admitted' | 'withheld' | 'unavailable'): GlossaryAdvice {
  try {
    return computeAdvice(doc, admit);
  } catch {
    return { rule: GLOSSARY_COVERAGE, state: 'unknown', reason: 'computation-failed' };
  }
}

function computeAdvice(doc: Doc, admit: (value: string) => 'admitted' | 'withheld' | 'unavailable'): GlossaryAdvice {
  const items = terminologyOf(doc);
  if (!hasTermForm(doc['schemaVersion'])) return items.length === 0 ? { rule: GLOSSARY_COVERAGE, state: 'empty' } : { rule: GLOSSARY_COVERAGE, state: 'termless', entries: items.length };
  const defined = new Set<string>();
  for (const item of items) {
    if (!isRecord(item)) continue;
    for (const value of [item[TERM_FIELD], ...list(item[ALIASES_FIELD])]) if (typeof value === 'string') defined.add(fold(value));
  }
  const texts: string[] = [];
  for (const part of READ_PARTS) textsOf(doc[part], texts);
  const uses = new Map<string, { name: string; kind: 'code' | 'phrase'; uses: number }>();
  for (const textValue of texts) {
    for (const piece of ownPieces(textValue)) {
      for (const { name, kind } of namesOf(piece)) {
        const key = `${kind}\u0000${name}`;
        const entry = uses.get(key);
        if (entry === undefined) uses.set(key, { name, kind, uses: 1 }); else entry.uses += 1;
      }
    }
  }
  const isDefined = (name: string): boolean => {
    const folded = fold(name);
    if (defined.has(folded)) return true;
    return folded.endsWith('s') && defined.has(folded.slice(0, -1));
  };
  const undefinedNames = [...uses.values()].filter((entry) => entry.uses >= UNDEFINED_MIN_USES && !isDefined(entry.name));
  let withheld = 0;
  const shown: UndefinedTerm[] = [];
  for (const entry of undefinedNames) {
    let answer: 'admitted' | 'withheld' | 'unavailable';
    try { answer = admit(entry.name); } catch { answer = 'unavailable'; }
    if (answer === 'admitted') shown.push({ name: entry.name, kind: entry.kind, uses: entry.uses }); else withheld += 1;
  }
  shown.sort((a, b) => b.uses - a.uses || (a.kind === b.kind ? 0 : a.kind === 'code' ? -1 : 1) || codeUnitOrder(a.name, b.name));
  const poles = list(doc['poles']).length, dives = list(doc['deepDives']).length;
  const contentPages = 1 + poles + dives;
  return {
    rule: GLOSSARY_COVERAGE, state: 'derived', entries: items.length, contentPages, floor: 2 * contentPages, belowFloor: items.length < 2 * contentPages,
    undefinedTerms: shown.slice(0, UNDEFINED_LIMIT), undefinedNotListed: Math.max(0, shown.length - UNDEFINED_LIMIT), undefinedWithheld: withheld,
  };
}
