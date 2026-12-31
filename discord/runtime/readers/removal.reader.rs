use std::collections::BTreeMap;

use serde_json::Value;

use crate::adapters::request::Client;
use crate::builders::request::asked;
use crate::readers::answer::{TYPE, given};
use crate::readers::kind::Thing;
use crate::types::fault::Fault;
use crate::types::kind::{Kind, Kinds, Look};
use crate::types::mutation::Content;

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
    let alike = kinds.rows.iter().rev();
    let alike = alike.filter(|kind| kind.routes == thing.kind.routes);
    let alike: BTreeMap<Option<i64>, &Kind> = alike.map(|kind| (kind.code, kind)).collect();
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
            let kind = alike.get(&code).copied();
            let kind =
                kind.ok_or_else(|| unread(format!("no declared kind has its type {code:?}")))?;
            found.push(Thing { kind, held });
        }
    }
    Ok(found)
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
