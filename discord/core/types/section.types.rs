use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::{Map, Value};

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Page {
    pub limit: u64,
    pub by: String,
    pub word: String,
    pub cap: String,
    pub most: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Fit {
    pub key: String,
    pub value: Value,
    pub is: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Section {
    pub name: String,
    #[serde(default)]
    pub path: Option<String>,
    #[serde(default)]
    pub under: Option<String>,
    #[serde(default)]
    pub page: Option<Page>,
    #[serde(default)]
    pub fit: Option<Fit>,
    #[serde(default)]
    pub secrets: Vec<String>,
    #[serde(default)]
    pub apart: bool,
    #[serde(default)]
    pub absent: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Reading {
    pub name: String,
    pub words: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub(crate) struct Capture {
    pub(crate) rows: Map<String, Value>,
    pub(crate) unread: BTreeMap<String, String>,
    pub(crate) capped: Vec<String>,
}
