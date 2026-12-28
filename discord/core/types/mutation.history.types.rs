use serde::{Deserialize, Serialize};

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
