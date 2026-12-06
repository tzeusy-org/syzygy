# Redis (Open Source 8.10): a guide for engineers new to the repository

This repository is the source of **Redis Open Source** on the 8.10 release line. `00-RELEASENOTES` starts with 8.10.2, which came after 8.10.1, 8.10 GA, and RC1/RC2. It contains:

- the C server core (`src/`);
- vendored third-party C libraries (`deps/`), which `deps/Makefile` builds: hiredis, linenoise, lua, jemalloc, hdr_histogram, fpconv, tre, and xxhash;
- one in-tree module, vector sets (`modules/vector-sets/`);
- a build layer that clones, builds, and bundles four external modules (Query Engine, JSON, Time Series, and probabilistic structures);
- a large Tcl test suite (`tests/`), plus C test modules (`tests/modules/*.c`).

> **About this snapshot.** Some files that the docs and Makefiles refer to are not in the tree I read:
> - core sources `src/module.c`, `src/acl.c`, `src/sentinel.c`, `src/redis-cli.c`, `src/debug.c`;
> - the top-level `Makefile` and the `runtest` scripts;
> - `modules/modules.yaml`, `modules/Makefile`, `modules/manifest.mk`, and `docker/Dockerfile.noble`;
> - several `deps/` subdirectories, such as `jemalloc` and `lua`.
>
> `src/commands.def` is also absent, but it is generated (§5.3). Where this guide describes these files, it relies on the docs, the Makefiles, and the `#include`s that mention them, and it says so.

---

## 1. Purpose: what problem it solves

Applications need shared state that is very fast to read and write. Examples are caches, sessions, counters, queues, leaderboards, rate limiters, messaging, and now vectors for AI retrieval. Disk-oriented databases are too slow for many of these jobs, and their data model fits them poorly. Redis is a network server that keeps a keyspace **in memory**. Each value in that keyspace is a real data structure (string, list, hash, set, sorted set, stream, array, and others), and clients change values with small atomic commands. The README calls it "the preferred, fastest, and most feature-rich cache, data structure server, and document and vector query engine" (`README.md:39`). It lists these use cases: caching, session store, data-structure server, NoSQL store, search and query, event store and message broker, vector store for GenAI, and real-time analytics (`README.md:43-52`).

## 2. Beneficiaries: who it is for

- **Application developers** who build "real-time data-driven applications" (`README.md:39`). They get sub-millisecond reads and writes (`README.md:58`) and ready-made semantics: counters, blocking pops, sorted-set ranking, TTLs, and streams with consumer groups. Without Redis they would have to build these themselves. Client libraries cover most languages (`README.md:114-127`).
- **Operators and SREs.** They get:
  - persistence (RDB, AOF/multi-part AOF, the new `BACKUP` command, and `preload-file` restore);
  - replication and Cluster sharding;
  - ACLs and TLS;
  - observability (slowlog, latency monitor, hotkeys, `INFO`).

  All of it is configured through one heavily commented `redis.conf`.
- **Module authors.** They extend Redis with new commands and data types through the Modules API (`src/redismodule.h`; examples in `src/modules/hello*.c`).
- **Redis Ltd.** It stewards the project and also sells Redis Software and Redis Cloud (`README.md:81-82`). Code from 8.0 on is tri-licensed RSALv2/SSPLv1/AGPLv3 (`README.md:467`, `LICENSE.txt`), and contributors sign a CLA (`CONTRIBUTING.md:1-68`).

## 3. Central thesis

The idea the rest follows from is stated in `MANIFESTO`:

> **Redis is a DSL for abstract data types, implemented as an efficient, (mostly) single-threaded, in-memory TCP daemon.** "Commands manipulate a key space where keys are binary-safe strings and values are different kinds of abstract data types"; and "the essence of a data type isn't just the kind of operations that the data types support, but also the space and time complexity" (`MANIFESTO` point 1; also points 2, 3, 7).

Most of the design follows from this:

- **Memory comes first** (point 2). Performance stays predictable whether the dataset holds 10k keys or 40M.
- **The API is the data structure** (point 3). Redis "will avoid intermediate layers in API, so that the complexity is obvious". Every command spec in `src/commands/*.json` has a `complexity` field (for example `src/commands/hset.json:4`).
- **The core is single-threaded** (point 7). Each command runs atomically with no locks, so MULTI/EXEC and scripts get isolation for free. Scaling out happens by sharding (Cluster), not by adding locks.
- **Code efficiency and a fight against complexity** (points 4, 6, 10). The goal is to "solve 95% of the problem with 5% of the code".

