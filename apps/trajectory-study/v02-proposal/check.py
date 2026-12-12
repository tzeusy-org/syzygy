"""Check only the synthetic proposal fixtures. Run from their directory."""

import hashlib
import json
import sys

from rdflib import Graph, Namespace, Literal, RDF, XSD
from pyshacl import validate
from pathlib import Path

if not __debug__:
    sys.exit("Assertions must be enabled")

w = Namespace("https://ontological.tze.how/namespaces/syzygy/work#")
e = Namespace("https://example.org/")
shape = Graph().parse("shapes.ttl")
q = Path("exposure.rq").read_text()
for file in ("before", "after"):
    g = Graph().parse(file + ".ttl")
    valid, _, msg = validate(g, shacl_graph=shape)
    assert valid, msg
    rows = list(g.query(q))
    print(file, len(g), len(rows))
    assert len(rows) == int(file == "after")
assert tuple(rows[0][:5]) == (e.s2, e.portfolio, e.x, e.gate, e.goal)
assert (rows[0].finish.toPython() - rows[0].start.toPython()).days == 3
for a, b, c in [
    (e.ox, w.context, e.m1),
    (e.o1, w.subject, e.y),
    (e.y, w.issuer, e.a),
    (e.r1, w.to, e.gate),
    (e.r1, w.kind, w.Candidate),
    (e.s2, w.observedAt, Literal("2026-05-01T00:00:00", datatype=XSD.dateTime)),
    (e.x, w.nativeId, None),
    (e.oy, w.owner, e.p),
    (e.ox, w.extra, e.y),
]:
    h = g + Graph()
    h.remove((a, b, None))
    if c:
        h.add((a, b, c))
    assert not validate(h, shacl_graph=shape)[0], (a, b)
    print("refused", a, b)
for a, b, c in [
    (e.r2, w.kind, w.Candidate),
    (e.r1, w.timing, None),
    (e.og, w.calendar, None),
    (e.ox, w.calendar, None),
    (e.ox, w.calendar, e.otherCalendar),
    (e.ox, w.plannedFinish, None),
    (e.r2, w.context, e.m2),
    (e.og, w.targetStart, Literal("2026-05-18", datatype=XSD.date)),
]:
    h = g + Graph()
    h.remove((a, b, None))
    if c:
        h.add((a, b, c))
    assert not list(h.query(q))
print("negative queries passed")
v = Graph().parse("vocabulary.ttl")
for s, p, o in g:
    if str(p).startswith(str(w)):
        assert (p, RDF.type, RDF.Property) in v

rules = json.loads(Path("rules.json").read_text())
vectors = json.loads(Path("vectors.json").read_text())
assert len(vectors) == 3 and len(rules) == 5
rule = next(r for r in rules if r["rule"] == str(w.WorkItemByIssuer))


def derive(key):
    # The fixed ASCII fixture only has objects, arrays and strings.
    assert len(key) == rule["arity"]
    payload = json.dumps(
        {"rule": rule["rule"], "key": key}, sort_keys=True, separators=(",", ":")
    ).encode("ascii")
    return rule["prefix"] + hashlib.sha256(payload).hexdigest()


def resolve(graph, item):
    def term(p):
        return dict(
            literal=dict(datatype=str(XSD.string), value=str(graph.value(item, p)))
        )

    return derive(
        [
            dict(iri=str(graph.value(item, w.issuer))),
            term(w.nativeKind),
            term(w.nativeId),
        ]
    )


for vector in vectors:
    assert vector["input"]["rule"] == rule["rule"]
    assert derive(vector["input"]["key"]) == vector["entity"]
assert len({v["entity"] for v in vectors}) == 3
early = Graph().parse("before.ttl")
assert resolve(early, e.old) == resolve(g, e.x) == vectors[0]["entity"]
assert resolve(g, e.y) == vectors[1]["entity"]
assert set(g.subjects(RDF.type, w.WorkItem)) == {e.x, e.y}
assert {
    g.value(o, w.status) for o in g.subjects(w.subject, e.x) if g.value(o, w.status)
} == {e.Ready, e.InReview}
print("Three key vectors and cross-capture identity passed")
