use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::{Map, Value};

use crate::types::field::{Field, Rights};
use crate::types::guild::Layout;
use crate::types::history::Renaming;
use crate::types::request::{Call, Routes};
use crate::types::section::{Reading, Section};
use crate::types::thread::Ticket;
use crate::types::tie::Tie;

pub const VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Look {
    pub path: String,
    #[serde(default)]
    pub under: Option<String>,
    #[serde(default)]
    pub by: Option<String>,
    #[serde(default)]
    pub whole: bool,
    #[serde(default)]
    pub denied: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Gather {
    pub key: String,
    pub path: String,
    pub inside: String,
    pub names: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Of {
    Count,
    Made,
    Key(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Fact {
    pub name: String,
    pub path: String,
    pub of: Of,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Loss {
    pub key: String,
    pub says: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Own {
    pub key: String,
    pub value: Value,
    pub says: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Kind {
    pub name: String,
    pub noun: String,
    #[serde(default, rename = "type")]
    pub code: Option<i64>,
    pub routes: String,
    #[serde(default)]
    pub apart: BTreeMap<String, Call>,
    pub fields: Vec<String>,
    #[serde(default)]
    pub carried: Vec<String>,
    #[serde(default)]
    pub lost: Vec<Loss>,
    pub renewed: Vec<String>,
    #[serde(default)]
    pub ground: Option<String>,
    #[serde(default)]
    pub looks: Vec<Look>,
    #[serde(default)]
    pub gathers: Vec<Gather>,
    #[serde(default)]
    pub own: Option<Own>,
    #[serde(default)]
    pub kept: bool,
    #[serde(default)]
    pub untyped: bool,
    #[serde(default)]
    pub under: Vec<i64>,
    #[serde(default)]
    pub shut: Option<String>,
    #[serde(default)]
    pub shows: Vec<String>,
    #[serde(default)]
    pub sole: bool,
    #[serde(default)]
    pub images: BTreeMap<String, String>,
    #[serde(default)]
    pub facts: Vec<Fact>,
    #[serde(default)]
    pub place: Option<String>,
    #[serde(default)]
    pub query: Vec<String>,
    #[serde(default)]
    pub either: Vec<String>,
    #[serde(default)]
    pub some: Vec<String>,
    #[serde(default)]
    pub sends: Map<String, Value>,
    #[serde(default)]
    pub marks: Option<String>,
    #[serde(default)]
    pub ends: Option<Loss>,
    #[serde(default)]
    pub tells: BTreeMap<String, String>,
    #[serde(default)]
    pub purge: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Kinds {
    pub version: u32,
    pub rights: Rights,
    pub routes: BTreeMap<String, Routes>,
    pub fields: BTreeMap<String, Field>,
    #[serde(rename = "kinds")]
    pub rows: Vec<Kind>,
    #[serde(default)]
    pub ties: Vec<Tie>,
    #[serde(default)]
    pub layout: Option<Layout>,
    #[serde(default)]
    pub ticket: Option<Ticket>,
    #[serde(default)]
    pub former: Vec<Renaming>,
    #[serde(default)]
    pub sections: Vec<Section>,
    #[serde(default)]
    pub readings: Vec<Reading>,
}

impl Kinds {
    #[must_use]
    pub fn named(&self, name: &str) -> Option<&Kind> {
        self.rows.iter().find(|kind| kind.name == name)
    }

    #[must_use]
    pub fn tied(&self, name: &str) -> Option<&Tie> {
        self.ties.iter().find(|tie| tie.name == name)
    }

    pub fn rows<'held>(&'held self, rows: &'held [String]) -> impl Iterator<Item = &'held Field> {
        rows.iter().filter_map(|row| self.fields.get(row))
    }

    #[must_use]
    pub fn coded(&self, code: i64) -> Option<&Kind> {
        self.rows.iter().find(|kind| kind.code == Some(code))
    }

    #[must_use]
    pub fn place_of<'held>(&'held self, kind: &'held Kind) -> Option<&'held Field> {
        let place = kind.place.as_ref()?;
        self.fields_of(kind)
            .find(|field| field.key.as_ref() == Some(place))
    }

    pub fn fields_of<'held>(&'held self, kind: &'held Kind) -> impl Iterator<Item = &'held Field> {
        self.rows(&kind.fields)
    }
}
