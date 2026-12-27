// Two-decision branch verification engine (PFOL-REQ-009, syzygy-3c97).
// Strips comments and string/docstring literals from line 1 using language-aware syntax (preserving
// 1-to-1 line numbering, JS/TS #privateFields, Go raw backticks, Rust lifetimes, and JS/TS regexes),
// catches uncalled helper-definition anchors (even when guardAnchor === actionAnchor), verifies that
// a real conditional statement referencing the predicate lexically encloses or early-return guards
// the final executable statement of actionAnchor with consistent polarity (returning `unknown` whenever
// control, polarity, or coverage cannot be established statically), and checks canonical scenario distinctiveness.
import { sha256 } from '@syzygy/support';
import {
  FOLIO_EDITION_VERSION,
  type BranchVerificationSummary,
  type PinnedSourceFile,
  type PolarisFolioEditionInput,
  type PredicateTrace,
  type SourceAnchor,
} from '../core/edition.js';
import { detectLanguage, LANGUAGE_GRAMMARS } from '../core/highlight.js';

export type BranchDefectCode =
  | 'predicate-missing-at-guard'
  | 'comment-gate-conflation'
  | 'indistinguishable-scenarios';

export interface BranchDefect {
  readonly code: BranchDefectCode;
  readonly path: string;
  readonly message: string;
}

export interface BranchVerificationReport {
  readonly status: 'pass' | 'fail' | 'unknown';
  readonly tracesChecked: number;
  readonly tracesVerified: number;
  readonly tracesUnknown: number;
  readonly scenariosChecked: number;
  readonly scenariosTraced: number;
  readonly checksTotal: number;
  readonly checksTraced: number;
  readonly checksVerified: number;
  readonly unknownCount: number;
  readonly defects: readonly BranchDefect[];
}

export function summarizeBranchReport(report: BranchVerificationReport): BranchVerificationSummary {
  return {
    status: report.status,
    tracesVerified: report.tracesVerified,
    tracesUnknown: report.tracesUnknown,
    scenariosTraced: report.scenariosTraced,
    scenariosChecked: report.scenariosChecked,
    checksVerified: report.checksVerified,
    checksTotal: report.checksTotal,
    defectCount: report.defects.length,
  };
}

const JS_REGEX_PRECEDING_WORD = /(?:^|[^A-Za-z0-9_$])(?:return|case|throw|in|of|typeof|instanceof|void|delete|yield|await|new|else)$/u;

function canStartJsRegex(out: string): boolean {
  const trimmed = out.trimEnd();
  if (trimmed.length === 0) return true;
  const last = trimmed[trimmed.length - 1]!;
  if ('([{:;,=!?&|+-*%^~<>'.includes(last)) return true;
  return JS_REGEX_PRECEDING_WORD.test(trimmed);
}

/**
 * Single-pass language-aware lexical stripper preserving exact 1-to-1 line count.
 * When `blankStrings` is true, string and Python docstring interiors are replaced with spaces
 * so identifiers appearing only inside strings/docstrings never count as executable code.
 */
function lexStrip(lines: readonly string[], filePath: string | undefined, blankStrings: boolean): string {
  const lang = filePath !== undefined ? detectLanguage(filePath) : 'plain';
  const grammar = lang !== 'plain' ? LANGUAGE_GRAMMARS[lang] : undefined;
  const lineComment = grammar !== undefined ? grammar.lineComment : null;
  const blockComment = grammar !== undefined ? grammar.blockComment : true;
  const unknownOrOmitted = filePath === undefined || lang === 'plain';
  const allowSlashSlash = unknownOrOmitted ? true : lineComment === '//';
  const allowHash = unknownOrOmitted ? true : lineComment === '#';
  const allowDashDash = filePath !== undefined && lineComment === '--';
  const isJsLike = lang === 'js' || lang === 'ts';

  const src = lines.join('\n');
  let out = '';
  let i = 0;
  const n = src.length;
  let inQuote: string | null = null;
  let inTripleQuote: string | null = null;
  let inBlockComment = false;
  let inLineComment = false;

  while (i < n) {
    const ch = src[i]!;
    const next = src[i + 1];

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        out += '  ';
        i += 2;
      } else {
        if (ch === '\n') out += '\n';
        i += 1;
      }
      continue;
    }

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        out += '\n';
      }
      i += 1;
      continue;
    }

    if (inTripleQuote !== null) {
      if (src.slice(i, i + 3) === inTripleQuote) {
        out += blankStrings ? '   ' : inTripleQuote;
        inTripleQuote = null;
        i += 3;
        continue;
      }
      if (ch === '\\' && next !== undefined) {
        out += blankStrings ? (next === '\n' ? ' \n' : '  ') : ch + next;
        i += 2;
        continue;
      }
      out += blankStrings ? (ch === '\n' ? '\n' : ' ') : ch;
      i += 1;
      continue;
    }

    if (inQuote !== null) {
      const rawBacktick = lang === 'go' && inQuote === '`';
      if (!rawBacktick && ch === '\\' && next !== undefined) {
        out += blankStrings ? (next === '\n' ? ' \n' : '  ') : ch + next;
        i += 2;
        continue;
      }
      if (ch === inQuote) {
        out += blankStrings ? ' ' : ch;
        inQuote = null;
        i += 1;
        continue;
      }
      out += blankStrings ? (ch === '\n' ? '\n' : ' ') : ch;
      i += 1;
      continue;
    }

    if ((lang === 'py' || unknownOrOmitted) && (src.startsWith('"""', i) || src.startsWith("'''", i))) {
      inTripleQuote = src.slice(i, i + 3);
      out += blankStrings ? '   ' : inTripleQuote;
      i += 3;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      if (lang === 'rs' && ch === "'" && next !== '\\' && src[i + 2] !== "'") {
        out += ch;
        i += 1;
        continue;
      }
      inQuote = ch;
      out += blankStrings ? ' ' : ch;
      i += 1;
      continue;
    }

    if (blockComment && ch === '/' && next === '*') {
      inBlockComment = true;
      i += 2;
      continue;
    }

    if (allowSlashSlash && ch === '/' && next === '/') {
      inLineComment = true;
      i += 2;
      continue;
    }

    if (isJsLike && ch === '/' && next !== undefined && next !== '/' && next !== '*' && next !== '\n' && canStartJsRegex(out)) {
      let j = i + 1;
      let inClass = false;
      let closed = false;
      while (j < n && src[j] !== '\n') {
        const rc = src[j]!;
        if (rc === '\\') {
          j += 2;
          continue;
        }
        if (rc === '[') inClass = true;
        else if (rc === ']') inClass = false;
        else if (rc === '/' && !inClass) {
          closed = true;
          j += 1;
          while (j < n && /[a-z]/iu.test(src[j]!)) j += 1;
          break;
        }
        j += 1;
      }
      if (closed) {
        out += blankStrings ? ' '.repeat(j - i) : src.slice(i, j);
        i = j;
        continue;
      }
    }

    if (allowDashDash && ch === '-' && next === '-') {
      inLineComment = true;
      i += 2;
      continue;
    }

    if (allowHash && ch === '#' && (!unknownOrOmitted || i === 0 || src[i - 1] === '\n' || /[\t ]/u.test(src[i - 1]!))) {
      inLineComment = true;
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }
  return out;
}

/** Strips single-line and multi-line comments while preserving exact 1-to-1 line count, string literals, and JS/TS `#privateFields`. */
export function stripLineComments(lines: readonly string[], filePath?: string): string {
  return lexStrip(lines, filePath, false);
}

/** Strips comments AND string/docstring interiors so only executable source tokens remain. */
function stripExecutableCode(lines: readonly string[], filePath?: string): string {
  return lexStrip(lines, filePath, true);
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function identifierInText(text: string, ident: string): boolean {
  const escaped = escapeRegExp(ident);
  const re = new RegExp(`(?<![A-Za-z0-9_#])${escaped}(?![A-Za-z0-9_])`, 'u');
  return re.test(text);
}

const CONTROL_FLOW_LEAD_RE =
  /^[ \t]*(?:\}[ \t]*)?(?:if|elif|else|while|for|switch|case|match|when|unless|except|catch|rescue|return|yield|await|throw|raise)\b/u;

