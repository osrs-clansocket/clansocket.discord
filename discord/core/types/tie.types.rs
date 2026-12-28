use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase", deny_unknown_fields)]
pub enum Mark {
    Answer,
    Flag(String),
    Named {
        under: String,
        place: String,
    },
    Row {
        under: String,
        by: String,
        place: String,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Need {
    pub path: String,
    #[serde(default)]
    pub when: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Tie {
    pub name: String,
    pub set: String,
    pub clear: String,
    pub path: String,
    pub places: Vec<String>,
    pub thing: String,
    #[serde(default)]
    pub fields: Vec<String>,
    #[serde(default)]
    pub some: Vec<String>,
    #[serde(default)]
    pub needs: Vec<Need>,
    pub look: String,
    pub mark: Mark,
}
