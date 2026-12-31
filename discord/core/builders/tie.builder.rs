use serde_json::{Map, Value};

use crate::converters::field::converted;
use crate::converters::record::is_disjoint;
use crate::converters::value::{spoken, unsaid};
use crate::types::argument::Words;
use crate::types::fault::Fault;
use crate::types::field::Form;
use crate::types::guild::Layout;
use crate::types::kind::Kinds;
use crate::types::mutation::{Act, Mutation, Step};
use crate::types::tie::Tie;

const OR: &str = " or ";
const ROLE: &str = "role";
const RIGHTS: [&str; 2] = ["allow", "deny"];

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

pub(crate) fn right(
    kinds: &Kinds,
    layout: &Layout,
    row: &Map<String, Value>,
    (channel, role): (&str, &str),
) -> Result<Map<String, Value>, Vec<Fault>> {
    let tie = kinds.tied(&layout.right).ok_or_else(|| {
        vec![Fault::Declaration {
            reason: format!("no relation {}", layout.right),
        }]
    })?;
    let places = [("channel", channel), ("target", role), ("targetType", ROLE)];
    let places = places.map(|(name, word)| (name.to_string(), word.to_string()));
    let mut words = Words::from(places);
    for name in RIGHTS {
        let value = row.get(name).filter(|value| !value.is_null());
        if let Some(word) = value.and_then(|value| spoken(value, &Form::Permissions)) {
            words.insert(name.to_string(), word);
        }
    }
    valued(kinds, tie, &words, true)
}

#[must_use]
pub fn proposed(
    kinds: &Kinds,
    tie: &Tie,
    is_set: bool,
    values: &Map<String, Value>,
    held: Option<&Map<String, Value>>,
) -> Option<Mutation> {
    let step = |act, fields| Step {
        act,
        kind: tie.name.clone(),
        id: None,
        fields,
        apart: Map::new(),
    };
    let keys = kinds.rows(&tie.places).filter_map(|row| row.key.as_ref());
    let keys: Vec<&String> = keys.collect();
    let places = values.iter().filter(|(key, _)| keys.contains(key));
    let places: Map<String, Value> = places
        .map(|(key, value)| (key.clone(), value.clone()))
        .collect();
    let former: Option<Map<String, Value>> =
        held.map(|held| places.clone().into_iter().chain(held.clone()).collect());
    let is_same = if is_set {
        former.as_ref() == Some(values)
    } else {
        former.is_none()
    };
    if is_same {
        return None;
    }
    let made = if is_set {
        step(Act::Create, values.clone())
    } else {
        step(Act::Delete, places.clone())
    };
    Some(Mutation {
        step: made,
        inverse: Some(match former {
            Some(former) => step(Act::Create, former),
            None => step(Act::Delete, places),
        }),
        lost: Vec::new(),
    })
}