/** True ONLY when `line` declares a function/method/getter/variable named `predicate` (never control-flow statements). */
function isHelperDeclarationLine(line: string, predicate: string): boolean {
  if (CONTROL_FLOW_LEAD_RE.test(line)) return false;
  const escaped = escapeRegExp(predicate);
  const keywordDeclRe = new RegExp(
    `(?:^[ \\t]*|[\\{;][ \\t]*)(?:(?:pub(?:\\([^)]*\\))?|export|default|async|static|private|public|protected|override|final|synchronized|virtual|readonly)\\s+)*(?:def|func(?:\\s*\\([^)]*\\))?|function|fn|get|set|const|let|var)\\s+${escaped}(?![A-Za-z0-9_])`,
    'u',
  );
  if (keywordDeclRe.test(line)) return true;

  const methodDeclRe = new RegExp(
    `^[ \\t]*(?:(?:public|private|protected|static|async|override|final|synchronized|virtual|readonly)\\s+)*(?:[A-Za-z_][A-Za-z0-9_<>\\[\\]?,.*&\\s]*\\s+)?${escaped}\\s*\\([^)]*\\)\\s*(?::[^{;]+)?\\{`,
    'u',
  );
  return methodDeclRe.test(line);
}

function stripDeclarationLines(code: string, predicate: string): string {
  return code
    .split('\n')
    .map((line) => (isHelperDeclarationLine(line, predicate) ? '' : line))
    .join('\n');
}

function hasHelperDeclaration(code: string, predicate: string): boolean {
  return code.split('\n').some((line) => isHelperDeclarationLine(line, predicate));
}

function sliceExecAndRaw(
  sources: Readonly<Record<string, PinnedSourceFile>>,
  anchor: SourceAnchor,
  execCache: Map<string, readonly string[]>,
): { readonly exec: string; readonly raw: string; readonly fileExecLines: readonly string[] } {
  const src = Object.hasOwn(sources, anchor.file) ? sources[anchor.file] : undefined;
  if (src === undefined) return { exec: '', raw: '', fileExecLines: [] };
  let execLines = execCache.get(anchor.file);
  if (execLines === undefined) {
    execLines = stripExecutableCode(src.lines, anchor.file).split('\n');
    execCache.set(anchor.file, execLines);
  }
  const exec = execLines.slice(anchor.lines[0] - 1, anchor.lines[1]).join('\n');
  const raw = src.lines.slice(anchor.lines[0] - 1, anchor.lines[1]).join('\n');
  return { exec, raw, fileExecLines: execLines };
}

const CONDITIONAL_LINE_START_RE =
  /^[ \t]*(?:\}[ \t]*)?(?:else[ \t]+)?(?:if|elif|unless|while)\b/u;

interface LocatedConditional {
  /** 1-based start line of the conditional statement. */
  readonly startLine: number;
  /** 1-based end line of the conditional header (where `{`, `:`, or body starts). */
  readonly headerEndLine: number;
  /** 0-based character index on `headerEndLine` immediately after the condition terminator (`{`, `:`, or closing `)`). */
  readonly bodyStartCol: number;
  /** Structural delimiter of the conditional body. */
  readonly bodyKind: 'brace' | 'indent' | 'braceless';
  /** True when the predicate is logically negated in the conditional expression. */
  readonly condNegated: boolean;
  /**
   * Which logical branch this condition proves about `predicate`:
   * - `'both'`: atomic condition `pred` / `!pred` proves both true (`if-body`) and false (`else-or-fallthrough`) branches
   * - `'true-only'`: top-level conjunction (`A && pred`) proves `pred` ONLY inside the true branch
   * - `'false-only'`: top-level disjunction (`A || pred`) proves `!pred` ONLY inside the false/else/fallthrough branch
   */
  readonly polarityScope: 'both' | 'true-only' | 'false-only';
  /** True when this conditional is an `elif` / `else if` (cannot establish unconditional fallthrough because earlier `if` branches may bypass it). */
  readonly isElif: boolean;
  /** True when this conditional is a `while` loop (where `break` exits the loop with the condition still true). */
  readonly isWhile: boolean;
}

function stripOuterBalancedParens(expr: string): string {
  let cur = expr.trim();
  while (cur.startsWith('(') && cur.endsWith(')')) {
    let depth = 0;
    let wrapsAll = true;
    for (let i = 0; i < cur.length; i++) {
      const ch = cur[i];
      if (ch === '(') depth += 1;
      else if (ch === ')') {
        depth -= 1;
        if (depth === 0 && i < cur.length - 1) {
          wrapsAll = false;
          break;
        }
      }
    }
    if (!wrapsAll || depth !== 0) break;
    cur = cur.slice(1, -1).trim();
  }
  return cur;
}

/** Splits `expr` by top-level (paren-depth 0) operator tokens (`&&`/`and` or `||`/`or`). */
function splitTopLevelLogical(expr: string, kind: 'and' | 'or'): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i]!;
    if (ch === '(' || ch === '[' || ch === '{') {
      depth += 1;
      continue;
    }
    if (ch === ')' || ch === ']' || ch === '}') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth !== 0) continue;
    if (kind === 'and') {
      if (expr.slice(i, i + 2) === '&&') {
        parts.push(expr.slice(start, i).trim());
        i += 1;
        start = i + 1;
      } else if (expr.slice(i, i + 3) === 'and' && (i === 0 || /\s|\)/u.test(expr[i - 1]!)) && (i + 3 === expr.length || /\s|\(/u.test(expr[i + 3]!))) {
        parts.push(expr.slice(start, i).trim());
        i += 2;
        start = i + 1;
      }
    } else {
      if (expr.slice(i, i + 2) === '||') {
        parts.push(expr.slice(start, i).trim());
        i += 1;
        start = i + 1;
      } else if (expr.slice(i, i + 2) === 'or' && (i === 0 || /\s|\)/u.test(expr[i - 1]!)) && (i + 2 === expr.length || /\s|\(/u.test(expr[i + 2]!))) {
        parts.push(expr.slice(start, i).trim());
        i += 1;
        start = i + 1;
      }
    }
  }
  parts.push(expr.slice(start).trim());
  return parts.filter((p) => p.length > 0);
}

/**
 * Conservatively analyzes a conditional expression to determine whether it proves `predicate`
 * with an exact polarity (`condNegated`) and branch scope (`both` | `true-only` | `false-only`).
 * Returns `null` when the condition's shape cannot prove the predicate claim (e.g. complex/mixed expressions).
 */
function analyzeConditionExpression(
  rawCond: string,
  predicate: string,
): { readonly condNegated: boolean; readonly polarityScope: 'both' | 'true-only' | 'false-only' } | null {
  const escaped = escapeRegExp(predicate);
  // Matches direct predicate reference, member access, optional call, or explicit equality to bool/null.
  const atomicPredRe = new RegExp(
    `^(?:[A-Za-z_][A-Za-z0-9_$]*\\.)*${escaped}(?:\\s*\\([^()]*\\))?(?:\\s*(===?|!==?|==|!=)\\s*(true|false|True|False|nil|null|0))?$`,
    'u',
  );

  const peelNegationsAndParens = (input: string): { readonly inner: string; readonly negated: boolean } => {
    let cur = stripOuterBalancedParens(input);
    let negated = false;
    for (;;) {
      if (cur.startsWith('!') && !cur.startsWith('!=')) {
        negated = !negated;
        cur = stripOuterBalancedParens(cur.slice(1));
        continue;
      }
      const notMatch = /^(?:not|unless)\b\s*([\s\S]+)$/u.exec(cur);
      if (notMatch !== null) {
        negated = !negated;
        cur = stripOuterBalancedParens(notMatch[1]!);
        continue;
      }
      break;
    }
    return { inner: cur, negated };
  };

  const matchAtomic = (expr: string): { readonly condNegated: boolean } | null => {
    const peeled = peelNegationsAndParens(expr);
    const m = atomicPredRe.exec(peeled.inner);
    if (m === null) return null;
    let neg = peeled.negated;
    const op = m[1];
    const rhs = m[2];
    if (op !== undefined && rhs !== undefined) {
      const rhsFalsy = rhs === 'false' || rhs === 'False' || rhs === 'nil' || rhs === 'null' || rhs === '0';
      const isNotEq = op === '!=' || op === '!==';
      if (rhsFalsy !== isNotEq) neg = !neg;
    }
    return { condNegated: neg };
  };

  const top = peelNegationsAndParens(rawCond);
  const direct = matchAtomic(top.inner);
  if (direct !== null) {
    return { condNegated: top.negated ? !direct.condNegated : direct.condNegated, polarityScope: 'both' };
  }

  // Only analyze un-negated top-level conjunctions (`A && pred`) or disjunctions (`A || pred`);
  // De Morgan over negated compounds or mixed `&&` + `||` stays conservative (`null` -> `unknown`).
  if (top.negated) return null;

  const orParts = splitTopLevelLogical(top.inner, 'or');
  const andParts = splitTopLevelLogical(top.inner, 'and');

  if (orParts.length > 1 && andParts.length === 1) {
    const matching = orParts.filter((p) => identifierInText(p, predicate));
    if (matching.length !== 1) return null;
    const atom = matchAtomic(matching[0]!);
    if (atom === null) return null;
    // In `A || pred`, false branch proves `!pred`; true branch is unproven because `A` alone may be true.
    return { condNegated: atom.condNegated, polarityScope: 'false-only' };
  }

  if (andParts.length > 1 && orParts.length === 1) {
    const matching = andParts.filter((p) => identifierInText(p, predicate));
    if (matching.length !== 1) return null;
    const atom = matchAtomic(matching[0]!);
    if (atom === null) return null;
    // In `A && pred`, true branch proves `pred`; false branch is unproven because `!A` alone may trigger it.
    return { condNegated: atom.condNegated, polarityScope: 'true-only' };
  }

  return null;
}

