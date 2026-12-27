import { describe, expect, it } from 'vitest';
import {
  detectLanguage,
  escapeHtml,
  highlightCodeLine,
  highlightCodeLines,
  normalizeLanguageAlias,
  renderBrowserHighlightModule,
} from './highlight.js';

describe('offline multi-language syntax highlighter (PFOL-REQ-006)', () => {
  it('detects common repository extensions and normalizes subject.language aliases', () => {
    expect(detectLanguage('mux.go')).toBe('go');
    expect(detectLanguage('source/index.ts')).toBe('ts');
    expect(detectLanguage('app/main.py')).toBe('py');
    expect(detectLanguage('src/lib.rs')).toBe('rs');
    expect(detectLanguage('migrations/001.sql')).toBe('sql');
    expect(detectLanguage('config.yaml')).toBe('yaml');
    expect(detectLanguage('README.md')).toBe('plain');

    expect(normalizeLanguageAlias('Python')).toBe('py');
    expect(normalizeLanguageAlias('TypeScript')).toBe('ts');
    expect(normalizeLanguageAlias('Rust')).toBe('rs');
    expect(normalizeLanguageAlias('Go')).toBe('go');
    expect(normalizeLanguageAlias('unknown-lang')).toBe('plain');
  });

  it('escapes HTML metacharacters while tokenizing keywords, types, strings, and comments', () => {
    const py = highlightCodeLine('def render(x: str) -> str: return "<script>&" # note', 'py');
    expect(py).toContain('<span class="tok-kw">def</span>');
    expect(py).toContain('<span class="tok-type">str</span>');
    expect(py).toContain('<span class="tok-str">&quot;&lt;script&gt;&amp;&quot;</span>');
    expect(py).toContain('<span class="tok-com"># note</span>');
    expect(py).not.toContain('<script>');

    const rs = highlightCodeLine('pub fn check(v: Option<usize>) -> bool { v.is_some() && true }', 'rs');
    expect(rs).toContain('<span class="tok-kw">pub</span>');
    expect(rs).toContain('<span class="tok-kw">fn</span>');
    expect(rs).toContain('<span class="tok-type">Option</span>');
    expect(rs).toContain('&lt;');
    expect(rs).toContain('&amp;&amp;');

    const go = highlightCodeLine('if err != nil { return "a<b" } // fail', 'go');
    expect(go).toContain('<span class="tok-kw">if</span>');
    expect(go).toContain('<span class="tok-type">nil</span>');
    expect(go).toContain('<span class="tok-com">// fail</span>');
  });

  it('carries multi-line /* ... */ block comments across lines', () => {
    const lines = [
      '/* start block comment',
      ' * return false; still a comment',
      ' */ const x = 42;',
    ];
    const highlighted = highlightCodeLines(lines, 'ts');
    expect(highlighted[0]).toBe('<span class="tok-com">/* start block comment</span>');
    expect(highlighted[1]).toBe('<span class="tok-com"> * return false; still a comment</span>');
    expect(highlighted[2]).toContain('<span class="tok-com"> */</span>');
    expect(highlighted[2]).toContain('<span class="tok-kw">const</span>');
  });

  it('generates browser highlight module with identical runtime output to core highlightCodeLines', () => {
    const modCode = renderBrowserHighlightModule();
    const factory = new Function(`${modCode}\nreturn { escapeHtml, detectLanguage, normalizeLanguageAlias, highlightLines };`) as () => {
      escapeHtml: (s: string) => string;
      detectLanguage: (f: string) => string;
      normalizeLanguageAlias: (raw: string) => string;
      highlightLines: (lines: readonly string[], lang: string) => string[];
    };
    const runtime = factory();
    const sample = [
      '/* block',
      ' * comment <script>',
      ' */',
      'export function run(x: number): boolean { return x > 0; } // ok',
    ];
    expect(runtime.detectLanguage('src/index.ts')).toBe(detectLanguage('src/index.ts'));
    expect(runtime.normalizeLanguageAlias('TypeScript')).toBe(normalizeLanguageAlias('TypeScript'));
    expect(runtime.highlightLines(sample, 'ts')).toEqual(highlightCodeLines(sample, 'ts'));
    expect(runtime.escapeHtml('<a&b>')).toBe(escapeHtml('<a&b>'));
  });

  it('escapes standalone HTML safely', () => {
    expect(escapeHtml(`<img src="x" onerror='y'>&`)).toBe('&lt;img src=&quot;x&quot; onerror=&#39;y&#39;&gt;&amp;');
  });
});
