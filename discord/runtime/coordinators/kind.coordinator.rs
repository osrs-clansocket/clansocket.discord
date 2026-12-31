use serde_json::{Map, Value, json};

use crate::adapters::guild::Server;
use crate::converters::kind::shown;
use crate::readers::guild::list;
use crate::readers::kind::{facts, read};
use crate::types::argument::Words;
use crate::types::mutation::Act;
use crate::types::mutation_history::Entry;
use crate::types::refusal::Refusal;

const UNREAD: &str = "unread";

impl Server<'_> {
    pub(crate) fn rows_of(
        &mut self,
        noun: &str,
        place: Option<&str>,
        words: &Words,
    ) -> Result<Value, Refusal> {
        let of = (noun, place, words);
        let listed = list(self.kinds, &mut self.client, &self.guild, of)?;
        let things = listed.things.iter();
        let rows = things.map(|thing| shown(self.kinds, thing.kind, &thing.held));
        let rows: Value = rows.collect();
        if listed.is_whole {
            let (unread, more) = (listed.unread, listed.more);
            return Ok(json!({"rows": rows, UNREAD: unread, "more": more}));
        }
        Ok(rows)
    }

    pub(crate) fn row_of(&mut self, noun: &str) -> Result<Value, Refusal> {
        let thing = self.thing(noun, "", None)?;
        let mut row = shown(self.kinds, thing.kind, &thing.held);
        if let Some(row) = row.as_object_mut() {
            row.extend(facts(&mut self.client, &thing, &self.guild)?);
        }
        Ok(row)
    }

    pub(crate) fn shown(&mut self, entry: &Entry, id: &str) -> Map<String, Value> {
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
}
