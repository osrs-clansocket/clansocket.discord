use std::collections::BTreeSet;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use crate::readers::file::running;
use crate::resolvers::path::THREADS;

const THREAD_NAME: &str = "comm";
const THREAD_CHILDREN: &str = "children";
const THREAD_STATUS: &str = "stat";
const NAME_END: char = ')';
const FLAGS_FIELD: usize = 6;
const EXITING: u64 = 0x4;

fn tasks() -> io::Result<Vec<PathBuf>> {
    let listed = fs::read_dir(THREADS)?;
    listed.map(|each| each.map(|entry| entry.path())).collect()
}

#[must_use]
pub fn exiting(status: &str) -> Option<bool> {
    let fields = &status[status.rfind(NAME_END)? + 1..];
    let flags: u64 = fields.split_whitespace().nth(FLAGS_FIELD)?.parse().ok()?;
    Some(flags & EXITING != 0)
}

fn task_text(task: &Path, file: &str) -> io::Result<Option<String>> {
    running(fs::read_to_string(task.join(file)))
}

fn live(task: &Path) -> io::Result<bool> {
    Ok(task_text(task, THREAD_STATUS)?
        .and_then(|status| exiting(&status))
        .is_some_and(|exiting| !exiting))
}

pub fn threads() -> io::Result<BTreeSet<String>> {
    let mut names = BTreeSet::new();
    for task in tasks()? {
        if !live(&task)? {
            continue;
        }
        if let Some(name) = task_text(&task, THREAD_NAME)? {
            names.insert(name.trim().to_owned());
        }
    }
    Ok(names)
}

pub fn children() -> io::Result<BTreeSet<u32>> {
    let mut found = BTreeSet::new();
    for task in tasks()? {
        let Some(listed) = task_text(&task, THREAD_CHILDREN)? else {
            continue;
        };
        found.extend(
            listed
                .split_whitespace()
                .filter_map(|id| id.parse::<u32>().ok()),
        );
    }
    Ok(found)
}
