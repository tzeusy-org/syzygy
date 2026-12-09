# Markup conventions — recipe version 5 (publication part)

The one named place where an authored page says what a block is
(`design.md`, "The recipe"). Publication and the checks read exactly
these. This file holds the conventions publication and its checks read
today (syzygy-x0j4.4.3, tasks 1.6 to 1.9; syzygy-x0j4.4.4, tasks 1.10
to 1.13); the convention for the journey's steps is added by the task
that checks it (1.16).

## Files

- An author's result is flat files under `out/`: pages ending `.html` and
  stylesheets ending `.css`, each named with lowercase letters, digits,
  `.`, `_` and `-`. Any other file is refused as `unlisted-file`.
- A page is UTF-8, opens with `<!DOCTYPE html>`, and is one `<html>`
  holding `<head>` (only `<meta charset="utf-8">`, `<title>` and
  `<link rel="stylesheet" href="name.css">`) then `<body>`.
- Every attribute value is quoted. Every element but a void one (`br`,
  `hr`, `meta`, `link`) is closed by its own end tag; an SVG element may
  close itself with `/>`.
- Only the constructs `constructs.json` lists are admitted. A page holding
  anything else is refused whole, never cleaned.
- A page links its siblings by name (`other.html#id`) and may link an
  outside address (`https://…`) for a reader to follow. It loads nothing
  from outside the site.
- The `id` prefix `pex-` and the attribute `data-pex-shell` are the
  shell's.
- So are the shell's words: the openings of its marks (`Check failed:`,
  `What a check shows:`, `[evidence:`, …) and its kind labels. A page whose
  text holds one is refused, however it is cased, spaced or hyphenated.
- A stylesheet may underline or overline text, in a style, and nothing
  more: no line-through, and no thickness or colour on a decoration.
- A stylesheet aligns flex and grid content at the start (`start`,
  `flex-start`, `normal`, `stretch`) or with `safe` (`safe center`), and
  raises or drops text only by keyword (`super`, `sub`, `middle`, ...),
  never by a length.

## Figures

A figure is one block:

```html
<figure data-pex-figure="">
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 120">
    <text x="10" y="20">Request</text>
    …
  </svg>
  <figcaption>What the figure shows, in one line</figcaption>
  <div data-pex-text-equivalent="">
    <ol><li>Request …</li> …</ol>
  </div>
</figure>
```

- The drawing is inline SVG, and every label is an SVG `<text>`, so a
  parser reads it. A drawing with no `<text>` label is not a figure for
  the label check: that check is recorded as not run.
- The text equivalent is the element marked `data-pex-text-equivalent`
  inside the figure. It names every label the drawing shows and states
  the figure's order, conditions and outcomes. Publication checks that
  every label of every drawing in the figure occurs in it; a missing
  equivalent or label is a failed check, marked at the figure. The coach
  reads whether it states the order, the conditions and the outcomes,
  and reports a trust failure where it does not.
- Every drawing stands in a figure marked `data-pex-figure`. A drawing
  anywhere else has no text equivalent: its check fails, marked beside
  it.
- A figure holds no other figure marked `data-pex-figure`. A page that
  nests one is refused, since the outer figure would be read with the
  inner one's text equivalent and labels.

## Evidence references

`data-pex-ref="<path>#L<start>"` or `data-pex-ref="<path>#L<start>-L<end>"`
on the element that makes the statement, or on the drawing's element that
the reference supports. The path is the subject's, at the pinned commit,
with `/` between segments; lines count from 1, and the last line of a
file that ends with a line break is the line before it. Publication adds
a route from the statement to the reference's entry in the site's
evidence page, which shows the path, the pinned commit, the lines and,
when the reference resolves, the text of those lines.

A reference resolves when its path is in the source the run admitted, the
file is UTF-8 text, and the lines exist in it (PEX-REQ-020). A path the
run excluded fails as `excluded-content`; a path not at the pinned commit
as `path-absent`; lines past the end as `range-absent`; a file that is
not text as `not-text`; a reference not in this form as
`malformed-reference`. A failing reference is marked inside its block,
and the block stays. A resolving reference shows only that the cited text
exists at the pinned commit; it does not show that the statement is
right.

