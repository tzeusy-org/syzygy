"""Judge one commit: ``python3 scripts/agentic_ci/gate.py [--no-reuse] [COMMIT]`` (CC-LAND-2, CC-LAND-3).

The gate takes its own code and its list of checks from the judged commit, builds a
snapshot of that commit from git objects, installs the locked dependencies offline, and
runs the checks of ``checks.json`` phase by phase. Only a full pass writes the marker
that ``land`` requires. A check whose inputs did not change since it last passed is not run
again (``reuse.py``); ``--no-reuse`` runs everything.

A tree that failed and later passes with nothing changed is flaky: the gate says so and still
fails it, because a pass that needs a second try proves nothing.

Exit 0: the commit passed. Exit 1: the commit failed. Exit 2: this host could not judge it.
"""

from __future__ import annotations

import argparse
import base64
import concurrent.futures
import contextlib
import dataclasses
import fcntl
import hashlib
import json
import os
import pathlib
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from collections.abc import Iterator

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import common  # noqa: E402
import reuse  # noqa: E402
from common import (  # noqa: E402
    EXIT_HOST, EXIT_PASS, EXIT_REPOSITORY, HostFailure, Repo, RepositoryFailure, say,
)

HERE = pathlib.Path(__file__).resolve().parent
FREE_DISK_BYTES = 3 * 1024**3
FREE_TMP_BYTES = 512 * 1024**2
FEATURES = ("landlock", "shared-directories", "host-packages")  # facts of the host that are not programs
NODE_PROGRAMS = ("node", "npm", "npx", "corepack")
TIME_BUDGET_S = 60  # advisory only: a slower full run warns, and never fails


# ------------------------------------------------------------------ host programs


@dataclasses.dataclass(frozen=True)
class Tool:
    path: pathlib.Path
    version: str
    digest: str = ""  # of the program's bytes, for the keys of ``reuse.py``


def digest_of_files(paths: list[pathlib.Path]) -> str:
    whole = hashlib.sha256()
    for path in paths:
        with open(path, "rb") as handle:
            whole.update(hashlib.file_digest(handle, "sha256").digest())
    return whole.hexdigest()


def digest_of_node(prefix: pathlib.Path) -> str:
    """Of node and everything it ships that a check can run by name, but not of what a user installed beside it."""
    paths = [prefix / "bin/node"]
    for package in ("npm", "corepack"):
        paths += sorted(path for path in (prefix / "lib/node_modules" / package).rglob("*") if path.is_file())
    return digest_of_files(paths)


def resolve_tools(manifest: dict) -> dict[str, Tool]:
    """Find every declared host program at its pinned version, or say what is wrong with this host."""
    home = common.home_directory()
    tools: dict[str, Tool] = {}
    problems: list[str] = []
    for name, wanted in manifest["tools"].items():
        seen: list[str] = []
        for candidate in wanted["find"]:
            path = pathlib.Path(candidate.replace("~", str(home), 1) if candidate.startswith("~/") else candidate)
            if not path.exists():
                continue
            try:
                probe = subprocess.run(
                    [str(path), *wanted["probe"]], capture_output=True, text=True, timeout=60, check=False,
                    env={"PATH": "/usr/bin:/bin", "HOME": "/nonexistent", "LC_ALL": "C.UTF-8"},
                )
            except (OSError, subprocess.TimeoutExpired) as error:
                seen.append(f"{path}: {error}")
                continue
            version = (probe.stdout.splitlines() or [""])[0].strip()
            if probe.returncode == 0 and re.fullmatch(wanted["version"], version):
                behind = [pathlib.Path(extra) for extra in wanted.get("content", []) if os.path.exists(extra)]
                path = path.resolve() if name == "node" else path
                digest = digest_of_node(path.parent.parent) if name == "node" else digest_of_files([path, *behind])
                tools[name] = Tool(path, version, digest)
                break
            seen.append(f"{path}: {version or f'exit {probe.returncode}'}")
        else:
            problems.append(f"{name}: need {wanted['version']!r}; found {'; '.join(seen) or 'nothing'}")
    for name in manifest.get("utilities", []):
        path = pathlib.Path("/usr/bin", name)
        if path.is_file():
            tools[name] = Tool(path, "any", digest_of_files([path]))
        else:
            problems.append(f"{name}: not at {path}")
    if problems:
        raise HostFailure("this host lacks pinned programs:\n  " + "\n  ".join(problems))
    # Libraries, Python's standard library and the like: any package installed, removed or upgraded changes this.
    packages = pathlib.Path("/var/lib/dpkg/status")
    tools["host-packages"] = Tool(packages, "any", digest_of_files([packages]) if packages.is_file() else "not a Debian host")
    return tools


def make_tool_path(tools: dict[str, Tool], target: pathlib.Path) -> None:
    """Make the only directories a check finds programs in by name: ``host``, and ``sandbox``, where node is elsewhere."""
    for kind, node in (("host", tools["node"].path.parent), ("sandbox", SANDBOX_NODE / "bin")):
        (target / kind).mkdir(parents=True)
        for name in NODE_PROGRAMS:
            (target / kind / name).symlink_to(node / name)
        for name, tool in tools.items():
            if name not in ("node", *FEATURES):
                (target / kind / tool.path.name).symlink_to(tool.path)


