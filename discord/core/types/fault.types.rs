use std::error::Error;
use std::fmt;

const SEPARATOR: &str = ", ";

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Fault {
    Declaration {
        reason: String,
    },
    Unknown {
        kind: String,
        name: String,
        known: Vec<String>,
    },
    Missing {
        kind: String,
        name: String,
    },
    Once {
        kind: String,
        name: String,
    },
    Later {
        kind: String,
        name: String,
    },
    Unfit {
        name: String,
        expects: String,
        got: String,
    },
    Foreign {
        kind: String,
        reason: String,
    },
    Unread {
        name: String,
        reason: String,
    },
    Unkept {
        reason: String,
    },
    Taken {
        at_ms: u64,
    },
}

impl fmt::Display for Fault {
    fn fmt(&self, out: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Declaration { reason } => {
                write!(out, "the declaration of the kinds is refused: {reason}")
            }
            Self::Unknown { kind, name, known } => {
                let known = known.join(SEPARATOR);
                write!(out, "a {kind} has no field {name}. Its fields: {known}")
            }
            Self::Missing { kind, name } => write!(out, "a {kind} needs {name}"),
            Self::Once { kind, name } => {
                write!(out, "{name} of a {kind} is set at its creation alone")
            }
            Self::Later { kind, name } => {
                write!(out, "{name} of a {kind} is set by an edit alone")
            }
            Self::Unfit { name, expects, got } => {
                write!(out, "{name} takes {expects}, and got {got:?}")
            }
            Self::Foreign { kind, reason } => write!(out, "this {kind} stays as it is: {reason}"),
            Self::Unread { name, reason } => write!(out, "{name} was not read: {reason}"),
            Self::Unkept { reason } => {
                write!(out, "the record of the change is not kept: {reason}")
            }
            Self::Taken { at_ms } => {
                write!(out, "the journal holds another change of {at_ms}")
            }
        }
    }
}

impl Error for Fault {}

impl From<Fault> for Vec<Fault> {
    fn from(fault: Fault) -> Self {
        vec![fault]
    }
}
