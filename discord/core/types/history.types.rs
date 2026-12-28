use serde::Deserialize;
use serde_json::{Map, Value};

use crate::types::argument::Words;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Renaming {
    pub from: String,
    #[serde(default)]
    pub of: Option<String>,
    #[serde(default)]
    pub when: Map<String, Value>,
    pub to: String,
    #[serde(default)]
    pub names: Words,
    #[serde(default)]
    pub turns: Vec<String>,
    #[serde(default)]
    pub drops: Vec<String>,
    #[serde(default)]
    pub with: Words,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Past {
    pub(crate) at_ms: u64,
    pub(crate) command: String,
    pub(crate) inverse: Option<(String, Map<String, Value>)>,
    pub(crate) undoes: Option<u64>,
    pub(crate) message: Option<(String, String, String)>,
}
