use serde_json::{Value, json};

use crate::converters::image::told;

const HOOKS: &str = "/webhooks/";
const TOKEN: &str = "token";
const LEFT_OUT: &str = "(left out: it opens a webhook)";

pub(crate) fn veil(text: &str) -> String {
    if text.contains(HOOKS) {
        LEFT_OUT.to_string()
    } else {
        text.to_string()
    }
}

fn veiled(value: &Value) -> Value {
    match value {
        Value::String(text) => json!(veil(text)),
        Value::Array(rows) => rows.iter().map(veiled).collect(),
        Value::Object(rows) => {
            let rows = rows.iter().map(|(key, row)| {
                let is_key = key == TOKEN && !row.is_null();
                let row = if is_key { json!(LEFT_OUT) } else { veiled(row) };
                (key.clone(), row)
            });
            Value::Object(rows.collect())
        }
        Value::Null | Value::Bool(_) | Value::Number(_) => value.clone(),
    }
}

pub(crate) fn disclosed(value: &Value) -> Value {
    veiled(&told(value))
}
