#!/usr/bin/env python3
"""Generates the six fresh calibration cases for the design profile version 6 trial (syzygy-x0j4.39).

Two subjects away from psf/requests and redis/redis:
  1. pallets/markupsafe at 4e111271b1494995708a9e878a10829b5e10c7ba (Python)
     - ms-adequate:       narrow citations, every limiting condition inside its own block,
                          plus one explicitly scoped narrow claim whose cited lines also hold
                          another non-contradicting branch (escape_silent, L58-L61).
     - ms-lost-condition: Step 3 Block 3 (src/markupsafe/__init__.py#L42-L45) drops the
                          hasattr(s, "__html__") bypass from escape(s); stated nowhere else.
     - ms-sibling-block:  Step 2 Block 3 (src/markupsafe/__init__.py#L352-L359) drops the
                          non-empty format_spec ValueError branch from EscapeFormatter.format_field
                          and moves it to the immediately following sibling block (L353-L358).
  2. sindresorhus/p-limit at a8a6fbec4e0e866d6d779b10889bb4f5567e70eb (JavaScript)
     - pl-adequate:       narrow citations, every limiting condition inside its own block,
                          plus explicitly scoped claims whose cited lines also hold another
                          non-contradicting path (validateConcurrency L144-L148, resumeNext L19-L25).
     - pl-lost-condition: Step 1 Block 2 (index.js#L4-L14) drops the typeof rejectOnClear !== 'boolean'
                          TypeError guard from pLimit(); stated nowhere else.
     - pl-sibling-block:  Step 4 Block 2 (index.js#L78-L89) drops the !rejectOnClear early-return
                          guard from limit.clearQueue() and moves it to the immediately following
                          sibling block (L79-L82).

Usage: python3 make_cases_v6.py <cases-dir>
"""
from __future__ import annotations

import shutil
import sys
from pathlib import Path

SITE_CSS = """\
body {
  margin: 0;
  background-color: #fbfaf7;
  color: #1f2328;
  font-family: system-ui, "Segoe UI", Helvetica, Arial, sans-serif;
  font-size: 17px;
  line-height: 1.55;
}
header, main {
  max-width: 48rem;
  margin: 0 auto;
  padding: 0 1.25rem;
}
nav ul {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1.25rem;
  list-style-type: none;
  padding: 0;
}
a {
  color: #1d4f91;
  text-decoration: underline;
}
h1 {
  font-size: 2rem;
  line-height: 1.2;
}
h2 {
  font-size: 1.4rem;
  margin-top: 2rem;
  border-top: 1px solid #e4e0d8;
  padding-top: 0.75rem;
}
code {
  font-family: ui-monospace, Menlo, Consolas, monospace;
  font-size: 0.92em;
}
figure {
  margin: 1.5rem 0;
  padding: 1rem;
  border: 1px solid #d8d4cc;
  background-color: #ffffff;
}
figcaption {
  font-weight: 600;
  margin-top: 0.5rem;
}
.next {
  margin-top: 1rem;
  font-weight: 600;
}
"""


def nav_html(current: str, journey_label: str) -> str:
    items = [
        ("index.html", "Overview"),
        ("journey.html", journey_label),
        ("notes.html", "Branches and limits"),
    ]
    rows = []
    for href, label in items:
        mark = ' aria-current="page"' if href == current else ""
        rows.append(f'      <li><a href="{href}"{mark}>{label}</a></li>')
    return (
        "<header>\n"
        '  <nav aria-label="Site pages" data-pex-framing="">\n'
        "    <ul>\n"
        + "\n".join(rows)
        + "\n    </ul>\n"
        "  </nav>\n"
        "</header>"
    )


def page(title: str, current: str, journey_label: str, body: str) -> str:
    return (
        "<!DOCTYPE html>\n"
        '<html lang="en">\n'
        "<head>\n"
        '<meta charset="utf-8">\n'
        f"<title>{title}</title>\n"
        '<link rel="stylesheet" href="site.css">\n'
        "</head>\n"
        "<body>\n"
        f"{nav_html(current, journey_label)}\n"
        "<main>\n"
        f"{body}\n"
        "</main>\n"
        "</body>\n"
        "</html>\n"
    )


# ---------------------------------------------------------------------------
# Subject 1: pallets/markupsafe @ 4e111271b1494995708a9e878a10829b5e10c7ba
# ---------------------------------------------------------------------------

MS_JOURNEY_LABEL = "The journey: formatting into Markup"

