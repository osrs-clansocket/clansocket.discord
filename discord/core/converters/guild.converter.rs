use serde_json::{Map, Value};

use crate::converters::record::spoken;
use crate::converters::tie::valued;
use crate::types::argument::Words;
use crate::types::fault::Fault;
use crate::types::field::Form;
use crate::types::guild::{CATEGORIES, CHANNELS, Layout, Named, ROLES, WEBHOOKS};
use crate::types::kind::{Kind, Kinds};

const NOTE: char = '_';
const ROOT: &str = "rootChannels";
const NONE: &str = "null";
const ROLE: &str = "role";
const RIGHTS: [&str; 2] = ["allow", "deny"];

pub(crate) fn rows<'file>(file: &'file Value, key: &str) -> &'file [Value] {
    let rows = file.get(key).and_then(Value::as_array);
    rows.map_or_default(Vec::as_slice)
}

pub(crate) fn word<'file>(row: &'file Map<String, Value>, key: &str) -> &'file str {
    let value = row.get(key).and_then(Value::as_str);
    value.unwrap_or_default()
}

pub(crate) fn is_note(key: &str) -> bool {
    key.starts_with(NOTE)
}

fn listed<'file>(
    (table, path): (&'static str, &str),
    parent: Option<&'file str>,
    rows: &'file [Value],
) -> Vec<Named<'file>> {
    let rows = rows.iter().enumerate();
    let rows = rows.filter_map(|(at, row)| {
        Some(Named {
            table,
            path: format!("{path}[{at}]"),
            parent,
            row: row.as_object()?,
        })
    });
    rows.collect()
}

pub(crate) fn named(file: &Value) -> Vec<Named<'_>> {
    let mut found = listed((ROLES, ROLES), None, rows(file, ROLES));
    let categories = listed((CATEGORIES, CATEGORIES), None, rows(file, CATEGORIES));
    let mut channels = Vec::new();
    for (category, value) in categories.iter().zip(rows(file, CATEGORIES)) {
        let path = format!("{}.{CHANNELS}", category.path);
        let parent = Some(word(category.row, "ref"));
        channels.extend(listed((CHANNELS, &path), parent, rows(value, CHANNELS)));
    }
    found.extend(categories);
    found.extend(channels);
    found.extend(listed((CHANNELS, ROOT), None, rows(file, ROOT)));
    found.extend(listed((WEBHOOKS, WEBHOOKS), None, rows(file, WEBHOOKS)));
    found
}

pub(crate) fn worded(
    kinds: &Kinds,
    kind: &Kind,
    row: &Map<String, Value>,
    own: &[String],
) -> Words {
    let rows = row
        .iter()
        .filter(|(key, _)| !is_note(key) && !own.contains(key));
    let words = rows.filter_map(|(key, value)| {
        let mut fields = kinds.fields_of(kind);
        let Some(field) = fields.find(|field| &field.name == key) else {
            return Some((key.clone(), value.to_string()));
        };
        if value.is_null() {
            let is_cleared = field.clears && !matches!(field.form, Form::Text { .. });
            return is_cleared.then(|| (key.clone(), NONE.to_string()));
        }
        Some((key.clone(), spoken(value, &field.form)?))
    });
    words.collect()
}

pub(crate) fn right(
    kinds: &Kinds,
    layout: &Layout,
    row: &Map<String, Value>,
    (channel, role): (&str, &str),
) -> Result<Map<String, Value>, Vec<Fault>> {
    let tie = kinds.tied(&layout.right).ok_or_else(|| {
        vec![Fault::Declaration {
            reason: format!("no relation {}", layout.right),
        }]
    })?;
    let places = [("channel", channel), ("target", role), ("targetType", ROLE)];
    let places = places.map(|(name, word)| (name.to_string(), word.to_string()));
    let mut words = Words::from(places);
    for name in RIGHTS {
        let value = row.get(name).filter(|value| !value.is_null());
        if let Some(word) = value.and_then(|value| spoken(value, &Form::Permissions)) {
            words.insert(name.to_string(), word);
        }
    }
    valued(kinds, tie, &words, true)
}
