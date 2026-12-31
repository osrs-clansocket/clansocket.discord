use serde_json::{Value, json};

const TEXTS: [&str; 4] = ["/title", "/description", "/footer/text", "/author/name"];
const FIELDS: &str = "/fields";
const ROW: [&str; 2] = ["/name", "/value"];
const NOBODY: &str = "none";
const MENTIONED: [&str; 3] = ["users", "roles", "everyone"];
const SEPARATOR: char = ',';

pub(crate) fn objects(word: &str, most: usize) -> Option<Vec<Value>> {
    let rows = match serde_json::from_str(word).ok()? {
        Value::Array(rows) => rows,
        one => vec![one],
    };
    let is_whole = rows.len() <= most && rows.iter().all(Value::is_object);
    is_whole.then_some(rows)
}

fn count(value: &Value, places: &[&str]) -> usize {
    let texts = places.iter().filter_map(|place| value.pointer(place));
    let texts = texts.filter_map(Value::as_str);
    texts.map(|text| text.chars().count()).sum()
}

fn characters(embed: &Value) -> usize {
    let rows = embed.pointer(FIELDS).and_then(Value::as_array);
    let rows = rows.into_iter().flatten();
    count(embed, &TEXTS) + rows.map(|row| count(row, &ROW)).sum::<usize>()
}

pub(crate) fn embeds(word: &str, most: usize, longest: usize) -> Option<Value> {
    let rows = objects(word, most)?;
    let total: usize = rows.iter().map(characters).sum();
    (total <= longest).then_some(Value::Array(rows))
}

pub(crate) fn mentions(word: &str) -> Option<Value> {
    if word == NOBODY {
        return Some(json!({"parse": []}));
    }
    let words: Vec<&str> = word.split(SEPARATOR).map(str::trim).collect();
    let is_known = words.iter().all(|word| MENTIONED.contains(word));
    is_known.then(|| json!({"parse": words}))
}
