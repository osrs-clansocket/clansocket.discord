use std::collections::BTreeMap;

use serde_json::Value;

use crate::types::fault::Fault;

const SEPARATOR: &str = "; ";
const REFUSED: &str = "E_RUNTIME";
pub(crate) const PARTED: &str = "E_PART";

pub type Words = BTreeMap<String, String>;

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Within {
    pub is_taken: bool,
    pub named: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Ask {
    Create {
        kind: String,
        fields: Words,
    },
    Edit {
        id: String,
        fields: Words,
    },
    Delete {
        id: String,
        within: Within,
    },
    Tie {
        name: String,
        is_set: bool,
        fields: Words,
    },
    Ticket {
        is_open: bool,
        words: Words,
    },
    Read {
        words: Words,
    },
    Compare {
        words: Words,
    },
    List {
        words: Words,
    },
    Purge {
        words: Words,
    },
    Show,
    Undo {
        entry: Option<u64>,
    },
    Resume {
        entry: u64,
    },
    Abandon {
        entry: u64,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Order {
    pub name: String,
    pub noun: Option<String>,
    pub ask: Ask,
    pub place: Option<String>,
    pub applies: Option<bool>,
    pub reason: Option<String>,
    pub guild: Option<String>,
    pub is_pretty: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Refusal {
    pub code: &'static str,
    pub message: String,
    pub data: Option<Value>,
}

impl Refusal {
    #[must_use]
    pub fn of(message: impl Into<String>) -> Self {
        Self {
            code: REFUSED,
            message: message.into(),
            data: None,
        }
    }

    pub(crate) fn parted(message: String, data: Value) -> Self {
        Self {
            code: PARTED,
            message,
            data: Some(data),
        }
    }
}

impl From<Fault> for Refusal {
    fn from(fault: Fault) -> Self {
        Self::of(fault.to_string())
    }
}

impl From<Vec<Fault>> for Refusal {
    fn from(faults: Vec<Fault>) -> Self {
        let words: Vec<String> = faults.iter().map(ToString::to_string).collect();
        Self::of(words.join(SEPARATOR))
    }
}
