use execution::{Change, Standing};
use serde_json::{Map, Value, json};

use crate::builders::effect::thing_of;
use crate::builders::notice::changed;
use crate::converters::image::told;
use crate::converters::kind::shown;
use crate::orchestrators::mutation::apply;
use crate::readers::guild::list;
use crate::readers::kind::{facts, read};
use crate::resolvers::argument::{Proposal, Server};
use crate::resolvers::mutation::undone;
use crate::storage::reference::{follow, keep};
use crate::types::argument::{Ask, Order};
use crate::types::refusal::Refusal;
use crate::types::mutation::Act;
use crate::types::mutation_history::{Entry, Undo};
use crate::writers::notice::posted;

const UNREAD: &str = "unread";
const COMMA: &str = ",";
const DELETES: &str = "deletes";
const UNPREVIEWED: &str = "the preview names another change. Its --entry is";
const BORDERS: [&str; 2] = ["oldest", "newest"];
const UNBOUND: &str = "the deletion has no undo. Its preview names";
const UNNAMED: &str = "--deletes leaves out";
const UNHELD: &str = "no change holds back an undo";
const AHEAD: &str = "the next change to undo is another one. Its --entry is";
const UNTRIED: &str = "the undo of this change was not tried";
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
        let thing = read(
            kinds,
            &mut self.client,
            &self.guild,
            &kind.routes,
            (id, None),
        );
        let held = match thing {
            Ok(thing) => thing.held,
            Err(fault) => return Map::from_iter([(UNREAD.to_string(), json!(fault.to_string()))]),
        };
        let shown = held.into_iter().filter(|(key, _)| kind.shows.contains(key));
        shown.collect()
    }

    fn abandoned(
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

    pub fn answer(&mut self, order: &Order, at_ms: u64, is_free: bool) -> Result<Value, Refusal> {
        if let Ask::Abandon { entry } = &order.ask {
            return self.abandoned(order, *entry, (at_ms, order.applies.unwrap_or(is_free)));
        }
        if let (Ask::List { words }, Some(noun)) = (&order.ask, &order.noun) {
            let of = (noun.as_str(), order.place.as_deref(), words);
            let listed = list(self.kinds, &mut self.client, &self.guild, of)?;
            let things = listed.things.iter();
            let rows = things.map(|thing| shown(self.kinds, thing.kind, &thing.held));
            let rows: Value = rows.collect();
            if listed.is_whole {
                let (unread, more) = (listed.unread, listed.more);
                return Ok(json!({"rows": rows, UNREAD: unread, "more": more}));
            }
            return Ok(rows);
        }
        if let Ask::Compare { words } = &order.ask
            && let Some(checked) = self.only_checked(order, words)?
        {
            return Ok(checked);
        }
        if let Ask::Read { words } = &order.ask {
            return self.read(order, words, at_ms, order.applies.unwrap_or(is_free));
        }
        if let (Ask::Show, Some(noun)) = (&order.ask, &order.noun) {
            let thing = self.thing(noun, "", None)?;
            let mut row = shown(self.kinds, thing.kind, &thing.held);
            if let Some(row) = row.as_object_mut() {
                row.extend(facts(&mut self.client, &thing, &self.guild)?);
            }
            return Ok(row);
        }
        let Some(proposal) = self.proposed(order, at_ms)? else {
            return Ok(json!({"dryRun": order.applies != Some(true), "changed": false}));
        };
        let entry = &proposal.entry;
        let plan = planned(&proposal);
        if entry.parts.is_empty() {
            return Ok(
                json!({"dryRun": order.applies != Some(true), "changed": false, "plan": plan}),
            );
        }
        if !order.applies.unwrap_or(is_free) {
            return Ok(json!({"dryRun": true, "plan": plan}));
        }
        if !is_free {
            previewed(order, &proposal)?;
        }
        if let Some(refs) = &proposal.refs {
            keep(&self.beside, &self.guild, refs)?;
        }
        let change = apply(
            self.kinds,
            &mut self.client,
            &self.journal,
            &self.guild,
            entry,
        )?;
        follow((&self.beside, &self.guild), entry, &change)?;
        let parts = 0..entry.parts.len();
        let ids: Vec<Option<String>> = parts
            .map(|at| change.answer(&thing_of(at)).map(ToString::to_string))
            .collect();
        let open = open(&change);
        let notice = changed(self.kinds, entry, (&ids, &open), &self.notices.brand);
        let audit = posted(&mut self.client, &self.notices, &notice);
        let mut result = json!({"entry": entry.at_ms, "ids": ids, "open": open, "audit": audit});
        if let ([Some(id)], Some(result)) = (ids.as_slice(), result.as_object_mut()) {
            result.insert("id".to_string(), json!(id));
            result.extend(self.shown(entry, id));
        }
        let data = json!({"dryRun": false, "plan": plan, "result": result});
        if open.is_empty() {
            return Ok(data);
        }
        let message = format!("{} {UNFINISHED} {}", open.len(), entry.at_ms);
        if open.len() < change.plan.effects.len() {
            return Err(Refusal::parted(message, data));
        }
        let mut refusal = Refusal::of(message);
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
    let named: Vec<&str> = match &order.ask {
        Ask::Delete { within, .. } => within.named.iter().map(String::as_str).collect(),
        Ask::Compare { words } => {
            let word = words.get(DELETES).map_or("", String::as_str);
            word.split(COMMA).map(str::trim).collect()
        }
        _ => Vec::new(),
    };
    if let (Ask::Purge { words }, Some((oldest, newest))) = (&order.ask, &proposal.ends)
        && !BORDERS.iter().all(|word| words.contains_key(*word))
    {
        return Err(Refusal::of(format!(
            "{UNBOUND} --oldest {oldest} --newest {newest}"
        )));
    }
    let left = proposal.deletes.iter();
    let left = left.filter(|(id, _)| !named.contains(&id.as_str()));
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
        "notes": proposal.notes,
        "deletes": (!deletes.is_empty()).then(|| deletes.join(COMMA)),
        "oldest": proposal.ends.as_ref().map(|(oldest, _)| oldest),
        "newest": proposal.ends.as_ref().map(|(_, newest)| newest),
        "parts": told(&json!(entry.parts)),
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
