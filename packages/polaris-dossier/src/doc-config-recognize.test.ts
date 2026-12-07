import { describe, expect, it } from 'vitest';
import {
  classifyDocValue,
  compareDefaultValues,
  DOC_CONFIG_PATTERNS,
  recognizeDocConfigDefaults,
  type DocConfigCandidate,
} from './doc-config-recognize.js';

// syzygy-5dhm.120 (R24 slice 2): what recognizer doc-default v1 reads in one Markdown body and how it compares stated defaults
// against harvested code/config defaults. Every expected value is a literal written from the fixture text.

const read = (text: string) => {
  const r = recognizeDocConfigDefaults(text);
  if (!r.ok) throw new Error(`unparsed: ${r.parseFault}`);
  return r;
};
const brief = (c: DocConfigCandidate) => [c.written, c.key, c.rawValue, c.valueType, c.line];

describe('doc-default v1: Markdown pipe tables', () => {
  it('reads key and default columns, unwrapping code spans and skipping empty/dash cells and file paths', () => {
    const text = [
      '| Key | Default | Description |', // 1
      '| --- | :---: | --- |', // 2
      '| `service.port` | `8080` | HTTP port |', // 3
      '| `MAX_RETRIES` | 5 | Retry limit |', // 4
      '| `image.tag` | `"1.25"` | Tag |', // 5
      '| `debug` | `false` | Verbose `a \\| b` |', // 6
      '| `empty_key` | — | No default |', // 7
      '| `dash_key` | - | No default |', // 8
      '| `src/app.py` | `1` | Not a config key |', // 9
      '| `notes` | number of CPUs | Non-literal |', // 10
      '', // 11
      '| Name | Description |', // 12 (no default column)
      '| --- | --- |', // 13
      '| `ignored` | `9` |', // 14
    ].join('\n');
    const r = read(text);
    expect(r.candidates.map(brief)).toEqual([
      ['table', 'service.port', '8080', 'integer', 3],
      ['table', 'MAX_RETRIES', '5', 'integer', 4],
      ['table', 'image.tag', '"1.25"', 'string', 5],
      ['table', 'debug', 'false', 'boolean', 6],
      ['table', 'notes', 'number of CPUs', null, 10],
    ]);
    expect(r.tableRowsNotChecked).toBe(3);
    expect(r.inlineCuesNotChecked).toBe(0);
    expect(r.mentionedKeys).toContain('empty_key');
    expect(r.mentionedKeys).toContain('service.port');
  });

  it('ignores tables inside fenced code blocks and tables with ambiguous duplicate key/default columns', () => {
    const text = [
      '```markdown',
      '| Key | Default |',
      '| --- | --- |',
      '| `FENCED_KEY` | `1` |',
      '```',
      '| Key | Default |',
      '| --- | --- |',
      '~~~a|b',
      '| `FENCED_AFTER_HEADER` | `3` |',
      '~~~',
      '| Key | Name | Default |',
      '| --- | --- | --- |',
      '| `AMBIG_KEY` | `x` | `2` |',
    ].join('\n');
    const r = read(text);
    expect(r.candidates).toEqual([]);
    expect(r.mentionedKeys).not.toContain('FENCED_KEY');
    expect(r.mentionedKeys).not.toContain('FENCED_AFTER_HEADER');
  });
});

