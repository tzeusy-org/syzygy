"""Observe one synthetic browser worker; recover only its verified descendants."""
import ctypes
import json
import os
from pathlib import Path
import select
import signal
import subprocess
import sys
import time
import runpy
from contextlib import contextmanager, nullcontext
from types import SimpleNamespace
from unittest.mock import patch

assert ctypes.CDLL(None, use_errno=True).prctl(36, 1, 0, 0, 0) == 0
ROOT = os.getpid()
UID = os.getuid()
NAMESPACE = os.readlink('/proc/self/ns/pid')


def identity(pid, *, with_namespace=True):
    p = Path('/proc', str(pid))
    try:
        text = (p / 'stat').read_text()
        f = text[text.rfind(')') + 2:].split()
        # os.stat, not Path.stat: before 3.11 Path.stat binds its own accessor
        # and a patch of os.stat never reaches it (syzygy-kum6).
        owner = os.stat(p).st_uid
        return {'pid': pid, 'start': f[19], 'ppid': int(f[1]), 'pgid': int(f[2]),
                'sid': int(f[3]), 'state': f[0], 'uid': owner,
                'namespace': os.readlink(p / 'ns/pid') if with_namespace and owner == UID else None}
    except (FileNotFoundError, ProcessLookupError):
        return None


@contextmanager
def guardian_stat(data=None, error=None):
    # The guardian reads stat bodies with raw os.open/os.read calls. Serve
    # one synthetic body, or a read-time error, for the unreal PID only, and
    # require the descriptor to be closed.
    real_open = os.open
    chunks = [] if data is None else [data[i:i + 4096] for i in range(0, len(data), 4096)]
    def opened(path, flags, *args, **kwargs):
        return 4242 if path == '/proc/999999999/stat' else real_open(path, flags, *args, **kwargs)
    def read(fd, _size):
        assert fd == 4242, 'guardian read an unexpected descriptor'
        if error is not None:
            raise error
        return chunks.pop(0) if chunks else b''
    with patch('os.open', side_effect=opened), patch('os.read', side_effect=read), \
            patch('os.close') as closed:
        yield
    closes = [call.args for call in closed.call_args_list]
    assert closes, 'guardian left a stat descriptor open'
    assert closes == [(4242,)] * len(closes), 'guardian closed an unexpected descriptor'


def family():
    rows = [identity(int(p.name), with_namespace=False) for p in Path('/proc').iterdir() if p.name.isdigit()]
    found = {ROOT: identity(ROOT, with_namespace=False)}
    while True:
        added = {r['pid']: r for r in rows if r and r['ppid'] in found and r['pid'] not in found}
        if not added:
            verified = []
            for pid, row in found.items():
                if pid in (ROOT, decoy.pid):
                    continue
                current = identity(pid)
                if current is not None:
                    assert current['start'] == row['start'], 'owned identity changed during scan'
                    verified.append(current)
            return verified
        found.update(added)


def remaining():
    # The scenario's one hang limit. Every wait below ends on its own event.
    return max(0, HANG_DEADLINE - time.monotonic())


def network_helpers(rows):
    helpers = []
    for row in rows:
        # The ancestry family() established is the authority to inspect argv.
        try:
            argv = Path('/proc', str(row['pid']), 'cmdline').read_bytes()
        except (FileNotFoundError, ProcessLookupError):
            continue
        if b'--utility-sub-type=network.mojom.NetworkService' in argv:
            helpers.append(row)
    return helpers


def pin(row):
    # A pidfd taken while the process lives reports that process's exit only.
    fd = os.pidfd_open(row['pid'])
    current = identity(row['pid'])
    assert current and current['start'] == row['start'], 'pinned identity changed'
    return fd


def await_exits(fds):
    poller = select.poll()
    for fd in fds:
        poller.register(fd, select.POLLIN)
    pending = len(fds)
    while pending:
        ready = poller.poll(remaining() * 1000)
        if not ready:
            return  # the hang limit; the missing exit fails the report's checks
        for fd, _event in ready:
            poller.unregister(fd)
            pending -= 1