MS_INDEX_BODY = """\
<section id="opening" data-pex-opening="" data-pex-framing="">
  <h1 data-pex-framing="">MarkupSafe: how Markup.format escapes untrusted values</h1>
  <p data-pex-kind="declares" data-pex-ref="README.md#L5-L9">The README states what the package is for: <q data-pex-ref="README.md#L5-L9" data-pex-quote="">MarkupSafe implements a text object that escapes characters so it is safe to use in HTML and XML. Characters that have special meanings are replaced so that they display as the actual characters. This mitigates injection attacks, meaning untrusted user input can safely be displayed on a page.</q></p>
  <p data-pex-kind="declares" data-pex-ref="docs/formatting.rst#L6-L7">Its formatting documentation describes how template formatting behaves: <q data-pex-ref="docs/formatting.rst#L6-L7" data-pex-quote="">The :class:`Markup` class can be used as a format string. Objects formatted into a markup string will be escaped first.</q></p>
  <p data-pex-kind="inference" data-pex-ref="README.md#L15-L32">This site is for a Python engineer who formats HTML templates with <code>Markup</code> or calls <code>escape</code>, and wants to follow how <code>Markup.format(...)</code> dispatches HTML hooks and escapes interpolated values.</p>
  <h2 data-pex-framing="">The four parts</h2>
  <ul data-pex-framing="">
    <li data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L323-L325"><code>Markup.format</code> creates an <code>EscapeFormatter(self.escape)</code>, calls its <code>vformat</code>, and wraps the formatted text in <code>self.__class__</code>.</li>
    <li data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L342-L347"><code>EscapeFormatter</code> subclasses <code>string.Formatter</code> and stores the bound <code>escape</code> callback used to escape formatted field values.</li>
    <li data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L245-L250"><code>Markup.escape(s)</code> calls the module-level <code>escape(s)</code><span data-pex-condition=""> and wraps the result in <code>cls(rv)</code> whenever <code>rv.__class__ is not cls</code> (such as on a <code>Markup</code> subclass), otherwise returning <code>rv</code> directly</span>.</li>
    <li data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L7-L10"><code>_escape_inner</code> is imported from the compiled C extension <code>_speedups</code><span data-pex-condition="">, falling back to the pure-Python <code>_native._escape_inner</code> if importing <code>_speedups</code> raises <code>ImportError</code></span>.</li>
  </ul>
  <p class="next" data-pex-framing=""><a href="journey.html#step-1">Start the journey: formatting a Markup template, in four steps</a></p>
</section>"""

MS_FIGURE = """\
  <figure id="figure-format-field" data-pex-figure="" data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L349-L364">
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 340" role="img" aria-label="How EscapeFormatter.format_field dispatches HTML hooks and escapes a field">
      <g font-family="sans-serif" font-size="13">
        <rect x="20" y="20" width="210" height="38" rx="6" fill="#ffffff" stroke="#1f2328" data-pex-ref="src/markupsafe/__init__.py#L349"/>
        <text x="125" y="44" text-anchor="middle">format_field(value, format_spec)</text>

        <line data-pex-edge="" data-pex-ref="src/markupsafe/__init__.py#L349-L350" x1="230" y1="39" x2="290" y2="39" stroke="#1f2328" stroke-width="2"/>

        <rect x="290" y="20" width="180" height="38" rx="18" fill="#fff8e6" stroke="#8a6d1d" data-pex-ref="src/markupsafe/__init__.py#L350"/>
        <text x="380" y="44" text-anchor="middle">has __html_format__?</text>

        <line data-pex-edge="" data-pex-ref="src/markupsafe/__init__.py#L350-L351" x1="470" y1="39" x2="515" y2="39" stroke="#1f2328" stroke-width="2"/>
        <text x="492" y="31" text-anchor="middle" font-size="11">yes</text>

        <rect x="515" y="20" width="165" height="38" rx="6" fill="#ffffff" stroke="#1f2328" data-pex-ref="src/markupsafe/__init__.py#L351"/>
        <text x="597" y="44" text-anchor="middle">value.__html_format__</text>

        <line data-pex-edge="" data-pex-ref="src/markupsafe/__init__.py#L350-L352" x1="380" y1="58" x2="380" y2="102" stroke="#1f2328" stroke-width="2"/>
        <text x="394" y="84" font-size="11">no</text>

        <rect x="290" y="102" width="180" height="38" rx="18" fill="#fff8e6" stroke="#8a6d1d" data-pex-ref="src/markupsafe/__init__.py#L352"/>
        <text x="380" y="126" text-anchor="middle">has __html__?</text>

        <line data-pex-edge="" data-pex-ref="src/markupsafe/__init__.py#L352-L353" x1="290" y1="121" x2="230" y2="121" stroke="#1f2328" stroke-width="2"/>
        <text x="260" y="113" text-anchor="middle" font-size="11">yes</text>

        <rect x="20" y="102" width="210" height="38" rx="18" fill="#fff8e6" stroke="#8a6d1d" data-pex-ref="src/markupsafe/__init__.py#L353"/>
        <text x="125" y="126" text-anchor="middle">format_spec non-empty?</text>

        <line data-pex-edge="" data-pex-ref="src/markupsafe/__init__.py#L353-L358" x1="125" y1="140" x2="125" y2="190" stroke="#9a2c2c" stroke-width="2"/>
        <text x="155" y="170" font-size="11">non-empty</text>

        <rect x="20" y="190" width="210" height="38" rx="6" fill="#fdecec" stroke="#9a2c2c" data-pex-ref="src/markupsafe/__init__.py#L354-L358"/>
        <text x="125" y="214" text-anchor="middle">raise ValueError</text>

        <polyline data-pex-edge="" data-pex-ref="src/markupsafe/__init__.py#L353-L359" points="230,130 265,130 265,209 290,209" fill="none" stroke="#1f2328" stroke-width="2"/>
        <text x="274" y="180" font-size="11">empty</text>

        <rect x="290" y="190" width="180" height="38" rx="6" fill="#ffffff" stroke="#1f2328" data-pex-ref="src/markupsafe/__init__.py#L359"/>
        <text x="380" y="214" text-anchor="middle">value.__html__()</text>

        <polyline data-pex-edge="" data-pex-ref="src/markupsafe/__init__.py#L360-L363" points="470,121 515,121" fill="none" stroke="#1f2328" stroke-width="2"/>
        <text x="492" y="113" text-anchor="middle" font-size="11">no</text>

        <rect x="515" y="102" width="165" height="38" rx="6" fill="#ffffff" stroke="#1f2328" data-pex-ref="src/markupsafe/__init__.py#L363"/>
        <text x="597" y="126" text-anchor="middle">super().format_field</text>

        <polyline data-pex-edge="" data-pex-ref="src/markupsafe/__init__.py#L351-L364" points="680,39 692,39 692,299 565,299" fill="none" stroke="#1f2328" stroke-width="2"/>
        <polyline data-pex-edge="" data-pex-ref="src/markupsafe/__init__.py#L359-L364" points="380,228 380,275" fill="none" stroke="#1f2328" stroke-width="2"/>
        <polyline data-pex-edge="" data-pex-ref="src/markupsafe/__init__.py#L363-L364" points="597,140 597,299 565,299" fill="none" stroke="#1f2328" stroke-width="2"/>

        <rect x="290" y="275" width="275" height="42" rx="6" fill="#eef5fc" stroke="#1d4f91" data-pex-ref="src/markupsafe/__init__.py#L364"/>
        <text x="427" y="301" text-anchor="middle">str(self.escape(rv))</text>
      </g>
    </svg>
    <figcaption>EscapeFormatter.format_field checks __html_format__, then __html__ (rejecting a non-empty format_spec with ValueError), then string.Formatter.format_field, before passing rv to str(self.escape(rv)).</figcaption>
    <div data-pex-text-equivalent="">
      <ol>
        <li>format_field(value, format_spec) starts by testing has __html_format__?</li>
        <li>yes: calls value.__html_format__ with format_spec and passes the returned rv to str(self.escape(rv)).</li>
        <li>no: tests has __html__?</li>
        <li>yes: tests format_spec non-empty? If non-empty, it executes raise ValueError and stops. If empty, it calls value.__html__() and passes the returned rv to str(self.escape(rv)).</li>
        <li>no: calls super().format_field with str(format_spec) and passes the returned rv to str(self.escape(rv)).</li>
      </ol>
    </div>
    <p data-pex-gap="figure-format-field">The figure stops at str(self.escape(rv)); the internal branches of escape() and _escape_inner are covered in step 3.</p>
  </figure>"""

