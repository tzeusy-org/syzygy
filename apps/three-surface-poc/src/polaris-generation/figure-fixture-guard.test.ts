import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';

// syzygy-3efd.65: the render script reads only a committed figure fixture. The rule, with literal facts; the checkout-backed facts and the
// script's own refusal are in figure-fixture-guard.integration.test.ts.
const GUARD = new URL('../../../../scripts/figure_fixture_guard.mjs', import.meta.url);
type Facts = { root: string; realPath: string | null; lexical: string; tracked: string[]; modified: boolean };
let fixtureRefusal: (requested: string, facts: Facts) => string | null;

const FIXTURE = 'scripts/fixtures/figure-readability/rust-cli-render-input.json';
const facts = (over: Partial<Facts>): Facts => ({ root: '/repo', realPath: `/repo/${FIXTURE}`, lexical: FIXTURE, tracked: [FIXTURE], modified: false, ...over });

beforeAll(async () => {
  ({ fixtureRefusal } = (await import(GUARD.href)) as { fixtureRefusal: typeof fixtureRefusal });
});

describe('fixtureRefusal', () => {

  it('admits a tracked, unmodified fixture reached by its own path', () => {
    expect(fixtureRefusal(FIXTURE, facts({}))).toBeNull();
  });

  it('refuses a run directory', () => {
    const run = 'run-2026-11-30.agents/draft/render-input.json';
    expect(fixtureRefusal(run, facts({ realPath: `/repo/${run}`, lexical: run }))).toBe(
      `${run}: not directly under scripts/fixtures/figure-readability/, so it is not a committed figure fixture`);
  });

  it('refuses a path outside the checkout', () => {
    expect(fixtureRefusal('/home/x/live.json', facts({ realPath: '/home/x/live.json', lexical: '../home/x/live.json' }))).toBe(
      '/home/x/live.json: not directly under scripts/fixtures/figure-readability/, so it is not a committed figure fixture');
  });

  it('refuses a file nested below the fixture directory', () => {
    const nested = 'scripts/fixtures/figure-readability/more/x.json';
    expect(fixtureRefusal(nested, facts({ realPath: `/repo/${nested}`, lexical: nested, tracked: [nested] }))).toBe(
      `${nested}: not directly under scripts/fixtures/figure-readability/, so it is not a committed figure fixture`);
  });

  it('refuses a symbolic link, even one inside the fixture directory', () => {
    const link = 'scripts/fixtures/figure-readability/link.json';
    expect(fixtureRefusal(link, facts({ realPath: '/repo/run-1.agents/x.json', lexical: link, tracked: [FIXTURE, link] }))).toBe(
      `${link}: resolves through a symbolic link to run-1.agents/x.json`);
  });

  it('refuses a missing file, an untracked file, a modified file and a non-JSON file', () => {
    expect(fixtureRefusal(FIXTURE, facts({ realPath: null }))).toBe(`${FIXTURE}: no such file`);
    expect(fixtureRefusal(FIXTURE, facts({ tracked: [] }))).toBe(`${FIXTURE}: not tracked by git, so it is not a committed figure fixture`);
    expect(fixtureRefusal(FIXTURE, facts({ modified: true }))).toBe(`${FIXTURE}: differs from its committed bytes`);
    const text = 'scripts/fixtures/figure-readability/notes.txt';
    expect(fixtureRefusal(text, facts({ realPath: `/repo/${text}`, lexical: text, tracked: [text] }))).toBe(`${text}: not a .json fixture`);
  });
});

// R65-CODE notes 1 and 2: the script's render reads the admitted fixture from HEAD's blob, and never opens the input path itself. Read as
// text, since running it needs a build and a browser.
describe('the render script wiring', () => {
  it('renders the blob the guard admitted, never the path it was given', () => {
    const script = readFileSync(new URL('../../../../scripts/render_figure_pngs.mjs', import.meta.url), 'utf8');
    const render = script.slice(script.indexOf('async function render('), script.indexOf('function readJson('));
    expect(render).toContain('const refusal = fixtureRefusal(inputFile, facts);\n  if (refusal !== null) throw new Error(`refused: ${refusal}`);');
    expect(render).toContain('const text = readCommittedFixture(facts.root, facts.lexical, MAX_INPUT_BYTES);');
    expect(render).toContain('snapshot.decodeRenderInput(text)');
    expect(render).not.toContain('readBounded(');
    expect(render).not.toContain('readFileSync(inputFile');
    expect(render.indexOf('fixtureRefusal(')).toBeLessThan(render.indexOf('readCommittedFixture('));
  });
});
