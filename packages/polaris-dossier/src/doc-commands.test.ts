import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  deriveDocCommandsAndFlags,
  DOC_COMMANDS_ROWS_LISTED,
  reconcileDocCommandsAndFlags,
  type CodeCliItem,
  type DocCommandDocumentReading,
  type DocCommandsAndFlags,
} from './doc-commands.js';
import { deriveDocsAndCode } from './doc-references.js';
import { GitObjectReadRefusal, type TreeEntry, type VerifiedBlob } from './git-object-reader.js';
import { buildDossierScreen, type DossierScreen } from './screen.js';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const POLICY_V2 = new Uint8Array(readFileSync(path.join(ROOT, '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json')));
const SUBJECT = { repository: 'repository:o-r', commit: 'a'.repeat(40) };
const BOTH = ['code-content', 'project-documentation'] as const;
const BLOB = 'b'.repeat(40);

let V2: DossierScreen;
beforeAll(() => {
  const load = buildDossierScreen(POLICY_V2, true, SUBJECT, 'public');
  if (!load.ok) throw new Error(load.why);
  V2 = load.screen;
});

function treeFixture(files: Record<string, string>, refuse: readonly string[] = []) {
  const entries: TreeEntry[] = Object.keys(files).sort().map((p) => ({ path: p, mode: '100644', type: 'blob', id: BLOB }));
  const read = async (p: string): Promise<VerifiedBlob> => {
    if (refuse.includes(p)) throw new GitObjectReadRefusal('corrupt-object', 'read refused', BLOB);
    const body = files[p];
    if (body === undefined) throw new Error(`unexpected path ${p}`);
    return { path: p, mode: '100644', id: BLOB, bytes: Buffer.from(body, 'utf8') };
  };
  return { entries, read };
}

function derived(res: DocCommandsAndFlags): Extract<DocCommandsAndFlags, { state: 'derived' }> {
  expect(res.state).toBe('derived');
  if (res.state !== 'derived') throw new Error('expected derived');
  return res;
}

