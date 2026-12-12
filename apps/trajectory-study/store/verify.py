"""Exercise the CLI against a disposable graph, including a separate read process."""
import json
from pathlib import Path
import shutil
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
    # A disposable repository against the same object data. Neither the
    # replacement nor the smudge command is allowed to affect materialization.
    decoy = root / "decoy"
    git = decoy / ".git"
    shutil.copytree(Path(repo) / ".git/objects", git / "objects", symlinks=True)
    (git / "info").mkdir()
    (git / "info/attributes").write_text("core/** filter=marker\n")
    (git / "config").write_text('[filter "marker"]\n smudge = touch ../smudged && cat\n required = true\n')
    (git / "HEAD").write_text("ref: refs/heads/main\n")
    replacements = git / "refs/replace"
    replacements.mkdir(parents=True)
    (replacements / "cc3ff462ac90cf1094552974896a0b9da4ce0dfd").write_text("f" * 40 + "\n")

    def run(name, rows=None, *, refuse=False, observed=repo):
        args = [BRIDGE, observed, root, name]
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
    for name, unsafe in (("active", "<script>alert(1)</script>"),
                         ("withheld", "-----BEGIN " + "PRIVATE KEY-----")):
        run(name, [[S, S, "literal", unsafe]], refuse=True)
        if (root / (name + ".run.image")).exists():
            raise AssertionError("withheld terms reached storage")
    run("snapshot", GRAPH + GRAPH[:1], observed=decoy)
    if (root / "smudged").exists():
        raise AssertionError("observed checkout conversion ran")
    alternates = git / "objects/info/alternates"
    alternates.parent.mkdir(exist_ok=True)
    alternates.write_text("/dev/null\n")
    run("snapshot", refuse=True, observed=decoy)
    alternates.unlink()
    (git / "objects/info/link").symlink_to("missing")
    run("snapshot", refuse=True, observed=decoy)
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
    print("PASS: committed readback, sealed Git inputs, screening, identity and damage refusals")