describe('doc-default v1: inline default cues', () => {
  it('reads parenthetical and non-parenthetical cues paired with the nearest preceding key span', () => {
    const text = [
      'Use `src/app.py` to configure `MAX_RETRIES` (default: `5`).', // 1
      '- `replicaCount` (default `2`) and `service.port` (default: 8080).', // 2
      '- `DEFAULT_HOST`: defaults to `"localhost"`.', // 3
      '- `READ_TIMEOUT`: default is 2.5, in seconds.', // 4
      '- `BUF_LIMIT` (default value: `1 << 20`).', // 5
      '- `MAX_WORKERS` (default: number of CPUs).', // 6
      '- `idle_timeout` (default 30).', // 7
      '- `PORT` (default: (6379)).', // 8
      '- `BUF` (default: (1 << 20)).', // 9
    ].join('\n');
    const r = read(text);
    expect(r.candidates.map(brief)).toEqual([
      ['inline', 'MAX_RETRIES', '5', 'integer', 1],
      ['inline', 'replicaCount', '2', 'integer', 2],
      ['inline', 'service.port', '8080', 'integer', 2],
      ['inline', 'DEFAULT_HOST', '"localhost"', 'string', 3],
      ['inline', 'READ_TIMEOUT', '2.5', 'decimal', 4],
      ['inline', 'BUF_LIMIT', '1 << 20', 'expression', 5],
      ['inline', 'MAX_WORKERS', 'number of CPUs', null, 6],
      ['inline', 'idle_timeout', '30', 'integer', 7],
      ['inline', 'PORT', '(6379)', 'integer', 8],
      ['inline', 'BUF', '(1 << 20)', 'expression', 9],
    ]);
  });

  it('rejects prose false positives, sentence breaks, path spans, fenced blocks, and unclosed parens', () => {
    const text = [
      'Call `runApp` to use the default configuration.', // 1: no explicit separator outside parens
      'Call `runApp` (default configuration).', // 2: bare paren prose word rejected
      'Do not edit `MAX_RETRIES`. The default is `5`.', // 3: sentence break
      'See `src/app.py` (default: `5`).', // 4: file-path-like span
      'Unclosed `MAX_OPEN` (default: 5', // 5: unclosed paren
      'In span `MAX_SPAN` `default: 5`.', // 6: cue inside code span
      '```',
      '`FENCED_INLINE` (default: `9`)',
      '```',
    ].join('\n');
    const r = read(text);
    expect(r.candidates).toEqual([]);
    expect(r.inlineCuesNotChecked).toBe(4);
    expect(r.mentionedKeys).not.toContain('FENCED_INLINE');
  });

  it('handles BOM, CR/CRLF, surrogate-pair-safe excerpts and malformed Markdown', () => {
    const r = read('\uFEFF`MAX_A` (default: `1`)\r`MAX_B` (default: `2`)\r\n');
    expect(r.candidates.map((c) => [c.key, c.line, c.quote])).toEqual([
      ['MAX_A', 1, '`MAX_A` (default: `1`)'],
      ['MAX_B', 2, '`MAX_B` (default: `2`)'],
    ]);
    const longLine = `${'x'.repeat(200)} \`MAX_LONG\` (default: \`7\`) ${'y'.repeat(100)}`;
    const excerpted = read(`${longLine}\n`);
    expect(excerpted.candidates[0]!.quoteExcerpt).toBe(true);
    expect(excerpted.candidates[0]!.quote.length).toBeLessThanOrEqual(256);
    expect(excerpted.candidates[0]!.quote).toContain('`MAX_LONG`');

    // Exact low-surrogate boundary: `quote.length - 256 === 55`, emoji at 54..55 so `start = 55` lands on the low surrogate.
    const bodyLow = '`MAX_P` (default: `3`)';
    const pair = `${'w'.repeat(54)}\u{1F600}${'v'.repeat(150)} ${bodyLow} ${'u'.repeat(311 - 56 - 150 - 2 - bodyLow.length)}`;
    const pairRead = read(`${pair}\n`);
    expect(pairRead.candidates[0]!.quoteExcerpt).toBe(true);
    expect(pairRead.candidates[0]!.quote).toBe(pair.slice(56, 311));
    // Exact high-surrogate boundary: `end = 256` lands after the high surrogate at index 255.
    const cut = `\`MAX_H\` (default: \`4\`) ${'z'.repeat(255 - 23)}\u{1F600}${'z'.repeat(60)}`;
    const cutRead = read(`${cut}\n`);
    expect(cutRead.candidates[0]!.quoteExcerpt).toBe(true);
    expect(cutRead.candidates[0]!.quote).toBe(cut.slice(0, 255));

    expect(recognizeDocConfigDefaults('```\nunclosed\n')).toEqual({ ok: false, parseFault: 'unclosed-fence' });
    expect(recognizeDocConfigDefaults('`unclosed\n')).toEqual({ ok: false, parseFault: 'unclosed-inline-span' });
  });
});

