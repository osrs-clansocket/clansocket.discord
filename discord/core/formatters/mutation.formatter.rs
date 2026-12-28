use execution::{Change, Standing};
use serde_json::{Value, json};

use crate::converters::image::told;
use crate::types::mutation_history::Proposal;

const COMMA: &str = ",";

pub(crate) fn planned(proposal: &Proposal) -> Value {
    let entry = &proposal.entry;
    let deletes: Vec<&str> = proposal.deletes.keys().map(String::as_str).collect();
    json!({
        "command": entry.command,
        "entry": (!proposal.is_new).then_some(entry.at_ms),
        "undoes": entry.undoes,
        "passed": proposal.passed,
        "left": proposal.left,
        "notes": proposal.notes,
        "deletes": (!deletes.is_empty()).then(|| deletes.join(COMMA)),
        "oldest": proposal.ends.as_ref().map(|(oldest, _)| oldest),
        "newest": proposal.ends.as_ref().map(|(_, newest)| newest),
        "parts": told(&json!(entry.parts)),
    })
}

pub(crate) fn open(change: &Change) -> Vec<Value> {
    let left = change.left();
    let rows = left
        .iter()
        .map(|effect| match change.standing(&effect.identity) {
            Standing::Failed(reason) => json!({"says": effect.says, "failed": reason}),
            Standing::Uncertain(reason) => json!({"says": effect.says, "unsure": reason}),
            Standing::Untried | Standing::Done(_) => json!({"says": effect.says}),
        });
    rows.collect()
}
