use serde_json::{Map, Value, json};

use crate::converters::field::converted;
use crate::rules::field::sorted;
use crate::types::field::{Field, Form, Rights};

const NO_RIGHTS: &str = "0";
const SEPARATOR: &str = ",";

pub(crate) fn spoken(value: &Value, form: &Form) -> Option<String> {
    if let (Some(number), Form::Choice(words)) = (value.as_i64(), form) {
        let mut words = words.iter();
        let word = words.find(|(_, code)| number == **code);
        return Some(word.map_or_else(|| number.to_string(), |(word, _)| word.clone()));
    }
    match value {
        Value::String(word) => Some(word.clone()),
        Value::Array(words) if matches!(form, Form::Identities { .. } | Form::Permissions) => {
            let words: Option<Vec<&str>> = words.iter().map(Value::as_str).collect();
            Some(words?.join(SEPARATOR))
        }
        _ => serde_json::to_string(value).ok(),
    }
}

pub(crate) fn unsaid(field: &Field) -> Option<Value> {
    match field.form {
        _ if field.clears => Some(Value::Null),
        Form::Switch => Some(json!(false)),
        Form::Permissions => Some(json!(NO_RIGHTS)),
        Form::Identities { .. } => Some(json!([])),
        _ => None,
    }
}

pub(crate) fn record(
    asked: &Map<String, Value>,
    fields: &[Field],
    rights: &Rights,
) -> Option<Value> {
    let is_known = |name: &String| fields.iter().any(|field| &field.name == name);
    if !asked.keys().all(is_known) {
        return None;
    }
    let mut made = Map::new();
    for field in fields {
        let value = match asked.get(&field.name) {
            Some(value) if !value.is_null() => {
                Some(converted(field, &spoken(value, &field.form)?, None, rights).ok()?)
            }
            _ if field.required => return None,
            _ => unsaid(field),
        };
        match (value, &field.key, &field.form) {
            (Some(value), Some(key), _) => {
                made.insert(key.clone(), value);
            }
            (Some(Value::Object(mut parts)), None, _) => made.append(&mut parts),
            (_, None, Form::Record { fields, .. }) => {
                let keys = fields.iter().filter_map(|field| field.key.clone());
                made.extend(keys.map(|key| (key, Value::Null)));
            }
            _ => {}
        }
    }
    Some(Value::Object(made))
}

pub(crate) fn alone(made: Value, clears: bool) -> Option<Value> {
    let parts = made.as_object()?.values();
    match parts.filter(|value| !value.is_null()).count() {
        0 => clears.then_some(Value::Null),
        1 => Some(made),
        _ => None,
    }
}

fn bits(record: &Value, key: &str) -> u64 {
    let word = record.get(key).and_then(Value::as_str);
    word.and_then(|word| word.parse().ok()).unwrap_or_default()
}

pub(crate) fn is_disjoint(record: &Value, keys: &[String]) -> bool {
    let mut seen = 0;
    keys.iter().all(|key| {
        let bits = bits(record, key);
        let is_free = seen & bits == 0;
        seen |= bits;
        is_free
    })
}

fn is_single(records: &[Value], by: &str) -> bool {
    let named: Vec<_> = records.iter().map(|record| record.get(by)).collect();
    named
        .iter()
        .enumerate()
        .all(|(at, name)| !named[..at].contains(name))
}

fn taken(records: &mut [Value], held: Option<&Value>, form: &Form) {
    let Form::Records {
        by, takes, fields, ..
    } = form
    else {
        return;
    };
    let held: Vec<&Value> = held
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .collect();
    for record in records {
        let twin = held.iter().find(|held| held.get(by) == record.get(by));
        let (Some(twin), Some(record)) = (twin, record.as_object_mut()) else {
            continue;
        };
        if let Some((key, id)) = takes.as_ref().and_then(|key| Some((key, twin.get(key)?))) {
            record.entry(key.clone()).or_insert_with(|| id.clone());
        }
        for field in fields {
            let Some(key) = &field.key else { continue };
            if let Some(Value::Array(inner)) = record.get_mut(key) {
                taken(inner, twin.get(key), &field.form);
            }
        }
    }
}

pub(crate) fn records(
    word: &str,
    form: &Form,
    held: Option<&Value>,
    rights: &Rights,
) -> Option<Value> {
    let Form::Records {
        most,
        by,
        ordered,
        disjoint,
        fields,
        ..
    } = form
    else {
        return None;
    };
    let asked: Vec<Map<String, Value>> = serde_json::from_str(word).ok()?;
    let made: Option<Vec<Value>> = asked
        .iter()
        .map(|asked| record(asked, fields, rights))
        .collect();
    let mut made = made?;
    let is_whole = made.len() <= *most
        && is_single(&made, by)
        && made.iter().all(|record| is_disjoint(record, disjoint));
    if !is_whole {
        return None;
    }
    taken(&mut made, held, form);
    Some(Value::Array(if *ordered { made } else { sorted(made, by) }))
}
