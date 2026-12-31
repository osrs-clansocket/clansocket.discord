use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::Value;

const ROW_KEY: &str = "label";
const ANY: &str = "*";
pub const ROOT: &str = "";
const UNANSWERED: &str = "no declared answer admits this contribution";
const WIDENED: &str = "the declared answer admits only the shipped values or fewer";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Combination {
    Nearest,
    Union,
    Lower,
    Higher,
    Subset,
}

pub type Answers = BTreeMap<String, Combination>;

fn keyed(row: &Value) -> Option<&str> {
    row.get(ROW_KEY).and_then(Value::as_str)
}

fn rows(shipped: &mut Vec<Value>, layer: &[Value]) {
    let mut at: BTreeMap<String, usize> = shipped
        .iter()
        .enumerate()
        .filter_map(|(index, held)| keyed(held).map(|key| (key.to_string(), index)))
        .collect();
    for row in layer {
        let key = keyed(row).unwrap_or_default().to_string();
        if let Some(&index) = at.get(&key) {
            shipped[index] = row.clone();
        } else {
            at.insert(key, shipped.len());
            shipped.push(row.clone());
        }
    }
}

fn nearest(shipped: &mut Value, layer: &Value) {
    match (shipped, layer) {
        (Value::Array(shipped), Value::Array(layer))
            if !layer.is_empty() && layer.iter().all(|row| keyed(row).is_some()) =>
        {
            rows(shipped, layer);
        }
        (shipped, layer) => *shipped = layer.clone(),
    }
}

#[must_use]
pub fn matches(pattern: &str, path: &str) -> bool {
    pattern == path
        || (pattern.split('.').count() == path.split('.').count()
            && pattern
                .split('.')
                .zip(path.split('.'))
                .all(|(want, have)| want == ANY || want == have))
}

fn answer(answers: &Answers, path: &str) -> Option<Combination> {
    answers
        .iter()
        .filter(|(pattern, _)| matches(pattern, path))
        .min_by_key(|(pattern, _)| pattern.split('.').filter(|part| *part == ANY).count())
        .map(|(_, combination)| *combination)
}

fn inherited(answers: &Answers, path: &str) -> Option<Combination> {
    let mut at = path;
    loop {
        if let Some(found) = answer(answers, at) {
            return Some(found);
        }
        if at == ROOT {
            return None;
        }
        at = at.rfind('.').map_or(ROOT, |cut| &at[..cut]);
    }
}

#[must_use]
pub fn joined(path: &str, key: &str) -> String {
    if path.is_empty() {
        key.to_string()
    } else {
        format!("{path}.{key}")
    }
}

fn combined(combination: Combination, shipped: &mut Value, layer: &Value) -> Option<&'static str> {
    match (combination, &mut *shipped, layer) {
        (Combination::Nearest, shipped, layer) => {
            nearest(shipped, layer);
            None
        }
        (Combination::Union | Combination::Lower | Combination::Higher, Value::Null, layer) => {
            *shipped = layer.clone();
            None
        }
        (Combination::Union, Value::Array(held), Value::Array(layer)) => {
            for row in layer {
                if !held.contains(row) {
                    held.push(row.clone());
                }
            }
            None
        }
        (Combination::Lower, Value::Number(held), Value::Number(layer)) => {
            if layer.as_f64() < held.as_f64() {
                *held = layer.clone();
            }
            None
        }
        (Combination::Higher, Value::Number(held), Value::Number(layer)) => {
            if layer.as_f64() > held.as_f64() {
                *held = layer.clone();
            }
            None
        }
        (Combination::Subset, Value::Array(held), Value::Array(layer))
            if layer.iter().all(|row| held.contains(row)) =>
        {
            held.clone_from(layer);
            None
        }
        (Combination::Subset, _, _) => Some(WIDENED),
        _ => Some(UNANSWERED),
    }
}

pub fn composed(
    shipped: &mut Value,
    layer: &Value,
    path: &str,
    answers: &Answers,
    conflicts: &mut Vec<String>,
) {
    let descends = layer.is_object() && (shipped.is_object() || shipped.is_null());
    if let Some(combination) =
        answer(answers, path).filter(|found| !(descends && *found == Combination::Nearest))
    {
        if let Some(reason) = combined(combination, shipped, layer) {
            conflicts.push(format!("{path}: {reason}"));
        }
        return;
    }
    if let Value::Object(fields) = layer {
        if shipped.is_null() {
            *shipped = Value::Object(serde_json::Map::new());
        }
        if let Value::Object(held) = shipped {
            for (key, value) in fields {
                let entry = held.entry(key.clone()).or_insert(Value::Null);
                composed(entry, value, &joined(path, key), answers, conflicts);
            }
            return;
        }
    }
    match inherited(answers, path) {
        Some(Combination::Nearest) => nearest(shipped, layer),
        _ => conflicts.push(format!("{path}: {UNANSWERED}")),
    }
}
