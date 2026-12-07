import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { deriveDocConfigDefaults, reconcileDocConfigDefaults, type DocConfigDefaults } from './doc-config.js';
import { deriveDocsAndCode, type DocsAndCode } from './doc-references.js';
import type { VerifiedBlob } from './git-object-reader.js';
import { deriveLimits, limitsUnknown, type LimitsAndDefaults } from './limits.js';
import { buildDossierScreen, type DossierScreen } from './screen.js';

// syzygy-5dhm.120 (R24 slice 2): bidirectional reconciliation of configuration keys and stated defaults against limits-and-defaults.
// Planted secret values are fake and assembled from pieces.

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const POLICY_V2 = new Uint8Array(readFileSync(path.join(ROOT, '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json')));
const SUBJECT = { repository: 'repository:o-r', commit: 'a'.repeat(40) };
const SECRET_VALUE = ['gh', 'p_', 'k'.repeat(36)].join('');
const BOTH = ['code-content', 'project-documentation'];

let V2: DossierScreen;
beforeAll(() => {
  const load = buildDossierScreen(POLICY_V2, true, SUBJECT, 'public');
  if (!load.ok) throw new Error(load.why);
  V2 = load.screen;
});

const idOf = (p: string): string => createHash('sha1').update(p).digest('hex');
type Tree = Record<string, string | { readonly mode: string }>;

function makeFixture(tree: Tree) {
  const entries = Object.entries(tree).map(([p, v]) => ({ path: p, mode: typeof v === 'object' ? v.mode : '100644', id: idOf(p) }));
  const read = async (p: string): Promise<VerifiedBlob> => ({
    path: p, mode: '100644', id: idOf(p), bytes: new TextEncoder().encode(tree[p] as string),
  });
  const readMany = async (paths: readonly string[]): Promise<readonly VerifiedBlob[]> => Promise.all(paths.map(read));
  return { entries, read, readMany };
}

const derivedCfg = (m: DocConfigDefaults) => {
  if (m.state !== 'derived') throw new Error(`expected derived configDefaults, got ${m.why}`);
  return m;
};
const derivedDocs = (m: DocsAndCode) => {
  if (m.state !== 'derived') throw new Error(`expected derived docsAndCode, got ${m.why}`);
  return m;
};

