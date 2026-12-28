use durability::{read_stamp, stamped};
use serde_json::{Value, json};

const LEAST: usize = 17;
const MOST: usize = 20;
const SEPARATOR: char = ',';
const EPOCH_MS: u64 = 1_420_070_400_000;
const BELOW_TIME: u32 = 22;

pub(crate) fn is_digits(word: &str) -> bool {
    !word.is_empty() && word.bytes().all(|byte| byte.is_ascii_digit())
}

pub(crate) fn identity(word: &str) -> Option<Value> {
    let is_id = is_digits(word) && (LEAST..=MOST).contains(&word.len());
    is_id.then(|| json!(word))
}

pub(crate) fn identities(word: &str, most: usize) -> Option<Value> {
    let words = word.split(SEPARATOR).map(str::trim);
    let ids: Option<Vec<Value>> = words
        .filter(|word| !word.is_empty())
        .map(identity)
        .collect();
    ids.filter(|ids| ids.len() <= most).map(Value::Array)
}

pub(crate) fn made_at(id: &str) -> Option<u64> {
    let id: u64 = id.parse().ok()?;
    Some((id >> BELOW_TIME) + EPOCH_MS)
}

pub(crate) fn read_whole_stamp(text: &str) -> Option<u64> {
    read_stamp(text).filter(|at_ms| stamped(*at_ms) == text)
}

pub(crate) fn made_id(at_ms: u64, count: u64) -> String {
    let since = at_ms.saturating_sub(EPOCH_MS);
    ((since << BELOW_TIME) | count).to_string()
}
