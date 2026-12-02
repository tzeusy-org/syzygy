import { isRecord } from '@syzygy/support';

/** The figure readability round trip's grader (pursuit 2026-11-21 Q11 S5, syzygy-3efd.65). A figure Syzygy drew is rendered to an image
 * with its own model beside it (`scripts/render_figure_pngs.mjs`); a reader transcribes the image into boxes and arrows; this module
 * compares the transcription with the model by set comparison and reports precision and recall for the boxes and for the arrows. The
 * protocol is `docs/polaris-generation/FIGURE-READABILITY-PROTOCOL.md`. Pure: it reads no file, starts no process, calls no model and
 * sees no image. The image is named only by the SHA-256 of its bytes, and a transcription is graded only against the model of that image.
 *
 * Matching: a box is its label, and an arrow is the ordered pair of its two ends' labels, keyed as a JSON pair so a label holding any
 * separator stays one end; labels are compared after NFKC normalization, lower-casing (`toLowerCase`, not Unicode full case folding:
 * a sharp s (U+00DF) and `SS` differ), and collapsing every run of white space to one space at no end. An arrow's own label is not graded.
 * Both sides are sets: an item written twice counts once, and two parallel arrows of the figure (same ends, any labels) count as one. A
 * model in which two boxes share a folded label cannot say which box an arrow names, so it is refused, never graded; so is a model in
 * which two boxes, or two arrows, share an id.
 *
 * Epistemic rule: a score is the reader's, so it is `Inferred` evidence of readability, never a verdict on the figure; a ratio with no
 * denominator is Unknown with its reason, never zero (VIS-2). */

export const FIGURE_MODEL_FORMAT = 'polaris-figure-model/1';
export const FIGURE_TRANSCRIPTION_FORMAT = 'polaris-figure-transcription/1';
export const FIGURE_SCORE_FORMAT = 'polaris-figure-readability-score/1';
/** At most this many boxes, and this many arrows, in a model or a transcription. */
export const ITEMS_MAX = 500;
/** A label is 1 to this many characters. */
export const LABEL_MAX = 300;
export const READERS = ['model', 'human'] as const;

export type Reader = (typeof READERS)[number];
export interface FigureModel {
  readonly format: typeof FIGURE_MODEL_FORMAT;
  /** The figure's identity where it was drawn, such as its diagram's id. */
  readonly figure: string;
  /** SHA-256 of the image's bytes. */
  readonly image: string;
  readonly boxes: readonly { readonly id: string; readonly label: string }[];
  readonly arrows: readonly { readonly id: string; readonly from: string; readonly to: string; readonly label: string }[];
}
export interface FigureTranscription {
  readonly format: typeof FIGURE_TRANSCRIPTION_FORMAT;
  /** SHA-256 of the image the reader was shown. */
  readonly image: string;
  readonly session: { readonly id: string; readonly reader: Reader; readonly model: string | null };
  readonly boxes: readonly string[];
  readonly arrows: readonly { readonly from: string; readonly to: string }[];
}
/** A ratio with its parts; `value` is null, with the reason, where the denominator is zero. */
export type Ratio =
  | { readonly value: number; readonly matched: number; readonly of: number }
  | { readonly value: null; readonly matched: 0; readonly of: 0; readonly unknown: 'nothing-transcribed' | 'nothing-drawn' };
export interface SetScore {
  readonly precision: Ratio;
  readonly recall: Ratio;
  /** Folded labels (for arrows, JSON pairs `["from","to"]` of folded labels) the reader wrote that the figure does not hold, in code-unit
   * order. */
  readonly extra: readonly string[];
  /** Folded labels (or pairs) the figure holds that the reader did not write, in code-unit order. */
  readonly missing: readonly string[];
}
export type FigureScore =
  | { readonly format: typeof FIGURE_SCORE_FORMAT; readonly outcome: 'scored'; readonly figure: string; readonly image: string; readonly session: string;
    readonly epistemic: 'inferred'; readonly boxes: SetScore; readonly arrows: SetScore }
  | { readonly format: typeof FIGURE_SCORE_FORMAT; readonly outcome: 'refused'; readonly refusals: readonly string[] };

/** A label as it is compared: NFKC, lower case (not full case folding), each run of white space one space, none at either end. */
export const fold = (label: string): string => label.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
const pair = (from: string, to: string): string => JSON.stringify([fold(from), fold(to)]);
const SHA256 = /^[0-9a-f]{64}$/u;

function ratio(matched: number, of: number, unknown: 'nothing-transcribed' | 'nothing-drawn'): Ratio {
  return of === 0 ? { value: null, matched: 0, of: 0, unknown } : { value: matched / of, matched, of };
}
const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Precision over what the reader wrote, recall over what the figure holds; each side a set, so a repeat counts once. */
export function setScore(transcribed: ReadonlySet<string>, drawn: ReadonlySet<string>): SetScore {
  const matched = [...transcribed].filter((item) => drawn.has(item)).length;
  return {
    precision: ratio(matched, transcribed.size, 'nothing-transcribed'),
    recall: ratio(matched, drawn.size, 'nothing-drawn'),
    extra: [...transcribed].filter((item) => !drawn.has(item)).sort(byCodeUnit),
    missing: [...drawn].filter((item) => !transcribed.has(item)).sort(byCodeUnit),
  };
}

