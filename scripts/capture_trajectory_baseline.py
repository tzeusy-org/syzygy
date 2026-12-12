"""Capture the two Trajectory channels and tracker for isolated baseline arms."""
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import selectors
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
CLONE = Path("/home/orca/.local/share/syzygy/trajectory/butlers")
TRACKER = Path("/home/orca/orca/projects/butlers/.beads")
URL = "https://github.com/tzeusy-org/butlers.git"


def require(condition, reason):
    if not condition:
        raise SystemExit(reason)


def run(*args, cwd=ROOT):
    return subprocess.run(args, cwd=cwd, check=True, timeout=180,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout


def prepare():
    require(CLONE.resolve() == CLONE, "unexpected clone path")
    git = ("git", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false")
    if not CLONE.exists():
        CLONE.parent.mkdir(parents=True, exist_ok=True)
        run(*git, "clone", "--single-branch", "--branch", "main", URL, CLONE)
    git += ("-C", CLONE)
    require((CLONE / ".git").resolve() == CLONE / ".git" and (CLONE / ".git").is_dir(),
            "expected a standalone clone")
    require(run(*git, "config", "--local", "--get-all", "remote.origin.url") == (URL + "\n").encode()
            and run(*git, "remote", "get-url", "origin").decode().strip() == URL, "unexpected origin")
    require(run(*git, "branch", "--show-current") == b"main\n" and not run(*git, "status", "--porcelain"),
            "expected clean baseline main")
    run(*git, "fetch", "--no-tags", "origin", "main")
    run(*git, "merge", "--ff-only", "FETCH_HEAD")
    head = run(*git, "rev-parse", "HEAD").decode().strip()
    require(run(*git, "ls-remote", "origin", "HEAD").decode().split() == [head, "HEAD"],
            "clone and hosted default branch disagree")
    redirect = CLONE / ".beads/redirect"
    require(redirect.resolve() == redirect and TRACKER.is_dir(), "unexpected tracker path")
    if not redirect.exists():
        with redirect.open("x") as target:
            print(TRACKER, file=target)
    require(redirect.read_text().strip() == str(TRACKER), "unexpected redirect")
    require(json.loads(run("bd", "--readonly", "-C", CLONE, "where", "--json"))["path"] == str(TRACKER),
            "tracker mismatch")
    return head


def get(port, path, headers):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=60)
    try:
        conn.request("GET", path, headers=headers)
        response = conn.getresponse()
        require(response.status == 200, f"{path} returned {response.status}")
        return response.read()
    finally:
        conn.close()


def capture(state):
    with subprocess.Popen(["node", "apps/three-surface-poc/dist/main.js", "--repo", CLONE,
                           "--port", "0", "--state-dir", state], cwd=ROOT, stdin=subprocess.DEVNULL,
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as daemon:
        try:
            with selectors.DefaultSelector() as selector:
                selector.register(daemon.stdout, selectors.EVENT_READ)
                require(selector.select(180), "daemon startup timed out")
            banner = daemon.stdout.readline()
            match = re.fullmatch(rb"Syzygy Three-Surface POC: http://127\.0\.0\.1:(\d+)/\n", banner)
            require(match, "private daemon did not start on loopback")
            port = int(match[1])
            page = get(port, "/trajectory", {})
            token = (state / "machine-credential.token").read_text().strip()
            machine = get(port, "/api/poc", {"Authorization": "Bearer " + token})
            return page, machine
        finally:
            daemon.terminate()
            try:
                daemon.wait(timeout=10)
            except subprocess.TimeoutExpired:
                daemon.kill()


def tracker_revision():
    # Beads export reads the working set. The POC reads AS OF HEAD.
    # Local config changes have no issue data and are absent from both.
    sql = ("SELECT HASHOF('HEAD') AS revision, COUNT(*) AS dirty "
           "FROM dolt_status WHERE table_name <> 'config'")
    rows = json.loads(run("bd", "--readonly", "-C", CLONE, "sql", sql, "--json"))
    require(len(rows) == 1 and rows[0]["dirty"] == 0, "uncommitted tracker data")
    revision = rows[0]["revision"]
    require(re.fullmatch("[0-9a-v]{32}", revision), "invalid tracker revision")
    return revision


def main():
    os.umask(0o077)
    head = prepare()
    run("npm", "run", "build:poc")
    export = ("bd", "--readonly", "-C", CLONE, "export")
    revision = tracker_revision()
    tracker = run(*export)
    with tempfile.TemporaryDirectory(dir=CLONE.parent) as state:
        page, machine = capture(Path(state))
    require(run(*export) == tracker, "tracker changed across capture, retry")
    model = json.loads(machine)
    items = model["workItems"]
    require(model["project"]["revision"] == head and items["kind"] == "observed", "incomplete observation")
    expected = sorted(json.loads(row)["id"] for row in tracker.splitlines())
    require(expected and sorted(item["id"] for item in items["items"]) == expected,
            "check tracker and observed populations")
    require(tracker_revision() == revision == items["provenance"]["revision"],
            "committed tracker revision changed")
    instant = model["evaluation"]["asOf"]
    require(items["capturedAt"] == instant and all(value.encode() in page for value in
            [instant, items["provenance"]["revision"], model["observerRevision"]]), "channel mismatch")
    files = {"page": page, "machine": machine, "export": tracker}
    result = {"evaluationT": instant, "commit": head, "observer": model["observerRevision"],
              "sha256": {name: hashlib.sha256(body).hexdigest() for name, body in files.items()}}
    folder = Path(tempfile.mkdtemp(prefix="capture-", dir=CLONE.parent))
    try:
        for name, body in files.items():
            (folder / name).write_bytes(body)
        (folder / "capture.json").write_text(json.dumps(result, indent=2) + "\n")
    except BaseException:
        shutil.rmtree(folder)
        raise
    print(folder)


if __name__ == "__main__":
    main()
