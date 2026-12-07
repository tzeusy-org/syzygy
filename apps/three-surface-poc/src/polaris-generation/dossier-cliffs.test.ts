import { describe, expect, it } from 'vitest';
import type { LocalDerivedStructure, LocalInvariantsAndFailures, LocalLimitsAndDefaults } from '@syzygy/polaris-generation-core/live';
import { readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

// syzygy-5dhm.116 (REQ-polaris-generation-034 version 2.62): the cliffs reference page and its machine member. Inputs are built here;
// every expected string and count is a literal written from the requirement's words before the renderer ran.

const REV = 'c'.repeat(40);
// Version 2.101 (syzygy-5dhm.146): each row ends with its basis marker, linking to the table's basis note.
const BASIS = '<td class="row-basis"><a href="#basis-cliffs-units">limit-default 1, top-level-unit 1 · ccccccc · admitted files read</a></td>';
const BLOB = 'b'.repeat(40);
const POLICY = { policyId: 'POLARIS-DOSSIER-SCREENING-POLICY', policyVersion: '2.0.0', sha256: 'a'.repeat(64) };
const PAGE = 'reference/cliffs.html';

const derived: LocalDerivedStructure = {
  state: 'derived', revision: REV, recordRevision: REV, capturedAt: '2026-11-22T09:30:00.000Z', recordText: '{}\n', sha256: 'd'.repeat(64), currencyPolicy: null, unitsNotListed: 0,
  facts: [{ id: '_tree-root', fact: 'tree-root', rule: 'top-level-unit', ruleVersion: 1, epistemic: 'observed', unknownReason: null, path: '.', count: 1, to: null }],
  tree: { files: 1, rootFiles: 1, unitsListed: 0, unitFiles: 0, unitsNotListed: 0, secretPathsLeftOut: 0, submodules: 0 }, countsMatch: true,
};
const MEMBER: LocalLimitsAndDefaults = {
  format: 'polaris-dossier-limits-and-defaults/1', state: 'derived', screeningPolicy: POLICY, unitRule: { rule: 'top-level-unit', ruleVersion: 1 },
  recognizer: {
    rule: 'limit-default', ruleVersion: 1, candidates: 4, secretPathsLeftOut: 0, setApart: 0, observed: 2, unknown: 2, valuesLeftOut: 0, sequenceItemsNotRead: 3, rows: 3,
    files: [
      { path: 'setup.py', source: 'code', epistemic: 'observed', unknownReason: null, parseFault: null, rows: 2, valuesLeftOut: 0 },
      { path: 'chart/values.yaml', source: 'config', epistemic: 'observed', unknownReason: null, parseFault: null, rows: 1, valuesLeftOut: 0 },
      { path: 'redis.conf', source: 'config', epistemic: 'unknown', unknownReason: 'unknown-extraction-class', parseFault: null, rows: null, valuesLeftOut: null },
      { path: 'web/open.yaml', source: 'config', epistemic: 'unknown', unknownReason: 'unparsed', parseFault: 'outside-grammar', rows: null, valuesLeftOut: null },
    ],
    filesNotListed: 0,
  },
  units: [
    { unit: null, files: 1, constants: 2, entries: 0, valuesUnknown: 1 },
    { unit: 'chart', files: 1, constants: 0, entries: 1, valuesUnknown: 0 },
  ],
  unitsNotListed: 0,
  rows: [
    { id: '_limit-1', source: 'config', kind: 'entry', name: 'service.port', value: '8080', valueType: 'integer', path: 'chart/values.yaml', line: 3, unit: 'chart', blob: BLOB, quote: 'port: 8080', epistemic: 'observed', unknownReason: null },
    { id: '_limit-2', source: 'code', kind: 'max', name: 'MAX_NAME', value: '"<a>"', valueType: 'string', path: 'setup.py', line: 1, unit: null, blob: BLOB, quote: 'MAX_NAME = "<a>"', epistemic: 'observed', unknownReason: null },
    { id: '_limit-3', source: 'code', kind: 'timeout', name: 'READ_TIMEOUT', value: null, valueType: null, path: 'setup.py', line: 2, unit: null, blob: BLOB, quote: 'READ_TIMEOUT = compute()', epistemic: 'unknown', unknownReason: 'value-not-literal' },
  ],
  rowsNotListed: 0,
};
const site = (
  limitsAndDefaults: LocalLimitsAndDefaults | undefined, structure: LocalDerivedStructure | null = derived,
  invariantsAndFailures?: LocalInvariantsAndFailures,
) => {
  const input = readingInput();
  return renderLocalDossier({
    ...input,
    local: {
      ...input.local,
      ...(structure === null ? {} : { derivedStructure: structure }),
      ...(limitsAndDefaults === undefined ? {} : { limitsAndDefaults }),
      ...(invariantsAndFailures === undefined ? {} : { invariantsAndFailures }),
    },
  }).files;
};

describe('the cliffs reference page (version 2.62)', () => {
  it('renders a per-unit table, every listed row with its value, type, quoted line and evidence, and the Unknown files', () => {
    const page = site(MEMBER).get(PAGE)!;
    expect(page).toContain('<section id="cliffs" data-reading-level="1" data-topics=""><h1>Cliffs</h1>');
    expect(page).toContain('<p class="basis-note" id="basis-cliffs-units" data-basis-population="read">Basis of each count below: computed by Syzygy by rules limit-default version 1, top-level-unit version 1, '
      + `at revision ${REV}, over only the files the run&#39;s screen admits and the rule read whole, within its read limit; a withheld, secret, vendored or generated file, or one past the limit, is not read and adds nothing.</p>`);
    expect(page).toContain('<caption>Limits and defaults per unit, as counts of what the rule read: 2 units with a file read</caption>');
    expect(page).toContain('<tr><th scope="col">Unit</th><th scope="col">Files read</th><th scope="col">Constants</th><th scope="col">Configuration entries</th><th scope="col">Values Unknown</th><th scope="col">Basis</th></tr>');
    expect(page).toContain('<tr data-cliffs-unit="." data-epistemic="observed"><th scope="row">Repository root</th><td>1</td><td>2</td><td>0</td><td>1</td>' + BASIS + '</tr>');
    expect(page).toContain('<tr data-cliffs-unit="chart" data-epistemic="observed"><th scope="row">chart/</th><td>1</td><td>0</td><td>1</td><td>0</td>' + BASIS + '</tr>');
    expect(page).toContain('<li data-limit-id="_limit-2" data-epistemic="observed" data-limit-kind="max" data-limit-path="setup.py" data-limit-line="1" data-limit-value-type="string">'
      + 'MAX_NAME, a maximum constant, in setup.py at line 1: set to &quot;&lt;a&gt;&quot; (string). <q>MAX_NAME = &quot;&lt;a&gt;&quot;</q> <span class="derived-mark">Derived by Syzygy</span>'
      + `<span class="visually-hidden ev"> Evidence: label Observed; line 1 of setup.py, blob ${BLOB}, quoted exactly but for its leading and trailing spaces and tabs; the value as written, not evaluated; read by Syzygy by rule limit-default version 1 at revision ${REV}.</span></li>`);
    expect(page).not.toContain('<a>');
    expect(page).toContain('or that starts DEFAULT_ after any leading underscores, read from its one line in code only, wherever it stands (a keyword argument in a call and a macro a preprocessor condition disables among them)');
    expect(page).toContain('JSON, TOML and environment-file configuration, command-line flag defaults and values computed at run time are not read by this version, so a limit set only there is not on this page.');
    expect(page).toContain('service.port, a configuration entry, in chart/values.yaml at line 3: set to 8080 (integer). <q>port: 8080</q>');
    expect(page).toContain('<li data-limit-id="_limit-3" data-epistemic="unknown" data-limit-kind="timeout" data-limit-path="setup.py" data-limit-line="2" data-unknown-reason="mapping-coverage-absent">'
      + 'READ_TIMEOUT, a timeout constant, in setup.py at line 2: <q>READ_TIMEOUT = compute()</q> <span class="not-established">Not established.</span> What READ_TIMEOUT is set to is Unknown: no value form of rule limit-default version 1 reads what this line writes, and Syzygy evaluates nothing.</li>');
    // The root's rows come before chart's.
    expect(page.indexOf('_limit-2')).toBeLessThan(page.indexOf('_limit-1'));
    expect(page).toContain('<li data-epistemic="unknown" data-unknown-reason="excluded-content" data-cliffs-path="redis.conf" data-cliffs-file-reason="unknown-extraction-class"><span class="not-established">Not established.</span> redis.conf: which limits and defaults it sets is Unknown (unknown-extraction-class).</li>');
    expect(page).toContain('<li data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent" data-cliffs-path="web/open.yaml" data-cliffs-file-reason="unparsed, outside-grammar">');
    expect(page).toContain('limit-default: 4 candidate files; 2 read, 2 Unknown with no rows taken; 0 left out and not named, because a secret detector matches their path; 0 set apart as vendored or generated paths; 0 rows left out because the value checks refuse its line; 3 sequence items not read; 3 rows.');
    expect(page).toContain('<p class="cliffs-floor" data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent"><span class="not-established">Not established.</span> What 2 candidate files that were not read set is counted in no row, so each count is of the files read and never a total: a unit with no row may hold limits.</p>');
    expect(page).toContain('never that a limit is reached, enforced or right');
    expect(page).toContain('Show the evidence view');
    expect(page).not.toContain('<script');
    expect(page).not.toContain('href="https://');
    expect(page).not.toContain('href="setup.py');
  });

  it('links the page from the persistent navigation and names the member in the machine view', () => {
    const files = site(MEMBER);
    expect(files.get('index.html')).toContain(`<li><a href="sources/index.html">Sources</a></li><li><a href="${PAGE}">Cliffs</a></li>`);
    const machine = JSON.parse(files.get('machine.json')!) as { limitsAndDefaults: { page: string; state: string; rows: unknown[] } };
    expect([machine.limitsAndDefaults.page, machine.limitsAndDefaults.state, machine.limitsAndDefaults.rows.length]).toEqual([PAGE, 'derived', 3]);
  });

  it('follows the docs-and-code page when that is published', () => {
    const input = readingInput();
    const docsAndCode = { format: 'polaris-dossier-docs-and-code/1', state: 'unknown', why: 'the pinned tree could not be listed (corrupt-object)' } as const;
    const files = renderLocalDossier({ ...input, local: { ...input.local, derivedStructure: derived, docsAndCode, limitsAndDefaults: MEMBER } }).files;
    expect(files.get('index.html')).toContain('<li><a href="reference/docs-and-code.html">Docs and code</a></li><li><a href="reference/cliffs.html">Cliffs</a></li>');
  });

  it('says counts are never a total when files are left out for a secret path and none is Unknown', () => {
    if (MEMBER.state !== 'derived') throw new Error('fixture');
    const page = site({ ...MEMBER, recognizer: { ...MEMBER.recognizer, unknown: 0, secretPathsLeftOut: 1, files: MEMBER.recognizer.files.filter(f => f.epistemic !== 'unknown') } }).get(PAGE)!;
    expect(page).toContain('What 1 candidate file that was not read sets is counted in no row');
    expect(page).toContain('<li>Every candidate file not left out or set apart was read.</li>');
  });

  it('renders a row the member marks Unknown as Not established, whatever value it carries', () => {
    const page = site({ ...MEMBER, rows: [{ ...MEMBER.rows[2]!, value: '5', valueType: 'integer' }] }).get(PAGE)!;
    expect(page).toContain('What READ_TIMEOUT is set to is Unknown');
    expect(page).not.toContain('set to 5 (integer)');
  });

  it('gives a withheld class its own reason, and counts the Unknown files it does not list', () => {
    if (MEMBER.state !== 'derived') throw new Error('fixture');
    const withheld = { path: 'deploy/values.yaml', source: 'config', epistemic: 'unknown', unknownReason: 'class-not-consented', parseFault: null, rows: null, valuesLeftOut: null } as const;
    const page = site({ ...MEMBER, recognizer: { ...MEMBER.recognizer, unknown: 5, files: [...MEMBER.recognizer.files, withheld], filesNotListed: 2 } }).get(PAGE)!;
    expect(page).toContain('<li data-epistemic="unknown" data-unknown-reason="unconsented-source-or-provider" data-cliffs-path="deploy/values.yaml" data-cliffs-file-reason="class-not-consented">');
    expect(page).toContain('<li>2 more files whose limits are Unknown are counted and not listed.</li>');
  });

  it('refuses a file reason or a kind this version does not name', () => {
    if (MEMBER.state !== 'derived') throw new Error('fixture');
    const badFile = { ...MEMBER, recognizer: { ...MEMBER.recognizer, files: [{ ...MEMBER.recognizer.files[2]!, unknownReason: 'guessed' }] } };
    expect(() => site(badFile)).toThrow('cliffs: a file reason this version does not name');
    expect(() => site({ ...MEMBER, rows: [{ ...MEMBER.rows[0]!, kind: 'minimum' }] })).toThrow('cliffs: a kind this version does not name');
    expect(() => site({ ...MEMBER, rows: [{ ...MEMBER.rows[2]!, unknownReason: 'guessed' }] })).toThrow('cliffs: a row reason this version does not name');
  });

  it('states the member Unknown in words when the tree could not be listed', () => {
    const page = site({ format: 'polaris-dossier-limits-and-defaults/1', state: 'unknown', why: 'the pinned tree could not be listed (corrupt-object)' }).get(PAGE)!;
    expect(page).toContain(`<p class="derived-unknown" data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable"><span class="not-established">Not established.</span> Which limits and defaults the files at revision ${REV} set is Unknown at this render: the pinned tree could not be listed.</p>`);
  });

  it('renders no page, link or member without the limits member or a derived record, keeping those sites\' bytes', () => {
    const before = site(undefined);
    for (const files of [before, site(MEMBER, null)]) {
      expect(files.has(PAGE)).toBe(false);
      for (const [, text] of files) { expect(text).not.toContain('cliffs'); expect(text).not.toContain('limitsAndDefaults'); }
    }
    expect([...site(undefined)]).toEqual([...before]);
  });
});

const ENVELOPE: LocalInvariantsAndFailures = {
  format: 'polaris-dossier-invariants-and-failures/1', state: 'derived', screeningPolicy: POLICY, unitRule: { rule: 'top-level-unit', ruleVersion: 1 },
  recognizer: {
    assertionRule: { rule: 'assertion-call', ruleVersion: 1 },
    failureRule: { rule: 'failure-string', ruleVersion: 1 },
    candidates: 4, secretPathsLeftOut: 0, setApart: 0, observed: 2, unknown: 1, valuesLeftOut: 0, assertions: 2, failureStrings: 2,
    harvestStatus: { assertions: 'observed', failureStrings: 'observed' },
    unsupportedLanguages: [{ language: 'Ruby', files: 1, epistemic: 'unknown', unknownReason: 'no-language-call-list' }],
    files: [
      { path: 'main.py', language: 'python', epistemic: 'observed', unknownReason: null, parseFault: null, assertions: 1, failureStrings: 1, valuesLeftOut: 0 },
      { path: 'src/server.c', language: 'c', epistemic: 'observed', unknownReason: null, parseFault: null, assertions: 1, failureStrings: 1, valuesLeftOut: 0 },
      { path: 'src/bad.c', language: 'c', epistemic: 'unknown', unknownReason: 'unparsed', parseFault: 'unterminated', assertions: null, failureStrings: null, valuesLeftOut: null },
    ],
    filesNotListed: 0,
  },
  units: [
    { unit: null, files: 1, assertions: 1, failureStrings: 1, byFailureKind: { error: 1, panic: 0, log: 0, 'error-enum': 0 } },
    { unit: 'src', files: 1, assertions: 1, failureStrings: 1, byFailureKind: { error: 0, panic: 1, log: 0, 'error-enum': 0 } },
  ],
  unitsNotListed: 0,
  assertions: [
    { id: '_assertion-1', language: 'python', call: 'assert', matchRule: 'closed-list', path: 'main.py', line: 1, unit: null, blob: BLOB, quote: 'assert x > 0', epistemic: 'observed' },
    { id: '_assertion-2', language: 'c', call: 'serverAssert', matchRule: 'assert-name-pattern', path: 'src/server.c', line: 5, unit: 'src', blob: BLOB, quote: 'serverAssert(n > 0);', epistemic: 'observed' },
  ],
  assertionsNotListed: 0,
  failureStrings: [
    { id: '_failure-1', language: 'python', kind: 'error', call: 'ValueError', message: 'bad <arg>', path: 'main.py', line: 2, unit: null, blob: BLOB, quote: 'raise ValueError("bad <arg>")', epistemic: 'observed' },
    { id: '_failure-2', language: 'c', kind: 'panic', call: 'serverPanic', message: 'corrupt state', path: 'src/server.c', line: 9, unit: 'src', blob: BLOB, quote: 'serverPanic("corrupt state");', epistemic: 'observed' },
  ],
  failureStringsNotListed: 0,
};

describe('invariants and failure strings on the cliffs reference page (syzygy-5dhm.117)', () => {
  it('renders per-unit counts with basis, verified assertion and failure rows, unsupported languages and Unknown files, and publishes machine.json', () => {
    const files = site(MEMBER, derived, ENVELOPE);
    const page = files.get(PAGE)!;
    expect(page).toContain('<section id="invariants-and-failures"><h2>Invariants and failure strings</h2>');
    expect(page).toContain('id="basis-envelope-units"');
    expect(page).toContain('<td class="row-basis"><a href="#basis-envelope-units">assertion-call 1, failure-string 1, top-level-unit 1 · ccccccc · admitted files read</a></td>');
    expect(page).toContain('data-unsupported-language="Ruby"');
    expect(page).toContain('Ruby (1 file): no closed assertion or failure-string call-name list exists for this language in version 1, so its invariants and failure strings are Unknown.');
    expect(page).toContain('data-assertion-id="_assertion-1"');
    expect(page).toContain('data-assertion-id="_assertion-2"');
    expect(page).toContain('data-failure-id="_failure-1"');
    expect(page).toContain('<code>bad &lt;arg&gt;</code>');
    expect(page).not.toContain('<arg>');
    expect(page).toContain('data-envelope-path="src/bad.c" data-envelope-file-reason="unparsed, unterminated"');
    expect(page).toContain('What 2 candidate files that were not read write is counted in no row');
    expect(page).not.toContain('<script');
    const machine = JSON.parse(files.get('machine.json')!) as { invariantsAndFailures: { page: string; state: string; assertions: unknown[]; failureStrings: unknown[] } };
    expect([machine.invariantsAndFailures.page, machine.invariantsAndFailures.state, machine.invariantsAndFailures.assertions.length, machine.invariantsAndFailures.failureStrings.length])
      .toEqual([PAGE, 'derived', 2, 2]);
  });

  it('distinguishes clean none-found from Unknown when zero rows are listed, and handles state unknown', () => {
    if (ENVELOPE.state !== 'derived') throw new Error('fixture');
    const cleanEmpty: LocalInvariantsAndFailures = {
      ...ENVELOPE,
      recognizer: { ...ENVELOPE.recognizer, unknown: 0, assertions: 0, failureStrings: 0, unsupportedLanguages: [], harvestStatus: { assertions: 'none-found', failureStrings: 'none-found' }, files: ENVELOPE.recognizer.files.filter((f) => f.epistemic === 'observed') },
      assertions: [], failureStrings: [],
    };
    const pClean = site(MEMBER, derived, cleanEmpty).get(PAGE)!;
    expect(pClean).toContain('None found in the 2 supported source files read by rule assertion-call version 1.');
    expect(pClean).toContain('None found in the 2 supported source files read by rule failure-string version 1.');

    const incompleteEmpty: LocalInvariantsAndFailures = {
      ...ENVELOPE,
      recognizer: { ...ENVELOPE.recognizer, assertions: 0, failureStrings: 0, harvestStatus: { assertions: 'unknown', failureStrings: 'unknown' } },
      assertions: [], failureStrings: [],
    };
    const pInc = site(MEMBER, derived, incompleteEmpty).get(PAGE)!;
    expect(pInc).toContain('No assertion was listed, and coverage is incomplete (2 read, 2 not read), so whether assertions exist is Unknown.');
    expect(pInc).toContain('No failure string was listed, and coverage is incomplete (2 read, 2 not read), so whether failure strings exist is Unknown.');

    const refusedOnlyEmpty: LocalInvariantsAndFailures = {
      ...ENVELOPE,
      recognizer: {
        ...ENVELOPE.recognizer,
        unknown: 0,
        secretPathsLeftOut: 0,
        unsupportedLanguages: [],
        valuesLeftOut: 1,
        assertions: 0,
        failureStrings: 0,
        harvestStatus: { assertions: 'unknown', failureStrings: 'unknown' },
        files: ENVELOPE.recognizer.files.filter((f) => f.epistemic === 'observed'),
      },
      assertions: [],
      failureStrings: [],
    };
    const pRefused = site(MEMBER, derived, refusedOnlyEmpty).get(PAGE)!;
    expect(pRefused).toContain('1 row whose text failed the value or secret checks was left out, so each count is of the files read and never a total.');
    expect(pRefused).toContain('No assertion was listed, and coverage is incomplete (2 read, 0 not read, 1 row left out by value checks), so whether assertions exist is Unknown.');
    expect(pRefused).toContain('No failure string was listed, and coverage is incomplete (2 read, 0 not read, 1 row left out by value checks), so whether failure strings exist is Unknown.');

    const pUnk = site(MEMBER, derived, { format: 'polaris-dossier-invariants-and-failures/1', state: 'unknown', why: 'the pinned tree could not be listed (corrupt-object)' }).get(PAGE)!;
    expect(pUnk).toContain(`Which assertion calls and failure strings the files at revision ${REV} write is Unknown at this render: the pinned tree could not be listed.`);
  });

  it('refuses unrecognized failure kinds, match rules or file reasons', () => {
    if (ENVELOPE.state !== 'derived') throw new Error('fixture');
    expect(() => site(MEMBER, derived, { ...ENVELOPE, failureStrings: [{ ...ENVELOPE.failureStrings[0]!, kind: 'guessed' }] })).toThrow('invariants-and-failures: a failure kind this version does not name');
    expect(() => site(MEMBER, derived, { ...ENVELOPE, assertions: [{ ...ENVELOPE.assertions[0]!, matchRule: 'guessed' }] })).toThrow('invariants-and-failures: an assertion match rule this version does not name');
    expect(() => site(MEMBER, derived, { ...ENVELOPE, recognizer: { ...ENVELOPE.recognizer, files: [{ ...ENVELOPE.recognizer.files[2]!, unknownReason: 'guessed' }] } })).toThrow('invariants-and-failures: a file reason this version does not name');
  });

  it('leaves existing cliffs bytes untouched when invariantsAndFailures is absent', () => {
    const without = site(MEMBER, derived);
    expect(without.get(PAGE)).not.toContain('invariants-and-failures');
    expect(JSON.parse(without.get('machine.json')!) as Record<string, unknown>).not.toHaveProperty('invariantsAndFailures');
  });
});
