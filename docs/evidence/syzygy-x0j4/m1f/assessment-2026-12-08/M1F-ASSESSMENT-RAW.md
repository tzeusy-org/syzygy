# M1-F fresh assessment of the real run's site (syzygy-x0j4.4.6)
Subject commit: 76dfda3dbbe33933fa68700320ad889a3b97aa6a (psf/requests)
Site manifest SHA-256: 503ef4ebc803483968137de3ccff7dc72f26a5f1a57485c96bde8e9c02c17779
Packet listing SHA-256: 01ba9f341487de3526a123b0d887dfa375b28b49e20b70ae56f2812338fd1575

## What I read

Part 1: `site/index.html`, `site/pages/index.html`, `site/pages/journey.html`, `site/pages/body.html`, `site/pages/conditions.html`, `site/pages/sources.html`, `site/evidence.html`, `site/disclosure.html`, `site/source.html`, `reader-tasks.md`. `source/` was not opened for Part 1.

Part 2: the cited lines in `source/` for every referenced statement listed below. I also checked mechanically that each of the 133 `<pre data-pex="cited-text">` blocks on `site/evidence.html` equals the cited lines of the admitted file byte for byte: 133 entries, 0 mismatches. That shows the references resolve; it says nothing about whether the statements are right, which is what Part 2 judges.

Site-level facts that affect every answer:

- The page that should carry the journey, `pages/journey.html`, is a refusal notice ("Refused: unparseable"). Nothing of it is published.
- Ten links into it are flagged on the site as failed checks (`pex-link-1` to `pex-link-10`: two on body.html, one on the overview, seven on sources.html). The plain navigation links to `journey.html` (no fragment) reach the refusal notice and are not flagged.
- The "Primary reading route" on the contents page (`site/index.html`) runs: body figure, then its evidence; conditions figure, then its evidence; then the overview opening and its figure and evidence. It contains no journey step, and it starts in the middle of the story (step 5) rather than at the overview.

## Part 1: the five reader tasks

### 1. What is the project for?

Answer: Requests is a Python HTTP library ("for human beings"). Its stated purpose is to send HTTP/1.1 requests without building query strings or form-encoding bodies by hand. Application code calls `requests.get(...)` or `requests.request(...)`. Callers who want more control build a `Request`, call `prepare()`, and pass the `PreparedRequest` to `Session.send`. The site itself covers only one slice: how a `Request` becomes a `PreparedRequest`.

Taken from: `pages/index.html`, section "What this project is". That is the lede `<p class="lede">` with its `<q>` (refs 97, 98), the purpose paragraph (ref 99), the docstring usage paragraph and `<pre>` (refs 100, 101), and the "Who calls it" list (refs 102, 103, 104). The scope ("This site follows one path") comes from the framing paragraph of "Where preparation sits".

Where it fails or is partial: this one is answered well. The site's scope is narrow (preparation only), but it says so.

### 2. How does one input become an outcome? (Follow the site's journey.)

Answer, pieced together: application code calls `requests.get(url, params=...)`. That forwards to `requests.request`, which opens a `Session` and calls `session.request`. From there, in a way the site cannot show, a `Request` exists, and `Request.prepare()` builds a `PreparedRequest` by running seven `prepare_*` steps. As far as I can reconstruct them: 1 method (upper-cased), 2 URL, 3 headers, 4 cookies, 5 body, 6 auth, 7 hooks. The prepared request then goes to a transport adapter and urllib3 and on to the server. That last leg is labelled as the author's inference and is not shown.

Taken from:

- `pages/index.html`: the figure "Where preparation sits" and its text equivalent `ol` (refs 113 to 117), figcaption (ref 112), and the "Where to go next" item that promises "the seven `prepare_*` steps, in order".
- The step numbers are scattered across pages:
  - body.html lede: "Step 5 ... `prepare_body`".
  - body.html "Are these the exact bytes?": "in step 6" for auth (ref 41).
  - conditions.html failure table "Step" column: 2 URL, 3 headers, 5 body, "0 or 7" hooks.
  - sources.html "Used on" column: cookies "Journey, step 4", hooks "Journey, step 7", `_internal_utils` "Journey, steps 1 and 3".
  - conditions.html defaults row "Method spelling: Upper-cased".
