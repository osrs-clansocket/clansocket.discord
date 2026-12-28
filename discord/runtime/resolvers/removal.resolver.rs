use std::collections::BTreeMap;

use serde_json::Value;

use crate::builders::removal::delete;
use crate::builders::removal_message::swept;
use crate::readers::guild::queried;
use crate::readers::image;
use crate::readers::kind::{Thing, housed};
use crate::readers::message::gathered;
use crate::readers::removal::{content, inside};
use crate::resolvers::argument::Server;
use crate::resolvers::instruction::of_noun;
use crate::types::argument::{Within, Words};
use crate::types::refusal::Refusal;
use crate::types::mutation::{Content, Mutation, Part};
use crate::types::removal::{Sweep, Swept};

const NAME: &str = "name";
const ID: &str = "id";
const SEPARATOR: &str = "; ";
const CONTAINING: &str = "it holds";
const TAKEN: &str = "The word --cascade deletes them as well";

type Removal = (Vec<Part>, BTreeMap<String, String>);

fn text(thing: &Thing<'_>, key: &str) -> String {
    let value = thing.held.get(key).and_then(Value::as_str);
    value.unwrap_or_default().to_string()
}

impl Server<'_> {
    fn removal(&mut self, thing: &Thing<'_>, id: &str) -> Result<Mutation, Refusal> {
        let content = content(&mut self.client, thing, &self.guild, id)?;
        let mut held = thing.held.clone();
        image::former(&self.client, self.kinds, thing.kind, &mut held, |_| true);
        Ok(delete(self.kinds, thing.kind, &held, content)?)
    }

    pub(crate) fn deleted(
        &mut self,
        noun: &str,
        (id, place): (&str, Option<&str>),
        within: &Within,
    ) -> Result<Removal, Refusal> {
        let thing = self.thing(noun, id, place)?;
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
            names: None,
        });
        Ok((parts, deletes))
    }

    pub(crate) fn purged(
        &mut self,
        noun: &str,
        place: &str,
        words: &Words,
        at_ms: u64,
    ) -> Result<Swept, Refusal> {
        let kinds = self.kinds;
        let kind = of_noun(kinds, noun).into_iter().next();
        let kind = kind.ok_or_else(|| Refusal::of(format!("no kind is a {noun}")))?;
        let sweep = Sweep::of(&queried(kinds, &kind.purge, words)?);
        let house = housed(&mut self.client, &self.guild, kind, Some(place))?;
        let asked = (&house, &sweep);
        let found = gathered(kinds, &mut self.client, kind, &self.guild, asked)?;
        Ok(swept(kind, place, &found, &sweep, at_ms))
    }
}
