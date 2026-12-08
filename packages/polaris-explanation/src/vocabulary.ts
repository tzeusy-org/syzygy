// The closed vocabularies a run records, each as the clause that closes it gives it. They are constants of the capability,
// the same in every run, and no recipe, setting or subject changes them.

/** The seven content classes contract clause RFC5-14 closes. A payload that combines content takes the highest class of
 * what it holds (PEX-REQ-003). */
export const CONTENT_CLASSES = [
  'governance-text',
  'code-structure',
  'code-content',
  'project-documentation',
  'work-history',
  'evidence-content',
  'derived-composites',
] as const;
export type ContentClass = (typeof CONTENT_CLASSES)[number];

/** The three exclusion classes contract clause RFC5-17 closes (PEX-REQ-001). */
export const EXCLUSION_CLASSES = ['excluded-artifact', 'unclassifiable-excluded', 'redacted-span'] as const;
export type ExclusionClass = (typeof EXCLUSION_CLASSES)[number];

/** The two classes that withhold a whole file of the subject; `redacted-span` is for generated content (PEX-REQ-002). */
export type WithholdingClass = Exclude<ExclusionClass, 'redacted-span'>;

/** The five stop reasons, in the order the first that applies is recorded (`design.md`, "A run's states"; PEX-REQ-051). */
export const STOP_REASONS = [
  'evidence or access blocked',
  'budget exhausted',
  'recipe defect',
  'ready within inspected scope',
  'plateau',
] as const;
export type StopReason = (typeof STOP_REASONS)[number];

/** No evidence: rendered `Unknown`, never success and never zero, and always with its reason (VIS-2). */
export interface Unknown {
  readonly unknown: string;
}

export const unknownBecause = (reason: string): Unknown => ({ unknown: reason });

export const isUnknown = (value: unknown): value is Unknown =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && typeof (value as { unknown?: unknown }).unknown === 'string';

/** The classes of what publication refuses (PEX-REQ-010). A refused page is named in the run record with every class found in
 * it, and the site states the classes where the page would have been. */
export const REFUSAL_CLASSES = [
  'script',
  'event-handler',
  'external-load',
  'active-content',
  'reserved-for-shell',
  'unlisted-construct',
  'unparseable',
  'unlisted-file',
] as const;
export type RefusalClass = (typeof REFUSAL_CLASSES)[number];

/** The nine classes of trust failure the specification closes (its reader notes, "Trust failure", (a) to (i)). */
export const TRUST_FAILURE_CLASSES = [
  'reference',
  'link',
  'text-equivalent',
  'refused-page',
  'redaction',
  'opening-or-journey',
  'statement-kind',
  'qualification',
  'offline-or-keyboard',
] as const;
export type TrustFailureClass = (typeof TRUST_FAILURE_CLASSES)[number];
