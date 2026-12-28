use std::collections::BTreeMap;

use serde_json::{Map, Value};

use crate::converters::guild::{named, word};
use crate::types::guild::{
    CATEGORIES, CHANNELS, EVERYONE, Live, Named, ROLES, Refs, TABLES, WEBHOOKS,
};
use crate::types::mutation::Act;
use crate::types::mutation_history::Entry;

const PARENT: &str = "parent_id";
const PLACE: &str = "channel_id";

fn held(refs: &Refs, table: &str, name: &str) -> Option<String> {
    refs.get(table)?.get(name).cloned()
}

fn set(refs: &mut Refs, table: &str, name: &str, id: String) {
    let rows = refs.entry(table.to_string()).or_default();
    rows.insert(name.to_string(), id);
}

pub(crate) fn refs_of(kept: &Value) -> Refs {
    let table = |name: &str| {
        let rows = kept.get(name).and_then(Value::as_object);
        let rows = rows.into_iter().flatten();
        let rows = rows.filter_map(|(key, id)| Some((key.clone(), id.as_str()?.to_string())));
        (name.to_string(), rows.collect())
    };
    TABLES.map(table).into()
}

fn by_name(named: &Named<'_>, live: &Live<'_>, refs: &Refs) -> Option<String> {
    let place = match named.table {
        CHANNELS => match named.parent {
            Some(parent) => Some((PARENT, held(refs, CATEGORIES, parent)?)),
            None => Some((PARENT, String::new())),
        },
        WEBHOOKS => Some((PLACE, held(refs, CHANNELS, word(named.row, "channel"))?)),
        _ => None,
    };
    let mut rows = live.rows(named.table).iter();
    let row = rows.find(|row| {
        let is_placed = place.as_ref().is_none_or(|(key, id)| row.text(key) == id);
        is_placed && row.text("name") == word(named.row, "name")
    })?;
    Some(row.text("id").to_string())
}

pub(crate) fn matched(file: &Value, live: &Live<'_>, kept: &Value) -> Refs {
    let mut refs = refs_of(kept);
    for (table, rows) in &mut refs {
        rows.retain(|_, id| live.find(table, id).is_some());
    }
    set(&mut refs, ROLES, EVERYONE, live.guild.clone());
    for named in named(file) {
        let name = word(named.row, "ref");
        let own = named.row.get("id").and_then(Value::as_str);
        if let Some(id) = own.filter(|id| live.find(named.table, id).is_some()) {
            set(&mut refs, named.table, name, id.to_string());
            continue;
        }
        let is_first = kept.is_null() || named.table == WEBHOOKS;
        if !is_first || held(&refs, named.table, name).is_some() {
            continue;
        }
        if let Some(id) = by_name(&named, live, &refs) {
            set(&mut refs, named.table, name, id);
        }
    }
    refs
}

pub(crate) fn renewed(
    kept: &Value,
    entry: &Entry,
    answers: &BTreeMap<usize, String>,
) -> Option<Value> {
    let mut refs = refs_of(kept);
    let parts = entry.parts.iter().enumerate();
    let done = parts.filter_map(|(at, part)| Some((part, answers.get(&at)?)));
    for (part, answer) in done {
        let is_made = part.mutation.step.act == Act::Create;
        let named = part.names.as_ref().filter(|_| is_made);
        let named = named.and_then(|name| name.split_once('/'));
        let mut rows = refs.values_mut().flat_map(BTreeMap::values_mut);
        let twin = rows.find(|id| part.replaces.as_ref().is_some_and(|gone| *gone == **id));
        if let Some(id) = twin {
            id.clone_from(answer);
        }
        if let Some((table, name)) = named.filter(|(table, _)| TABLES.contains(table)) {
            set(&mut refs, table, name, answer.clone());
        }
    }
    let rows = refs.into_iter().map(|(table, rows)| {
        let rows = rows.into_iter().map(|(name, id)| (name, Value::String(id)));
        (table, Value::Object(rows.collect()))
    });
    let made = Value::Object(rows.collect::<Map<String, Value>>());
    (&made != kept).then_some(made)
}
