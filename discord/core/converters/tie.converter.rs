use serde_json::{Map, Value};

use crate::converters::field::converted;
use crate::converters::record::is_disjoint;
use crate::converters::value::unsaid;
use crate::types::argument::Words;
use crate::types::fault::Fault;
use crate::types::kind::Kinds;
use crate::types::tie::Tie;

const OR: &str = " or ";

pub(crate) fn valued(
    kinds: &Kinds,
    tie: &Tie,
    words: &Words,
    is_set: bool,
) -> Result<Map<String, Value>, Vec<Fault>> {
    let missing = |name: &str| Fault::Missing {
        kind: tie.name.clone(),
        name: name.to_string(),
    };
    let mut faults = Vec::new();
    let mut values = Map::new();
    let body = if is_set { tie.fields.as_slice() } else { &[] };
    for field in kinds.rows(&tie.places).chain(kinds.rows(body)) {
        let value = match words.get(&field.name) {
            Some(word) => converted(field, word, None, &kinds.rights).map(Some),
            None if field.required => Err(missing(&field.name)),
            None => Ok(unsaid(field)),
        };
        match (value, &field.key) {
            (Ok(Some(value)), Some(key)) => {
                values.insert(key.clone(), value);
            }
            (Ok(_), _) => {}
            (Err(fault), _) => faults.push(fault),
        }
    }
    let is_empty = !tie.some.iter().any(|name| words.contains_key(name));
    if is_set && !tie.some.is_empty() && is_empty {
        faults.push(missing(&tie.some.join(OR)));
    }
    let held = Value::Object(values);
    if !is_disjoint(&held, &tie.some) {
        faults.push(Fault::Unfit {
            name: tie.some.join(OR),
            expects: "each right in one of them".to_string(),
            got: "a right in both".to_string(),
        });
    }
    match held {
        Value::Object(values) if faults.is_empty() => Ok(values),
        _ => Err(faults),
    }
}
