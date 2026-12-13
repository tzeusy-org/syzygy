# Markup conventions — recipe version 15 (publication part)

The one named place where an authored page says what a block is
(`design.md`, "The recipe"). Publication and the checks read exactly
these. This file holds the conventions publication and its checks read
today (syzygy-x0j4.4.3, tasks 1.6 to 1.9; syzygy-x0j4.4.4, tasks 1.10
to 1.13), and since version 6 the reading route's opening and journey,
a figure's edges and a gap statement about a figure (syzygy-x0j4.6.1,
tasks 3.1 and 3.2).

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
  anything else is refused whole, never cleaned. Write visible characters
  directly in UTF-8 and escape a literal ampersand as `&amp;`. Unsupported
  character references cause a refusal even in text.
- Words a reader would only hover for, or only hear, are refused: a
  `title` attribute on an element carrying a `data-pex-*` mark other than
  `data-pex-framing`, or on any element inside a block marked
  `data-pex-kind` or `data-pex-ref` (an `<abbr title>` among them); and an
  `aria-label`, `aria-labelledby` or `aria-describedby` on or inside any
  element carrying such a mark. One exception: an unmarked `<svg>` whose
  nearest marked ancestor is a figure marked `data-pex-figure` may name
  the drawing with `aria-label` or `aria-labelledby`. A page holding any
  of these is refused whole.
- A page links its siblings by name (`other.html#id`) and may link an
  outside address (`https://…`) for a reader to follow. It loads nothing
  from outside the site.
- The `id` prefix `pex-`, attributes `data-pex-shell`, `data-pex` and
  `tabindex`, and styles `all` and `overflow-x` belong to the shell. Publication
  provides a keyboard scroll region around a table or a drawing in a
  marked figure. Keep labels readable and the text equivalent outside
  the drawing. Style the table or SVG directly by class. A selector
  such as `figure > svg` stops matching when the shell inserts the box.
- Also reserved are the shell's words: the openings of its marks (`Check failed:`,
  `What a check shows:`, `[evidence:`, …) and its kind labels. A page whose
  text holds one is refused, however it is cased, spaced or hyphenated.
- A stylesheet may underline or overline text, in a style, and nothing
  more: no line-through, and no thickness or colour on a decoration.
- A stylesheet aligns flex and grid content at the start (`start`,
  `flex-start`, `normal`, `stretch`) or with `safe` (`safe center`), and
  raises or drops text only by keyword (`super`, `sub`, `middle`, ...),
  never by a length.

## Figures

Keep the condition and both outcomes in the same figure. In this example
the source checks for a cached value on line 2, returns it on line 3 and
computes a value on line 4 otherwise. Use the subject's own labels and
lines. Put `text-anchor` on each `<text>`. Putting it on a `<g>` refuses
the entire page. A group can carry the evidence for the marks it holds.

```html
<figure id="lookup" data-pex-figure="" data-pex-kind="implementation">
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100">
    <text x="8" y="55" data-pex-ref="cache.py#L2">Look up key</text>
    <g data-pex-ref="cache.py#L2-L3">
      <path data-pex-edge="" d="M100 50 L150 22 H196" fill="none" stroke="#333"/>
      <text x="154" y="17" text-anchor="middle">Hit</text>
      <text x="204" y="27">Return cached value</text>
    </g>
    <g data-pex-ref="cache.py#L2-L4">
      <path data-pex-edge="" d="M100 50 L150 78 H196" fill="none" stroke="#333"/>
      <text x="154" y="73" text-anchor="middle">Miss</text>
      <text x="204" y="83">Compute value</text>
    </g>
  </svg>
  <figcaption>When does a lookup require computation?</figcaption>
  <div data-pex-text-equivalent="">
    <p>Look up key. <span data-pex-condition="">Hit means the key is present.</span>
      Return cached value on a Hit. Compute value on a Miss.</p>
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
- Give a figure an `id` when a gap statement or the coach names it.
- Every SVG element that draws an edge, a condition or a transition (a
  line, a path, an arrow) carries `data-pex-edge=""`, and an evidence
  reference (`data-pex-ref`) on itself or on a `<g>` around it inside the
  drawing. A marked edge with no reference is kept as drawn and is a
  failed reference check, marked at the figure: publication never removes
  an edge. To leave out an edge the source does not support, leave it out
  of the drawing and say so in a gap statement inside the figure:

```html
<figure id="flow" data-pex-figure="" data-pex-kind="implementation">
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 60">
    <text x="10" y="20" data-pex-ref="src/app.py#L1">Message</text>
    <text x="120" y="20" data-pex-ref="src/app.py#L2">Send</text>
    <line data-pex-edge="" data-pex-ref="src/app.py#L1-L2"
          x1="70" y1="15" x2="115" y2="15" stroke="#333"/>
  </svg>
  <figcaption>A message is sent</figcaption>
  <div data-pex-text-equivalent=""><p>Message, then Send.</p></div>
  <p data-pex-gap="flow">The figure leaves out a retry: no admitted
    file supports one.</p>
