import { describe, expect, it } from 'vitest';
import {
  cliLanguageOf,
  DOC_COMMAND_PATTERNS,
  parseFlagSpec,
  recognizeCodeCommandsAndFlags,
  recognizeDocCommandsAndFlags,
  unsupportedCliLanguageOf,
} from './doc-commands-recognize.js';

describe('doc-commands-recognize: language classification & flag parsing', () => {
  it('maps supported CLI languages and identifies unsupported programming languages without flagging data/doc formats', () => {
    expect(cliLanguageOf('src/cli.ts')).toBe('javascript');
    expect(cliLanguageOf('bin/tool.mjs')).toBe('javascript');
    expect(cliLanguageOf('cli/main.py')).toBe('python');
    expect(cliLanguageOf('cmd/app/main.go')).toBe('go');
    expect(cliLanguageOf('src/main.rs')).toBe('rust');
    expect(cliLanguageOf('.ts')).toBeUndefined();
    expect(cliLanguageOf('README.md')).toBeUndefined();

    expect(unsupportedCliLanguageOf('src/server.c')).toBe('C');
    expect(unsupportedCliLanguageOf('src/App.java')).toBe('Java');
    expect(unsupportedCliLanguageOf('scripts/run.sh')).toBe('Shell');
    expect(unsupportedCliLanguageOf('src/cli.ts')).toBeUndefined();
    expect(unsupportedCliLanguageOf('values.yaml')).toBeUndefined();
    expect(unsupportedCliLanguageOf('package.json')).toBeUndefined();
    expect(unsupportedCliLanguageOf('README.md')).toBeUndefined();
  });

  it('parses combined flag specs cleanly including multi-span Markdown cells', () => {
    expect(parseFlagSpec('-p, --port <number>')).toEqual(['-p', '--port']);
    expect(parseFlagSpec('--port=8080')).toEqual(['--port']);
    expect(parseFlagSpec('--verbose/--no-verbose')).toEqual(['--verbose', '--no-verbose']);
    expect(parseFlagSpec('`-p`, `--port`')).toEqual(['-p', '--port']);
    expect(parseFlagSpec('`--host` `<addr>`')).toEqual(['--host']);
    expect(parseFlagSpec('`-p`, `--port <n>`')).toEqual(['-p', '--port']);
    expect(parseFlagSpec('--')).toEqual([]);
    expect(parseFlagSpec('---')).toEqual([]);
    expect(parseFlagSpec('plain_key')).toEqual([]);
  });

  it('exports all pattern objects', () => {
    expect(Object.keys(DOC_COMMAND_PATTERNS).length).toBeGreaterThan(10);
  });
});