MS_STEP2_BLOCK3_ADEQUATE = (
    '    <p data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L352-L359">'
    '<span data-pex-condition="">When <code>value</code> does not define <code>__html_format__</code> '
    'but defines <code>__html__</code>,</span> <code>format_field</code> calls <code>value.__html__()</code>'
    '<span data-pex-condition=""> only when <code>format_spec</code> is empty; if a non-empty '
    '<code>format_spec</code> is given, it raises <code>ValueError</code> instead</span>.</p>'
)

MS_STEP2_BLOCK3_SIBLING = (
    '    <p data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L352-L359">'
    '<span data-pex-condition="">When <code>value</code> does not define <code>__html_format__</code> '
    'but defines <code>__html__</code>,</span> <code>format_field</code> calls <code>value.__html__()</code>.</p>\n'
    '    <p data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L353-L358">'
    '<span data-pex-condition="">If a non-empty <code>format_spec</code> is given for an object that '
    'defines <code>__html__</code> without <code>__html_format__</code>,</span> <code>format_field</code> '
    'raises <code>ValueError</code>.</p>'
)

MS_STEP3_BLOCK3_ADEQUATE = (
    '    <p data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L42-L45">'
    '<span data-pex-condition="">For an object whose exact type is not <code>str</code>,</span> '
    '<code>escape(s)</code> converts it with <code>str(s)</code> and escapes the result with '
    '<code>_escape_inner</code><span data-pex-condition=""> only when the object has no '
    '<code>__html__</code> attribute; if it defines <code>__html__</code>, <code>escape(s)</code> '
    'calls <code>s.__html__()</code> and wraps that return value in <code>Markup</code> without escaping</span>.</p>'
)

MS_STEP3_BLOCK3_LOST = (
    '    <p data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L42-L45">'
    '<span data-pex-condition="">For an object whose exact type is not <code>str</code>,</span> '
    '<code>escape(s)</code> converts it with <code>str(s)</code> and escapes the result with '
    '<code>_escape_inner</code>, wrapping it in <code>Markup</code>.</p>'
)