- The actual order is only visible as raw code: the evidence entry `evidence.html#pex-ref-48`, which is lines 439-451 of `models.py` (the `prepare()` body).

Where it fails:

- **The journey is not on the site.** `journey.html` was refused at publication, so the question "follow the site's journey" cannot be done as asked. Every in-text link to a journey step is a flagged failed check.
- That step 1 is "method" is my guess. No published sentence names step 1. I inferred it from "steps 1 and 3" on the `_internal_utils` row plus the defaults table.
- The hand-off from `requests.get` arguments to a `Request` object happens inside `sessions.py`, which the site says is not admitted. So the input-to-`Request` link is a gap, and the site says so.
- The "outcome" stops at a `PreparedRequest`. Sending, the transport, and the `Response` are dashed "not in source" boxes. Nothing on the site says how a response comes back.
- Only step 5 (body) has a page. Steps 1 to 4, 6 and 7 exist only as table rows, defaults and surprises on conditions.html. There is no walk-through.

### 3. What changes on one named branch of that journey?

Branch chosen: step 5, `prepare_body`, when `data` is a stream.

Answer: `data` counts as a stream when it is iterable and is not a str, bytes, list, tuple or mapping. On that branch:

- The caller's object itself becomes the body. It is not bytes, and it is not read during preparation.
- If `files` was also given, `NotImplementedError("Streamed bodies and files are mutually exclusive.")` is raised.
- Otherwise the length is measured with `super_len`. If it is non-zero, `Content-Length` is set. If it is zero or cannot be found, `Transfer-Encoding: chunked` is set instead. So an empty file or a generator goes chunked.
- No Content-Type is added.
- If the object has `tell()`, its starting position is recorded so it can be rewound on a redirect. If `tell()` fails, a marker object is stored.
- The class docstring's "exact bytes" claim does not hold on this branch, and the site marks that as a disagreement.

Taken from:

- `pages/body.html`:
  - the decision-tree figure (stream side: boxes with refs 4 to 9);
  - text-equivalent items 2 and 3 (refs 18, 19);
  - the outcomes table row "`data=` a file or generator" (ref 26);
  - the "How a length is found" paragraphs (refs 31, 32, 35, 36, 37);
  - the "Are these the exact bytes?" section (refs 38, 39, 40, 41).
- `pages/conditions.html`: the failure-table row for streamed data plus files (ref 55) and the message paragraph (refs 58, 59).

Where it is partial: when the recorded position is actually used (when `rewind_body` runs) is marked Unknown. "read later by the transport" (ref 26) is not something the reader can follow anywhere. Otherwise this is the best-served question on the site.

### 4. Where does one statement on the site come from?

Statement: conditions.html, Failures section: "The streamed-body error carries the message "Streamed bodies and files are mutually exclusive."".

Route: the inline link "[evidence: src/requests/models.py, line 624]" goes to `evidence.html#pex-ref-58`. That entry names `src/requests/models.py`, line 624, at pinned commit `76dfda3dbbe33933fa68700320ad889a3b97aa6a`, and shows the cited text `"Streamed bodies and files are mutually exclusive."`. The quoted code span carries its own reference to the same line (`pex-ref-59`).

Where it fails: nothing for this statement. The route works in two clicks, and the evidence page says plainly that it shows only that the text exists, not that the statement is right. A newcomer cannot see the surrounding lines (the `if files:` at 622) without the source, so the condition half of the claim ("streamed data together with files") is not visible on the evidence entry for line 624. It is visible on the neighbouring entry for lines 622-625 (ref 55).

### 5. Name one thing the site says is not known.

Answer: when `rewind_body` is called is not known. The site's reason is that no admitted file calls it, and the redirect handling that would call it is in `sessions.py`, which is not admitted (body.html, "How a length is found", last paragraph, marked `[Unknown]`).