describe('doc-commands-recognize: Markdown document recognition', () => {
  it('recognizes pipe tables for flags (with and without defaults) and commands, ignoring fences and non-flag rows', () => {
    const md = [
      '\uFEFF# CLI Guide',
      '',
      '| Command | Description |',
      '| --- | --- |',
      '| `serve` | Start server |',
      '| `mytool migrate [opts]` | Run migrations |',
      '| `too many bare words` | Ignored |',
      '',
      '| Option | Default | Description |',
      '| --- | --- | --- |',
      '| `-p, --port <n>` | `8080` | Port |',
      '| `--dry-run` | - | Dry run |',
      '| `max_retries` | `3` | Config key, not a flag |',
      '~~~a | b | c',
      '| `--immediate-fence` | `9` | Fenced without blank line |',
      '~~~',
      '',
      '```markdown',
      '| Flag | Default |',
      '| --- | --- |',
      '| `--fenced-flag` | `1` |',
      '```',
    ].join('\r\n');

    const res = recognizeDocCommandsAndFlags(md);
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('expected ok');
    expect(res.candidates.map((c) => [c.kind, c.name, c.rawValue, c.valueType, c.written, c.line])).toEqual([
      ['command', 'serve', null, null, 'table', 5],
      ['command', 'migrate', null, null, 'table', 6],
      ['flag', '-p', '8080', 'integer', 'table', 11],
      ['flag', '--port', '8080', 'integer', 'table', 11],
      ['flag', '--dry-run', null, null, 'table', 12],
    ]);
    expect(res.tableRowsNotChecked).toBe(2);
    expect(res.mentionedNames).not.toContain('--fenced-flag');
    expect(res.mentionedNames).not.toContain('--immediate-fence');
    expect(res.candidates.some((c) => c.name === '--immediate-fence')).toBe(false);
    const bomSingle = recognizeDocCommandsAndFlags('\uFEFFPass `--bom-flag` (default: `7`)');
    expect(bomSingle.ok).toBe(true);
    if (!bomSingle.ok) throw new Error('expected ok');
    expect(bomSingle.candidates[0]!.quote).toBe('Pass `--bom-flag` (default: `7`)');
  });

  it('recognizes inline default cues, explicit command cues, standalone flag spans, and $ command invocations', () => {
    const md = [
      'Pass `--timeout` (default: `30`) or `--host` defaults to `"127.0.0.1"` when running.',
      'Run the `purge` subcommand or command `reindex` with `--force`.',
      'Example: `$ mytool deploy --env=prod -v`.',
      'Prose `--unpaired` does not bleed across sentence. Default: `99`.',
      'Bare paren `--mode` (default mode) is skipped as prose.',
      'Inline cue inside span `--flag-a` with `default: 5` is not read as cue.',
      'Not a flag span: `--flag and some prose words`.',
    ].join('\n');

    const res = recognizeDocCommandsAndFlags(md);
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('expected ok');
    expect(res.candidates.map((c) => [c.kind, c.name, c.rawValue, c.valueType, c.written, c.line])).toEqual([
      ['flag', '--timeout', '30', 'integer', 'inline', 1],
      ['flag', '--host', '"127.0.0.1"', 'string', 'inline', 1],
      ['command', 'purge', null, null, 'inline', 2],
      ['command', 'reindex', null, null, 'inline', 2],
      ['flag', '--force', null, null, 'code-span', 2],
      ['command', 'deploy', null, null, 'code-span', 3],
      ['flag', '--env', null, null, 'code-span', 3],
      ['flag', '-v', null, null, 'code-span', 3],
      ['flag', '--unpaired', null, null, 'code-span', 4],
      ['flag', '--mode', null, null, 'code-span', 5],
      ['flag', '--flag-a', null, null, 'code-span', 6],
    ]);
    expect(res.inlineCuesNotChecked).toBeGreaterThanOrEqual(2);
  });

  it('handles bare CR line endings, surrogate-safe long line excerpts, and malformed unclosed fences', () => {
    const cr = 'Use `--alpha`\rUse `--beta`';
    const rCr = recognizeDocCommandsAndFlags(cr);
    expect(rCr.ok).toBe(true);
    if (!rCr.ok) throw new Error('expected ok');
    expect(rCr.candidates.map((c) => [c.name, c.line])).toEqual([['--alpha', 1], ['--beta', 2]]);

    const hasLoneSurrogate = (s: string): boolean => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);
    // Test both low-surrogate boundary at start (odd index) and high-surrogate boundary at end (even index).
    const longLow = `a${'\u{1F600}'.repeat(70)}Pass \`--long-flag\` (default: \`42\`) ${'\u{1F600}'.repeat(90)}`;
    const rLow = recognizeDocCommandsAndFlags(longLow);
    expect(rLow.ok).toBe(true);
    if (!rLow.ok) throw new Error('expected ok');
    expect(rLow.candidates[0]!.quoteExcerpt).toBe(true);
    expect(rLow.candidates[0]!.quote.length).toBeLessThanOrEqual(256);
    expect(hasLoneSurrogate(rLow.candidates[0]!.quote)).toBe(false);

    const longHigh = `${'\u{1F600}'.repeat(70)}Pass \`--long-flag\` (default: \`42\`) a${'\u{1F600}'.repeat(90)}`;
    const rHigh = recognizeDocCommandsAndFlags(longHigh);
    expect(rHigh.ok).toBe(true);
    if (!rHigh.ok) throw new Error('expected ok');
    expect(rHigh.candidates[0]!.quoteExcerpt).toBe(true);
    expect(rHigh.candidates[0]!.quote.length).toBeLessThanOrEqual(256);
    expect(hasLoneSurrogate(rHigh.candidates[0]!.quote)).toBe(false);

    const malformed = '```ts\nconst x = 1;\n';
    expect(recognizeDocCommandsAndFlags(malformed)).toEqual({ ok: false, parseFault: 'unclosed-fence' });
  });

  it('extracts multi-span Markdown pipe table cells for flags and commands (B4)', () => {
    const md = [
      '| Command | Description |',
      '| --- | --- |',
      '| `mytool` `sync` `[options]` | Run sync |',
      '',
      '| Flag | Default | Description |',
      '| --- | --- | --- |',
      '| `-p`, `--port` | `8080` | Port |',
      '| `--host` `<addr>` | `"127.0.0.1"` | Host |',
      '| `-t`, `--timeout <sec>` | `30` | Timeout |',
    ].join('\n');
    const res = recognizeDocCommandsAndFlags(md);
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('expected ok');
    expect(res.candidates.map((c) => [c.kind, c.name, c.rawValue, c.valueType, c.line])).toEqual([
      ['command', 'sync', null, null, 3],
      ['flag', '-p', '8080', 'integer', 7],
      ['flag', '--port', '8080', 'integer', 7],
      ['flag', '--host', '"127.0.0.1"', 'string', 8],
      ['flag', '-t', '30', 'integer', 9],
      ['flag', '--timeout', '30', 'integer', 9],
    ]);
    expect(res.tableRowsNotChecked).toBe(0);
  });

  it('stays linear-time on pathological single-line inputs (B1)', () => {
    const manyOpenParens = `\`--a\` ${'(default '.repeat(10_000)}x`;
    const t0 = performance.now();
    const r1 = recognizeDocCommandsAndFlags(manyOpenParens);
    const d1 = performance.now() - t0;
    expect(r1.ok).toBe(true);
    expect(d1).toBeLessThan(250);

    const manyFlagSpans = `${'`--a` '.repeat(8_000)}default: 1`;
    const t1 = performance.now();
    const r2 = recognizeDocCommandsAndFlags(manyFlagSpans);
    const d2 = performance.now() - t1;
    expect(r2.ok).toBe(true);
    expect(d2).toBeLessThan(250);
  });
});

