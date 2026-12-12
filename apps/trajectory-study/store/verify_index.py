"""Exercise the v0.2 adapter across processes against a disposable private index."""
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
INDEX = HERE / "index"
W = "https://ontological.tze.how/namespaces/syzygy/work#"
OP = "https://ontological.tze.how/namespaces/core/provenance#"
TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type"
S = "https://example.org/"
VECTORS = json.loads((HERE.parent / "v02-proposal/vectors.json").read_bytes())


def request(name, revision, keys):
    capture = S + name
    activity = capture + "/activity"
    rows = [
        [capture, TYPE, "iri", W + "Snapshot"],
        [capture, "http://www.w3.org/ns/prov#wasGeneratedBy", "iri", activity],
        [activity, OP + "sourceIdentity", "literal", "portfolio"],
        [activity, OP + "sourceRevision", "literal", revision],
    ]
    for claim in keys:
        issuer, kind, native = claim["input"]["key"]
        entity = claim["entity"]
        rows.extend([
            [entity, TYPE, "iri", W + "WorkItem"],
            [entity, W + "issuer", "iri", issuer["iri"]],
            [entity, W + "nativeKind", "literal", kind["literal"]["value"]],
            [entity, W + "nativeId", "literal", native["literal"]["value"]],
            [entity, S + "reported", "literal", revision],
        ])
    return {"capture": capture, "source": {"identity": "portfolio", "revision": revision},
            "rows": rows, "keys": keys}


def exercise(repo, root):
    store = root / "index"
    source = root / "request.json"

    def history():
        return {p.name: hashlib.sha256(p.read_bytes()).digest() for p in store.glob("index-*")}

    def run(req, rows=None, *, publish=False):
        before = history()
        source.write_text(json.dumps(req))
        result = subprocess.run([INDEX, repo, store, source], capture_output=True)
        if rows is None:
            if not result.returncode or result.stdout:
                raise AssertionError("invalid operation returned data or succeeded")
        elif result.returncode or json.loads(result.stdout) != sorted(rows):
            raise AssertionError("unexpected store response")
        after = history()
        if not before.items() <= after.items() or len(after) != len(before) + int(publish):
            raise AssertionError("operation unexpectedly changed published history")

    first = request("one", "r1", VECTORS[:1])
    second = request("two", "r2", VECTORS[:2])
    read_first = {"capture": first["capture"]}
    read_second = {"capture": second["capture"]}
    withdraw = {"withdraw": first["capture"], "source": first["source"]}
    run(read_first)
    run({"capture": S + "<script>"})
    run(dict(withdraw, source={"identity": "<script>", "revision": "1"}))
    run(dict(first, keys=[]))
    unsafe = deepcopy(first)
    unsafe["rows"][-1][-1] = "-----BEGIN " + "PRIVATE KEY-----"
    run(unsafe)
    wrong = deepcopy(VECTORS[0])
    wrong["entity"] = S + "wrong"
    run(request("one", "r1", [wrong]))  # an unbound key must use the derived IRI
    run(first, first["rows"], publish=True)
    run(dict(first, rows=first["rows"][:-1]))
    run(request("two", "r1", VECTORS[1:2]))  # a source pair cannot alias captures
    # Contradict a held key while taking a fresh one. A refusal must publish neither.
    run(request("two", "r2", [VECTORS[1], wrong]))
    run(read_second)
    run(read_first, first["rows"])
    run(second, second["rows"], publish=True)
    run(dict(first, rows=first["rows"][::-1]), first["rows"])
    run(dict(withdraw, source=second["source"]))
    run(withdraw, [], publish=True)
    run(read_first)
    run(first)  # withdrawal is not undone by a replay
    run(read_second, second["rows"])  # shared triples survive
    run({"withdraw": second["capture"], "source": second["source"]}, [], publish=True)
    run(read_second)
    third = request("three", "r3", VECTORS)
    run(third, third["rows"], publish=True)  # historical keys survive loss of all support
    head = sorted(store.glob("index-*"))[-1]
    head.write_bytes(head.read_bytes()[:-1])
    run({"capture": third["capture"]})


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(dir=Path.home()) as scratch:
        exercise(sys.argv[1], Path(scratch))
    print("PASS: key claims, conflict rollback, replay, screened capture isolation, withdrawal and damage refusal")
