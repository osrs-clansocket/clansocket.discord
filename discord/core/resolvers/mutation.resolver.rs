use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Map, Value};

use crate::types::mutation::{Act, Entry, Held, Mutation, Part, Step, Undo};

pub(crate) fn made(
    entry: &Entry,
    answer: impl Fn(usize) -> Option<String>,
) -> BTreeMap<String, String> {
    let parts = entry.parts.iter().enumerate();
    let ids = parts.filter_map(|(at, part)| Some((part.replaces.clone()?, answer(at)?)));
    ids.collect()
}

fn renamed(value: &Value, ids: &BTreeMap<String, String>) -> Value {
    match value {
        Value::String(text) => Value::String(ids.get(text).unwrap_or(text).clone()),
        Value::Array(rows) => rows.iter().map(|row| renamed(row, ids)).collect(),
        Value::Object(rows) => Value::Object(all(rows, ids)),
        Value::Null | Value::Bool(_) | Value::Number(_) => value.clone(),
    }
}

fn all(rows: &Map<String, Value>, ids: &BTreeMap<String, String>) -> Map<String, Value> {
    let rows = rows.iter();
    rows.map(|(key, value)| (key.clone(), renamed(value, ids)))
        .collect()
}

#[must_use]
pub(crate) fn settled(step: &Step, ids: &BTreeMap<String, String>) -> Step {
    let id = step.id.as_ref();
    let is_kept = step.act == Act::Delete;
    let taken = id.map(|id| ids.get(id).filter(|_| !is_kept).unwrap_or(id).clone());
    Step {
        act: step.act,
        kind: step.kind.clone(),
        id: taken,
        fields: all(&step.fields, ids),
        apart: all(&step.apart, ids),
    }
}

fn reversed(row: &Held) -> (Vec<Part>, Vec<String>) {
    let entry = &row.entry;
    let id = |at: usize| row.stood.get(at).and_then(|stood| stood.made.clone());
    let ids = made(entry, id);
    let mut taken: Vec<usize> = Vec::new();
    let mut parts = Vec::new();
    let mut left = Vec::new();
    for (at, part) in entry.parts.iter().enumerate().rev() {
        if !row.stood.get(at).is_some_and(|stood| stood.is_begun) {
            continue;
        }
        let step = &part.mutation.step;
        let Some(inverse) = &part.mutation.inverse else {
            let id = step.id.clone().or_else(|| id(at)).unwrap_or_default();
            left.push(format!("{} {id}", step.kind));
            continue;
        };
        let mut inverse = settled(inverse, &ids);
        let is_again = inverse.act == Act::Create;
        if !is_again {
            inverse.id = inverse.id.or_else(|| id(at));
        }
        let is_ground = |later: &usize| entry.parts[*later].grounds.contains(&at);
        let grounds = taken.iter().enumerate();
        let grounds = grounds.filter(|(_, later)| is_ground(later));
        let grounds = grounds.map(|(place, _)| place).collect();
        parts.push(Part {
            replaces: is_again.then(|| step.id.clone()).flatten(),
            names: part.names.clone().filter(|_| is_again),
            mutation: Mutation {
                step: inverse,
                inverse: None,
                lost: Vec::new(),
            },
            grounds,
        });
        taken.push(at);
    }
    (parts, left)
}

fn is_standing(row: &Held) -> bool {
    row.entry.is_given_up() || row.stood.iter().any(|stood| stood.is_begun)
}

#[must_use]
pub fn gone(held: &[Held]) -> BTreeSet<u64> {
    let rows = held.iter().filter(|row| is_standing(row));
    rows.filter_map(|row| row.entry.undoes).collect()
}

#[must_use]
pub fn undone(held: &[Held]) -> Undo {
    let mut gone = BTreeSet::new();
    let mut passed = Vec::new();
    for row in held.iter().rev().filter(|row| is_standing(row)) {
        let entry = &row.entry;
        if let Some(former) = entry.undoes {
            if !row.is_whole && !entry.is_given_up() && !gone.contains(&former) {
                return Undo::Open(entry.clone());
            }
            gone.insert(former);
            continue;
        }
        if gone.contains(&entry.at_ms) {
            continue;
        }
        let (parts, left) = reversed(row);
        if parts.is_empty() {
            passed.push(entry.at_ms);
            continue;
        }
        return Undo::Next {
            entry: entry.clone(),
            parts,
            left,
            passed,
        };
    }
    Undo::Nothing { passed }
}