## Quotations

A quotation is the text of the element that carries both `data-pex-ref`
and `data-pex-quote=""`, usually a `<q>` or a `<blockquote>`:

```html
<p data-pex-kind="declares">The README promises
  <q data-pex-ref="README.md#L3" data-pex-quote="">one command, no setup</q>.</p>
```

It must equal the text of the cited lines once every run of whitespace in
both is one space and the ends are trimmed. Nothing else may differ: not
a word, a letter's case or a punctuation mark. An omission is written
`[…]` (the one character U+2026 between brackets), and the parts around
it must occur in the lines in order, the first at their start and the
last at their end. An omission stands between words, never inside one:
`not […] safe` does not quote `nothing but safe`. A quotation that is
only an omission quotes nothing and fails. A quotation that differs
fails as `quotation-mismatch`.

## Kinds of statement

Every block of a page is marked with exactly one of:

| Mark | Kind | Reference |
|---|---|---|
| `data-pex-kind="declares"` | what the subject declares: its stated intent or promise | at least one |
| `data-pex-kind="implementation"` | what its implementation holds | at least one |
| `data-pex-kind="work"` | what its work record shows, from records in the admitted source only | at least one |
| `data-pex-kind="inference"` | the author's inference | at least one |
| `data-pex-kind="unknown"` | Unknown | none needed; a reason is |
| `data-pex-framing=""` | framing: a heading, a transition, a pointer to another page; it states nothing about the subject | none |

- A block is the element that carries the mark: a heading, paragraph,
  list, list item, table, figure, section or any other element. Every
  element and text inside it belongs to it, except a block marked inside
  it, which is a block of its own. A reference counts for the block when
  it is on the block or on an element inside it. Mark the element that
  holds one statement: a framing mark on an element whose text states a
  fact about the subject is a trust failure the coach reports.
- Text that no marked element holds is an unmarked block: a failed check,
  marked at the block. So is a block with both marks, a kind name not in
  the table, and a block of the first four kinds with no reference. An
  inference with no reference is not an inference: write it as Unknown.
- Every kind is the author's reading of the source. The shell labels
  each kind in words at the start of its block, and never calls a
  statement observed.
- An Unknown block holds its reason in an element marked
  `data-pex-reason=""`:

```html
<p data-pex-kind="unknown">Whether the cache is shared between users is
  Unknown: <span data-pex-reason="">no admitted file configures it</span>.</p>
```

## Qualifications

A qualification is written inside the block of the statement or figure it
qualifies, never in a footnote, another page, a `title` attribute or
anything a reader must open or hover:

- a condition that limits a statement: `data-pex-condition=""` on the
  element holding it;
- an Unknown's reason: `data-pex-reason=""`, as above;
- a gap statement, saying what a figure or statement leaves out:
  `data-pex-gap=""` on the element holding it.

A qualification with no block around it, or one that holds no text a
reader sees (empty, or words only in a `title`), is a failed check
(PEX-REQ-034), marked where it stands. The shell's own marks stand inside the block
they are about.

## Marked disagreements

When what the subject declares and what its implementation holds
disagree, the author writes both blocks, on the same page, each with an
`id`, and each names the other with `data-pex-disagrees`:

```html
<p id="said" data-pex-kind="declares" data-pex-disagrees="done"
   data-pex-ref="README.md#L8">It promises retries on failure.</p>
<p id="done" data-pex-kind="implementation" data-pex-disagrees="said"
   data-pex-ref="src/client.py#L40-L52">The client makes one attempt.</p>
```

The shell shows the disagreement in both blocks. A disagreement whose
other side is missing, is not a block of the other kind, or does not name
this block back is a failed check, marked at the side that is present.

## Links

A link to another page or fragment of the site must reach a published
file and an element with that `id` in it; one that does not is a failed
check, marked where the link stands, and the link is kept. A link with a
scheme (`https:`, `mailto:`) or starting `//` is marked as external; the
capability never fetches it.

## The reading route

`data-pex-opening` on the element that holds the opening and
`data-pex-journey` on the element that holds the journey. The contents'
navigation lists them, each figure's text equivalent and the evidence
routes of those, as the primary reading route.