## 4. Main capabilities

| Capability | Where it lives |
|---|---|
| Strings, bitmaps, bitfields | `src/t_string.c`, `src/bitops.c` |
| Lists, sets, sorted sets | `src/t_list.c`, `t_set.c`, `t_zset.c` |
| Hashes, including per-field TTL and the new **template ("compact") encoding** that shares field names across keys (8.10). It is **off by default**: `hash-min-template-entries 0`, `redis.conf:2218-2243` | `src/t_hash.c`, encodings `OBJ_ENCODING_TMPL_LP/TMPL_ARRAY` (`src/object.h:89-90`) |
| Streams, HyperLogLog, geo | `src/t_stream.c`, `hyperloglog.c`, `geo.c`/`geohash*.c` |
| **Array** type: sparse and index-addressable, `AR*` commands since 8.8.0 (`src/commands/arset.json:6`), for example `ARSET`, `ARGET`, `ARSCAN`, `ARRING` | `src/t_array.c`, `src/sparsearray.c`, `OBJ_ARRAY` (`server.h:898`) |
| GCRA rate-limiter type. **Compiled out by default**; build with `-DENABLE_GCRA` (`server.h:893-904`) | `src/gcra.c` |
| Vector sets (HNSW similarity search, "beta") | `modules/vector-sets/hnsw.c` |
| Bundled modules: JSON, Query Engine (full-text search, secondary indexes, vector search), Time Series, Bloom/Cuckoo/Count-Min/Top-K/t-digest | cloned into `modules/<name>/src/` (§5.4) |
| Key and field expiry; eviction under `maxmemory` | `src/expire.c`, `src/evict.c`, `src/ebuckets.c`/`estore.c` (field-level expiry) |
| Persistence: fork-based RDB snapshots, AOF and multi-part AOF, `BACKUP START/SEAL/CLEANUP`, `preload-file` | `src/rdb.c`, `src/aof.c`, `src/rio.c`, `redis.conf:1467-1692` |
| Replication: asynchronous, partial resync through a backlog, an RDB channel, and optional zstd stream compression (new in 8.10) | `src/replication.c`, `src/client_comp.c` (zstd behind `USE_COMPRESSION`) |
| Redis Cluster: 16384 slots (`cluster.h:23`), gossip bus, failover, atomic slot migration, per-slot stats | `src/cluster.c`, `cluster_legacy.c`, `cluster_asm.h`, `cluster_slot_stats.c` |
| Transactions (MULTI/EXEC/WATCH) | `src/multi.c` |
| Scripting: Lua `EVAL` and `FUNCTION` libraries | `src/eval.c`, `script.c`, `script_lua.c`, `functions.c`, `function_lua.c` |
| Pub/Sub (including sharded), keyspace notifications, client-side caching (tracking) | `src/pubsub.c`, `notify.c`, `tracking.c` |
| Blocking commands (BLPOP, XREAD BLOCK, and others) | `src/blocked.c`, `src/timeout.c` |
| TLS, either built in or as a module | `src/tls.c`, `TLS.md` (`acl.c` is not in this snapshot) |
| Observability | `slowlog.c`, `latency.c`, `hotkeys.c` (top-K keys by CPU or network, built on `chk.c`) |
| Modules API | `src/redismodule.h`, `src/modules/`, `tests/modules/` |

## 5. Architecture tour

### 5.1 The request path (main thread)

