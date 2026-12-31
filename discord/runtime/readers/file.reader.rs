use std::fs;
use std::path::Path;

use serde_json::{Value, json};

use crate::types::argument::Words;
use crate::types::fault::Fault;
use crate::types::field::Form;
use crate::types::kind::{Kind, Kinds};
use crate::types::request::Upload;

const SEPARATOR: char = ',';
const MOST_BYTES: u64 = 100 * 1024 * 1024;
const NO_FILE: &str = "it is no file";
const CHANGED: &str = "its size is another one than the plan holds";

pub(crate) fn filed(path: &str) -> Result<Value, Fault> {
    let unread = |reason: String| Fault::Unread {
        name: path.to_string(),
        reason,
    };
    let text = fs::read_to_string(path).map_err(|error| unread(error.to_string()))?;
    serde_json::from_str(&text).map_err(|error| unread(error.to_string()))
}

pub(crate) fn sized(path: &str) -> Result<u64, String> {
    let facts = fs::metadata(path).map_err(|error| error.to_string())?;
    if facts.is_file() {
        Ok(facts.len())
    } else {
        Err(NO_FILE.to_string())
    }
}

pub(crate) fn content(path: &str, most: u64) -> Result<Vec<u8>, String> {
    if sized(path)? > most {
        return Err(format!("it holds more than {most} bytes"));
    }
    fs::read(path).map_err(|error| error.to_string())
}

fn row(at: usize, path: &str) -> Result<Value, Fault> {
    let name = Path::new(path).file_name();
    let name = name.map(|name| name.to_string_lossy().to_string());
    let unread = |reason: String| Fault::Unread {
        name: path.to_string(),
        reason,
    };
    let bytes = sized(path).map_err(unread)?;
    if bytes > MOST_BYTES {
        return Err(unread(format!("it holds more than {MOST_BYTES} bytes")));
    }
    Ok(json!({"id": at, "filename": name.unwrap_or_default(), "path": path, "bytes": bytes}))
}

pub(crate) fn named(kinds: &Kinds, kind: &Kind, mut words: Words) -> Result<Words, Fault> {
    let mut fields = kinds.fields_of(kind);
    let field = fields.find(|field| matches!(field.form, Form::Files { .. }));
    let word = field.and_then(|field| words.get_mut(&field.name));
    let Some(word) = word else {
        return Ok(words);
    };
    let paths = word.split(SEPARATOR).map(str::trim);
    let paths = paths.filter(|path| !path.is_empty()).enumerate();
    let rows: Result<Vec<Value>, Fault> = paths.map(|(at, path)| row(at, path)).collect();
    *word = Value::Array(rows?).to_string();
    Ok(words)
}

pub(crate) fn opened(files: &[Upload]) -> Result<Vec<(String, Vec<u8>)>, String> {
    let rows = files.iter().map(|file| {
        let said = |reason: String| format!("{}: {reason}", file.path);
        let content = content(&file.path, file.bytes).map_err(said)?;
        if u64::try_from(content.len()) == Ok(file.bytes) {
            Ok((file.filename.clone(), content))
        } else {
            Err(said(CHANGED.to_string()))
        }
    });
    rows.collect()
}
