use serde::Deserialize;

use crate::types::argument::Words;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Ticket {
    pub open: String,
    pub close: String,
    pub asks: Vec<String>,
    pub ends: Vec<String>,
    pub thread: String,
    pub member: String,
    pub message: String,
    pub with: Words,
    pub prefix: String,
    pub unnamed: String,
    pub kept: String,
    pub most: usize,
    pub greets: String,
    pub closes: String,
}