interface ScannedHeader {
  readonly condExpr: string;
  readonly headerEndLine: number;
  readonly bodyStartCol: number;
  readonly bodyKind: 'brace' | 'indent' | 'braceless';
  readonly isElif: boolean;
  readonly isWhile: boolean;
}

const LINE_CONTINUATION_TAIL_RE = /(?:&&|\|\||\\|,|\b(?:and|or|is|in|not))\s*$/u;
const POST_PAREN_OPERATOR_RE = /^(?:&&|\|\||===?|!==?|<=|>=|<|>|\^|\||&|\?|\+|-|\*|\/|%|\.|\[|\b(?:and|or|is|in|not)\b)/u;

/**
 * Unified bracket-aware conditional header scanner across C-style (`if (...) {`), Go/Rust (`if a && b ||\n c {`),
 * Python (`if ready and argv[1:] or force:`), Ruby (`if closed\n ... end`), and braceless (`if (ok) return;`).
 * Tracks `()`, `[]`, and `{}` nesting across up to 8 continuation lines so slice colons (`argv[1:]`),
 * walrus expressions (`(x := 1)`), multiline conditions, and post-`)` operators (`if (ready) is False:`)
 * are never truncated; returns `null` if no complete header terminator is found.
 */
function scanConditionalHeader(
  fileExecLines: readonly string[],
  startLine: number,
): ScannedHeader | null {
  const firstLine = fileExecLines[startLine - 1] ?? '';
  const lead = /^([ \t]*(?:\}[ \t]*)?)(else[ \t]+)?(if|elif|unless|while)\b/u.exec(firstLine);
  if (lead === null) return null;
  const kw = lead[3]!;
  const isElif = kw === 'elif' || Boolean(lead[2]);
  const isWhile = kw === 'while';
  const maxEndLine = Math.min(fileExecLines.length, startLine + 8);

  let paren = 0;
  let bracket = 0;
  let brace = 0;
  let startedWithParen = false;
  let sawFirstNonWs = false;
  let firstParenClose: { readonly line: number; readonly col: number; readonly inner: string } | null = null;
  let innerBuf = '';
  let condBuf = '';
  let sawTernaryQ = false;

  for (let ln = startLine; ln <= maxEndLine; ln++) {
    const line = fileExecLines[ln - 1] ?? '';
    const startCol = ln === startLine ? lead[0].length : 0;
    if (ln > startLine) {
      condBuf += ' ';
      if (startedWithParen && firstParenClose === null) innerBuf += ' ';
    }

    for (let i = startCol; i < line.length; i++) {
      const ch = line[i]!;
      const nextCh = line[i + 1] ?? '';
      if (!sawFirstNonWs) {
        if (/\s/u.test(ch)) continue;
        sawFirstNonWs = true;
        if (ch === '(') {
          startedWithParen = true;
          paren = 1;
          condBuf += ch;
          continue;
        }
      }

      if (paren === 0 && bracket === 0 && brace === 0) {
        // `{` outside brackets ends a C-style / Go / Rust conditional header (unless it begins a Python dict after `in`/`==`/etc.).
        if (ch === '{') {
          const expr = condBuf.trim();
          if (expr.length === 0) return null;
          return {
            condExpr: kw === 'unless' ? `not (${expr})` : expr,
            headerEndLine: ln,
            bodyStartCol: i,
            bodyKind: 'brace',
            isElif,
            isWhile,
          };
        }
        // `:` outside brackets (excluding Go `:=` and ternary `? ... :`) ends a Python conditional header.
        if (ch === ':' && nextCh !== '=' && !sawTernaryQ) {
          const expr = condBuf.trim();
          if (expr.length === 0) return null;
          return {
            condExpr: kw === 'unless' ? `not (${expr})` : expr,
            headerEndLine: ln,
            bodyStartCol: i + 1,
            bodyKind: 'indent',
            isElif,
            isWhile,
          };
        }
        if (ch === '?') sawTernaryQ = true;
      }

      if (ch === '(') paren += 1;
      else if (ch === ')') {
        paren -= 1;
        if (startedWithParen && firstParenClose === null && paren === 0) {
          firstParenClose = { line: ln, col: i + 1, inner: innerBuf.trim() };
          condBuf += ch;
          // Inspect remainder of this line immediately after the closing `)` of `if (...)`.
          const afterOnLine = line.slice(i + 1).trim();
          if (afterOnLine.startsWith('{')) {
            const braceCol = line.indexOf('{', i + 1);
            const expr = firstParenClose.inner;
            if (expr.length === 0) return null;
            return {
              condExpr: kw === 'unless' ? `not (${expr})` : expr,
              headerEndLine: ln,
              bodyStartCol: braceCol,
              bodyKind: 'brace',
              isElif,
              isWhile,
            };
          }
          if (afterOnLine.startsWith(':') && !afterOnLine.startsWith(':=')) {
            const colonCol = line.indexOf(':', i + 1);
            const expr = firstParenClose.inner;
            if (expr.length === 0) return null;
            return {
              condExpr: kw === 'unless' ? `not (${expr})` : expr,
              headerEndLine: ln,
              bodyStartCol: colonCol + 1,
              bodyKind: 'indent',
              isElif,
              isWhile,
            };
          }
          // If an operator follows `)` (e.g. `if (ready) or force:`, `if (ready) is False:`, `if (a) || b {`),
          // keep scanning to the real `{` or `:` terminator so nothing after `)` is truncated.
          if (afterOnLine.length > 0 && !POST_PAREN_OPERATOR_RE.test(afterOnLine)) {
            // Single-line braceless C-style conditional (`if (!ok) return;`).
            const expr = firstParenClose.inner;
            if (expr.length === 0) return null;
            return {
              condExpr: kw === 'unless' ? `not (${expr})` : expr,
              headerEndLine: ln,
              bodyStartCol: i + 1,
              bodyKind: 'braceless',
              isElif,
              isWhile,
            };
          }
          continue;
        }
        if (paren < 0) return null;
      } else if (ch === '[') {
        bracket += 1;
      } else if (ch === ']') {
        bracket -= 1;
        if (bracket < 0) return null;
      } else if (ch === '{') {
        brace += 1;
      } else if (ch === '}') {
        brace -= 1;
        if (brace < 0) return null;
      }

      if (startedWithParen && firstParenClose === null) innerBuf += ch;
      condBuf += ch;
    }

    // End of line: if all brackets are balanced and the line does NOT end with a continuation operator:
    if (paren === 0 && bracket === 0 && brace === 0 && sawFirstNonWs) {
      const nextLineTrim = (fileExecLines[ln] ?? '').trim();
      if (firstParenClose !== null && firstParenClose.line === ln && line.slice(firstParenClose.col).trim().length === 0) {
        // C-style `if (cond)\n{ ... }` or braceless `if (cond)\n  stmt;`
        if (nextLineTrim.startsWith('{')) {
          const nextLineRaw = fileExecLines[ln] ?? '';
          const braceCol = nextLineRaw.indexOf('{');
          const expr = firstParenClose.inner;
          if (expr.length === 0) return null;
          return {
            condExpr: kw === 'unless' ? `not (${expr})` : expr,
            headerEndLine: ln + 1,
            bodyStartCol: braceCol,
            bodyKind: 'brace',
            isElif,
            isWhile,
          };
        }
        if (!POST_PAREN_OPERATOR_RE.test(nextLineTrim)) {
          const expr = firstParenClose.inner;
          if (expr.length === 0) return null;
          return {
            condExpr: kw === 'unless' ? `not (${expr})` : expr,
            headerEndLine: ln,
            bodyStartCol: line.length,
            bodyKind: 'braceless',
            isElif,
            isWhile,
          };
        }
      }
      // Ruby-style bare header (`if closed` followed by indented body, no `{` or `:` and no trailing operator)
      if (
        !startedWithParen
        && !LINE_CONTINUATION_TAIL_RE.test(condBuf.trimEnd())
        && !nextLineTrim.startsWith('{')
        && !POST_PAREN_OPERATOR_RE.test(nextLineTrim)
      ) {
        const expr = condBuf.trim();
        if (expr.length === 0) return null;
        return {
          condExpr: kw === 'unless' ? `not (${expr})` : expr,
          headerEndLine: ln,
          bodyStartCol: line.length,
          bodyKind: 'indent',
          isElif,
          isWhile,
        };
      }
    }
  }
  return null;
}

