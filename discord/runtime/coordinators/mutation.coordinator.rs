use execution::{Change, Standing};
use serde_json::{Map, Value, json};

use crate::builders::effect::thing_of;
use crate::converters::kind::shown;
use crate::orchestrators::mutation::apply;
use crate::readers::kind::{list, read};
use crate::resolvers::argument::{Proposal, Server};
use crate::types::argument::{Ask, Order, Refusal};
use crate::types::mutation::{Act, Entry};

const PARTED: &str = "E_PART";
const UNREAD: &str = "unread";
const COMMA: &str = ",";
const UNPREVIEWED: &str = "the preview names another change. Its --entry is";
const UNNAMED: &str = "--deletes leaves out";
const UNFINISHED: &str = "calls of the change are open. The command resume takes its --entry";

impl Server<'_> {
    fn shown(&mut self, entry: &Entry, id: &str) -> Map<String, Value> {
        let kinds = self.kinds;
        let [part] = entry.parts.as_slice() else {
            return Map::new();
        };
        let step = &part.mutation.step;
        let Some(kind) = kinds.named(&step.kind) else {
            return Map::new();
        };
        if step.act != Act::Create || kind.shows.is_empty() {
            return Map::new();
        }
        let thing = read(kinds, &mut self.client, &self.guild, &kind.routes, id);
        let held = match thing {
            Ok(thing) => thing.held,
            Err(fault) => return Map::from_iter([(UNREAD.to_string(), json!(fault.to_string()))]),
        };
        let shown = held.into_iter().filter(|(key, _)| kind.shows.contains(key));
        shown.collect()
    }

    pub fn answer(&mut self, order: &Order, at_ms: u64, is_free: bool) -> Result<Value, Refusal> {
        if let (Ask::List, Some(noun)) = (&order.ask, &order.noun) {
            let things = list(self.kinds, &mut self.client, &self.guild, noun)?;
            let rows = things
                .iter()
                .map(|thing| shown(self.kinds, thing.kind, &thing.held));
            return Ok(rows.collect());
        }
        let Some(proposal) = self.proposed(order, at_ms)? else {
            return Ok(json!({"dryRun": order.applies != Some(true), "changed": false}));
        };
        let entry = &proposal.entry;
        let plan = planned(&proposal);
        if !order.applies.unwrap_or(is_free) {
            return Ok(json!({"dryRun": true, "plan": plan}));
        }
        if !is_free {
            previewed(order, &proposal)?;
        }
        let change = apply(
            self.kinds,
            &mut self.client,
            &self.journal,
            &self.guild,
            entry,
        )?;
        let parts = 0..entry.parts.len();
        let ids: Vec<Option<String>> = parts
            .map(|at| change.answer(&thing_of(at)).map(ToString::to_string))
            .collect();
        let open = open(&change);
        let mut result = json!({"entry": entry.at_ms, "ids": ids, "open": open});
        if let ([Some(id)], Some(result)) = (ids.as_slice(), result.as_object_mut()) {
            result.insert("id".to_string(), json!(id));
            result.extend(self.shown(entry, id));
        }
        let data = json!({"dryRun": false, "plan": plan, "result": result});
        if open.is_empty() {
            return Ok(data);
        }
        let mut refusal = Refusal::of(format!("{} {UNFINISHED} {}", open.len(), entry.at_ms));
        if open.len() < change.plan.effects.len() {
            refusal.code = PARTED;
        }
        refusal.data = Some(data);
        Err(refusal)
    }
}

fn previewed(order: &Order, proposal: &Proposal) -> Result<(), Refusal> {
    if let (Ask::Undo { entry: named }, Some(undoes)) = (&order.ask, proposal.entry.undoes)
        && *named != Some(undoes)
    {
        return Err(Refusal::of(format!("{UNPREVIEWED} {undoes}")));
    }
    let named = match &order.ask {
        Ask::Delete { within, .. } => within.named.as_slice(),
        _ => &[],
    };
    let left = proposal.deletes.iter();
    let left = left.filter(|(id, _)| !named.contains(id));
    let left: Vec<String> = left.map(|(id, name)| format!("{name} ({id})")).collect();
    if left.is_empty() {
        return Ok(());
    }
    Err(Refusal::of(format!("{UNNAMED} {}", left.join(", "))))
}

fn planned(proposal: &Proposal) -> Value {
    let entry = &proposal.entry;
    let deletes: Vec<&str> = proposal.deletes.keys().map(String::as_str).collect();
    json!({
        "command": entry.command,
        "entry": (!proposal.is_new).then_some(entry.at_ms),
        "undoes": entry.undoes,
        "passed": proposal.passed,
        "left": proposal.left,
        "deletes": (!deletes.is_empty()).then(|| deletes.join(COMMA)),
        "parts": entry.parts,
    })
}

fn open(change: &Change) -> Vec<Value> {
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
