use std::path::absolute;

use serde_json::{Value, json};

use crate::adapters::guild::Server;
use crate::builders::reference::refs_of;
use crate::readers::file::filed;
use crate::types::argument::{Order, Words};
use crate::types::guild::{Command, Layout};
use crate::types::refusal::Refusal;
use crate::validators::guild::refused;

const CONFIG: &str = "config";
const ONLY: &str = "validateOnly";
const SWEEPS: &str = "allowDestructive";
const UNSWEPT: &str = "it deletes what the file leaves out. --allowDestructive admits that";
const YES: &str = "true";
pub(crate) const SEPARATOR: &str = "; ";

pub(crate) fn is_on(words: &Words, name: &str) -> bool {
    words.get(name).is_some_and(|word| word == YES)
}

impl<'held> Server<'held> {
    pub(crate) fn asked(&self, order: &Order) -> Result<(&'held Layout, &'held Command), Refusal> {
        let layout = self.kinds.layout.as_ref();
        let layout = layout.ok_or_else(|| Refusal::of("no layout is declared"))?;
        let command = layout.command(&order.name);
        let command = command.ok_or_else(|| Refusal::of(format!("no command {}", order.name)))?;
        Ok((layout, command))
    }

    pub(crate) fn checked(
        &self,
        (layout, command): (&Layout, &Command),
        words: &Words,
    ) -> Result<(Value, String), Refusal> {
        let path = words.get(CONFIG).map_or("", String::as_str);
        let file = filed(path)?;
        if command.sweeps && !is_on(words, SWEEPS) {
            return Err(Refusal::of(format!("{}: {UNSWEPT}", command.name)));
        }
        let kept = refs_of(&self.kept()?);
        let faults = refused((self.kinds, layout), command, (&file, &kept));
        if !faults.is_empty() {
            let faults = faults.join(SEPARATOR);
            return Err(Refusal::of(format!("{path} is refused: {faults}")));
        }
        let path = absolute(path).map(|path| path.to_string_lossy().to_string());
        Ok((file, path.unwrap_or_default()))
    }

    pub(crate) fn only_checked(
        &self,
        order: &Order,
        words: &Words,
    ) -> Result<Option<Value>, Refusal> {
        if !is_on(words, ONLY) {
            return Ok(None);
        }
        let (_, path) = self.checked(self.asked(order)?, words)?;
        Ok(Some(json!({"valid": true, "configPath": path})))
    }
}
