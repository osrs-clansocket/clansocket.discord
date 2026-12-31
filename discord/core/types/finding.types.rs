use std::collections::{BTreeMap, BTreeSet};

use serde::Serialize;
use serde_json::{Map, Value};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Severity {
    Critical,
    Warning,
    Info,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Finding {
    pub(crate) severity: Severity,
    pub(crate) check: &'static str,
    pub(crate) message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) entity_id: Option<String>,
}

impl Finding {
    pub(crate) fn of(severity: Severity, check: &'static str, message: String) -> Self {
        Self {
            severity,
            check,
            message,
            entity_id: None,
        }
    }

    pub(crate) fn on(mut self, thing: &Value) -> Self {
        let id = thing.get("id").and_then(Value::as_str);
        self.entity_id = id.map(ToString::to_string);
        self
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct Hints {
    pub(crate) divergent: BTreeSet<String>,
    pub(crate) hooked: BTreeSet<String>,
    pub(crate) trusted: BTreeSet<String>,
    pub(crate) bot: Option<String>,
}

#[derive(Debug, Clone, Copy)]
pub(crate) struct State<'held> {
    pub(crate) rows: &'held Map<String, Value>,
    pub(crate) hints: &'held Hints,
}

impl<'held> State<'held> {
    pub(crate) fn rows(&self, section: &str) -> &'held [Value] {
        let rows = self.rows.get(section).and_then(Value::as_array);
        rows.map_or_default(Vec::as_slice)
    }

    pub(crate) fn guild(&self, key: &str) -> &'held str {
        let guild = self.rows.get("guild");
        let value = guild.and_then(|guild| guild.get(key)?.as_str());
        value.unwrap_or_default()
    }
}

pub(crate) type Found = Result<Vec<Finding>, String>;

#[derive(Debug, Clone, Copy)]
pub(crate) enum Finds {
    Always(fn(&State<'_>) -> Vec<Finding>),
    Asked(fn(&State<'_>) -> Found),
}

#[derive(Debug, Clone, Copy)]
pub(crate) struct Check {
    pub(crate) name: &'static str,
    pub(crate) needs: &'static [&'static str],
    pub(crate) finds: Finds,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Report {
    pub(crate) findings: Vec<Finding>,
    pub(crate) checks: BTreeMap<&'static str, String>,
}
