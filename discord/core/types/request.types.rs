use std::time::Duration;

use serde::Deserialize;
use serde_json::{Map, Value};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Method {
    Get,
    Post,
    Put,
    Patch,
    Delete,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Body {
    Row,
    Entries,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Call {
    pub method: Method,
    pub path: String,
    pub body: Body,
    #[serde(default)]
    pub with: Map<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Routes {
    pub all: String,
    pub one: String,
    #[serde(default)]
    pub look: Option<Find>,
    #[serde(default)]
    pub within: Option<String>,
    #[serde(default)]
    pub edit: Option<Method>,
    #[serde(default)]
    pub by: Option<String>,
    #[serde(default)]
    pub many: Option<String>,
    #[serde(default)]
    pub closed: Vec<Closed>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Closed {
    pub path: String,
    pub under: Vec<i64>,
    pub says: String,
}

impl Routes {
    #[must_use]
    pub fn listed(&self) -> &str {
        self.look.as_ref().map_or(&self.all, |look| &look.path)
    }

    #[must_use]
    pub fn rows<'held>(&self, answer: &'held Value) -> Option<&'held Vec<Value>> {
        let under = self.look.as_ref().and_then(|look| look.under.as_ref());
        let rows = under.map_or(Some(answer), |key| answer.get(key));
        rows?.as_array()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Find {
    pub path: String,
    #[serde(default)]
    pub under: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Look {
    pub path: String,
    #[serde(default)]
    pub under: Option<String>,
    #[serde(default)]
    pub by: Option<String>,
    #[serde(default)]
    pub whole: bool,
    #[serde(default)]
    pub denied: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Gather {
    pub key: String,
    pub path: String,
    pub inside: String,
    pub names: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Of {
    Count,
    Made,
    Key(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Fact {
    pub name: String,
    pub path: String,
    pub of: Of,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Upload {
    pub filename: String,
    pub path: String,
    pub bytes: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Request {
    pub method: Method,
    pub path: String,
    pub body: Option<Value>,
    pub files: Vec<Upload>,
}

impl Request {
    #[must_use]
    pub fn bare(method: Method, path: String, body: Option<Value>) -> Self {
        Self {
            method,
            path,
            body,
            files: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Reply {
    Given(Value),
    Absent(String),
    Refused(String),
    Limited(Duration),
    Unsure(String),
}
