use std::collections::BTreeSet;

use serde_json::Value;

use crate::resolvers::identity::{made, settled};
use crate::types::mutation::{Act, Mutation, Part};
use crate::types::mutation_history::{Held, Undo};

const PLACE: &str = "channel_id";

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

pub(crate) fn sent_before(held: &[Held], names: &str, channel: &str) -> Option<String> {
    for row in held.iter().rev() {
        let ids = made(&row.entry, |at| row.stood.get(at)?.made.clone());
        for (part, stood) in row.entry.parts.iter().zip(&row.stood) {
            let step = settled(&part.mutation.step, &ids);
            let is_there = step.fields.get(PLACE).and_then(Value::as_str) == Some(channel);
            if is_there && stood.made.is_some() && part.names.as_deref() == Some(names) {
                return stood.made.clone();
            }
        }
    }
    None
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
