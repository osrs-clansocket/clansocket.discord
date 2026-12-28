use serde_json::{Map, Value, json};

use crate::types::field::{Field, Form, Rights};
use crate::types::kind::{Kind, Kinds};

const ID: &str = "id";
const KIND: &str = "kind";
const FIRST: &str = "primary_color";
const SEPARATOR: &str = ",";

fn named(held: &Value, rights: &Rights) -> Option<String> {
    let mut bits: u64 = held.as_str()?.parse().ok()?;
    let mut words = Vec::new();
    for (name, place) in rights {
        let bit = 1_u64.checked_shl(*place)?;
        if bits & bit != 0 {
            words.push(name.as_str());
            bits &= !bit;
        }
    }
    (bits == 0).then(|| words.join(SEPARATOR))
}

fn parts(fields: &[Field], held: &Map<String, Value>, rights: &Rights) -> Value {
    let rows = fields.iter().filter_map(|field| {
        let value = match (&field.key, &field.form) {
            (Some(key), _) => said(field, held.get(key)?, rights),
            (None, Form::Record { fields, .. }) => parts(fields, &field.spread(held), rights),
            (None, _) => return None,
        };
        (!value.is_null()).then(|| (field.name.clone(), value))
    });
    Value::Object(rows.collect())
}

pub(crate) fn said(field: &Field, held: &Value, rights: &Rights) -> Value {
    let word = match (&field.form, held) {
        (Form::Permissions, held) => named(held, rights).map(Value::String),
        (Form::Bit(bit), held) => held.as_u64().map(|bits| json!(bits & bit != 0)),
        (Form::Colours, held) => held
            .get(FIRST)
            .and_then(Value::as_u64)
            .map(|colour| json!(format!("#{colour:06X}"))),
        (Form::Choice(words), held) => {
            let mut words = words.iter();
            let found = words.find(|(_, code)| Some(**code) == held.as_i64());
            found.map(|(word, _)| json!(word))
        }
        (Form::Record { fields, .. }, Value::Object(held)) => Some(parts(fields, held, rights)),
        (Form::Records { fields, .. }, Value::Array(rows)) => {
            let rows = rows.iter().filter_map(Value::as_object);
            Some(rows.map(|row| parts(fields, row, rights)).collect())
        }
        _ => None,
    };
    word.unwrap_or_else(|| held.clone())
}

pub(crate) fn shown(kinds: &Kinds, kind: &Kind, held: &Map<String, Value>) -> Value {
    let mut row = Map::new();
    row.insert(ID.to_string(), held.get(ID).cloned().unwrap_or_default());
    row.insert(KIND.to_string(), json!(kind.name));
    for field in kinds.fields_of(kind) {
        let value = field.key.as_ref().and_then(|key| held.get(key));
        if let Some(value) = value {
            row.insert(field.name.clone(), said(field, value, &kinds.rights));
        }
    }
    let all = Value::Object(held.clone());
    for (name, place) in &kind.tells {
        let value = all.pointer(place).cloned();
        row.insert(name.clone(), value.unwrap_or_default());
    }
    Value::Object(row)
}
