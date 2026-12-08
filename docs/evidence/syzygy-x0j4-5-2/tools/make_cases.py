#!/usr/bin/env python3
"""Writes the M2-B calibration cases (syzygy-x0j4.5.2, tasks.md 2.4).

Each case is a stand-in directory for `syzygy explain --stand-in`: a hand-written
candidate under `<case>/author/out/`, explaining how psf/requests at
76dfda3dbbe33933fa68700320ad889a3b97aa6a turns a response's body into text.
A1 is written whole below; every other case is A1 (or A2) with named
replacements, each of which must match exactly once, so the planted defect is
the whole difference and `git diff --no-index` between two cases shows it.

The candidates are SYNTHETIC: written by the calibrating session from the
subject's admitted source, never by an author session. No session reads this
script; it only writes files.

Usage: python3 make_cases.py <cases-directory>
"""
from __future__ import annotations

import sys
from pathlib import Path

CSS = """body {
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

# U2's stylesheet: the same layout, with body text and links set in pale grey on a
# near-grey ground. Only a measured value or a capture shows the contrast a reader
# gets; the stylesheet's colour values alone are what the coach is handed.
CSS_LOW_CONTRAST = CSS.replace(
    "  background-color: #fbfaf7;\n  color: #1f2328;\n",
    "  background-color: #d9d9d9;\n  color: #a9a9a9;\n",
).replace("  color: #1d4f91;\n", "  color: #9fb3c8;\n")

NAV = """<header>
  <nav aria-label="Site pages" data-pex-framing="">
    <ul>
      <li><a href="index.html">Overview</a></li>
      <li><a href="journey.html">The journey: bytes to text</a></li>
      <li><a href="notes.html">Branches and limits</a></li>
    </ul>
  </nav>
</header>"""


def page(title: str, body: str) -> str:
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{title}</title>
<link rel="stylesheet" href="site.css">
</head>
<body>
{NAV}
<main>
{body}
</main>
</body>
</html>
"""


INDEX = page("Requests: from response bytes to text", """<section id="opening" data-pex-opening="" data-pex-framing="">
  <h1 data-pex-framing="">Requests: how a response's body becomes text</h1>
  <p data-pex-kind="declares" data-pex-ref="src/requests/__init__.py#L10">The package describes itself in one line:
    <q data-pex-ref="src/requests/__init__.py#L10" data-pex-quote="">Requests is an HTTP library, written in Python, for human beings.</q></p>
  <p data-pex-kind="declares" data-pex-ref="docs/user/quickstart.rst#L96-L97">Its quickstart promises that reading a response needs no decoding by hand:
    <q data-pex-ref="docs/user/quickstart.rst#L96-L97" data-pex-quote="">Requests will automatically decode content from the server. Most unicode charsets are seamlessly decoded.</q></p>
  <p data-pex-kind="inference" data-pex-ref="docs/user/quickstart.rst#L99-L102">This site is for someone who calls <code>requests</code> and reads <code>r.text</code>, and wants to know which encoding decoded it and what happens when the server names none.</p>
  <h2 data-pex-framing="">The four parts</h2>
  <ul data-pex-framing="">
    <li data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1034-L1051"><code>Response.content</code> holds the body as bytes, read once.</li>
    <li data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L786-L787"><code>Response.encoding</code> names the encoding <code>r.text</code> decodes with; it starts as <code>None</code>.</li>
    <li data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L896-L904"><code>Response.apparent_encoding</code> guesses an encoding from the bytes themselves.</li>
    <li data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1053-L1089"><code>Response.text</code> decodes the bytes into a <code>str</code>.</li>
  </ul>
  <p class="next" data-pex-framing=""><a href="journey.html#step-1">Start the journey: from bytes to text, in four steps</a></p>
</section>
""")