Others on the site, all on conditions.html, "Redirects, timeouts and retries":

- how a redirect is followed (which headers are dropped, how the method changes on 301/302/303);
- what timeout applies when the caller gives none;
- whether a failed send is retried by default.

Where it fails: nothing. The Unknowns are clearly marked and each carries a stated reason. None carries an evidence reference (see the unreferenced list below).

## Part 2: statement support

Rules I applied:

- `supports`: the cited lines carry the claim's substance.
- `does not support`: the cited lines lack or contradict a load-bearing part of the claim.
- `cannot tell`: the claim depends on code that is not admitted, or is a judgement that the lines cannot decide.

Where a referenced element holds two sentences with different standing, I judged them separately (115a/b, 41a/b). Line numbers are of the admitted file at the pinned commit.

### Q1 route (pages/index.html, opening)

| # | Statement (brief) | Reference | Lines read | Judgement | Reason |
|---|---|---|---|---|---|
| 97 | "The package describes itself in one line:" | `src/requests/__init__.py#L10` | 6-12 | supports | L10 is the one-line description in the module docstring. |
| 98 | Quote "Requests is an HTTP library, written in Python, for human beings." | `src/requests/__init__.py#L10` | 10 | supports | Verbatim. |
| 99 | "Its purpose is to send HTTP/1.1 requests without hand-building query strings or form-encoding request bodies." | `README.md#L26` | 24-40 | supports | L26: "send HTTP/1.1 requests extremely easily ... no need to manually add query strings ... or to form-encode your PUT & POST data". |
| 100 | "The usage example in its own Request docstring builds a request and prepares it without sending it" | `src/requests/models.py#L304-L309` | 300-310, 323-358 | supports | Usage block in the `Request` class docstring; no send. |
| 101 | The `>>> req.prepare()` / `<PreparedRequest [GET]>` code block | `src/requests/models.py#L306-L309` | 306-309 | supports | Verbatim. |
| 102 | "`requests.get(url, params=...)` ... forward to `requests.request`" | `src/requests/api.py#L74-L87` | 74-87 | supports | L87 `return request("get", url, params=params, **kwargs)`. |
| 103 | "`requests.request` opens a `Session` in a `with` block and calls `session.request`." | `src/requests/api.py#L70-L71` | 67-71 | supports | L70-71 exactly that. |
| 104 | "build a `Request`, call `prepare()`, and hand the resulting `PreparedRequest` to `Session.send`" | `src/requests/models.py#L386-L396` | 378-397 | supports | PreparedRequest docstring usage: `r = req.prepare()`, `s.send(r)`. It is a docstring example, not executed code. |

### Q2 route (overview figure, step order)

