#!/bin/sh
# The M1-F stand-in run (syzygy-x0j4.4.6, phase 1): the built explain command on psf/requests at the reference commit, with a
# stand-in author result and no session. Usage: run_stand_in.sh <syzygy checkout, built> <scratch dir, empty>
# The subject is fetched at the one commit into <scratch>/subject and made read-only; nothing in it is run.
set -eu
ROOT=$1 S=$2 E=$(dirname "$0")/../stand-in-2026-12-08
COMMIT=76dfda3dbbe33933fa68700320ad889a3b97aa6a
git init -q "$S/subject"
git -C "$S/subject" fetch -q --depth 1 https://github.com/psf/requests.git "$COMMIT"
git -C "$S/subject" -c advice.detachedHead=false checkout -q FETCH_HEAD
chmod -R a-w "$S/subject"
env -i HOME="$HOME" PATH="$PATH" node "$ROOT/apps/syzygy/dist/main.js" explain --repo "$S/subject" --commit "$COMMIT" \
  --out "$S/out" --declaration "$E/input/declaration.json" --budget 200000 --stand-in "$E/input"
