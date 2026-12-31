use serde_json::{Value, json};

use crate::converters::identity::made_id;
use crate::types::field::Form;
use crate::types::kind::{Kind, Kinds};
use crate::types::mutation::{Act, Step};

const ENFORCED: &str = "enforce_nonce";

fn named(value: &mut Value, form: &Form, at_ms: u64, count: &mut u64) {
    let (Value::Array(rows), Form::Records { fields, .. }) = (value, form) else {
        return;
    };
    let id = match form {
        Form::Records {
            takes, makes: true, ..
        } => takes.as_ref(),
        _ => None,
    };
    for row in rows.iter_mut().filter_map(Value::as_object_mut) {
        if let Some(key) = id.filter(|key| !row.contains_key(*key)) {
            row.insert(key.clone(), json!(made_id(at_ms, *count)));
            *count += 1;
        }
        for field in fields {
            if let Some(inner) = field.key.as_ref().and_then(|key| row.get_mut(key)) {
                named(inner, &field.form, at_ms, count);
            }
        }
    }
}

pub(crate) fn numbered(kinds: &Kinds, kind: &Kind, step: &mut Step, at_ms: u64) {
    numbered_from(kinds, kind, step, (at_ms, 0));
}

pub(crate) fn numbered_from(
    kinds: &Kinds,
    kind: &Kind,
    step: &mut Step,
    (at_ms, from): (u64, u64),
) {
    let mut count = from;
    if let Some(mark) = kind.marks.as_ref().filter(|_| step.act == Act::Create) {
        step.fields
            .insert(mark.clone(), json!(made_id(at_ms, count)));
        step.fields.insert(ENFORCED.to_string(), json!(true));
    }
    for field in kinds.fields_of(kind) {
        let value = field.key.as_ref().and_then(|key| step.fields.get_mut(key));
        if let Some(value) = value {
            named(value, &field.form, at_ms, &mut count);
        }
    }
}
