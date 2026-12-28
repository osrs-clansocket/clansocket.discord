use crate::declarations::KIND;
use crate::types::fault::Fault;
use crate::types::kind::Kinds;
use crate::validators::kind::checked;

pub(crate) fn read(text: &str) -> Result<Kinds, Vec<Fault>> {
    let kinds = serde_json::from_str(text).map_err(|error| {
        vec![Fault::Declaration {
            reason: error.to_string(),
        }]
    })?;
    checked(kinds)
}

pub fn declared() -> Result<Kinds, Vec<Fault>> {
    read(KIND)
}