| # | Statement (brief) | Reference | Lines read | Judgement | Reason |
|---|---|---|---|---|---|
| 91 | Figure as a whole (layer stack app, api, Session, models, adapter, urllib3, server), marked inference | `src/requests/api.py#L70-L71` | 70-71 | cannot tell | The lines show only api.py opening a Session. The layering below it rests on sessions.py/adapters.py, which are not admitted. |
| 92 | Box "requests.get / requests.request, api.py" | `src/requests/api.py#L74-L87` | 74-87 | supports | Both functions are in api.py. |
| 93 | Box "Session, sessions.py, not in source" | `src/requests/api.py#L15` | 15 | supports | L15 `from . import sessions`; sessions.py is absent from admitted-files.txt. |
| 94 | Box "Request, then PreparedRequest, models.py" | `src/requests/models.py#L360-L375` | 360-375 | supports | `Request.prepare` builds a `PreparedRequest`. |
| 95 | Box "Transport adapter, adapters.py, not in source", drawn below preparation | `src/requests/models.py#L750` | 745-752 | cannot tell | L750 is only a type annotation `connection: HTTPAdapter` on `Response`. That the prepared request flows to it is not shown. |
| 96 | Box "urllib3", drawn between adapter and server | `src/requests/__init__.py#L45` | 45 | cannot tell | L45 is `import urllib3`. It says nothing about urllib3 being the layer the adapter calls. |
| 112 | Figcaption "Preparation happens in models.py, between the Session and the transport." | `src/requests/models.py#L360-L375` | 360-375 | cannot tell | "In models.py" holds. "Between the Session and the transport" is positional and depends on non-admitted files. |
| 113 | "Application code calls requests.get / requests.request in api.py." | `src/requests/api.py#L74-L87` | 74-87 | supports | As for 102. |
| 114 | "api.py opens a Session and passes the call on. The Session lives in sessions.py, not in source ..." | `src/requests/api.py#L70-L71` | 15, 70-71 | supports | L70-71. sessions.py is not admitted. |
| 115a | "A Request is turned into a PreparedRequest ... in models.py" | `src/requests/models.py#L360-L375` | 360-375 | supports | L362-375. |
| 115b | "It calls helpers in utils.py, cookies.py and hooks.py." | `src/requests/models.py#L360-L375` | 360-375 | does not support | The cited lines call only `PreparedRequest()` and `p.prepare(...)`. No helper from those modules appears in them; the calls are elsewhere in models.py. |
| 116 | "The prepared request then goes to a Transport adapter ... models.py only names its type, `HTTPAdapter`, as the connection a Response came from." (inference) | `src/requests/models.py#L750` | 745-752, 90 | cannot tell | The second sentence matches L750. The first sentence (the flow) is not checkable from admitted source. |
| 117 | "The adapter uses urllib3 ... inferred from the urllib3 imports." (inference) | `src/requests/models.py#L27-L36` | 27-36 | cannot tell | The lines are models.py's urllib3 imports, not the adapter's. The conclusion is about a non-admitted file. |
| 48 | "Every failure below is raised while `prepare()` runs, before anything is sent. ... the caller sees the error at the line that called `prepare()` or `requests.get`." (inference) | `src/requests/models.py#L439-L451` | 439-451, 257-263, 323-345 | does not support | The table it heads includes the hook `ValueError` at step "0 or 7". Step 0 is `Request.__init__` (L344-345 `register_hook`), which runs before `prepare()`. "Before anything is sent" and the `requests.get` path go through sessions.py, which is not shown. |
| 90 | "Nothing on the journey retries: each step runs once." | `src/requests/models.py#L439-L451` | 439-451 | supports | Each `prepare_*` is called once, in sequence, with no loop or retry. `prepare_content_length` is re-run inside `prepare_auth` (L697), but that is not a retry. |
| 41a | "an auth object may rewrite any attribute of the request in step 6" | `src/requests/models.py#L690-L694` | 690-697, 440-451 | supports | L694 `self.__dict__.update(r.__dict__)`. `prepare_auth` is the sixth call in `prepare()` (L445). |

### Q2/Q3 route: body.html decision-tree figure and its text equivalent