def send(row, sig):
    fd = os.pidfd_open(row['pid'])
    try:
        current = identity(row['pid'])
        assert current and all(current[k] == row[k] for k in ('pid', 'start', 'uid', 'namespace'))
        assert current['uid'] == UID and current['namespace'] == NAMESPACE
        assert current['pid'] in {r['pid'] for r in family()}
        signal.pidfd_send_signal(fd, sig)
    finally:
        os.close(fd)


def reap(worker):
    result = []
    while True:
        try:
            pid, status = os.waitpid(-1, os.WNOHANG)
        except ChildProcessError:
            return result
        if pid == 0:
            return result
        result.append({'pid': pid, 'status': status})
        if pid == worker.pid:
            worker.returncode = os.waitstatus_to_exitcode(status)


def census():
    rows = family()
    # Method B derives the family independently from ps parent fields,
    # never from method A's PID set. Retain only owned-family rows plus the
    # broad metadata denominator; no argv/environment is read.
    observer = subprocess.Popen(['ps', '-eo', 'pid=,ppid=,pgid=,sid=,stat='], stdout=subprocess.PIPE, text=True)
    lines = observer.communicate()[0].splitlines()
    assert observer.returncode == 0
    table = [line.split() for line in lines]
    ids = {ROOT}
    while True:
        added = {int(r[0]) for r in table if int(r[1]) in ids} - ids
        if not added:
            break
        ids.update(added)
    ids -= {ROOT, decoy.pid, observer.pid}
    return {'procFamilyDenominator': len(rows), 'proc': rows, 'psVisibleDenominator': len(lines),
            'psFamily': [line.strip() for line in lines if int(line.split()[0]) in ids]}


mode, worker_path, node, guardian_path, denied_sibling_pid, hang_limit = sys.argv[1:]
HANG_DEADLINE = time.monotonic() + float(hang_limit)
assert mode in ('SIGTERM', 'SIGKILL', 'startup')
# Exercise unsafe identity inputs at the guardian's syscall boundary. No
# real process is signalled by these controls; the real lifetime case below
# supplies the independent process/census evidence.
guardian = runpy.run_path(guardian_path)
with patch.object(Path, 'read_text', side_effect=ProcessLookupError('process exited during read')), \
        patch('os.open', side_effect=ProcessLookupError('process exited during open')):
    assert identity(999999999) is None
    assert guardian['identity'](999999999) is None
with guardian_stat(error=ProcessLookupError('process exited during read')):
    assert guardian['identity'](999999999) is None, 'kept a process that exited during read'
foreign_fields = ['S', '123'] + ['0'] * 17 + ['foreign-start']
with patch.object(Path, 'read_text', return_value='999999999 (foreign) ' + ' '.join(foreign_fields)), \
        guardian_stat(('999999999 (foreign) ' + ' '.join(foreign_fields)).encode()), \
        patch('os.stat', return_value=SimpleNamespace(st_uid=UID + 1)), \
        patch('os.readlink', side_effect=AssertionError('foreign UID namespace was inspected')):
    assert guardian['identity'](999999999)[4:] == (UID + 1, None)
    assert identity(999999999)['namespace'] is None
# Fields after the start identity are unused; retained tokens and malformed
# prefix refusals must be independent of the unconsumed stat/prose tail.
for suffix in ('', ' extra ignored fields', '\tunused\ntrailing prose', '\u00a0unused'):
    for whitespace in (' ', '\t', '\u00a0'):
        text = '999999999 (synthetic ) name) ' + whitespace.join(foreign_fields) + suffix
        with guardian_stat(text.encode()), \
                patch('os.stat', return_value=SimpleNamespace(st_uid=UID + 1)):
            assert guardian['identity'](999999999) == (999999999, 'foreign-start', 123, 'S', UID + 1, None)
