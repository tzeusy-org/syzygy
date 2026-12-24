"""Judge one commit: ``python3 scripts/agentic_ci/gate.py [--no-reuse] [COMMIT]`` (CC-LAND-2, CC-LAND-3).

The gate takes its own code and its list of checks from the judged commit, builds a
snapshot of that commit from git objects, installs the locked dependencies offline, and
runs the checks of ``checks.json`` phase by phase. Only a full pass writes the marker
that ``land`` requires.

Exit 0: the commit passed. Exit 1: the commit failed. Exit 2: this host could not judge it.
"""

from __future__ import annotations

import argparse
import base64
import concurrent.futures
import dataclasses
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

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import common  # noqa: E402
from common import (  # noqa: E402
    EXIT_HOST, EXIT_PASS, EXIT_REPOSITORY, HostFailure, Repo, RepositoryFailure, say,
)

HERE = pathlib.Path(__file__).resolve().parent
FREE_DISK_BYTES = 3 * 1024**3
TIME_BUDGET_S = 60  # advisory only: a slower full run warns, and never fails


# ------------------------------------------------------------------ host programs


@dataclasses.dataclass(frozen=True)
class Tool:
    path: pathlib.Path
    version: str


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
                tools[name] = Tool(path.resolve() if name == "node" else path, version)
                break
            seen.append(f"{path}: {version or f'exit {probe.returncode}'}")
        else:
            problems.append(f"{name}: need {wanted['version']!r}; found {'; '.join(seen) or 'nothing'}")
    if problems:
        raise HostFailure("this host lacks pinned programs:\n  " + "\n  ".join(problems))
    return tools


# ------------------------------------------------------------------ the snapshot


def refuse_submodules(repo: Repo, commit: str) -> None:
    listing = repo.git("ls-tree", "-r", "-z", "--full-tree", commit).stdout
    found = [entry.split(b"\t", 1)[1].decode() for entry in listing.split(b"\0") if entry.startswith(b"160000 ")]
    if found:
        raise RepositoryFailure(f"the tree holds submodules, which the gate cannot judge: {', '.join(found)}")


def make_snapshot(repo: Repo, commit: str, target: pathlib.Path) -> None:
    """Check the commit out into a new repository that shares no configuration with the clone.

    The checks read history and tags, so this is a repository rather than a bare export.
    Its objects are hard links, which git never rewrites in place. It keeps the tags and
    drops every other ref, so no local branch can change a verdict.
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
    refs = git("for-each-ref", "--format=%(refname)").stdout.decode().split()
    doomed = "".join(f"delete {ref}\n" for ref in refs if not ref.startswith("refs/tags/"))
    git("update-ref", "--stdin", stdin=doomed.encode())
    if git("rev-parse", "HEAD").stdout.decode().strip() != commit or git("status", "--porcelain").stdout:
        raise HostFailure("the snapshot does not hold exactly the judged commit")


# ------------------------------------------------------------------ dependencies


def locked_archives(lock: dict) -> dict[str, tuple[str, str]]:
    """Each external package's archive: lockfile path to (address, integrity)."""
    archives = {}
    for path, entry in lock["packages"].items():
        if entry.get("link") or not path.startswith("node_modules/"):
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
    workers: int
    live: set[subprocess.Popen] = dataclasses.field(default_factory=set)
    guard: threading.Lock = dataclasses.field(default_factory=threading.Lock)
    stopping: bool = False

    @property
    def node_prefix(self) -> pathlib.Path:
        return self.tools["node"].path.parent.parent

    @property
    def npm_directory(self) -> pathlib.Path:
        return self.node_prefix / "lib/node_modules/npm"


SANDBOX_NODE = pathlib.PurePosixPath("/mnt/node")
SANDBOX_WORK = pathlib.PurePosixPath("/mnt/work")
SANDBOX_CACHE = pathlib.PurePosixPath("/mnt/npm-cache")


