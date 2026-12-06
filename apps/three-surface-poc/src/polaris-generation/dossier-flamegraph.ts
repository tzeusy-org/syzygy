import {
  PROFILE_SVG_WIDTH, QUANTITATIVE_PRESENTATION,
  type LocalProfileFlamegraphs, type ProfileFlamegraph, type ProfileOmissionReason,
} from '@syzygy/polaris-generation-core/live';
import { escapeHtml as escape } from './draft-preview.js';
import { assertInertSvg } from './svg-inert.js';
import { DOSSIER_STYLE as tokens } from './dossier-style-tokens.js';

/** Static SVG icicle/flamegraph renderer for committed profiles (REQ-polaris-generation-034 version 2.99, syzygy-ea4w.10).
 *
 * Reuses the quantitative-figure container-query switching pattern, presentation metadata, design tokens, and `assertInertSvg`
 * boundary: zero scripts, frame labels fitted inside each rectangle with zero SVG clipping, module colouring with one unambiguous
 * meaning per colour, AA contrast in both light and dark themes, and a wrapping labelled text form for narrow viewports. */

const PAD_X = 8;
const PAD_TOP = 8;
const PAD_BOTTOM = 8;
const PLOT_WIDTH = PROFILE_SVG_WIDTH - 2 * PAD_X;
const ROW_HEIGHT = 26;
const ROW_GAP = 2;
const FRAME_GAP = 1;
const TEXT_PAD_X = 5;
const TEXT_BASELINE_OFFSET = 17;
// Conservative monospace advance width at 13px so inline SVG labels never overflow their bar or clip against the viewBox.
const CHAR_WIDTH_PX = 9.5;
const MIN_LABEL_CHARS = 4;

const { provenance, role, citation, surfaceState } = QUANTITATIVE_PRESENTATION;
const PRESENTATION = ' data-chart-provenance="' + provenance + '" data-document-role="' + role
  + '" data-citation-state="' + citation + '" data-surface-state="' + surfaceState + '"';

const number = (value: number): string => value.toFixed(2);
const detailId = (frameId: string): string => 'flamegraph-disclosure-' + frameId;

function fitLabel(label: string, widthPx: number): string | null {
  const maxChars = Math.floor((widthPx - 2 * TEXT_PAD_X) / CHAR_WIDTH_PX);
  if (maxChars < MIN_LABEL_CHARS) return null;
  if (label.length <= maxChars) return label;
  return label.slice(0, maxChars - 1) + '\u2026';
}

const OMISSION_UNKNOWN_REASON: Readonly<Record<Exclude<ProfileOmissionReason, 'no-profile-data'>, string>> = {
  'withheld-by-screening': 'excluded-content',
  'refused-oversize': 'mapping-coverage-absent',
  'refused-frame-cap': 'mapping-coverage-absent',
  'refused-malformed': 'mapping-coverage-absent',
  'unreadable-profile': 'source-uncaptured-or-unreachable',
  'mixed-unavailable': 'mapping-coverage-absent',
};

