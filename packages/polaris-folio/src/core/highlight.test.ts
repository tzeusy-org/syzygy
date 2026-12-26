import { describe, expect, it } from 'vitest';
import { detectLanguage, escapeHtml, highlightCodeLine } from './highlight.js';

describe('offline multi-language syntax highlighter (PFOL-REQ-006)', () => {
  it('detects common repository extensions', () => {
    expect(detectLanguage('mux.go')).toBe('go');
    expect(detectLanguage('source/index.ts')).toBe('ts');
    expect(detectLanguage('app/main.py')).toBe('py');
    expect(detectLanguage('src/lib.rs')).toBe('rs');
    expect(detectLanguage('migrations/001.sql')).toBe('sql');
    expect(detectLanguage('config.yaml')).toBe('yaml');
    expect(detectLanguage('README.md')).toBe('plain');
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

  it('escapes standalone HTML safely', () => {
    expect(escapeHtml(`<img src="x" onerror='y'>&`)).toBe('&lt;img src=&quot;x&quot; onerror=&#39;y&#39;&gt;&amp;');
  });
});
