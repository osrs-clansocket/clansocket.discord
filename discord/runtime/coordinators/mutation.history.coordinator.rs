use serde_json::{Value, json};

use crate::adapters::guild::Server;
use crate::readers::history::pasts;
use crate::resolvers::mutation::{gone, undone};
use crate::types::argument::Order;
use crate::types::history::Past;
use crate::types::mutation_history::{Entry, Undo};
use crate::types::refusal::Refusal;

const UNDO: &str = "undo";
const UNHELD: &str = "no change holds back an undo";
const AHEAD: &str = "the next change to undo is another one. Its --entry is";
const UNTRIED: &str = "the undo of this change was not tried";

impl Server<'_> {
    pub(crate) fn formerly_open(&self) -> Result<Vec<Past>, Refusal> {
        let mut held = pasts(&self.beside, &self.guild)?;
        let mut gone = gone(&self.journal.held()?);
        gone.extend(held.iter().filter_map(|row| row.undoes));
        held.retain(|row| row.command != UNDO && !gone.contains(&row.at_ms));
        Ok(held)
    }

    pub(crate) fn abandoned(
        &self,
        order: &Order,
        former: u64,
        (at_ms, applies): (u64, bool),
    ) -> Result<Value, Refusal> {
        let held = self.journal.held()?;
        let is_tried = |at_ms: &u64| held.iter().any(|row| row.entry.undoes == Some(*at_ms));
        let next = match undone(&held) {
            Undo::Open(entry) => entry.undoes,
            Undo::Next { entry, .. } => Some(entry.at_ms),
            Undo::Nothing { .. } => {
                let open = self.formerly_open()?;
                let open = open.iter().rev().filter(|row| row.inverse.is_some());
                let open: Vec<u64> = open.map(|row| row.at_ms).collect();
                open.iter()
                    .find(|at_ms| is_tried(at_ms))
                    .or(open.first())
                    .copied()
            }
        };
        let next = next.ok_or_else(|| Refusal::of(UNHELD))?;
        if next != former {
            return Err(Refusal::of(format!("{AHEAD} {next}")));
        }
        if !is_tried(&former) {
            return Err(Refusal::of(UNTRIED));
        }
        let plan = json!({"command": order.name, "abandons": former});
        if !applies {
            return Ok(json!({"dryRun": true, "plan": plan}));
        }
        self.journal.keep(&Entry {
            at_ms,
            command: order.name.clone(),
            reason: order.reason.clone(),
            undoes: Some(former),
            parts: Vec::new(),
        })?;
        Ok(json!({"dryRun": false, "plan": plan, "result": {"entry": at_ms}}))
    }
}
