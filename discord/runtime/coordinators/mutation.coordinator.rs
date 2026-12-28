use serde_json::{Value, json};

use crate::adapters::guild::Server;
use crate::builders::effect::thing_of;
use crate::builders::notice::changed;
use crate::formatters::mutation::{open, planned};
use crate::orchestrators::mutation::apply;
use crate::storage::reference::{follow, keep};
use crate::types::argument::{Ask, Order};
use crate::types::refusal::Refusal;
use crate::validators::mutation::previewed;
use crate::writers::notice::posted;

const UNFINISHED: &str = "calls of the change are open. The command resume takes its --entry";

impl Server<'_> {
    pub fn answer(&mut self, order: &Order, at_ms: u64, is_free: bool) -> Result<Value, Refusal> {
        if let Ask::Abandon { entry } = &order.ask {
            return self.abandoned(order, *entry, (at_ms, order.applies.unwrap_or(is_free)));
        }
        if let (Ask::List { words }, Some(noun)) = (&order.ask, &order.noun) {
            return self.rows_of(noun, order.place.as_deref(), words);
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
            return self.row_of(noun);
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
