// Offline multi-language syntax highlighter (zero external dependencies).
// Used both directly in core tests/SSR and serialized into the self-contained browser reader.

export type HighlightLanguage =
  | 'go'
  | 'ts'
  | 'js'
  | 'py'
  | 'rs'
  | 'c'
  | 'java'
  | 'rb'
  | 'sh'
  | 'sql'
  | 'json'
  | 'yaml'
  | 'plain';

export interface LanguageGrammar {
  readonly lineComment: string | null;
  readonly blockComment: boolean;
  readonly keywords: readonly string[];
  readonly types: readonly string[];
}

export const LANGUAGE_GRAMMARS: Readonly<Record<Exclude<HighlightLanguage, 'plain'>, LanguageGrammar>> = {
  go: {
    lineComment: '//',
    blockComment: true,
    keywords: [
      'break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else',
      'fallthrough', 'for', 'func', 'go', 'goto', 'if', 'import', 'interface',
      'map', 'package', 'range', 'return', 'select', 'struct', 'switch', 'type', 'var',
    ],
    types: [
      'string', 'int', 'int8', 'int16', 'int32', 'int64', 'uint', 'uint8', 'uint16', 'uint32', 'uint64',
      'byte', 'rune', 'bool', 'error', 'any', 'nil', 'true', 'false', 'iota', 'len', 'cap', 'make', 'new', 'append', 'panic', 'recover',
    ],
  },
  ts: {
    lineComment: '//',
    blockComment: true,
    keywords: [
      'as', 'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
      'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'finally', 'for',
      'from', 'function', 'get', 'if', 'implements', 'import', 'in', 'instanceof',
      'interface', 'is', 'keyof', 'let', 'new', 'of', 'private', 'protected', 'public',
      'readonly', 'return', 'satisfies', 'set', 'static', 'super', 'switch', 'this',
      'throw', 'try', 'type', 'typeof', 'var', 'while', 'yield',
    ],
    types: [
      'string', 'number', 'boolean', 'void', 'unknown', 'never', 'undefined', 'null',
      'true', 'false', 'Infinity', 'NaN', 'Promise', 'AbortController', 'AbortSignal',
      'EventTarget', 'CustomEvent', 'DOMException', 'Error', 'TypeError', 'ReferenceError',
      'Set', 'Map', 'Readonly', 'ReadonlyArray', 'Record', 'Date', 'Array', 'Uint8Array',
    ],
  },
  js: {
    lineComment: '//',
    blockComment: true,
    keywords: [
      'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
      'default', 'delete', 'do', 'else', 'export', 'extends', 'finally', 'for',
      'from', 'function', 'get', 'if', 'import', 'in', 'instanceof', 'let', 'new',
      'of', 'return', 'set', 'static', 'super', 'switch', 'this', 'throw', 'try',
      'typeof', 'var', 'while', 'yield',
    ],
    types: ['undefined', 'null', 'true', 'false', 'Infinity', 'NaN', 'Promise', 'Set', 'Map', 'Error', 'Array'],
  },
  py: {
    lineComment: '#',
    blockComment: false,
    keywords: [
      'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def',
      'del', 'elif', 'else', 'except', 'finally', 'for', 'from', 'global', 'if',
      'import', 'in', 'is', 'lambda', 'match', 'case', 'nonlocal', 'not', 'or',
      'pass', 'raise', 'return', 'try', 'while', 'with', 'yield',
    ],
    types: ['True', 'False', 'None', 'int', 'str', 'float', 'bool', 'bytes', 'list', 'dict', 'set', 'tuple', 'self', 'Exception', 'ValueError', 'TypeError'],
  },
  rs: {
    lineComment: '//',
    blockComment: true,
    keywords: [
      'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'dyn', 'else',
      'enum', 'extern', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop', 'match',
      'mod', 'move', 'mut', 'pub', 'ref', 'return', 'self', 'Self', 'static',
      'struct', 'super', 'trait', 'type', 'unsafe', 'use', 'where', 'while',
    ],
    types: ['bool', 'char', 'str', 'String', 'Vec', 'Option', 'Result', 'Some', 'None', 'Ok', 'Err', 'Box', 'Arc', 'u8', 'u16', 'u32', 'u64', 'usize', 'i32', 'i64', 'f64', 'true', 'false'],
  },
  c: {
    lineComment: '//',
    blockComment: true,
    keywords: [
      'auto', 'break', 'case', 'const', 'continue', 'default', 'do', 'else', 'enum',
      'extern', 'for', 'goto', 'if', 'inline', 'namespace', 'new', 'delete', 'return',
      'sizeof', 'static', 'struct', 'switch', 'template', 'typedef', 'typename', 'union',
      'using', 'virtual', 'volatile', 'while', 'class', 'public', 'private', 'protected',
    ],
    types: ['void', 'int', 'long', 'short', 'char', 'float', 'double', 'bool', 'unsigned', 'signed', 'size_t', 'uint8_t', 'uint32_t', 'uint64_t', 'int64_t', 'NULL', 'nullptr', 'true', 'false'],
  },
  java: {
    lineComment: '//',
    blockComment: true,
    keywords: [
      'abstract', 'assert', 'break', 'case', 'catch', 'class', 'continue', 'default',
      'do', 'else', 'enum', 'extends', 'final', 'finally', 'for', 'if', 'implements',
      'import', 'instanceof', 'interface', 'new', 'package', 'private', 'protected',
      'public', 'record', 'return', 'sealed', 'static', 'super', 'switch', 'synchronized',
      'this', 'throw', 'throws', 'try', 'var', 'while',
    ],
    types: ['void', 'boolean', 'byte', 'char', 'short', 'int', 'long', 'float', 'double', 'String', 'Object', 'List', 'Map', 'Set', 'Optional', 'null', 'true', 'false'],
  },
  rb: {
    lineComment: '#',
    blockComment: false,
    keywords: [
      'BEGIN', 'END', 'alias', 'and', 'begin', 'break', 'case', 'class', 'def', 'do',
      'else', 'elsif', 'end', 'ensure', 'for', 'if', 'in', 'module', 'next', 'not',
      'or', 'redo', 'rescue', 'retry', 'return', 'self', 'super', 'then', 'undef',
      'unless', 'until', 'when', 'while', 'yield',
    ],
    types: ['nil', 'true', 'false', 'Array', 'Hash', 'String', 'Integer', 'Symbol'],
  },
  sh: {
    lineComment: '#',
    blockComment: false,
    keywords: [
      'case', 'do', 'done', 'elif', 'else', 'esac', 'export', 'fi', 'for', 'function',
      'if', 'in', 'local', 'readonly', 'return', 'set', 'shift', 'then', 'until', 'while',
    ],
    types: ['true', 'false', 'echo', 'printf', 'exit', 'trap'],
  },
  sql: {
    lineComment: '--',
    blockComment: true,
    keywords: [
      'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE',
      'CREATE', 'TABLE', 'INDEX', 'DROP', 'ALTER', 'JOIN', 'LEFT', 'RIGHT', 'INNER',
      'OUTER', 'ON', 'AS', 'AND', 'OR', 'NOT', 'IN', 'IS', 'ORDER', 'BY', 'GROUP',
      'HAVING', 'LIMIT', 'OFFSET', 'UNION', 'DISTINCT', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END',
      'select', 'from', 'where', 'insert', 'into', 'values', 'update', 'set', 'delete',
      'create', 'table', 'join', 'on', 'as', 'and', 'or', 'not', 'in', 'is', 'order', 'by', 'group', 'limit',
    ],
    types: ['NULL', 'TRUE', 'FALSE', 'INT', 'INTEGER', 'BIGINT', 'TEXT', 'VARCHAR', 'BOOLEAN', 'TIMESTAMP', 'JSONB', 'null', 'true', 'false'],
  },
  json: {
    lineComment: null,
    blockComment: false,
    keywords: [],
    types: ['true', 'false', 'null'],
  },
  yaml: {
    lineComment: '#',
    blockComment: false,
    keywords: [],
    types: ['true', 'false', 'null', 'yes', 'no'],
  },
};

