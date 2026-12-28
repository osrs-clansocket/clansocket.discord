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

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Request {
    pub method: Method,
    pub path: String,
    pub body: Option<Value>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Reply {
    Given(Value),
    Absent(String),
    Refused(String),
    Limited(Duration),
    Unsure(String),
}