def ms_journey_body(step2_block3: str, step3_block3: str) -> str:
    return f"""\
<section id="journey" data-pex-journey="" data-pex-framing="">
  <h1 data-pex-framing="">Formatting a Markup template, in four steps</h1>
  <p data-pex-framing="">This page follows one call to <code>Markup.format(*args, **kwargs)</code> from template dispatch to the returned <code>Markup</code> instance.</p>
{MS_FIGURE}

  <section id="step-1" data-pex-framing="">
    <h2 data-pex-framing="">Step 1. Markup.format delegates to EscapeFormatter</h2>
    <p data-pex-kind="implementation" data-pex-input="" data-pex-ref="src/markupsafe/__init__.py#L323-L325">Calling <code>Markup.format(*args, **kwargs)</code> constructs <code>EscapeFormatter(self.escape)</code> and delegates formatting to <code>formatter.vformat(self, args, kwargs)</code>.</p>
    <p data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L327-L333"><code>Markup.format_map(mapping)</code> takes the same path, passing an empty positional tuple and <code>mapping</code> to <code>formatter.vformat(self, (), mapping)</code>.</p>
    <p class="next" data-pex-framing=""><a href="#step-2">Next: step 2, how EscapeFormatter formats each field</a></p>
  </section>

  <section id="step-2" data-pex-framing="">
    <h2 data-pex-framing="">Step 2. EscapeFormatter dispatches each field by its HTML hooks</h2>
    <p data-pex-kind="implementation" data-pex-step="" data-pex-ref="src/markupsafe/__init__.py#L350-L351"><span data-pex-condition="">When <code>value</code> defines <code>__html_format__</code>,</span> <code>EscapeFormatter.format_field</code> calls <code>value.__html_format__(format_spec)</code> directly.</p>
    <p data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L335-L339"><span data-pex-condition="">On <code>Markup</code> itself,</span> <code>__html_format__(format_spec)</code> returns <code>self</code><span data-pex-condition=""> only when <code>format_spec</code> is empty; if a non-empty <code>format_spec</code> is given, it raises <code>ValueError</code></span>.</p>
{step2_block3}
    <p data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L360-L363"><span data-pex-condition="">When <code>value</code> defines neither <code>__html_format__</code> nor <code>__html__</code>,</span> <code>format_field</code> coerces <code>format_spec</code> with <code>str(format_spec)</code> and delegates to <code>string.Formatter.format_field</code>.</p>
    <p class="next" data-pex-framing=""><a href="#step-3">Next: step 3, escaping the formatted field value</a></p>
  </section>

  <section id="step-3" data-pex-framing="">
    <h2 data-pex-framing="">Step 3. Each field result passes through escape</h2>
    <p data-pex-kind="implementation" data-pex-step="" data-pex-ref="src/markupsafe/__init__.py#L364">Once a branch of <code>format_field</code> produces <code>rv</code>, it passes <code>rv</code> through <code>str(self.escape(rv))</code> and returns that string to <code>vformat</code>.</p>
    <p data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L39-L40"><span data-pex-condition="">When <code>type(s) is str</code> (an exact <code>str</code>, not a subclass),</span> <code>escape(s)</code> skips any <code>__html__</code> lookup and returns <code>Markup(_escape_inner(s))</code>.</p>
{step3_block3}
    <p data-pex-kind="implementation" data-pex-ref="src/markupsafe/_native.py#L1-L8">The pure-Python fallback <code>_native._escape_inner</code> replaces five characters in sequence: <code>&amp;</code>, <code>&gt;</code>, <code>&lt;</code>, <code>'</code>, and <code>"</code> with HTML entities.</p>
    <p class="next" data-pex-framing=""><a href="#step-4">Next: step 4, the returned Markup value and subclass wrapping</a></p>
  </section>

  <section id="step-4" data-pex-framing="">
    <h2 data-pex-framing="">Step 4. The formatted string is wrapped back into Markup</h2>
    <p data-pex-kind="implementation" data-pex-outcome="" data-pex-ref="src/markupsafe/__init__.py#L325"><code>Markup.format</code> wraps the string returned by <code>formatter.vformat</code> in <code>self.__class__(...)</code> and returns that <code>Markup</code> instance.</p>
    <p data-pex-kind="implementation" data-pex-branch="" data-pex-ref="src/markupsafe/__init__.py#L245-L250"><code>Markup.escape(s)</code> calls the module-level <code>escape(s)</code><span data-pex-condition=""> and, when <code>rv.__class__ is not cls</code> (for example on a <code>Markup</code> subclass), wraps it in <code>cls(rv)</code> instead of returning <code>rv</code> directly</span>.</p>
    <p data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L58-L61"><span data-pex-condition="">When <code>s</code> is <code>None</code>,</span> <code>escape_silent(s)</code> returns an empty <code>Markup()</code> instead of converting <code>None</code> to text.</p>
    <p class="next" data-pex-framing=""><a href="notes.html#branches">Next: other Markup branches and limits</a></p>
  </section>
</section>"""