export function escapeHtml(text: string): string {
  return text
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
    .replace(/'/gu, '&#39;');
}

export function detectLanguage(filePath: string): HighlightLanguage {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.go')) return 'go';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx') || lower.endsWith('.mts') || lower.endsWith('.cts')) return 'ts';
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'js';
  if (lower.endsWith('.py') || lower.endsWith('.pyi')) return 'py';
  if (lower.endsWith('.rs')) return 'rs';
  if (lower.endsWith('.c') || lower.endsWith('.h') || lower.endsWith('.cc') || lower.endsWith('.cpp') || lower.endsWith('.hpp')) return 'c';
  if (lower.endsWith('.java')) return 'java';
  if (lower.endsWith('.rb')) return 'rb';
  if (lower.endsWith('.sh') || lower.endsWith('.bash') || lower.endsWith('.zsh')) return 'sh';
  if (lower.endsWith('.sql')) return 'sql';
  if (lower.endsWith('.json') || lower.endsWith('.jsonc')) return 'json';
  if (lower.endsWith('.yaml') || lower.endsWith('.yml')) return 'yaml';
  return 'plain';
}

const GRAMMAR_SETS = new Map<string, { readonly lineComment: string | null; readonly blockComment: boolean; readonly kw: ReadonlySet<string>; readonly ty: ReadonlySet<string> }>(
  Object.entries(LANGUAGE_GRAMMARS).map(([lang, g]) => [
    lang,
    { lineComment: g.lineComment, blockComment: g.blockComment, kw: new Set(g.keywords), ty: new Set(g.types) },
  ]),
);

