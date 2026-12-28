use serde_json::{Map, Value, json};

use crate::converters::embed::{embeds, mentions, objects};
use crate::converters::identity::{identities, identity, is_digits};
use crate::converters::image::is_encoded;
use crate::converters::record::{alone, record, records};
use crate::formatters::field::expected;
use crate::types::fault::Fault;
use crate::types::field::{Field, Form, Rights};

const NONE: &str = "null";
const SEPARATOR: char = ',';
const HASH: char = '#';
const COLOUR_DIGITS: usize = 6;
const HEXADECIMAL: u32 = 16;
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

fn marked(word: &str, bit: u64, held: Option<&Value>) -> Option<Value> {
    let is_on: bool = word.parse().ok()?;
    let held = held.filter(|held| !held.is_null());
    let bits = held.map_or(Some(0), Value::as_u64)?;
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
        Form::Picture => is_encoded(word).then(|| json!(word)),
        Form::Choice(words) => words.get(word).map(|value| json!(value)),
        Form::Word(words) => words.iter().any(|known| known == word).then(|| json!(word)),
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
        Form::Embeds { most, characters } => embeds(word, *most, *characters),
        Form::Rows { most } | Form::Files { most } => objects(word, *most).map(Value::Array),
        Form::Mentions => mentions(word),
    };
    value.ok_or_else(|| Fault::Unfit {
        name: field.name.clone(),
        expects: expected(&field.form, rights),
        got: word.to_string(),
    })
}
