use std::collections::BTreeSet;

use crate::types::fault::Fault;
use crate::types::kind::Kinds;
use crate::types::tie::Tie;

const OPEN: char = '{';
const CLOSE: char = '}';
const GUILD: &str = "guild";

pub(crate) fn faults(kinds: &Kinds, tie: &Tie) -> Vec<Fault> {
    let name = &tie.name;
    let mut faults = Vec::new();
    let mut refuse = |reason: String| faults.push(Fault::Declaration { reason });
    for row in tie.places.iter().chain(&tie.fields) {
        if !kinds.fields.contains_key(row) {
            refuse(format!("{name}: no field {row}"));
        }
    }
    let places: BTreeSet<&str> = kinds
        .rows(&tie.places)
        .filter_map(|field| field.key.as_deref())
        .collect();
    if !places.contains(tie.thing.as_str()) {
        refuse(format!("{name}: no place {}", tie.thing));
    }
    let needs = tie.needs.iter().map(|need| &need.path);
    for path in needs.chain([&tie.path, &tie.look]) {
        let parts = path.split(OPEN).skip(1);
        let open = parts.filter_map(|part| part.split(CLOSE).next());
        for place in open.filter(|place| *place != GUILD && !places.contains(place)) {
            refuse(format!("{name}: no place {place} of {path}"));
        }
    }
    faults
}
