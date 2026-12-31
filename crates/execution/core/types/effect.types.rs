use std::collections::BTreeMap;
use std::error::Error;
use std::fmt;

use serde::{Deserialize, Serialize};

pub const VERSION: u32 = 1;
pub(crate) const WHOLE: &str = "every effect is done";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Repeat {
    Same,
    Second,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Effect {
    pub identity: String,
    pub says: String,
    pub repeat: Repeat,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub grounds: Option<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Plan {
    pub version: u32,
    pub identity: String,
    pub purpose: String,
    pub effects: Vec<Effect>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase", deny_unknown_fields)]
pub enum Outcome {
    Done { answer: String },
    Failed { reason: String },
    Uncertain { reason: String },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Shortfall {
    Failed { reason: String },
    Uncertain { reason: String },
}

impl fmt::Display for Shortfall {
    fn fmt(&self, form: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Failed { reason } => write!(form, "the effect failed: {reason}"),
            Self::Uncertain { reason } => write!(form, "the effect is uncertain: {reason}"),
        }
    }
}

impl Error for Shortfall {}

impl From<Result<String, Shortfall>> for Outcome {
    fn from(made: Result<String, Shortfall>) -> Self {
        match made {
            Ok(answer) => Self::Done { answer },
            Err(Shortfall::Failed { reason }) => Self::Failed { reason },
            Err(Shortfall::Uncertain { reason }) => Self::Uncertain { reason },
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Reading {
    Present { answer: String },
    Absent,
    Unknown,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase", deny_unknown_fields)]
pub enum Event {
    Opened {
        plan: Plan,
    },
    Started {
        effect: String,
    },
    Ended {
        effect: String,
        outcome: Outcome,
    },
    Settled {
        effect: String,
        answer: Option<String>,
    },
    Closed {
        reason: String,
    },
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub enum Standing {
    #[default]
    Untried,
    Done(String),
    Failed(String),
    Uncertain(String),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Change {
    pub plan: Plan,
    pub(crate) standings: BTreeMap<String, Standing>,
    pub(crate) closed: Option<String>,
}

impl Change {
    #[must_use]
    pub fn standing(&self, effect: &str) -> Standing {
        self.standings.get(effect).cloned().unwrap_or_default()
    }

    #[must_use]
    pub fn answer(&self, effect: &str) -> Option<&str> {
        match self.standings.get(effect)? {
            Standing::Done(answer) => Some(answer),
            Standing::Untried | Standing::Failed(_) | Standing::Uncertain(_) => None,
        }
    }

    #[must_use]
    pub fn left(&self) -> Vec<&Effect> {
        let effects = self.plan.effects.iter();
        effects
            .filter(|effect| self.answer(&effect.identity).is_none())
            .collect()
    }

    #[must_use]
    pub fn closed(&self) -> Option<&str> {
        self.closed.as_deref()
    }

    #[must_use]
    pub fn is_whole(&self) -> bool {
        self.closed() == Some(WHOLE)
    }
}
