use std::collections::BTreeMap;
use std::path::{Path, absolute};

use durability::{Rights, replace};
use execution::Change;
use serde_json::Value;

use crate::builders::effect::thing_of;
use crate::builders::reference::renewed;
use crate::readers::reference::{kept, place_of};
use crate::types::fault::Fault;
use crate::types::mutation_history::Entry;

pub(crate) fn keep(beside: &Path, guild: &str, refs: &Value) -> Result<(), Fault> {
    let unkept = |reason: String| Fault::Unkept { reason };
    let path = absolute(place_of(beside, guild)).map_err(|error| unkept(error.to_string()))?;
    let text = format!("{refs:#}\n");
    replace(&path, &text, Rights::Closed).map_err(|error| unkept(error.to_string()))
}

pub(crate) fn follow(
    (beside, guild): (&Path, &str),
    entry: &Entry,
    change: &Change,
) -> Result<(), Fault> {
    let held = kept(beside, guild)?;
    if held.is_null() {
        return Ok(());
    }
    let parts = 0..entry.parts.len();
    let answers = parts.filter_map(|at| {
        let answer = change.answer(&thing_of(at))?;
        Some((at, answer.to_string()))
    });
    let answers: BTreeMap<usize, String> = answers.collect();
    match renewed(&held, entry, &answers) {
        Some(refs) => keep(beside, guild, &refs),
        None => Ok(()),
    }
}
