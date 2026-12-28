use std::collections::BTreeMap;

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
