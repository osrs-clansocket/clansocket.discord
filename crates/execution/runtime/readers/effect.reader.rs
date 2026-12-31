use std::path::Path;

use durability::read_lines;

use crate::resolvers::effect::folded;
use crate::types::effect::{Change, Event};
use crate::types::fault::Fault;

pub fn read(record: &Path) -> Result<Option<Change>, Fault> {
    let found = read_lines(record, |line| serde_json::from_str::<Event>(line))?;
    folded(found.lines)
}
