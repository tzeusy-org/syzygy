// One engine lineage holds the historical key index and all supported captures.
// Only the host can publish the next image, after checking the restored rows.
use super::CaptureClock;
use engine::snapshot::Exported;
use engine::store::Store;
use engine::{Bundle, Digest, Engine, Json, NewEnvironment};
use sqlitestore::SqliteStore;
use std::{collections::BTreeSet, path::Path, sync::Arc};

const GRAPH: &str = "trajectory:study:0.2";
const ASSERT: &str = "assert-with-support";
const WITHDRAW: &str = "revise-support";

fn bundle() -> Arc<dyn Bundle> {
    let rules = include_str!("/rules.json");
    let doc = format!(
        r#"{{"format":"1","name":"trajectory-0.2","classes":[],
        "predicates":[],"unlisted":"accept","rules":{rules},"constraints":[]}}"#
    );
    Arc::new(engine::document::read(doc.as_bytes()).unwrap())
}

fn field<'a>(value: &'a Json, name: &str) -> &'a Json {
    value.get(name).unwrap()
}

fn records<'a>(state: &'a Exported, kind: &'static str) -> impl Iterator<Item = &'a Json> {
    state
        .records
        .iter()
        .filter(move |r| r.kind == kind)
        .map(|r| &r.value)
}

fn assertions(state: &Exported) -> impl Iterator<Item = &Json> {
    records(state, "admission")
        .map(|a| field(a, "command"))
        .filter(|c| field(c, "intent").as_str() == Some(ASSERT))
}

fn record(command: &Json) -> &Json {
    field(field(command, "input"), "record")
}

fn capture(request: &Json) -> &Json {
    request
        .get("capture")
        .or_else(|| request.get("withdraw"))
        .unwrap()
}

fn lookup<'a>(state: &'a Exported, request: &Json) -> Option<&'a Json> {
    assertions(state).find(|c| capture(record(c)) == capture(request))
}

fn supports<'a>(state: &'a Exported, source: &'a Json) -> impl Iterator<Item = &'a Json> {
    records(state, "support").filter(move |s| field(s, "source") == source)
}

fn facts(state: &Exported) -> BTreeSet<String> {
    records(state, "triple")
        .map(|t| t.canonical().unwrap())
        .collect()
}

fn fingerprint(mut triples: Vec<Json>) -> Json {
    triples.sort_by_cached_key(|t| t.canonical().unwrap());
    let bytes = Json::Array(triples).canonical().unwrap();
    Digest::of(bytes.as_bytes()).as_str().into()
}

fn binding<'a>(state: &'a Exported, claim: &Json) -> Option<&'a Json> {
    let input = field(claim, "input");
    records(state, "key-binding").find(|b| {
        field(b, "rule") == field(input, "rule") && field(b, "key") == field(input, "key")
    })
}

// The source revision is unique to this capture. Never read by filtering
// subjects of the union graph: a durable subject can occur in many captures.
fn read(state: &Exported, request: &Json) -> Vec<Json> {
    let command = lookup(state, request).unwrap();
    let source = field(command, "source");
    let saved = record(command);
    let rows: Vec<_> = supports(state, source)
        .map(|s| field(s, "triple").clone())
        .collect();
    assert_eq!(&fingerprint(rows.clone()), field(saved, "digest"));
    let facts = facts(state);
    assert!(rows.iter().all(|t| facts.contains(&t.canonical().unwrap())));
    for claim in field(saved, "keys").as_array().unwrap() {
        assert_eq!(
            field(binding(state, claim).unwrap(), "entity"),
            field(claim, "entity")
        );
    }
    if let Some(input) = request.get("triples") {
        assert_eq!(source, field(request, "source"));
        assert_eq!(field(saved, "keys"), field(request, "keys"));
        assert_eq!(
            field(saved, "digest"),
            &fingerprint(input.as_array().unwrap().to_vec())
        );
    }
    rows
}

fn submit(
    engine: &Engine<SqliteStore>,
    state: &Exported,
    request: &Json,
    intent: &str,
    metadata: Json,
    operations: Vec<Json>,
    checks: Vec<Json>,
) {
    let id = format!("{intent}:{}", capture(request).as_str().unwrap());
    let graph: Json = GRAPH.into();
    let lineage: Json = state.environment.lineage_id.as_str().into();
    let command = Json::object([
        ("graph_id", graph.clone()),
        ("lineage_id", lineage.clone()),
        ("command_id", id.as_str().into()),
        ("bundle", "latest".into()),
        ("intent", intent.into()),
        ("source", field(request, "source").clone()),
        ("input", Json::object([("record", metadata)])),
    ]);
    engine.submit(&command, &"trajectory:study".into()).unwrap();
    let proposal = Json::object([
        ("command_id", id.into()),
        (
            "base_seq",
            state.positions.application_sequence.to_string().into(),
        ),
        ("operations", Json::Array(operations)),
        ("preconditions", Json::Array(checks)),
    ]);
    let decision = engine.commit(&graph, &lineage, &proposal).unwrap();
    assert_eq!(
        field(&decision.to_json(), "state").as_str(),
        Some("committed")
    );
}

