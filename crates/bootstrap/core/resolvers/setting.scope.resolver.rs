use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Map, Value};

use crate::resolvers::setting::{joined, matches};

const CLOSED: &str = "the declaration opens this key to no such scope";

pub type Opens = BTreeMap<String, BTreeSet<String>>;

pub fn opened(
    (layer, path): (&Value, &str),
    scope: &str,
    opens: &Opens,
    closed: &mut Vec<String>,
) -> Option<Value> {
    let mut held = opens.iter();
    if held.any(|(pattern, scopes)| scopes.contains(scope) && matches(pattern, path)) {
        return Some(layer.clone());
    }
    let Some(fields) = layer.as_object().filter(|fields| !fields.is_empty()) else {
        closed.push(format!("{path}: {CLOSED}: {scope}"));
        return None;
    };
    let mut admitted = Map::new();
    for (key, value) in fields {
        let inner = joined(path, key);
        if let Some(value) = opened((value, &inner), scope, opens, closed) {
            admitted.insert(key.clone(), value);
        }
    }
    (!admitted.is_empty()).then_some(Value::Object(admitted))
}