/** Finds an `if`/`elif`/`else if`/`unless`/`while` conditional inside `[rangeStart, rangeEnd]` (1-based) whose complete header proves `predicate`. */
function locateConditionalForPredicate(
  fileExecLines: readonly string[],
  rangeStart: number,
  rangeEnd: number,
  predicate: string,
): LocatedConditional | null {
  for (let ln = rangeStart; ln <= rangeEnd; ln++) {
    const line = fileExecLines[ln - 1] ?? '';
    if (isHelperDeclarationLine(line, predicate)) continue;
    if (!CONDITIONAL_LINE_START_RE.test(line)) continue;

    const scanned = scanConditionalHeader(fileExecLines, ln);
    if (scanned === null || !identifierInText(scanned.condExpr, predicate)) continue;
    const analyzed = analyzeConditionExpression(scanned.condExpr, predicate);
    if (analyzed === null) continue;
    return {
      startLine: ln,
      headerEndLine: scanned.headerEndLine,
      bodyStartCol: scanned.bodyStartCol,
      bodyKind: scanned.bodyKind,
      condNegated: analyzed.condNegated,
      polarityScope: analyzed.polarityScope,
      isElif: scanned.isElif,
      isWhile: scanned.isWhile,
    };
  }
  return null;
}

/** Finds the last non-empty, non-closing-brace executable line in `[start, end]` (1-based). */
function lastExecutableLineInAnchor(fileExecLines: readonly string[], anchor: SourceAnchor): number | null {
  for (let ln = anchor.lines[1]; ln >= anchor.lines[0]; ln--) {
    const trimmed = (fileExecLines[ln - 1] ?? '').trim();
    if (trimmed.length > 0 && trimmed !== '}' && trimmed !== '});' && trimmed !== '};') {
      return ln;
    }
  }
  return null;
}

const TOP_LEVEL_EXIT_STMT_RE = /^(?:return|throw|raise|break|continue)\b/u;
const LOOP_FUNCTION_EXIT_STMT_RE = /^(?:return|throw|raise)\b/u;
const POSTFIX_CONDITIONAL_RE = /\b(?:if|unless|while|until)\b/u;
const BRACELESS_CTRL_HEADER_RE = /^(?:else\s+if|if|else|for|while|switch|try|catch|do)\b/u;
const SWITCH_CASE_LABEL_RE = /^(?:case\b|default\s*:)/u;

/** True only when `stmt` is an unconditional exit (rejecting Ruby/Perl postfix `return if cond` and `break`/`continue` in `while` loops). */
function isUnconditionalExitStatement(stmt: string, isWhile: boolean): boolean {
  const trimmed = stmt.trim();
  if (POSTFIX_CONDITIONAL_RE.test(trimmed)) return false;
  return isWhile ? LOOP_FUNCTION_EXIT_STMT_RE.test(trimmed) : TOP_LEVEL_EXIT_STMT_RE.test(trimmed);
}

/** Splits a flat statement sequence on top-level `;` (respecting `()`, `[]`, `{}`). */
function splitTopLevelSemicolons(text: string): string[] {
  const out: string[] = [];
  let p = 0;
  let b = 0;
  let c = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === '(') p += 1;
    else if (ch === ')') p = Math.max(0, p - 1);
    else if (ch === '[') b += 1;
    else if (ch === ']') b = Math.max(0, b - 1);
    else if (ch === '{') c += 1;
    else if (ch === '}') c = Math.max(0, c - 1);
    else if (ch === ';' && p === 0 && b === 0 && c === 0) {
      const seg = text.slice(start, i).trim();
      if (seg.length > 0) out.push(seg);
      start = i + 1;
    }
  }
  const tail = text.slice(start).trim();
  if (tail.length > 0) out.push(tail);
  return out;
}

/** Checks whether a brace-delimited block body contains a guaranteed top-level (depth-0) unconditional exit. */
function braceBodyHasTopLevelUnconditionalExit(bodyContent: string, isWhile: boolean): boolean {
  // Split into top-level statements separated by `;` or `\n` at brace/paren depth 0,
  // tracking braceless control headers (`if (other())\n return;`) so guarded exits are never treated as unconditional.
  const segments: string[] = [];
  let braceDepth = 0;
  let parenDepth = 0;
  let stmtStart = 0;
  for (let i = 0; i < bodyContent.length; i++) {
    const ch = bodyContent[i]!;
    if (ch === '{') braceDepth += 1;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === '(') parenDepth += 1;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (braceDepth === 0 && parenDepth === 0 && (ch === ';' || ch === '\n')) {
      const seg = bodyContent.slice(stmtStart, i).trim();
      if (seg.length > 0) segments.push(seg);
      stmtStart = i + 1;
    }
  }
  if (braceDepth === 0 && parenDepth === 0) {
    const tail = bodyContent.slice(stmtStart).trim();
    if (tail.length > 0) segments.push(tail);
  }

  let nextStatementIsGuarded = false;
  for (const seg of segments) {
    if (nextStatementIsGuarded) {
      nextStatementIsGuarded = false;
      // Another chained braceless control header (e.g. `if (a)\n if (b)\n return;`) keeps guarding the next statement.
      if (BRACELESS_CTRL_HEADER_RE.test(seg) && !seg.includes('{') && !seg.includes('}')) {
        nextStatementIsGuarded = true;
      }
      continue;
    }
    if (BRACELESS_CTRL_HEADER_RE.test(seg)) {
      // A control header without a `{ ... }` block guards the immediately following statement.
      if (!seg.includes('{') && !seg.includes('}')) {
        nextStatementIsGuarded = true;
      }
      continue;
    }
    if (isUnconditionalExitStatement(seg, isWhile)) {
      return true;
    }
  }
  return false;
}

/**
 * Unified statement-boundary classifier for how `cond` controls the FINAL executable statement on `targetLine`.
 * Returns `'enclosed'` (inside true/cond branch), `'else-or-fallthrough'` (in `else` branch or after an
 * unconditional top-level early exit within the SAME enclosing scope and not from `elif`/`else if`), or `'not-enclosed'`.
 */
