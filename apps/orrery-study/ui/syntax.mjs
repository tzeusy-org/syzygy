/**
 * Zero-dependency, XSS-safe lightweight syntax highlighter for Rust, TypeScript,
 * JavaScript, Python, Shell, Markdown, and Turtle.
 *
 * Every source character is HTML-escaped before wrapping tokens in semantic spans.
 */
function escHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const RUST_KW = new Set([
  "as", "async", "await", "break", "const", "continue", "crate", "dyn", "else",
  "enum", "extern", "false", "fn", "for", "if", "impl", "in", "let", "loop",
  "match", "mod", "move", "mut", "pub", "ref", "return", "self", "Self",
  "static", "struct", "super", "trait", "true", "type", "unsafe", "use", "where", "while"
]);

const TS_KW = new Set([
  "as", "async", "await", "break", "case", "catch", "class", "const", "continue",
  "default", "delete", "do", "else", "enum", "export", "extends", "false", "finally",
  "for", "from", "function", "if", "implements", "import", "in", "instanceof",
  "interface", "let", "new", "null", "of", "private", "protected", "public",
  "readonly", "return", "static", "super", "switch", "this", "throw", "true",
  "try", "type", "typeof", "undefined", "var", "void", "while"
]);

const PY_KW = new Set([
  "and", "as", "assert", "async", "await", "break", "class", "continue", "def",
  "del", "elif", "else", "except", "False", "finally", "for", "from", "global",
  "if", "import", "in", "is", "lambda", "None", "nonlocal", "not", "or", "pass",
  "raise", "return", "True", "try", "while", "with", "yield"
]);

const SH_KW = new Set([
  "case", "do", "done", "elif", "else", "esac", "export", "fi", "for", "function",
  "if", "in", "local", "readonly", "return", "set", "then", "until", "while"
]);

function keywordsFor(lang) {
  if (lang === "rust") return RUST_KW;
  if (lang === "typescript" || lang === "javascript") return TS_KW;
  if (lang === "python") return PY_KW;
  if (lang === "shell") return SH_KW;
  return null;
}

/**
 * Highlights a single line of code into safe escaped HTML spans.
 */
export function highlightCodeLine(rawLine, language) {
  const line = String(rawLine ?? "");
  if (line === "") return "&nbsp;";

  if (language === "markdown") {
    if (/^\s*#{1,6}\s/u.test(line)) return `<span class="tok-kw">${escHtml(line)}</span>`;
    if (/^\s*>/u.test(line)) return `<span class="tok-com">${escHtml(line)}</span>`;
    return escHtml(line);
  }

  if (language === "turtle") {
    const hashIdx = line.indexOf("#");
    const codePart = hashIdx >= 0 ? line.slice(0, hashIdx) : line;
    const comPart = hashIdx >= 0 ? line.slice(hashIdx) : "";
    const out = escHtml(codePart)
      .replace(/(@prefix|@base|\ba\b)/gu, '<span class="tok-kw">$1</span>')
      .replace(/(&lt;[^&]+&gt;)/gu, '<span class="tok-str">$1</span>');
    return comPart ? `${out}<span class="tok-com">${escHtml(comPart)}</span>` : out;
  }

  const kwSet = keywordsFor(language);
  const hashComments = language === "python" || language === "shell";
  const slashComments = language === "rust" || language === "typescript" || language === "javascript";

  let out = "";
  let i = 0;
  const n = line.length;

  while (i < n) {
    const ch = line[i];

    // Line comments
    if (slashComments && ch === "/" && line[i + 1] === "/") {
      out += `<span class="tok-com">${escHtml(line.slice(i))}</span>`;
      break;
    }
    if (hashComments && ch === "#") {
      out += `<span class="tok-com">${escHtml(line.slice(i))}</span>`;
      break;
    }

    // Rust attributes #[...]
    if (language === "rust" && ch === "#" && (line[i + 1] === "[" || (line[i + 1] === "!" && line[i + 2] === "["))) {
      let j = i;
      while (j < n && line[j] !== "]") j += 1;
      if (j < n) j += 1;
      out += `<span class="tok-mac">${escHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }

    // Quoted strings (double, backtick, or single when not a Rust lifetime like `'a`)
    if (ch === '"' || ch === "`" || (ch === "'" && (language !== "rust" || line[i + 2] === "'" || line[i + 1] === "\\"))) {
      const quote = ch;
      let j = i + 1;
      while (j < n) {
        if (line[j] === "\\" && j + 1 < n) {
          j += 2;
          continue;
        }
        if (line[j] === quote) {
          j += 1;
          break;
        }
        j += 1;
      }
      out += `<span class="tok-str">${escHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/u.test(ch) && (i === 0 || !/[A-Za-z0-9_]/u.test(line[i - 1]))) {
      let j = i;
      while (j < n && /[0-9a-fA-FxXoObB._]/u.test(line[j])) j += 1;
      out += `<span class="tok-num">${escHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }

    // Identifiers, keywords, types, macros, and function calls
    if (/[A-Za-z_]/u.test(ch)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_]/u.test(line[j])) j += 1;
      const word = line.slice(i, j);
      if (language === "rust" && line[j] === "!") {
        out += `<span class="tok-mac">${escHtml(word)}!</span>`;
        i = j + 1;
        continue;
      }
      if (kwSet && kwSet.has(word)) {
        out += `<span class="tok-kw">${escHtml(word)}</span>`;
      } else if (/^[A-Z][A-Za-z0-9_]*$/u.test(word)) {
        out += `<span class="tok-type">${escHtml(word)}</span>`;
      } else if (line[j] === "(") {
        out += `<span class="tok-fn">${escHtml(word)}</span>`;
      } else {
        out += escHtml(word);
      }
      i = j;
      continue;
    }

    out += escHtml(ch);
    i += 1;
  }

  return out;
}
