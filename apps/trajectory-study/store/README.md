# Ontological study storage

[Observed] The adapter uses Ontological commit
`cc3ff462ac90cf1094552974896a0b9da4ce0dfd`. It invokes the Rust
`engine` and the test backend `sqlitestore`. Ontological's
core README reserves the production storage choice.

## Profile 1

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

## Profile 0.2

[Observed] `index REPO DB_DIR REQUEST_FILE` uses the same screening,
offline build and term encoding. Keep the private DB_DIR outside the web
root and checkout. Use a separate directory for each authorization domain.
The caller is responsible for authorizing the producer, issuer namespaces,
scope and withdrawal, validating the profile and resolving references before
invoking this internal transport. Possession of a source pair proves no
authority.

REQUEST_FILE holds one UTF-8 JSON object. A successful operation prints
sorted rows for the selected capture. A refusal exits nonzero without rows.

| Operation | Request |
|---|---|
| Admit or replay | `{"capture":IRI,"source":{"identity":STRING,"revision":STRING},"keys":[CLAIM,...],"rows":[ROW,...]}` |
| Reopen | `{"capture":IRI}` |
| Withdraw | `{"withdraw":IRI,"source":{"identity":STRING,"revision":STRING}}` |

ROW has the profile 1 transport shape, including string values for dates.
Subjects and references already use resolved entity IRIs. CLAIM has the
[vector](../v02-proposal/vectors.json) shape. The transport reconstructs
the typed key inputs from screened rows and checks the capture activity
and source pair. One source identity and revision pair identifies exactly
one capture in this study index. A different revision can support shared
facts independently. The 900-triple limit applies to each request.
The engine's 1 MiB proposal limit includes support and key operations.

The Rust bridge loads the [rules](../v02-proposal/rules.json) into one
Ontological document bundle. Its digest identifies the lineage. New keys
use `key-absent`, which checks the derived IRI. Existing keys use
`key-held`. An assertion commits key claims and triple supports together.
The admission record binds the capture IRI to its key claims, source pair
and canonical triple digest. Replaying the same set is read-only.
Changed content, a competing binding or reuse of another capture as a
local issuer refuses the request.

Reopening selects the supports of that exact revision and checks facts,
digest and historical bindings. A partial omission in another capture
changes none of them. Withdrawal submits `revise-support` with the original
adding sequences and a `revision-emptied` precondition. It returns `[]`
after checking the restored graph and historical bindings. Reopening or
replaying a withdrawn capture refuses. Withdrawal preserves earlier images
and the admission history. It does not erase evidence.

The CLI locks DB_DIR during an operation, copies the latest numbered image
and checks its digest and engine sequence. A committed change is restored
and checked before publication by no-clobber hard link. Existing images
are never replaced. Keep the complete directory together. Each generation
holds a full image. The sequence and digests detect gaps and damaged heads,
but a party with filesystem write access could remove the tail of history.
This is a local study store.

## Shared sandbox and checks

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

After `npm run build:poc`, run the disposable storage checks from this directory.

```sh
python3 -I verify.py /path/to/ontological
python3 -I verify_index.py /path/to/ontological
```