function renderIcicleSvg(figure: ProfileFlamegraph, captionId: string, descriptionId: string, detailsId: string): string {
  const height = PAD_TOP + (figure.maxDepth + 1) * ROW_HEIGHT + figure.maxDepth * ROW_GAP + PAD_BOTTOM;
  const rootLabel = `All frames (${figure.totalWeight} ${figure.unit})`;
  const rootFitted = fitLabel(rootLabel, PLOT_WIDTH);
  const svg: string[] = [
    '<svg class="flamegraph-drawing" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="' + escape(captionId)
      + '" aria-describedby="' + escape(descriptionId + ' ' + detailsId) + '" viewBox="0 0 ' + PROFILE_SVG_WIDTH + ' ' + height
      + '" width="' + PROFILE_SVG_WIDTH + '" height="' + height + '">',
    '<g class="flamegraph-node"' + PRESENTATION + ' data-flamegraph-frame="' + escape(figure.id + '-frame-0')
      + '" data-flamegraph-module-slot="0" data-flamegraph-depth="0" data-flamegraph-weight="' + figure.totalWeight
      + '" data-flamegraph-share="100.0" data-epistemic="inferred">',
    '<title>' + escape(rootLabel + ' · 100.0% · Inferred') + '</title>',
    '<rect class="flamegraph-bar flamegraph-root" x="' + number(PAD_X) + '" y="' + number(PAD_TOP)
      + '" width="' + number(PLOT_WIDTH) + '" height="' + number(ROW_HEIGHT) + '"></rect>',
    ...(rootFitted === null ? [] : ['<text class="flamegraph-label" x="' + number(PAD_X + TEXT_PAD_X)
      + '" y="' + number(PAD_TOP + TEXT_BASELINE_OFFSET) + '">' + escape(rootFitted) + '</text>']),
    '</g>',
  ];
  for (const frame of figure.frames) {
    const rawX = PAD_X + frame.startFraction * PLOT_WIDTH;
    const rawW = frame.widthFraction * PLOT_WIDTH;
    const x = Math.min(PAD_X + PLOT_WIDTH - 1, Math.max(PAD_X, rawX));
    const w = Math.max(1, Math.min(PAD_X + PLOT_WIDTH - x, rawW - (rawW >= 4 ? FRAME_GAP : 0)));
    const y = PAD_TOP + frame.depth * (ROW_HEIGHT + ROW_GAP);
    const fitted = fitLabel(frame.name, w);
    svg.push(
      '<g class="flamegraph-node"' + PRESENTATION + ' data-flamegraph-frame="' + escape(frame.id)
        + '" data-flamegraph-module-slot="' + frame.slot + '" data-flamegraph-depth="' + frame.depth
        + '" data-flamegraph-weight="' + frame.totalWeight + '" data-flamegraph-share="' + frame.sharePercent
        + '" data-epistemic="inferred" aria-describedby="' + escape(detailId(frame.id)) + '">',
      '<title>' + escape(`${frame.name} · module ${frame.module} · ${frame.totalWeight} ${figure.unit} (${frame.sharePercent}% · Inferred)`) + '</title>',
      '<rect class="flamegraph-bar flamegraph-module-' + frame.slot + '" x="' + number(x) + '" y="' + number(y)
        + '" width="' + number(w) + '" height="' + number(ROW_HEIGHT) + '"></rect>',
      ...(fitted === null ? [] : ['<text class="flamegraph-label" x="' + number(x + TEXT_PAD_X)
        + '" y="' + number(y + TEXT_BASELINE_OFFSET) + '">' + escape(fitted) + '</text>']),
      '</g>',
    );
  }
  const drawing = svg.join('') + '</svg>';
  assertInertSvg(drawing);
  return drawing;
}

function renderOneFigure(figure: ProfileFlamegraph, view: LocalProfileFlamegraphs): string {
  const captionId = 'flamegraph-caption-' + figure.id;
  const descriptionId = 'flamegraph-description-' + figure.id;
  const detailsId = 'flamegraph-details-' + figure.id;
  const { evaluation } = view;
  const legend = `Icicle layout (root at top, callees below; width proportional to ${figure.unit}). `
    + 'Labelled Inferred for current behaviour: a committed profile reflects the environment and inputs when captured, not live profiling of the pinned revision. '
    + 'Colour encodes module identity only (one meaning per colour).';
  const moduleRows = figure.modules.map((entry) =>
    '<li data-flamegraph-module-slot="' + entry.slot + '"><span class="flamegraph-swatch flamegraph-module-' + entry.slot
      + '" aria-hidden="true"></span><b>' + escape(entry.module) + '</b>'
      + (entry.otherModules === undefined ? '' : ` (${entry.otherModules} modules)`)
      + ' · ' + escape(`${entry.totalWeight} ${figure.unit} (${entry.sharePercent}% self)`) + '</li>',
  ).join('');
  const frameRows = figure.frames.map((frame) =>
    '<li id="' + escape(detailId(frame.id)) + '"' + PRESENTATION + ' data-flamegraph-frame="' + escape(frame.id)
      + '" data-flamegraph-module-slot="' + frame.slot + '" data-flamegraph-depth="' + frame.depth + '" data-epistemic="inferred">'
      + '<span class="flamegraph-swatch flamegraph-module-' + frame.slot + '" aria-hidden="true"></span>'
      + '<code>' + escape(frame.name) + '</code> · module ' + escape(frame.module)
      + ' · depth ' + frame.depth + ' · ' + escape(`${frame.totalWeight} ${figure.unit} (${frame.sharePercent}%)`)
      + ' · Inferred</li>',
  ).join('');
  const textExport = {
    profileFlamegraphs: { ...view, figures: [figure] },
  };
  return '<figure id="figure-' + escape(figure.id) + '" class="profile-flamegraph" data-flamegraph="' + escape(figure.id)
    + '" data-flamegraph-format="' + figure.format + '" data-flamegraph-path="' + escape(figure.path)
    + '" data-flamegraph-width="' + PROFILE_SVG_WIDTH + '" data-epistemic="inferred"' + PRESENTATION
    + ' data-chart-run="' + escape(evaluation.run) + '" data-chart-repository="' + escape(evaluation.repositoryId)
    + '" data-chart-pin="' + escape(evaluation.pin) + '" data-chart-draft="' + escape(evaluation.draftSha256)
    + '" data-chart-as-of="' + escape(evaluation.asOf) + '">'
    + '<figcaption id="' + escape(captionId) + '">Flamegraph: ' + escape(figure.caption)
    + ' <span class="marking inferred">[Inferred]</span><span class="figure-question">' + escape(figure.question) + '</span></figcaption>'
    + '<div class="flamegraph-forms">'
    + renderIcicleSvg(figure, captionId, descriptionId, detailsId)
    + '<p id="' + escape(descriptionId) + '" class="flamegraph-key">' + escape(legend) + '</p>'
    + '<ul class="flamegraph-legend" aria-label="Module colour key">' + moduleRows + '</ul>'
    + '<div id="' + escape(detailsId) + '"><ol class="flamegraph-frames">' + frameRows + '</ol></div>'
    + '</div><div hidden data-flamegraph-export="' + escape(JSON.stringify(textExport)) + '"></div></figure>';
}

