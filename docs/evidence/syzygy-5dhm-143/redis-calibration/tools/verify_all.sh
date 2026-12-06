#!/bin/bash
# R2 deterministic verify of each arm text against a run of the same commit and policy; writes one JSON per text.
cd /home/orca/.tmp/w-syzygy-5dhm.143/v3
R=/home/orca/.local/state/syzygy-dossier
M=/home/orca/.tmp/w-syzygy-5dhm.143/runner/apps/syzygy/dist/main.js
mkdir -p verify
node $M dossier verify $R/run-47a6dba6caca14c571958397693c47e6 --text arms/plain.md --json > verify/plain.json 2>&1
node $M dossier verify $R/run-47a6dba6caca14c571958397693c47e6 --text arms/polaris-r1-all.md --json > verify/polaris-r1.json 2>&1
node $M dossier verify $R/run-1011406326c73590e7718ad3b442cf93 --text arms/polaris-r2-all.md --json > verify/polaris-r2.json 2>&1
for f in verify/*.json; do echo "$f: $(head -c 600 $f | tr '\n' ' ')"; done