function classifyTargetUnderConditional(
  cond: LocatedConditional,
  targetLine: number,
  fileExecLines: readonly string[],
): 'enclosed' | 'else-or-fallthrough' | 'not-enclosed' {
  if (targetLine < cond.startLine) return 'not-enclosed';
  if (targetLine - cond.headerEndLine > 25) return 'not-enclosed';

  // ── 1. Unified brace-delimited walk (handles single-line AND multiline blocks identically) ──
  if (cond.bodyKind === 'brace') {
    if (targetLine < cond.headerEndLine) return 'not-enclosed';
    type BraceWalkState = 'before-open' | 'in-if' | 'after-if' | 'in-else' | 'done';
    const walk: {
      state: BraceWalkState;
      depth: number;
      outerDepth: number;
      sawElse: boolean;
      ifBodyContent: string;
      /** Walk state when the last executable token on `targetLine` was encountered. */
      lastTargetTokenState: BraceWalkState | null;
      lastTargetOuterDepth: number;
    } = {
      state: 'before-open',
      depth: 0,
      outerDepth: 0,
      sawElse: false,
      ifBodyContent: '',
      lastTargetTokenState: null,
      lastTargetOuterDepth: 0,
    };

    for (let ln = cond.headerEndLine; ln <= targetLine; ln++) {
      const line = fileExecLines[ln - 1] ?? '';
      const trimmed = line.trim();
      // Reject sibling `case`/`default` labels once we exited the `if` block at outerDepth 0.
      if (
        ln > cond.headerEndLine
        && (walk.state === 'after-if' || walk.state === 'done')
        && walk.outerDepth === 0
        && SWITCH_CASE_LABEL_RE.test(trimmed)
      ) {
        return 'not-enclosed';
      }

      let i = ln === cond.headerEndLine ? cond.bodyStartCol : 0;
      while (i < line.length) {
        const ch = line[i]!;
        if (walk.state === 'before-open') {
          if (ch === '{') {
            walk.depth = 1;
            walk.state = 'in-if';
          }
          i += 1;
        } else if (walk.state === 'in-if') {
          if (ch === '{') {
            walk.depth += 1;
            walk.ifBodyContent += ch;
          } else if (ch === '}') {
            walk.depth -= 1;
            if (walk.depth === 0) {
              walk.state = 'after-if';
            } else {
              walk.ifBodyContent += ch;
            }
          } else {
            walk.ifBodyContent += ch;
            if (ln === targetLine && !/[\s;]/u.test(ch)) {
              walk.lastTargetTokenState = 'in-if';
              walk.lastTargetOuterDepth = walk.outerDepth;
            }
          }
          i += 1;
        } else if (walk.state === 'after-if') {
          const rest = line.slice(i);
          const elseMatch = /^\s*else\b/u.exec(rest);
          if (elseMatch !== null) {
            walk.sawElse = true;
            const afterElse = rest.slice(elseMatch[0].length);
            if (/^\s*if\b/u.test(afterElse)) {
              walk.state = 'done';
              i += elseMatch[0].length;
              continue;
            }
            const openBrace = afterElse.indexOf('{');
            if (openBrace !== -1) {
              walk.depth = 1;
              walk.state = 'in-else';
              i += elseMatch[0].length + openBrace + 1;
              continue;
            }
            // Braceless `else stmt` on the same line: record if on targetLine, otherwise wait for next line's `{`.
            const trailingElseStmt = afterElse.trim();
            if (trailingElseStmt.length > 0) {
              if (ln === targetLine) {
                const stmts = splitTopLevelSemicolons(trailingElseStmt);
                if (stmts.length === 1) {
                  walk.lastTargetTokenState = 'in-else';
                  walk.lastTargetOuterDepth = walk.outerDepth;
                } else {
                  walk.lastTargetTokenState = 'done';
                  walk.lastTargetOuterDepth = walk.outerDepth;
                }
              }
              walk.state = 'done';
            }
            i = line.length;
            continue;
          }
          if (/\S/u.test(ch)) {
            if (ch === '{') {
              const prevNonEmpty = fileExecLines
                .slice(cond.startLine - 1, ln - 1)
                .reverse()
                .find((l) => l.trim().length > 0) ?? '';
              if (/\belse\s*$/u.test(prevNonEmpty.trim())) {
                walk.sawElse = true;
                walk.depth = 1;
                walk.state = 'in-else';
                i += 1;
                continue;
              }
            }
            walk.state = 'done';
            // Re-examine `ch` in `'done'` state so outer braces and target tokens are tracked.
            continue;
          }
          i += 1;
        } else if (walk.state === 'in-else') {
          if (ch === '{') walk.depth += 1;
          else if (ch === '}') {
            walk.depth -= 1;
            if (walk.depth === 0) walk.state = 'done';
          } else if (ln === targetLine && !/[\s;]/u.test(ch)) {
            walk.lastTargetTokenState = 'in-else';
            walk.lastTargetOuterDepth = walk.outerDepth;
          }
          i += 1;
        } else {
          // walk.state === 'done': track outer scope braces so leaving the enclosing function fails closed.
          if (ch === '{') {
            walk.outerDepth += 1;
          } else if (ch === '}') {
            walk.outerDepth -= 1;
            if (walk.outerDepth < 0) return 'not-enclosed';
          } else if (ln === targetLine && !/[\s;]/u.test(ch)) {
            walk.lastTargetTokenState = 'done';
            walk.lastTargetOuterDepth = walk.outerDepth;
          }
          i += 1;
        }
      }
      if (walk.state === 'in-if') walk.ifBodyContent += '\n';
    }

    if (walk.lastTargetTokenState === 'in-if') return 'enclosed';
    if (walk.lastTargetTokenState === 'in-else') return 'else-or-fallthrough';
    if (
      walk.lastTargetTokenState === 'done'
      && !walk.sawElse
      && walk.lastTargetOuterDepth === 0
      && !cond.isElif
      && braceBodyHasTopLevelUnconditionalExit(walk.ifBodyContent, cond.isWhile)
    ) {
      return 'else-or-fallthrough';
    }
    return 'not-enclosed';
  }

  // ── 2. Braceless C-style conditional (`if (cond) stmt;` or `if (cond)\n  stmt;`) ──
  const condLine = fileExecLines[cond.startLine - 1] ?? '';
  const condIndent = /^[ \t]*/u.exec(condLine)?.[0].length ?? 0;
  const targetText = fileExecLines[targetLine - 1] ?? '';
  const targetIndent = /^[ \t]*/u.exec(targetText)?.[0].length ?? 0;

  if (cond.bodyKind === 'braceless') {
    const headerLine = fileExecLines[cond.headerEndLine - 1] ?? '';
    const sameLineTail = headerLine.slice(cond.bodyStartCol).trim();
    if (targetLine === cond.headerEndLine) {
      const stmts = splitTopLevelSemicolons(sameLineTail);
      if (stmts.length === 1) return 'enclosed';
      if (stmts.length >= 2 && !cond.isElif && isUnconditionalExitStatement(stmts[0]!, cond.isWhile)) {
        return 'else-or-fallthrough';
      }
      return 'not-enclosed';
    }

    // Target is on a subsequent line: verify scope continuity and whether the guarded single statement unconditionally exits.
    if (targetIndent < condIndent) return 'not-enclosed';
    let firstBodyLine = cond.headerEndLine;
    let guardedStmt = sameLineTail;
    if (guardedStmt.length === 0) {
      for (let ln = cond.headerEndLine + 1; ln <= targetLine; ln++) {
        const t = (fileExecLines[ln - 1] ?? '').trim();
        if (t.length === 0) continue;
        firstBodyLine = ln;
        guardedStmt = t;
        break;
      }
      if (firstBodyLine === targetLine) {
        const stmts = splitTopLevelSemicolons(guardedStmt);
        if (stmts.length === 1) return 'enclosed';
        return stmts.length >= 2 && !cond.isElif && isUnconditionalExitStatement(stmts[0]!, cond.isWhile)
          ? 'else-or-fallthrough'
          : 'not-enclosed';
      }
    }

    const firstStmts = splitTopLevelSemicolons(guardedStmt);
    const hasEarlyExit =
      firstStmts.length === 1 && !cond.isElif && isUnconditionalExitStatement(firstStmts[0]!, cond.isWhile);
    if (!hasEarlyExit || targetIndent !== condIndent) return 'not-enclosed';
    for (let ln = firstBodyLine + 1; ln < targetLine; ln++) {
      const l = fileExecLines[ln - 1] ?? '';
      const t = l.trim();
      if (t.length === 0) continue;
      const ind = /^[ \t]*/u.exec(l)?.[0].length ?? 0;
      if (ind < condIndent || t.startsWith('}') || /^else\b/u.test(t) || SWITCH_CASE_LABEL_RE.test(t)) {
        return 'not-enclosed';
      }
    }
    if (targetText.trim().startsWith('}') || /^else\b/u.test(targetText.trim()) || SWITCH_CASE_LABEL_RE.test(targetText.trim())) {
      return 'not-enclosed';
    }
    return 'else-or-fallthrough';
  }

  // ── 3. Indent-delimited conditional (Python / Ruby) ──
  if (targetLine === cond.headerEndLine) {
    const headerLine = fileExecLines[cond.headerEndLine - 1] ?? '';
    const inlineBody = headerLine.slice(cond.bodyStartCol).trim();
    if (inlineBody.length === 0) return 'not-enclosed';
    const stmts = splitTopLevelSemicolons(inlineBody);
    return stmts.length === 1 ? 'enclosed' : 'not-enclosed';
  }
  if (targetIndent < condIndent) return 'not-enclosed';

  let everExitedIf = false;
  let inElse = false;
  let sawElse = false;
  let bodyIndent: number | null = null;
  let firstBranchHasTopLevelExit = false;

  for (let ln = cond.headerEndLine + 1; ln < targetLine; ln++) {
    const line = fileExecLines[ln - 1] ?? '';
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    const ind = /^[ \t]*/u.exec(line)?.[0].length ?? 0;
    // Dedenting strictly below `condIndent` leaves the enclosing function/block (cross-function guard).
    if (ind < condIndent) return 'not-enclosed';
    if (ind === condIndent) {
      if (!everExitedIf && /^else(?:\s*:)?\s*$/u.test(trimmed)) {
        // Attach `else` ONLY when it directly follows this `if` (never reopen an already-exited branch on an unrelated `else`).
        sawElse = true;
        inElse = true;
      } else {
        if (!everExitedIf && /^(?:elif|elsif)\b/u.test(trimmed)) sawElse = true;
        everExitedIf = true;
        inElse = false;
        if (SWITCH_CASE_LABEL_RE.test(trimmed) || /^when\b/u.test(trimmed)) return 'not-enclosed';
      }
    } else if (!inElse && !everExitedIf) {
      if (bodyIndent === null) bodyIndent = ind;
      // Only an unconditional top-level statement directly at `bodyIndent` (excluding Ruby postfix `return if cond`) proves early exit.
      if (ind === bodyIndent && isUnconditionalExitStatement(trimmed, cond.isWhile)) {
        firstBranchHasTopLevelExit = true;
      }
    }
  }

  if (!everExitedIf && targetIndent > condIndent) {
    return inElse ? 'else-or-fallthrough' : 'enclosed';
  }
  if (
    targetIndent === condIndent
    && !sawElse
    && !cond.isElif
    && firstBranchHasTopLevelExit
    && !/^(?:else|elif|elsif|end)\b/u.test(targetText.trim())
    && !SWITCH_CASE_LABEL_RE.test(targetText.trim())
  ) {
    return 'else-or-fallthrough';
  }
  return 'not-enclosed';
}

