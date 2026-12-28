use std::collections::BTreeSet;

use serde_json::{Map, Value};

use crate::builders::guild::Making;
use crate::builders::identity::numbered_from;
use crate::builders::mutation::{create, edit};
use crate::converters::guild::{rows, word, worded};
use crate::types::guild::{CHANNELS, MESSAGES, ROLES, SERVER, START};
use crate::types::kind::Kind;
use crate::types::mutation::Mutation;

const CHANNEL: &str = "channel";
const NAME: &str = "name";
const KEY: &str = "idempotencyKey";
const PLACES: [(&str, &str); 2] = [("channelIds", CHANNELS), ("roleIds", ROLES)];
const DEFAULTS: &str = "defaultChannels";
const DEFAULT_IDS: &str = "defaultChannelIds";
const STEP: u64 = 1000;

pub(crate) fn key_of(channel: &str, key: &str) -> String {
    format!("{MESSAGES}/{channel}/{key}")
}

impl Making<'_> {
    fn numbered(&self, kind: &Kind, made: &mut Mutation) {
        let part = u64::try_from(self.done.parts.len()).unwrap_or_default();
        let from = part * STEP;
        numbered_from(self.kinds, kind, &mut made.step, (self.given.at_ms, from));
    }

    fn called(&self, table: &str, name: &str) -> Option<String> {
        let id = match table {
            ROLES => self.role(name),
            _ => self.standing(name),
        };
        let named = || {
            let mut rows = self.live.rows(table).iter();
            let row = rows.find(|row| row.text(NAME) == name)?;
            let id = row.text("id").to_string();
            Some(self.follows.get(&id).cloned().unwrap_or(id))
        };
        id.or_else(named)
    }

    fn gathered(&mut self, path: &str, table: &str, lists: [Option<&Value>; 2]) -> Option<Value> {
        let lists = lists.into_iter().flatten().filter_map(Value::as_array);
        let lists: Vec<&Vec<Value>> = lists.collect();
        if lists.is_empty() {
            return None;
        }
        let mut found = Vec::new();
        for name in lists.into_iter().flatten().filter_map(Value::as_str) {
            match self.called(table, name) {
                Some(id) => found.push(Value::String(id)),
                None => self
                    .faults
                    .push(format!("{path}: no one of {table} is {name:?}")),
            }
        }
        Some(Value::Array(found))
    }

    fn started(&mut self, start: &Map<String, Value>) -> Map<String, Value> {
        let mut made = start.clone();
        let lists = [made.remove(DEFAULTS), made.remove(DEFAULT_IDS)];
        let ids = self.gathered(START, CHANNELS, [lists[0].as_ref(), lists[1].as_ref()]);
        made.extend(ids.map(|ids| (DEFAULTS.to_string(), ids)));
        let prompts = made.get_mut("prompts").and_then(Value::as_array_mut);
        for (at, prompt) in prompts.into_iter().flatten().enumerate() {
            let options = prompt.get_mut("options").and_then(Value::as_array_mut);
            for option in options.into_iter().flatten() {
                let Some(option) = option.as_object_mut() else {
                    continue;
                };
                for (ids, table) in PLACES {
                    let lists = [option.remove(table), option.remove(ids)];
                    let path = format!("{START}.prompts[{at}]");
                    let lists = [lists[0].as_ref(), lists[1].as_ref()];
                    let ids = self.gathered(&path, table, lists);
                    option.extend(ids.map(|ids| (table.to_string(), ids)));
                }
            }
        }
        made
    }

    pub(crate) fn greeted(&mut self) {
        let Some(start) = self.file.get(START).and_then(Value::as_object) else {
            return;
        };
        let live = self.live;
        let Some(row) = live.rows(START).first() else {
            return self.faults.push(format!("{START}: it was not read"));
        };
        let start = self.started(start);
        let words = worded(self.kinds, row.kind, &start, &[]);
        let made = edit(self.kinds, row.kind, &row.held, &words);
        if let Some(mut made) = self.admitted(START, made).flatten() {
            self.numbered(row.kind, &mut made);
            self.push(made, BTreeSet::new(), (None, None));
        }
    }

    pub(crate) fn settled(&mut self) {
        let live = self.live;
        let Some(row) = live.rows(SERVER).first() else {
            return;
        };
        let made = edit(self.kinds, row.kind, &row.held, &self.given.server);
        if let Some(made) = self.admitted(SERVER, made).flatten() {
            self.push(made, BTreeSet::new(), (None, None));
        }
    }

    pub(crate) fn said(&mut self) {
        let Some(kind) = self.layout.kind_of(self.kinds, MESSAGES) else {
            return;
        };
        let given = self.given;
        for (at, row) in rows(self.file, MESSAGES).iter().enumerate() {
            let Some(row) = row.as_object() else { continue };
            let path = format!("{MESSAGES}[{at}]");
            let names = key_of(word(row, CHANNEL), word(row, KEY));
            if given.sent.contains(&names) {
                self.done.notes.push(format!("{path}: it was sent already"));
                continue;
            }
            if let Some(reason) = given.unread.get(&names) {
                let says = format!("{path}: it is not sent. Its channel was not read: {reason}");
                self.done.notes.push(says);
                continue;
            }
            let Some(channel) = self.standing(word(row, CHANNEL)) else {
                self.faults.push(format!("{path}: its channel is unknown"));
                continue;
            };
            let mut words = worded(self.kinds, kind, row, self.layout.keys(MESSAGES));
            words.insert(CHANNEL.to_string(), channel);
            let made = create(self.kinds, kind, &words);
            if let Some(mut made) = self.admitted(&path, made) {
                self.numbered(kind, &mut made);
                self.push(made, BTreeSet::new(), (Some(names), None));
            }
        }
    }
}
