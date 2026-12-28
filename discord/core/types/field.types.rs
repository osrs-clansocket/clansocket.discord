use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::{Map, Value};

pub type Rights = BTreeMap<String, u32>;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase", deny_unknown_fields)]
pub enum Form {
    Text {
        least: usize,
        most: usize,
        #[serde(default)]
        banned: Vec<String>,
    },
    Number {
        least: i64,
        most: i64,
    },
    Switch,
    Colours,
    Identity,
    Picture,
    Choice(BTreeMap<String, i64>),
    Word(Vec<String>),
    Permissions,
    Record {
        #[serde(default)]
        alone: bool,
        fields: Vec<Field>,
    },
    Records {
        most: usize,
        by: String,
        #[serde(default)]
        takes: Option<String>,
        #[serde(default)]
        makes: bool,
        #[serde(default)]
        ordered: bool,
        #[serde(default)]
        disjoint: Vec<String>,
        fields: Vec<Field>,
    },
    Bit(u64),
    Identities {
        most: usize,
    },
    Content {
        most: usize,
    },
    Embeds {
        most: usize,
        characters: usize,
    },
    Rows {
        most: usize,
    },
    Files {
        most: usize,
    },
    Mentions,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Moment {
    #[default]
    Always,
    Creation,
    Edit,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Field {
    pub name: String,
    #[serde(default)]
    pub key: Option<String>,
    pub form: Form,
    pub says: String,
    #[serde(default)]
    pub required: bool,
    #[serde(default)]
    pub clears: bool,
    #[serde(default)]
    pub at: Moment,
    #[serde(default)]
    pub inside: Option<String>,
}

impl Field {
    #[must_use]
    pub fn spread(&self, held: &Map<String, Value>) -> Map<String, Value> {
        let (Some(inside), Form::Record { fields, .. }) = (&self.inside, &self.form) else {
            return held.clone();
        };
        let inner = held.get(inside);
        let rows = fields.iter().filter_map(|field| {
            let value = inner.and_then(|inner| inner.get(&field.name)).cloned();
            Some((field.key.clone()?, value.unwrap_or_default()))
        });
        rows.collect()
    }
}