| # | Statement (brief) | Reference | Lines read | Judgement | Reason |
|---|---|---|---|---|---|
| 1 | Figure: decision tree of `prepare_body` (structure) | `src/requests/models.py#L576-L652` | 576-652 | supports | The branch structure matches the code. The one wrong box is judged separately (15). |
| 2 | Box "json given, data empty?" | `#L588` | 588 | supports | `if not data and json is not None`. |
| 3 | Box "JSON body" | `#L591-L599` | 591-599 | supports | `dumps`, then UTF-8 encode; content type application/json. |
| 4 | Box "data is a stream?" | `#L602-L603` | 602-603 | supports | Iterable test with type exclusions. |
| 5 | Box "files also given?" | `#L622` | 622 | supports | `if files:` |
| 6 | Box "NotImplementedError" | `#L622-L625` | 622-625 | supports | Raised there. |
| 7 | Box "length found?" | `#L627` | 627 | supports | `if length:` |
| 8 | Box "Content-Length" | `#L627-L628` | 627-628 | supports | Header set to length. |
| 9 | Box "Transfer-Encoding: chunked" | `#L629-L630` | 629-630 | supports | Else branch. |
| 10 | Box "files given?" (non-stream) | `#L636` | 636 | supports | `if files:` |
| 11 | Box "multipart body" | `#L636-L637` | 636-637 | supports | `_encode_files`. |
| 12 | Box "data given?" | `#L639` | 639 | supports | `if raw_data:` |
| 13 | Box "form-encoded or raw body" | `#L640-L644` | 640-644 | supports | `_encode_params`; content type None for str/readable, else form type. |
| 14 | Box "prepare_content_length" | `#L646` | 646 | supports | Called on every non-stream path. |
| 15 | Box "Content-Type if caller set none", drawn as the final step of every non-stream path | `#L648-L650` | 648-650, 639-644 | does not support | L649 requires `content_type` to be truthy as well. For str/bytes/readable `data` (L641-642), or no data and no json, no Content-Type is added even when the caller set none. The site's own table row for "`data=` a string or bytes" says "no content type", contradicting this box. |
| 16 | Figcaption "prepare_body asks up to four questions, top to bottom, and each answer picks the body and its length header." | `#L576-L652` | 576-652 | supports | The longest path is four tests. "Each answer picks ... its length header" is loose (the json test does not pick a length header) but not false in substance. |
| 17 | "First question: json given, data empty? If yes, ... JSON body (UTF-8 bytes) and the content type becomes application/json. Either way, the next question is asked." | `#L588-L599` | 588-603 | supports | Matches. The content type is only a pending local; it is applied later and only on the non-stream path. |
| 18 | "data is a stream? It is when `data` can be iterated and is not a string, bytes, list, tuple or mapping." | `#L602-L603` | 602-603 | supports | Exact. |
| 19 | "the stream itself becomes the body. ... files also given? ... NotImplementedError ... length found? ... Content-Length ... Transfer-Encoding: chunked ... No content type is added on this path." | `#L609-L630` | 609-630, 646-650 | supports | L609, 622-630. The Content-Type code (648-650) sits in the else branch only. |
| 20 | "files given? If yes, a multipart body ... If no: data given? ... form-encoded or raw body (a string or readable object is sent as it is); if no, the body unchanged stays the JSON body or nothing." | `#L636-L644` | 636-644, 161-164 | supports | Branching matches. The "sent as it is" parenthetical rests on `_encode_params` L161-164, which the reference does not cite. |
| 21 | "Every path that is not a stream then runs prepare_content_length, and finally adds a Content-Type if caller set none." | `#L646-L650` | 646-650 | does not support | Same defect as 15: the Content-Type is added only if one was chosen (`content_type and ...`). Raw string/bytes bodies and empty bodies get none. |

### Q3 route: the stream branch elsewhere on body.html and conditions.html