describe('doc-default v1: bidirectional reconciliation', () => {
  it('finds planted default mismatches (disagrees with both lines), matching defaults (agrees), code-only, document-only, and Unknown', async () => {
    const tree: Tree = {
      'README.md': [
        '# Configuration',
        '',
        '| Key | Default | Notes |',
        '| --- | --- | --- |',
        '| `service.port` | `9090` | Planted mismatch vs 8080 |',
        '| `replicaCount` | `2` | Matches values.yaml |',
        '| `GHOST_KEY` | `42` | Absent from code |',
        '',
        'Also `MAX_RETRIES` (default: `10`), `DEFAULT_HOST` (default: `localhost`), `MAX_SIZE` (default: `1024`), `BUF_LIMIT` (default: `1048576`), `READ_TIMEOUT` (default: `30s`), and `MAX_WORKERS` (default: number of CPUs).',
        'Note: `DOCUMENTED_NO_DEFAULT` is mentioned here without a default.',
      ].join('\n'),
      'charts/app/values.yaml': [
        'replicaCount: 2',
        'service:',
        '  port: 8080',
        '  undocumentedKey: true',
      ].join('\n'),
      'src/net.py': [
        'MAX_RETRIES = 5',
        'DEFAULT_HOST = "localhost"',
        'MAX_SIZE = size_of()',
        'BUF_LIMIT = 1 << 20',
        'READ_TIMEOUT = 30',
        'MAX_WORKERS = 4',
        'DOCUMENTED_NO_DEFAULT = 1',
        'SECRET_CODE_ONLY_LIMIT = 99',
      ].join('\n'),
    };
    const f = makeFixture(tree);
    const limits = await deriveLimits({ entries: f.entries, screen: V2, consented: BOTH, readMany: f.readMany });
    const docs = derivedDocs(await deriveDocsAndCode({ entries: f.entries, screen: V2, consented: BOTH, read: f.read, limits }));
    const cfg = derivedCfg(docs.configurationDefaults!);

    // Standalone driver produces the exact same reconciliation (A-384).
    const standalone = derivedCfg(await deriveDocConfigDefaults({ entries: f.entries, screen: V2, consented: BOTH, read: f.read, limits }));
    expect(standalone).toEqual(cfg);

    expect([cfg.docsComplete, cfg.codeComplete]).toEqual([true, true]);
    expect(cfg.counts).toEqual({ agrees: 2, disagrees: 2, documentOnly: 1, codeOnly: 2, unknown: 4 });

    // Disagrees rows come FIRST and carry BOTH document line and code line!
    const disagrees = cfg.rows.filter((r) => r.outcome === 'disagrees');
    expect(disagrees.map((r) => [r.key, r.doc?.document, r.doc?.line, r.doc?.value, r.code?.path, r.code?.line, r.code?.value])).toEqual([
      ['MAX_RETRIES', 'README.md', 9, '10', 'src/net.py', 1, '5'],
      ['service.port', 'README.md', 5, '9090', 'charts/app/values.yaml', 3, '8080'],
    ]);
    expect(disagrees[0]!.doc!.quote).toContain('`MAX_RETRIES` (default: `10`)');
    expect(disagrees[0]!.code!.quote).toBe('MAX_RETRIES = 5');
    expect(disagrees[1]!.doc!.quote).toBe('| `service.port` | `9090` | Planted mismatch vs 8080 |');
    expect(disagrees[1]!.code!.quote).toBe('port: 8080');
    expect(cfg.rows.slice(0, 2).map((r) => r.outcome)).toEqual(['disagrees', 'disagrees']);

    // Code-only rows: undocumented keys only (DOCUMENTED_NO_DEFAULT is NOT code-only!).
    const codeOnly = cfg.rows.filter((r) => r.outcome === 'code-only');
    expect(codeOnly.map((r) => [r.key, r.code?.path, r.code?.line, r.code?.value])).toEqual([
      ['SECRET_CODE_ONLY_LIMIT', 'src/net.py', 8, '99'],
      ['service.undocumentedKey', 'charts/app/values.yaml', 4, 'true'],
    ]);

    // Document-only row.
    const docOnly = cfg.rows.filter((r) => r.outcome === 'document-only');
    expect(docOnly.map((r) => [r.key, r.doc?.document, r.doc?.line, r.doc?.value, r.code])).toEqual([
      ['GHOST_KEY', 'README.md', 7, '42', null],
    ]);

    // Agrees rows carry both lines.
    const agrees = cfg.rows.filter((r) => r.outcome === 'agrees');
    expect(agrees.map((r) => [r.key, r.doc?.line, r.doc?.value, r.code?.path, r.code?.line, r.code?.value])).toEqual([
      ['DEFAULT_HOST', 9, 'localhost', 'src/net.py', 2, '"localhost"'],
      ['replicaCount', 6, '2', 'charts/app/values.yaml', 1, '2'],
    ]);

    // Unknown rows carry exact reasons.
    const unknown = cfg.rows.filter((r) => r.outcome === 'unknown');
    expect(unknown.map((r) => [r.key, r.unknownReason])).toEqual([
      ['BUF_LIMIT', 'expression-not-evaluated'],
      ['MAX_SIZE', 'code-value-not-literal'],
      ['MAX_WORKERS', 'doc-value-not-literal'],
      ['READ_TIMEOUT', 'incompatible-value-types'],
    ]);
  });

  it('keeps conflicting multiple code defaults Unknown (ambiguous-code-default) and allows identical multiple definitions', async () => {
    const tree: Tree = {
      'README.md': '`service.port` (default: `8080`), `MAX_SAME` (default: `5`), `MAX_DIFF` (default: `7`).\n',
      'a/values.yaml': 'service:\n  port: 8080\n',
      'b/values.yaml': 'service:\n  port: 9090\n',
      'a/lim.py': 'MAX_SAME = 5\nMAX_DIFF = 3\n',
      'b/lim.py': 'MAX_SAME = 5\nMAX_DIFF = 3\n',
    };
    const f = makeFixture(tree);
    const limits = await deriveLimits({ entries: f.entries, screen: V2, consented: BOTH, readMany: f.readMany });
    const cfg = derivedCfg(await deriveDocConfigDefaults({ entries: f.entries, screen: V2, consented: BOTH, read: f.read, limits }));
    expect(cfg.rows.map((r) => [r.key, r.outcome, r.unknownReason])).toEqual([
      ['MAX_DIFF', 'disagrees', null],
      ['service.port', 'unknown', 'ambiguous-code-default'],
      ['MAX_SAME', 'agrees', null],
    ]);
  });

  it('keeps absent keys Unknown when either documents or code/config files were not fully read (VIS-2)', async () => {
    // Incomplete code/config: redis.conf is excluded as unknown-extraction-class by policy v2.
    const tree1: Tree = {
      'README.md': '`GHOST_KEY` (default: `1`).\n',
      'redis.conf': 'maxmemory 2gb\n',
    };
    const f1 = makeFixture(tree1);
    const limits1 = await deriveLimits({ entries: f1.entries, screen: V2, consented: BOTH, readMany: f1.readMany });
    const cfg1 = derivedCfg(await deriveDocConfigDefaults({ entries: f1.entries, screen: V2, consented: BOTH, read: f1.read, limits: limits1 }));
    expect([cfg1.docsComplete, cfg1.codeComplete]).toEqual([true, false]);
    expect(cfg1.counts).toEqual({ agrees: 0, disagrees: 0, documentOnly: 0, codeOnly: 0, unknown: 1 });
    expect(cfg1.rows.map((r) => [r.key, r.outcome, r.unknownReason])).toEqual([['GHOST_KEY', 'unknown', 'code-not-fully-read']]);

    // Incomplete docs: docs/open.md has an unclosed fence.
    const tree2: Tree = {
      'README.md': 'Hello.\n',
      'docs/open.md': '```\nunclosed\n',
      'src/net.py': 'MAX_ONLY = 3\n',
    };
    const f2 = makeFixture(tree2);
    const limits2 = await deriveLimits({ entries: f2.entries, screen: V2, consented: BOTH, readMany: f2.readMany });
    const cfg2 = derivedCfg(await deriveDocConfigDefaults({ entries: f2.entries, screen: V2, consented: BOTH, read: f2.read, limits: limits2 }));
    expect([cfg2.docsComplete, cfg2.codeComplete]).toEqual([false, true]);
    expect(cfg2.counts).toEqual({ agrees: 0, disagrees: 0, documentOnly: 0, codeOnly: 0, unknown: 1 });
    expect(cfg2.rows.map((r) => [r.key, r.outcome, r.unknownReason])).toEqual([['MAX_ONLY', 'unknown', 'docs-not-fully-read']]);
  });

  it('fails closed under SEC-5: secret-bearing defaults, denied paths, and active content never leak', async () => {
    const tree: Tree = {
      'README.md': '`MAX_OK` (default: `2`).\n',
      'docs/secret.md': `\`DEFAULT_TOKEN\` (default: \`"${SECRET_VALUE}"\`).\n`,
      [`keys/${SECRET_VALUE}/k.md`]: '`MAX_OK` (default: `9`).\n',
      'values.yaml': 'note: <script>alert(1)</script>\nport: 8080\n',
      'src/ok.py': `MAX_OK = 5\n`,
      'src/secret.py': `DEFAULT_TOKEN = "${SECRET_VALUE}"\n`,
    };
    const f = makeFixture(tree);
    const limits = await deriveLimits({ entries: f.entries, screen: V2, consented: BOTH, readMany: f.readMany });
    const docs = derivedDocs(await deriveDocsAndCode({ entries: f.entries, screen: V2, consented: BOTH, read: f.read, limits }));
    const cfg = derivedCfg(docs.configurationDefaults!);

    expect(cfg.rows.map((r) => [r.key, r.outcome])).toEqual([['MAX_OK', 'disagrees']]);
    expect([cfg.docsComplete, cfg.codeComplete]).toEqual([false, false]);
    const serialized = JSON.stringify(docs);
    expect(serialized).not.toContain(SECRET_VALUE);
    expect(serialized).not.toContain('keys/');
    expect(serialized).not.toContain('<script>');

    // Defensive check in reconciler itself: even if a synthetic reading or limit row carries a secret, reconciler leaves it out.
    const synthLimits: LimitsAndDefaults = {
      ...(limits.state === 'derived' ? limits : (() => { throw new Error('expected derived'); })()),
      rows: [
        {
          id: '_limit-1', source: 'code', kind: 'default', name: 'DEFAULT_TOKEN', value: `"${SECRET_VALUE}"`, valueType: 'string',
          path: 'src/x.py', line: 1, unit: 'src', blob: idOf('src/x.py'), quote: `DEFAULT_TOKEN = "${SECRET_VALUE}"`,
          epistemic: 'observed', unknownReason: null,
        },
      ],
    };
    const defCfg = derivedCfg(reconcileDocConfigDefaults({
      readings: [{
        document: 'README.md',
        candidates: [{ key: 'DEFAULT_TOKEN', rawValue: `"${SECRET_VALUE}"`, valueType: 'string', written: 'inline', line: 1, quote: `\`DEFAULT_TOKEN\` (default: "${SECRET_VALUE}")`, quoteExcerpt: false, offset: 0 }],
        mentionedKeys: ['DEFAULT_TOKEN'],
        tableRowsNotChecked: 0,
        inlineCuesNotChecked: 0,
      }],
      docsComplete: true,
      limits: synthLimits,
      screen: V2,
    }));
    expect(defCfg.valuesLeftOut).toBe(2);
    expect(defCfg.rows).toEqual([]);
    expect(JSON.stringify(defCfg)).not.toContain(SECRET_VALUE);
  });

  it('orders disagrees before agrees so listing limits never hide a disagreement, and propagates limitsUnknown', () => {
    const unknownRes = reconcileDocConfigDefaults({
      readings: [], docsComplete: true, limits: limitsUnknown('corrupt-object'), screen: V2,
    });
    expect(unknownRes).toEqual({ state: 'unknown', why: 'the pinned tree could not be listed (corrupt-object)' });

    const limitRows = Array.from({ length: 2002 }, (_, i) => ({
      id: `_limit-${i + 1}`, source: 'code' as const, kind: 'max' as const, name: `MAX_K_${String(i).padStart(4, '0')}`,
      value: '10', valueType: 'integer' as const, path: 'src/a.py', line: i + 1, unit: 'src', blob: idOf('src/a.py'),
      quote: `MAX_K_${String(i).padStart(4, '0')} = 10`, epistemic: 'observed' as const, unknownReason: null,
    }));
    const candidates = limitRows.map((r, i) => ({
      key: r.name, rawValue: i >= 2000 ? '99' : '10', valueType: 'integer' as const, written: 'table' as const,
      line: i + 1, quote: `| \`${r.name}\` | \`${i >= 2000 ? '99' : '10'}\` |`, quoteExcerpt: false, offset: i * 10,
    }));
    const synthLimits: LimitsAndDefaults = {
      format: 'polaris-dossier-limits-and-defaults/1', state: 'derived',
      screeningPolicy: { policyId: V2.policyId, policyVersion: V2.policyVersion, sha256: V2.policySha256 },
      unitRule: { rule: 'top-level-unit', ruleVersion: 1 },
      recognizer: { rule: 'limit-default', ruleVersion: 1, candidates: 1, secretPathsLeftOut: 0, setApart: 0, observed: 1, unknown: 0, valuesLeftOut: 0, sequenceItemsNotRead: 0, rows: 2002, files: [], filesNotListed: 0 },
      units: [{ unit: 'src', files: 1, constants: 2002, entries: 0, valuesUnknown: 0 }], unitsNotListed: 0,
      rows: limitRows, rowsNotListed: 0,
    };
    const cfg = derivedCfg(reconcileDocConfigDefaults({
      readings: [{ document: 'README.md', candidates, mentionedKeys: limitRows.map((r) => r.name), tableRowsNotChecked: 0, inlineCuesNotChecked: 0 }],
      docsComplete: true, limits: synthLimits, screen: V2,
    }));
    expect(cfg.counts).toEqual({ agrees: 2000, disagrees: 2, documentOnly: 0, codeOnly: 0, unknown: 0 });
    expect(cfg.rows.length).toBe(2000);
    expect(cfg.rowsNotListed).toBe(2);
    expect(cfg.rows.slice(0, 2).map((r) => [r.id, r.key, r.outcome])).toEqual([
      ['_docdef-1', 'MAX_K_2000', 'disagrees'],
      ['_docdef-2', 'MAX_K_2001', 'disagrees'],
    ]);
  });
});
