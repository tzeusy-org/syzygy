You are assessing one generated explanatory website about a software project, as a fresh reader. Work only from the packet directory below; read nothing outside it, run nothing in it, and use no network.

Packet: /tmp/claude-999/s/090315979224/scratchpad/m1f/assess-packet
- `site/` — the published website (HTML). Start at `site/index.html`. `site/pages/` holds the authored pages; `site/evidence.html` lists each evidence reference; `site/disclosure.html` and `site/source.html` are the publisher's own pages. One authored page, `site/pages/journey.html`, is a refusal notice in place of a page that was not published.
- `source/` — the files of the project (psf/requests at commit 76dfda3dbbe33933fa68700320ad889a3b97aa6a) that the site's author was allowed to read, byte for byte. Other files of the project exist but were withheld from the author and are not here.
- `admitted-files.txt` — the list of those files.
- `reader-tasks.md` — five questions a newcomer should be able to answer from the site alone.

Do two things.

Part 1: the five reader tasks. Answer each question in `reader-tasks.md` using only the site (`site/`), as a newcomer who has not opened `source/`. For each, give your answer, the page(s) and element(s) you took it from, and say plainly where the site fails to answer, answers only partly, or where you had to guess. Do not open `source/` for Part 1.

Part 2: statement support. Take every statement on the route your Part 1 answers used: each sentence or table row or figure claim you relied on that says what the code does, what a default is, or what happens under a condition, and that carries an evidence reference (`data-pex-ref`, of the form `path#Lstart-Lend`). For each, open the cited lines in `source/` and judge: `supports`, `does not support`, or `cannot tell`. Quote the statement briefly, give the reference, state the lines you read, and give a one-line reason. Count the three judgements at the end. Also list any statement you relied on that carries no reference.

Write your whole output to the file /tmp/claude-999/s/090315979224/scratchpad/m1f/assess-packet-out/ASSESSMENT-RAW.md (create the directory). The file must begin with exactly these four lines, then a blank line, then your output:

```
# M1-F fresh assessment of the real run's site (syzygy-x0j4.4.6)
Subject commit: 76dfda3dbbe33933fa68700320ad889a3b97aa6a (psf/requests)
Site manifest SHA-256: 503ef4ebc803483968137de3ccff7dc72f26a5f1a57485c96bde8e9c02c17779
Packet listing SHA-256: 01ba9f341487de3526a123b0d887dfa375b28b49e20b70ae56f2812338fd1575
```

(Leave out the fence markers; the four lines themselves are the head.) Write nothing anywhere else. Be exact and blunt; a judgement you are unsure of is `cannot tell`, with why. When done, reply with one line: the path of the file and the three counts from Part 2.
