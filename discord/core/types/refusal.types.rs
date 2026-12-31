use std::error::Error;
use std::fmt;

use serde_json::Value;

use crate::types::fault::Fault;

const SEPARATOR: &str = "; ";
const REFUSED: &str = "E_RUNTIME";
pub(crate) const PARTED: &str = "E_PART";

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

impl fmt::Display for Refusal {
    fn fmt(&self, out: &mut fmt::Formatter<'_>) -> fmt::Result {
        out.write_str(&self.message)
    }
}

impl Error for Refusal {}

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