# ------------------------------------------------------------------ the snapshot


def refuse_submodules(repo: Repo, commit: str) -> None:
    listing = repo.git("ls-tree", "-r", "-z", "--full-tree", commit).stdout
    found = [entry.split(b"\t", 1)[1].decode() for entry in listing.split(b"\0") if entry.startswith(b"160000 ")]
    if found:
        raise RepositoryFailure(f"the tree holds submodules, which the gate cannot judge: {', '.join(found)}")


def make_snapshot(repo: Repo, commit: str, target: pathlib.Path, tags: dict[str, str]) -> None:
    """Check the commit out into a new repository that shares no configuration with the clone.

    The checks read history and tags, so this is a repository rather than a bare export.
    Its objects are hard links, which git never rewrites in place. It keeps the given tags
    and drops every other ref, so no local branch or unpublished tag can change a verdict.
    """
    env = common.isolated_git_env()
    base = ["-c", "core.hooksPath=/dev/null", "-c", "protocol.file.allow=always", "-c", "safe.directory=*"]
    clone = [*base, "clone", "--quiet", "--no-checkout", "--template=", "--local"]
    done = common.run_git(target.parent, *clone, str(repo.common), str(target), env=env, check=False)
    if done.returncode != 0:  # another filesystem: copy instead of linking
        shutil.rmtree(target, ignore_errors=True)
        done = common.run_git(target.parent, *clone, "--no-hardlinks", str(repo.common), str(target), env=env, check=False)
    if done.returncode != 0:
        raise HostFailure(f"could not snapshot the repository: {done.stderr.decode('utf-8', 'replace').strip()}")
    git = lambda *args, **kw: common.run_git(target, *args, env=env, **kw)  # noqa: E731
    git("remote", "remove", "origin")
    git("checkout", "--quiet", "--detach", "--force", commit)
    kept = {f"refs/tags/{name}": oid for name, oid in tags.items()}
    refs = [line.split(" ", 1) for line in git("for-each-ref", "--format=%(objectname) %(refname)").stdout.decode().splitlines()]
    doomed = "".join(f"delete {ref}\n" for oid, ref in refs if kept.get(ref) != oid)
    git("update-ref", "--stdin", stdin=doomed.encode())
    if git("rev-parse", "HEAD").stdout.decode().strip() != commit or git("status", "--porcelain").stdout:
        raise HostFailure("the snapshot does not hold exactly the judged commit")


class Pristine:
    """What one copy of the commit's files must still hold, kept where no check can reach it."""

    def __init__(self, repo: Repo, commit: str, entries: list[reuse.Entry], snapshot: pathlib.Path) -> None:
        self.head, self.snapshot = commit, snapshot
        # An empty repository that borrows the clone's objects and none of its configuration.
        work = snapshot.parent
        self.git_dir = work / f"{snapshot.name}.pristine"
        self.index = self.git_dir / "judged-index"
        env = common.isolated_git_env()
        common.run_git(work, "init", "--quiet", "--bare", "--template=", str(self.git_dir), env=env)
        (self.git_dir / "objects/info").mkdir(parents=True, exist_ok=True)
        (self.git_dir / "objects/info/alternates").write_text(f"{repo.common}/objects\n", encoding="utf-8")
        common.write_atomically(self.git_dir / "HEAD", f"{commit}\n")
        listing = "".join(f"{entry.mode} {entry.oid}\t{entry.path}\0" for entry in entries)
        self._git("update-index", "-z", "--index-info", stdin=listing.encode("utf-8", "surrogateescape"))

    def _git(self, *args: str, stdin: bytes | None = None) -> bytes:
        env = {**common.isolated_git_env(), "GIT_DIR": str(self.git_dir), "GIT_WORK_TREE": str(self.snapshot), "GIT_INDEX_FILE": str(self.index)}
        return common.run_git(self.snapshot, *args, env=env, stdin=stdin).stdout

    def fill(self) -> None:
        self._git("checkout-index", "--all", "--force")

    def changes(self) -> list[str]:
        """Tracked files the checks changed, and new files that .gitignore does not cover."""
        listed = self._git("diff", "--name-only", "--no-ext-diff", "-z") + self._git("ls-files", "--others", "--exclude-standard", "-z")
        found = [path.decode("utf-8", "replace") for path in listed.split(b"\0") if path]
        if (self.snapshot / ".git/HEAD").read_text(encoding="utf-8").strip() != self.head:
            found.append("HEAD moved")
        return found


# ------------------------------------------------------------------ dependencies


MANIFEST_FIELDS = ("name", "version", "dependencies", "devDependencies", "optionalDependencies", "peerDependencies", "workspaces")


def read_json(path: pathlib.Path) -> dict:
    """A JSON object the commit holds. One that cannot be read is the commit's fault."""
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise RepositoryFailure(f"{path.name} cannot be read: {error}") from error
    if not isinstance(value, dict):
        raise RepositoryFailure(f"{path.name} is not a JSON object")
    return value


