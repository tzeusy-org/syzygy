import { describe, expect, it } from 'vitest';
import { BRIEFS_NOT_REACHED, issuedBriefStatement } from './launch-statements.js';

describe('statements for stored runs and issued briefs', () => {
  it('each issued brief\'s statement, from whether that brief named a copy; the not-reached form init records (R-PDJA-33-SLICE-D-1 finding 5)', () => {
    expect(issuedBriefStatement({ role: 'authoring' }, true)).toEqual({ id: 'briefs/authoring', stage: 'brief or packet delivered', runClass: 'copy-class', reached: true, label: 'Inferred',
      text: 'The authoring brief Syzygy issued directed its session to work in the copy and not to read the operator\'s clone. Whether the session stayed in the copy is its own report [Inferred].' });
    expect(issuedBriefStatement({ role: 'inventory', session: 2 }, false)).toEqual({ id: 'briefs/inventory-2', stage: 'brief or packet delivered', runClass: 'no-copy', reached: true, label: 'Inferred',
      text: 'The inventory brief for session 2 Syzygy issued named the operator\'s clone as the run\'s clone, where its session is to work; whether the session worked there is its own report [Inferred]. No copy was made.' });
    expect(BRIEFS_NOT_REACHED).toEqual({ id: 'briefs', stage: 'brief or packet delivered', runClass: 'both', reached: false, label: 'Inferred', text: 'Syzygy issued no brief and delivered no packet.' });
  });
});