</figure>
```

  A shape left unmarked is not read as an edge by any check; whether it
  draws one is the coach's judgment. An edge marked in a drawing outside
  a marked figure is a failed reference check, marked after the drawing.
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
  `data-pex-gap=""` on the element holding it. A gap statement about a
  figure names the figure's `id` (`data-pex-gap="flow"`) and stands
  inside that figure's block; one that names a figure and stands
  anywhere else is a failed check, marked where it stands.

A qualification with no block around it, or one that holds no character
but whitespace, format characters, combining marks or blank fillers
(empty, or words only in a `title`), is a failed check (PEX-REQ-034),
marked where it stands. Never hide a qualification's text by style: the
coach reports it. The shell's own marks stand inside the block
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
`data-pex-journey` on the element that holds the journey.
Put both marks inside the body. The body itself cannot be a stop. The contents'
navigation lists them, each figure's text equivalent and the evidence
routes of those, as the primary reading route.

### The opening

The opening is the first element marked `data-pex-opening`, in page
order. Mark introductory framing explicitly. An unmarked paragraph before
the purpose fails the opening check. The first block outside framing is
one of two things:

- a block of kind `declares`, with text, carrying an evidence reference
  of its own that resolves: the subject's own statement of what it is
  for;
- when the admitted files state no purpose, an Unknown block whose text
  is exactly the fixed form the hand-over gives, with that sentence as
  its reason:

```html
<section data-pex-opening="">
  <h1 data-pex-framing="">What it is for</h1>
  <p data-pex-kind="unknown"><span data-pex-reason="">The subject declares
    no purpose in the files admitted for this run.</span></p>
</section>
```

Anything else is a failed opening check, marked in the opening: a purpose
you infer is of kind `inference` and does not count, and a `declares`
block with no resolving reference does not either. A site with no opening
fails the check, marked in the contents.

### The journey

The site gives one journey, in the element marked `data-pex-journey`, on
the opening's page or on a page the opening's page links to. Inside it,
in this order:

- the starting input: a block of a kind (never framing) marked
  `data-pex-input`;
- two or more steps: each a block of a kind (never framing) marked
  `data-pex-step`;
- the outcome: a block of a kind (never framing) marked
  `data-pex-outcome`.

Give each part its own block of text. Use exactly one input and one
outcome. After the outcome, put the following material on the journey
page or on a page linked onward from it without returning through the
opening page. Give every branch and limit its own kind. Include at least
one block of a kind with text marked `data-pex-branch` or
`data-pex-limit` (what changes under a named condition, or where the
journey stops), or, where you identified none, a
block whose text is exactly the fixed form the hand-over gives:

```html
<section id="run" data-pex-journey="">
  <h2 data-pex-framing="">One call</h2>
  <p data-pex-kind="declares" data-pex-input=""
     data-pex-ref="README.md#L3">A call to get(url).</p>
  <ol data-pex-framing="">
    <li data-pex-step="" data-pex-kind="implementation"
        data-pex-ref="src/api.py#L10-L14">The call builds a request.</li>
    <li data-pex-step="" data-pex-kind="implementation"
        data-pex-ref="src/sessions.py#L40-L52">The session sends it.</li>
  </ol>
  <p data-pex-kind="implementation" data-pex-outcome=""
     data-pex-ref="src/models.py#L4">A Response comes back.</p>
</section>
<p data-pex-kind="implementation" data-pex-limit=""
   data-pex-ref="src/adapters.py#L9">A timeout ends the call.</p>
```

Where you can give no journey, put in its place, inside the element
marked `data-pex-journey`, a block of kind `unknown` with its reason.
Anything else is a failed journey check, marked at the journey; a site
with no element marked `data-pex-journey` fails it, marked in the
contents.