def read_lockfile(snapshot: pathlib.Path) -> dict:
    """The lockfile, once it agrees with every package.json. Drift is the commit's fault, not the host's."""
    lock = read_json(snapshot / "package-lock.json")
    packages = lock.get("packages")
    if not isinstance(packages, dict) or not all(isinstance(entry, dict) for entry in packages.values()):
        raise RepositoryFailure("package-lock.json: has no package list")
    root = read_json(snapshot / "package.json")
    homes = {""}
    for pattern in root.get("workspaces", []):
        homes |= {str(found.parent.relative_to(snapshot)) for found in snapshot.glob(f"{pattern}/package.json")}
    listed = {path for path, entry in packages.items() if "node_modules/" not in path and not entry.get("link")}
    drift = [f"{path or 'the root'}: in only one of the lockfile and the tree" for path in sorted(homes ^ listed)]
    for path in sorted(homes & listed):
        manifest = read_json(snapshot / path / "package.json")
        drift += [
            f"{path or 'the root'}: {field} differs" for field in MANIFEST_FIELDS
            if (manifest.get(field) or None) != (packages[path].get(field) or None)
            and not (field == "name" and packages[path].get(field) is None)
        ]
    if drift:
        raise RepositoryFailure("package-lock.json does not match package.json; run `npm install` and commit it:\n  " + "\n  ".join(drift[:10]))
    return lock


def locked_archives(lock: dict) -> dict[str, tuple[str, str]]:
    """Each external package's archive: lockfile path to (address, integrity)."""
    archives = {}
    for path, entry in lock["packages"].items():
        if entry.get("link") or "node_modules/" not in path:
            continue
        if not str(entry.get("resolved", "")).startswith("https://") or not entry.get("integrity"):
            raise RepositoryFailure(f"package-lock.json: {path} has no https address or no integrity hash")
        archives[path] = (entry["resolved"], entry["integrity"])
    return archives


def stage_npm_cache(lock: dict, source: pathlib.Path, target: pathlib.Path) -> tuple[int, list[str]]:
    """Copy the locked archives from the user's npm cache into a private one, checking each hash.

    Returns how many were staged and which are absent. The user's cache is only read. A
    corrupt archive stops the gate; whether an absent one matters is decided after the
    install, by ``verify_install.mjs``.
    """
    absent = []
    staged = 0
    for path, (address, integrity) in locked_archives(lock).items():
        algorithm, _, encoded = integrity.split()[0].partition("-")
        wanted = base64.b64decode(encoded)
        key = hashlib.sha256(f"make-fetch-happen:request-cache:{address}".encode()).hexdigest()
        index = pathlib.Path("index-v5", key[:2], key[2:4], key[4:])
        name = wanted.hex()
        content = pathlib.Path("content-v2", algorithm, name[:2], name[2:4], name[4:])
        try:
            archive = (source / content).read_bytes()
            entry = (source / index).read_bytes()
        except FileNotFoundError:
            absent.append(path)
            continue
        if hashlib.new(algorithm, archive).digest() != wanted:
            raise HostFailure(f"{path}: the cached archive does not match the lockfile; run `npm cache verify`, then `npm ci`")
        for relative, data in ((content, archive), (index, entry)):
            (target / relative).parent.mkdir(parents=True, exist_ok=True)
            (target / relative).write_bytes(data)
        staged += 1
    return staged, absent


# ------------------------------------------------------------------ running a check


@dataclasses.dataclass
class Run:
    """The directories and host facts one gate run shares between its checks."""

    snapshot: pathlib.Path
    npm_cache: pathlib.Path
    home: pathlib.Path
    logs: pathlib.Path
    tools: dict[str, Tool]
    tool_path: pathlib.Path
    workers: int
    live: set[subprocess.Popen] = dataclasses.field(default_factory=set)
    guard: threading.Lock = dataclasses.field(default_factory=threading.Lock)
    stopping: threading.Event = dataclasses.field(default_factory=threading.Event)

    @property
    def node_prefix(self) -> pathlib.Path:
        return self.tools["node"].path.parent.parent

    @property
    def npm_directory(self) -> pathlib.Path:
        return self.node_prefix / "lib/node_modules/npm"


SANDBOX_NODE = pathlib.PurePosixPath("/mnt/node")
SANDBOX_WORK = pathlib.PurePosixPath("/mnt/work")
SANDBOX_CACHE = pathlib.PurePosixPath("/mnt/npm-cache")
SANDBOX_TOOLS = pathlib.PurePosixPath("/mnt/tools")


def check_env(run: Run, sandboxed: bool, temp: pathlib.Path, workers: int, extra: dict[str, str], system_path: bool = False) -> dict[str, str]:
    """The whole environment of a check. Nothing of the caller's environment reaches it."""
    return {
        "PATH": str(SANDBOX_TOOLS if sandboxed else run.tool_path / "host") + (":/usr/bin" if system_path else ""),
        "HOME": str(common.home_directory() if sandboxed else run.home),
        "LANG": "C.UTF-8",
        "LC_ALL": "C.UTF-8",
        "TZ": "UTC",
        "TMPDIR": "/tmp" if sandboxed else str(temp),
        "CI": "true",
        "NO_COLOR": "1",
        "PYTHONDONTWRITEBYTECODE": "1",
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_CONFIG_GLOBAL": "/dev/null",
        "VITEST_MAX_WORKERS": str(workers),
        "npm_config_cache": str(SANDBOX_CACHE if sandboxed else run.npm_cache),
        "npm_config_userconfig": "/nonexistent/user-npmrc",
        "npm_config_globalconfig": "/nonexistent/global-npmrc",
        "npm_config_offline": "true",
        "npm_config_ignore_scripts": "true",
        "npm_config_audit": "false",
        "npm_config_fund": "false",
        "npm_config_update_notifier": "false",
        **extra,
    }


