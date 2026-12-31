use std::collections::BTreeMap;

use serde::Deserialize;

const JOINER: char = '.';
const UNPLAIN: &str = "is no plain lower-case word";

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Marker {
    pub identity: String,
    pub width: usize,
    #[serde(default)]
    pub names: BTreeMap<String, String>,
}

impl Marker {
    #[must_use]
    pub fn shown(&self, identity: &str) -> String {
        self.names.get(identity).map_or_else(
            || identity.to_string(),
            |name| format!("{name}{JOINER}{identity}"),
        )
    }

    #[must_use]
    pub fn faults(&self) -> Vec<String> {
        self.names
            .values()
            .filter(|name| {
                name.is_empty() || !name.bytes().all(|letter| letter.is_ascii_lowercase())
            })
            .map(|name| format!("device name {name:?} {UNPLAIN}"))
            .collect()
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Slot {
    pub store: String,
    pub before: String,
    pub after: String,
}