def check_env(run: Run, sandboxed: bool, temp: pathlib.Path, workers: int, extra: dict[str, str]) -> dict[str, str]:
    """The whole environment of a check. Nothing of the caller's environment reaches it."""
    node = SANDBOX_NODE if sandboxed else run.node_prefix
    return {
        "PATH": f"{node}/bin:/usr/bin:/bin",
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


def run_check(run: Run, check: dict) -> Outcome:
    name = check["name"]
    sandboxed = check.get("sandbox", True)
    workers = max(1, round(run.workers * check["share"]))
    # Sandboxed, this directory appears as /tmp, so it can live on disk. Outside the sandbox it must be short, because Unix socket
    # paths hold at most 107 bytes, and under /tmp itself, because the session launcher hides /var from the tool it starts.
    temp = pathlib.Path(tempfile.mkdtemp(prefix="g", dir="/var/tmp" if sandboxed else "/tmp"))
    argv = [part.replace("{workers}", str(workers)) for part in check["run"]]
    env = check_env(run, sandboxed, temp, workers, check.get("env", {}))
    command = sandbox_command(run, temp, env, argv) if sandboxed else argv
    log = run.logs / f"{name}.log"
    started = time.monotonic()
    problem = None
    with open(log, "wb") as out:
        with run.guard:
            if run.stopping:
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
    return Outcome(name, problem, time.monotonic() - started, log, summary)


def run_phase(run: Run, checks: list[dict]) -> list[Outcome]:
    outcomes = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(checks)) as pool:
        waiting = [pool.submit(run_check, run, check) for check in checks]
        try:
            for done in concurrent.futures.as_completed(waiting):
                outcome = done.result()
                outcomes.append(outcome)
                state = "ok  " if outcome.problem is None else "FAIL"
                detail = outcome.problem or outcome.summary or ""
                say(f"  {state} {outcome.name} ({outcome.seconds:.0f} s) {detail}")
        except BaseException:
            with run.guard:
                run.stopping = True
                live = list(run.live)
            for process in live:
                stop_group(process)
            raise
    return outcomes


def validate_checks(manifest: dict) -> None:
    """Refuse a check list whose exceptions carry no reason, or that names a check twice."""
    names = [check["name"] for phase in manifest["phases"] for check in phase]
    if len(set(names)) != len(names) or not names:
        raise RepositoryFailure("checks.json: needs at least one check, each with its own name")
    for phase in manifest["phases"]:
        for check in phase:
            if check.get("sandbox", True) is False and not check.get("reason"):
                raise RepositoryFailure(f"checks.json: {check['name']} leaves the sandbox without a reason")
    for skip in manifest["allowed_skips"]:
        if not skip.get("test") or not skip.get("reason"):
            raise RepositoryFailure("checks.json: an allowed skip needs a test and a reason")


# ------------------------------------------------------------------ the gate


