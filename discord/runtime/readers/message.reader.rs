use serde_json::{Map, Value, json};

use crate::adapters::request::Client;
use crate::builders::request::listing;
use crate::readers::answer::given;
use crate::types::fault::Fault;
use crate::types::kind::{Kind, Kinds};
use crate::types::removal::Sweep;

const PAGE: usize = 100;
const LIMIT: &str = "limit";
const BEFORE: &str = "before";
const NAME: &str = "the messages";

fn number(message: &Value) -> Option<u64> {
    message.get("id")?.as_str()?.parse().ok()
}

fn above(id: &str) -> Option<String> {
    let id: u64 = id.parse().ok()?;
    Some(id.checked_add(1)?.to_string())
}

pub(crate) fn gathered(
    kinds: &Kinds,
    client: &mut Client,
    kind: &Kind,
    guild: &str,
    (place, sweep): (&Map<String, Value>, &Sweep),
) -> Result<Vec<Value>, Fault> {
    let oldest = sweep.oldest.as_ref().and_then(|id| id.parse::<u64>().ok());
    let mut before = sweep.newest.as_deref().and_then(above);
    let mut found: Vec<Value> = Vec::new();
    while found.len() < sweep.count {
        let limit = PAGE.min(sweep.count - found.len());
        let mut values = place.clone();
        values.insert(LIMIT.to_string(), json!(limit));
        if let Some(before) = &before {
            values.insert(BEFORE.to_string(), json!(before));
        }
        let page = given(client, &listing(kinds, kind, guild, &values)?, NAME)?;
        let page = page.as_array().ok_or_else(|| Fault::Unread {
            name: NAME.to_string(),
            reason: "the answer is no list".to_string(),
        })?;
        let is_within = |message: &&Value| {
            oldest.is_none_or(|oldest| number(message).is_some_and(|id| id >= oldest))
        };
        let rows: Vec<Value> = page.iter().filter(is_within).cloned().collect();
        let is_last = rows.len() < limit;
        found.extend(rows);
        before = found.last().and_then(number).map(|id| id.to_string());
        if is_last {
            break;
        }
    }
    Ok(found)
}
