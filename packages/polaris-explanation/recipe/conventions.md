# Markup conventions — recipe version 1 (publication part)

The one named place where an authored page says what a block is
(`design.md`, "The recipe"). Publication and the checks read exactly
these. This file holds the conventions publication and its checks read
today (syzygy-x0j4.4.3, tasks 1.6 to 1.9); the conventions for kinds,
quotations, gap statements, marked disagreements and the journey's steps
are added by the tasks that check them (1.10 to 1.13, 1.16).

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
  every label occurs in it; a missing equivalent or label is a failed
  check, marked at the figure.

## Evidence references

`data-pex-ref="<path>#L<start>"` or `data-pex-ref="<path>#L<start>-L<end>"`
on the element that makes the statement, or on the drawing's element that
the reference supports. The path is the subject's, at the pinned commit.
Publication adds a route from the statement to the reference's entry in
the site's evidence page; whether the reference resolves is checked
separately (PEX-REQ-020).

## The reading route

`data-pex-opening` on the element that holds the opening and
`data-pex-journey` on the element that holds the journey. The contents'
navigation lists them, each figure's text equivalent and the evidence
routes of those, as the primary reading route.