def sandbox_command(run: Run, temp: pathlib.Path, env: dict[str, str], argv: list[str]) -> list[str]:
    """Wrap ``argv`` in bubblewrap: no network, an empty home, and only the system, node and the snapshot visible."""
    command = [
        str(run.tools["bwrap"].path), "--die-with-parent", "--new-session",
        "--unshare-pid", "--unshare-net", "--unshare-ipc", "--unshare-uts", "--clearenv",
        "--ro-bind", "/usr", "/usr", "--ro-bind", "/etc", "/etc", "--ro-bind-try", "/opt", "/opt", "--ro-bind", "/sys", "/sys",
    ]
    for name in ("bin", "sbin", "lib", "lib64"):
        link = pathlib.Path("/", name)
        if link.is_symlink():
            command += ["--symlink", os.readlink(link), str(link)]
        elif link.exists():
            command += ["--ro-bind", str(link), str(link)]
    command += [
        "--dev", "/dev", "--proc", "/proc", "--bind", str(temp), "/tmp", "--tmpfs", "/var/tmp", "--tmpfs", "/run",
        "--tmpfs", "/mnt", "--dir", str(common.home_directory()),
        "--ro-bind", str(run.node_prefix), str(SANDBOX_NODE),
        "--ro-bind", str(run.tool_path / "sandbox"), str(SANDBOX_TOOLS),
        "--bind", str(run.npm_cache), str(SANDBOX_CACHE),
        "--bind", str(run.snapshot), str(SANDBOX_WORK), "--chdir", str(SANDBOX_WORK),
    ]
    for name, value in env.items():
        command += ["--setenv", name, value]
    return [*command, "--", *argv]


@dataclasses.dataclass(frozen=True)
class Outcome:
    name: str
    problem: str | None
    seconds: float
    log: pathlib.Path
    summary: str | None = None
    reused: str | None = None  # when the pass this stands for was recorded


def read_summary(check: dict, text: str) -> tuple[str | None, str | None]:
    """The check's summary line and what is wrong with it. A check without one is judged by its exit status."""
    pattern = r"gate-tests (?P<json>\{.*\})" if check.get("tests") else check.get("summary")
    if pattern is None:
        return None, None
    matches = [match for line in text.splitlines() if (match := re.fullmatch(pattern, line.strip()))]
    if len(matches) != 1:
        return None, f"printed {len(matches)} summary lines instead of one"
    line = matches[0].group(0)
    fields = matches[0].groupdict()
    if check.get("tests"):
        counts = json.loads(fields["json"])
        if counts["files"] < 1 or counts["passed"] < 1:
            return line, "ran no test"
        if counts["failed"] or counts["problems"]:
            return line, f"{counts['failed']} failed test(s), {counts['problems']} problem(s)"
        return line, None
    if int(fields.get("failed") or 0) != 0:
        return line, f"its summary reports {fields['failed']} failed"
    if "files" in fields and int(fields["files"]) < 1:
        return line, "covered no file"
    return line, None


def stop_group(process: subprocess.Popen) -> None:
    for sent, patience in ((signal.SIGTERM, 10), (signal.SIGKILL, 10)):
        try:
            os.killpg(process.pid, sent)
        except ProcessLookupError:
            return
        try:
            process.wait(patience)
        except subprocess.TimeoutExpired:
            continue


def killed(status: int | None) -> bool:
    """Whether the host ended the check with SIGKILL, as it does when memory runs out."""
    return status in (-signal.SIGKILL, 128 + signal.SIGKILL)


def memory_kills() -> int:
    """How many processes this host has ended for lack of memory since it started."""
    found = re.search(r"^oom_kill (\d+)$", pathlib.Path("/proc/vmstat").read_text(encoding="utf-8"), re.M)
    return int(found.group(1)) if found else 0


def share_of(run: Run, check: dict) -> int:
    return max(1, round(run.workers * check["share"]))


