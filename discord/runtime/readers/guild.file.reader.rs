use std::collections::BTreeMap;

use serde_json::{Map, Value, json};

use crate::adapters::guild::Server;
use crate::builders::request::looked;
use crate::readers::answer::given;
use crate::readers::guild::list;
use crate::readers::kind::Thing;
use crate::readers::removal::content;
use crate::types::argument::Words;
use crate::types::guild::{
    CATEGORIES, CHANNELS, Compared, Layout, Live, ROLES, Row, SERVER, START, TABLES, WEBHOOKS,
};
use crate::types::mutation::Content;
use crate::types::refusal::Refusal;

const UNLISTED: &str = "the webhooks of the server are not listed";

impl<'held> Server<'held> {
    fn hooks(&mut self, layout: &Layout) -> Result<Vec<Row<'held>>, Refusal> {
        let kinds = self.kinds;
        let mut sections = kinds.sections.iter();
        let section = sections.find(|section| section.name == WEBHOOKS);
        let path = section.and_then(|section| section.path.as_deref());
        let kind = layout.kind_of(kinds, WEBHOOKS);
        let (path, kind) = path.zip(kind).ok_or_else(|| Refusal::of(UNLISTED))?;
        let request = looked(WEBHOOKS, path, &self.guild, &Map::new())?;
        let answer = given(&mut self.client, &request, WEBHOOKS)?;
        let rows = answer.as_array().ok_or_else(|| Refusal::of(UNLISTED))?;
        let rows = rows.iter().filter_map(Value::as_object).cloned();
        Ok(rows.map(|held| Row { kind, held }).collect())
    }

    pub(crate) fn live(&mut self, layout: &Layout, file: &Value) -> Result<Live<'held>, Refusal> {
        let row = |thing: Thing<'held>| Row {
            kind: thing.kind,
            held: thing.held,
        };
        let noun = |table: &str| layout.nouns.get(table).map_or("", String::as_str);
        let mut live = Live {
            guild: self.guild.clone(),
            rows: BTreeMap::new(),
        };
        let words = Words::new();
        for table in [ROLES, CATEGORIES, CHANNELS] {
            let of = (noun(table), None, &words);
            let listed = list(self.kinds, &mut self.client, &self.guild, of)?;
            let rows = listed.things.into_iter().map(row);
            live.rows.insert(table, rows.collect());
        }
        live.rows.insert(WEBHOOKS, self.hooks(layout)?);
        for table in [SERVER, START] {
            if file.get(table).is_some_and(Value::is_object) {
                let thing = self.thing(noun(table), "", None)?;
                live.rows.insert(table, vec![row(thing)]);
            }
        }
        Ok(live)
    }

    pub(crate) fn whole(
        &mut self,
        layout: &Layout,
    ) -> Result<(Live<'held>, Option<String>), Refusal> {
        let mut live = self.live(layout, &json!({SERVER: {}}))?;
        match self.thing(START, "", None) {
            Ok(Thing { kind, held }) => {
                live.rows.insert(START, vec![Row { kind, held }]);
                Ok((live, None))
            }
            Err(refusal) => Ok((live, Some(format!("the guided start: {}", refusal.message)))),
        }
    }

    pub(crate) fn contents(
        &mut self,
        live: &Live<'held>,
        compared: &Compared,
    ) -> BTreeMap<String, Content> {
        let mut found = BTreeMap::new();
        for id in compared.deletes.keys() {
            let mut rows = TABLES.iter().filter_map(|table| live.find(table, id));
            if let Some(row) = rows.next() {
                let thing = Thing {
                    kind: row.kind,
                    held: row.held.clone(),
                };
                let held = content(&mut self.client, &thing, &self.guild, id);
                found.insert(id.clone(), held.unwrap_or(Content::Unread));
            }
        }
        found
    }
}
