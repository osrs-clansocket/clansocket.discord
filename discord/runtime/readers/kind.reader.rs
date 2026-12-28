use serde_json::{Map, Value, json};

use crate::adapters::request::Client;
use crate::builders::request::{asked, looked, seen};
use crate::types::fault::Fault;
use crate::types::kind::{Kind, Kinds};
use crate::types::mutation::{Act, Content, Step};
use crate::types::request::{Gather, Look, Reply, Request, Routes};

const ID: &str = "id";
const TYPE: &str = "type";
const POSITION: &str = "position";
const PARENT: &str = "parent_id";
const ROOT: &str = "/channels/{parent_id}";
const PLACES: &str = "/guilds/{guild}/channels";
pub(crate) const GUILD_ID: &str = "guild_id";
const OTHER: &str = "it stands on another server";

#[derive(Debug, Clone, PartialEq)]
pub struct Thing<'held> {
    pub kind: &'held Kind,
    pub held: Map<String, Value>,
}

pub(crate) fn taken(reply: Reply, name: &str) -> Result<Value, Fault> {
    let reason = match reply {
        Reply::Given(value) => return Ok(value),
        Reply::Absent(reason) | Reply::Refused(reason) | Reply::Unsure(reason) => reason,
        Reply::Limited(wait) => format!("Discord takes this call in {} s", wait.as_secs()),
    };
    Err(Fault::Unread {
        name: name.to_string(),
        reason,
    })
}

pub(crate) fn given(client: &mut Client, request: &Request, name: &str) -> Result<Value, Fault> {
    taken(client.send(request, None), name)
}

fn raised(held: &mut Map<String, Value>, routes: Option<&Routes>) {
    let key = routes.and_then(|routes| routes.within.as_ref());
    if let Some(Value::Object(inner)) = key.and_then(|key| held.remove(key)) {
        held.extend(inner);
    }
}

fn fitting<'held>(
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

pub fn read<'held>(
    kinds: &'held Kinds,
    client: &mut Client,
    guild: &str,
    routes: &str,
    id: &str,
) -> Result<Thing<'held>, Fault> {
    let name = format!("the {routes} {id}");
    let unread = |reason: String| Fault::Unread {
        name: name.clone(),
        reason,
    };
    let shared = kinds.routes.get(routes);
    let alike = || kinds.kinds.iter().filter(|kind| kind.routes == routes);
    let first = alike().next();
    let first = first.ok_or_else(|| unread(format!("no kind has the routes {routes}")))?;
    let step = Step {
        act: Act::Edit,
        kind: first.name.clone(),
        id: Some(id.to_string()),
        fields: Map::new(),
        apart: Map::new(),
    };
    let request = seen(kinds, first, &step, guild)?;
    let Value::Object(mut held) = given(client, &request, &name)? else {
        return Err(unread("the answer is no object".to_string()));
    };
    raised(&mut held, shared);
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

pub fn list<'held>(
    kinds: &'held Kinds,
    client: &mut Client,
    guild: &str,
    noun: &str,
) -> Result<Vec<Thing<'held>>, Fault> {
    let unread = |reason: &str| Fault::Unread {
        name: format!("the list of {noun}"),
        reason: reason.to_string(),
    };
    let alike = || kinds.kinds.iter().filter(|kind| kind.noun == noun);
    let first = alike()
        .next()
        .ok_or_else(|| unread("no kind has this noun"))?;
    let routes = kinds.routes.get(&first.routes);
    let routes = routes.ok_or_else(|| unread("its kind has no routes"))?;
    let request = asked(first, routes.listed(), guild, "")?;
    let answer = given(client, &request, noun)?;
    let rows = routes.rows(&answer);
    let rows = rows.ok_or_else(|| unread("the answer is no list"))?;
    let parents = if alike().any(|kind| !kind.under.is_empty()) {
        given(client, &looked(noun, PLACES, guild, &Map::new())?, noun)?
    } else {
        Value::Null
    };
    let parents = parents.as_array().map_or_default(Vec::as_slice);
    let things = rows.iter().filter_map(|row| {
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
    Ok(things)
}

pub(crate) fn inside<'held>(
    kinds: &'held Kinds,
    client: &mut Client,
    thing: &Thing<'_>,
    guild: &str,
    id: &str,
) -> Result<Vec<Thing<'held>>, Fault> {
    let name = format!("the content of the {} {id}", thing.kind.name);
    let unread = |reason: String| Fault::Unread {
        name: name.clone(),
        reason,
    };
    let mut found = Vec::new();
    for look in &thing.kind.looks {
        let Some(key) = &look.by else { continue };
        let request = asked(thing.kind, &look.path, guild, id)?;
        let Value::Array(rows) = given(client, &request, &name)? else {
            return Err(unread("the answer is no list".to_string()));
        };
        for row in rows {
            let Value::Object(held) = row else { continue };
            if held.get(key).and_then(Value::as_str) != Some(id) {
                continue;
            }
            let code = held.get(TYPE).and_then(Value::as_i64);
            let mut alike = kinds.kinds.iter();
            let kind = alike.find(|kind| kind.routes == thing.kind.routes && kind.code == code);
            let kind =
                kind.ok_or_else(|| unread(format!("no declared kind has its type {code:?}")))?;
            found.push(Thing { kind, held });
        }
    }
    Ok(found)
}

pub(crate) fn owned(place: Option<&Value>, guild: &str, name: &str) -> Result<(), Fault> {
    if place.is_some_and(|place| place.as_str() != Some(guild)) {
        return Err(Fault::Foreign {
            kind: name.to_string(),
            reason: OTHER.to_string(),
        });
    }
    Ok(())
}

fn counted(answer: &Value, look: &Look, id: &str) -> Option<u64> {
    let rows = match &look.under {
        Some(key) => answer.get(key)?,
        None => answer,
    };
    if let Value::Object(counts) = rows {
        return counts.get(id).map_or(Some(0), Value::as_u64);
    }
    let rows = rows.as_array()?;
    let count = match &look.by {
        Some(key) => {
            let is_of = |row: &&Value| row.get(key).and_then(Value::as_str) == Some(id);
            rows.iter().filter(is_of).count()
        }
        None => rows.len(),
    };
    u64::try_from(count).ok()
}

pub fn content(
    client: &mut Client,
    thing: &Thing<'_>,
    guild: &str,
    id: &str,
) -> Result<Content, Fault> {
    let Thing { kind, held } = thing;
    let is_denied = |look: &Look| {
        let mark = look.denied.as_ref().and_then(|key| held.get(key));
        mark.is_some_and(|mark| !mark.is_null())
    };
    let mut content = Content::Empty;
    for look in &kind.looks {
        let request = asked(kind, &look.path, guild, id)?;
        let answer = given(client, &request, &kind.name).ok();
        match answer.and_then(|answer| counted(&answer, look, id)) {
            Some(0) if is_denied(look) => content = Content::Unread,
            Some(0) => {}
            Some(count) => return Ok(Content::Holds(look.whole.then_some(count))),
            None => content = Content::Unread,
        }
    }
    Ok(content)
}
