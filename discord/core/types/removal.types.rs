use serde_json::{Map, Value};

use crate::types::mutation::Part;

const COUNT: usize = 100;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Sweep {
    pub(crate) count: usize,
    pub(crate) user: Option<String>,
    pub(crate) oldest: Option<String>,
    pub(crate) newest: Option<String>,
    pub(crate) is_old: bool,
}

impl Sweep {
    pub(crate) fn of(values: &Map<String, Value>) -> Self {
        let text = |key: &str| values.get(key)?.as_str().map(ToString::to_string);
        let count = values.get("count").and_then(Value::as_u64);
        let count = count.and_then(|count| usize::try_from(count).ok());
        Self {
            count: count.unwrap_or(COUNT),
            user: text("user"),
            oldest: text("oldest"),
            newest: text("newest"),
            is_old: values.get("old").and_then(Value::as_bool) == Some(true),
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct Swept {
    pub(crate) parts: Vec<Part>,
    pub(crate) left: Vec<String>,
    pub(crate) ends: Option<(String, String)>,
}
