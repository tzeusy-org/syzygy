import { sha256 } from '@syzygy/support';

/** House style (REQ-polaris-generation-034 version 2.85, syzygy-5dhm.36, pursuit 2026-11-21b R6 slice 3): how a dossier should read,
 * taught by twelve pairs of a weak paragraph and a strong one over a made-up project, each tagged with the habit it fixes. Brief v32
 * carries it in place of the voice rules and of the readability rules it overlaps; a later editor session's brief carries it too.
 * Implementation data, never authority.
 *
 * Version 2.85 adopts the house style and brief v32; no brief issues v32 yet. Brief v32 is brief v31 changed, and the brief code
 * still issues v29 until the v30 and v31 code lands, so nothing in the product imports this module yet: the follow-up that wires
 * it into `brief.ts` does.
 *
 * The house style is held here as data, so the `syzygy` binary reads no file to compose a brief, and as the JSON document
 * `house-style/v1.json`, which a test holds byte-identical to its encoding (two-space JSON, one trailing newline), the text its
 * digest is taken over. A version moves whenever any other byte changes.
 *
 * The pairs are written from the brief's own rules over a project that does not exist. No pair names a real project, and none is
 * taken from a stored run. Each pair's `replaces` names the brief rules it stands for: `voice-<n>` and `readability-<n>` are the
 * numbered voice and readability rules of brief v31, `readability-7-titles` is the titling sentence of readability rule 7, and the
 * rest name rules brief v32 keeps (`dossier-rule-7`, thin evidence stays Unknown, and `reading-depth`, a section's first paragraph
 * states its point), so the pair only illustrates them. Readability rule 3, on lists, is dropped too, but no pair stands for it: its
 * remedy moves into readability rule 6, which overlaps it. */

export const HOUSE_STYLE_FORMAT = 'polaris-dossier-house-style/1';
export const HOUSE_STYLE_VERSION = 'polaris-dossier-house-style-v1';

export interface HouseStylePair {
  /** The habit the pair fixes, as a tag: lower-case words joined by hyphens. */
  readonly id: string;
  /** The habit as the brief names it: a short imperative label, ending in a full stop. */
  readonly habit: string;
  /** The brief rules this pair stands for (see the module comment). */
  readonly replaces: readonly string[];
  readonly weak: string;
  readonly strong: string;
}

export interface HouseStyle {
  readonly format: typeof HOUSE_STYLE_FORMAT;
  readonly version: typeof HOUSE_STYLE_VERSION;
  /** The made-up project every pair describes. */
  readonly project: string;
  /** The sentence the brief prints before the pairs. */
  readonly lead: string;
  readonly pairs: readonly HouseStylePair[];
}

export const HOUSE_STYLE: HouseStyle = {
  format: HOUSE_STYLE_FORMAT,
  version: HOUSE_STYLE_VERSION,
  project: 'Brindle, a background-job runner',
  lead: 'Each pair is weak, then strong, about a made-up job runner, Brindle. Write like the strong; every other rule here holds.',
  pairs: [
    { id: 'category-first', habit: 'Category first.', replaces: ['voice-1'],
      weak: 'Brindle\'s dispatcher coordinates job lifecycle state.',
      strong: 'Brindle is a job queue: programs hand it work to run later.' },
    { id: 'facts-flatly', habit: 'Plain facts.', replaces: ['voice-2'],
      weak: 'This section describes the retry policy as the sources establish it.',
      strong: 'A failed job runs again, up to five times.' },
    { id: 'no-source-talk', habit: 'No source talk.', replaces: ['voice-3'],
      weak: 'According to the README (README.md, line 12), jobs live in SQLite.',
      strong: 'Jobs live in one SQLite file.' },
    { id: 'why-each-hand-off', habit: 'Why each hand-off.', replaces: ['voice-5'],
      weak: 'The API stores the job. A worker runs it.',
      strong: 'The API stores the job and returns, so callers never wait for it to run.' },
    { id: 'everyday-words-first', habit: 'Everyday words first.', replaces: ['readability-1'],
      weak: 'Brindle offers lease-based at-least-once execution.',
      strong: 'Brindle runs every job even after a crash, sometimes twice, which is called at-least-once.' },
    { id: 'define-at-first-use', habit: 'Define terms.', replaces: ['readability-1'],
      weak: 'Workers renew leases every ten seconds.',
      strong: 'A worker renews its lease, an expiring claim on a job, every ten seconds.' },
    { id: 'one-idea-a-sentence', habit: 'One idea a sentence.', replaces: ['readability-1'],
      weak: 'A worker, polling each second, claims lapsed jobs, resetting their timers.',
      strong: 'A worker polls each second. It claims lapsed jobs. Claiming resets the timer.' },
    { id: 'example-first', habit: 'Example first.', replaces: ['readability-1'],
      weak: 'Jobs are deduplicated by key.',
      strong: 'Submit `receipt-42` twice and it runs once: a job whose key is taken is dropped.' },
    { id: 'code-in-backticks', habit: 'Code in backticks.', replaces: ['readability-4'],
      weak: 'Set the max attempts option.',
      strong: 'Set `max_attempts` in `brindle.toml`.' },
    { id: 'title-by-question', habit: 'Titles explain.', replaces: ['readability-7-titles'],
      weak: 'Inside claim_next',
      strong: 'How a worker picks a job' },
    { id: 'point-first', habit: 'Point first.', replaces: ['reading-depth'],
      weak: 'Workers poll, claim and retry, and a pattern emerges.',
      strong: 'Brindle never loses a job but may run one twice.' },
    { id: 'unknown-stays-unknown', habit: 'Name the gap.', replaces: ['dossier-rule-7'],
      weak: 'Like most queues, Brindle probably scales across hosts.',
      strong: 'Whether Brindle runs on several hosts is not stated.' },
  ],
};

/** The house style's encoding: its members in the order above, two-space JSON, one trailing newline. */
export const encodeHouseStyle = (style: HouseStyle): string => `${JSON.stringify({
  format: style.format, version: style.version, project: style.project, lead: style.lead,
  pairs: style.pairs.map((pair) => ({ id: pair.id, habit: pair.habit, replaces: pair.replaces, weak: pair.weak, strong: pair.strong })),
}, null, 2)}\n`;
export const houseStyleSha256 = (style: HouseStyle): string => sha256(encodeHouseStyle(style));

/** The house style as brief v32 prints it, in place of the voice rules: its heading, its lead and one numbered line per pair. */
export const renderHouseStyle = (style: HouseStyle): string => [
  `## House style (\`${style.version}\`)`,
  '',
  style.lead,
  '',
  style.pairs.map((pair, index) => `${index + 1}. ${pair.habit} Weak: ${pair.weak} Strong: ${pair.strong}`).join('\n'),
].join('\n');