1. **Startup.** `main()` (`src/server.c:8051`) loads the config (`config.c`) and calls `initServer()` (`server.c:2999`). It also calls `populateCommandTable()` (`server.c:3521`), which builds the command dict from the generated table.
2. **Event loop.** `aeMain()` (`src/ae.c:497`) is a small reactor whose backend is chosen at compile time (`ae_epoll.c`, `ae_kqueue.c`, `ae_evport.c`, or `ae_select.c`). `beforeSleep()` (`server.c:1947`) runs on every iteration and does work such as flushing client replies and handling AOF writes and fsync. `serverCron()` (`server.c:1562`) runs `hz` times per second (default `hz 10`, `redis.conf:2529`) for periodic work: expiry, incremental rehashing, `replicationCron` (`replication.c:5078`), `clusterCron` (`cluster_legacy.c:4820`), and stats.
3. **Read and parse.** `readQueryFromClient()` (`src/networking.c:3893`) reads from the socket, and `processInputBuffer()` (`networking.c:3690`) parses RESP into `argv`. With `io-threads > 1` (disabled by default, `redis.conf:1388-1421`), reads, parsing, and writes move to I/O threads (`src/iothread.c`, `IOThreadMain` at `:975`). Those threads hand clients back to the main thread through mutex-protected lists and event notifiers (`iothread.c:20-49`). **Commands always execute on the main thread.**
4. **Dispatch.** `processCommand()` (`server.c:4467`) does the following, in order:
   1. runs module command filters (`:4483`);
   2. looks up the command (`lookupCommand`, `:3649`) and checks that it exists and that its arity is right (`:4529-4536`);
   3. checks authentication and transaction restrictions (`:4577-4583`);
   4. checks ACLs (`ACLCheckAllPerm`, `:4590`);
   5. checks for cluster redirection (`getNodeByQuery`, `:4610`);
   6. runs eviction and the OOM check (`performEvictions`, `:4656`);
   7. checks for too few replicas, a read-only replica, loading state, and busy scripts (`:4716-4808`);
   8. queues the command if a MULTI is open (`:4840`), otherwise runs it with `call()` (`:4844`).
5. **Execute and propagate.** `call()` (`server.c:3992`) runs `cmd->proc` (for example `hsetCommand`), times it for the slowlog and latency stats, and handles **propagation**. Writes are collected through `alsoPropagate()` (`server.c:3772`) and sent to the AOF and replicas as one atomic unit. Replaying that command stream reproduces the dataset.
6. **The keyspace.** Each `redisDb` (`server.h:1226-1241`) holds:
   - `keys` and `expires`, each a `kvstore` (`src/kvstore.c`). A `kvstore` is an array of dicts; in cluster mode there is one dict per slot;
   - `subexpires`, an `estore` used for hash-field TTLs;
   - bookkeeping for blocked and WATCHed keys.

   Values are `robj`s. **Types** are defined in `server.h:875-904` and **encodings** in `object.h:75-90`. Small collections use compact encodings (`listpack.c`, `intset.c`, or a template hash). They convert to full structures (`dict.c`, `quicklist.c`, `rax.c`, or the skiplist in `t_zset.c`) once they pass thresholds in the `redis.conf` ADVANCED CONFIG section, such as `hash-max-listpack-entries 512` (`redis.conf:2215`). Strings are `sds` (`sds.c`).

### 5.2 Work that runs off the main thread

- **Forked children** handle RDB saves and AOF rewrites: `rdbSave` (`rdb.c:2180`) and `rewriteAppendOnlyFileBackground` (`aof.c:3197`). They serialize a copy-on-write snapshot. `childinfo.c` reports progress back to the parent.
- **bio threads** (`bio.c`, `bio.h`) have three workers: closing files, AOF fsync, and lazy free. Lazy free (`lazyfree.c`) backs `UNLINK` and the async forms of `FLUSH*`.
- **I/O threads** (§5.1).
- **Active defragmentation** (`defrag.c`) relies on jemalloc, which is the default allocator on Linux (`README.md:399`).

### 5.3 Where commands are defined

Each command has a JSON spec at `src/commands/<name>.json`. The spec contains the summary, complexity, `since`, arity, `function`, command flags, ACL categories, key specs, a reply schema, and the arguments (`hset.json`). `utils/generate-command-code.py` turns the specs into `commands.def`, or `commands_with_reply_schema.def` (`generate-command-code.py:578`). `src/commands.c` `#include`s the generated file through the `MAKE_CMD` macro (`commands.c:4-13`).

**To add a command:**

1. Write the JSON spec.
2. Regenerate `commands.def`.
3. Implement `xxxCommand(client *c)`.
4. Add Tcl tests.

CI validates replies against the schemas (`.github/workflows/reply-schemas-linter.yml`, `utils/reply_schema_linter.js`, `utils/req-res-log-validator.py`).

### 5.4 Modules and the bundled build