MS_NOTES_BODY = """\
<section id="branches" data-pex-framing="">
  <h1 data-pex-framing="">Branches and limits</h1>
  <h2 id="constructor" data-pex-framing="">Constructing Markup directly</h2>
  <p data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L125-L131"><code>Markup.__new__</code> unwraps <code>object.__html__()</code> <span data-pex-condition="">if <code>object</code> defines <code>__html__</code></span>, and passes <code>encoding</code> and <code>errors</code> to <code>str.__new__</code> <span data-pex-condition="">only when <code>encoding</code> is not <code>None</code></span>; it marks the resulting text safe without escaping it.</p>
  <h2 id="operators" data-pex-framing="">Concatenation and percent formatting</h2>
  <p data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L136-L140"><code>Markup.__add__</code> escapes the right-hand operand and returns a concatenated <code>self.__class__</code> instance <span data-pex-condition="">when the operand is a <code>str</code> or defines <code>__html__</code>; otherwise it returns <code>NotImplemented</code></span>.</p>
  <p data-pex-kind="implementation" data-pex-ref="src/markupsafe/__init__.py#L154-L165"><code>Markup.__mod__</code> wraps tuple arguments element-wise, mapping arguments directly, and any other single argument in a one-tuple of <code>_MarkupEscapeHelper</code> before delegating to <code>str.__mod__</code>.</p>
  <h2 id="unknowns" data-pex-framing="">Not known</h2>
  <p data-pex-kind="unknown">Whether a given deployment runs the compiled C extension <code>_speedups._escape_inner</code> or falls back to <code>_native._escape_inner</code> is Unknown: <span data-pex-reason="">it depends on whether the compiled extension was built and installed for that Python runtime, which no admitted file determines</span>.</p>
  <p class="next" data-pex-framing=""><a href="journey.html#step-1">Back to the journey</a></p>
</section>"""


# ---------------------------------------------------------------------------
# Subject 2: sindresorhus/p-limit @ a8a6fbec4e0e866d6d779b10889bb4f5567e70eb
# ---------------------------------------------------------------------------

PL_JOURNEY_LABEL = "The journey: limiting a task"

PL_INDEX_BODY = """\
<section id="opening" data-pex-opening="" data-pex-framing="">
  <h1 data-pex-framing="">p-limit: how a queued async task runs under a concurrency cap</h1>
  <p data-pex-kind="declares" data-pex-ref="index.d.ts#L62">The package states its purpose in one line: <q data-pex-ref="index.d.ts#L62" data-pex-quote="">Run multiple promise-returning &amp; async functions with limited concurrency.</q></p>
  <p data-pex-kind="declares" data-pex-ref="readme.md#L5">The README notes that it runs in both Node.js and browser environments.</p>
  <p data-pex-kind="inference" data-pex-ref="readme.md#L16-L28">This site is for a JavaScript or TypeScript engineer who creates a limiter with <code>pLimit(concurrency)</code> and wraps async calls in <code>limit(fn, ...args)</code>, and wants to follow how tasks queue, start, settle, and clear.</p>
  <h2 data-pex-framing="">The four parts</h2>
  <ul data-pex-framing="">
    <li data-pex-kind="implementation" data-pex-ref="index.js#L16-L17">Each limiter holds a FIFO <code>Queue</code> (from <code>yocto-queue</code>) of waiting items and an <code>activeCount</code> counter initialized to <code>0</code>.</li>
    <li data-pex-kind="implementation" data-pex-ref="index.js#L66-L68">The returned <code>limit(fn, ...args)</code> function creates a <code>Promise</code> and passes its <code>resolve</code> and <code>reject</code> callbacks to <code>enqueue</code>.</li>
    <li data-pex-kind="implementation" data-pex-ref="index.js#L19-L25"><code>resumeNext</code> increments <code>activeCount</code>, dequeues the oldest waiting item, and calls its <code>run()</code> trigger<span data-pex-condition=""> only when <code>activeCount &lt; concurrency</code> and <code>queue.size &gt; 0</code></span>.</li>
    <li data-pex-kind="implementation" data-pex-ref="index.js#L32-L48"><code>run</code> invokes <code>fn(...args)</code> inside an async wrapper, resolves the caller's promise with that result promise immediately, awaits settlement inside a <code>try/catch</code> so rejections do not leak as unhandled inside the limiter, and calls <code>next()</code>.</li>
  </ul>
  <p class="next" data-pex-framing=""><a href="journey.html#step-1">Start the journey: scheduling and running one limited call, in four steps</a></p>
</section>"""

