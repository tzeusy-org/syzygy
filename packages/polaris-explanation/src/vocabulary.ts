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

/** The two classes that withhold a whole item. Generated content is always withheld whole (PEX-REQ-002), as are source files
 * outside `secretRedaction.redactedClasses` or failing any whole-artifact guard; `redacted-span` is recorded for source files
 * retained with matched and guard lines replaced (PEX-REQ-001, PEX-REQ-002 as amended at 0.2.13). */
export type WithholdingClass = Exclude<ExclusionClass, 'redacted-span'>;

/** Why an item of a session's result was withheld without being read (x0j4.16). Each is `unclassifiable-excluded`, RFC5-17's
 * fail-closed class for what cannot be classified: an item not read is not screened, so no class but that one is known. Not a
 * new exclusion class: the closed three stand, and this says only why the item was not read. */
export const UNREAD_REASONS = ['not-a-regular-file', 'past-the-file-limit', 'past-the-byte-limit'] as const;
export type UnreadReason = (typeof UNREAD_REASONS)[number];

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

/** Why an evidence reference fails (PEX-REQ-020). `excluded-content`: the path is at the pinned commit but was excluded from the
 * admitted set; `path-absent`: no such path at the pinned commit; `range-absent`: the line range is not in the file;
 * `not-text`: the file's bytes are not UTF-8 text, so it has no lines; `quotation-mismatch`: the claimed quotation differs
 * from the lines by more than whitespace; `malformed-reference`: not written in the conventions' form. */
export const REFERENCE_FAILURES = [
  'malformed-reference',
  'path-absent',
  'excluded-content',
  'range-absent',
  'not-text',
  'quotation-mismatch',
] as const;
export type ReferenceFailure = (typeof REFERENCE_FAILURES)[number];

/** The five kinds of statement (PEX-REQ-033), as an authored block names one in `data-pex-kind`. The first four carry an
 * evidence reference; every one of them is the author's reading of the source. */
export const STATEMENT_KINDS = ['declares', 'implementation', 'work', 'inference', 'unknown'] as const;
export type StatementKind = (typeof STATEMENT_KINDS)[number];