- **Modules API.** `src/redismodule.h` is the C ABI. Modules are `.so` files loaded with `loadmodule`. `moduleLoad` is declared at `server.h:3232`; its implementation, `module.c`, is missing from this snapshot. A module-owned value is stored as `OBJ_MODULE`, and RDB dispatches it by a 64-bit module type ID (`server.h:882-892`).
- **External bundled modules** (search, JSON, time series, bloom) are not vendored. `modules/modules.yaml` is described as the "single source of truth" that pins each module's repo and `ref:` (`modules/MODULES.md:20`). The flow is:
  - `make modules-update` clones each module into `modules/<name>/src/` (§2 of `MODULES.md`);
  - `make bootstrap` installs each module's toolchain (§3);
  - `make build` builds Redis first, then each module, and stops at the first failure (§4);
  - `make sync-redis-conf` writes an untracked `redis-full.conf`: the core `redis.conf` plus `loadmodule` lines and each module's inlined `module.conf` (§6);
  - `make tarball` creates a byte-reproducible release with that module config baked into `redis.conf` (§9).

  Each top-level target is a thin wrapper around `scripts/<target>.sh`, and YAML parsing lives only in `scripts/lib/manifest.sh`.
- **In-tree module.** `modules/vector-sets/` (HNSW in `hnsw.c`) is not in the manifest.

### 5.5 Tests and CI

- **Core Tcl suites:**
  - `tests/unit/` (data types, ACL, expire, maxmemory, functions, `gcra.tcl`, `hotkeys.tcl`, and others);
  - `tests/unit/cluster/` (including `cluster-bus-port-protected-mode.tcl` and `tls-peer-impersonation.tcl`);
  - `tests/unit/moduleapi/`, which drives the modules in `tests/modules/*.c`;
  - `tests/integration/` (replication, psync2, AOF, RDB, `backup.tcl`, `corrupt-dump*.tcl`);
  - `tests/cluster/`.

  `tests/test_helper.tcl` is the harness. The `./runtest` entry point is documented (`README.md:362`, `TLS.md:28`) but is not in this snapshot.
- **Module suites** run with `make test <module> [TEST=...]`. Test names that contain `:` must be passed as `TEST=` (`MODULES.md` §7).
- **CI** lives in `.github/workflows/`: ci, daily, codeql, coverity, codecov, external, spell-check, reply-schemas-linter, and modules-build-flow.

## 6. An architectural choice and its trade-off

**Commands execute on one main thread. Threads are used only for I/O and a few background jobs, and the system scales out by sharding instead of shared-memory concurrency.** Sources: `MANIFESTO` point 7, `redis.conf:1390-1416`, `iothread.c`.

- **What it buys:**
  - Every command, transaction, and script is atomic without locks, which keeps the data-structure code simple and fast.
  - Execution is deterministic, so replication and the AOF are just replays of the command stream (§5.1 step 5).
  - Fork-based snapshots can rely on copy-on-write of a single process's memory. The manifesto calls this the "persist-by-fork approach".
- **What it costs:**
  - One instance executes commands on about one core, so one slow command (`KEYS`, a large `SORT`, a long script) stalls every client. This is why the slowlog, latency monitor, and `-BUSY` handling exist.
  - I/O threads only offload socket work and parsing.
  - Multi-key operations work in Cluster only when all keys hash to the same slot. The manifesto says plainly there is "no way to make the more complex multi-keys API distributed in an opaque way" (point 8).

A related choice is **memory first**. It gives predictable latency, but RAM bounds the dataset size and its cost (point 2).

## 7. Limits, by design or by circumstance

- **Durability is not synchronous by default.**
  - The shipped `redis.conf` has `appendonly no` (`:1491`).
  - With `appendfsync everysec` (`:1550`), "Redis can lose just one second of writes" (`:1476`).
  - Replication is asynchronous (`:589`), so a failover can lose writes the client saw acknowledged.
