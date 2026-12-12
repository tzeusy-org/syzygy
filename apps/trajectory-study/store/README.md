# Ontological study storage

[Observed] The adapter uses Ontological commit
`cc3ff462ac90cf1094552974896a0b9da4ce0dfd`. It invokes the Rust
`engine` and the test backend `sqlitestore`. Ontological's
`core/README.md` reserves the production storage choice.

The atlas calls `roundtrip REPO STORE ID [INPUT]` **after** screening and
validating the graph. This is an internal transport for admitted triples.
It does no tracker extraction or secret detection. Keep STORE private,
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

The CLI builds from the pinned Git archive in a fresh offline bubblewrap
sandbox per invocation. It uses the x86-64 Linux rustup toolchain 1.88.0,
Python 3.12+, GCC and system SQLite development libraries. The Cargo paths
in this folder refer to sandbox mounts. No other project checkout, Git
metadata or caller environment is passed to the sandbox.

Run the disposable storage checks from this directory with
`python3 -I verify.py /path/to/ontological`.