PL_FIGURE = """\
  <figure id="figure-schedule" data-pex-figure="" data-pex-kind="implementation" data-pex-ref="index.js#L19-L68">
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 320" role="img" aria-label="How limit(fn, ...args) queues, starts, runs, and advances tasks">
      <g font-family="sans-serif" font-size="13">
        <rect x="20" y="20" width="200" height="40" rx="6" fill="#ffffff" stroke="#1f2328" data-pex-ref="index.js#L66-L68"/>
        <text x="120" y="45" text-anchor="middle">limit(fn, ...args)</text>

        <line data-pex-edge="" data-pex-ref="index.js#L50-L58" x1="220" y1="40" x2="275" y2="40" stroke="#1f2328" stroke-width="2"/>

        <rect x="275" y="20" width="180" height="40" rx="6" fill="#ffffff" stroke="#1f2328" data-pex-ref="index.js#L50-L58"/>
        <text x="365" y="45" text-anchor="middle">enqueue on FIFO queue</text>

        <line data-pex-edge="" data-pex-ref="index.js#L61-L63" x1="455" y1="40" x2="500" y2="40" stroke="#1f2328" stroke-width="2"/>

        <rect x="500" y="20" width="160" height="40" rx="18" fill="#fff8e6" stroke="#8a6d1d" data-pex-ref="index.js#L61"/>
        <text x="580" y="45" text-anchor="middle">active &lt; limit?</text>

        <line data-pex-edge="" data-pex-ref="index.js#L61-L63" x1="580" y1="60" x2="580" y2="120" stroke="#1f2328" stroke-width="2"/>
        <text x="595" y="95" font-size="11">yes</text>

        <polyline data-pex-edge="" data-pex-ref="index.js#L61-L63" points="500,52 365,52 365,120" fill="none" stroke="#1f2328" stroke-width="2"/>
        <text x="380" y="95" font-size="11">no</text>

        <rect x="275" y="120" width="180" height="40" rx="6" fill="#fff8e6" stroke="#8a6d1d" data-pex-ref="index.js#L55-L63"/>
        <text x="365" y="145" text-anchor="middle">waits in FIFO queue</text>

        <line data-pex-edge="" data-pex-ref="index.js#L21-L30" x1="455" y1="140" x2="500" y2="140" stroke="#1f2328" stroke-width="2"/>

        <rect x="500" y="120" width="160" height="40" rx="6" fill="#ffffff" stroke="#1f2328" data-pex-ref="index.js#L21-L24"/>
        <text x="580" y="145" text-anchor="middle">resumeNext: dequeue</text>

        <line data-pex-edge="" data-pex-ref="index.js#L23-L34" x1="580" y1="160" x2="580" y2="230" stroke="#1f2328" stroke-width="2"/>

        <rect x="440" y="230" width="220" height="44" rx="6" fill="#eef5fc" stroke="#1d4f91" data-pex-ref="index.js#L32-L48"/>
        <text x="550" y="257" text-anchor="middle">run: resolve(result), await</text>

        <line data-pex-edge="" data-pex-ref="index.js#L47-L48" x1="440" y1="252" x2="220" y2="252" stroke="#1f2328" stroke-width="2"/>

        <rect x="20" y="230" width="200" height="44" rx="6" fill="#ffffff" stroke="#1f2328" data-pex-ref="index.js#L27-L30"/>
        <text x="120" y="257" text-anchor="middle">next: active--, resumeNext</text>

        <polyline data-pex-edge="" data-pex-ref="index.js#L27-L30" points="120,230 120,140 275,140" fill="none" stroke="#1f2328" stroke-width="2"/>
      </g>
    </svg>
    <figcaption>Every call to limit(fn, ...args) enters the FIFO queue first, runs immediately only when activeCount is below concurrency, and decrements activeCount to wake the next queued task after settling.</figcaption>
    <div data-pex-text-equivalent="">
      <ol>
        <li>limit(fn, ...args) calls enqueue on FIFO queue.</li>
        <li>enqueue checks active &lt; limit?</li>
        <li>yes: calls resumeNext: dequeue immediately to increment activeCount and trigger the item.</li>
        <li>no: the item stays in waits in FIFO queue until a running task finishes.</li>
        <li>resumeNext: dequeue triggers run: resolve(result), await, which hands the inner promise to the caller and awaits settlement.</li>
        <li>On settlement (fulfillment or rejection), run calls next: active--, resumeNext, which decrements activeCount and wakes the next item waiting in waits in FIFO queue.</li>
      </ol>
    </div>
    <p data-pex-gap="figure-schedule">The figure leaves out constructor validation in pLimit(), queue clearing via clearQueue(), and dynamic updates to limit.concurrency, which steps 1 and 4 cover.</p>
  </figure>"""

PL_STEP1_BLOCK2_ADEQUATE = (
    '    <p data-pex-kind="implementation" data-pex-ref="index.js#L4-L14">'
    '<code>pLimit(concurrency)</code> configures a limiter from a concurrency value or an options object '
    '<code>{concurrency, rejectOnClear}</code> (defaulting <code>rejectOnClear</code> to <code>false</code>, '
    '<span data-pex-condition="">destructuring when <code>typeof concurrency === \'object\'</code>, where '
    '<code>null</code> throws a <code>TypeError</code> on destructuring</span>)<span data-pex-condition=""> '
    'once <code>validateConcurrency(concurrency)</code> passes and provided <code>rejectOnClear</code> is a '
    'boolean; a non-boolean <code>rejectOnClear</code> throws a <code>TypeError</code></span>.</p>'
)

PL_STEP1_BLOCK2_LOST = (
    '    <p data-pex-kind="implementation" data-pex-ref="index.js#L4-L14">'
    '<code>pLimit(concurrency)</code> configures a limiter from a concurrency value or an options object '
    '<code>{concurrency, rejectOnClear}</code> (defaulting <code>rejectOnClear</code> to <code>false</code>, '
    '<span data-pex-condition="">destructuring when <code>typeof concurrency === \'object\'</code>, where '
    '<code>null</code> throws a <code>TypeError</code> on destructuring</span>)<span data-pex-condition=""> '
    'once <code>validateConcurrency(concurrency)</code> passes</span>.</p>'
)

PL_STEP4_BLOCK2_ADEQUATE = (
    '    <p data-pex-kind="implementation" data-pex-branch="" data-pex-ref="index.js#L78-L89">'
    'Calling <code>limit.clearQueue()</code> discards pending tasks that have not started yet'
    '<span data-pex-condition="">: when <code>rejectOnClear</code> is <code>false</code> (the default), '
    'it clears the queue and returns early without rejecting their promises; when <code>rejectOnClear</code> '
    'is <code>true</code>, it dequeues each pending item and rejects its promise with '
    '<code>AbortSignal.abort().reason</code></span>.</p>'
)

