use durability::{read_stamp, stamped};
use serde_json::{Map, Value, json};

use crate::converters::disclosure::{disclosed, veil};
use crate::types::history::{Past, Renaming};
use crate::types::history_guild::Row;

const TIME: &str = "/ts";
const COMMAND: &str = "/verb";
const INVERSE: &str = "/inverse/verb";
const WORDS: &str = "/inverse/args";
const UNDONE: &str = "/plan/undoOf/ts";
const UNDO: &str = "undo";
const CHANNEL: &str = "/plan/channelId";
const KEY: &str = "/plan/idempotencyKey";
const MESSAGE: &str = "/result/messageId";

pub(crate) fn read_whole_stamp(text: &str) -> Option<u64> {
    read_stamp(text).filter(|at_ms| stamped(*at_ms) == text)
}

pub(crate) fn past(line: &str) -> Result<Past, String> {
    let row: Value = serde_json::from_str(line).map_err(|error| error.to_string())?;
    let text = |place: &str| row.pointer(place).and_then(Value::as_str);
    let at = |place: &str| text(place).and_then(read_whole_stamp);
    let command = text(COMMAND).ok_or("a change without its command")?;
    let words = row.pointer(WORDS).and_then(Value::as_object);
    Ok(Past {
        at_ms: at(TIME).ok_or("a change without its time")?,
        command: command.to_string(),
        inverse: text(INVERSE).map(|name| (name.to_string(), words.cloned().unwrap_or_default())),
        undoes: at(UNDONE).filter(|_| command == UNDO),
        message: match (text(CHANNEL), text(KEY), text(MESSAGE)) {
            (Some(channel), Some(key), Some(id)) => {
                Some((channel.to_string(), key.to_string(), id.to_string()))
            }
            _ => None,
        },
    })
}

pub(crate) fn formerly(line: &str) -> Result<Row, String> {
    let held = past(line)?;
    let row: Value = serde_json::from_str(line).map_err(|error| error.to_string())?;
    let text = |place: &str| row.pointer(place).and_then(Value::as_str);
    let says = text("/result/summary").or_else(|| text("/plan/description"));
    let part = |key: &str| row.get(key).cloned().unwrap_or_default();
    let body = json!({"plan": part("plan"), "result": part("result"), "inverse": part("inverse")});
    Ok(Row {
        at_ms: held.at_ms,
        reason: text("/reason").map(veil),
        says: veil(says.unwrap_or_default()),
        open: row
            .pointer("/result/errors")
            .and_then(Value::as_u64)
            .unwrap_or(0),
        body: disclosed(&body),
        undoes: held.undoes,
        has_inverse: held.inverse.is_some(),
        is_undone: false,
        command: held.command,
    })
}

fn spoken(value: &Value, is_turned: bool) -> Option<String> {
    match value {
        Value::Null => None,
        Value::Bool(is_on) => Some((is_on != &is_turned).to_string()),
        Value::String(word) => Some(word.clone()),
        Value::Number(_) | Value::Array(_) | Value::Object(_) => Some(value.to_string()),
    }
}

fn fits(row: &Renaming, command: &str, name: &str, words: &Map<String, Value>) -> bool {
    let is_of = row.of.as_ref().is_none_or(|of| of == command);
    let mut when = row.when.iter();
    row.from == name && is_of && when.all(|(key, value)| words.get(key) == Some(value))
}

pub(crate) fn renamed(
    rows: &[Renaming],
    command: &str,
    name: &str,
    words: &Map<String, Value>,
) -> Vec<String> {
    let mut rows = rows.iter();
    let row = rows.find(|row| fits(row, command, name, words));
    let is_dropped = |key: &String| row.is_some_and(|row| row.drops.contains(key));
    let kept = words.iter().filter(|(key, _)| !is_dropped(key));
    let given = kept.filter_map(|(key, value)| {
        let key = row.and_then(|row| row.names.get(key)).unwrap_or(key);
        let is_turned = row.is_some_and(|row| row.turns.contains(key));
        Some(format!("--{key}={}", spoken(value, is_turned)?))
    });
    let with = row.into_iter().flat_map(|row| &row.with);
    let with = with.map(|(key, word)| format!("--{key}={word}"));
    let name = row.map_or(name, |row| &row.to).to_string();
    [name].into_iter().chain(given).chain(with).collect()
}
