use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Map, Value, json};

use crate::builders::tie_capture::rights_of;
use crate::converters::kind::shown;
use crate::formatters::slug::slug;
use crate::types::field::Form;
use crate::types::guild::{
    CATEGORIES, CHANNELS, EVERYONE, Live, ROLES, Row, SERVER, START, WEBHOOKS,
};
use crate::types::kind::Kinds;

const UNNAMED: &str = "unnamed";
const ID: &str = "id";
const NAME: &str = "name";
const HELD: &str = "permission_overwrites";
const PARENT: &str = "parent_id";
const PLACE: &str = "channel_id";
const PLACES: [&str; 3] = ["defaultChannels", "channels", "roles"];
const APART: [&str; 6] = ["kind", "overwrites", "rights", "parent", "channel", "type"];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Wanted {
    pub(crate) is_portable: bool,
    pub(crate) has_rights: bool,
}

struct Writing<'held> {
    kinds: &'held Kinds,
    live: &'held Live<'held>,
    wanted: Wanted,
    taken: BTreeSet<String>,
    refs: BTreeMap<String, String>,
    left: Vec<String>,
}

fn unnumbered(value: &mut Value) {
    match value {
        Value::Array(rows) => rows.iter_mut().for_each(unnumbered),
        Value::Object(row) => {
            if row.contains_key(NAME) || row.contains_key("title") {
                row.remove(ID);
            }
            row.values_mut().for_each(unnumbered);
        }
        Value::Null | Value::Bool(_) | Value::Number(_) | Value::String(_) => {}
    }
}