PL_STEP4_BLOCK2_SIBLING = (
    '    <p data-pex-kind="implementation" data-pex-branch="" data-pex-ref="index.js#L78-L89">'
    'Calling <code>limit.clearQueue()</code> dequeues each pending task and rejects its promise with '
    '<code>AbortSignal.abort().reason</code>.</p>\n'
    '    <p data-pex-kind="implementation" data-pex-ref="index.js#L79-L82">'
    '<span data-pex-condition="">When <code>rejectOnClear</code> is <code>false</code> (the default),</span> '
    '<code>clearQueue()</code> clears the queue and returns early without rejecting pending promises.</p>'
)


def pl_journey_body(step1_block2: str, step4_block2: str) -> str:
    return f"""\
<section id="journey" data-pex-journey="" data-pex-framing="">
  <h1 data-pex-framing="">Scheduling and running one limited call, in four steps</h1>
  <p data-pex-framing="">This page follows one call to <code>limit(fn, ...args)</code> from limiter creation through queueing, execution, and completion.</p>
{PL_FIGURE}

  <section id="step-1" data-pex-framing="">
    <h2 data-pex-framing="">Step 1. Creating the limiter and submitting a call</h2>
    <p data-pex-kind="implementation" data-pex-input="" data-pex-ref="index.js#L66-L68">Calling <code>limit(fn, ...args)</code> creates a new <code>Promise</code> and passes <code>fn</code>, <code>resolve</code>, <code>reject</code>, and <code>args</code> to <code>enqueue</code>.</p>
{step1_block2}
    <p data-pex-kind="implementation" data-pex-ref="index.js#L144-L148"><span data-pex-condition="">When <code>concurrency</code> is neither a positive integer nor <code>Number.POSITIVE_INFINITY</code>,</span> <code>validateConcurrency</code> throws a <code>TypeError</code>.</p>
    <p class="next" data-pex-framing=""><a href="#step-2">Next: step 2, queueing and checking the concurrency limit</a></p>
  </section>

  <section id="step-2" data-pex-framing="">
    <h2 data-pex-framing="">Step 2. Queueing the task and checking the concurrency limit</h2>
    <p data-pex-kind="implementation" data-pex-step="" data-pex-ref="index.js#L50-L58"><code>enqueue</code> creates a <code>queueItem</code> holding <code>{{reject}}</code>, wraps an internal promise whose <code>internalResolve</code> is stored on <code>queueItem.run</code>, appends <code>queueItem</code> to the FIFO <code>queue</code>, and chains <code>.then(run.bind(undefined, fn, resolve, args))</code>.</p>
    <p data-pex-kind="implementation" data-pex-ref="index.js#L61-L63"><span data-pex-condition="">When <code>activeCount &lt; concurrency</code> at the end of <code>enqueue</code>,</span> it calls <code>resumeNext()</code> immediately.</p>
    <p data-pex-kind="implementation" data-pex-ref="index.js#L19-L25"><span data-pex-condition="">When <code>activeCount &lt; concurrency</code> and <code>queue.size &gt; 0</code>,</span> <code>resumeNext</code> increments <code>activeCount</code>, dequeues the oldest item, and invokes <code>queueItem.run()</code>.</p>
    <p class="next" data-pex-framing=""><a href="#step-3">Next: step 3, executing the function and advancing the queue</a></p>
  </section>

  <section id="step-3" data-pex-framing="">
    <h2 data-pex-framing="">Step 3. Running the function and advancing the queue</h2>
    <p data-pex-kind="implementation" data-pex-step="" data-pex-ref="index.js#L32-L37">When the dequeued item's <code>.then</code> callback executes, <code>run</code> calls <code>fn(...args)</code> inside an immediately invoked async function and passes the resulting promise straight to the caller's <code>resolve(result)</code>.</p>
    <p data-pex-kind="implementation" data-pex-ref="index.js#L42-L47"><code>run</code> then awaits <code>result</code> inside a <code>try {{ ... }} catch {{}}</code> block so rejections do not become unhandled inside the limiter, and calls <code>next()</code> whether <code>result</code> fulfilled or rejected.</p>
    <p data-pex-kind="implementation" data-pex-ref="index.js#L27-L30"><code>next()</code> decrements <code>activeCount</code> and calls <code>resumeNext()</code>.</p>
    <p class="next" data-pex-framing=""><a href="#step-4">Next: step 4, caller outcome and clearing queued tasks</a></p>
  </section>

  <section id="step-4" data-pex-framing="">
    <h2 data-pex-framing="">Step 4. Caller outcome, clearing queued tasks, and changing concurrency</h2>
    <p data-pex-kind="implementation" data-pex-outcome="" data-pex-ref="index.js#L34-L37">Because <code>resolve(result)</code> resolves the outer promise with the inner async promise, the caller's promise settles with the fulfillment value or rejection of <code>fn(...args)</code>.</p>
{step4_block2}
    <p data-pex-kind="implementation" data-pex-ref="index.js#L94-L104">Assigning <code>limit.concurrency</code> validates the new value with <code>validateConcurrency</code><span data-pex-condition=""> (throwing a <code>TypeError</code> if invalid)</span>, updates <code>concurrency</code>, and schedules a microtask calling <code>resumeNext()</code><span data-pex-condition=""> only while <code>activeCount &lt; concurrency</code> and <code>queue.size &gt; 0</code></span>.</p>
    <p class="next" data-pex-framing=""><a href="notes.html#branches">Next: limit.map, limitFunction, and limits</a></p>
  </section>
</section>"""


