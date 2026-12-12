# Trajectory RDF input · study profile 1

For the current atlas and persistent storage see [profile 0.2](v02/README.md).

A producer supplies a snapshot, expressed as RDF. Trajectory consumes it
without opening a tracker. [Orchard](example.nt) is a second producer with
no Beads concepts. [Vocabulary](ontology.ttl) defines Syzygy terms.
[Validation](graph.mjs) checks cardinality, identity and term kinds before
[storage](store/README.md). The example and study are local experiments.
The existing POC remains under its adopted requirements.

## Producer responsibilities

Supply one graph per snapshot. Use stable HTTP(S) IRIs for work and
outcomes, a fresh snapshot IRI at each observation and an identified
producer activity. Use RDF type for class, RDFS label for the project,
outcome and work names, and PROV-O `wasGeneratedBy` for the capture.
Ontological `core/provenance#sourceIdentity` and `sourceRevision` identify
the producer and the revision supporting the graph. They are producer
claims, distinct from Ontological's own commit audit. No consumer treats
them as a Commission, verification, assignment or permission to dispatch.

The following uses local names from the Syzygy namespace
`https://ontological.tze.how/namespaces/syzygy#`. The prefixes in
the vocabulary give the other namespaces. Each row requires one type.
All columns describe properties of the subject in that row.

| Subject | Exactly one | Zero or one | Set of zero or more |
|---|---|---|---|
| One Snapshot | rdfs:label, profile (1), observed (YYYY-MM-DD), outcome, prov:wasGeneratedBy | focus, primary, secondary, total, blocked, cut, git, titleHash, visionHash, facetNote | — |
| One prov:Activity | op:sourceIdentity, op:sourceRevision | — | — |
| One Outcome | rdfs:label | vision, aim, question, next, caution, sourceNote | candidate, investigate |
| Each WorkItem | id, rdfs:label | status, priority, type | owner, tag, requires |

Use IRI objects for RDF type and references. All references must resolve
in the same snapshot. Use plain nonempty string literals for other fields.
`requires` points from dependent to prerequisite. The blocking arrow
points from prerequisite to dependent. A work identifier is unique within
the slice. Labels need not be unique. A work item can have more than one
owner. Missing facets stay separate from supplied values. A project can
offer its own status words without changing Trajectory code. A candidate
expresses possible relevance to the outcome. No inferred connection
participates in a recorded edge count.

The optional focus and comparison pair are display hints. Primary and
secondary must differ and secondary needs primary. The full-population
counts total and blocked are unsigned decimal strings, where blocked
counts distinct items with a prerequisite across the population. Supplying
blocked requires total. Omit either fact if its coverage is unknown.
A filtered slice does not establish global absence. Empty work can coexist
with a destination. A missing target or malformed graph is refused rather
than partly interpreted. A cycle has finite shortest witnesses only.

## Wire and storage boundaries

Use UTF-8 N-Triples, one triple per line with ordinary spaces or tabs.
Only the ASCII HTTP(S) IRI alphabet in graph.mjs, double-quoted simple
strings with escaped quotes and backslashes, blank lines and whole-line
comments are supported. No network lookup, blank nodes, language tags,
Turtle abbreviations or extension predicates. Exact duplicates collapse.
Limits are 100 work items, 900 input triples, 500,000 UTF-16 input units
and 500 per term. Ontological also limits the encoded proposal to 1 MiB.
Use printable text. The existing Syzygy title scanner screens decoded terms
including IRIs, independently of producer-side screening. A withheld term
rejects the graph. An unsupported profile requires an explicit migration.

Each ID is the SHA-256 of the JSON array of sorted unique JSON strings
representing the typed triples (JavaScript code-unit order). This is a
local content key for this restricted wire profile. Storage is write-once
per ID and read through the Ontological engine. Every export compares
the stored graph with the key and validates the profile. Each batch member
is independent. A failure can leave earlier immutable snapshots available.
Use their printed @IDs to resume. The HTML file contains the projection,
including filtered items. Filtering is never access control.

## Reproduce

Use the [sandbox prerequisites](store/README.md). From the Syzygy root
install workspace dependencies with `npm ci` and run `npm run build:poc`
for the screening policy. Then run from this directory with ONTOLOGICAL
set to the absolute path of the Ontological checkout.

```sh
work=$(mktemp -d)
node build.mjs "$ONTOLOGICAL" "$work/store" "$work/atlas.html" snapshots/*.nt > "$work/ids"
node build.mjs "$ONTOLOGICAL" "$work/store" "$work/replay.html" $(cat "$work/ids")
cmp "$work/atlas.html" "$work/replay.html"
node build.mjs "$ONTOLOGICAL" "$work/store" "$work/orchard.html" example.nt
node --test verify.mjs
node verify-browser.mjs
python3 -I store/verify.py "$ONTOLOGICAL"
```

Use a new output file. The HTML template and default embedded study data
live in index.html. Replace only the observations slot when building.
The browser loads no external scripts or fonts. Where permitted, it saves
the graph digest and facet option indexes in the current history entry
for reload. It does not save the search text or scenario.
The bridge can be replaced when Ontological selects production storage.
