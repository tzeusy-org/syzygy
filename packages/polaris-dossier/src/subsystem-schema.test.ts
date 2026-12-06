import { checkShape } from '@syzygy/polaris-generation-core/live';
import { describe, expect, it } from 'vitest';
import { collectBlocks, collectCitations } from './check-derive.js';
import { draftSchemaDocument, subsystemDraftSchema } from './draft-schema.js';

// syzygy-fnry.10 (REQ-polaris-generation-034 version 2.100): draft schema v31's `subsystems` member, its claim blocks and its citations.
// Expected paths and versions are literals.

const V30 = 'polaris-dossier-local-draft-v30';
const V31 = 'polaris-dossier-local-draft-v31';
const REV = '498ecd0d6d007db11ddb3aea9428552598a78622';
const parameters = { pinnedRevision: REV, maxQuestions: 2 };
const cite = (id: string, path: string) => ({ id, path, startLine: 1, endLine: 2 });
const block = (id: string, path = 'libs/cli/src/main.ts') => ({ id, label: 'inferred', basis: 'source', text: 'The command line.', citations: [cite(`${id}-c`, path)], quotations: [] });
const card = (n = 1) => ({ subsystem: 'subsystem-2', summary: block('cli-summary'), responsibilities: Array.from({ length: n }, (_, i) => block(`cli-r${i + 1}`)) });

describe('draft schema v31 (version 2.100)', () => {
  const { root, defs } = subsystemDraftSchema(parameters);
  const member = (root as unknown as { properties: Record<string, Parameters<typeof checkShape>[0]['root']> }).properties['subsystems']!;
  const shape = (value: unknown) => checkShape({ root: member, defs }, value).map((fault) => fault.path);

  it('requires `subsystems` in v31 alone, and pins v31', () => {
    const v31 = JSON.parse(JSON.stringify(draftSchemaDocument(parameters, V31)));
    const v30 = JSON.parse(JSON.stringify(draftSchemaDocument(parameters, V30)));
    expect(v31.required).toContain('subsystems');
    expect(v31.properties.schemaVersion.const ?? v31.properties.schemaVersion.enum).toEqual(expect.anything());
    expect(JSON.stringify(v31.properties.schemaVersion)).toContain(V31);
    expect(v30.required).not.toContain('subsystems');
    expect(Object.keys(v30.properties)).not.toContain('subsystems');
    expect(JSON.stringify(v31.properties.subsystems)).toContain('deferred-by-budget');
  });

  it('accepts a card with one to six responsibilities and a budget deferral', () => {
    expect(shape({ cards: [card(1)], deferred: [{ subsystem: 'subsystem-1', reason: 'deferred-by-budget' }] })).toEqual([]);
    expect(shape({ cards: [card(6)], deferred: [] })).toEqual([]);
    expect(shape({ cards: [], deferred: [] })).toEqual([]);
  });

  it('refuses no responsibility, seven, another reason, an extra member and a missing list', () => {
    expect(shape({ cards: [card(0)], deferred: [] })).toEqual(['$.cards[0].responsibilities']);
    expect(shape({ cards: [card(7)], deferred: [] })).toEqual(['$.cards[0].responsibilities']);
    expect(shape({ cards: [], deferred: [{ subsystem: 'subsystem-1', reason: 'not-read' }] })).toEqual(['$.deferred[0].reason']);
    expect(shape({ cards: [{ ...card(1), note: 'free text' }], deferred: [] })).toEqual(['$.cards[0].note']);
    expect(shape({ cards: [] })).toEqual(['$.deferred']);
  });

  it('reads a v31 card\'s summary and responsibilities as claim blocks, and a v30 draft\'s `subsystems` as nothing', () => {
    const v31 = { schemaVersion: V31, subsystems: { cards: [card(2)], deferred: [] } };
    expect(collectBlocks(v31).map((b) => b.at)).toEqual(['$.subsystems.cards[0].summary', '$.subsystems.cards[0].responsibilities[0]', '$.subsystems.cards[0].responsibilities[1]']);
    expect(collectBlocks({ ...v31, schemaVersion: V30 })).toEqual([]);
    expect(collectCitations(v31).map(({ at }) => at)).toEqual([
      '$.subsystems.cards[0].summary.citations[0]', '$.subsystems.cards[0].responsibilities[0].citations[0]', '$.subsystems.cards[0].responsibilities[1].citations[0]',
    ]);
    expect(collectCitations({ ...v31, schemaVersion: V30 })).toEqual([]);
  });
});
