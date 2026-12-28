use serde_json::{Map, Value};

use crate::types::kind::Kinds;
use crate::types::mutation::{Act, Mutation, Step};
use crate::types::tie::Tie;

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