def run_check(run: Run, check: dict, workers: int | None = None) -> Outcome:
    name = check["name"]
    sandboxed = check.get("sandbox", True)
    workers = workers or share_of(run, check)
    # Sandboxed, this directory appears as /tmp, so it can live on disk. Outside the sandbox it must be short, because Unix socket
    # paths hold at most 107 bytes, and under /tmp itself, because the session launcher hides /var from the tool it starts.
    temp = pathlib.Path(tempfile.mkdtemp(prefix="g", dir="/var/tmp" if sandboxed else "/tmp"))
    argv = [part.replace("{workers}", str(workers)) for part in check["run"]]
    env = check_env(run, sandboxed, temp, workers, check.get("env", {}), check.get("system_path", False))
    command = sandbox_command(run, temp, env, argv) if sandboxed else argv
    log = run.logs / f"{name}.log"
    started = time.monotonic()
    kills = memory_kills()
    problem = None
    with open(log, "wb") as out:
        with run.guard:
            if run.stopping.is_set():
                return Outcome(name, "stopped before it started", 0.0, log)
            process = subprocess.Popen(
                command, cwd=run.snapshot, env={} if sandboxed else env, stdin=subprocess.DEVNULL,
                stdout=out, stderr=subprocess.STDOUT, start_new_session=True,
            )
            run.live.add(process)
        try:
            status = process.wait(check["limit_s"])
        except subprocess.TimeoutExpired:
            problem = f"still running after {check['limit_s']} s, so it was stopped as hung"
            status = None
        finally:
            stop_group(process)  # a finished check may have left background processes behind
            with run.guard:
                run.live.discard(process)
    summary, wrong = read_summary(check, log.read_text(encoding="utf-8", errors="replace"))
    if problem is None and status != 0:
        problem = f"exit {status}" + (f"; {wrong}" if wrong else "")
    elif problem is None:
        problem = wrong
    shutil.rmtree(temp, ignore_errors=True)
    if killed(status) or (problem is not None and memory_kills() != kills):
        raise HostFailure(f"{name} was killed by this host, probably for lack of memory. Log: {log}")
    if problem is not None and re.search(r"ENOSPC: no space left on device|No space left on device", log.read_text(encoding="utf-8", errors="replace")):
        raise HostFailure(f"{name} ran out of disk space. Log: {log}")
    return Outcome(name, problem, time.monotonic() - started, log, summary)


@dataclasses.dataclass
class Job:
    """One unit of work with its key and the copy of the files it runs in."""

    unit: reuse.Unit
    key: str
    run: Run
    share: int
    found: dict | None  # the evidence of an earlier pass, when there is one

    def outcome(self, store: reuse.Store) -> Outcome:
        if self.found is not None:
            return Outcome(self.unit.name, None, 0.0, pathlib.Path(self.found["log"]), self.found["summary"], self.found["finished"])
        done = run_check(self.run, {**self.unit.check, "name": self.unit.name}, self.share)
        problem = done.problem or self.miscounted(done)
        if problem is not None and not self.run.stopping.is_set():
            store.failed(self.key, self.unit.name, problem)
        return dataclasses.replace(done, problem=problem)

    def miscounted(self, done: Outcome) -> str | None:
        if self.unit.files is None:
            return None
        ran = json.loads((done.summary or "").removeprefix("gate-tests "))["files"]
        return None if ran == self.unit.files else f"ran {ran} test files, but the plan has {self.unit.files}"


def run_jobs(run: Run, jobs: list[Job], store: reuse.Store) -> list[Outcome]:
    """Run the jobs side by side while the processor budget holds, the earlier ones first."""
    outcomes = []
    waiting, running = list(jobs), {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, len(jobs))) as pool:
        try:
            while waiting or running:
                free = run.workers - sum(job.share for job in running.values())
                for job in list(waiting):
                    if job.share <= free or not running:
                        waiting.remove(job)
                        running[pool.submit(job.outcome, store)] = job
                        free -= job.share
                for done in concurrent.futures.wait(running, return_when=concurrent.futures.FIRST_COMPLETED).done:
                    del running[done]
                    outcome = done.result()
                    outcomes.append(outcome)
                    state = "FAIL" if outcome.problem else "same" if outcome.reused else "ok  "
                    say(f"  {state} {outcome.name} ({outcome.seconds:.0f} s) {outcome.problem or outcome.summary or ''}")
        except BaseException:
            with run.guard:
                run.stopping.set()
                live = list(run.live)
            for process in live:
                stop_group(process)
            raise
    return outcomes


class Views:
    """Copies of the commit that hold only what the units of one workspace may see."""

    def __init__(self, repo: Repo, commit: str, tree: str, run: Run, work: pathlib.Path, checks: dict) -> None:
        self.repo, self.commit, self.run, self.work, self.shared = repo, commit, run, work, checks.get("shared_inputs", [])
        self.entries = reuse.entries_of(repo.git("ls-tree", "-r", "-z", "--full-tree", tree).stdout)
        self.whole = Pristine(repo, commit, self.entries, run.snapshot)
        self.closures = reuse.workspace_closures({
            entry.path.removesuffix("/package.json"): read_json(run.snapshot / entry.path)
            for entry in self.entries if re.fullmatch(r"(?:apps|packages)/[^/]+/package\.json", entry.path)
        }, checks.get("undeclared_workspace_uses", {}))
        self.made: dict[str, tuple[Run, Pristine]] = {}

    def seen_by(self, scope: str) -> list[reuse.Entry]:
        if scope not in self.closures:
            raise RepositoryFailure(f"the test plan names {scope}, which is no workspace")
        return reuse.visible(self.entries, self.closures[scope], self.shared)

    def run_for(self, scope: str) -> Run:
        """The copy for one workspace: its files as a small repository of their own, and the installed packages."""
        if scope not in self.made:
            view = self.work / f"view-{len(self.made)}"
            view.mkdir()
            entries = self.seen_by(scope)
            env = {
                **common.isolated_git_env(), "GIT_AUTHOR_NAME": "gate", "GIT_AUTHOR_EMAIL": "gate@invalid", "GIT_AUTHOR_DATE": "@0 +0000",
                "GIT_COMMITTER_NAME": "gate", "GIT_COMMITTER_EMAIL": "gate@invalid", "GIT_COMMITTER_DATE": "@0 +0000",
            }
            pristine = Pristine(self.repo, self.commit, entries, view)
            pristine.fill()
            common.run_git(view, "init", "--quiet", "--template=", "--initial-branch=main", env=env)
            common.run_git(view, "add", "--all", "--force", env=env)
            common.run_git(view, "commit", "--quiet", "--no-verify", "-m", f"What {scope} may see", env=env)
            common.run_git(view, "checkout", "--quiet", "--detach", env=env)
            pristine.head = common.run_git(view, "rev-parse", "HEAD", env=env).stdout.decode().strip()
            packages = subprocess.run(["/usr/bin/cp", "-a", "--reflink=auto", str(self.run.snapshot / "node_modules"), str(view)], check=False)
            if packages.returncode != 0:
                raise HostFailure(f"could not copy the installed packages for {scope}")
            self.made[scope] = dataclasses.replace(self.run, snapshot=view), pristine
        return self.made[scope][0]

    def changes(self) -> list[str]:
        found = self.whole.changes()
        for scope, (_, pristine) in self.made.items():
            found += [f"{change} (in the copy for {scope})" for change in pristine.changes()]
        return found