describe('doc-default v1: classifyDocValue and compareDefaultValues', () => {
  it('classifies every literal value form and rejects multi-word prose', () => {
    expect(classifyDocValue('1_048_576')).toBe('integer');
    expect(classifyDocValue('0x100')).toBe('integer');
    expect(classifyDocValue('(6379)')).toBe('integer');
    expect(classifyDocValue('2.5')).toBe('decimal');
    expect(classifyDocValue('true')).toBe('boolean');
    expect(classifyDocValue('Off')).toBe('boolean');
    expect(classifyDocValue('~')).toBe('null');
    expect(classifyDocValue('none')).toBe('null');
    expect(classifyDocValue('"localhost"')).toBe('string');
    expect(classifyDocValue('1 << 20')).toBe('expression');
    expect(classifyDocValue('2gb')).toBe('text');
    expect(classifyDocValue('number of CPUs')).toBeNull();
    expect(classifyDocValue('')).toBeNull();
  });

  it('compares literals canonically and keeps expressions, non-literals and incompatible types Unknown', () => {
    // Integers & decimals (including hex/radix literals ending in d/D/f/F and type suffixes)
    expect(compareDefaultValues({ value: '1048576', valueType: 'integer' }, { value: '1_048_576', valueType: 'integer' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '256', valueType: 'integer' }, { value: '0x100', valueType: 'integer' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '511', valueType: 'integer' }, { value: '0x1FF', valueType: 'integer' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '1', valueType: 'integer' }, { value: '0x1FF', valueType: 'integer' })).toEqual({ outcome: 'disagrees' });
    expect(compareDefaultValues({ value: '255', valueType: 'integer' }, { value: '0xff', valueType: 'integer' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '255', valueType: 'integer' }, { value: '0xFFu', valueType: 'integer' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '57005', valueType: 'integer' }, { value: '0xdead', valueType: 'integer' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '3562', valueType: 'integer' }, { value: '0xdead', valueType: 'integer' })).toEqual({ outcome: 'disagrees' });
    expect(compareDefaultValues({ value: '-15', valueType: 'integer' }, { value: '-0x0f', valueType: 'integer' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '100', valueType: 'integer' }, { value: '100uL', valueType: 'integer' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '6379', valueType: 'integer' }, { value: '(6379)', valueType: 'integer' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '10', valueType: 'integer' }, { value: '5', valueType: 'integer' })).toEqual({ outcome: 'disagrees' });
    expect(compareDefaultValues({ value: '2.50', valueType: 'decimal' }, { value: '2.5', valueType: 'decimal' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '2.0', valueType: 'decimal' }, { value: '2', valueType: 'integer' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '2.5', valueType: 'decimal' }, { value: '2', valueType: 'integer' })).toEqual({ outcome: 'disagrees' });

    // Booleans & null
    expect(compareDefaultValues({ value: 'true', valueType: 'boolean' }, { value: 'True', valueType: 'boolean' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: 'true', valueType: 'boolean' }, { value: 'yes', valueType: 'boolean' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: 'false', valueType: 'boolean' }, { value: 'true', valueType: 'boolean' })).toEqual({ outcome: 'disagrees' });
    expect(compareDefaultValues({ value: 'none', valueType: 'null' }, { value: '~', valueType: 'null' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: 'null', valueType: 'null' }, { value: '5', valueType: 'integer' })).toEqual({ outcome: 'disagrees' });

    // Strings & text (case-sensitive) and triple-quoted Python literals fail closed
    expect(compareDefaultValues({ value: 'localhost', valueType: 'text' }, { value: '"localhost"', valueType: 'string' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '0.0.0.0', valueType: 'text' }, { value: '"localhost"', valueType: 'string' })).toEqual({ outcome: 'disagrees' });
    expect(compareDefaultValues({ value: '"UTF-8"', valueType: 'string' }, { value: '"utf-8"', valueType: 'string' })).toEqual({ outcome: 'disagrees' });
    expect(compareDefaultValues({ value: '"UTF-8"', valueType: 'string' }, { value: 'utf-8', valueType: 'text' })).toEqual({ outcome: 'disagrees' });
    expect(compareDefaultValues({ value: '4gb', valueType: 'text' }, { value: '2gb', valueType: 'text' })).toEqual({ outcome: 'disagrees' });
    expect(compareDefaultValues({ value: '""', valueType: 'string' }, { value: "''", valueType: 'string' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: "'''a'", valueType: 'string' }, { value: '"\'a"', valueType: 'string' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '"""hello"""', valueType: 'string' }, { value: '"hello"', valueType: 'string' })).toEqual({ outcome: 'unknown', reason: 'value-not-comparable' });
    expect(compareDefaultValues({ value: "'''hello'''", valueType: 'string' }, { value: "'hello'", valueType: 'string' })).toEqual({ outcome: 'unknown', reason: 'value-not-comparable' });
    expect(compareDefaultValues({ value: '"a\\u0041"', valueType: 'string' }, { value: '"aA"', valueType: 'string' })).toEqual({ outcome: 'unknown', reason: 'value-not-comparable' });

    // Quoted string vs non-string/non-text scalar: unwrap, reclassify, and delegate (VIS-2)
    expect(compareDefaultValues({ value: '1.25', valueType: 'decimal' }, { value: '"1.25"', valueType: 'string' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '2.0', valueType: 'decimal' }, { value: '"1.25"', valueType: 'string' })).toEqual({ outcome: 'disagrees' });
    expect(compareDefaultValues({ value: '"true"', valueType: 'string' }, { value: 'True', valueType: 'boolean' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '"1000"', valueType: 'string' }, { value: '1_000', valueType: 'integer' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '1_000', valueType: 'integer' }, { value: '"1000"', valueType: 'string' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '"256"', valueType: 'string' }, { value: '0x100', valueType: 'integer' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '"1.0"', valueType: 'string' }, { value: '1', valueType: 'integer' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '"30s"', valueType: 'string' }, { value: '30', valueType: 'integer' })).toEqual({ outcome: 'unknown', reason: 'incompatible-value-types' });
    expect(compareDefaultValues({ value: '30', valueType: 'integer' }, { value: '"30s"', valueType: 'string' })).toEqual({ outcome: 'unknown', reason: 'incompatible-value-types' });
    expect(compareDefaultValues({ value: '"1"', valueType: 'string' }, { value: 'true', valueType: 'boolean' })).toEqual({ outcome: 'unknown', reason: 'incompatible-value-types' });
    expect(compareDefaultValues({ value: '"1024 * 1024"', valueType: 'string' }, { value: '1048576', valueType: 'integer' })).toEqual({ outcome: 'unknown', reason: 'expression-not-evaluated' });
    expect(compareDefaultValues({ value: '"hello world"', valueType: 'string' }, { value: '30', valueType: 'integer' })).toEqual({ outcome: 'unknown', reason: 'incompatible-value-types' });
    expect(compareDefaultValues({ value: '"\'1\'"', valueType: 'string' }, { value: '1', valueType: 'integer' })).toEqual({ outcome: 'unknown', reason: 'incompatible-value-types' });

    // Expressions: never evaluated
    expect(compareDefaultValues({ value: '1 << 20', valueType: 'expression' }, { value: '(1 << 20)', valueType: 'expression' })).toEqual({ outcome: 'agrees' });
    expect(compareDefaultValues({ value: '1048576', valueType: 'integer' }, { value: '1 << 20', valueType: 'expression' })).toEqual({ outcome: 'unknown', reason: 'expression-not-evaluated' });

    // Incompatible types & non-literals
    expect(compareDefaultValues({ value: '30s', valueType: 'text' }, { value: '30', valueType: 'integer' })).toEqual({ outcome: 'unknown', reason: 'incompatible-value-types' });
    expect(compareDefaultValues({ value: '1', valueType: 'integer' }, { value: 'true', valueType: 'boolean' })).toEqual({ outcome: 'unknown', reason: 'incompatible-value-types' });
    expect(compareDefaultValues({ value: 'number of CPUs', valueType: null }, { value: '4', valueType: 'integer' })).toEqual({ outcome: 'unknown', reason: 'doc-value-not-literal' });
    expect(compareDefaultValues({ value: '4', valueType: 'integer' }, { value: null, valueType: null })).toEqual({ outcome: 'unknown', reason: 'code-value-not-literal' });
  });

  it('matches FILE_PATH_LIKE in linear time without catastrophic backtracking', () => {
    expect(DOC_CONFIG_PATTERNS.FILE_PATH_LIKE.test('src/app.py')).toBe(true);
    expect(DOC_CONFIG_PATTERNS.FILE_PATH_LIKE.test('../README.md')).toBe(true);
    expect(DOC_CONFIG_PATTERNS.FILE_PATH_LIKE.test('service.port')).toBe(false);
    const start = performance.now();
    expect(DOC_CONFIG_PATTERNS.FILE_PATH_LIKE.test(`${'a/'.repeat(50_000)}z`)).toBe(false);
    expect(DOC_CONFIG_PATTERNS.FILE_PATH_LIKE.test(`a/${'.'.repeat(50_000)}z`)).toBe(false);
    expect(performance.now() - start).toBeLessThan(200);
  });
});