function candidateNotes(view: LocalProfileFlamegraphs): string {
  const items: string[] = [];
  for (const file of view.files) {
    if (file.outcome === 'drawn') continue;
    if (file.outcome === 'withheld') {
      items.push('<li><code>' + escape(file.path) + '</code>: withheld by screening (' + escape(file.reason ?? 'excluded-content') + ').</li>');
    } else {
      items.push('<li><code>' + escape(file.path) + '</code>: ' + escape(file.outcome) + ' (' + escape(file.reason ?? 'unknown') + ')'
        + (file.detail === null ? '.' : ' — ' + escape(file.detail) + '.') + '</li>');
    }
  }
  if (view.secretPathsLeftOut > 0) {
    items.push('<li>' + view.secretPathsLeftOut + ' candidate profile path(s) withheld because a secret detector matched the path.</li>');
  }
  if (view.setApart > 0) {
    items.push('<li>' + view.setApart + ' candidate profile path(s) set apart as vendored or generated content.</li>');
  }
  if (view.filesNotListed > 0) {
    items.push('<li>' + view.filesNotListed + ' additional candidate profile file(s) not listed.</li>');
  }
  return items.length === 0 ? '' : '<ul class="flamegraph-candidates">' + items.join('') + '</ul>';
}

export function profileFlamegraphsMarkup(view: LocalProfileFlamegraphs): string {
  if (view.state === 'omitted') {
    const reason = view.omissionReason ?? 'no-profile-data';
    if (reason === 'no-profile-data') {
      return '<aside class="profile-flamegraph-omitted" data-profile-flamegraph-state="omitted" data-profile-omission-reason="no-profile-data">'
        + '<p>' + escape(view.omissionDetail) + '</p></aside>';
    }
    const unknownReason = OMISSION_UNKNOWN_REASON[reason];
    return '<aside class="profile-flamegraph-omitted" data-profile-flamegraph-state="omitted" data-profile-omission-reason="' + reason
      + '" data-epistemic="unknown" data-unknown-reason="' + unknownReason + '">'
      + '<p>' + escape(view.omissionDetail) + ' <span class="marking unknown">[Unknown]</span></p>'
      + candidateNotes(view) + '</aside>';
  }
  const figures = view.figures.map((figure) => renderOneFigure(figure, view)).join('');
  const extra = candidateNotes(view);
  return figures + (extra === '' ? '' : '<div class="flamegraph-disclosure"><p>Additional committed profile candidates not drawn:</p>' + extra + '</div>');
}

