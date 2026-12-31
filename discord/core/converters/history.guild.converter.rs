use std::collections::BTreeSet;

use execution::Change;
use serde_json::{Value, json};

use crate::converters::disclosure::{disclosed, veil};
use crate::types::history_guild::Row;
use crate::types::mutation::{Act, Step};
use crate::types::mutation_history::Entry;

const NAME: &str = "name";
const SHOWN: usize = 3;

fn step_of(step: &Step) -> String {
    let act = match step.act {
        Act::Create => "create",
        Act::Edit => "edit",
        Act::Delete => "delete",
    };
    let name = step.fields.get(NAME).and_then(Value::as_str);
    let name = name.or(step.id.as_deref()).unwrap_or_default();
    format!("{act} {} {name}", step.kind).trim_end().to_string()
}

fn steps_of(entry: &Entry) -> String {
    let steps = entry.parts.iter().take(SHOWN);
    let mut steps: Vec<String> = steps.map(|part| step_of(&part.mutation.step)).collect();
    let left = entry.parts.len() - steps.len();
    steps.extend((left > 0).then(|| format!("{left} more")));
    steps.join(", ")
}

pub(crate) fn entered(entry: &Entry, change: Option<&Change>) -> Row {
    let left = change.map(Change::left);
    let left = left.map(|left| left.iter().map(|effect| effect.says.clone()).collect());
    let mut left: Vec<String> = left.unwrap_or_else(|| vec!["no call was made".to_string()]);
    let given = entry.undoes.filter(|_| entry.is_given_up());
    if given.is_some() {
        left.clear();
    }
    let says = given.map(|former| format!("the undo of {former} is given up"));
    let mut parts = entry.parts.iter();
    Row {
        at_ms: entry.at_ms,
        command: entry.command.clone(),
        reason: entry.reason.as_deref().map(veil),
        says: veil(&says.unwrap_or_else(|| steps_of(entry))),
        open: left.len() as u64,
        body: disclosed(&json!({"parts": entry.parts, "open": left})),
        undoes: entry.undoes.filter(|_| given.is_none()),
        has_inverse: parts.any(|part| part.mutation.inverse.is_some()),
        is_undone: false,
    }
}

pub(crate) fn latest(mut rows: Vec<Row>, limit: usize) -> Vec<Row> {
    let whole = rows.iter().filter(|row| row.open == 0);
    let gone: BTreeSet<u64> = whole.filter_map(|row| row.undoes).collect();
    for row in &mut rows {
        row.is_undone = gone.contains(&row.at_ms);
    }
    rows.sort_by_key(|row| std::cmp::Reverse(row.at_ms));
    rows.truncate(limit);
    rows
}