describe('doc-commands: bidirectional reconciliation (R24 S3, syzygy-5dhm.121)', () => {
  it('reconciles disagrees, agrees, resolves, document-only, code-only, and unknown with disagrees ordered first', async () => {
    const f = treeFixture({
      'docs/cli.md': [
        '| Command | Description |',
        '| --- | --- |',
        '| `serve` | Run server |',
        '| `ghost` | Removed command |',
        '',
        '| Flag | Default | Description |',
        '| --- | --- | --- |',
        '| `--port` | `9000` | Listen port |',
        '| `--host` | `"127.0.0.1"` | Bind host |',
        '| `--dry-run` | - | Dry run |',
        '| `--no-code-default` | `5` | Unstated in code |',
        '| `--dyn-flag` | `10` | Dynamic in code |',
        '| `--removed-flag` | - | Removed |',
      ].join('\n'),
      'src/cli.ts': [
        'program.command("serve");',
        'program.command("undocumented");',
        'program.option("--port <n>", "Listen port", 8080);',
        'program.option("--host <h>", "Bind host", "127.0.0.1");',
        'program.option("--dry-run", "Dry run");',
        'program.option("--no-code-default <n>", "Unstated");',
        'program.option("--dyn-flag <n>", "Dynamic", computeDefault());',
        'program.option("--secret-switch", "Hidden flag");',
      ].join('\n'),
    });

    const res = derived(await deriveDocCommandsAndFlags({ entries: f.entries, screen: V2, consented: BOTH, read: f.read }));
    expect(res.docsComplete).toBe(true);
    expect(res.codeComplete).toBe(true);
    expect(res.unsupportedCodeFiles).toBe(0);
    expect(res.counts).toEqual({ disagrees: 1, agrees: 1, resolves: 2, documentOnly: 2, codeOnly: 2, unknown: 2 });

    // `disagrees` is ordered strictly first and carries BOTH doc and code lines.
    expect(res.rows[0]!.outcome).toBe('disagrees');
    expect(res.rows[0]!.name).toBe('--port');
    expect(res.rows[0]!.doc?.document).toBe('docs/cli.md');
    expect(res.rows[0]!.doc?.line).toBe(8);
    expect(res.rows[0]!.doc?.value).toBe('9000');
    expect(res.rows[0]!.code?.path).toBe('src/cli.ts');
    expect(res.rows[0]!.code?.line).toBe(3);
    expect(res.rows[0]!.code?.value).toBe('8080');

    const byKey = new Map(res.rows.map((r) => [`${r.kind}:${r.name}`, r]));
    expect(byKey.get('command:serve')?.outcome).toBe('resolves');
    expect(byKey.get('flag:--dry-run')?.outcome).toBe('resolves');
    expect(byKey.get('flag:--host')?.outcome).toBe('agrees');
    expect(byKey.get('command:ghost')?.outcome).toBe('document-only');
    expect(byKey.get('flag:--removed-flag')?.outcome).toBe('document-only');
    expect(byKey.get('command:undocumented')?.outcome).toBe('code-only');
    expect(byKey.get('flag:--secret-switch')?.outcome).toBe('code-only');
    expect(byKey.get('flag:--no-code-default')?.unknownReason).toBe('code-default-not-stated');
    expect(byKey.get('flag:--dyn-flag')?.unknownReason).toBe('code-value-not-literal');
  });

  it('enforces VIS-2 completeness: unsupported code language or unread doc keeps absent entries Unknown', async () => {
    const withC = treeFixture({
      'README.md': 'Pass `--missing` to run.',
      'src/cli.ts': 'program.command("serve");',
      'src/native.c': 'int main(void) { return 0; }\n',
    });
    const rC = derived(await deriveDocCommandsAndFlags({ entries: withC.entries, screen: V2, consented: BOTH, read: withC.read }));
    expect(rC.codeComplete).toBe(false);
    expect(rC.unsupportedCodeFiles).toBe(1);
    const missing = rC.rows.find((r) => r.name === '--missing')!;
    expect([missing.outcome, missing.epistemic, missing.unknownReason]).toEqual(['unknown', 'unknown', 'code-not-fully-read']);
    // `serve` is still code-only because all docs WERE read whole.
    expect(rC.rows.find((r) => r.name === 'serve')?.outcome).toBe('code-only');

    const unreadDoc = treeFixture({
      'README.md': 'No flags here.',
      'docs/broken.md': '```\nunclosed fence',
      'src/cli.ts': 'program.option("--hidden", "Hidden");',
    });
    const rDoc = derived(await deriveDocCommandsAndFlags({ entries: unreadDoc.entries, screen: V2, consented: BOTH, read: unreadDoc.read }));
    expect(rDoc.docsComplete).toBe(false);
    const hidden = rDoc.rows.find((r) => r.name === '--hidden')!;
    expect([hidden.outcome, hidden.epistemic, hidden.unknownReason]).toEqual(['unknown', 'unknown', 'docs-not-fully-read']);
  });

  it('keeps conflicting multiple code defaults Unknown (ambiguous-code-default) and reconciles consistent duplicates', () => {
    const docReadings: DocCommandDocumentReading[] = [{
      document: 'README.md',
      mentionedNames: ['--dup-conflict', '--dup-same'],
      tableRowsNotChecked: 0,
      inlineCuesNotChecked: 0,
      candidates: [
        { kind: 'flag', name: '--dup-conflict', rawValue: '80', valueType: 'integer', written: 'table', line: 3, quote: '| --dup-conflict | 80 |', quoteExcerpt: false, offset: 10 },
        { kind: 'flag', name: '--dup-same', rawValue: '80', valueType: 'integer', written: 'table', line: 4, quote: '| --dup-same | 80 |', quoteExcerpt: false, offset: 40 },
      ],
    }];
    const codeItems: CodeCliItem[] = [
      { kind: 'flag', name: '--dup-conflict', language: 'javascript', value: '80', valueType: 'integer', hasNonLiteralDefault: false, line: 1, quote: 'a', path: 'src/a.ts', blob: BLOB },
      { kind: 'flag', name: '--dup-conflict', language: 'javascript', value: '90', valueType: 'integer', hasNonLiteralDefault: false, line: 2, quote: 'b', path: 'src/b.ts', blob: BLOB },
      { kind: 'flag', name: '--dup-same', language: 'javascript', value: '80', valueType: 'integer', hasNonLiteralDefault: false, line: 3, quote: 'c', path: 'src/a.ts', blob: BLOB },
      { kind: 'flag', name: '--dup-same', language: 'javascript', value: '80', valueType: 'integer', hasNonLiteralDefault: false, line: 4, quote: 'd', path: 'src/b.ts', blob: BLOB },
    ];
    const res = derived(reconcileDocCommandsAndFlags({
      docReadings,
      docsComplete: true,
      codeItems,
      codeFilesRead: 2,
      codeFilesUnknown: 0,
      codeSecretPathsLeftOut: 0,
      unsupportedCodeFiles: 0,
      screen: V2,
    }));
    const conflict = res.rows.find((r) => r.name === '--dup-conflict')!;
    const same = res.rows.find((r) => r.name === '--dup-same')!;
    expect([conflict.outcome, conflict.unknownReason]).toEqual(['unknown', 'ambiguous-code-default']);
    expect(same.outcome).toBe('agrees');
  });

  it('refuses SEC-5 secret values/quotes on both sides and fails codeComplete closed when any code item is filtered', () => {
    const secretScreen = {
      screenBody: (text: string) => (text.includes('SECRET_TOKEN') ? 'secret-detector-match' as const : undefined),
    };
    const res = derived(reconcileDocCommandsAndFlags({
      docReadings: [{
        document: 'README.md',
        mentionedNames: ['--safe', '--doc-secret'],
        tableRowsNotChecked: 0,
        inlineCuesNotChecked: 0,
        candidates: [
          { kind: 'flag', name: '--doc-secret', rawValue: '"SECRET_TOKEN"', valueType: 'string', written: 'inline', line: 1, quote: 'SECRET_TOKEN', quoteExcerpt: false, offset: 0 },
          { kind: 'flag', name: '--safe', rawValue: null, valueType: null, written: 'code-span', line: 2, quote: '`--safe`', quoteExcerpt: false, offset: 20 },
        ],
      }],
      docsComplete: true,
      codeItems: [
        { kind: 'flag', name: '--code-secret', language: 'javascript', value: '"SECRET_TOKEN"', valueType: 'string', hasNonLiteralDefault: false, line: 1, quote: 'SECRET_TOKEN', path: 'src/a.ts', blob: BLOB },
      ],
      codeFilesRead: 1,
      codeFilesUnknown: 0,
      codeSecretPathsLeftOut: 0,
      unsupportedCodeFiles: 0,
      screen: secretScreen,
    }));
    expect(res.valuesLeftOut).toBe(2);
    expect(res.codeComplete).toBe(false);
    expect(JSON.stringify(res)).not.toContain('SECRET_TOKEN');
    // Because a code item was filtered, `--safe` cannot be called `document-only`.
    expect(res.rows.find((r) => r.name === '--safe')?.unknownReason).toBe('code-not-fully-read');
  });

  it('caps listed rows at DOC_COMMANDS_ROWS_LISTED while keeping exact counts and integrates through deriveDocsAndCode', async () => {
    const codeItems: CodeCliItem[] = Array.from({ length: DOC_COMMANDS_ROWS_LISTED + 5 }, (_, i) => ({
      kind: 'flag',
      name: `--flag-${String(i).padStart(4, '0')}`,
      language: 'javascript',
      value: null,
      valueType: null,
      hasNonLiteralDefault: false,
      line: i + 1,
      quote: `case "--flag-${i}":`,
      path: 'src/cli.ts',
      blob: BLOB,
    }));
    const capped = derived(reconcileDocCommandsAndFlags({
      docReadings: [],
      docsComplete: true,
      codeItems,
      codeFilesRead: 1,
      codeFilesUnknown: 0,
      codeSecretPathsLeftOut: 0,
      unsupportedCodeFiles: 0,
      screen: V2,
    }));
    expect(capped.rows).toHaveLength(DOC_COMMANDS_ROWS_LISTED);
    expect(capped.rowsNotListed).toBe(5);
    expect(capped.counts.codeOnly).toBe(DOC_COMMANDS_ROWS_LISTED + 5);

    const f = treeFixture({
      'README.md': 'Use `--port` (default: `9000`) and `startApp()`.',
      'src/cli.ts': 'export function startApp() {}\nprogram.option("--port <n>", "Port", 8080);\n',
    });
    const combined = await deriveDocsAndCode({ entries: f.entries, screen: V2, consented: BOTH, read: f.read, commandsAndFlags: true });
    expect(combined.state).toBe('derived');
    if (combined.state !== 'derived') throw new Error('expected derived');
    expect(combined.commandsAndFlags?.state).toBe('derived');
    if (combined.commandsAndFlags?.state !== 'derived') throw new Error('expected derived commands');
    expect(combined.commandsAndFlags.counts.disagrees).toBe(1);

    // Long >256-char code line is excerpted cleanly and preserves codeComplete: true.
    const longFixture = treeFixture({
      'README.md': 'Pass `--long-help` (default: `5`).',
      'src/cli.ts': `program.option("--long-help", "${'a'.repeat(300)}", 5);\n`,
    });
    const longCombined = await deriveDocsAndCode({ entries: longFixture.entries, screen: V2, consented: BOTH, read: longFixture.read, commandsAndFlags: true });
    expect(longCombined.state).toBe('derived');
    if (longCombined.state !== 'derived' || longCombined.commandsAndFlags?.state !== 'derived') throw new Error('expected derived');
    expect(longCombined.commandsAndFlags.codeComplete).toBe(true);
    expect(longCombined.commandsAndFlags.counts.agrees).toBe(1);
  });
});
