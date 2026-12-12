"""Exercise the CLI against a disposable graph, including a separate read process."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile

BRIDGE = Path(__file__).with_name("roundtrip")
OP = "https://ontological.tze.how/namespaces/core/provenance#"
S = "https://example.org/study/"
GRAPH = [
    [S, OP + "sourceIdentity", "literal", "Example · local"],
    [S, OP + "sourceRevision", "literal", "rev-1"],
    [S + "a", S + "blocks", "iri", S + "b"],
    [S + "a", S + "label", "literal", 'Check "one" \\ two'],
]


def exercise(repo, root):
    def run(name, rows=None, *, refuse=False):
        args = [BRIDGE, repo, root, name]
        if rows is not None:
            source = root / "rows.json"
            source.write_text(json.dumps(rows))
            args.append(source)
        result = subprocess.run(args, capture_output=True)
        if refuse:
            if not result.returncode or result.stdout:
                raise AssertionError("invalid operation returned data or succeeded")
        elif result.returncode or json.loads(result.stdout) != sorted(GRAPH):
            raise AssertionError("unexpected store response")

    run("missing", refuse=True)
    run("../away", GRAPH, refuse=True)
    run("incomplete", GRAPH[1:], refuse=True)
    run("unsafe", [[S, S, "literal", "a\nb"]], refuse=True)
    run("snapshot", GRAPH + GRAPH[:1])
    source = root / "snapshot.run.image"
    original = source.read_bytes()
    run("snapshot", GRAPH, refuse=True)
    (root / "rows.json").unlink()
    run("snapshot")
    if original != source.read_bytes():
        raise AssertionError("read or overwrite changed the original")
    (root / "other.run.image").write_bytes(original)
    run("other", refuse=True)
    source.write_bytes(original[:-1])
    run("snapshot", refuse=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(dir=Path.home()) as scratch:
        exercise(sys.argv[1], Path(scratch))
    print("PASS: committed readback, immutable image, input, identity and damage refusals")