const isLabel = (value: unknown): value is string => typeof value === 'string' && fold(value).length > 0 && value.length <= LABEL_MAX;
const isList = (value: unknown): value is unknown[] => Array.isArray(value) && value.length <= ITEMS_MAX;

/** The refusals of a model, in order; none where it is well formed and every box's folded label is its own. */
export function modelRefusals(value: unknown): string[] {
  if (!isRecord(value)) return ['model: not an object'];
  const out: string[] = [];
  if (value['format'] !== FIGURE_MODEL_FORMAT) out.push(`model: format is not ${FIGURE_MODEL_FORMAT}`);
  if (!isLabel(value['figure'])) out.push('model: figure is not a label');
  if (typeof value['image'] !== 'string' || !SHA256.test(value['image'])) out.push('model: image is not a SHA-256');
  const boxes = value['boxes'], arrows = value['arrows'];
  if (!isList(boxes) || !boxes.every((box) => isRecord(box) && isLabel(box['id']) && isLabel(box['label']))) {
    out.push(`model: boxes is not a list of at most ${ITEMS_MAX} {id, label}`);
    return out;
  }
  const ids = new Map(boxes.map((box) => [(box as Record<string, string>)['id']!, (box as Record<string, string>)['label']!]));
  if (ids.size !== boxes.length) out.push('model: two boxes share an id');
  const folded = new Set([...ids.values()].map(fold));
  if (folded.size !== ids.size) out.push('model: two boxes share a label, so an arrow cannot be read back to one of them');
  if (!isList(arrows) || !arrows.every((arrow) => isRecord(arrow) && isLabel(arrow['id']) && typeof arrow['label'] === 'string'
    && typeof arrow['from'] === 'string' && ids.has(arrow['from']) && typeof arrow['to'] === 'string' && ids.has(arrow['to']))) {
    out.push(`model: arrows is not a list of at most ${ITEMS_MAX} {id, from, to, label} whose ends are boxes`);
  } else if (new Set(arrows.map((arrow) => (arrow as Record<string, string>)['id'])).size !== arrows.length) {
    out.push('model: two arrows share an id');
  }
  return out;
}

/** The refusals of a transcription, in order; none where it is well formed. */
export function transcriptionRefusals(value: unknown): string[] {
  if (!isRecord(value)) return ['transcription: not an object'];
  const out: string[] = [];
  if (value['format'] !== FIGURE_TRANSCRIPTION_FORMAT) out.push(`transcription: format is not ${FIGURE_TRANSCRIPTION_FORMAT}`);
  if (typeof value['image'] !== 'string' || !SHA256.test(value['image'])) out.push('transcription: image is not a SHA-256');
  const session = value['session'];
  if (!isRecord(session) || !isLabel(session['id']) || !(READERS as readonly unknown[]).includes(session['reader'])
    || !(session['model'] === null || isLabel(session['model'])) || (session['reader'] === 'human') !== (session['model'] === null)) {
    out.push('transcription: session is not {id, reader, model}, with a model named exactly when the reader is one');
  }
  if (!isList(value['boxes']) || !value['boxes'].every(isLabel)) out.push(`transcription: boxes is not a list of at most ${ITEMS_MAX} labels`);
  if (!isList(value['arrows']) || !value['arrows'].every((arrow) => isRecord(arrow) && isLabel(arrow['from']) && isLabel(arrow['to']))) {
    out.push(`transcription: arrows is not a list of at most ${ITEMS_MAX} {from, to}`);
  }
  return out;
}

/** Grades `transcription` against `model`: refused where either is malformed or the transcription names another image. */
export function gradeTranscription(model: unknown, transcription: unknown): FigureScore {
  const refusals = [...modelRefusals(model), ...transcriptionRefusals(transcription)];
  if (refusals.length === 0 && (model as FigureModel).image !== (transcription as FigureTranscription).image) {
    refusals.push('transcription: names another image than the model');
  }
  if (refusals.length > 0) return { format: FIGURE_SCORE_FORMAT, outcome: 'refused', refusals };
  const m = model as FigureModel, t = transcription as FigureTranscription;
  const label = new Map(m.boxes.map((box) => [box.id, box.label]));
  return {
    format: FIGURE_SCORE_FORMAT, outcome: 'scored', figure: m.figure, image: m.image, session: t.session.id, epistemic: 'inferred',
    boxes: setScore(new Set(t.boxes.map(fold)), new Set(m.boxes.map((box) => fold(box.label)))),
    arrows: setScore(new Set(t.arrows.map((arrow) => pair(arrow.from, arrow.to))), new Set(m.arrows.map((arrow) => pair(label.get(arrow.from)!, label.get(arrow.to)!)))),
  };
}
