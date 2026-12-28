use serde_json::{Value, json};

use crate::types::field::Rights;
use crate::types::section::Fit;

const SPELLED: [&str; 3] = ["permissions", "allow", "deny"];

fn names(bits: u64, rights: &Rights) -> Vec<&String> {
    let is_held = |place: &u32| {
        let bit = 1_u64.checked_shl(*place);
        bit.is_some_and(|bit| bits & bit != 0)
    };
    let held = rights.iter().filter(|(_, place)| is_held(place));
    held.map(|(name, _)| name).collect()
}

pub(crate) fn spelled(value: Value, rights: &Rights) -> Value {
    match value {
        Value::Array(rows) => rows.into_iter().map(|row| spelled(row, rights)).collect(),
        Value::Object(rows) => {
            let rows = rows.into_iter().map(|(key, value)| {
                let bits = value.as_str().and_then(|text| text.parse::<u64>().ok());
                let value = match bits.filter(|_| SPELLED.contains(&key.as_str())) {
                    Some(bits) => json!({"bits": value, "names": names(bits, rights)}),
                    None => spelled(value, rights),
                };
                (key, value)
            });
            Value::Object(rows.collect())
        }
        Value::Null | Value::Bool(_) | Value::Number(_) | Value::String(_) => value,
    }
}

pub(crate) fn masked(mut value: Value, secrets: &[String]) -> Value {
    for row in value.as_array_mut().into_iter().flatten() {
        for key in secrets {
            if let Some(secret) = row.get_mut(key) {
                *secret = Value::Null;
            }
        }
    }
    value
}

pub(crate) fn fitting(value: Value, fit: Option<&Fit>) -> Value {
    match (value, fit) {
        (Value::Array(rows), Some(fit)) => {
            let is_fit = |row: &Value| (row.get(&fit.key) == Some(&fit.value)) == fit.is;
            rows.into_iter().filter(is_fit).collect()
        }
        (value, _) => value,
    }
}