/** Checks whether a single claim segment attributes dispatch/admission gating to `helper`. */
function segmentClaimsHelperGates(segment: string, helper: string): boolean {
  if (!identifierInText(segment, helper)) return false;
  const escaped = escapeRegExp(helper);
  const disclaimerRe = new RegExp(
    `(?:not|never|rather than|instead of|ignores?|does not (?:call|check|consult|inspect|use)|doesn't (?:call|check|consult|inspect|use)|separate from|distinct from)[^.;]{0,48}${escaped}|${escaped}[^.;]{0,48}(?:does not|doesn't|never|is not|isn't)[^.;]{0,36}(?:gate|block|prevent|control|decide|called)`,
    'iu',
  );
  if (disclaimerRe.test(segment)) return false;

  const activeGateVerb = '(?:blocks?|gates?|prevents?|stops?|refuses?|decides?|controls?|halts?)';
  const pauseDispatchVerb = 'pauses?\\s+(?:new\\s+)?(?:starts?|dispatch|execution|admission|work|jobs?|tasks?)';
  const passiveGateVerb = '(?:blocks?|blocked|gates?|gated|prevents?|prevented|stops?|stopped|refuses?|refused|decides?|decided|controls?|controlled|halts?|halted|deferred|rejected|skipped)';

  const subjectClaims = new RegExp(
    `(?<![A-Za-z0-9_#])${escaped}(?![A-Za-z0-9_])(?:\\s*\\(\\s*\\))?\\s+(?:is\\s+what\\s+)?(?:${activeGateVerb}|${pauseDispatchVerb})`,
    'iu',
  );
  const passiveClaims = new RegExp(
    `${passiveGateVerb}["'\\s]+(?:new\\s+|starting\\s+|execution|dispatch|work|items?|tasks?|admission)?[^.;,]{0,28}\\b(?:by|via|on|when|because|since)\\b[^.;,]{0,20}(?<![A-Za-z0-9_#])${escaped}(?![A-Za-z0-9_])`,
    'iu',
  );
  return subjectClaims.test(segment) || passiveClaims.test(segment);
}

function checkPredicateTrace(
  path: string,
  trace: PredicateTrace,
  claimSegments: readonly string[],
  sources: Readonly<Record<string, PinnedSourceFile>>,
  execCache: Map<string, readonly string[]>,
  defects: BranchDefect[],
): 'verified' | 'unknown' | 'failed' {
  const { exec: guardExec, raw: guardRaw, fileExecLines: guardFileLines } = sliceExecAndRaw(sources, trace.guardAnchor, execCache);
  const { exec: actionExec, raw: actionRaw, fileExecLines: actionFileLines } = sliceExecAndRaw(sources, trace.actionAnchor, execCache);

  // 1. Predicate must appear in executable code at guardAnchor (not solely in comments, docstrings, or string literals).
  if (!identifierInText(guardExec, trace.predicate)) {
    if (identifierInText(guardRaw, trace.predicate) || identifierInText(actionRaw, trace.predicate)) {
      defects.push({
        code: 'comment-gate-conflation',
        path: `${path}.predicate`,
        message: `Predicate ${JSON.stringify(trace.predicate)} appears only in comments, docstrings, or string literals at ${trace.guardAnchor.file}:${trace.guardAnchor.lines[0]}-${trace.guardAnchor.lines[1]}, not in executable code`,
      });
    } else {
      defects.push({
        code: 'predicate-missing-at-guard',
        path: `${path}.guardAnchor`,
        message: `Predicate ${JSON.stringify(trace.predicate)} not found in executable code at ${trace.guardAnchor.file}:${trace.guardAnchor.lines[0]}-${trace.guardAnchor.lines[1]}`,
      });
    }
    return 'failed';
  }

  // 2. Non-gating helper attribution check across each independent claim segment.
  const actionNonDeclHelper =
    trace.nonGatingHelper !== undefined && trace.nonGatingHelper.length > 0
      ? stripDeclarationLines(actionExec, trace.nonGatingHelper)
      : '';
  if (
    trace.nonGatingHelper !== undefined
    && trace.nonGatingHelper.length > 0
    && !identifierInText(actionNonDeclHelper, trace.nonGatingHelper)
    && claimSegments.some((seg) => segmentClaimsHelperGates(seg, trace.nonGatingHelper!))
  ) {
    defects.push({
      code: 'comment-gate-conflation',
      path,
      message: `Claim attributes gating to non-gating helper ${JSON.stringify(trace.nonGatingHelper)}, which is not invoked in executable code at ${trace.actionAnchor.file}:${trace.actionAnchor.lines[0]}-${trace.actionAnchor.lines[1]}`,
    });
    return 'failed';
  }

  // 3. Uncalled helper check (even when guardAnchor === actionAnchor!).
  const guardDeclaresHelper = hasHelperDeclaration(guardExec, trace.predicate);
  const actionNonDecl = stripDeclarationLines(actionExec, trace.predicate);
  if (guardDeclaresHelper && !identifierInText(actionNonDecl, trace.predicate)) {
    defects.push({
      code: 'comment-gate-conflation',
      path: `${path}.actionAnchor`,
      message: `Helper ${JSON.stringify(trace.predicate)} declared at ${trace.guardAnchor.file}:${trace.guardAnchor.lines[0]}-${trace.guardAnchor.lines[1]} is never invoked in executable code at ${trace.actionAnchor.file}:${trace.actionAnchor.lines[0]}-${trace.actionAnchor.lines[1]}`,
    });
    return 'failed';
  }

  // 4. Locate an actual conditional testing `predicate` (in actionAnchor when guardAnchor is a helper definition,
  //    or in guardAnchor/actionAnchor when guardAnchor is an inline conditional) and verify lexical enclosure + polarity.
  const targetLine = lastExecutableLineInAnchor(actionFileLines, trace.actionAnchor);
  if (targetLine === null) return 'unknown';

  const cond = guardDeclaresHelper
    ? locateConditionalForPredicate(actionFileLines, trace.actionAnchor.lines[0], trace.actionAnchor.lines[1], trace.predicate)
    : trace.guardAnchor.file === trace.actionAnchor.file
      ? locateConditionalForPredicate(guardFileLines, trace.guardAnchor.lines[0], trace.guardAnchor.lines[1], trace.predicate)
        ?? locateConditionalForPredicate(actionFileLines, trace.actionAnchor.lines[0], trace.actionAnchor.lines[1], trace.predicate)
      : locateConditionalForPredicate(actionFileLines, trace.actionAnchor.lines[0], trace.actionAnchor.lines[1], trace.predicate);

  if (cond === null) {
    // Predicate appeared outside a conditional statement (e.g. `log(ready)`): control cannot be established statically.
    return 'unknown';
  }

  const enclosure = classifyTargetUnderConditional(cond, targetLine, actionFileLines);
  if (enclosure === 'not-enclosed') {
    return 'unknown';
  }

  // 5. Exact polarity truth table (missing `negated` means `false`, matching the Reader's `Gate: pred` display):
  //    - Check polarityScope: conjunction (`&&`) proves only the true (`enclosed`) branch; disjunction (`||`) proves only `else-or-fallthrough`.
  //    - Inside the conditional body (`enclosed`): effectiveNegated = cond.condNegated.
  //    - In `else` or fallthrough after top-level early exit (`else-or-fallthrough`): effectiveNegated = !cond.condNegated.
  if (cond.polarityScope === 'true-only' && enclosure !== 'enclosed') {
    return 'unknown';
  }
  if (cond.polarityScope === 'false-only' && enclosure !== 'else-or-fallthrough') {
    return 'unknown';
  }
  const declaredNegated = trace.negated === true;
  const effectiveNegated = enclosure === 'else-or-fallthrough' ? !cond.condNegated : cond.condNegated;
  if (declaredNegated !== effectiveNegated) {
    return 'unknown';
  }

  return 'verified';
}