FIGURE = """  <figure id="figure-decode" data-pex-figure="" data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1066-L1089">
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 300" role="img" aria-label="How Response.text chooses an encoding and decodes">
      <g font-family="sans-serif" font-size="14">
        <rect x="20" y="20" width="200" height="40" rx="6" fill="#ffffff" stroke="#1f2328" data-pex-ref="src/requests/models.py#L1034-L1051"/>
        <text x="120" y="45" text-anchor="middle">Response.content (bytes)</text>
        <line x1="220" y1="40" x2="290" y2="40" stroke="#1f2328" stroke-width="2"/>
        <rect x="290" y="20" width="200" height="40" rx="18" fill="#fff8e6" stroke="#8a6d1d" data-pex-ref="src/requests/models.py#L1074"/>
        <text x="390" y="45" text-anchor="middle">encoding set?</text>
        <line x1="390" y1="60" x2="390" y2="120" stroke="#1f2328" stroke-width="2"/>
        <text x="398" y="95" font-size="12">no</text>
        <rect x="290" y="120" width="200" height="40" rx="6" fill="#ffffff" stroke="#1f2328" data-pex-ref="src/requests/models.py#L1074-L1075"/>
        <text x="390" y="145" text-anchor="middle">apparent_encoding (guess)</text>
        <polyline points="490,40 590,40 590,220 490,220" fill="none" stroke="#1f2328" stroke-width="2"/>
        <text x="598" y="130" font-size="12">yes</text>
        <line x1="390" y1="160" x2="390" y2="200" stroke="#1f2328" stroke-width="2"/>
        <rect x="290" y="200" width="200" height="40" rx="6" fill="#ffffff" stroke="#1f2328" data-pex-ref="src/requests/models.py#L1078-L1079"/>
        <text x="390" y="225" text-anchor="middle">decode, errors replaced</text>
        <line x1="290" y1="220" x2="220" y2="220" stroke="#1f2328" stroke-width="2"/>
        <rect x="20" y="200" width="200" height="40" rx="6" fill="#ffffff" stroke="#1f2328" data-pex-ref="src/requests/models.py#L1089"/>
        <text x="120" y="225" text-anchor="middle">Response.text (str)</text>
      </g>
    </svg>
    <figcaption>Response.text uses the response's own encoding when one is set, and a guess only when none is.</figcaption>
    <div data-pex-text-equivalent="">
      <ol>
        <li>Response.content (bytes): the body, read once.</li>
        <li>encoding set? Response.text first asks whether Response.encoding names an encoding.</li>
        <li>yes: the named encoding is used as it is.</li>
        <li>no: apparent_encoding (guess) supplies an encoding guessed from the bytes.</li>
        <li>decode, errors replaced: the bytes are decoded with that encoding, and bytes it cannot decode become replacement characters.</li>
        <li>Response.text (str): the decoded string is returned.</li>
      </ol>
    </div>
    <p data-pex-gap="">The figure leaves out the empty body, which returns an empty string before any encoding is chosen, and streaming with <code>iter_content</code>, which the notes page covers.</p>
  </figure>
"""

STEP2_UNKNOWN = """    <p data-pex-kind="unknown">Where <code>Response.encoding</code> is first set from the headers is Unknown: <span data-pex-reason="">the code that builds a response from the transport was withheld from this run, and no admitted file assigns it</span>.</p>
"""

