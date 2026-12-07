export type LaunchStageName = 'identifier named' | 'copy step started' | 'commit pinned' | 'question asked' | 'brief or packet delivered';
export type StatementClass = 'copy-class' | 'no-copy' | 'both';
export type RunClass = 'copy-class' | 'no-copy';

export interface LaunchStatement {
  readonly id: string;
  /** The stage the statement needs, or null for a statement the stage rule does not govern. */
  readonly stage: LaunchStageName | null;
  readonly runClass: StatementClass | null;
  /** Whether the run reached the stage; false: the statement says it was not reached and states nothing of the thing itself. */
  readonly reached: boolean;
  readonly label: 'Inferred';
  readonly text: string;
}

const statement = (id: string, stage: LaunchStageName | null, runClass: StatementClass | null, reached: boolean, text: string): LaunchStatement =>
  ({ id, stage, runClass, reached, label: 'Inferred', text });

const BRIEF_STAGE = 'brief or packet delivered' as const;

/** The brief-or-packet stage before a brief was issued, as recorded by the historical launcher. */
export const BRIEFS_NOT_REACHED: LaunchStatement = statement('briefs', BRIEF_STAGE, 'both', false, 'Syzygy issued no brief and delivered no packet.');

/** The statement a brief's own record stores when Syzygy issues it (047; 046, line 37), from what that brief said: a brief that named a copy
 * directed its session to the copy; one that named none sent it to the operator's clone, and no copy was made (R-PDJA-33-SLICE-D-1
 * findings 5 and 10). `session` numbers an inventory brief. */
export function issuedBriefStatement(brief: { readonly role: 'authoring' } | { readonly role: 'inventory' | 'scout'; readonly session: number }, namedCopy: boolean): LaunchStatement {
  const id = brief.role === 'authoring' ? 'briefs/authoring' : `briefs/${brief.role}-${brief.session}`;
  const which = brief.role === 'authoring'
    ? 'The authoring brief'
    : brief.role === 'inventory'
      ? `The inventory brief for session ${brief.session}`
      : `The rationale scout brief for session ${brief.session}`;
  return namedCopy
    ? statement(id, BRIEF_STAGE, 'copy-class', true, `${which} Syzygy issued directed its session to work in the copy and not to read the operator's clone. Whether the session stayed in the copy is its own report [Inferred].`)
    : statement(id, BRIEF_STAGE, 'no-copy', true, `${which} Syzygy issued named the operator's clone as the run's clone, where its session is to work; whether the session worked there is its own report [Inferred]. No copy was made.`);
}
