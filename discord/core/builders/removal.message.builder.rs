use serde_json::{Value, json};

use crate::builders::mutation::step;
use crate::builders::request::MANY;
use crate::converters::identity::made_at;
use crate::types::kind::Kind;
use crate::types::mutation::{Act, Mutation, Part};
use crate::types::removal::{Sweep, Swept};

const AT_ONCE: usize = 100;
const HOUR_MS: u64 = 60 * 60 * 1000;
const FRESH_MS: u64 = (14 * 24 - 1) * HOUR_MS;
const WRITER: &str = "/author/id";
const ID: &str = "id";
const LEFT: &str = "older than 14 days stay. The word --old deletes them one at a time";

fn part(kind: &Kind, place: &str, ids: &[&str]) -> Part {
    let id = match ids {
        [id] => Some((*id).to_string()),
        _ => None,
    };
    let mut made = step(Act::Delete, kind, id);
    if let Some(key) = &kind.place {
        made.fields.insert(key.clone(), json!(place));
    }
    if ids.len() > 1 {
        made.fields.insert(MANY.to_string(), json!(ids));
    }
    let lost = match ids {
        [id] => format!("the message {id}"),
        _ => format!("{} messages", ids.len()),
    };
    Mutation {
        step: made,
        inverse: None,
        lost: vec![lost],
    }
    .into()
}

pub(crate) fn swept(
    kind: &Kind,
    place: &str,
    messages: &[Value],
    sweep: &Sweep,
    at_ms: u64,
) -> Swept {
    let is_asked = |message: &&Value| {
        let writer = message.pointer(WRITER).and_then(Value::as_str);
        sweep.user.is_none() || writer == sweep.user.as_deref()
    };
    let ids = messages.iter().filter(is_asked);
    let ids = ids.filter_map(|message| message.get(ID)?.as_str());
    let is_fresh = |id: &&str| made_at(id).is_some_and(|made| made + FRESH_MS > at_ms);
    let (fresh, old): (Vec<&str>, Vec<&str>) = ids.partition(is_fresh);
    let mut parts: Vec<Part> = fresh
        .chunks(AT_ONCE)
        .map(|ids| part(kind, place, ids))
        .collect();
    let mut left = Vec::new();
    if sweep.is_old {
        parts.extend(old.chunks(1).map(|ids| part(kind, place, ids)));
    } else if !old.is_empty() {
        left.push(format!("{} {LEFT}", old.len()));
    }
    let taken = if sweep.is_old && !old.is_empty() {
        &old
    } else {
        &fresh
    };
    let newest = fresh.first().or(taken.first());
    let ends = taken.last().zip(newest);
    Swept {
        parts,
        left,
        ends: ends.map(|(oldest, newest)| ((*oldest).to_string(), (*newest).to_string())),
    }
}