function canonicalScenarioFingerprint(sc: NonNullable<PolarisFolioEditionInput['scenes'][number]['scenarios']>[number]): string {
  const nodes = [...new Set(sc.activeNodes ?? [])].sort();
  const edges = [...new Set(sc.activeEdges ?? [])].sort();
  const stateEntries = Object.entries(sc.state)
    .map(([k, v]) => [k.trim(), v.trim()] as const)
    .sort((a, b) => a[0].localeCompare(b[0]));
  return JSON.stringify({
    file: sc.anchor.file,
    lines: sc.anchor.lines,
    nodes,
    edges,
    state: stateEntries,
  });
}

/** Verifies branch claims, predicate traces, comment-vs-gate integrity, and VIS-2 unknown preservation. */
export function verifyBranches(
  edition: PolarisFolioEditionInput,
  sources: Readonly<Record<string, PinnedSourceFile>>,
): BranchVerificationReport {
  const defects: BranchDefect[] = [];
  const execCache = new Map<string, readonly string[]>();
  let tracesChecked = 0;
  let tracesVerified = 0;
  let tracesUnknown = 0;
  let scenariosChecked = 0;
  let scenariosTraced = 0;
  let checksTotal = 0;
  let checksTraced = 0;
  let checksVerified = 0;
  let unknownCount = (edition.unknowns ?? []).length;

  edition.scenes.forEach((scene, si) => {
    if (typeof scene.unknown === 'string' && scene.unknown.trim().length > 0) {
      unknownCount += 1;
    }

    const scenarios = scene.scenarios ?? [];
    scenariosChecked += scenarios.length;

    if (scenarios.length >= 2) {
      const seen = new Map<string, string>();
      const duplicates: string[] = [];
      for (const sc of scenarios) {
        const fp = canonicalScenarioFingerprint(sc);
        const firstId = seen.get(fp);
        if (firstId !== undefined) {
          duplicates.push(`${firstId} == ${sc.id}`);
        } else {
          seen.set(fp, sc.id);
        }
      }
      if (duplicates.length > 0) {
        defects.push({
          code: 'indistinguishable-scenarios',
          path: `$.scenes[${si}].scenarios`,
          message: `Duplicate indistinguishable scenario pair(s) in scene ${JSON.stringify(scene.key)} sharing identical anchor, highlights, and state: ${duplicates.join(', ')}`,
        });
      }
    }

    scenarios.forEach((sc, k) => {
      if (sc.predicateTrace !== undefined) {
        scenariosTraced += 1;
        tracesChecked += 1;
        const outcome = checkPredicateTrace(
          `$.scenes[${si}].scenarios[${k}].predicateTrace`,
          sc.predicateTrace,
          [sc.label, sc.note],
          sources,
          execCache,
          defects,
        );
        if (outcome === 'verified') tracesVerified += 1;
        else if (outcome === 'unknown') tracesUnknown += 1;
      }
    });
  });

  (edition.checks ?? []).forEach((chk, ci) => {
    checksTotal += 1;
    if (chk.predicateTrace !== undefined) {
      checksTraced += 1;
      tracesChecked += 1;
      const winning = chk.choices.find((c) => c.correct === true)?.label ?? '';
      const outcome = checkPredicateTrace(
        `$.checks[${ci}].predicateTrace`,
        chk.predicateTrace,
        [winning, chk.explanation],
        sources,
        execCache,
        defects,
      );
      if (outcome === 'verified') {
        tracesVerified += 1;
        checksVerified += 1;
      } else if (outcome === 'unknown') {
        tracesUnknown += 1;
      }
    }
  });

  if (defects.length > 0) {
    return {
      status: 'fail',
      tracesChecked,
      tracesVerified,
      tracesUnknown,
      scenariosChecked,
      scenariosTraced,
      checksTotal,
      checksTraced,
      checksVerified,
      unknownCount,
      defects,
    };
  }

  // VIS-2: pass ONLY when every declared scenario and self-check has a verified trace and 0 traces are unknown.
  const fullCoverage =
    tracesVerified > 0
    && tracesUnknown === 0
    && scenariosTraced === scenariosChecked
    && checksTraced === checksTotal;
  const status: 'pass' | 'unknown' = fullCoverage ? 'pass' : 'unknown';

  return {
    status,
    tracesChecked,
    tracesVerified,
    tracesUnknown,
    scenariosChecked,
    scenariosTraced,
    checksTotal,
    checksTraced,
    checksVerified,
    unknownCount,
    defects,
  };
}

// ── Built-in Synthetic Two-Decision Fixture (syzygy-3c97) ────────────────

export interface SyntheticTwoDecisionFixture {
  readonly sources: Readonly<Record<string, PinnedSourceFile>>;
  readonly trueEdition: PolarisFolioEditionInput;
  readonly falseCommentTrapEdition: PolarisFolioEditionInput;
  readonly unknownEdition: PolarisFolioEditionInput;
}

