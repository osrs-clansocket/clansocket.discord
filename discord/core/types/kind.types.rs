use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::Value;

use crate::types::field::{Field, Rights};
use crate::types::request::{Call, Gather, Look, Routes};
use crate::types::tie::Tie;

pub const VERSION: u32 = 1;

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
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Kinds {
    pub version: u32,
    pub rights: Rights,
    pub routes: BTreeMap<String, Routes>,
    pub fields: BTreeMap<String, Field>,
    pub kinds: Vec<Kind>,
    #[serde(default)]
    pub ties: Vec<Tie>,
}

impl Kinds {
    #[must_use]
    pub fn named(&self, name: &str) -> Option<&Kind> {
        self.kinds.iter().find(|kind| kind.name == name)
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
        self.kinds.iter().find(|kind| kind.code == Some(code))
    }

    pub fn fields_of<'held>(&'held self, kind: &'held Kind) -> impl Iterator<Item = &'held Field> {
        self.rows(&kind.fields)
    }
}
