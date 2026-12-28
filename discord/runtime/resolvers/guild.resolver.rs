use serde_json::{Value, json};

use crate::adapters::guild::Server;
use crate::builders::guild::Making;
use crate::builders::reference::matched;
use crate::resolvers::guild_file::{SEPARATOR, is_on};
use crate::types::argument::{Order, Words};
use crate::types::guild::{Compared, Given};
use crate::types::refusal::Refusal;

const SKIPS: &str = "skipDelete";

pub(crate) struct Layered {
    pub(crate) compared: Compared,
    pub(crate) refs: Value,
}

impl Server<'_> {
    pub(crate) fn layered(
        &mut self,
        order: &Order,
        words: &Words,
        at_ms: u64,
    ) -> Result<Layered, Refusal> {
        let kinds = self.kinds;
        let (layout, command) = self.asked(order)?;
        let (file, _) = self.checked((layout, command), words)?;
        let live = self.live(layout, &file)?;
        let refs = matched(&file, &live, &self.kept()?);
        let (server, notes) = self.pictured(&live, &file)?;
        let mut all = Given {
            server,
            sweeps: command.sweeps,
            keeps: is_on(words, SKIPS),
            at_ms,
            ..Given::default()
        };
        self.told(layout, (&file, &refs, &live), &mut all)?;
        let compared = |all: &Given| {
            let making = Making::of((kinds, layout), &live, (&file, refs.clone()), all);
            let made = making.compared();
            made.map_err(|faults| Refusal::of(faults.join(SEPARATOR)))
        };
        let mut made = compared(&all)?;
        if !made.deletes.is_empty() {
            all.contents = self.contents(&live, &made);
            made = compared(&all)?;
        }
        made.notes.extend(notes);
        Ok(Layered {
            compared: made,
            refs: json!(refs),
        })
    }
}
