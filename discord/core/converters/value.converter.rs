use serde_json::{Value, json};

use crate::types::field::{Field, Form};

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
