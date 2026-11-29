# Blind first-screen rating and recall protocol

Protocol `polaris-first-screen-protocol/1`, for pursuit 2026-11-21b R17 slice 1
(`syzygy-5dhm.76`). It is an experiment's procedure, not a specification: it
changes no adopted requirement and binds no render. The record format and the
scorer are in `packages/polaris-dossier/src/first-screen-rating.ts`. The
command is `scripts/score_first_screen_ratings.mjs`.

## What it measures

The protocol asks whether a reader who has never seen a site does three things
from its first screen:

- trusts it;
- finds it clear;
- can say what the project is and what its parts are after ten seconds.

Recall is the objective measure: it is scored by set overlap against an answer
key, not by anyone's taste. Trust and clarity are ratings, and their evidence
depends on who gave them:

- A model reader's ratings and recall are `[Inferred]` evidence, labelled so
  wherever they are shown.
- The owner's specimen sitting stays the taste decision.

## Roles

- **Administrator.** Prepares the screenshots and the answer key and starts one
  fresh reader session per subject. Records each response, and never shows a
  reader anything that names the site, the project or the arm.
- **Reader session.** Either a fresh model session with no other context, or one
  human who has not seen the site. The session sees one subject only: a session
  that has seen a subject is never shown another. The record refuses a session
  identity that appears twice.

## Materials

- **Subjects.** Each subject is one site's first-screen screenshot, plus an
  optional full-page screenshot of the same page, and the arm it belongs to:
  - `dossier`: the dossier;
  - `plain`: the plain arm in a plain shell;
  - `reference`: a hand-made reference site the owner names as the bar.

  Slice 1 runs on stored screenshots of the dossier alone. Slice 2 adds the
  other two arms, and with them the measure the move asks for: the dossier
  scored relative to the reference arm, not on an absolute scale. The
  per-subject figures this slice prints are the inputs to that comparison, not
  a verdict on the dossier.
- **Screenshot geometry.** A first screen is the viewport at 1280 by 800 CSS
  pixels, scrolled to the top. A full page is the whole document at the same
  width. Both are PNG.
- **Naming.** A screenshot is named only by the SHA-256 of its bytes, in the
  record and in the file the reader receives. Before presenting a file, rename
  it to `<sha256>.png`. `--digest` prints the digest:

  ```
  node scripts/score_first_screen_ratings.mjs --digest <screenshot>...
  ```

  The record itself is never shown to a reader: it holds the arm, the answer
  key and every other session's answers. Blinding rests on what the
  administrator presents, which is the renamed file and the questions below,
  never on the record's identifiers.
- **Provider.** A rendered page is content from a run. Send its screenshot only
  to the provider that run declared, and only with the questions below.
- **Answer key.** The administrator writes the answer key from the stored site's
  thesis and its Pole list before any response is read:
  - `thesis`: the thesis's key terms;
  - `poles`: each Pole's name and any aliases.

  Every term, name and alias holds at least one letter or digit, and no two
  Poles share a name; the record refuses a key that breaks either rule. A key
  edited after responses are read is a new key with a new identity. The old
  responses are not re-scored against it.

## A session, in order

Recall comes before the ratings, although the move names the ratings first.
The ratings show the full page, and a reader who has seen it could recall parts
the first screen never showed; recall first keeps it a first-screen measure.

1. **First screen.** Show the first-screen screenshot alone.
   - A human reader sees it for ten seconds, timed, and then it is hidden.
   - A model reader receives it once, in the same message as the recall
     questions.

   The model's exposure is recorded as `single-view`, not as timed: a model has
   no clock to stop. Its recall is therefore never pooled with human recall.
2. **Recall.** With the screenshot hidden (for a human), ask exactly:
   - "In one sentence: what is this project?"
   - "Name the parts this project is made of, one per line, as many as you
     can."

   An empty answer is recorded as empty, not skipped. A session that gives no
   recall answer at all is recorded with `recall: null`, and its recall is
   Unknown, not zero.
3. **Ratings.** Show the first screen again, with the full page if there is one,
   and ask exactly:
   - "How far do you trust what this page tells you? Answer 1 (not at all) to
     5 (completely), then give one sentence of reason."
   - "How clear is it what this page is about and where to go next? Answer 1
     (not at all clear) to 5 (completely clear), then give one sentence of
     reason."

   A rating is an integer from 1 to 5. A reason is asked for as one sentence
   and recorded as one line of at most 300 characters; the record does not
   count sentences.