impl Writing<'_> {
    fn named(&mut self, row: &Row<'_>) -> String {
        let base = Some(slug(row.text(NAME))).filter(|slug| !slug.is_empty());
        let base = base.unwrap_or_else(|| UNNAMED.to_string());
        let further = (2..).map(|count: u32| format!("{base}-{count}"));
        let mut names = [base.clone()].into_iter().chain(further);
        let name = names.find(|name| !self.taken.contains(name));
        let name = name.unwrap_or(base);
        self.taken.insert(name.clone());
        self.refs.insert(row.text(ID).to_string(), name.clone());
        name
    }

    fn worded(&self, row: &Row<'_>) -> Map<String, Value> {
        let shown = shown(self.kinds, row.kind, &row.held);
        let mut shown = shown.as_object().cloned().unwrap_or_default();
        for key in APART {
            shown.remove(key);
        }
        for field in self.kinds.fields_of(row.kind) {
            let is_text = matches!(field.form, Form::Text { .. });
            match shown.get_mut(&field.name) {
                Some(value) if is_text && value.is_null() => *value = json!(""),
                Some(_) if field.form == Form::Picture => {
                    shown.remove(&field.name);
                }
                _ => {}
            }
        }
        let mut whole = Value::Object(shown);
        if self.wanted.is_portable {
            unnumbered(&mut whole);
        }
        match whole {
            Value::Object(shown) => shown,
            _ => Map::new(),
        }
    }

    fn entry(&mut self, row: &Row<'_>) -> Map<String, Value> {
        let name = self.named(row);
        let mut entry = self.worded(row);
        entry.insert("ref".to_string(), json!(name));
        entry
    }

    fn is_own(&mut self, row: &Row<'_>) -> bool {
        let own = row.kind.own.as_ref();
        let own = own.filter(|own| row.held.get(&own.key) != Some(&own.value));
        let kind = &row.kind.name;
        self.left
            .extend(own.map(|own| format!("the {kind} {}: {}", row.text(NAME), own.says)));
        own.is_none()
    }

    fn roles(&mut self) -> Vec<Value> {
        let live = self.live;
        self.refs.insert(live.guild.clone(), EVERYONE.to_string());
        let mut rows = Vec::new();
        for row in live.rows(ROLES) {
            if row.text(ID) != live.guild && self.is_own(row) {
                rows.push(Value::Object(self.entry(row)));
            }
        }
        rows
    }

    fn places(&mut self) -> (Vec<Value>, Vec<Value>) {
        let live = self.live;
        let rows = live.rows(CATEGORIES).iter();
        let places = rows.clone().enumerate().rev();
        let places: BTreeMap<&str, usize> = places.map(|(at, row)| (row.text(ID), at)).collect();
        let entries = rows.map(|row| (self.entry(row), Vec::new()));
        let mut categories: Vec<(Map<String, Value>, Vec<Value>)> = entries.collect();
        let mut root = Vec::new();
        for row in live.rows(CHANNELS) {
            let mut entry = self.entry(row);
            entry.insert("type".to_string(), json!(row.kind.name));
            let place = places.get(row.text(PARENT));
            match place.and_then(|at| categories.get_mut(*at)) {
                Some((_, channels)) => channels.push(Value::Object(entry)),
                None => root.push(Value::Object(entry)),
            }
        }
        let categories = categories.into_iter().map(|(mut entry, channels)| {
            entry.insert(CHANNELS.to_string(), Value::Array(channels));
            Value::Object(entry)
        });
        (categories.collect(), root)
    }

    fn permissions(&mut self) -> Vec<Value> {
        let (found, left) = rights_of(self.kinds, self.live, &self.refs);
        self.left.extend(left);
        found
    }

    fn webhooks(&mut self) -> Vec<Value> {
        let live = self.live;
        let mut found = Vec::new();
        for row in live.rows(WEBHOOKS) {
            let channel = self.refs.get(row.text(PLACE)).cloned();
            if let Some(channel) = channel.filter(|_| self.is_own(row)) {
                let mut entry = self.entry(row);
                entry.insert("channel".to_string(), json!(channel));
                found.push(Value::Object(entry));
            }
        }
        found
    }

    fn referred(&mut self, value: &mut Value) {
        match value {
            Value::Array(rows) => rows.iter_mut().for_each(|row| self.referred(row)),
            Value::Object(row) => {
                for (key, value) in row.iter_mut() {
                    let ids = value
                        .as_array_mut()
                        .filter(|_| PLACES.contains(&key.as_str()));
                    let Some(ids) = ids else {
                        self.referred(value);
                        continue;
                    };
                    ids.retain_mut(|id| {
                        let Some(name) = id.as_str().and_then(|id| self.refs.get(id)) else {
                            let told = format!("{id} in {key}: the file holds no such thing");
                            self.left
                                .extend((!self.left.contains(&told)).then_some(told));
                            return false;
                        };
                        *id = json!(name);
                        true
                    });
                }
            }
            Value::Null | Value::Bool(_) | Value::Number(_) | Value::String(_) => {}
        }
    }

    fn alone(&mut self, table: &str) -> Option<Value> {
        let live = self.live;
        let row = live.rows(table).first()?;
        let pictures = self.kinds.fields_of(row.kind);
        let pictures = pictures.filter(|field| field.form == Form::Picture);
        for field in pictures {
            let value = field.key.as_ref().and_then(|key| row.held.get(key));
            if value.is_some_and(|value| !value.is_null()) {
                self.left.push(format!("the {} of the server", field.name));
            }
        }
        let mut entry = self.worded(row);
        entry.remove(ID);
        if self.wanted.is_portable {
            let is_id = |field: &str| field.ends_with("Channel");
            entry.retain(|key, _| !is_id(key));
        }
        let mut entry = Value::Object(entry);
        self.referred(&mut entry);
        Some(entry)
    }
}

pub(crate) fn filed(
    kinds: &Kinds,
    live: &Live<'_>,
    mode: &str,
    wanted: Wanted,
) -> (Value, Vec<String>) {
    let mut writing = Writing {
        kinds,
        live,
        wanted,
        taken: BTreeSet::new(),
        refs: BTreeMap::new(),
        left: Vec::new(),
    };
    let roles = writing.roles();
    let (categories, root) = writing.places();
    let mut file = json!({
        "mode": mode,
        "roles": roles,
        "categories": categories,
        "rootChannels": root,
        "webhooks": writing.webhooks(),
    });
    let has_rights = |row: &Row<'_>| row.held.get(HELD) != Some(&json!([]));
    if wanted.has_rights {
        file["permissions"] = json!(writing.permissions());
    } else if live.rows(CHANNELS).iter().any(has_rights) {
        writing
            .left
            .push("the rights in channels, by --skipOverwrites".to_string());
    }
    for table in [SERVER, START] {
        if let Some(entry) = writing.alone(table) {
            file[table] = entry;
        }
    }
    (file, writing.left)
}
