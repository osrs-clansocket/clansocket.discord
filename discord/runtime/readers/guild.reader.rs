use std::collections::BTreeMap;

use serde_json::{Map, Value, json};

use crate::adapters::request::Client;
use crate::builders::request::{listing, looked};
use crate::converters::field::converted;
use crate::converters::identity::made_at;
use crate::readers::kind::{ID, PARENT, TYPE, Thing, fitting, given, housed, raised};
use crate::readers::thread::{Shut, shut};
use crate::types::argument::Words;
use crate::types::fault::Fault;
use crate::types::kind::Kinds;
use crate::types::request::Of;
use durability::stamped;

const POSITION: &str = "position";
const PLACES: &str = "/guilds/{guild}/channels";
const CLOSED: &str = "archived";
const LIMIT: &str = "limit";

pub struct Listed<'held> {
    pub things: Vec<Thing<'held>>,
    pub is_whole: bool,
    pub unread: Vec<Value>,
    pub more: Vec<Value>,
}

pub(crate) fn queried(
    kinds: &Kinds,
    rows: &[String],
    words: &Words,
) -> Result<Map<String, Value>, Vec<Fault>> {
    let mut values = Map::new();
    let mut faults = Vec::new();
    for field in kinds.rows(rows) {
        let Some((key, word)) = field.key.as_ref().zip(words.get(&field.name)) else {
            continue;
        };
        match converted(field, word, None, &kinds.rights) {
            Ok(value) => {
                values.insert(key.clone(), value);
            }
            Err(fault) => faults.push(fault),
        }
    }
    if faults.is_empty() {
        Ok(values)
    } else {
        Err(faults)
    }
}

pub fn list<'held>(
    kinds: &'held Kinds,
    client: &mut Client,
    guild: &str,
    (noun, place, words): (&str, Option<&str>, &Words),
) -> Result<Listed<'held>, Vec<Fault>> {
    let unread = |reason: &str| Fault::Unread {
        name: format!("the list of {noun}"),
        reason: reason.to_string(),
    };
    let alike = || kinds.rows.iter().filter(|kind| kind.noun == noun);
    let first = alike()
        .next()
        .ok_or_else(|| unread("no kind has this noun"))?;
    let routes = kinds.routes.get(&first.routes);
    let routes = routes.ok_or_else(|| unread("its kind has no routes"))?;
    let mut values = queried(kinds, &first.query, words)?;
    let within = values
        .get(PARENT)
        .filter(|_| first.place.is_none())
        .cloned();
    let is_whole = values.get(CLOSED) == Some(&json!(true));
    let limit = values.get(LIMIT).and_then(Value::as_u64);
    if first.place.is_none() {
        values.clear();
    }
    values.extend(housed(client, guild, first, place)?);
    let request = listing(kinds, first, guild, &values)?;
    let answer = given(client, &request, noun)?;
    let rows = routes.rows(&answer);
    let rows = rows.ok_or_else(|| unread("the answer is no list"))?;
    let parents = if alike().any(|kind| !kind.under.is_empty()) {
        given(client, &looked(noun, PLACES, guild, &Map::new())?, noun)?
    } else {
        Value::Null
    };
    let parents = parents.as_array().map_or_default(Vec::as_slice);
    let is_named = |parent: &&Value| within.is_none() || parent.get(ID) == within.as_ref();
    let named: Vec<&Value> = parents.iter().filter(is_named).collect();
    if within.is_some() && named.is_empty() {
        return Err(unread("no channel has the id of --parent").into());
    }
    let closed = if is_whole {
        shut(client, guild, &routes.closed, &named, limit)?
    } else {
        Shut::default()
    };
    let is_within = |row: &&Value| {
        let row = row.get(PARENT);
        within.is_none() || row == within.as_ref()
    };
    let rows = rows.iter().filter(is_within).chain(&closed.rows);
    let things = rows.filter_map(|row| {
        let mut held = row.as_object()?.clone();
        raised(&mut held, Some(routes));
        let code = held.get(TYPE).and_then(Value::as_i64);
        let mut parents = parents.iter();
        let parent = parents.find(|parent| parent.get(ID) == held.get(PARENT));
        let parent = parent.and_then(|parent| parent.get(TYPE)?.as_i64());
        let kind = fitting(alike(), code, parent)?;
        Some(Thing { kind, held })
    });
    let mut things: Vec<Thing<'held>> = things.collect();
    let place = |thing: &Thing<'_>| thing.held.get(POSITION).and_then(Value::as_i64);
    things.sort_by_key(place);
    Ok(Listed {
        things,
        is_whole,
        unread: closed.unread,
        more: closed.more,
    })
}

fn fact(answer: &Value, of: &Of) -> Option<Value> {
    match of {
        Of::Count => Some(json!(answer.as_array()?.len())),
        Of::Made => Some(json!(stamped(made_at(answer.get(ID)?.as_str()?)?))),
        Of::Key(key) => answer.get(key).cloned(),
    }
}

pub fn facts(
    client: &mut Client,
    thing: &Thing<'_>,
    guild: &str,
) -> Result<Map<String, Value>, Fault> {
    let mut answers: BTreeMap<&str, Value> = BTreeMap::new();
    let mut found = Map::new();
    for row in &thing.kind.facts {
        if !answers.contains_key(row.path.as_str()) {
            let request = looked(&row.name, &row.path, guild, &Map::new())?;
            answers.insert(&row.path, given(client, &request, &row.name)?);
        }
        let value = answers.get(row.path.as_str());
        let value = value.and_then(|answer| fact(answer, &row.of));
        found.insert(row.name.clone(), value.unwrap_or_default());
    }
    Ok(found)
}
