#!/usr/bin/env python3
"""Whether bubblewrap is blocked by AppArmor on this host the way Chrome's sandbox is (syzygy-x0j4.28; bead syzygy-iqx2).

Ubuntu restricts unprivileged user namespaces (`kernel.apparmor_restrict_unprivileged_userns`): a program may make one only
under an AppArmor profile that allows `userns`. The host's Chrome sandbox is blocked because no profile attaches to the
Playwright Chromium it runs. This check reads, without changing anything:
  - the two sysctls;
  - the attachment line of every profile under /etc/apparmor.d that names bwrap or chrome, and whether it allows userns;
  - bwrap's path, version, digest and mode bits (a setuid bwrap would not need a user namespace at all);
  - one run of bwrap with the launcher's namespace flags around a probe that reports its AppArmor label, capabilities and
    no_new_privs, writes one file inside the directory it binds and tries one beside it; what stands afterwards is read here.
Prints one JSON record. Usage: python3 -I check_apparmor.py <chromium executable> <scratch dir (new)>
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import stat
import subprocess
import sys
from pathlib import Path

BWRAP = '/usr/bin/bwrap'
FLAGS = ['--die-with-parent', '--new-session', '--unshare-user', '--disable-userns', '--unshare-pid', '--unshare-ipc',
         '--unshare-uts', '--unshare-cgroup-try', '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc']
PROBE = (
    "label=$(cat /proc/self/attr/current); caps=$(grep CapEff /proc/self/status | tr -d '\\t'); "
    "nnp=$(grep NoNewPrivs /proc/self/status | tr -d '\\t'); touch inside.txt; "
    "if touch ../outside.txt 2>/dev/null; then beside=written; else beside=refused; fi; "
    "printf '%s\\n%s\\n%s\\n%s\\n' \"$label\" \"$caps\" \"$nnp\" \"$beside\""
)


def sysctl(name: str) -> str | None:
    try:
        return Path('/proc/sys/' + name.replace('.', '/')).read_text().strip()
    except OSError:
        return None


def profiles() -> list[dict]:
    found = []
    for file in sorted(Path('/etc/apparmor.d').iterdir()):
        if not file.is_file():
            continue
        text = file.read_text(errors='replace')
        for match in re.finditer(r'^\s*profile\s+(\S+)(?:\s+(\S+))?\s*(flags=\([^)]*\))?\s*\{', text, re.M):
            name, attach = match.group(1), match.group(2)
            if not any(word in (name + ' ' + (attach or '')) for word in ('bwrap', 'chrom')):
                continue
            body = text[match.end():text.find('\n}', match.end())]
            found.append({'file': str(file), 'profile': name, 'attachesTo': attach if attach and attach.startswith('/') else None,
                          'flags': match.group(3), 'allowsUserns': bool(re.search(r'^\s*(allow\s+)?userns\s*,', body, re.M))})
    return found


def main() -> int:
    chromium, scratch = Path(sys.argv[1]), Path(sys.argv[2])
    scratch.mkdir(parents=True, exist_ok=False)
    allowed = scratch / 'allowed'
    allowed.mkdir()
    mode = os.stat(BWRAP).st_mode
    done = subprocess.run([BWRAP, *FLAGS, '--bind', str(allowed), str(allowed), '--chdir', str(allowed), '--', '/bin/sh', '-c', PROBE],
                          capture_output=True, text=True, timeout=60, env={'PATH': '/usr/bin:/bin'})
    lines = done.stdout.splitlines()
    attached = [row for row in profiles() if row['attachesTo'] is not None]
    record = {
        'record': 'syzygy-x0j4.28: is bubblewrap blocked by AppArmor here, as the Chrome sandbox is (syzygy-iqx2)',
        'sysctl': {name: sysctl(name) for name in ('kernel.apparmor_restrict_unprivileged_userns', 'kernel.unprivileged_userns_clone')},
        'profiles': profiles(),
        'bwrap': {'path': BWRAP, 'version': subprocess.run([BWRAP, '--version'], capture_output=True, text=True).stdout.strip(),
                  'sha256': hashlib.sha256(Path(BWRAP).read_bytes()).hexdigest(), 'setuid': bool(mode & stat.S_ISUID),
                  'aProfileAttachesToIt': any(row['attachesTo'] == BWRAP for row in attached)},
        'chromium': {'path': str(chromium).replace(os.environ.get('HOME', '\0'), '$HOME'), 'exists': chromium.exists(),
                     'aProfileAttachesToIt': any(row['attachesTo'] == str(chromium) for row in attached)},
        'run': {'exit': done.returncode, 'appArmorLabel': lines[0] if lines else None, 'capEff': lines[1] if len(lines) > 1 else None,
                'noNewPrivs': lines[2] if len(lines) > 2 else None, 'besideTheBoundDirectory': lines[3] if len(lines) > 3 else None,
                'insideWritten': (allowed / 'inside.txt').exists(), 'besideStandsAfter': (scratch / 'outside.txt').exists(),
                'stderr': done.stderr[:500]},
    }
    run = record['run']
    record['answer'] = {
        'label': 'Observed',
        'blocked': not (run['exit'] == 0 and run['insideWritten'] and not run['besideStandsAfter']),
        'claim': ('bwrap is not blocked: the restriction is on, but the shipped bwrap-userns-restrict profile attaches to '
                  '/usr/bin/bwrap and allows userns; the sandbox runs stacked under it (bwrap//&unpriv_bwrap), with no capability. '
                  'No profile attaches to the Playwright Chromium [Inferred: why its sandbox is blocked, syzygy-iqx2]')
        if record['bwrap']['aProfileAttachesToIt'] and not record['chromium']['aProfileAttachesToIt'] and run['exit'] == 0
        else 'see the fields: the expected attachments were not both seen',
    }
    print(json.dumps(record, indent=1))
    return 0 if not record['answer']['blocked'] else 1


if __name__ == '__main__':
    sys.exit(main())