fn issuer(claim: &Json) -> &Json {
    field(
        &field(field(claim, "input"), "key").as_array().unwrap()[0],
        "iri",
    )
}

fn admit(engine: &Engine<SqliteStore>, state: &Exported, request: &Json) {
    let source = field(request, "source");
    let keys = field(request, "keys");
    let claims = keys.as_array().unwrap();
    for prior in assertions(state) {
        assert_ne!(field(prior, "source"), source);
        // A snapshot used as an issuer is strictly local, in either arrival order.
        assert!(!claims.iter().any(|k| issuer(k) == capture(record(prior))));
        assert!(!field(record(prior), "keys")
            .as_array()
            .unwrap()
            .iter()
            .any(|k| issuer(k) == capture(request)));
    }
    let mut checks = Vec::new();
    for claim in claims {
        let input = field(claim, "input");
        let expected = if binding(state, claim).is_some() {
            "key-held"
        } else {
            "key-absent"
        };
        let precondition = Json::object([
            ("rule", field(input, "rule").clone()),
            ("key", field(input, "key").clone()),
            ("entity", field(claim, "entity").clone()),
        ]);
        checks.push(Json::object([(expected, precondition)]));
    }
    let facts = facts(state);
    let mut ops = Vec::new();
    let rows = field(request, "triples").as_array().unwrap();
    for row in rows {
        if !facts.contains(&row.canonical().unwrap()) {
            ops.push(Json::object([(
                "add-triple",
                Json::object([("triple", row.clone())]),
            )]));
        }
        let support = Json::object([("triple", row.clone()), ("source", source.clone())]);
        ops.push(Json::object([("add-support", support)]));
    }
    let metadata = Json::object([
        ("capture", capture(request).clone()),
        ("keys", keys.clone()),
        ("digest", fingerprint(rows.to_vec())),
    ]);
    submit(engine, state, request, ASSERT, metadata, ops, checks);
}

fn withdraw(engine: &Engine<SqliteStore>, state: &Exported, request: &Json) {
    let source = field(request, "source");
    assert_eq!(field(lookup(state, request).unwrap(), "source"), source);
    read(state, request);
    let mut ops = Vec::new();
    for support in supports(state, source) {
        let removal = Json::object([
            ("source", source.clone()),
            ("triple", field(support, "triple").clone()),
            ("added_seq", field(support, "added_seq").clone()),
        ]);
        ops.push(Json::object([("remove-support", removal)]));
    }
    let empty = Json::object([(
        "revision-emptied",
        Json::object([("source", source.clone())]),
    )]);
    submit(
        engine,
        state,
        request,
        WITHDRAW,
        request.clone(),
        ops,
        vec![empty],
    );
}

fn restore(path: &str, image: &Path, sequence: u64) -> Engine<SqliteStore> {
    let bundle = bundle();
    let lineage_id = bundle.digest().as_str().to_string();
    let mut db = SqliteStore::open(Path::new(path)).unwrap();
    if sequence == 0 {
        let new = NewEnvironment {
            graph_id: GRAPH.into(),
            lineage_id,
            synthetic: false,
        };
        let engine = Engine::create(db, new, [bundle.clone()], Box::new(CaptureClock)).unwrap();
        engine.set_latest(&bundle.digest().as_str().into()).unwrap();
        return engine;
    }
    assert!(db.clone_image(image).unwrap());
    let engine = Engine::open(db, [bundle], Box::new(CaptureClock)).unwrap();
    let state = engine.export().unwrap();
    assert_eq!(state.environment.graph_id, GRAPH);
    assert_eq!(state.environment.lineage_id, lineage_id);
    assert_eq!(state.positions.application_sequence, sequence);
    engine
}

pub fn run() {
    let text = std::fs::read_to_string("/data/input.json").unwrap();
    let input = engine::json::parse(&text).unwrap();
    let request = field(&input, "request");
    let sequence = field(&input, "sequence")
        .as_str()
        .unwrap()
        .parse::<u64>()
        .unwrap();
    let db = "/data/index.sqlite";
    let engine = restore(db, Path::new("/data/previous.run.image"), sequence);
    let before = engine.export().unwrap();
    let withdrawing = request.get("withdraw").is_some();
    if withdrawing {
        withdraw(&engine, &before, request);
    } else if request.get("triples").is_some() && lookup(&before, request).is_none() {
        admit(&engine, &before, request);
    } else {
        println!(
            "{}",
            Json::Array(read(&before, request)).canonical().unwrap()
        );
        return;
    }
    drop(engine);
    let image = Path::new("/data/next.run.image");
    SqliteStore::open(Path::new(db))
        .unwrap()
        .save_image(image)
        .unwrap();
    let after = restore("/data/restored.sqlite", image, sequence + 1)
        .export()
        .unwrap();
    if withdrawing {
        assert!(supports(&after, field(request, "source")).next().is_none());
        assert!(records(&before, "key-binding").eq(records(&after, "key-binding")));
        let supported = records(&after, "support")
            .map(|s| field(s, "triple").canonical().unwrap())
            .collect();
        assert_eq!(facts(&after), supported);
        println!("[]");
    } else {
        println!(
            "{}",
            Json::Array(read(&after, request)).canonical().unwrap()
        );
    }
}