# A stat body longer than one read is read whole, and a body the text codec
# cannot decode still refuses rather than being skipped or repaired.
long_text = '999999999 (' + 'n' * 5000 + ') ' + ' '.join(foreign_fields)
with guardian_stat(long_text.encode()), patch('os.stat', return_value=SimpleNamespace(st_uid=UID + 1)):
    assert guardian['identity'](999999999)[:3] == (999999999, 'foreign-start', 123), 'truncated stat'
with guardian_stat(b'999999999 (\xff) ' + ' '.join(foreign_fields).encode()), \
        patch('os.stat', return_value=SimpleNamespace(st_uid=UID + 1)):
    try:
        guardian['identity'](999999999)
    except UnicodeDecodeError:
        pass
    else:
        raise AssertionError('accepted an undecodable stat body')
# A scan row whose process is gone by its owner lookup is dropped, so its
# parent edge cannot pull children read earlier in the same scan into the family.
with guardian_stat(long_text.encode()), patch('os.stat', side_effect=FileNotFoundError(2, 'gone')):
    assert guardian['identity'](999999999, with_namespace=False) is None, 'kept a row that vanished after its read'
stop = guardian['stop']
ports = stop.__globals__
row = (999999999, 'original-start', ROOT, 'S', UID, NAMESPACE)
refusals = []
for label, current, members in [
    ('start-reused', (row[0], 'reused-start', *row[2:]), {row[0]: row}),
    ('other-uid', (*row[:4], UID + 1, NAMESPACE), {row[0]: row}),
    ('other-namespace', (*row[:5], 'pid:[other]'), {row[0]: row}),
    ('outside-family', (*row[:2], 123, *row[3:]), {}),
    ('owned-sibling-unreadable', row, PermissionError('owned sibling namespace denied')),
    ('owned-sibling-reused', row, RuntimeError('private Chrome descendant identity changed during scan')),
]:
    def checked_family():
        if isinstance(members, Exception):
            raise members
        return members
    with patch.dict(ports, {'identity': lambda _pid: current, 'descendants': checked_family}), \
            patch('os.pidfd_open', return_value=12345), patch('os.close'), \
            patch('signal.pidfd_send_signal', side_effect=AssertionError('unsafe identity was signalled')), \
            patch('os.kill', side_effect=AssertionError('PID-addressed signal bypassed stable handle')):
        try:
            stop(row, signal.SIGKILL)
        except (RuntimeError, PermissionError):
            refusals.append(label)
        else:
            raise AssertionError(f'{label} did not refuse signalling')
with patch.dict(ports, {'identity': lambda _pid: row, 'descendants': lambda: {row[0]: row}}), \
        patch('os.pidfd_open', return_value=12345), patch('os.close'), \
        patch('signal.pidfd_send_signal') as sent, \
        patch('os.kill', side_effect=AssertionError('PID-addressed signal bypassed stable handle')):
    stop(row, signal.SIGKILL)
    sent.assert_called_once_with(12345, signal.SIGKILL)
with patch.dict(ports, {'identity': lambda _pid: None}), \
        patch('os.pidfd_open', return_value=12345), patch('os.close'), \
        patch('signal.pidfd_send_signal') as sent:
    stop(row, signal.SIGKILL)
    sent.assert_not_called()
with patch('os.pidfd_open', side_effect=ProcessLookupError('already reaped')), \
        patch('signal.pidfd_send_signal') as sent:
    stop(row, signal.SIGKILL)
    sent.assert_not_called()
