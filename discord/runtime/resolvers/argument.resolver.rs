use std::collections::BTreeMap;

use crate::adapters::guild::Server;
use crate::resolvers::mutation::undone;
use crate::types::argument::{Ask, Order};
use crate::types::mutation_history::{Entry, Proposal, Undo};
use crate::types::refusal::Refusal;

impl Server<'_> {
    fn undone(&mut self, order: &Order, at_ms: u64) -> Result<Proposal, Refusal> {
        match undone(&self.journal.held()?) {
            Undo::Open(entry) => Ok(Proposal::known(entry)),
            Undo::Next {
                entry,
                parts,
                left,
                passed,
            } => Ok(Proposal {
                entry: Entry {
                    at_ms,
                    command: order.name.clone(),
                    reason: order.reason.clone(),
                    undoes: Some(entry.at_ms),
                    parts,
                },
                passed,
                left,
                deletes: BTreeMap::new(),
                ends: None,
                is_new: true,
                notes: Vec::new(),
                refs: None,
            }),
            Undo::Nothing { passed } => self.formerly(order, at_ms, passed),
        }
    }

    pub(crate) fn proposed(
        &mut self,
        order: &Order,
        at_ms: u64,
    ) -> Result<Option<Proposal>, Refusal> {
        let noun = order.noun.as_deref().unwrap_or_default();
        let place = order.place.as_deref();
        let mut deletes = BTreeMap::new();
        let (mut left, mut ends) = (Vec::new(), None);
        let (mut notes, mut refs) = (Vec::new(), None);
        let parts = match &order.ask {
            Ask::Create { kind, fields } => {
                vec![self.made(kind, fields, at_ms)?.into()]
            }
            Ask::Edit { id, fields } => match self.edited(noun, (id, place), fields, at_ms)? {
                Some(parts) => parts,
                None => return Ok(None),
            },
            Ask::Tie {
                name,
                is_set,
                fields,
            } => match self.tied(name, *is_set, fields)? {
                Some(mutation) => vec![mutation.into()],
                None => return Ok(None),
            },
            Ask::Delete { id, within } => {
                let (parts, inner) = self.deleted(noun, (id, place), within)?;
                deletes = inner;
                parts
            }
            Ask::Compare { words } => {
                let layered = self.layered(order, words, at_ms)?;
                refs = Some(layered.refs);
                (deletes, notes) = (layered.compared.deletes, layered.compared.notes);
                layered.compared.parts
            }
            Ask::Ticket { is_open, words } => {
                let parts = self.ticketed(*is_open, words, at_ms)?;
                if parts.is_empty() {
                    return Ok(None);
                }
                parts
            }
            Ask::Purge { words } => {
                let swept = self.purged(noun, place.unwrap_or_default(), words, at_ms)?;
                (left, ends) = (swept.left, swept.ends);
                swept.parts
            }
            Ask::List { .. } | Ask::Read { .. } | Ask::Show | Ask::Abandon { .. } => {
                return Ok(None);
            }
            Ask::Undo { .. } => return self.undone(order, at_ms).map(Some),
            Ask::Resume { entry } => {
                let held = self.journal.entries()?;
                let found = held.into_iter().find(|held| held.at_ms == *entry);
                let missing = || Refusal::of(format!("the journal holds no change {entry}"));
                return Ok(Some(Proposal::known(found.ok_or_else(missing)?)));
            }
        };
        Ok(Some(Proposal {
            entry: Entry {
                at_ms,
                command: order.name.clone(),
                reason: order.reason.clone(),
                undoes: None,
                parts,
            },
            passed: Vec::new(),
            left,
            deletes,
            ends,
            is_new: true,
            notes,
            refs,
        }))
    }
}