describe('doc-commands-recognize: code-side harvesting across JS/TS, Python, Go, Rust', () => {
  it('harvests JS/TS Commander, Yargs, parseArgs, and switch case flags while ignoring comments and strings', () => {
    const ts = [
      '// program.command("commented-out");',
      'const doc = "program.option(\'--in-string\', \'x\', 1)";',
      'program.command("serve [options]");',
      'program.option("-p, --port <n>", "Listen port", 8080);',
      'program.requiredOption("--token <t>", "Auth token", getToken());',
      'yargs.option("workers", { alias: "w", default: 4 });',
      'parseArgs({ options: { verbose: { type: "boolean", short: "v", default: false } } });',
      'switch (arg) { case "--json": break; case "plain": break; }',
    ].join('\n');

    const res = recognizeCodeCommandsAndFlags(ts, 'javascript');
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('expected ok');
    expect(res.items.map((i) => [i.kind, i.name, i.value, i.valueType, i.hasNonLiteralDefault, i.line])).toEqual([
      ['command', 'serve', null, null, false, 3],
      ['flag', '-p', '8080', 'integer', false, 4],
      ['flag', '--port', '8080', 'integer', false, 4],
      ['flag', '--token', null, null, true, 5],
      ['flag', '--workers', '4', 'integer', false, 6],
      ['flag', '-w', '4', 'integer', false, 6],
      ['flag', '--verbose', 'false', 'boolean', false, 7],
      ['flag', '-v', 'false', 'boolean', false, 7],
      ['flag', '--json', null, null, false, 8],
    ]);
  });

  it('harvests Python argparse and click definitions and rejects f-string defaults as non-literal', () => {
    const py = [
      '# parser.add_argument("--commented")',
      'subparsers.add_parser("build")',
      'parser.add_argument("-o", "--output", default="dist")',
      'parser.add_argument("--dyn", default=f"{base}/out")',
      '@cli.command()',
      'def deploy():',
      '    pass',
      '@cli.option("--retries", default=3)',
      'def helper(): pass',
    ].join('\n');

    const res = recognizeCodeCommandsAndFlags(py, 'python');
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('expected ok');
    expect(res.items.map((i) => [i.kind, i.name, i.value, i.valueType, i.hasNonLiteralDefault])).toEqual([
      ['flag', '-o', '"dist"', 'string', false],
      ['flag', '--output', '"dist"', 'string', false],
      ['flag', '--dyn', null, null, true],
      ['flag', '--retries', '3', 'integer', false],
      ['command', 'build', null, null, false],
      ['command', 'deploy', null, null, false],
    ]);
  });

  it('harvests Go stdlib flag, pflag Var/P, and cobra.Command definitions', () => {
    const go = [
      'package main',
      '// flag.Int("ignored", 1, "comment")',
      'var port = flag.Int("port", 8080, "listen port")',
      'cmd.Flags().StringVarP(&host, "host", "H", "127.0.0.1", "bind host")',
      'var root = &cobra.Command{ Use: "serve [flags]", Short: "start" }',
    ].join('\n');

    const res = recognizeCodeCommandsAndFlags(go, 'go');
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('expected ok');
    expect(res.items.map((i) => [i.kind, i.name, i.value, i.valueType])).toEqual([
      ['flag', '--port', '8080', 'integer'],
      ['flag', '--host', '"127.0.0.1"', 'string'],
      ['flag', '-H', '"127.0.0.1"', 'string'],
      ['command', 'serve', null, null],
    ]);
  });

  it('harvests Rust clap Command::new, Arg::new builder, and #[arg] derive attributes while preserving lifetimes and nested comments', () => {
    const rs = [
      '/* outer /* nested Command::new("ignored") */ still comment */',
      'fn helper<\'a>(x: &\'a str) -> &\'a str { x }',
      'let cmd = Command::new("check").arg(Arg::new("p").long("port").short(\'p\').default_value("9000"));',
      '#[derive(Parser)]',
      'struct Opts {',
      '  #[arg(long, short, default_value_t = 4)]',
      '  pub max_jobs: usize,',
      '}',
    ].join('\n');

    const res = recognizeCodeCommandsAndFlags(rs, 'rust');
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('expected ok');
    expect(res.items.map((i) => [i.kind, i.name, i.value, i.valueType])).toEqual([
      ['command', 'check', null, null],
      ['flag', '--port', '"9000"', 'string'],
      ['flag', '-p', '"9000"', 'string'],
      ['flag', '--max-jobs', '4', 'integer'],
      ['flag', '-m', '4', 'integer'],
    ]);
  });

  it('returns unterminated parseFault on broken string or comment literals', () => {
    expect(recognizeCodeCommandsAndFlags('const x = "unclosed\n', 'javascript')).toEqual({ ok: false, parseFault: 'unterminated' });
    expect(recognizeCodeCommandsAndFlags('/* unclosed comment', 'rust')).toEqual({ ok: false, parseFault: 'unterminated' });
    expect(recognizeCodeCommandsAndFlags('x = "unclosed\n', 'python')).toEqual({ ok: false, parseFault: 'unterminated' });
  });

  it('handles quoted keys and multiline line/quote offsets in parseArgs and yargs (B2)', () => {
    const ts = [
      'parseArgs({',
      '  "options": {',
      '    "dry-run": { type: "boolean", short: "d", default: false },',
      "    'max-retries': { type: 'string', default: '3' },",
      '    verbose: { type: "boolean", "default": true, "short": "v" },',
      '  },',
      '});',
      'yargs.option("port", { "default": 8080, "alias": "p" });',
    ].join('\n');
    const res = recognizeCodeCommandsAndFlags(ts, 'javascript');
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('expected ok');
    expect(res.items.map((i) => [i.name, i.value, i.valueType, i.line, i.quote])).toEqual([
      ['--port', '8080', 'integer', 8, 'yargs.option("port", { "default": 8080, "alias": "p" });'],
      ['-p', '8080', 'integer', 8, 'yargs.option("port", { "default": 8080, "alias": "p" });'],
      ['--dry-run', 'false', 'boolean', 3, '"dry-run": { type: "boolean", short: "d", default: false },'],
      ['-d', 'false', 'boolean', 3, '"dry-run": { type: "boolean", short: "d", default: false },'],
      ['--max-retries', "'3'", 'string', 4, "'max-retries': { type: 'string', default: '3' },"],
      ['--verbose', 'true', 'boolean', 5, 'verbose: { type: "boolean", "default": true, "short": "v" },'],
      ['-v', 'true', 'boolean', 5, 'verbose: { type: "boolean", "default": true, "short": "v" },'],
    ]);
  });

  it('anchors Python @cli.command() defMatch and Rust #[arg(long)] fieldMatch to the immediately following declaration (B3)', () => {
    const py = [
      '@cli.command()',
      'def _private(): pass',
      'def unrelated_helper(): pass',
    ].join('\n');
    const rPy = recognizeCodeCommandsAndFlags(py, 'python');
    expect(rPy.ok).toBe(true);
    if (!rPy.ok) throw new Error('expected ok');
    expect(rPy.items).toEqual([]);

    const rs = [
      '#[arg(long)]',
      'struct Outer { other_field: u32 }',
    ].join('\n');
    const rRs = recognizeCodeCommandsAndFlags(rs, 'rust');
    expect(rRs.ok).toBe(true);
    if (!rRs.ok) throw new Error('expected ok');
    expect(rRs.items).toEqual([]);
  });

  it('ignores nested .short/.long calls inside Rust Arg::new argument expressions and excerpts >256-char code lines', () => {
    const rs = 'let a = Arg::new("x").long("verbose").help(get_help().short("x")).default_value("yes");';
    const rRs = recognizeCodeCommandsAndFlags(rs, 'rust');
    expect(rRs.ok).toBe(true);
    if (!rRs.ok) throw new Error('expected ok');
    expect(rRs.items.map((i) => [i.name, i.value])).toEqual([['--verbose', '"yes"']]);

    const longTs = `program.option("--long-help", "${'a'.repeat(300)}", 5);`;
    const rTs = recognizeCodeCommandsAndFlags(longTs, 'javascript');
    expect(rTs.ok).toBe(true);
    if (!rTs.ok) throw new Error('expected ok');
    expect(rTs.items).toHaveLength(1);
    expect(rTs.items[0]!.name).toBe('--long-help');
    expect(rTs.items[0]!.value).toBe('5');
    expect(rTs.items[0]!.quote.length).toBeLessThanOrEqual(256);
  });
});