# Default-decoder warnings precede attempted file access, including a failed
# read. The optimized reader must preserve this supported interpreter mode.
warning_control = subprocess.run([sys.executable, '-X', 'warn_default_encoding',
    '-W', 'error::EncodingWarning', '-c', '''
import runpy, sys
from unittest.mock import patch
guardian = runpy.run_path(sys.argv[1])
with patch('os.open', side_effect=AssertionError('stat opened before decoder warning')):
    try:
        guardian['identity'](999999999)
    except EncodingWarning:
        pass
    else:
        raise AssertionError('missing decoder warning before stat access')
''', guardian_path], capture_output=True, text=True)
assert warning_control.returncode == 0, warning_control.stderr
# The stat body is decoded with the interpreter's locale codec, as a text-mode
# read does: under a non-UTF-8 locale, non-ASCII bytes still refuse.
codec_control = subprocess.run([sys.executable, '-X', 'utf8=0', '-c', '''
import runpy, sys
from unittest.mock import patch
guardian = runpy.run_path(sys.argv[1])
fields = ' '.join(['S', '123'] + ['0'] * 17 + ['start'])
with patch('os.open', return_value=4242), patch('os.close'), \\
        patch('os.read', side_effect=[('999999999 (\\u00e9) ' + fields).encode(), b'']):
    try:
        guardian['identity'](999999999)
    except UnicodeDecodeError as error:
        assert error.encoding == 'ascii', error.encoding
    else:
        raise AssertionError('decoded stat with another codec than the locale')
''', guardian_path], capture_output=True, text=True,
    env={**os.environ, 'LC_ALL': 'C', 'PYTHONCOERCECLOCALE': '0', 'PYTHONUTF8': '0'})
assert codec_control.returncode == 0, codec_control.stderr
# A member that exits and is reaped during the ancestry scan needs no signal;
# a live process outside the family still refuses ('outside-family' above).
exiting = subprocess.Popen(['sleep', '3600'])
exiting_row = guardian['identity'](exiting.pid)
def exits_during_scan():
    exiting.kill()
    exiting.wait()
    return {}
with patch.dict(ports, {'descendants': exits_during_scan}), \
        patch('signal.pidfd_send_signal', side_effect=AssertionError('an exited member was signalled')):
    stop(exiting_row, signal.SIGKILL)
# A family that never exits is refused, never acknowledged, after a counted
# number of waits: one SIGTERM pass, then SIGKILL.
drain = guardian['drain']
stuck_signals, stuck_waits = [], []
with patch.dict(drain.__globals__, {'reap': lambda _child: None, 'descendants': lambda: {row[0]: row},
                'stop': lambda _member, sig: stuck_signals.append(sig),
                'await_family': lambda _rows, seconds: stuck_waits.append(seconds)}):
    try:
        drain(None)
    except RuntimeError:
        pass
    else:
        raise AssertionError('cleanup acknowledged an unverified family')
assert stuck_signals == [signal.SIGTERM] + [signal.SIGKILL] * 29, stuck_signals
assert stuck_waits == [.1] + [1] * 29, stuck_waits
# Elapsed time alone never refuses: here every clock reading is an hour after
# the last, as on a host that barely runs the guardian, and the family is gone
# after one pass (syzygy-f9ww).
hours = iter(range(0, 3600 * 1000, 3600))
slow_populations = iter([{row[0]: row}, {}, {}])
with patch.dict(drain.__globals__, {'time': SimpleNamespace(monotonic=lambda: next(hours), sleep=lambda _seconds: None),
                'reap': lambda _child: None, 'descendants': lambda: next(slow_populations),
                'stop': lambda *_args: None}), \
        patch('os.pidfd_open', side_effect=ProcessLookupError('already reaped')):
    drain(None)
assert next(slow_populations, None) is None, 'cleanup skipped a confirming scan'
scans = []
populations = iter([{}, {row[0]: row}, {}, {}])
def population():
    scans.append(None)
    return next(populations)
signals = []
with patch.dict(drain.__globals__, {'time': SimpleNamespace(monotonic=lambda: 0, sleep=lambda _seconds: None),
                'reap': lambda _child: None, 'descendants': population, 'await_family': lambda *_args: None,
                'stop': lambda member, sig: signals.append((member, sig))}):
    drain(None)
