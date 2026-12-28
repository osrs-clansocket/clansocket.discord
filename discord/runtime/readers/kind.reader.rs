use std::collections::BTreeMap;

use durability::stamped;
use serde_json::{Map, Value, json};

use crate::adapters::request::Client;
use crate::builders::request::{asked, looked, seen};
use crate::converters::identity::made_at;
use crate::readers::answer::{GUILD_ID, ID, PARENT, TYPE, given, owned};
use crate::types::fault::Fault;
use crate::types::kind::{Kind, Kinds};
use crate::types::mutation::{Act, Step};
use crate::types::request::{Gather, Of, Routes};

const ROOT: &str = "/channels/{parent_id}";
const HOUSE: &str = "/channels/{id}";
const HOUSED: &str = "channel";

#[derive(Debug, Clone, PartialEq)]
pub struct Thing<'held> {
    pub kind: &'held Kind,
    pub held: Map<String, Value>,
}

pub(crate) fn raised(held: &mut Map<String, Value>, routes: Option<&Routes>) {
    let key = routes.and_then(|routes| routes.within.as_ref());
    if let Some(Value::Object(inner)) = key.and_then(|key| held.remove(key)) {
        held.extend(inner);
    }
}

pub(crate) fn fitting<'held>(
    alike: impl Iterator<Item = &'held Kind>,
    code: Option<i64>,
    parent: Option<i64>,
) -> Option<&'held Kind> {
    let mut alike = alike.filter(|kind| kind.code.is_none() || kind.code == code);
    let is_under = |kind: &Kind| parent.is_some_and(|parent| kind.under.contains(&parent));
    alike.find(|kind| kind.under.is_empty() || is_under(kind))
}

pub(crate) fn rooted(
    client: &mut Client,
    guild: &str,
    held: &Map<String, Value>,
) -> Result<Option<i64>, Fault> {
    let request = looked(PARENT, ROOT, guild, held)?;
    let parent = given(client, &request, &request.path)?;
    owned(parent.get(GUILD_ID), guild, PARENT)?;
    Ok(parent.get(TYPE).and_then(Value::as_i64))
}

fn gathered(rows: &Value, gather: &Gather, id: &str) -> Option<Value> {
    let mut found = Vec::new();
    for row in rows.as_array()? {
        let inner = row.get(&gather.inside)?.as_array()?;
        for held in inner.iter().filter_map(Value::as_object) {
            if held.get(ID).and_then(Value::as_str) == Some(id) {
                let mut held = held.clone();
                held.insert(gather.names.clone(), row.get(ID)?.clone());
                found.push(Value::Object(held));
            }
        }
    }
    Some(json!(found))
}

pub(crate) fn housed(
    client: &mut Client,
    guild: &str,
    kind: &Kind,
    place: Option<&str>,
) -> Result<Map<String, Value>, Fault> {
    let (Some(key), Some(place)) = (&kind.place, place) else {
        return Ok(Map::new());
    };
    let request = asked(kind, HOUSE, guild, place)?;
    let house = given(client, &request, &request.path)?;
    owned(house.get(GUILD_ID), guild, HOUSED)?;
    Ok(Map::from_iter([(key.clone(), json!(place))]))
}

pub fn read<'held>(
    kinds: &'held Kinds,
    client: &mut Client,
    guild: &str,
    routes: &str,
    (id, place): (&str, Option<&str>),
) -> Result<Thing<'held>, Fault> {
    let name = format!("the {routes} {id}");
    let unread = |reason: String| Fault::Unread {
        name: name.clone(),
        reason,
    };
    let shared = kinds.routes.get(routes);
    let alike = || kinds.rows.iter().filter(|kind| kind.routes == routes);
    let first = alike().next();
    let first = first.ok_or_else(|| unread(format!("no kind has the routes {routes}")))?;
    let step = Step {
        act: Act::Edit,
        kind: first.name.clone(),
        id: Some(id.to_string()),
        fields: housed(client, guild, first, place)?,
        apart: Map::new(),
    };
    let request = seen(kinds, first, &step, guild)?;
    let Value::Object(mut held) = given(client, &request, &name)? else {
        return Err(unread("the answer is no object".to_string()));
    };
    raised(&mut held, shared);
    if first.sole {
        held.insert(ID.to_string(), json!(guild));
    }
    let code = held.get(TYPE).and_then(Value::as_i64);
    let is_under = alike().any(|kind| !kind.under.is_empty());
    let parent = if is_under {
        rooted(client, guild, &held)?
    } else {
        None
    };
    let kind = fitting(alike(), code, parent);
    let kind = kind.ok_or_else(|| unread(format!("no declared kind has its type {code:?}")))?;
    owned(held.get(GUILD_ID), guild, &kind.name)?;
    for gather in &kind.gathers {
        let request = asked(kind, &gather.path, guild, id)?;
        let rows = given(client, &request, &gather.key).ok();
        if let Some(value) = rows.and_then(|rows| gathered(&rows, gather, id)) {
            held.insert(gather.key.clone(), value);
        }
    }
    Ok(Thing { kind, held })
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