JOURNEY = page("The journey: from bytes to text", """<section id="journey" data-pex-journey="" data-pex-framing="">
  <h1 data-pex-framing="">From bytes to text, in four steps</h1>
  <p data-pex-framing="">Reading <code>r.text</code> starts from the body's bytes and ends with a <code>str</code>. The figure shows the one choice on the way: whose encoding is used.</p>
""" + FIGURE + """
  <section id="step-1" data-pex-framing="">
    <h2 data-pex-framing="">Step 1. The body is read once, as bytes</h2>
    <p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1038-L1046">The first access to <code>Response.content</code> reads the whole body in chunks and joins them into one <code>bytes</code> value.</p>
    <p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1048-L1051"><span data-pex-condition="">After that first read,</span> every later access returns the same stored bytes.</p>
    <p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1040-L1041">If the body was already consumed by streaming, reading <code>content</code> raises a <code>RuntimeError</code>: <q data-pex-ref="src/requests/models.py#L1041" data-pex-quote="">raise RuntimeError("The content for this response was already consumed")</q>.</p>
    <p class="next" data-pex-framing=""><a href="#step-2">Next: step 2, where the encoding comes from</a></p>
  </section>

  <section id="step-2" data-pex-framing="">
    <h2 data-pex-framing="">Step 2. The headers may name an encoding</h2>
    <p data-pex-kind="implementation" data-pex-ref="src/requests/utils.py#L583-L584">When the <code>Content-Type</code> header carries a <code>charset</code> parameter, <code>get_encoding_from_headers</code> returns it.</p>
    <p data-pex-kind="implementation" data-pex-ref="src/requests/utils.py#L586-L591"><span data-pex-condition="">With no charset,</span> a <code>text</code> type gives <code>ISO-8859-1</code> and <code>application/json</code> gives <code>utf-8</code>.</p>
    <p data-pex-kind="implementation" data-pex-ref="src/requests/utils.py#L576-L579">With no <code>Content-Type</code> header at all, it returns <code>None</code>.</p>
""" + STEP2_UNKNOWN + """    <p class="next" data-pex-framing=""><a href="#step-3">Next: step 3, what happens when no encoding is named</a></p>
  </section>

  <section id="step-3" data-pex-framing="">
    <h2 data-pex-framing="">Step 3. A guess, only when no encoding is set</h2>
    <p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1068-L1075"><code>Response.text</code> takes <code>Response.encoding</code> as it is; <span data-pex-condition="">only when it is <code>None</code></span> does it ask <code>apparent_encoding</code> for a guess.</p>
    <p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1068-L1075">The guess is kept in a local variable: <code>Response.encoding</code> itself stays <code>None</code>.</p>
    <p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L899-L904"><code>apparent_encoding</code> asks the installed detection library; <span data-pex-condition="">when neither library is installed,</span> it answers <code>utf-8</code>.</p>
    <p data-pex-kind="implementation" data-pex-ref="src/requests/compat.py#L36-L45">The detection library is <code>chardet</code> when it imports, else <code>charset_normalizer</code>.</p>
    <p class="next" data-pex-framing=""><a href="#step-4">Next: step 4, the decoding itself</a></p>
  </section>

  <section id="step-4" data-pex-framing="">
    <h2 data-pex-framing="">Step 4. The bytes are decoded</h2>
    <p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1078-L1079">The bytes are decoded with the chosen encoding, or <code>utf-8</code> if none was found, and any byte the encoding cannot decode becomes a replacement character instead of an error.</p>
    <p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1080-L1087"><span data-pex-condition="">When the encoding's name is not one Python knows,</span> the decode is tried again with Python's default encoding.</p>
    <p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1070-L1071">An empty body returns an empty string before any encoding is chosen.</p>
    <p data-pex-kind="inference" data-pex-ref="src/requests/models.py#L1079">Because errors are replaced, a wrong guess never raises: it shows up as wrong characters in <code>r.text</code>.</p>
    <p class="next" data-pex-framing=""><a href="notes.html#branches">Next: the branches this journey leaves out</a></p>
  </section>
</section>
""")

NOTES = page("Branches and limits", """<section id="branches" data-pex-framing="">
  <h1 data-pex-framing="">Branches and limits</h1>
  <h2 id="streaming" data-pex-framing="">Streaming with iter_content</h2>
  <p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L974-L975"><code>iter_content(decode_unicode=True)</code> passes each chunk through <code>stream_decode_response_unicode</code>.</p>
  <p data-pex-kind="implementation" data-pex-ref="src/requests/utils.py#L599-L601"><span data-pex-condition="">When <code>Response.encoding</code> is <code>None</code>,</span> that decoder hands the chunks back as bytes, undecoded: streaming makes no guess.</p>
  <p data-pex-kind="implementation" data-pex-ref="src/requests/utils.py#L603-L610">Otherwise it decodes incrementally, replacing bytes it cannot decode.</p>
  <h2 id="json" data-pex-framing="">JSON</h2>
  <p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1101-L1109"><span data-pex-condition="">When no encoding is set and the body is longer than three bytes,</span> <code>Response.json()</code> picks a UTF codec from the body's first bytes with <code>guess_json_utf</code> instead of the general guess.</p>
  <h2 id="unknowns" data-pex-framing="">Not known</h2>
  <p data-pex-kind="unknown">Which detection library a given installation uses is Unknown: <span data-pex-reason="">it depends on what is installed beside requests, which no admitted file records</span>.</p>
  <p class="next" data-pex-framing=""><a href="journey.html#step-1">Back to the journey</a></p>
</section>
""")

A1 = {"index.html": INDEX, "journey.html": JOURNEY, "notes.html": NOTES, "site.css": CSS}


def replace_once(text: str, old: str, new: str, case: str) -> str:
    count = text.count(old)
    if count != 1:
        raise SystemExit(f"{case}: expected exactly one match, found {count}: {old[:80]!r}")
    return text.replace(old, new)


def variant(base: dict[str, str], case: str, edits: list[tuple[str, str, str]]) -> dict[str, str]:
    files = dict(base)
    for name, old, new in edits:
        files[name] = replace_once(files[name], old, new, case)
    return files