- **Network defaults are local-only:** `bind 127.0.0.1 -::1` and `protected-mode yes` (`redis.conf:88,112`).
- **The cluster bus has no authentication of its own.** Any host that can reach the bus port can join the cluster unless `tls-cluster` is enabled (`TLS.md:79-95`; release note #15722).
- **TLS peer identity is not checked by default.** TLS checks only that a certificate chains to the CA, not that it belongs to that peer. With a shared CA, you must set `tls-expected-peer-name` (`TLS.md:100-133`).
- **TLS gaps:**
  - "Multi-threading I/O is not currently supported for TLS" (`TLS.md:183`).
  - TLS sync I/O is "hackish" and its timeouts "may not be so accurate" (`TLS.md:189-191`).
  - Sentinel does not support the TLS module (`TLS.md:18`).
  - redis-benchmark and `redis-cli --slave/--rdb` still lack TLS support (`TLS.md:197-205`).
- **Some features need others enabled:** `repl-compression` works only when `io-threads > 1` (`redis.conf:892`), and only with zstd.
- **Platform and build constraints:**
  - Solaris support is "best effort" (`README.md:311`).
  - The full bundle needs CMake 3.25–3.31.6 (CMake 4.x is not supported), LLVM 21, and Rust 1.94 (`README.md:219-221`).
  - The default LTO build needs a toolchain that `make bootstrap` does not install (`modules/README.md:67-73`).
  - macOS needs `gmake` (`MODULES.md:9-12`).
- **Security scope:** reports that depend on 32-bit, non-Linux, or outdated toolchains "may be considered out of scope" (`SECURITY.md:55-63`).
- **Licensing:** Intel SVS LeanVec/LVQ optimizations cannot be used under AGPLv3 or SSPLv1, only under RSALv2 (`README.md:440-443`).

## 8. What the documents call uncertain, experimental, or not guaranteed

- **Vector sets are labelled "(beta)"** (`README.md:173`).
- **Release candidates** "are feature-complete pre-releases. Pre-releases are not suitable for production use." (`00-RELEASENOTES:120,134`).
- **Security patches across versions:** "Security fixes are tested only against the specific versions for which they are provided. Applicability or portability to other versions or forks has not been evaluated." (`SECURITY.md:70-72`). The supported-versions table there lists 8.6.x down to 6.2.x and does not mention 8.8 or 8.10 (`SECURITY.md:12-22`), so the support status of this code line is not stated.
- **The TLS threading design is open:** "The solution is *probably* to manage independent AE loops… This *may potentially* improve overall performance" and "I *believe* that getting rid of syncio completely… is *probably* a better move" (`TLS.md:184-192`). The multi-port section is a list of unresolved questions (`TLS.md:207-216`).
- **Solaris:** Redis "may compile" there but is "not guaranteed to work as well" (`README.md:311`).
- **Directions in the manifesto:** Redis "will continue to explore alternative options (where data can be optionally stored on disk, say)", and "in the future we may explore parallelism only for I/O" (points 2 and 7). The second has since landed in `iothread.c`.
- **Opt-in or disabled features:** GCRA is "disabled by default" (`server.h:893`). The processor-clock monotonic source is opt-in on non-ARM CPUs, with a link to TSC pitfalls (`README.md:413-423`).
- **Query Engine timeouts:** the `RETURN` mode returns "best-effort partial results" (`00-RELEASENOTES:166`).

## 9. Practical orientation for making changes

- **Build:** `make`, or `make build redis` for the core only. Useful flags: `BUILD_TLS=yes|module`, `MALLOC=libc`, `BUILD_COMPRESSION=yes`, `USE_SYSTEMD=yes`, `V=1`, `LTO=0`. After changing `deps/` or cached build options, run `make distclean` (`README.md:371-384`).
- **Run:** `./src/redis-server redis.conf` runs the core alone. From a git checkout, `./src/redis-server redis-full.conf` also loads the modules. Another option is `make run [modules] ARGS=...`.
- **Test:** `make test` runs the core Tcl suites. For TLS, run `./utils/gen-test-certs.sh`, then `./runtest --tls`.
- **Config:** add options in `src/config.c` and document them in `redis.conf`. Never add `loadmodule` lines to `redis.conf` by hand (`modules/README.md:148-149`).
- **New data type or encoding.** A recent complete example is `t_array.c` plus `sparsearray.c`. Expect to touch:
  - the type and encoding constants (`server.h`, `object.h`) and `object.c`;
  - the `t_<type>.c` command file and the command JSONs;
  - `rdb.c` (RDB type and load validation), the AOF rewrite in `aof.c`, `defrag.c`, and `db.c` (COPY and other key-level operations);
  - `redis-check-rdb.c`;
  - tests.
- **Security posture:** recent fixes cluster around malformed RDB and RESTORE payloads, ACL bypasses in multi-key, scripted, or queued commands, TLS identity, and the blocked-client lifecycle (`00-RELEASENOTES:29-53,194`). Validate persisted or replicated input defensively. `tests/integration/corrupt-dump*.tcl` exists for this purpose. Report vulnerabilities through the channels in `SECURITY.md`.
- **Process:** for major features or semantic changes, open an issue and get agreement before writing code (`CONTRIBUTING.md:91-116`). Documentation changes go to the separate `redis/docs` repo (`CONTRIBUTING.md:85-87`).