| # | Statement (brief) | Reference | Lines read | Judgement | Reason |
|---|---|---|---|---|---|
| 26 | Table row "`data=` a file or generator: the object itself, read later by the transport; Content-Length if a length is found, else Transfer-Encoding: chunked" | `#L602-L630` | 602-630 | supports | L609, 627-630. "read later by the transport" is not checkable (transport not admitted) and is not load-bearing. |
| 31 | "`super_len` tries, in order, `len()`, a `len` attribute, and the size of the file behind `fileno()`." | `src/requests/utils.py#L169-L184` | 160-184 | supports | L169-184 in that order. It omits the seek-to-end fallback at L212-217, outside the cited lines. |
| 32 | "It then subtracts the current read position ... When nothing works, it returns 0." | `src/requests/utils.py#L201-L228` | 201-228 | supports | L203, 225-228 `max(0, total_length - current_position)`. |
| 35 | "A length of 0 counts as "no length", so an empty file or a generator is sent with Transfer-Encoding: chunked." (inference) | `#L627-L630` | 627-630; utils 160-228 | supports | `if length:` is falsy for 0. A generator has no `__len__`/`len`/`fileno`/`tell`, so `super_len` returns 0. |
| 36 | "For a stream with `tell()`, the starting position is recorded so that the body can be rewound ... after a redirect. If `tell()` fails, a marker object is stored" | `#L611-L620` | 611-620 | supports | L616, L620 `object()`. The code comment states the redirect purpose. Only `OSError` is caught. |
| 37 | "`rewind_body` seeks back to that position, and raises `UnrewindableBodyError` when there is no number to seek to or the seek fails." | `src/requests/utils.py#L1139-L1155` | 1139-1155 | supports | L1143-1155. It also raises when the body has no `seek`, which the statement omits. |
| 38 | "The class docstring describes a `PreparedRequest` as" | `#L379-L380` | 378-381 | supports | PreparedRequest class docstring. |
| 39 | Quote "containing the exact bytes that will be sent to the server." | `#L380` | 380 | supports | Verbatim. |
| 40 | "For streamed data the body is not bytes at all: it is the caller's file or generator object, stored as it is and read only when the request is sent." | `#L609` | 609, 652 | supports | `body = data`, then `self.body = body`. "read only when the request is sent" is not checkable here (sending not admitted). |
| 41b | "The docstring is accurate for bytes and form bodies, but not for streams." (inference) | `#L690-L694` | 690-697 | cannot tell | An evaluative judgement. What a Session or adapter does to the prepared request before sending is not admitted, so "accurate" cannot be checked. |
| 55 | Failure row "A streamed `data=` together with `files=`: `NotImplementedError`, step 5" | `#L622-L625` | 622-625 | supports | Raised when `files` is truthy. An empty `files` does not trigger it. |
| 58 | "The streamed-body error carries the message ..." | `#L624` | 622-625 | supports | Message at L624. |
| 59 | Code quote "Streamed bodies and files are mutually exclusive." | `#L624` | 624 | supports | Verbatim. |

### Counts

| Judgement | Count | Items |
|---|---|---|
| supports | 47 | 97, 98, 99, 100, 101, 102, 103, 104, 92, 93, 94, 113, 114, 115a, 90, 41a, 1-14, 16, 17, 18, 19, 20, 26, 31, 32, 35, 36, 37, 38, 39, 40, 55, 58, 59 |
| does not support | 4 | 115b, 48, 15, 21 |
| cannot tell | 7 | 91, 95, 96, 112, 116, 117, 41b |
| Total | 58 | |

The two substantive defects:

- 15 and 21 are the same error, stated twice: the Content-Type rule is overstated, and it contradicts the site's own outcomes-table row.
- 48 is contradicted by the table it introduces: the hook error is raised at `Request` construction, before `prepare()`.

### Statements I relied on that carry no reference

- body.html, "How a length is found", Unknown: "When `rewind_body` is called is not known: no admitted file calls it; the redirect handling that would is in `sessions.py`, which is not admitted." (Q5). The absence claim checks out: across `source/`, the only occurrence of `rewind_body` is its definition at utils.py L1139.
- conditions.html, the three Unknowns: redirects ("How a redirect is followed ..."), timeouts ("What timeout applies when the caller gives none ..."), and retries ("Whether a failed send is retried by default ... the only trace is the `RetryError` class"). For retries, `ConnectTimeout`'s docstring "safe to retry" (exceptions.py L94) is also a trace, and the site cites it one paragraph earlier, so "the only trace" is slightly overstated.
- index.html (pages), "Where to go next": "follows one `Request` through the seven `prepare_*` steps, in order". It is true by `models.py` L440-451, but unreferenced, and the page it describes was refused.
- body.html lede: "Step 5 ... `prepare_body`, has more branches than any other step." Both the step number and the comparison are unreferenced.
- conditions.html failure table, "Step" column (2, 3, 5, "0 or 7"). Each row's reference points at the raise site, not at the step order.
- sources.html "Used on" column: step numbers "Journey, step 4", "step 7", "steps 1 and 3". Each row's reference is the file's header lines, which do not evidence step numbers.
- body.html figure box "body unchanged" (no `data-pex-ref`).

Excluded from judgement as not a code claim: pages/index.html ref 118 ("Dashed boxes are layers whose files are not in the admitted source. The figure shows that they exist, not what they do."). It is a statement about the figure and the admission set.