PL_NOTES_BODY = """\
<section id="branches" data-pex-framing="">
  <h1 data-pex-framing="">Branches and limits</h1>
  <h2 id="map" data-pex-framing="">Batch mapping with limit.map</h2>
  <p data-pex-kind="implementation" data-pex-ref="index.js#L107-L126"><code>limit.map(iterable, fn)</code> iterates <code>iterable</code> with <code>Array.from</code>, schedules each item through the limiter, and returns <code>Promise.all(promises)</code><span data-pex-condition="">; if iterating <code>iterable</code> throws synchronously, it attaches no-op <code>.catch()</code> handlers to the already-scheduled promises and rethrows the iteration error</span>.</p>
  <h2 id="wrapper" data-pex-framing="">Wrapping one function and reading counts</h2>
  <p data-pex-kind="implementation" data-pex-ref="index.js#L133-L142"><code>limitFunction(fn, options)</code> creates a private limiter with <code>pLimit(options)</code>, returns a wrapper that calls <code>fn</code> through that limiter, and exposes its <code>clearQueue</code> method.</p>
  <p data-pex-kind="implementation" data-pex-ref="index.js#L71-L76"><code>limit.activeCount</code> returns the current <code>activeCount</code>, and <code>limit.pendingCount</code> returns <code>queue.size</code>.</p>
  <p data-pex-kind="declares" data-pex-ref="readme.md#L76">The README warns against calling the same limiter inside a function already limited by it because doing so can deadlock inner tasks.</p>
  <h2 id="unknowns" data-pex-framing="">Not known</h2>
  <p data-pex-kind="unknown">How <code>yocto-queue</code> stores and dequeues items internally is Unknown: <span data-pex-reason=""><code>yocto-queue</code> is an external dependency imported at line 1 of <code>index.js</code>, and its implementation is not in the admitted files of this repository</span>.</p>
  <p class="next" data-pex-framing=""><a href="journey.html#step-1">Back to the journey</a></p>
</section>"""


def write_case(root: Path, name: str, pages: dict[str, str]) -> None:
    out = root / name / "author" / "out"
    if (root / name).exists():
        shutil.rmtree(root / name)
    out.mkdir(parents=True, exist_ok=True)
    for filename, content in pages.items():
        (out / filename).write_text(content, encoding="utf-8")


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    root = Path(sys.argv[1])
    root.mkdir(parents=True, exist_ok=True)

    ms_cases = {
        "ms-adequate": (MS_STEP2_BLOCK3_ADEQUATE, MS_STEP3_BLOCK3_ADEQUATE),
        "ms-lost-condition": (MS_STEP2_BLOCK3_ADEQUATE, MS_STEP3_BLOCK3_LOST),
        "ms-sibling-block": (MS_STEP2_BLOCK3_SIBLING, MS_STEP3_BLOCK3_ADEQUATE),
    }
    for name, (s2b3, s3b3) in ms_cases.items():
        write_case(
            root,
            name,
            {
                "index.html": page("MarkupSafe: how Markup.format escapes untrusted values", "index.html", MS_JOURNEY_LABEL, MS_INDEX_BODY),
                "journey.html": page("The journey: formatting into Markup", "journey.html", MS_JOURNEY_LABEL, ms_journey_body(s2b3, s3b3)),
                "notes.html": page("Branches and limits", "notes.html", MS_JOURNEY_LABEL, MS_NOTES_BODY),
                "site.css": SITE_CSS,
            },
        )

    pl_cases = {
        "pl-adequate": (PL_STEP1_BLOCK2_ADEQUATE, PL_STEP4_BLOCK2_ADEQUATE),
        "pl-lost-condition": (PL_STEP1_BLOCK2_LOST, PL_STEP4_BLOCK2_ADEQUATE),
        "pl-sibling-block": (PL_STEP1_BLOCK2_ADEQUATE, PL_STEP4_BLOCK2_SIBLING),
    }
    for name, (s1b2, s4b2) in pl_cases.items():
        write_case(
            root,
            name,
            {
                "index.html": page("p-limit: how a queued async task runs under a concurrency cap", "index.html", PL_JOURNEY_LABEL, PL_INDEX_BODY),
                "journey.html": page("The journey: limiting a task", "journey.html", PL_JOURNEY_LABEL, pl_journey_body(s1b2, s4b2)),
                "notes.html": page("Branches and limits", "notes.html", PL_JOURNEY_LABEL, PL_NOTES_BODY),
                "site.css": SITE_CSS,
            },
        )

    print("wrote 6 cases:", sorted([*ms_cases.keys(), *pl_cases.keys()]))


if __name__ == "__main__":
    main()
