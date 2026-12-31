use serde_json::{Map, Value};

use crate::types::guild::{CATEGORIES, CHANNELS, Named, ROLES, WEBHOOKS};

const ROOT: &str = "rootChannels";

pub(crate) fn rows<'file>(file: &'file Value, key: &str) -> &'file [Value] {
    let rows = file.get(key).and_then(Value::as_array);
    rows.map_or_default(Vec::as_slice)
}

pub(crate) fn word<'file>(row: &'file Map<String, Value>, key: &str) -> &'file str {
    let value = row.get(key).and_then(Value::as_str);
    value.unwrap_or_default()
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
