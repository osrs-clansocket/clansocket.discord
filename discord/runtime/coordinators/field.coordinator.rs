use crate::adapters::guild::Server;
use crate::builders::identity::numbered;
use crate::builders::mutation::{create, edit};
use crate::builders::thread::opened;
use crate::readers::file;
use crate::readers::image;
use crate::readers::kind::{Thing, housed};
use crate::types::argument::Words;
use crate::types::mutation::{Mutation, Part};
use crate::types::refusal::Refusal;

impl Server<'_> {
    pub(crate) fn made(
        &mut self,
        kind: &str,
        fields: &Words,
        at_ms: u64,
    ) -> Result<Mutation, Refusal> {
        let kinds = self.kinds;
        let found = kinds.named(kind);
        let kind = found.ok_or_else(|| Refusal::of(format!("no kind {kind}")))?;
        let words = image::given(&self.client, kinds, kind, fields)?;
        let words = file::named(kinds, kind, words)?;
        let mut made = create(kinds, kind, &words)?;
        numbered(kinds, kind, &mut made.step, at_ms);
        let place = kind.place.as_ref();
        let place = place.and_then(|key| made.step.fields.get(key)?.as_str());
        housed(&mut self.client, &self.guild, kind, place)?;
        self.placed(kind, &made)?;
        Ok(made)
    }

    pub(crate) fn edited(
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
}