def validate_checks(manifest: dict) -> None:
    """Refuse a check list that is malformed, or whose exceptions carry no reason."""
    checks = [check for phase in manifest.get("phases") or [] for check in phase]
    names = [check.get("name") for check in checks]
    if not names or len(set(names)) != len(names):
        raise RepositoryFailure("checks.json: needs at least one check, each with its own name")
    for check in checks:
        name, command, share, limit = (check.get(field) for field in ("name", "run", "share", "limit_s"))
        if not isinstance(name, str) or not re.fullmatch(r"[a-z][a-z0-9-]*", name):
            raise RepositoryFailure(f"checks.json: {name!r} is not a check name")
        if not isinstance(command, list) or not command or not all(isinstance(part, str) for part in command):
            raise RepositoryFailure(f"checks.json: {name} has no command")
        if not isinstance(share, (int, float)) or not 0 < share <= 1 or not isinstance(limit, int) or limit < 1:
            raise RepositoryFailure(f"checks.json: {name} needs a share of the processors and a time limit")
        if check.get("by_workspace") and check.get("makes_files"):
            raise RepositoryFailure(f"checks.json: {name} makes files for later checks, so it cannot run in copies")
        if check.get("by_workspace") and not check.get("tests"):
            raise RepositoryFailure(f"checks.json: {name} is split by workspace, but only tests can be")
        if check.get("system_path") and (check.get("sandbox", True) or check.get("by_workspace")):
            raise RepositoryFailure(f"checks.json: {name} may search /usr/bin only outside the sandbox and for the whole tree")
        if check.get("sandbox", True) is False and not check.get("reason"):
            raise RepositoryFailure(f"checks.json: {name} leaves the sandbox without a reason")
        if not check.get("tests") and not check.get("summary"):
            raise RepositoryFailure(f"checks.json: {name} has no summary line, so a check that did nothing would pass")
    for skip in manifest.get("allowed_skips") or []:
        if not skip.get("test") or not skip.get("reason"):
            raise RepositoryFailure("checks.json: an allowed skip needs a test and a reason")


def load_checks() -> dict:
    manifest = read_json(HERE / "checks.json")
    try:
        validate_checks(manifest)
    except (AttributeError, TypeError) as error:
        raise RepositoryFailure(f"checks.json is malformed: {error}") from error
    return manifest


# ------------------------------------------------------------------ the gate