/** Pure single-line syntax highlighter with guaranteed HTML escaping of all raw characters. */
export function highlightCodeLine(line: string, lang: HighlightLanguage): string {
  const g = GRAMMAR_SETS.get(lang);
  if (g === undefined) return escapeHtml(line) || ' ';

  let out = '';
  let i = 0;
  const n = line.length;
  while (i < n) {
    if (g.lineComment !== null && line.startsWith(g.lineComment, i)) {
      out += `<span class="tok-com">${escapeHtml(line.slice(i))}</span>`;
      break;
    }
    if (g.blockComment && line[i] === '/' && line[i + 1] === '*') {
      const end = line.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      out += `<span class="tok-com">${escapeHtml(line.slice(i, stop))}</span>`;
      i = stop;
      continue;
    }
    const ch = line[i]!;
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      while (j < n) {
        if (ch !== '`' && line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === ch) {
          j += 1;
          break;
        }
        j += 1;
      }
      out += `<span class="tok-str">${escapeHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }
    if (/[0-9]/u.test(ch) && (i === 0 || !/[A-Za-z0-9_#]/u.test(line[i - 1]!))) {
      let j = i + 1;
      while (j < n && /[0-9a-fA-Fx_.n]/u.test(line[j]!)) j += 1;
      out += `<span class="tok-num">${escapeHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }
    if (/[A-Za-z_#]/u.test(ch)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/u.test(line[j]!)) j += 1;
      const word = line.slice(i, j);
      if (g.kw.has(word)) out += `<span class="tok-kw">${escapeHtml(word)}</span>`;
      else if (g.ty.has(word)) out += `<span class="tok-type">${escapeHtml(word)}</span>`;
      else out += escapeHtml(word);
      i = j;
      continue;
    }
    out += escapeHtml(ch);
    i += 1;
  }
  return out || ' ';
}
