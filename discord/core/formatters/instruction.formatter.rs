use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Value, json};

use crate::formatters::field::expected;
use crate::grammars::instruction::{Shape, shape_of};
use crate::resolvers::instruction::names;
use crate::types::kind::Kinds;

const PROGRAM: &str = "csdiscord";
const TYPE: &str = "type";
const SHARED: [(&str, &str, &str); 9] = [
    ("apply", "true or false", "whether the change is made"),
    ("dry", "true or false", "whether the change is shown alone"),
    ("reason", "a text", "why the change is made"),
    (
        "guild",
        "an id of digits",
        "the server, in place of the set one",
    ),
    (
        "pretty",
        "true or false",
        "whether the answer stands on several lines",
    ),
    ("id", "an id of digits", "the thing the command names"),
    (
        "entry",
        "a whole number",
        "the change its preview or answer names",
    ),
    (
        "cascade",
        "true or false",
        "whether the things inside go as well",
    ),
    (
        "deletes",
        "ids of digits with commas between them",
        "the things the preview deletes",
    ),
];

fn row(name: &str, takes: &str, is_required: bool, says: &str) -> Value {
    json!({"name": name, "takes": takes, "required": is_required, "says": says})
}

fn flags(kinds: &Kinds, shape: &Shape<'_>) -> Vec<Value> {
    let types = shape.types.join(", ");
    let types = (!types.is_empty()).then(|| {
        row(
            TYPE,
            &format!("one of {types}"),
            true,
            "the kind of the new thing",
        )
    });
    let needed: BTreeSet<&str> = shape.needed.iter().map(String::as_str).collect();
    let shared = SHARED.map(|(name, takes, says)| (name, (takes, says)));
    let shared = BTreeMap::from(shared);
    let rows = shape.flags.iter().filter_map(|flag| {
        let place = shape.place.filter(|field| field.name == flag.name);
        if let Some(field) = place.or(shape.fields.get(flag.name).copied()) {
            let takes = expected(&field.form, &kinds.rights);
            let is_needed = flag.required || needed.contains(flag.name);
            return Some(row(flag.name, &takes, is_needed, &field.says));
        }
        let (takes, says) = shared.get(flag.name)?;
        Some(row(flag.name, takes, flag.required, says))
    });
    types.into_iter().chain(rows).collect()
}

#[must_use]
pub fn described(kinds: &Kinds, name: &str) -> Option<Value> {
    let shape = shape_of(kinds, name)?;
    let flags = flags(kinds, &shape);
    let needed = flags.iter().filter(|flag| flag["required"] == json!(true));
    let needed = needed.filter_map(|flag| flag["name"].as_str());
    let needed: Vec<String> = needed.map(|name| format!(" --{name} <{name}>")).collect();
    let needed = needed.concat();
    Some(json!({
        "name": name,
        "usage": format!("{PROGRAM} {name}{needed}"),
        "changes": shape.changes,
        "flags": flags,
    }))
}

#[must_use]
pub fn tree(kinds: &Kinds) -> Value {
    let names = names(kinds);
    names
        .iter()
        .filter_map(|name| described(kinds, name))
        .collect()
}
