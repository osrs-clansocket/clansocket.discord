use std::collections::BTreeMap;
use std::path::absolute;

use serde_json::{Map, Value, json};

use crate::builders::guild::Making;
use crate::builders::reference::{matched, refs_of};
use crate::builders::request::looked;
use crate::converters::guild::worded;
use crate::readers::answer::given;
use crate::readers::file::filed;
use crate::readers::guild::list;
use crate::readers::image;
use crate::readers::kind::Thing;
use crate::readers::reference::kept;
use crate::readers::removal::content;
use crate::resolvers::argument::Server;
use crate::types::argument::{Order, Words};
use crate::types::refusal::Refusal;
use crate::types::field::Form;
use crate::types::guild::{
    CATEGORIES, CHANNELS, Command, Compared, Given, Layout, Live, ROLES, Row, SERVER, START,
    TABLES, WEBHOOKS,
};
use crate::types::kind::Kinds;
use crate::types::mutation::Content;
use crate::validators::guild::refused;

const CONFIG: &str = "config";
const ONLY: &str = "validateOnly";
const SKIPS: &str = "skipDelete";
const SWEEPS: &str = "allowDestructive";
const UNSWEPT: &str = "it deletes what the file leaves out. --allowDestructive admits that";
const PASSED: &str = "the server has a picture there, and it stays";
const UNLISTED: &str = "the webhooks of the server are not listed";
const YES: &str = "true";
const SEPARATOR: &str = "; ";

pub(crate) struct Layered {
    pub(crate) compared: Compared,
    pub(crate) refs: Value,
}

fn is_on(words: &Words, name: &str) -> bool {
    words.get(name).is_some_and(|word| word == YES)
}

fn asked<'held>(
    kinds: &'held Kinds,
    order: &Order,
) -> Result<(&'held Layout, &'held Command), Refusal> {
    let layout = kinds.layout.as_ref();
    let layout = layout.ok_or_else(|| Refusal::of("no layout is declared"))?;
    let command = layout.command(&order.name);
    let command = command.ok_or_else(|| Refusal::of(format!("no command {}", order.name)))?;
    Ok((layout, command))
}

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

    fn live(&mut self, layout: &Layout, file: &Value) -> Result<Live<'held>, Refusal> {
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

    fn pictured(&self, live: &Live<'_>, file: &Value) -> Result<(Words, Vec<String>), Refusal> {
        let row = file.get(SERVER).and_then(Value::as_object);
        let (Some(row), Some(held)) = (row, live.rows(SERVER).first()) else {
            return Ok((Words::new(), Vec::new()));
        };
        let mut words = worded(self.kinds, held.kind, row, &[]);
        let mut notes = Vec::new();
        let fields = self.kinds.fields_of(held.kind);
        for field in fields.filter(|field| field.form == Form::Picture) {
            let Some(word) = words.get(&field.name) else {
                continue;
            };
            let key = field.key.as_deref().unwrap_or_default();
            let is_held = held.held.get(key).is_some_and(|value| !value.is_null());
            let is_empty = word.is_empty();
            if is_held && !is_empty {
                notes.push(format!("{SERVER}.{}: {PASSED}", field.name));
            }
            if is_held || is_empty {
                words.remove(&field.name);
            }
        }
        let words = image::given(&self.client, self.kinds, held.kind, &words)?;
        Ok((words, notes))
    }

    fn contents(&mut self, live: &Live<'held>, compared: &Compared) -> BTreeMap<String, Content> {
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

    fn checked(
        &self,
        (layout, command): (&Layout, &Command),
        words: &Words,
    ) -> Result<(Value, String), Refusal> {
        let path = words.get(CONFIG).map_or("", String::as_str);
        let file = filed(path)?;
        if command.sweeps && !is_on(words, SWEEPS) {
            return Err(Refusal::of(format!("{}: {UNSWEPT}", command.name)));
        }
        let kept = refs_of(&kept(&self.beside, &self.guild)?);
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
        let (_, path) = self.checked(asked(self.kinds, order)?, words)?;
        Ok(Some(json!({"valid": true, "configPath": path})))
    }

    pub(crate) fn layered(
        &mut self,
        order: &Order,
        words: &Words,
        at_ms: u64,
    ) -> Result<Layered, Refusal> {
        let kinds = self.kinds;
        let (layout, command) = asked(kinds, order)?;
        let (file, _) = self.checked((layout, command), words)?;
        let live = self.live(layout, &file)?;
        let refs = matched(&file, &live, &kept(&self.beside, &self.guild)?);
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
