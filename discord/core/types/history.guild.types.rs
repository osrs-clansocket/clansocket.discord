use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Row {
    pub(crate) at_ms: u64,
    pub(crate) command: String,
    pub(crate) reason: Option<String>,
    pub(crate) says: String,
    pub(crate) body: Value,
    pub(crate) undoes: Option<u64>,
    pub(crate) open: u64,
    pub(crate) has_inverse: bool,
    pub(crate) is_undone: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Slice {
    pub(crate) guild: String,
    pub(crate) name: Option<String>,
    pub(crate) refs: Value,
    pub(crate) rows: Vec<Row>,
    pub(crate) total: usize,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct Seen {
    pub(crate) guild: Option<String>,
    pub(crate) search: String,
    pub(crate) open: Option<u64>,
}
