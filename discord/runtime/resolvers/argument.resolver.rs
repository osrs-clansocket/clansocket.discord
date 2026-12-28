use std::collections::BTreeMap;

use serde_json::Value;

use crate::adapters::request::Client;
use crate::builders::mutation::{create, edit, opened};
use crate::builders::removal::delete;
use crate::builders::tie;
use crate::converters::tie::valued;
use crate::readers::kind::{Thing, content, inside, read, rooted};
use crate::readers::tie::{needed, standing};
use crate::resolvers::mutation::undone;
use crate::storage::mutation::Journal;
use crate::types::argument::{Ask, Order, Refusal, Within, Words};
use crate::types::kind::{Kind, Kinds};
use crate::types::mutation::{Content, Entry, Mutation, Part, Undo};

const NAME: &str = "name";
const ID: &str = "id";
const SEPARATOR: &str = "; ";
const OR: &str = " or ";
const NOTHING: &str = "nothing to undo";
const CONTAINING: &str = "it holds";
const TAKEN: &str = "The word --cascade deletes them as well";

pub struct Server<'held> {
    pub kinds: &'held Kinds,
    pub client: Client,
    pub journal: Journal,
    pub guild: String,
}

pub(crate) struct Proposal {
    pub(crate) entry: Entry,
    pub(crate) passed: Vec<u64>,
    pub(crate) left: Vec<String>,
    pub(crate) deletes: BTreeMap<String, String>,
    pub(crate) is_new: bool,
}

impl Proposal {
    fn known(entry: Entry) -> Self {
        Self {
            entry,
            passed: Vec::new(),
            left: Vec::new(),
            deletes: BTreeMap::new(),
            is_new: false,
        }
    }
}

type Removal = (Vec<Part>, BTreeMap<String, String>);

fn text(thing: &Thing<'_>, key: &str) -> String {
    let value = thing.held.get(key).and_then(Value::as_str);
    value.unwrap_or_default().to_string()
}

impl<'held> Server<'held> {
    fn thing(&mut self, noun: &str, id: &str) -> Result<Thing<'held>, Refusal> {
        let kinds = self.kinds;
        let mut alike = kinds.kinds.iter().filter(|kind| kind.noun == noun);
        let routes = alike.next().map(|kind| kind.routes.as_str());
        let routes = routes.ok_or_else(|| Refusal::of(format!("no kind is a {noun}")))?;
        let thing = read(kinds, &mut self.client, &self.guild, routes, id)?;
        if thing.kind.noun == noun {
            return Ok(thing);
        }
        let name = &thing.kind.name;
        Err(Refusal::of(format!("{id} is a {name} and no {noun}")))
    }

    fn removal(&mut self, thing: &Thing<'_>, id: &str) -> Result<Mutation, Refusal> {
        let content = content(&mut self.client, thing, &self.guild, id)?;
        Ok(delete(self.kinds, thing.kind, &thing.held, content)?)
    }

    fn deleted(&mut self, noun: &str, id: &str, within: &Within) -> Result<Removal, Refusal> {
        let thing = self.thing(noun, id)?;
        if !thing.kind.kept {
            let alone = self.removal(&thing, id)?;
            return Ok((vec![alone.into()], BTreeMap::new()));
        }
        let held = content(&mut self.client, &thing, &self.guild, id)?;
        if held != Content::Empty && !within.is_taken {
            let lost = delete(self.kinds, thing.kind, &thing.held, held)?.lost;
            let lost = lost.join(SEPARATOR);
            return Err(Refusal::of(format!(
                "{noun} {id} stays: {CONTAINING} {lost}. {TAKEN}"
            )));
        }
        let mut parts: Vec<Part> = Vec::new();
        let mut deletes = BTreeMap::new();
        if held != Content::Empty {
            for inner in inside(self.kinds, &mut self.client, &thing, &self.guild, id)? {
                let id = text(&inner, ID);
                parts.push(self.removal(&inner, &id)?.into());
                deletes.insert(id, text(&inner, NAME));
            }
        }
        let own = delete(self.kinds, thing.kind, &thing.held, Content::Empty)?;
        parts.push(Part {
            mutation: own,
            grounds: (0..parts.len()).collect(),
            replaces: None,
        });
        Ok((parts, deletes))
    }

    fn placed(&mut self, kind: &Kind, made: &Mutation) -> Result<(), Refusal> {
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

    fn undone(&self, order: &Order, at_ms: u64) -> Result<Proposal, Refusal> {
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
                is_new: true,
            }),
            Undo::Nothing { passed } if passed.is_empty() => Err(Refusal::of(NOTHING)),
            Undo::Nothing { passed } => Err(Refusal::of(format!(
                "{NOTHING}: the changes {passed:?} have no inverse"
            ))),
        }
    }

    pub(crate) fn proposed(
        &mut self,
        order: &Order,
        at_ms: u64,
    ) -> Result<Option<Proposal>, Refusal> {
        let noun = order.noun.as_deref().unwrap_or_default();
        let mut deletes = BTreeMap::new();
        let parts = match &order.ask {
            Ask::Create { kind, fields } => {
                let found = self.kinds.named(kind);
                let kind = found.ok_or_else(|| Refusal::of(format!("no kind {kind}")))?;
                let made = create(self.kinds, kind, fields)?;
                self.placed(kind, &made)?;
                vec![made.into()]
            }
            Ask::Edit { id, fields } => {
                let thing = self.thing(noun, id)?;
                match edit(self.kinds, thing.kind, &thing.held, fields)? {
                    Some(mutation) => opened(thing.kind, mutation, &thing.held),
                    None => return Ok(None),
                }
            }
            Ask::Tie {
                name,
                is_set,
                fields,
            } => match self.tied(name, *is_set, fields)? {
                Some(mutation) => vec![mutation.into()],
                None => return Ok(None),
            },
            Ask::Delete { id, within } => {
                let (parts, inner) = self.deleted(noun, id, within)?;
                deletes = inner;
                parts
            }
            Ask::List => return Ok(None),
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
            left: Vec::new(),
            deletes,
            is_new: true,
        }))
    }
}
