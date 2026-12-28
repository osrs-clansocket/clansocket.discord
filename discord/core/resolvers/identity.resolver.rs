use std::collections::BTreeMap;

use serde_json::{Map, Value, json};

use crate::converters::identity::made_at;
use crate::types::mutation::{Act, Step};
use crate::types::mutation_history::Entry;

const APART_MS: u64 = 10_000;

fn is_alike(held: Option<&Value>, asked: Option<&Value>) -> bool {
    let text = |value: Option<&Value>| value.filter(|value| **value != json!("")).cloned();
    text(held).unwrap_or_default() == text(asked).unwrap_or_default()
}

pub(crate) fn made_since(things: &[Value], step: &Step, at_ms: u64, by: &str) -> Vec<String> {
    let name = step.fields.get(by);
    let since = at_ms.saturating_sub(APART_MS);
    let named = things.iter().filter(|thing| is_alike(thing.get(by), name));
    let ids = named.filter_map(|thing| thing.get("id")?.as_str());
    ids.filter(|id| made_at(id).is_some_and(|made| made >= since))
        .map(ToString::to_string)
        .collect()
}

pub(crate) fn made(
    entry: &Entry,
    answer: impl Fn(usize) -> Option<String>,
) -> BTreeMap<String, String> {
    let parts = entry.parts.iter().enumerate();
    let ids = parts.filter_map(|(at, part)| Some((part.replaces.clone()?, answer(at)?)));
    ids.collect()
}

fn renamed(value: &Value, ids: &BTreeMap<String, String>) -> Value {
    match value {
        Value::String(text) => Value::String(ids.get(text).unwrap_or(text).clone()),
        Value::Array(rows) => rows.iter().map(|row| renamed(row, ids)).collect(),
        Value::Object(rows) => Value::Object(all(rows, ids)),
        Value::Null | Value::Bool(_) | Value::Number(_) => value.clone(),
    }
}

fn all(rows: &Map<String, Value>, ids: &BTreeMap<String, String>) -> Map<String, Value> {
    let rows = rows.iter();
    rows.map(|(key, value)| (key.clone(), renamed(value, ids)))
        .collect()
}

#[must_use]
pub(crate) fn settled(step: &Step, ids: &BTreeMap<String, String>) -> Step {
    let id = step.id.as_ref();
    let is_kept = step.act == Act::Delete;
    let taken = id.map(|id| ids.get(id).filter(|_| !is_kept).unwrap_or(id).clone());
    Step {
        act: step.act,
        kind: step.kind.clone(),
        id: taken,
        fields: all(&step.fields, ids),
        apart: all(&step.apart, ids),
    }
}
