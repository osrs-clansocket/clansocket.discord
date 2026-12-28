use serde_json::{Map, Value, json};

use crate::formatters::field::expected;
use crate::rules::field::sorted;
use crate::types::fault::Fault;
use crate::types::field::{Field, Form, Rights};

const NONE: &str = "null";
const NO_RIGHTS: &str = "0";
const SEPARATOR: char = ',';
const HASH: char = '#';
const COLOUR_DIGITS: usize = 6;
const HEXADECIMAL: u32 = 16;
const ID_LEAST: usize = 17;
const ID_MOST: usize = 20;
const PICTURE: &str = "data:image/";
const PICTURES: [&str; 3] = ["gif", "jpeg", "png"];
const ENCODED: &str = ";base64,";
const FIRST: &str = "primary_color";
const FURTHER: [&str; 2] = ["secondary_color", "tertiary_color"];

fn number(word: &str, least: i64, most: i64) -> Option<Value> {
    let number: i64 = word.parse().ok()?;
    (least..=most).contains(&number).then(|| json!(number))
}

fn text(word: &str, least: usize, most: usize, banned: &[String]) -> Option<Value> {
    let count = word.chars().count();
    let lower = word.to_lowercase();
    let is_free = !banned.iter().any(|banned| lower.contains(banned));
    ((least..=most).contains(&count) && is_free).then(|| json!(word))
}

pub(crate) fn is_digits(word: &str) -> bool {
    !word.is_empty() && word.bytes().all(|byte| byte.is_ascii_digit())
}

fn identity(word: &str) -> Option<Value> {
    let is_id = is_digits(word) && (ID_LEAST..=ID_MOST).contains(&word.len());
    is_id.then(|| json!(word))
}

fn identities(word: &str, most: usize) -> Option<Value> {
    let words = word.split(SEPARATOR).map(str::trim);
    let ids: Option<Vec<Value>> = words
        .filter(|word| !word.is_empty())
        .map(identity)
        .collect();
    ids.filter(|ids| ids.len() <= most).map(Value::Array)
}

fn marked(word: &str, bit: u64, held: Option<&Value>) -> Option<Value> {
    let is_on: bool = word.parse().ok()?;
    let bits = held.and_then(Value::as_u64).unwrap_or_default();
    Some(json!(if is_on { bits | bit } else { bits & !bit }))
}

fn colours(word: &str, held: Option<&Value>) -> Option<Value> {
    let digits = word.strip_prefix(HASH)?;
    let is_colour =
        digits.len() == COLOUR_DIGITS && digits.bytes().all(|byte| byte.is_ascii_hexdigit());
    if !is_colour {
        return None;
    }
    let mut colours = Map::new();
    let first = u32::from_str_radix(digits, HEXADECIMAL).ok()?;
    colours.insert(FIRST.to_string(), json!(first));
    for key in FURTHER {
        let value = held.and_then(|held| held.get(key)).cloned();
        colours.insert(key.to_string(), value.unwrap_or_default());
    }
    Some(Value::Object(colours))
}

fn picture(word: &str) -> Option<Value> {
    let (kind, content) = word.strip_prefix(PICTURE)?.split_once(ENCODED)?;
    (PICTURES.contains(&kind) && !content.is_empty()).then(|| json!(word))
}

fn permissions(word: &str, rights: &Rights) -> Option<Value> {
    if is_digits(word) {
        let bits: u64 = word.parse().ok()?;
        return Some(json!(bits.to_string()));
    }
    let mut bits = 0_u64;
    for name in word.split(SEPARATOR).map(str::trim) {
        if !name.is_empty() {
            bits |= 1_u64.checked_shl(*rights.get(name)?)?;
        }
    }
    Some(json!(bits.to_string()))
}

fn spoken(value: &Value) -> Option<String> {
    match value {
        Value::String(word) => Some(word.clone()),
        _ => serde_json::to_string(value).ok(),
    }
}

pub(crate) fn unsaid(field: &Field) -> Option<Value> {
    match field.form {
        _ if field.clears => Some(Value::Null),
        Form::Switch => Some(json!(false)),
        Form::Permissions => Some(json!(NO_RIGHTS)),
        _ => None,
    }
}

