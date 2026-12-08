// The quotation rule of PEX-REQ-020 (syzygy-x0j4.4.4), at the module: whitespace runs fold to one space, the ends are trimmed,
// and an elision `[\u2026]` splits the quotation into parts that occur in order, the first at the start of the cited lines and
// the last at their end. PEX-REQ-020's conformance test observes the published files and the run record; these elision cases
// are the module's own. Expected values are literals.
import { describe, expect, it } from 'vitest';
import { parseReference, quotationMatches } from './evidence.js';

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

  it('reads a reference only in the conventions\' form', () => {
    expect(parseReference('src/a.py#L3')).toEqual({ path: 'src/a.py', start: 3, end: 3 });
    expect(parseReference('src/a.py#L3-L5')).toEqual({ path: 'src/a.py', start: 3, end: 5 });
    expect(parseReference('src/a.py#L5-L3')).toBeUndefined();
    expect(parseReference('src/a.py#L0')).toBeUndefined();
    expect(parseReference('src/a.py')).toBeUndefined();
  });
});
