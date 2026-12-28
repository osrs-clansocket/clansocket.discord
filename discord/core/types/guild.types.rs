use std::collections::{BTreeMap, BTreeSet};

use serde::Deserialize;
use serde_json::{Map, Value};

use crate::types::argument::Words;
use crate::types::kind::{Kind, Kinds};
use crate::types::mutation::{Content, Part};

pub(crate) const ROLES: &str = "roles";
pub(crate) const CATEGORIES: &str = "categories";
pub(crate) const CHANNELS: &str = "channels";
pub(crate) const WEBHOOKS: &str = "webhooks";
pub(crate) const SERVER: &str = "guild";
pub(crate) const START: &str = "onboarding";
pub(crate) const MESSAGES: &str = "messages";
pub(crate) const TABLES: [&str; 4] = [ROLES, CATEGORIES, CHANNELS, WEBHOOKS];
pub(crate) const EVERYONE: &str = "@everyone";

pub(crate) type Refs = BTreeMap<String, BTreeMap<String, String>>;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Command {
    pub name: String,
    pub words: Vec<String>,
    pub takes: Vec<String>,
    #[serde(default)]
    pub known: bool,
    #[serde(default)]
    pub sweeps: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Layout {
    pub commands: Vec<Command>,
    pub keys: BTreeMap<String, Vec<String>>,
    pub nouns: BTreeMap<String, String>,
    pub right: String,
    pub policy: Words,
}

impl Layout {
    pub(crate) fn keys(&self, table: &str) -> &[String] {
        self.keys.get(table).map_or_default(Vec::as_slice)
    }

    pub(crate) fn command(&self, name: &str) -> Option<&Command> {
        self.commands.iter().find(|command| command.name == name)
    }

    pub(crate) fn kind_of<'held>(&self, kinds: &'held Kinds, table: &str) -> Option<&'held Kind> {
        let noun = self.nouns.get(table)?;
        kinds.rows.iter().find(|kind| &kind.noun == noun)
    }
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Named<'file> {
    pub(crate) table: &'static str,
    pub(crate) path: String,
    pub(crate) parent: Option<&'file str>,
    pub(crate) row: &'file Map<String, Value>,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Row<'held> {
    pub(crate) kind: &'held Kind,
    pub(crate) held: Map<String, Value>,
}

impl Row<'_> {
    pub(crate) fn text(&self, key: &str) -> &str {
        let value = self.held.get(key).and_then(Value::as_str);
        value.unwrap_or_default()
    }
}

#[derive(Debug, Clone, Default, PartialEq)]
pub(crate) struct Live<'held> {
    pub(crate) guild: String,
    pub(crate) rows: BTreeMap<&'static str, Vec<Row<'held>>>,
}

impl<'held> Live<'held> {
    pub(crate) fn rows(&self, table: &str) -> &[Row<'held>] {
        self.rows.get(table).map_or_default(Vec::as_slice)
    }

    pub(crate) fn find(&self, table: &str, id: &str) -> Option<&Row<'held>> {
        self.rows(table).iter().find(|row| row.text("id") == id)
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct Given {
    pub(crate) server: Words,
    pub(crate) sent: BTreeSet<String>,
    pub(crate) unread: BTreeMap<String, String>,
    pub(crate) contents: BTreeMap<String, Content>,
    pub(crate) sweeps: bool,
    pub(crate) keeps: bool,
    pub(crate) at_ms: u64,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct Compared {
    pub(crate) parts: Vec<Part>,
    pub(crate) deletes: BTreeMap<String, String>,
    pub(crate) notes: Vec<String>,
}