def processor_budget() -> int:
    """Half of this host's processors, because other gates and agents run beside this one."""
    return max(2, (os.cpu_count() or 2) // 2)


def install_dependencies(run: Run, user_cache: pathlib.Path) -> None:
    lock = read_lockfile(run.snapshot)
    staged, absent = stage_npm_cache(lock, user_cache, run.npm_cache / "_cacache")
    say(f"dependencies: {staged} archives verified, {len(absent)} not in the local cache")
    install = run_check(run, {"name": "install", "run": ["npm", "ci"], "share": 0.5, "limit_s": 900})
    if install.problem is not None:
        if re.search(r"npm error code (EUSAGE|ELOCKVERIFY|ERESOLVE)", install.log.read_text(encoding="utf-8", errors="replace")):
            raise RepositoryFailure(f"npm refused the lockfile.\n{tail(install.log)}")
        raise HostFailure(f"offline `npm ci` failed ({install.problem}). If the lockfile changed, run `npm ci` once online.\n{tail(install.log)}")
    verify = run_check(run, {
        "name": "verify-install", "share": 0.1, "limit_s": 120,
        "run": ["node", "scripts/agentic_ci/verify_install.mjs", f"{SANDBOX_NODE}/lib/node_modules/npm"],
        "summary": r"install: \d+ locked, \d+ installed, \d+ not for this platform, (?P<failed>\d+) failed",
    })
    if verify.problem is not None:
        raise HostFailure(f"the offline install is incomplete; run `npm ci` once online.\n{tail(verify.log)}")
    say(f"  {verify.summary}")


def test_plan(run: Run, checks: dict) -> dict[str, dict[str, int]]:
    """How many test files each split check has per workspace, counted in the full tree."""
    if not any(check.get("by_workspace") for phase in checks["phases"] for check in phase):
        return {}
    done = run_check(run, {
        "name": "test-plan", "share": 0.1, "limit_s": 120, "run": ["node", "scripts/agentic_ci/run_tests.mjs", "plan"], "summary": r"test-plan \{.*\}",
    })
    if done.problem is not None:
        raise RepositoryFailure(f"the tests could not be planned: {done.problem}\n{tail(done.log)}")
    return json.loads((done.summary or "").removeprefix("test-plan "))


def tail(log: pathlib.Path, lines: int = 40) -> str:
    text = log.read_text(encoding="utf-8", errors="replace").splitlines()
    shown = [line for line in text if re.match(r"\s*(FAIL\b(?!-)|\w*Error\b)", line)][:20]
    return "\n".join([*shown, "...", *text[-lines:]] if len(text) > lines else text)


def pass_context(repo: Repo, commit: str, tools: dict[str, Tool], tags: dict[str, str]) -> dict[str, object]:
    """What a pass depends on besides the tree.

    Checks read history as well as files, so a pass holds only for the same parents, message and
    tags. A branch of one commit on top of main keeps its pass when it lands; a squash of several
    commits is judged again.
    """
    return {
        "history": common.digest_of(repo.git("log", "-1", "--format=%P%n%B", commit).stdout.decode("utf-8", "replace")),
        "tags": common.digest_of(tags),
        "tools": {name: [tool.version, tool.digest] for name, tool in tools.items()},
    }


def work_root() -> pathlib.Path:
    root = common.home_directory() / ".cache/syzygy-gate"
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    return root


@contextlib.contextmanager
def work_directory(prefix: str) -> Iterator[pathlib.Path]:
    """A directory of this run's own. It also removes those whose run was killed before it could clean up.

    A run holds a lock on its directory's ``owner`` file for as long as it lives, so a free lock means a dead owner.
    """
    root = work_root()
    with open(root / "lock", "a", encoding="utf-8") as gatekeeper:
        fcntl.flock(gatekeeper, fcntl.LOCK_EX)
        for owner in root.glob("*-*/owner"):
            with contextlib.suppress(OSError), open(owner, "a", encoding="utf-8") as handle:
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
                shutil.rmtree(owner.parent, ignore_errors=True)
        work = pathlib.Path(tempfile.mkdtemp(prefix=prefix, dir=root))
        mine = open(work / "owner", "a", encoding="utf-8")
        fcntl.flock(mine, fcntl.LOCK_EX)
    try:
        yield work
    finally:
        shutil.rmtree(work, ignore_errors=True)
        mine.close()


def record_failure(repo: Repo, tree: str, commit: str, names: list[str], tools: object) -> None:
    """Remember a failure until the tree changes, and withdraw any pass."""
    common.marker_path(repo, tree).unlink(missing_ok=True)
    common.write_atomically(common.failure_path(repo, tree), json.dumps({"tree": tree, "commit": commit, "failed": names, "tools": tools, "finished": now()}) + "\n")


def earlier_failure(repo: Repo, tree: str, tools: object) -> str | None:
    """What failed before on this very tree with these very tools, if anything did."""
    try:
        record = json.loads(common.failure_path(repo, tree).read_text(encoding="utf-8"))
        return ", ".join(record["failed"]) if record["tools"] == tools else None
    except FileNotFoundError:
        return None
    except (OSError, ValueError, KeyError, TypeError):
        return "an unreadable record"


def now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def judge(repo: Repo, commit: str, may_reuse: bool, tags: dict[str, str]) -> int:
    started = time.monotonic()
    tree = repo.tree(commit)
    refuse_submodules(repo, commit)
    checks = load_checks()
    tools = resolve_tools(read_json(HERE / "host-tools.json"))
    context = pass_context(repo, commit, tools, tags)
    store = reuse.Store(repo.store / "test-reuse", may_reuse)
    marker = common.read_marker(repo, tree)
    if may_reuse and marker is not None and marker.get("context") == context and store.none_failed(marker.get("keys")):
        say(f"GATE PASS {commit[:12]} tree {tree[:12]} (this tree already passed at {marker['finished']})")
        return EXIT_PASS

    say(f"gate: judging {commit[:12]}, tree {tree[:12]}")
    root = work_root()
    if shutil.disk_usage(root).free < FREE_DISK_BYTES:
        raise HostFailure(f"less than {FREE_DISK_BYTES // 1024**3} GiB free under {root}")
    if shutil.disk_usage("/tmp").free < FREE_TMP_BYTES:
        raise HostFailure(f"less than {FREE_TMP_BYTES // 1024**2} MiB free under /tmp, where the browser tests keep their files")
    logs = repo.store / "logs" / f"{time.strftime('%Y%m%dT%H%M%SZ', time.gmtime())}-{commit[:12]}-{os.getpid()}"
    logs.mkdir(parents=True)
    with work_directory("run-") as work:
        run = Run(work / "snapshot", work / "npm-cache", work / "home", logs, tools, work / "tools", processor_budget())
        run.npm_cache.mkdir()
        run.home.mkdir()
        make_tool_path(tools, run.tool_path)
        make_snapshot(repo, commit, run.snapshot, tags)
        views = Views(repo, commit, tree, run, work, checks)
        install_dependencies(run, common.home_directory() / ".npm/_cacache")
        plan = test_plan(run, checks)
        store.prune()
        ran: list[Outcome] = []
        keys: list[str] = []
        for number, phase in enumerate(checks["phases"], 1):
            say(f"phase {number} of {len(checks['phases'])}: {', '.join(check['name'] for check in phase)}")
            jobs = []
            for unit in (unit for check in phase for unit in reuse.split(check, plan)):
                files = {"tree": tree, "context": context} if unit.scope is None else [dataclasses.astuple(entry) for entry in views.seen_by(unit.scope)]
                key = reuse.key_of(unit, files, context["tools"])
                # The files a check makes for later ones exist only in this run's snapshot, so an earlier pass is no use.
                found = None if unit.check.get("makes_files") else store.evidence(key)
                own_run = run if unit.scope is None or found else views.run_for(unit.scope)
                jobs.append(Job(unit, key, own_run, min(share_of(run, unit.check), unit.files or run.workers), found))
            keys += [job.key for job in jobs]
            outcomes = run_jobs(run, jobs, store)
            ran += outcomes
            changed = views.changes()
            if not changed:
                by_name = {job.unit.name: job.key for job in jobs}
                for number_, outcome in enumerate(outcomes):
                    if outcome.problem is None and outcome.reused is None:
                        before = store.passed(by_name[outcome.name], outcome.name, {"summary": outcome.summary, "log": str(outcome.log)})
                        if before is not None:
                            flaky = f"FLAKY: it passed now, but with these very inputs it failed before ({before}). Fix what makes it depend on luck (CC-LAND-6). The record is {store.directory}/{by_name[outcome.name]}.fail"
                            outcomes[number_] = dataclasses.replace(outcome, problem=flaky)
            failed = [outcome for outcome in outcomes if outcome.problem is not None]
            for outcome in failed:
                say(f"\n--- {outcome.name}: {outcome.problem}\n{tail(outcome.log)}")
            if changed:
                say("\n--- the checks changed the files they judge:\n  " + "\n  ".join(changed[:20]))
            if failed or changed:
                names = [outcome.name for outcome in failed] + (["changed files"] if changed else [])
                record_failure(repo, tree, commit, names, context["tools"])
                say(f"\nGATE FAIL {commit[:12]}: {', '.join(names)}. Logs: {logs}")
                return EXIT_REPOSITORY
        before = earlier_failure(repo, tree, context["tools"])
        if before is not None:
            common.marker_path(repo, tree).unlink(missing_ok=True)
            say(f"\nFLAKY {commit[:12]}: this tree passed now but failed before ({before}). Fix what makes it depend on luck (CC-LAND-6).")
            say(f"The record is {common.failure_path(repo, tree)}. Logs: {logs}")
            return EXIT_REPOSITORY
        seconds = time.monotonic() - started
        common.write_atomically(common.marker_path(repo, tree), json.dumps({
            "verdict": "pass", "tree": tree, "commit": commit, "context": context, "keys": keys,
            "finished": now(), "seconds": round(seconds),
            "checks": {outcome.name: {"seconds": round(outcome.seconds), "summary": outcome.summary} for outcome in ran},
        }, indent=1) + "\n")
        if seconds > TIME_BUDGET_S * 0.8:
            say(f"note: {seconds:.0f} s against an advisory budget of {TIME_BUDGET_S} s")
        say(f"GATE PASS {commit[:12]} tree {tree[:12]} in {seconds:.0f} s")
        return EXIT_PASS


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="gate", description="Judge one commit.")
    parser.add_argument("--no-reuse", action="store_true", help="run everything, even if this tree already passed")
    parser.add_argument("--extracted", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--tags", type=pathlib.Path, help=argparse.SUPPRESS)
    parser.add_argument("commit", nargs="?", default="HEAD")
    args = parser.parse_args(argv)
    signal.signal(signal.SIGTERM, lambda *_: signal.raise_signal(signal.SIGINT))
    repo = Repo(pathlib.Path.cwd())
    # `land` names the published tags and judges a commit it built itself, so the worktree does not matter to it.
    if args.tags is None:
        repo.require_clean()
    tags = common.local_tags(repo) if args.tags is None else json.loads(args.tags.read_text(encoding="utf-8"))
    commit = repo.commit(args.commit)
    if args.extracted:
        return judge(repo, commit, not args.no_reuse, tags)
    # Judge with the commit's own gate, whatever this worktree has checked out.
    with tempfile.TemporaryDirectory(prefix="gate-code-") as directory:
        package = common.extract_package(repo, commit, pathlib.Path(directory))
        chosen = pathlib.Path(directory, "tags.json")
        chosen.write_text(json.dumps(tags), encoding="utf-8")
        command = [
            sys.executable, "-I", "-B", str(package / "gate.py"), "--extracted", "--tags", str(chosen),
            *(["--no-reuse"] if args.no_reuse else []), commit,
        ]
        child = subprocess.Popen(command, cwd=repo.root, env=common.caller_git_env())
        while True:
            try:
                status = child.wait()
                break
            except KeyboardInterrupt:  # the child shares the terminal's group; let it clean up
                child.send_signal(signal.SIGINT)
    return status if status in (EXIT_PASS, EXIT_REPOSITORY, EXIT_HOST, 130) else EXIT_HOST


if __name__ == "__main__":
    common.exit_with(main)