fn record(asked: &Map<String, Value>, fields: &[Field], rights: &Rights) -> Option<Value> {
    let is_known = |name: &String| fields.iter().any(|field| &field.name == name);
    if !asked.keys().all(is_known) {
        return None;
    }
    let mut made = Map::new();
    for field in fields {
        let value = match asked.get(&field.name) {
            Some(value) if !value.is_null() => {
                Some(converted(field, &spoken(value)?, None, rights).ok()?)
            }
            _ if field.required => return None,
            _ => unsaid(field),
        };
        match (value, &field.key, &field.form) {
            (Some(value), Some(key), _) => {
                made.insert(key.clone(), value);
            }
            (Some(Value::Object(mut parts)), None, _) => made.append(&mut parts),
            (_, None, Form::Record { fields, .. }) => {
                let keys = fields.iter().filter_map(|field| field.key.clone());
                made.extend(keys.map(|key| (key, Value::Null)));
            }
            _ => {}
        }
    }
    Some(Value::Object(made))
}

fn alone(made: Value, clears: bool) -> Option<Value> {
    let parts = made.as_object()?.values();
    match parts.filter(|value| !value.is_null()).count() {
        0 => clears.then_some(Value::Null),
        1 => Some(made),
        _ => None,
    }
}

fn bits(record: &Value, key: &str) -> u64 {
    let word = record.get(key).and_then(Value::as_str);
    word.and_then(|word| word.parse().ok()).unwrap_or_default()
}

pub(crate) fn is_disjoint(record: &Value, keys: &[String]) -> bool {
    let mut seen = 0;
    keys.iter().all(|key| {
        let bits = bits(record, key);
        let is_free = seen & bits == 0;
        seen |= bits;
        is_free
    })
}

fn is_single(records: &[Value], by: &str) -> bool {
    let named: Vec<_> = records.iter().map(|record| record.get(by)).collect();
    named
        .iter()
        .enumerate()
        .all(|(at, name)| !named[..at].contains(name))
}

fn taken(records: &mut [Value], held: Option<&Value>, by: &str, key: &str) {
    let held: Vec<&Value> = held
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .collect();
    for record in records {
        let twin = held.iter().find(|held| held.get(by) == record.get(by));
        let id = twin.and_then(|twin| twin.get(key));
        if let (Some(id), Some(record)) = (id, record.as_object_mut()) {
            record.entry(key).or_insert_with(|| id.clone());
        }
    }
}

fn records(word: &str, form: &Form, held: Option<&Value>, rights: &Rights) -> Option<Value> {
    let Form::Records {
        most,
        by,
        takes,
        ordered,
        disjoint,
        fields,
    } = form
    else {
        return None;
    };
    let asked: Vec<Map<String, Value>> = serde_json::from_str(word).ok()?;
    let made: Option<Vec<Value>> = asked
        .iter()
        .map(|asked| record(asked, fields, rights))
        .collect();
    let mut made = made?;
    let is_whole = made.len() <= *most
        && is_single(&made, by)
        && made.iter().all(|record| is_disjoint(record, disjoint));
    if !is_whole {
        return None;
    }
    if let Some(key) = takes {
        taken(&mut made, held, by, key);
    }
    Some(Value::Array(if *ordered { made } else { sorted(made, by) }))
}

pub(crate) fn converted(
    field: &Field,
    word: &str,
    held: Option<&Value>,
    rights: &Rights,
) -> Result<Value, Fault> {
    let is_text = matches!(field.form, Form::Text { .. });
    if field.clears && (word.is_empty() || (word == NONE && !is_text)) {
        return Ok(Value::Null);
    }
    let value = match &field.form {
        Form::Text {
            least,
            most,
            banned,
        } => text(word, *least, *most, banned),
        Form::Number { least, most } => number(word, *least, *most),
        Form::Switch => word.parse().ok().map(Value::Bool),
        Form::Colours => colours(word, held),
        Form::Identity => identity(word),
        Form::Picture => picture(word),
        Form::Choice(words) => words.get(word).map(|value| json!(value)),
        Form::Permissions => permissions(word, rights),
        Form::Bit(bit) => marked(word, *bit, held),
        Form::Identities { most } => identities(word, *most),
        Form::Content { most } => text(word, 1, *most, &[])
            .map(|text| json!({"content": text, "allowed_mentions": {"parse": []}})),
        Form::Record {
            alone: is_alone,
            fields,
        } => serde_json::from_str(word)
            .ok()
            .and_then(|asked: Map<String, Value>| record(&asked, fields, rights))
            .and_then(|made| match is_alone {
                true => alone(made, field.clears),
                false => Some(made),
            }),
        Form::Records { .. } => records(word, &field.form, held, rights),
    };
    value.ok_or_else(|| Fault::Unfit {
        name: field.name.clone(),
        expects: expected(&field.form, rights),
        got: word.to_string(),
    })
}
