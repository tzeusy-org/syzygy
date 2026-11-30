# Figure readability round trip

Protocol `polaris-figure-readability-protocol/1`, for pursuit 2026-11-21 Q11 S5
(`syzygy-3efd.65`). It is an experiment's procedure, not a specification: it
changes no adopted requirement and binds no render. No product page or command
calls it.

## What it measures

The question is whether a figure can actually be read. A reader who sees only
the image of a figure Syzygy drew writes down its boxes and its arrows. That
transcription is then compared, by set comparison, with the boxes and arrows
the figure was drawn from.

- **Precision** is the share of what the reader wrote that the figure holds.
- **Recall** is the share of what the figure holds that the reader wrote.

Both figures are reported separately for boxes and for arrows. A reader's
score is `[Inferred]` evidence about readability, and never a verdict on the
figure. Where a ratio has nothing to count, it is Unknown and its reason is
given, never zero:

- `nothing-transcribed`: the reader wrote nothing of that kind;
- `nothing-drawn`: the figure holds nothing of that kind.

## Parts

| Step | Who | Where |
|---|---|---|
| Render figures to PNG, each with its model | script, offline | `scripts/render_figure_pngs.mjs --render` |
| Transcribe a PNG into boxes and arrows | operator's reader, **not performed by this bead** | below |
| Grade a transcription against its model | script, offline | `scripts/render_figure_pngs.mjs --grade` |

The snapshot helpers are in
`apps/three-surface-poc/src/polaris-generation/figure-snapshot.ts`. The formats
and the grader are in `packages/polaris-dossier/src/figure-readability.ts`.
Run `npm run build` first: the script loads both from this checkout's `dist`.

## Offline steps

### Render

```
node scripts/render_figure_pngs.mjs --render scripts/fixtures/figure-readability/rust-cli-render-input.json --out <new directory>
```

The input is a stored render input, in format
`polaris-figure-render-input/1`. That is a dossier's render input as JSON, with
each Map written as `{"$map": [[key, value], ...]}`. The committed one is the
rust-cli synthetic shape. A unit test pins that it is byte for byte that shape
and that it renders the same site. The script makes no dossier run and no
network call, and it reads no `run-*.agents/` directory.

The script renders the site with this checkout's renderer, writes it to a
temporary directory, and opens each figure's page from disk in the browser
harness (`cdp-browser.ts`), at 1440 by 900 CSS pixels and with the page's own
CSP. It captures the figure's drawn SVG, with 16 px of margin on each side, and
writes two files per figure into the new directory:

- `<figure>.png`, the image;
- `<figure>.model.json`, in format `polaris-figure-model/1`:
  - `figure`, the diagram id;
  - `boxes`, as `{id, label}`;
  - `arrows`, as `{id, from, to, label}`;
  - `image`, the SHA-256 of the PNG's bytes.

A figure that no page draws, or whose page shows its text form at this width,
has no PNG; the summary gives the reason (`no-page` or `not-drawn`). The exit
code is then 1.

### Grade

```
node scripts/render_figure_pngs.mjs --grade <figure>.model.json <transcription>.json
```

A transcription has format `polaris-figure-transcription/1`:

```json
{
  "format": "polaris-figure-transcription/1",
  "image": "<sha256 of the PNG the reader saw>",
  "session": { "id": "<reader session>", "reader": "model", "model": "<model id>" },
  "boxes": ["Arguments", "Directory walk"],
  "arrows": [{ "from": "Arguments", "to": "Directory walk" }]
}
```

A human reader has `"reader": "human"` and `"model": null`. The rules for
matching:

- A box is its label.
- An arrow is the ordered pair of its two ends' labels, so a reversed arrow
  counts once as extra and once as missing.
- An arrow's own label is not graded.
- Labels are compared after NFKC folding, lower-casing, and collapsing each
  run of white space to one space with none at either end.
- Each side is a set, so writing an item twice counts it once.

The score also lists the extra and the missing items.

The grader refuses, with every reason listed, and never scores:

- a transcription of another image than the model names;
- a model in which two boxes fold to one label, since an arrow could not then
  be read back to a box;
- a model arrow whose end is not a box;
- more than 500 boxes or 500 arrows;
- a label that is empty, or longer than 300 characters;
- any other malformed field.

## The reader step: an operator step this bead does not perform

The bead `syzygy-3efd.65` builds only the offline steps above. No image it
produces has been shown to any model or sent to any provider, and nothing in
the code sends one. This includes the agent session that built it: that session
did not open the PNG it rendered.

Once the owner has answered the question below, an operator could run the
reader step:

1. Rename the PNG to `<sha256>.png`, so its name says nothing about the figure.
2. Start one fresh reader session per image, with no other context. A session
   that has seen one figure is never shown another.
3. Show it the image once, and ask exactly: "List every box in this figure, one
   label per line, as written. Then list every arrow, one per line, as `from
   label -> to label`."
4. Write the answer into a transcription as given. Never correct a label
   toward the model.
5. Grade it with `--grade`.

### Open question for the owner

A rendered figure is rendered repository content: its box and arrow labels are
the draft's words about a repository's source. REQ-polaris-generation-035
admits one route for rendered content to reach a model, and that route covers
only the run's own rendered-design reviewer:

- the specification is `openspec/changes/dossier-url-declared-source-run/`;
- the content travels as an inert HTML-entity view over the REQ-048 tool route;
- the clause names no image, and no session outside the run's review roles.

So sending a figure PNG to a reader model is not covered by that clause.
`FIRST-SCREEN-RATING-PROTOCOL.md` states a rule of its own ("Send its
screenshot only to the provider that run declared"), but that rule is part of
a protocol, not an adopted requirement.

SEC-5 governs what rendered content may leave the machine, so the question is
treated as the owner's:

> May an operator send PNG images of rendered dossier figures to a model
> provider for the readability round trip? If so, under which provider consent:
> the one the figure's run declared, or a new one? And are images rendered
> from committed synthetic fixtures, which hold no repository's content,
> exempt?

The answer is recorded in the residuals of `syzygy-3efd.65`. Until it is
answered, only a human reader may run the reader step.
