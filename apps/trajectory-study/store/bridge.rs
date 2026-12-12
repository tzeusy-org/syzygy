// Sandbox-only adapters for the study's two storage profiles.
mod index;
use engine::store::Store;
use engine::{Bundle, Clock, Digest, Engine, Instant, Json, NewEnvironment};
use sqlitestore::SqliteStore;
use std::{path::Path, sync::Arc, time::SystemTime};

struct CaptureClock;

impl Clock for CaptureClock {
    fn now(&self) -> Instant {
        let us = SystemTime::now()
            .duration_since(SystemTime::UNIX_EPOCH)
            .unwrap()
            .as_micros();
        Instant::from_unix_micros(us.try_into().unwrap()).unwrap()
    }
}

// The caller validates the Syzygy profile. This transport checks RDF terms
// and support. It does not silently turn an observed tag into a closed enum.
fn bundle() -> Arc<dyn Bundle> {
    Arc::new(
        engine::document::read(
            br#"{"format":"1","name":"trajectory-rdf",
        "classes":[],"predicates":[],"unlisted":"accept","rules":[],"constraints":[]}"#,
        )
        .unwrap(),
    )
}

fn write(db: &Path, id: &str, input: Json) {
    let mut triples = input.get("triples").unwrap().as_array().unwrap().to_vec();
    triples.sort_by_cached_key(|t| t.canonical().unwrap());
    let hash = Digest::of(Json::Array(triples.clone()).canonical().unwrap().as_bytes());
    let new = NewEnvironment {
        graph_id: id.into(),
        lineage_id: hash.as_str().into(),
        synthetic: false,
    };
    let bundle = bundle();
    let engine = Engine::create(
        SqliteStore::open(db).unwrap(),
        new,
        [bundle.clone()],
        Box::new(CaptureClock),
    )
    .unwrap();
    engine.set_latest(&bundle.digest().as_str().into()).unwrap();
    let source = match input.get("source").unwrap() {
        Json::Null => Json::object([("identity", id.into()), ("revision", hash.as_str().into())]),
        supplied => supplied.clone(),
    };
    let command = Json::object([
        ("graph_id", id.into()),
        ("lineage_id", hash.as_str().into()),
        ("command_id", id.into()),
        ("bundle", "latest".into()),
        ("intent", "assert-with-support".into()),
        ("source", source.clone()),
        (
            "input",
            Json::object([("record", Json::object([("snapshot", id.into())]))]),
        ),
    ]);
    engine.submit(&command, &"trajectory:study".into()).unwrap();
    let mut ops = Vec::new();
    for triple in triples {
        let add = Json::object([("triple", triple.clone())]);
        let support = Json::object([("triple", triple), ("source", source.clone())]);
        ops.push(Json::object([("add-triple", add)]));
        ops.push(Json::object([("add-support", support)]));
    }
    let proposal = Json::object([
        ("command_id", id.into()),
        ("base_seq", "0".into()),
        ("operations", Json::Array(ops)),
        ("preconditions", Json::Array(vec![])),
    ]);
    let decision = engine
        .commit(&id.into(), &hash.as_str().into(), &proposal)
        .unwrap();
    assert_eq!(
        decision.to_json().get("state").and_then(Json::as_str),
        Some("committed")
    );
}

fn main() {
    let db = Path::new("/data/graph.sqlite");
    let id = std::env::args().nth(1).unwrap();
    if id == "index:0.2" {
        return index::run();
    }
    let image = Path::new("/data/snapshot.run.image");
    if !image.exists() {
        let text = std::fs::read_to_string("/data/input.json").unwrap();
        write(db, &id, engine::json::parse(&text).unwrap());
        // Include committed WAL frames using Ontological's own image format.
        SqliteStore::open(db).unwrap().save_image(image).unwrap();
    }
    // Verify the image in a fresh store, even on the initial write.
    let mut restored = SqliteStore::open(Path::new("/data/restored.sqlite")).unwrap();
    assert!(restored.clone_image(image).unwrap());
    let engine = Engine::open(restored, [bundle()], Box::new(CaptureClock)).unwrap();
    let export = engine.export().unwrap();
    assert_eq!(export.environment.graph_id, id);
    let mut triples: Vec<_> = export
        .records
        .into_iter()
        .filter(|r| r.kind == "triple")
        .map(|r| r.value)
        .collect();
    triples.sort_by_cached_key(|t| t.canonical().unwrap());
    let text = Json::Array(triples).canonical().unwrap();
    assert_eq!(
        Digest::of(text.as_bytes()).as_str(),
        export.environment.lineage_id
    );
    println!("{text}");
}
