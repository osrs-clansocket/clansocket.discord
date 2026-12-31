use std::collections::BTreeMap;

use serde_json::{Map, Value, json};

use crate::converters::kind::shown;
use crate::types::guild::{CATEGORIES, CHANNELS, Live};
use crate::types::kind::Kinds;

const ID: &str = "id";
const NAME: &str = "name";

fn text(row: &Value, key: &str) -> Option<String> {
    Some(row.get(key)?.as_str()?.to_string())
}

pub(crate) fn rights_of(
    kinds: &Kinds,
    live: &Live<'_>,
    refs: &BTreeMap<String, String>,
) -> (Vec<Value>, Vec<String>) {
    let (mut found, mut left) = (Vec::new(), Vec::new());
    let places = live.rows(CATEGORIES).iter().chain(live.rows(CHANNELS));
    for row in places {
        let channel = refs.get(row.text(ID));
        let held = shown(kinds, row.kind, &row.held);
        let held = held.get("rights").and_then(Value::as_array).cloned();
        for right in held.into_iter().flatten() {
            let id = text(&right, "targetId").unwrap_or_default();
            if text(&right, "targetType").as_deref() != Some("role") {
                let name = row.text(NAME);
                left.push(format!("the rights of the member {id} on {name}"));
                continue;
            }
            let role = refs.get(&id).cloned().unwrap_or(id);
            let mut entry = Map::new();
            entry.insert("channel".to_string(), json!(channel));
            entry.insert("role".to_string(), json!(role));
            for (from, to) in [("allowBits", "allow"), ("denyBits", "deny")] {
                let names = text(&right, from).filter(|names| !names.is_empty());
                entry.extend(names.map(|names| (to.to_string(), json!(names))));
            }
            if entry.len() > 2 {
                found.push(Value::Object(entry));
            }
        }
    }
    (found, left)
}
