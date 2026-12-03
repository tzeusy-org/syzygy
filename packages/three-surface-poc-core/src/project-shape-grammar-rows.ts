import { isRecord } from '@syzygy/support';

import type { ProjectShapeProfile } from './project-shape-profile.js';
import type { PillarKey, SourceRule } from './project-shape-profile-vocabulary.js';

export type ProjectShapeGrammarRow = ProjectShapeProfile['grammarRows'][number];

export function grammarRowsFor(
  profile: Pick<ProjectShapeProfile, 'grammarRows'>,
  source: { readonly rule?: SourceRule | undefined; readonly pillar?: PillarKey | undefined; readonly relativePath?: string | undefined },
): readonly ProjectShapeGrammarRow[] {
  return profile.grammarRows.filter(({ source: row }) =>
    isRecord(row) && row.rule === source.rule
    && (!('pillar' in row) || row.pillar === source.pillar)
    && (!('relativePath' in row) || row.relativePath === source.relativePath)
  );
}