assert len(scans) == 4 and signals == [(row, signal.SIGTERM)], 'a late descendant escaped the empty-scan check'
decoy = SimpleNamespace(pid=-1)
# The real nondumpable sibling belongs to our Node parent, never this family.
denied_sibling = identity(int(denied_sibling_pid), with_namespace=False)
assert denied_sibling and denied_sibling['uid'] == UID and denied_sibling['ppid'] == os.getppid()
try:
    identity(denied_sibling['pid'])
except PermissionError:
    denied_sibling['namespaceDenied'] = True
else:
    raise AssertionError('sibling namespace denial control was vacuous')
# Distinct owned-unreadable controls must refuse rather than disappear from
# either scanner or pass the guardian's last identity check before signalling.
unreadable = subprocess.Popen([sys.executable, '-c',
    "import ctypes,sys; assert ctypes.CDLL(None).prctl(4,0,0,0,0)==0; print('ready',flush=True); sys.stdin.read()"],
    stdin=subprocess.PIPE, stdout=subprocess.PIPE)
owned_unreadable_refusals = []
try:
    assert unreadable.stdout.readline() == b'ready\n'
    owned_row = guardian['identity'](unreadable.pid, with_namespace=False)
    for label, operation in [
        ('guardian-scan', guardian['descendants']),
        ('observer-scan', family),
        ('guardian-signal', lambda: guardian['stop'](owned_row[:5] + (NAMESPACE,), signal.SIGKILL)),
    ]:
        with patch('signal.pidfd_send_signal', side_effect=AssertionError('unreadable owned process was signalled')):
            try:
                operation()
            except PermissionError as error:
                assert error.filename == f'/proc/{unreadable.pid}/ns/pid', 'namespace refusal came from outside the owned control'
                owned_unreadable_refusals.append(label)
            else:
                raise AssertionError(f'{label} silently accepted an unreadable owned identity')
finally:
    unreadable.stdin.close()
    assert unreadable.wait(timeout=remaining()) == 0
# A PID reused between the lineage snapshot and namespace verification is a
# refusal, while a genuinely disappeared candidate has no live target.
scan_refusals = []
for label, scanner, reader, root_row, child_row in [
    ('guardian-scan-reused', guardian['descendants'], 'identity',
     (ROOT, 'root', 0, 'S', UID, None), (999999999, 'original', ROOT, 'S', UID, None)),
    ('observer-scan-reused', family, 'identity',
     {'pid': ROOT, 'start': 'root', 'ppid': 0}, {'pid': 999999999, 'start': 'original', 'ppid': ROOT}),
]:
    def scanned(pid, *, with_namespace=True):
        if pid == ROOT:
            return root_row
        if not with_namespace:
            return child_row
        return ((child_row[0], 'reused', *child_row[2:]) if isinstance(child_row, tuple)
                else child_row | {'start': 'reused'})
    with patch.dict(scanner.__globals__, {reader: scanned}), \
            patch('os.scandir', return_value=nullcontext([SimpleNamespace(name='999999999')])), \
            patch.object(Path, 'iterdir', return_value=iter([Path('/proc/999999999')])):
        try:
            scanner()
        except (RuntimeError, AssertionError):
            scan_refusals.append(label)
        else:
            raise AssertionError(f'{label} accepted a reused owned PID')
    def disappeared(pid, *, with_namespace=True):
        return root_row if pid == ROOT else (None if with_namespace else child_row)
    with patch.dict(scanner.__globals__, {reader: disappeared}), \
            patch('os.scandir', return_value=nullcontext([SimpleNamespace(name='999999999')])), \
            patch.object(Path, 'iterdir', return_value=iter([Path('/proc/999999999')])):
        assert not scanner(), 'a disappeared candidate remained in the family'
