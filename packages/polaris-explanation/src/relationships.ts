// Required relationships (PEX-REQ-032; tasks.md 3.2): for each candidate of a run, the disposition of every relationship on the
// run's list. The run's list is the union of the lists in every valid assessment the run holds, each relationship once, in the
// order it first appears (the specification's "Required relationship"); until a valid assessment exists the list is Unknown,
// not empty. For one candidate a relationship is drawn, naming the figure, or missing, as that candidate's valid assessment
// judged it; where no valid assessment of the candidate judged it, it is Unknown, not assessed for this candidate. A relationship
// that is Unknown is not drawn. Nothing here reads a figure: the coach's judgment is recorded as one (U-3), and an assessment
// that names a figure the candidate does not hold is invalid where it is taken in (`assessment.ts`).
import type { AssessmentRecord, ValidAssessment } from './assessment.js';
import { unknownBecause, type Unknown } from './vocabulary.js';

/** Why a relationship on the run's list has no disposition for a candidate. */
export const RELATIONSHIP_NOT_ASSESSED = 'not assessed for this candidate';

/** Why the run's list itself is Unknown. */
export const NO_LIST = 'no valid assessment is recorded in this run, so its list of required relationships is Unknown, not empty';

export type CandidateRelationship =
  | { readonly relationship: string; readonly disposition: 'drawn'; readonly figure: string }
  | { readonly relationship: string; readonly disposition: 'missing' }
  | { readonly relationship: string; readonly disposition: Unknown };

/** One candidate's dispositions over the run's list, or Unknown while the run has no list. */
export interface RelationshipRecord {
  readonly candidate: string;
  readonly relationships: readonly CandidateRelationship[] | Unknown;
}

const validOnes = (assessments: readonly AssessmentRecord[]): ValidAssessment[] =>
  assessments.filter((entry): entry is ValidAssessment => entry.valid);

/** The run's list: every relationship a valid assessment lists, once, in the order it first appears; Unknown with none. */
export function requiredRelationships(assessments: readonly AssessmentRecord[]): readonly string[] | Unknown {
  const valid = validOnes(assessments);
  if (valid.length === 0) return unknownBecause(NO_LIST);
  const listed: string[] = [];
  const seen = new Set<string>();
  for (const assessment of valid) {
    for (const entry of assessment.relationships) {
      if (seen.has(entry.relationship)) continue;
      seen.add(entry.relationship);
      listed.push(entry.relationship);
    }
  }
  return listed;
}

/** The dispositions of one candidate over the run's list. A candidate has at most one valid assessment (the coach is not asked
 * again for it, PEX-REQ-040); were there more, the last one taken in decides. */
export function candidateRelationships(assessments: readonly AssessmentRecord[], candidate: string): readonly CandidateRelationship[] | Unknown {
  const listed = requiredRelationships(assessments);
  if (!Array.isArray(listed)) return listed as Unknown;
  const own = validOnes(assessments).filter((entry) => entry.candidate === candidate).at(-1);
  return listed.map((relationship): CandidateRelationship => {
    const judged = own?.relationships.find((entry) => entry.relationship === relationship);
    if (judged === undefined) return { relationship, disposition: unknownBecause(RELATIONSHIP_NOT_ASSESSED) };
    return judged.disposition === 'drawn'
      ? { relationship, disposition: 'drawn', figure: judged.figure }
      : { relationship, disposition: 'missing' };
  });
}

/** Every candidate's dispositions, in the order the candidates were published. */
export function relationshipRecords(candidates: readonly string[], assessments: readonly AssessmentRecord[]): readonly RelationshipRecord[] {
  return candidates.map((candidate) => ({ candidate, relationships: candidateRelationships(assessments, candidate) }));
}
