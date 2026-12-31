use serde_json::{Map, Value};

use crate::types::field::{Field, Form};

fn part(fields: &[Field], held: &Map<String, Value>) -> Map<String, Value> {
    let mut kept = Map::new();
    for field in fields {
        match (&field.key, &field.form) {
            (Some(key), form) => {
                if let Some(value) = held.get(key) {
                    kept.insert(key.clone(), reduced(form, value));
                }
            }
            (None, Form::Record { fields, .. }) => {
                kept.append(&mut part(fields, &field.spread(held)));
            }
            (None, _) => {}
        }
    }
    kept
}

pub(crate) fn sorted(mut records: Vec<Value>, by: &str) -> Vec<Value> {
    records.sort_by_key(|record| record.get(by).map(ToString::to_string));
    records
}

pub(crate) fn reduced(form: &Form, held: &Value) -> Value {
    match (form, held) {
        (Form::Record { fields, .. }, Value::Object(held)) => Value::Object(part(fields, held)),
        (
            Form::Records {
                by,
                ordered,
                fields,
                ..
            },
            Value::Array(held),
        ) => {
            let records = held
                .iter()
                .filter_map(Value::as_object)
                .map(|record| Value::Object(part(fields, record)))
                .collect();
            Value::Array(if *ordered {
                records
            } else {
                sorted(records, by)
            })
        }
        (_, held) => held.clone(),
    }
}

pub(crate) fn former(field: &Field, held: &Map<String, Value>) -> Option<Value> {
    let value = field.key.as_ref().and_then(|key| held.get(key));
    match value {
        Some(value) => Some(reduced(&field.form, value)),
        None => field.clears.then_some(Value::Null),
    }
}

fn holds(records: &Value, key: &str, id: &Value) -> bool {
    let mut records = records.as_array().into_iter().flatten();
    records.any(|record| record.get(key) == Some(id))
}

pub(crate) fn restored(form: &Form, former: Value, standing: &Value) -> Value {
    let Form::Records {
        takes: Some(key),
        makes: false,
        ..
    } = form
    else {
        return former;
    };
    let Value::Array(mut records) = former else {
        return former;
    };
    for record in &mut records {
        let Some(record) = record.as_object_mut() else {
            continue;
        };
        if record.get(key).is_some_and(|id| !holds(standing, key, id)) {
            record.remove(key);
        }
    }
    Value::Array(records)
}