export const PROFILE_FLAMEGRAPH_CSS = `.profile-flamegraph,.flamegraph-forms{min-inline-size:${tokens.length.none};overflow-wrap:anywhere}.flamegraph-forms{container-type:inline-size}`
  + `.profile-flamegraph svg.flamegraph-drawing{display:none;max-width:none;min-width:${tokens.length.none};background:var(--d-surface-2);border-radius:${tokens.radius.chartPanel}}`
  + `.profile-flamegraph svg.flamegraph-drawing rect.flamegraph-root{fill:var(--d-surface-2);stroke:var(--ink);stroke-width:${tokens.line.svgHairline}}`
  + `.profile-flamegraph svg.flamegraph-drawing rect.flamegraph-module-1{fill:var(--h1t);stroke:var(--h1);stroke-width:${tokens.line.svgHairline}}`
  + `.profile-flamegraph svg.flamegraph-drawing rect.flamegraph-module-2{fill:var(--h2t);stroke:var(--h2);stroke-width:${tokens.line.svgHairline}}`
  + `.profile-flamegraph svg.flamegraph-drawing rect.flamegraph-module-3{fill:var(--h3t);stroke:var(--h3);stroke-width:${tokens.line.svgHairline}}`
  + `.profile-flamegraph svg.flamegraph-drawing rect.flamegraph-module-4{fill:var(--h4t);stroke:var(--h4);stroke-width:${tokens.line.svgHairline}}`
  + `.profile-flamegraph svg.flamegraph-drawing rect.flamegraph-module-5{fill:var(--h5t);stroke:var(--h5);stroke-width:${tokens.line.svgHairline}}`
  + `.profile-flamegraph svg.flamegraph-drawing rect.flamegraph-module-6{fill:var(--h6t);stroke:var(--h6);stroke-width:${tokens.line.svgHairline}}`
  + `.profile-flamegraph svg.flamegraph-drawing text.flamegraph-label{font-family:var(--font-mono);font-size:${tokens.type.chartLabel};fill:var(--ink);stroke:none}`
  + `.flamegraph-key,.flamegraph-legend,.flamegraph-frames,.flamegraph-candidates,.flamegraph-disclosure,.profile-flamegraph-omitted{font-size:${tokens.type.chartLabel}}`
  + `.flamegraph-legend{list-style:none;padding:${tokens.spacing.none};margin:${tokens.spacing.small} ${tokens.spacing.none};display:flex;flex-wrap:wrap;gap:${tokens.spacing.compact} ${tokens.spacing.standard}}`
  + `.flamegraph-swatch{display:inline-block;width:${tokens.length.poleMarker};height:${tokens.length.poleMarker};border:${tokens.line.focus} solid var(--ink);border-radius:${tokens.radius.quote};margin-inline-end:${tokens.spacing.markerGap};vertical-align:${tokens.type.middleMarkerAlign}}`
  + '.flamegraph-swatch.flamegraph-module-1{background:var(--h1t);border-color:var(--h1)}'
  + '.flamegraph-swatch.flamegraph-module-2{background:var(--h2t);border-color:var(--h2)}'
  + '.flamegraph-swatch.flamegraph-module-3{background:var(--h3t);border-color:var(--h3)}'
  + '.flamegraph-swatch.flamegraph-module-4{background:var(--h4t);border-color:var(--h4)}'
  + '.flamegraph-swatch.flamegraph-module-5{background:var(--h5t);border-color:var(--h5)}'
  + '.flamegraph-swatch.flamegraph-module-6{background:var(--h6t);border-color:var(--h6)}'
  + `.flamegraph-frames{padding-inline-start:${tokens.spacing.chartListIndent};margin:${tokens.spacing.small} ${tokens.spacing.none}}`
  + `.flamegraph-frames li{padding:${tokens.spacing.chartRowPad} ${tokens.spacing.none};overflow-wrap:anywhere}`
  + `.profile-flamegraph-omitted{margin:${tokens.spacing.small} ${tokens.spacing.none};padding:${tokens.spacing.small} ${tokens.spacing.medium};border:${tokens.line.hairline} solid var(--line);border-radius:${tokens.radius.callout};background:var(--d-surface-2);overflow-wrap:anywhere}`
  + `.profile-flamegraph-omitted p{margin:${tokens.spacing.none}}`
  + `.flamegraph-candidates{margin:${tokens.spacing.tight} ${tokens.spacing.none} ${tokens.spacing.none};padding-inline-start:${tokens.spacing.chartListIndent}}`
  + `@container (width >= ${tokens.flamegraphDrawingWidth}px){.profile-flamegraph svg.flamegraph-drawing{display:block}}`;
