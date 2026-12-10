# Repository scripts

The Python governance tools use only the Python standard library and support
Python 3.10 and later (no `tomllib`, no third-party runtime packages). This
lets operators verify the same records and generated views from a clean
checkout without installing Python packages; `PyYAML` is installed only for
the contract-index YAML selftest fixture.

Shared governance helpers live in `scripts/syzygy_gov/`, while command-line
entry points keep their existing paths under `scripts/`:

- `syzygy_gov/digest.py` — SHA-256 byte, text, file, and Git blob OID hashing
- `syzygy_gov/manifest.py` — manifest row parsing/formatting, review-finding scanning, D10 verification, and adoption-ledger table parsing
- `syzygy_gov/gitio.py` — Git subprocess, blob reader, revision history, and archive extraction helpers
- `syzygy_gov/patch.py` — unified diff rendering, patch target discovery, and `git apply` package helpers
- `syzygy_gov/report.py` — raw-review matching, GFM table parsing, reconciliation reports, and OpenSpec delta parsing
- `syzygy_gov/selftest.py` — selftest refusal/exception assertions, `ExpectRunner`, and temporary Git repository setup

Run the library tests from the repository root with:

```sh
python3 -B -m unittest scripts/test_syzygy_gov.py
```
