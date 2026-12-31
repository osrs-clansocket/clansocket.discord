use std::error::Error;
use std::fmt;

#[derive(Debug)]
pub enum Fault {
    Kept(durability::Fault),
    Written(serde_json::Error),
    Unplanned(String),
    Misplaced { line: usize, cause: String },
    Other { held: String, asked: String },
    Unopened,
    Taken,
}

impl fmt::Display for Fault {
    fn fmt(&self, form: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Kept(fault) => write!(form, "{fault}"),
            Self::Written(error) => write!(form, "the event has no written form: {error}"),
            Self::Unplanned(cause) => write!(form, "the plan is refused: {cause}"),
            Self::Misplaced { line, cause } => write!(form, "event {line}: {cause}"),
            Self::Other { held, asked } => {
                write!(
                    form,
                    "the record holds the change {held}, and {asked} was asked"
                )
            }
            Self::Unopened => form.write_str("the record holds no change"),
            Self::Taken => form.write_str("another run holds the folder of the record"),
        }
    }
}

impl Error for Fault {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            Self::Kept(fault) => Some(fault),
            Self::Written(error) => Some(error),
            Self::Unplanned(_)
            | Self::Misplaced { .. }
            | Self::Other { .. }
            | Self::Unopened
            | Self::Taken => None,
        }
    }
}

impl From<durability::Fault> for Fault {
    fn from(fault: durability::Fault) -> Self {
        Self::Kept(fault)
    }
}
