// The quotation rule of PEX-REQ-020 (syzygy-x0j4.4.4), at the module: whitespace runs fold to one space, the ends are trimmed,
// and an elision `[\u2026]` splits the quotation into parts that occur in order, the first at the start of the cited lines and
// the last at their end. PEX-REQ-020's conformance test observes the published files and the run record; these elision cases
// are the module's own. Expected values are literals.
import { describe, expect, it } from 'vitest';
import { parseReference, quotationMatches, resolveReference } from './evidence.js';

describe('the quotation rule', () => {
  it('matches an elided quotation part by part, in order, and nothing that differs by more than whitespace', () => {
    const lines = 'The tool starts in one command\nand needs no setup.';
    expect(quotationMatches('The tool starts [\u2026] no setup.', lines)).toBe(true);
    expect(quotationMatches('[\u2026] one command [\u2026]', lines)).toBe(true);
    expect(quotationMatches('no setup. [\u2026] The tool starts', lines)).toBe(false);
    expect(quotationMatches('tool starts [\u2026] no setup.', lines)).toBe(false);
    expect(quotationMatches('The tool starts [\u2026] no setup', lines)).toBe(false);
    expect(quotationMatches('the tool starts in one command and needs no setup.', lines)).toBe(false);
    expect(quotationMatches('  The tool starts in one\tcommand and needs no setup.  ', lines)).toBe(true);
  });

  it('meets an elision between words, never inside one, and matches nothing with an elision alone (#1205 review S2)', () => {
    const lines = 'This is nothing but safe.';
    expect(quotationMatches('This is not [\u2026] safe.', lines)).toBe(false);
    expect(quotationMatches('This is [\u2026] safe.', lines)).toBe(true);
    expect(quotationMatches('This is [\u2026]afe.', lines)).toBe(false);
    expect(quotationMatches('This is [\u2026] but [\u2026] safe.', lines)).toBe(true);
    expect(quotationMatches('This is [\u2026] ut [\u2026] safe.', lines)).toBe(false);
    expect(quotationMatches('[\u2026]', lines)).toBe(false);
    expect(quotationMatches('[\u2026] [\u2026]', lines)).toBe(false);
  });

  it('does not let the last part overlap a part before it (#1205 review N6, E1)', () => {
    expect(quotationMatches('one two [\u2026] two', 'one two')).toBe(false);
    expect(quotationMatches('one [\u2026] two', 'one two')).toBe(true);
  });

  it('cites a line of a CRLF file without its carriage return (#1205 review N6, E9)', () => {
    const source = { admitted: new Map([['a.py', new TextEncoder().encode('first line\r\nsecond line\r\n')]]), excluded: new Set<string>() };
    expect(resolveReference('a.py#L1-L2', null, source)).toEqual({ result: 'resolves', path: 'a.py', start: 1, end: 2, cited: 'first line\nsecond line' });
  });

  it('reads a reference only in the conventions\' form', () => {
    expect(parseReference('src/a.py#L3')).toEqual({ path: 'src/a.py', start: 3, end: 3 });
    expect(parseReference('src/a.py#L3-L5')).toEqual({ path: 'src/a.py', start: 3, end: 5 });
    expect(parseReference('src/a.py#L5-L3')).toBeUndefined();
    expect(parseReference('src/a.py#L0')).toBeUndefined();
    expect(parseReference('src/a.py')).toBeUndefined();
  });
});
