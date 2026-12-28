use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::types::fault::Fault;

pub(crate) fn place_of(beside: &Path, guild: &str) -> PathBuf {
    beside.join(format!(".csd-refs.{guild}.json"))
}

pub(crate) fn kept(beside: &Path, guild: &str) -> Result<Value, Fault> {
    let unread = |reason: String| Fault::Unread {
        name: "the kept ids".to_string(),
        reason,
    };
    match fs::read_to_string(place_of(beside, guild)) {
        Ok(text) if text.trim().is_empty() => Ok(Value::Null),
        Ok(text) => serde_json::from_str(&text).map_err(|error| unread(error.to_string())),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(Value::Null),
        Err(error) => Err(unread(error.to_string())),
    }
}