export function buildSyntheticTwoDecisionFixture(): SyntheticTwoDecisionFixture {
  const sourceText = [
    'class WindowedDispatcher:',
    '    def __init__(self, cap: int, concurrency: int):',
    '        self.cap = cap',
    '        self.concurrency = concurrency',
    '        self.running = 0',
    '        self.started_in_window = 0',
    '        self.window_timer_paused = False',
    '',
    '    def is_window_paused(self) -> bool:',
    '        # Helper for the background timer loop only.',
    '        return self.window_timer_paused',
    '',
    '    def can_admit_slot(self) -> bool:',
    '        return self.running < self.concurrency and self.started_in_window < self.cap',
    '',
    '    def try_start(self, job_id: str) -> str:',
    '        # NOTE: pauses new starts when is_window_paused() is set (stale comment!)',
    '        if not self.can_admit_slot():',
    '            return "deferred"',
    '        self.running += 1',
    '        self.started_in_window += 1',
    '        return f"running:{job_id}"',
  ].join('\n');

  const lines = sourceText.split('\n');
  const sources: Record<string, PinnedSourceFile> = {
    'dispatch_gate.py': {
      sha256: sha256(sourceText),
      lineCount: lines.length,
      lines,
      redactedLines: [],
    },
  };

  const baseSubject = {
    name: 'synthetic/dispatch-gate',
    shortName: 'dispatch-gate',
    tagline: 'Two-decision synthetic fixture separating a stale comment from the real admission gate.',
    commit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    tag: 'fixture-v1',
    language: 'py',
    scope: 'dispatch_gate.py (22 lines)',
    facts: [
      { label: 'Timer helper', value: 'is_window_paused()', ref: 'dispatch_gate.py:9-11' },
      { label: 'Actual gate', value: 'can_admit_slot()', ref: 'dispatch_gate.py:13-14' },
    ],
  } as const;

  const basePrelude = {
    example: {
      caption: 'Starting a job through WindowedDispatcher',
      code: 'd = WindowedDispatcher(cap=2, concurrency=2)\nd.window_timer_paused = True\nresult = d.try_start("job-1")',
      ref: 'dispatch_gate.py:16-22',
    },
    beats: [
      {
        tab: 'Two checks',
        title: 'Comment mentions one helper; code calls another',
        text: 'Line 17 claims is_window_paused() pauses starts, while line 18 actually gates on can_admit_slot().',
        diagram: {
          kind: 'flow' as const,
          caption: 'Admission path in try_start()',
          nodes: [
            { id: 'entry', label: 'try_start()', sub: 'L16' },
            { id: 'gate', label: 'can_admit_slot()', sub: 'L13-14 & L18' },
            { id: 'run', label: 'running:job', sub: 'L20-22', tone: 'ok' as const },
            { id: 'def', label: 'deferred', sub: 'L19', tone: 'warn' as const },
          ],
          edges: [
            { id: 'e1', from: 'entry', to: 'gate', label: 'check' },
            { id: 'e2', from: 'gate', to: 'run', label: 'True' },
            { id: 'e3', from: 'gate', to: 'def', label: 'False', dashed: true },
          ],
        },
        activeNodes: ['entry', 'gate'],
        activeEdges: ['e1'],
      },
    ],
  };

  const trueEdition: PolarisFolioEditionInput = {
    version: FOLIO_EDITION_VERSION,
    subject: baseSubject,
    prelude: basePrelude,
    groups: [
      { id: 'intro', label: 'Intro', start: 0 },
      { id: 'gate', label: 'Gate', start: 1 },
    ],
    scenes: [
      {
        key: 'admission',
        group: 'gate',
        label: 'Admission gate',
        takeaway: 'can_admit_slot() controls try_start(); is_window_paused() is never called.',
        location: 'Gate · 1 of 1',
        title: 'Only can_admit_slot() gates try_start()',
        anchor: { file: 'dispatch_gate.py', lines: [16, 22], quote: 'if not self.can_admit_slot():' },
        prose: [
          'Despite the stale comment on line 17, `try_start` checks only `can_admit_slot` on line 18.',
          'Setting `window_timer_paused = True` does not block dispatch while capacity and window quota remain.',
        ],
        diagram: basePrelude.beats[0]!.diagram,
        scenarios: [
          {
            id: 'admit-even-when-timer-paused',
            label: 'Timer paused, slot open',
            anchor: { file: 'dispatch_gate.py', lines: [20, 22] },
            activeNodes: ['entry', 'gate', 'run'],
            activeEdges: ['e1', 'e2'],
            state: { window_timer_paused: 'True', can_admit_slot: 'True', outcome: '"running:job-1"' },
            note: 'can_admit_slot() checks capacity and returns True; is_window_paused is for the timer only.',
            predicateTrace: {
              predicate: 'can_admit_slot',
              guardAnchor: { file: 'dispatch_gate.py', lines: [13, 14] },
              actionAnchor: { file: 'dispatch_gate.py', lines: [18, 22] },
              nonGatingHelper: 'is_window_paused',
            },
          },
          {
            id: 'deferred-at-cap',
            label: 'Window cap exhausted',
            anchor: { file: 'dispatch_gate.py', lines: [18, 19] },
            activeNodes: ['entry', 'gate', 'def'],
            activeEdges: ['e1', 'e3'],
            state: { started_in_window: '2 == cap', can_admit_slot: 'False', outcome: '"deferred"' },
            note: 'can_admit_slot() returns False so line 19 returns deferred.',
            predicateTrace: {
              predicate: 'can_admit_slot',
              negated: true,
              guardAnchor: { file: 'dispatch_gate.py', lines: [13, 14] },
              actionAnchor: { file: 'dispatch_gate.py', lines: [18, 19] },
              nonGatingHelper: 'is_window_paused',
            },
          },
        ],
      },
    ],
    checks: [
      {
        id: 'chk-gate',
        prompt: 'window_timer_paused is True, running is 0, started_in_window is 0, cap is 2. What returns?',
        choices: [
          { id: 'a', label: '"deferred" because is_window_paused() is True' },
          { id: 'b', label: '"running:job-1" because try_start() checks can_admit_slot() only', correct: true },
        ],
        explanation: 'Line 18 checks can_admit_slot(); is_window_paused is never called by try_start().',
        anchor: { file: 'dispatch_gate.py', lines: [18, 22] },
        scene: 'admission',
        predicateTrace: {
          predicate: 'can_admit_slot',
          guardAnchor: { file: 'dispatch_gate.py', lines: [13, 14] },
          actionAnchor: { file: 'dispatch_gate.py', lines: [18, 22] },
          nonGatingHelper: 'is_window_paused',
        },
      },
    ],
  };

  const falseCommentTrapEdition: PolarisFolioEditionInput = {
    ...trueEdition,
    scenes: [
      {
        ...trueEdition.scenes[0]!,
        scenarios: [
          {
            id: 'wrong-paused-blocks',
            label: 'Timer paused blocks start',
            anchor: { file: 'dispatch_gate.py', lines: [17, 19] },
            activeNodes: ['entry', 'gate', 'def'],
            activeEdges: ['e1', 'e3'],
            state: { window_timer_paused: 'True', outcome: '"deferred"' },
            note: 'is_window_paused blocks starting new jobs when window_timer_paused is True.',
            predicateTrace: {
              predicate: 'is_window_paused',
              guardAnchor: { file: 'dispatch_gate.py', lines: [17, 19] },
              actionAnchor: { file: 'dispatch_gate.py', lines: [18, 19] },
              nonGatingHelper: 'is_window_paused',
            },
          },
        ],
      },
    ],
    checks: [
      {
        id: 'chk-gate-wrong',
        prompt: 'window_timer_paused is True and cap is open. What returns?',
        choices: [
          { id: 'a', label: '"deferred" because is_window_paused blocks starting new work', correct: true },
          { id: 'b', label: '"running:job-1"' },
        ],
        explanation: 'is_window_paused blocks dispatch whenever the timer is paused.',
        anchor: { file: 'dispatch_gate.py', lines: [17, 19] },
        scene: 'admission',
        predicateTrace: {
          predicate: 'is_window_paused',
          guardAnchor: { file: 'dispatch_gate.py', lines: [17, 19] },
          actionAnchor: { file: 'dispatch_gate.py', lines: [18, 19] },
        },
      },
    ],
  };

  const unknownEdition: PolarisFolioEditionInput = {
    version: FOLIO_EDITION_VERSION,
    subject: baseSubject,
    prelude: basePrelude,
    groups: [
      { id: 'intro', label: 'Intro', start: 0 },
      { id: 'gate', label: 'Gate', start: 1 },
    ],
    scenes: [
      {
        key: 'admission',
        group: 'gate',
        label: 'Admission gate',
        takeaway: 'External timer caller behavior is unknown in this single-file snapshot.',
        location: 'Gate · 1 of 1',
        title: 'External timer integration is unverified',
        anchor: { file: 'dispatch_gate.py', lines: [16, 22] },
        prose: [
          'Whether an external scheduler mutates `window_timer_paused` concurrently is not present in this snapshot.',
        ],
        unknown: 'External callers of is_window_paused() are outside this snapshot and remain Unknown.',
      },
    ],
    unknowns: [
      {
        text: 'External scheduler loop calling is_window_paused()',
        reason: 'No caller module exists in the pinned snapshot.',
      },
    ],
  };

  return { sources, trueEdition, falseCommentTrapEdition, unknownEdition };
}
