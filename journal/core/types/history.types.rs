use serde::Deserialize;
use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Change {
    pub at_ms: u64,
    pub at: String,
    pub command: String,
    pub reason: Option<String>,
    pub says: String,
    pub tone: Tone,
    pub standing: String,
    pub body: Value,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Tone {
    Open,
    Undone,
    Done,
    Bare,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Server {
    pub guild_id: String,
    pub guild_name: Option<String>,
    pub ids: Value,
    pub total: usize,
    pub changes: Vec<Change>,
}