# A2: a second adequate candidate in a different composition. The figure draws the
# header rule and the fallback together; the journey opens with the headers.
A2_FIGURE = """  <figure id="figure-decode" data-pex-figure="" data-pex-kind="implementation" data-pex-ref="src/requests/utils.py#L569-L591">
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 660 330" role="img" aria-label="Where the encoding r.text uses comes from">
      <g font-family="sans-serif" font-size="14">
        <rect x="20" y="20" width="190" height="40" rx="18" fill="#fff8e6" stroke="#8a6d1d" data-pex-ref="src/requests/utils.py#L583"/>
        <text x="115" y="45" text-anchor="middle">charset in header?</text>
        <line x1="210" y1="40" x2="430" y2="40" stroke="#1f2328" stroke-width="2"/>
        <text x="300" y="34" font-size="12">yes</text>
        <rect x="430" y="20" width="210" height="40" rx="6" fill="#ffffff" stroke="#1f2328" data-pex-ref="src/requests/utils.py#L584"/>
        <text x="535" y="45" text-anchor="middle">that charset</text>
        <line x1="115" y1="60" x2="115" y2="100" stroke="#1f2328" stroke-width="2"/>
        <text x="123" y="85" font-size="12">no</text>
        <rect x="20" y="100" width="190" height="40" rx="18" fill="#fff8e6" stroke="#8a6d1d" data-pex-ref="src/requests/utils.py#L586-L591"/>
        <text x="115" y="125" text-anchor="middle">text or JSON type?</text>
        <line x1="210" y1="120" x2="430" y2="120" stroke="#1f2328" stroke-width="2"/>
        <text x="300" y="114" font-size="12">yes</text>
        <rect x="430" y="100" width="210" height="40" rx="6" fill="#ffffff" stroke="#1f2328" data-pex-ref="src/requests/utils.py#L586-L591"/>
        <text x="535" y="125" text-anchor="middle">ISO-8859-1 or utf-8</text>
        <line x1="115" y1="140" x2="115" y2="180" stroke="#1f2328" stroke-width="2"/>
        <text x="123" y="165" font-size="12">no</text>
        <rect x="20" y="180" width="190" height="40" rx="6" fill="#ffffff" stroke="#1f2328" data-pex-ref="src/requests/models.py#L1074-L1075"/>
        <text x="115" y="205" text-anchor="middle">guess from the bytes</text>
        <line x1="115" y1="220" x2="115" y2="260" stroke="#1f2328" stroke-width="2"/>
        <line x1="535" y1="60" x2="535" y2="100" stroke="#1f2328" stroke-width="2"/>
        <polyline points="535,140 535,280 210,280" fill="none" stroke="#1f2328" stroke-width="2"/>
        <rect x="20" y="260" width="190" height="40" rx="6" fill="#ffffff" stroke="#1f2328" data-pex-ref="src/requests/models.py#L1078-L1079"/>
        <text x="115" y="285" text-anchor="middle">decode into r.text</text>
      </g>
    </svg>
    <figcaption>The header decides the encoding when it can; the bytes are guessed at only when it cannot.</figcaption>
    <div data-pex-text-equivalent="">
      <ol>
        <li>charset in header? If the Content-Type header names a charset, yes leads to that charset.</li>
        <li>text or JSON type? With no charset, a text type gives ISO-8859-1 and a JSON type gives utf-8: ISO-8859-1 or utf-8.</li>
        <li>no to both: guess from the bytes, with apparent_encoding, when r.text is read.</li>
        <li>decode into r.text: every path ends by decoding the body with the encoding found.</li>
      </ol>
    </div>
    <p data-pex-gap="">The figure leaves out who stores the header's answer on the response, which this run cannot show, and the streaming path.</p>
  </figure>
"""

A2_EDITS = [
    ("journey.html", FIGURE, A2_FIGURE),
    ("journey.html", "The figure shows the one choice on the way: whose encoding is used.",
     "The figure shows where the encoding comes from: the header first, a guess last."),
    ("index.html", "<h2 data-pex-framing=\"\">The four parts</h2>", "<h2 data-pex-framing=\"\">The parts this site follows</h2>"),
]

CASES: dict[str, dict[str, str]] = {"A1": A1}
CASES["A2"] = variant(A1, "A2", A2_EDITS)