decoy = subprocess.Popen(['sleep', '3600'], start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
worker = subprocess.Popen([node, worker_path], stdout=subprocess.PIPE, start_new_session=True)
report = {'mode': mode, 'worker': identity(worker.pid), 'decoy': identity(decoy.pid), 'reaped': [], 'refusals': refusals,
          'deniedSibling': denied_sibling, 'ownedUnreadableRefusals': owned_unreadable_refusals, 'scanRefusals': scan_refusals}
try:
    # Readable at the milestone or at the worker's death, whichever comes first.
    assert select.select([worker.stdout], [], [], remaining())[0], 'worker did not reach browser milestone'
    assert worker.stdout.readline() == b'ready\n', 'worker failed before browser milestone'
    rows = family()
    helpers = network_helpers(rows)
    # Chrome starts this helper beside the page, so a slow one can follow the milestone.
    while mode != 'startup' and not helpers and remaining() > 0:
        time.sleep(.1)
        rows = family()
        helpers = network_helpers(rows)
    if mode != 'startup':
        assert len(helpers) == 1, 'expected exactly one live owned network helper'
        send(helpers[0], signal.SIGSTOP)
        report['before'] = census()
        assert helpers[0]['pid'] in {r['pid'] for r in report['before']['proc']}, 'proc census missed the stopped owned helper'
        assert helpers[0]['pid'] in {int(r.split()[0]) for r in report['before']['psFamily']}, 'ps census missed the stopped owned helper'
    report['milestone'] = {'helpers': helpers, 'family': rows}
    report['guardians'] = [r for r in rows if r['ppid'] == worker.pid]
    for row in report['guardians']:
        current = identity(row['pid'])
        assert current and current['start'] == row['start'], 'guardian identity changed before role check'
        argv = Path('/proc', str(row['pid']), 'cmdline').read_bytes().split(b'\0')
        assert len(argv) > 1 and os.fsdecode(argv[1]) == guardian_path, 'worker child is not the expected guardian'
    guardian_pids = {r['pid'] for r in report['guardians']}
    permitted_reaps = {worker.pid, *guardian_pids}
    if mode == 'startup':
        assert worker.wait(timeout=remaining()) == 0, 'startup failure control failed'
    else:
        # Wait on the pinned worker and guardian, without competing with the
        # guardian's full-host scans. Both are this subreaper's children once
        # dead. The independent final censuses below still check the work.
        pins = [pin(row) for row in (report['worker'], *report['guardians'])]
        send(report['worker'], getattr(signal, mode))
        await_exits(pins)
        for fd in pins:
            os.close(fd)
    report['reaped'] += reap(worker)
    report['after'] = census()
    # The worker's stderr/ack pipes die with it. The independent subreaper
    # still observes the guardian's exit, before any recovery can mask it.
    report['guardianExits'] = [{'pid': r['pid'], 'exited': os.WIFEXITED(r['status']),
                               'code': os.waitstatus_to_exitcode(r['status'])}
                              for r in report['reaped'] if r['pid'] in guardian_pids]
    # A guardian must reap its own escaped Chrome children. An init-style
    # observer may reap the killed worker and the now-orphaned guardian,
    # but must not hide a missing subreaper by reaping Chrome's helpers.
    report['unexpectedReaps'] = [r for r in report['reaped'] if r['pid'] not in permitted_reaps]
    report['decoySurvived'] = decoy.poll() is None
finally:
    # A failing old-code/mutant control must not leak a stopped Chrome. This
    # recovery is recorded separately and cannot turn the assertion green.
    report['recovery'] = []
    for row in family():
        if row['state'] not in ('Z', 'X'):
            try:
                send(row, signal.SIGKILL)
                report['recovery'].append(row)
            except ProcessLookupError:
                pass
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        report['reaped'] += reap(worker)
        if not family():
            break
        time.sleep(.025)
    report['afterRecovery'] = census()
    decoy.terminate()
    decoy.wait()
    print(json.dumps(report), flush=True)
