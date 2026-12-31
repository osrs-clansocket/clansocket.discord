use serde_json::{Map, Value};

use crate::adapters::request::{Client, IMAGE_BYTES};
use crate::converters::image::{encoded, is_encoded};
use crate::readers::file::content;
use crate::types::argument::Words;
use crate::types::fault::Fault;
use crate::types::field::{Field, Form};
use crate::types::kind::{Kind, Kinds};

const ADDRESS: &str = "https://";
const NONE: &str = "null";
const MOVING: &str = "a_";
const JOINED: char = '_';
const ID: &str = "{id}";
const HASH: &str = "{hash}";
const NO_PICTURE: &str = "it is no gif, jpeg or png picture";

fn pictures<'held>(kinds: &'held Kinds, kind: &'held Kind) -> impl Iterator<Item = &'held Field> {
    let fields = kinds.fields_of(kind);
    fields.filter(|field| field.form == Form::Picture)
}

pub(crate) fn given(
    client: &Client,
    kinds: &Kinds,
    kind: &Kind,
    words: &Words,
) -> Result<Words, Fault> {
    let mut words = words.clone();
    for field in pictures(kinds, kind) {
        let Some(word) = words.get_mut(&field.name) else {
            continue;
        };
        if word.is_empty() || word == NONE || is_encoded(word) {
            continue;
        }
        let content = if word.starts_with(ADDRESS) {
            client.image(word)
        } else {
            content(word, IMAGE_BYTES)
        };
        let made = content.and_then(|content| encoded(&content).ok_or(NO_PICTURE.to_string()));
        *word = made.map_err(|reason| Fault::Unread {
            name: format!("the {} {word}", field.name),
            reason,
        })?;
    }
    Ok(words)
}

pub(crate) fn former(
    client: &Client,
    kinds: &Kinds,
    kind: &Kind,
    held: &mut Map<String, Value>,
    is_asked: impl Fn(&str) -> bool,
) {
    let id = held.get("id").and_then(Value::as_str);
    let id = id.unwrap_or_default().to_string();
    for field in pictures(kinds, kind).filter(|field| is_asked(&field.name)) {
        let Some(key) = &field.key else { continue };
        let hash = held.get(key).and_then(Value::as_str).unwrap_or_default();
        let is_hash = |digit: char| digit.is_ascii_alphanumeric() || digit == JOINED;
        let Some(path) = kind.images.get(key).filter(|_| hash.chars().all(is_hash)) else {
            continue;
        };
        if hash.is_empty() {
            continue;
        }
        let ending = if hash.starts_with(MOVING) {
            "gif"
        } else {
            "png"
        };
        let path = path.replace(ID, &id).replace(HASH, hash);
        let content = client.held_image(&format!("{path}.{ending}")).ok();
        if let Some(word) = content.and_then(|content| encoded(&content)) {
            held.insert(key.clone(), Value::String(word));
        }
    }
}
