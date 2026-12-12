# Ontological study storage

[Observed] The adapter uses Ontological commit
`cc3ff462ac90cf1094552974896a0b9da4ce0dfd`. It invokes the Rust
`engine` and the test backend `sqlitestore`. Ontological's
`core/README.md` reserves the production storage choice.

The atlas calls `roundtrip REPO STORE ID [INPUT]` **after** screening and
validating the graph. This is an internal transport for admitted triples.
It invokes the same POC-REQ-063 detector on decoded subject, predicate
and object terms before staging and again on export. Missing Node or
scanner build, rejected content and scanner failures refuse the operation.
Build Syzygy with `npm run build:poc` first. Keep STORE private,
outside the checkout and the web root. ID uses 1–64 ASCII letters,
digits or hyphens. INPUT is a local JSON array of
`[subjectIRI, predicateIRI, "iri" or "literal", value]` rows. Literals
are xsd:string. Output is a sorted set of these rows on stdout.

Each write admits one assert-with-support command. The producer's
`op:sourceIdentity` and `op:sourceRevision` on the same activity
supply the support pair. The graph ID is the snapshot ID. Its lineage
is the digest of the canonical sorted triples. A transport-only graph
without provenance uses that ID and digest as its local source.
Producer assertions remain unverified. The engine bundle permits
producer vocabularies and leaves domain validation to Trajectory.
The engine's 1 MiB proposal limit includes both operations per triple.

`SqliteStore::save_image` includes committed WAL frames. The bridge
restores into a fresh database, checks graph ID and digest, and compares
the exported terms before publishing `ID.run.image` with a no-overwrite
hard link. Reads omit INPUT and restore from a temporary copy. Refusals
return nonzero. There is no fallback to the offered triples.

The reader mounts only a local repository's `.git/objects` read-only
inside an offline bubblewrap sandbox with a fresh bare repository.
It refuses indirect stores, replacement lookup, alternate databases
and symlinks. The recursive `git ls-tree -rz` listing for the pinned
commit's `core/` is checked by SHA-256. Each ordinary file is read by
`git cat-file --batch` and checked against its blob ID. No archive
conversion, user settings, attributes or hooks participate.

A second offline sandbox builds and runs the bridge with only the
extracted core sources, bridge files, scratch data and toolchain. It uses
the x86-64 Linux rustup toolchain 1.88.0, Python 3.12+, GCC and system
SQLite development libraries. The Cargo paths refer to sandbox mounts.
The builder has no access to Git objects or the caller's environment.

Run the disposable storage checks from this directory with
`python3 -I verify.py /path/to/ontological`.
