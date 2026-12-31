use std::fs;
use std::os::unix::fs::MetadataExt;
use std::path::PathBuf;

use crate::resolvers::path::{Paths, RUNNING_PROGRAM, workspace};

const UNDECLARED: &str = "the paths declaration names no scratch folder";
const APART: &str = "scratch";

pub fn home() -> Result<PathBuf, String> {
    let paths = Paths::load(workspace()).map_err(|error| error.to_string())?;
    paths.scratch().ok_or_else(|| UNDECLARED.to_string())
}

pub fn owner() -> Result<u32, String> {
    fs::symlink_metadata(RUNNING_PROGRAM)
        .map(|found| found.uid())
        .map_err(|error| format!("{RUNNING_PROGRAM}: {error}"))
}

#[must_use]
pub fn apart(owner: u32) -> PathBuf {
    std::env::temp_dir().join(format!("{APART}.{owner}"))
}
