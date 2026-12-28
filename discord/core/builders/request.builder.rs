use std::fmt::Write;

use serde_json::{Map, Value, json};

use crate::converters::field::is_digits;
use crate::types::fault::Fault;
use crate::types::kind::{Kind, Kinds};
use crate::types::mutation::{Act, Step};
use crate::types::request::{Body, Call, Method, Request};
use crate::types::tie::Tie;

const OPEN: char = '{';
const CLOSE: char = '}';
pub(crate) const GUILD: &str = "guild";
const ID: &str = "id";
const REASON: &str = "reason";
const REASON_MOST: usize = 512;
const PLAIN: &[u8] = b"-_.~";

fn missing(kind: &str, name: &str) -> Fault {
    Fault::Missing {
        kind: kind.to_string(),
        name: name.to_string(),
    }
}

fn filled(
    kind: &str,
    path: &str,
    places: &[(&str, Option<&str>)],
    fields: &mut Map<String, Value>,
) -> Result<String, Fault> {
    let mut parts = path.split(OPEN);
    let mut made = parts.next().unwrap_or_default().to_string();
    for part in parts {
        let (name, rest) = part.split_once(CLOSE).ok_or_else(|| missing(kind, path))?;
        let given = places.iter().find(|(place, _)| *place == name);
        let word = match given {
            Some((_, word)) => word.map(ToString::to_string),
            None => fields
                .remove(name)
                .and_then(|value| value.as_str().map(ToString::to_string)),
        };
        let word = word.filter(|word| is_digits(word));
        made.push_str(&word.ok_or_else(|| missing(kind, name))?);
        made.push_str(rest);
    }
    Ok(made)
}

pub fn first(
    kinds: &Kinds,
    kind: &Kind,
    step: &Step,
    guild: &str,
) -> Result<Option<Request>, Fault> {
    let mut fields = step.fields.clone();
    let routes = kinds.routes.get(&kind.routes);
    let routes = routes.ok_or_else(|| missing(&kind.name, &kind.routes))?;
    let (method, path) = match step.act {
        Act::Create => (Method::Post, &routes.all),
        Act::Edit => (Method::Patch, &routes.one),
        Act::Delete => (Method::Delete, &routes.one),
    };
    if step.act == Act::Edit && fields.is_empty() {
        return Ok(None);
    }
    let places = [(GUILD, Some(guild)), (ID, step.id.as_deref())];
    let path = filled(&kind.name, path, &places, &mut fields)?;
    let body = (step.act != Act::Delete).then_some(Value::Object(fields));
    Ok(Some(Request { method, path, body }))
}

pub fn tied(tie: &Tie, step: &Step, guild: &str) -> Result<Request, Fault> {
    let mut fields = step.fields.clone();
    let path = filled(&tie.name, &tie.path, &[(GUILD, Some(guild))], &mut fields)?;
    let is_set = step.act != Act::Delete;
    Ok(Request {
        method: if is_set { Method::Put } else { Method::Delete },
        path,
        body: (is_set && !fields.is_empty()).then_some(Value::Object(fields)),
    })
}

pub(crate) fn looked(
    name: &str,
    path: &str,
    guild: &str,
    values: &Map<String, Value>,
) -> Result<Request, Fault> {
    let path = filled(name, path, &[(GUILD, Some(guild))], &mut values.clone())?;
    Ok(Request {
        method: Method::Get,
        path,
        body: None,
    })
}

pub fn asked(kind: &Kind, path: &str, guild: &str, id: &str) -> Result<Request, Fault> {
    let places = [(GUILD, Some(guild)), (ID, Some(id))];
    let path = filled(&kind.name, path, &places, &mut Map::new())?;
    Ok(Request {
        method: Method::Get,
        path,
        body: None,
    })
}

pub fn seen(kinds: &Kinds, kind: &Kind, step: &Step, guild: &str) -> Result<Request, Fault> {
    let routes = kinds.routes.get(&kind.routes);
    let routes = routes.ok_or_else(|| missing(&kind.name, &kind.routes))?;
    let path = match step.act {
        Act::Create => routes.listed(),
        Act::Edit | Act::Delete => &routes.one,
    };
    let places = [(GUILD, Some(guild)), (ID, step.id.as_deref())];
    let path = filled(&kind.name, path, &places, &mut step.fields.clone())?;
    Ok(Request {
        method: Method::Get,
        path,
        body: None,
    })
}

fn entries(
    kind: &Kind,
    call: &Call,
    places: &[(&str, Option<&str>)],
    value: &Value,
) -> Result<Vec<Request>, Fault> {
    let entries = value.as_array().into_iter().flatten();
    entries
        .filter_map(Value::as_object)
        .map(|entry| {
            let mut fields = entry.clone();
            let path = filled(&kind.name, &call.path, places, &mut fields)?;
            fields.extend(call.with.clone());
            Ok(Request {
                method: call.method,
                path,
                body: Some(Value::Object(fields)),
            })
        })
        .collect()
}

pub fn further(kind: &Kind, step: &Step, guild: &str, id: &str) -> Result<Vec<Request>, Fault> {
    let places = [(GUILD, Some(guild)), (ID, Some(id))];
    let mut requests = Vec::new();
    for (key, value) in &step.apart {
        let call = kind
            .apart
            .get(key)
            .ok_or_else(|| missing(&kind.name, key))?;
        match call.body {
            Body::Entries => requests.extend(entries(kind, call, &places, value)?),
            Body::Row => {
                let path = filled(&kind.name, &call.path, &places, &mut Map::new())?;
                let mut row = call.with.clone();
                row.insert(ID.to_string(), json!(id));
                row.insert(key.clone(), value.clone());
                requests.push(Request {
                    method: call.method,
                    path,
                    body: Some(json!([row])),
                });
            }
        }
    }
    Ok(requests)
}

pub fn reason(text: &str) -> Result<String, Fault> {
    let count = text.chars().count();
    if count == 0 || count > REASON_MOST {
        return Err(Fault::Unfit {
            name: REASON.to_string(),
            expects: format!("a text of 1 to {REASON_MOST} characters"),
            got: text.to_string(),
        });
    }
    let mut made = String::new();
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || PLAIN.contains(&byte) {
            made.push(char::from(byte));
        } else {
            let _ = write!(made, "%{byte:02X}");
        }
    }
    Ok(made)
}
