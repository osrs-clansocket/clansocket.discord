use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Act {
    Create,
    Edit,
    Delete,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Content {
    Empty,
    Holds(Option<u64>),
    Unread,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Step {
    pub act: Act,
    pub kind: String,
    pub id: Option<String>,
    pub fields: Map<String, Value>,
    pub apart: Map<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Mutation {
    pub step: Step,
    pub inverse: Option<Step>,
    pub lost: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Part {
    pub mutation: Mutation,
    pub grounds: Vec<usize>,
    pub replaces: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub names: Option<String>,
}

impl From<Mutation> for Part {
    fn from(mutation: Mutation) -> Self {
        Self {
            mutation,
            grounds: Vec::new(),
            replaces: None,
            names: None,
        }
    }
}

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
