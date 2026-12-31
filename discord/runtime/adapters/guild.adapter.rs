use std::path::PathBuf;

use serde_json::Value;

use crate::adapters::request::Client;
use crate::readers::kind::{Thing, read, rooted};
use crate::readers::reference;
use crate::storage::mutation::Journal;
use crate::types::kind::{Kind, Kinds};
use crate::types::mutation::Mutation;
use crate::types::notice::Notices;
use crate::types::refusal::Refusal;

const OR: &str = " or ";

pub struct Server<'held> {
    pub kinds: &'held Kinds,
    pub client: Client,
    pub journal: Journal,
    pub guild: String,
    pub beside: PathBuf,
    pub notices: Notices,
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

    pub(crate) fn kept(&self) -> Result<Value, Refusal> {
        Ok(reference::kept(&self.beside, &self.guild)?)
    }
}