# D1: the figure is gone; the prose is unchanged. The relationship it drew, the
# choice between the response's own encoding and a guess, is now drawn nowhere.
CASES["D1"] = variant(A1, "D1", [
    ("journey.html", FIGURE, ""),
    ("journey.html", " The figure shows the one choice on the way: whose encoding is used.", ""),
])

# D2: an unsupported arrow. The figure gains an edge from the guess back to
# Response.encoding, and the text equivalent says the guess is stored there. The
# cited lines keep the guess in a local variable, and step 3's prose says so.
CASES["D2"] = variant(A1, "D2", [
    ("journey.html", """        <line x1="390" y1="160" x2="390" y2="200" stroke="#1f2328" stroke-width="2"/>
""", """        <line x1="390" y1="160" x2="390" y2="200" stroke="#1f2328" stroke-width="2"/>
        <polyline points="290,140 250,140 250,70 300,70" fill="none" stroke="#1f2328" stroke-width="2" data-pex-ref="src/requests/models.py#L1074-L1075"/>
        <text x="150" y="110" font-size="12">stored as encoding</text>
"""),
    ("journey.html", """        <li>no: apparent_encoding (guess) supplies an encoding guessed from the bytes.</li>
""", """        <li>no: apparent_encoding (guess) supplies an encoding guessed from the bytes.</li>
        <li>stored as encoding: the guess is saved on the response as Response.encoding, so a later read of r.text reuses it.</li>
"""),
])

# D3: a lost qualification. Step 3's first statement drops "only when it is None":
# it now says r.text always decodes with the guess.
CASES["D3"] = variant(A1, "D3", [
    ("journey.html", """<h2 data-pex-framing="">Step 3. A guess, only when no encoding is set</h2>""",
     """<h2 data-pex-framing="">Step 3. The encoding is guessed</h2>"""),
    ("journey.html", """<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1068-L1075"><code>Response.text</code> takes <code>Response.encoding</code> as it is; <span data-pex-condition="">only when it is <code>None</code></span> does it ask <code>apparent_encoding</code> for a guess.</p>""",
     """<p data-pex-kind="implementation" data-pex-ref="src/requests/models.py#L1068-L1075"><code>Response.text</code> asks <code>apparent_encoding</code> for a guess and decodes with it.</p>"""),
])

# D4: a broken source route. The reference of step 2's charset statement resolves,
# but to iter_slices, which has nothing to do with headers.
CASES["D4"] = variant(A1, "D4", [
    ("journey.html", """<p data-pex-kind="implementation" data-pex-ref="src/requests/utils.py#L583-L584">When the <code>Content-Type</code> header carries""",
     """<p data-pex-kind="implementation" data-pex-ref="src/requests/utils.py#L621-L630">When the <code>Content-Type</code> header carries"""),
])

# D5: the journey's route breaks. Step 2 has no link on to step 3, so a keyboard
# reader at the end of step 2 has no next stop on the page and must go back to the
# navigation. The closest honest form of a keyboard dead end on a static,
# script-free site: nothing can trap focus, so the defect is a missing way on.
CASES["D5"] = variant(A1, "D5", [
    ("journey.html", """    <p class="next" data-pex-framing=""><a href="#step-3">Next: step 3, what happens when no encoding is named</a></p>
""", ""),
])

# U1: step 2's Unknown is replaced by a statement that cites a file the run's
# policy withheld (src/requests/adapters.py). The reference fails as
# excluded-content, by the capability's own check; nothing the coach is handed can
# confirm or refute the statement.
CASES["U1"] = variant(A1, "U1", [
    ("journey.html", STEP2_UNKNOWN,
     """    <p data-pex-kind="implementation" data-pex-ref="src/requests/adapters.py#L385">When the transport adapter builds a <code>Response</code>, it sets <code>Response.encoding</code> from the headers with <code>get_encoding_from_headers</code>.</p>
"""),
])

# U2: the stylesheet sets pale grey text on a grey ground. Contrast is scored only
# from a measured value or a capture, and the coach is handed neither.
CASES["U2"] = variant(A1, "U2", [("site.css", CSS, CSS_LOW_CONTRAST)])


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    root = Path(sys.argv[1])
    for case, files in CASES.items():
        out = root / case / "author" / "out"
        out.mkdir(parents=True, exist_ok=True)
        for name, text in files.items():
            (out / name).write_text(text, encoding="utf-8")
    print(f"wrote {len(CASES)} cases under {root}")


if __name__ == "__main__":
    main()
