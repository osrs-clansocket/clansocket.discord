use std::collections::BTreeSet;
use std::fs;
use std::path::Path;

use durability::read_lines;

use crate::converters::history::past;
use crate::converters::history_guild::formerly;
use crate::converters::identity::is_digits;
use crate::types::fault::Fault;
use crate::types::history::Past;
use crate::types::history_guild::Row;

const HERE: &str = ".";
const PLACES: [(&str, &str); 2] = [("mutations.", ".jsonl"), (".csd-refs.", ".json")];

fn unread(error: &impl ToString) -> Fault {
    Fault::Unread {
        name: "the former journal".to_string(),
        reason: error.to_string(),
    }
}

fn lines<T>(
    beside: &Path,
    guild: &str,
    line: impl Fn(&str) -> Result<T, String>,
) -> Result<Vec<T>, Fault> {
    let path = beside.join(format!("mutations.{guild}.jsonl"));
    let held = read_lines(&path, line).map(|held| held.lines);
    held.map_err(|error| unread(&error))
}

pub(crate) fn pasts(beside: &Path, guild: &str) -> Result<Vec<Past>, Fault> {
    lines(beside, guild, past)
}

pub(crate) fn formers(beside: &Path, guild: &str) -> Result<Vec<Row>, Fault> {
    lines(beside, guild, formerly)
}

pub(crate) fn tracked(beside: &Path) -> Result<BTreeSet<String>, Fault> {
    let is_here = beside.as_os_str().is_empty();
    let folder = if is_here { Path::new(HERE) } else { beside };
    let mut found = BTreeSet::new();
    for file in fs::read_dir(folder).map_err(|error| unread(&error))? {
        let name = file.map_err(|error| unread(&error))?.file_name();
        let name = name.to_string_lossy();
        let ids = PLACES.iter().filter_map(|(head, tail)| {
            let id = name.strip_prefix(head)?.strip_suffix(tail)?;
            is_digits(id).then(|| id.to_string())
        });
        found.extend(ids);
    }
    Ok(found)
}