def processor_budget() -> int:
    """Half of this host's processors, because other gates and agents run beside this one."""
    return max(2, (os.cpu_count() or 2) // 2)


def install_dependencies(run: Run, user_cache: pathlib.Path) -> None:
    lock = json.loads((run.snapshot / "package-lock.json").read_text(encoding="utf-8"))
    staged, absent = stage_npm_cache(lock, user_cache, run.npm_cache / "_cacache")
    say(f"dependencies: {staged} archives verified, {len(absent)} not in the local cache")
    install = run_check(run, {"name": "install", "run": ["npm", "ci"], "share": 0.5, "limit_s": 900})
    if install.problem is not None:
        raise HostFailure(f"offline `npm ci` failed ({install.problem}). If the lockfile changed, run `npm ci` once online.\n{tail(install.log)}")
    verify = run_check(run, {
        "name": "verify-install", "share": 0.1, "limit_s": 120,
        "run": ["node", "scripts/agentic_ci/verify_install.mjs", f"{SANDBOX_NODE}/lib/node_modules/npm"],
        "summary": r"install: \d+ locked, \d+ installed, \d+ not for this platform, (?P<failed>\d+) failed",
    })
    if verify.problem is not None:
        raise HostFailure(f"the offline install is incomplete; run `npm ci` once online.\n{tail(verify.log)}")
    say(f"  {verify.summary}")


def tail(log: pathlib.Path, lines: int = 40) -> str:
    text = log.read_text(encoding="utf-8", errors="replace").splitlines()
    shown = [line for line in text if re.match(r"\s*(FAIL\b(?!-)|\w*Error\b)", line)][:20]
    return "\n".join([*shown, "...", *text[-lines:]] if len(text) > lines else text)


def pass_context(repo: Repo, commit: str, tools: dict[str, Tool]) -> dict[str, object]:
    """What a pass depends on besides the tree.

    Checks read history as well as files, so a pass holds only for the same parents, message and
    tags. A branch of one commit on top of main keeps its pass when it lands; a squash of several
    commits is judged again.
    """
    return {
        "history": common.digest_of(repo.git("log", "-1", "--format=%P%n%B", commit).stdout.decode("utf-8", "replace")),
        "tags": common.tags_digest(repo),
        "tools": {name: tool.version for name, tool in tools.items()},
    }


def judge(repo: Repo, commit: str, reuse: bool) -> int:
    started = time.monotonic()
    tree = repo.tree(commit)
    refuse_submodules(repo, commit)
    checks = json.loads((HERE / "checks.json").read_text(encoding="utf-8"))
    validate_checks(checks)
    tools = resolve_tools(json.loads((HERE / "host-tools.json").read_text(encoding="utf-8")))
    context = pass_context(repo, commit, tools)
    marker = common.read_marker(repo, tree)
    if reuse and marker is not None and marker.get("context") == context:
        say(f"GATE PASS {commit[:12]} tree {tree[:12]} (this tree already passed at {marker['finished']})")
        return EXIT_PASS

    say(f"gate: judging {commit[:12]}, tree {tree[:12]}")
    root = common.home_directory() / ".cache/syzygy-gate"
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    if shutil.disk_usage(root).free < FREE_DISK_BYTES:
        raise HostFailure(f"less than {FREE_DISK_BYTES // 1024**3} GiB free under {root}")
    logs = repo.store / "logs" / f"{time.strftime('%Y%m%dT%H%M%SZ', time.gmtime())}-{commit[:12]}-{os.getpid()}"
    logs.mkdir(parents=True)
    work = pathlib.Path(tempfile.mkdtemp(prefix="run-", dir=root))
    try:
        run = Run(work / "snapshot", work / "npm-cache", work / "home", logs, tools, processor_budget())
        run.npm_cache.mkdir()
        run.home.mkdir()
        make_snapshot(repo, commit, run.snapshot)
        install_dependencies(run, common.home_directory() / ".npm/_cacache")
        ran = []
        for number, phase in enumerate(checks["phases"], 1):
            say(f"phase {number} of {len(checks['phases'])}: {', '.join(check['name'] for check in phase)}")
            outcomes = run_phase(run, phase)
            ran += outcomes
            failed = [outcome for outcome in outcomes if outcome.problem is not None]
            if failed:
                common.marker_path(repo, tree).unlink(missing_ok=True)
                for outcome in failed:
                    say(f"\n--- {outcome.name}: {outcome.problem}\n{tail(outcome.log)}")
                say(f"\nGATE FAIL {commit[:12]}: {', '.join(outcome.name for outcome in failed)}. Logs: {logs}")
                return EXIT_REPOSITORY
        seconds = time.monotonic() - started
        common.write_atomically(common.marker_path(repo, tree), json.dumps({
            "verdict": "pass", "tree": tree, "commit": commit, "context": context,
            "finished": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "seconds": round(seconds),
            "checks": {outcome.name: {"seconds": round(outcome.seconds), "summary": outcome.summary} for outcome in ran},
        }, indent=1) + "\n")
        if seconds > TIME_BUDGET_S * 0.8:
            say(f"note: {seconds:.0f} s against an advisory budget of {TIME_BUDGET_S} s")
        say(f"GATE PASS {commit[:12]} tree {tree[:12]} in {seconds:.0f} s")
        return EXIT_PASS
    finally:
        shutil.rmtree(work, ignore_errors=True)


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="gate", description="Judge one commit.")
    parser.add_argument("--no-reuse", action="store_true", help="run everything, even if this tree already passed")
    parser.add_argument("--extracted", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("commit", nargs="?", default="HEAD")
    args = parser.parse_args(argv)
    signal.signal(signal.SIGTERM, lambda *_: signal.raise_signal(signal.SIGINT))
    repo = Repo(pathlib.Path.cwd())
    repo.require_clean()
    commit = repo.commit(args.commit)
    if args.extracted:
        return judge(repo, commit, reuse=not args.no_reuse)
    # Judge with the commit's own gate, whatever this worktree has checked out.
    with tempfile.TemporaryDirectory(prefix="gate-code-") as directory:
        package = common.extract_package(repo, commit, pathlib.Path(directory))
        command = [sys.executable, "-B", str(package / "gate.py"), "--extracted", *(["--no-reuse"] if args.no_reuse else []), commit]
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