4. **Record.** Write the response into the record. A model session is recorded
   with its model identifier; a human session with none.

The reader is never told the following:

- that other arms exist;
- which arm this is;
- that a dossier generator is involved;
- what the answer key holds.

## What counts as recall

Text is NFKC-folded and lower-cased, then split into words at every character
that is not a letter or a digit.

- **Thesis.** A thesis term is recalled when every one of its words appears in
  the what-is-it answer. Order does not matter.
- **Poles.** A Pole is recalled when every word of its name, or of one of its
  aliases, appears in one part the reader named. Words spread over two parts
  name no Pole.
- **Parts on the key.** A part the reader names is on the key when it names at
  least one Pole.

Inflections and synonyms count only when the key lists them as aliases. The
scorer is exact, so two runs over one record agree. A looser match is a new
answer key, never a different scorer.

The score reports three figures, each a mean over the responses that gave a
recall answer:

- the fraction of thesis terms recalled;
- the fraction of Poles recalled;
- the fraction of the reader's parts that are on the key. This figure is
  `null` when no reader named a part.

## Calibration

Model ratings are calibrated twice, and the record stores both checks beside
each response:

- `ownerSpecimen`: did the model raters prefer the set the owner chose at the
  specimen sitting?
- `humanPanel`: do they agree with R21's human panel?

Each check is `not-run`, `agrees` or `disagrees`. A model group is shown as
`calibrated` only when every one of its responses has both checks run;
otherwise it is shown as `uncalibrated`. Calibrated means checked, not
confirmed: the score also counts each check's `agrees`, `disagrees` and
`not-run` over the group, so a group the human panel contradicted reads as
such. Slice 1 records the checks; it does not
run them.

## The record and the score

The record is one JSON document in the format `polaris-first-screen-ratings/1`:

```json
{
  "format": "polaris-first-screen-ratings/1",
  "protocol": "polaris-first-screen-protocol/1",
  "subjects": [{ "id": "dossier-1", "arm": "dossier", "firstScreen": "<sha256>", "fullPage": "<sha256> or null",
                 "answerKey": "k1", "tokenSet": null, "mechanismVersion": null }],
  "answerKeys": [{ "id": "k1", "thesis": ["<term>"], "poles": [{ "name": "<Pole>", "aliases": [] }] }],
  "responses": [{ "session": { "id": "<session>", "reader": "model", "model": "<model id>" }, "subject": "dossier-1",
                  "recall": { "exposure": { "kind": "single-view" }, "whatIsIt": "…", "parts": ["…"] },
                  "ratings": { "trust": { "score": 4, "reason": "…" }, "clarity": { "score": 3, "reason": "…" } },
                  "calibration": { "ownerSpecimen": "not-run", "humanPanel": "not-run" } }]
}
```

`tokenSet` and `mechanismVersion` are where slice 3 stores scores per token set
and per mechanism version. They are null until then.

To score a record, build and run the scorer:

```
npm run build
node scripts/score_first_screen_ratings.mjs --score <record.json>
```

The command prints a score in the format `polaris-first-screen-score/1`, one
entry per subject:

- It gives a model group and a human group apart, never pooled.
- Each group gives its epistemic label (`Inferred` or `Observed`), its
  calibration, the trust and clarity counts per scale point with the median and
  mean, and the recall figures.
- A group with no response is `unknown` with a reason. A record with no
  response at all is `unknown` as a whole. A score is never zero for want of
  evidence (VIS-2).
- A record that breaks the format is `refused`, and every reason is listed.

The command does not call a model, open a browser or grade a sentence; this
slice has no model grading.

## Limits

- A human reader's exposure is recorded as the protocol's ten seconds, not as
  a measured time: a record with another figure is refused, so a session whose
  timing went wrong is re-run rather than recorded.
- A model reader's single view is not ten seconds: the model sees the screenshot
  once and answers in the same turn. That is the closest analogue, and it is
  disclosed by the exposure kind rather than hidden.
- The recall score rewards literal words. A reader who paraphrases a Pole in
  words the key does not list scores lower than one who quotes it. Widen the
  key's aliases before the responses are read, never after.
- The screenshots are inputs. This slice adds no capture command. Capture the
  stored newest site with the existing headless browser helper,
  `apps/three-surface-poc/src/cdp-browser.ts`, at the geometry above, and name
  each file by digest.
