use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::types::mutation::Part;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Entry {
    pub at_ms: u64,
    pub command: String,
    pub reason: Option<String>,
    pub undoes: Option<u64>,
    pub parts: Vec<Part>,
}

impl Entry {
    #[must_use]
    pub fn is_given_up(&self) -> bool {
        self.undoes.is_some() && self.parts.is_empty()
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Stood {
    pub made: Option<String>,
    pub is_begun: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Held {
    pub entry: Entry,
    pub stood: Vec<Stood>,
    pub is_whole: bool,
}

pub(crate) struct Proposal {
    pub(crate) entry: Entry,
    pub(crate) passed: Vec<u64>,
    pub(crate) left: Vec<String>,
    pub(crate) deletes: BTreeMap<String, String>,
    pub(crate) ends: Option<(String, String)>,
    pub(crate) is_new: bool,
    pub(crate) notes: Vec<String>,
    pub(crate) refs: Option<Value>,
}

impl Proposal {
    pub(crate) fn known(entry: Entry) -> Self {
        Self {
            entry,
            passed: Vec::new(),
            left: Vec::new(),
            deletes: BTreeMap::new(),
            ends: None,
            is_new: false,
            notes: Vec::new(),
            refs: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Undo {
    Open(Entry),
    Next {
        entry: Entry,
        parts: Vec<Part>,
        left: Vec<String>,
        passed: Vec<u64>,
    },
    Nothing {
        passed: Vec<u64>,
    },
}
