use std::collections::BTreeMap;
use std::path::PathBuf;

use serde_json::Value;

use crate::adapters::request::Client;
use crate::builders::identity::numbered;
use crate::builders::mutation::{create, edit};
use crate::builders::thread::opened;
use crate::builders::tie;
use crate::converters::tie::valued;
use crate::readers::file;
use crate::readers::image;
use crate::readers::kind::{Thing, housed, read, rooted};
use crate::readers::tie::{needed, standing};
use crate::resolvers::mutation::undone;
use crate::storage::mutation::Journal;
use crate::types::argument::{Ask, Order, Words};
use crate::types::refusal::Refusal;
use crate::types::kind::{Kind, Kinds};
use crate::types::mutation::{Mutation, Part};
use crate::types::mutation_history::{Entry, Undo};
use crate::types::notice::Notices;

const OR: &str = " or ";

pub struct Server<'held> {
    pub kinds: &'held Kinds,
    pub client: Client,
    pub journal: Journal,
    pub guild: String,
    pub beside: PathBuf,
    pub notices: Notices,
}

pub(crate) struct Proposal {
    pub(crate) entry: Entry,
    pub(crate) passed: Vec<u64>,
    pub(crate) left: Vec<String>,
    pub(crate) deletes: BTreeMap<String, String>,
    pub(crate) ends: Option<(String, String)>,
    pub(crate) is_new: bool,
    pub(crate) notes: Vec<String>,
    pub(crate) refs: Option<Value>,
}

impl Proposal {
    fn known(entry: Entry) -> Self {
        Self {
            entry,
            passed: Vec::new(),
            left: Vec::new(),
            deletes: BTreeMap::new(),
            ends: None,
            is_new: false,
            notes: Vec::new(),
            refs: None,
        }
    }
}

impl<'held> Server<'held> {
    pub(crate) fn thing(
        &mut self,
        noun: &str,
        id: &str,
        place: Option<&str>,
    ) -> Result<Thing<'held>, Refusal> {
        let kinds = self.kinds;
        let mut alike = kinds.rows.iter().filter(|kind| kind.noun == noun);
        let first = alike.next();
        let first = first.ok_or_else(|| Refusal::of(format!("no kind is a {noun}")))?;
        let id = if first.sole { &self.guild } else { id };
        let thing = read(
            kinds,
            &mut self.client,
            &self.guild,
            &first.routes,
            (id, place),
        )?;
        if thing.kind.noun == noun {
            return Ok(thing);
        }
        let name = &thing.kind.name;
        Err(Refusal::of(format!("{id} is a {name} and no {noun}")))
    }

    fn edited(
        &mut self,
        noun: &str,
        (id, place): (&str, Option<&str>),
        words: &Words,
        at_ms: u64,
    ) -> Result<Option<Vec<Part>>, Refusal> {
        let kinds = self.kinds;
        let Thing { kind, mut held } = self.thing(noun, id, place)?;
        let words = image::given(&self.client, kinds, kind, words)?;
        let is_asked = |name: &str| words.contains_key(name);
        image::former(&self.client, kinds, kind, &mut held, is_asked);
        Ok(edit(kinds, kind, &held, &words)?.map(|mut mutation| {
            numbered(kinds, kind, &mut mutation.step, at_ms);
            opened(kind, mutation, &held)
        }))
    }

    pub(crate) fn placed(&mut self, kind: &Kind, made: &Mutation) -> Result<(), Refusal> {
        if kind.under.is_empty() {
            return Ok(());
        }
        let parent = rooted(&mut self.client, &self.guild, &made.step.fields)?;
        if parent.is_some_and(|parent| kind.under.contains(&parent)) {
            return Ok(());
        }
        let places = kind.under.iter().filter_map(|code| self.kinds.coded(*code));
        let places: Vec<&str> = places.map(|kind| kind.name.as_str()).collect();
        let (name, places) = (&kind.name, places.join(OR));
        Err(Refusal::of(format!("a {name} stands under {places} alone")))
    }

    fn tied(
        &mut self,
        name: &str,
        is_set: bool,
        words: &Words,
    ) -> Result<Option<Mutation>, Refusal> {
        let kinds = self.kinds;
        let row = kinds.tied(name);
        let row = row.ok_or_else(|| Refusal::of(format!("no kind {name}")))?;
        let values = valued(kinds, row, words, is_set)?;
        needed(&mut self.client, &self.guild, row, &values)?;
        let held = standing(kinds, &mut self.client, &self.guild, row, &values)?;
        Ok(tie::proposed(kinds, row, is_set, &values, held.as_ref()))
    }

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
                let found = self.kinds.named(kind);
                let kind = found.ok_or_else(|| Refusal::of(format!("no kind {kind}")))?;
                let words = image::given(&self.client, self.kinds, kind, fields)?;
                let words = file::named(self.kinds, kind, words)?;
                let mut made = create(self.kinds, kind, &words)?;
                numbered(self.kinds, kind, &mut made.step, at_ms);
                let place = kind.place.as_ref();
                let place = place.and_then(|key| made.step.fields.get(key)?.as_str());
                housed(&mut self.client, &self.guild, kind, place)?;
                self.placed(kind, &made)?;
                vec![made.into()]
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
