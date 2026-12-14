/**
 * Verified real call-propagation stories on `/home/orca/orca/projects/ontological/ontological`
 * at pinned revision `cc3ff462ac90` (V4 & V6 empirical verification).
 *
 * All steps use plain `file:line_number` coordinates — zero capability IDs required (D16, RFC9-53).
 */
export const ONTOLOGICAL_PRESET_STORIES = [
  {
    id: 'preset:commit-to-sqlite',
    title: 'Command Commit -> SQLite Transaction',
    summary: 'Follows Engine::commit through canonical Event::digest, same-file commit continuation, Store trait inversion into SqliteStore, and sqlite3_step across 2 Rust crates.',
    author: 'orrery-study-preset',
    model: 'verified-static-audit',
    baseRevision: 'cc3ff462ac90',
    steps: [
      { id: 's1', ref: 'core/engine/src/engine.rs:584', symbol: 'Engine::commit', note: 'Public commit entrypoint acquires inner state lock and calls Inner::commit.' },
      { id: 's2', ref: 'core/engine/src/commit.rs:328', symbol: 'Inner::attempt_inner', note: 'Decides command, constructs Event, and calls event.digest() + event.write().' },
      { id: 's3', ref: 'core/engine/src/journal.rs:234', symbol: 'Event::digest', note: 'Computes canonical SHA-256 event digest and emits Table::Event writes.' },
      { id: 's4', ref: 'core/engine/src/commit.rs:621', symbol: 'Inner::attempt_inner', note: 'Returns to commit.rs to dispatch removals and writes through change_at().' },
      { id: 's5', ref: 'core/engine/src/engine.rs:896', symbol: 'Inner::change_at', note: 'Packages removals/writes into Transaction and invokes self.store.commit().' },
      { id: 's6', ref: 'core/engine/src/store.rs:425', symbol: 'Store::commit', note: 'Engine Store trait boundary (engine crate has no dependency on sqlitestore).' },
      { id: 's7', ref: 'core/sqlitestore/src/lib.rs:267', symbol: 'SqliteStore::commit', note: 'Trait inversion: sqlitestore imports engine::store::Store and delegates to Records.' },
      { id: 's8', ref: 'core/sqlitestore/src/records.rs:519', symbol: 'Records::commit', note: 'Runs BEGIN IMMEDIATE transaction and applies mutations through Connection::rows().' },
      { id: 's9', ref: 'core/sqlitestore/src/db.rs:247', symbol: 'Connection::rows', note: 'Steps prepared sqlite3 statements via sys::sqlite3_step.' },
    ],
  },
  {
    id: 'preset:mapper-to-unicode',
    title: 'Mapper Preparation -> Unicode NFKC_CF (DAG)',
    summary: '3-crate propagation (mapper -> engine -> valuefunctions) with a same-file jump plus two real sibling fan-out branches from MapperPreparer::prepare.',
    author: 'orrery-study-preset',
    model: 'verified-static-audit',
    baseRevision: 'cc3ff462ac90',
    steps: [
      { id: 's1', ref: 'core/mapper/src/preparer.rs:148', symbol: 'MapperPreparer::prepare', note: 'Entrypoint orchestrating mapping evaluation, key normalization, and identity resolution.' },
      { id: 's2', parent: 's1', ref: 'core/mapper/src/preparer.rs:525', symbol: 'prepare_mapped_record_parts', note: 'Same-file continuation invoking norm_cache.normalize().' },
      { id: 's3', parent: 's2', ref: 'core/engine/src/normalize.rs:98', symbol: 'normalize_key_with_empty_positions', note: 'Compiles NormalForm into a valuefunctions::Pipeline and runs idempotency check.' },
      { id: 's4', parent: 's3', ref: 'core/valuefunctions/src/lib.rs:337', symbol: 'Pipeline::run', note: 'Executes each pipeline step, dispatching Step::Fold to normalize::fold().' },
      { id: 's5', parent: 's4', ref: 'core/valuefunctions/src/normalize.rs:34', symbol: 'fold', note: 'Checks assigned codepoints, runs casefold, and composes decomposed scalar sequence.' },
      { id: 's6', parent: 's5', ref: 'core/valuefunctions/src/tables.rs:30', symbol: 'is_assigned', note: 'Binary search over generated Unicode 17.0 ASSIGNED ranges.' },
      { id: 's7', parent: 's1', ref: 'core/mapper/src/map.rs:391', symbol: 'evaluate_for_preparer', note: 'DAG branch A from preparer.rs:210 evaluating mapping expressions.' },
      { id: 's8', parent: 's1', ref: 'core/mapper/src/resolve.rs:664', symbol: 'resolve_identity', note: 'DAG branch B from preparer.rs:1043 resolving entity identity bindings.' },
    ],
  },
  {
    id: 'preset:outbox-decoupled-and-unresolved',
    title: 'Submit -> Outbox -> Decoupled Projection (+ Unresolved Line)',
    summary: 'Demonstrates honest epistemic separation: solid Observed imports inside engine, a dashed Inferred hop across the EventStream decoupling boundary into projection, and a visible Unresolved out-of-range line (912 > 838).',
    author: 'orrery-study-preset',
    model: 'flow-3-epistemic-demo',
    baseRevision: 'cc3ff462ac90',
    steps: [
      { id: 's1', ref: 'core/engine/src/engine.rs:567', symbol: 'Engine::submit', note: 'Admits an incoming command into the engine admission pipeline.' },
      { id: 's2', ref: 'core/engine/src/commit.rs:264', symbol: 'Inner::commit', note: 'Settles holds and commits event + outbox records.' },
      { id: 's3', ref: 'core/engine/src/journal.rs:238', symbol: 'Event::write', note: 'Serializes journal and outbox rows for durable storage.' },
      { id: 's4', ref: 'core/engine/src/outbox.rs:348', symbol: 'forward_events', note: 'Publishes committed outbox events onto EventStream.' },
      { id: 's5', ref: 'core/projection/src/projection.rs:660', symbol: 'Projection::project', note: 'Decoupled consumer: core/engine does NOT import core/projection, so this hop renders dashed Inferred.' },
      { id: 's6', ref: 'core/projection/src/projection.rs:912', symbol: 'hallucinated_line', note: 'Intentional LLM out-of-range error: projection.rs has 838 lines in cc3ff462ac90 — stays visibly Unresolved.' },
    ],
  },
];
