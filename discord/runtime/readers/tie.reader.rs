use serde_json::{Map, Value, json};

use crate::adapters::request::Client;
use crate::builders::request::looked;
use crate::readers::answer::{GUILD_ID, given, owned, taken};
use crate::types::fault::Fault;
use crate::types::kind::Kinds;
use crate::types::request::Reply;
use crate::types::tie::{Mark, Need, Tie};

pub(crate) fn needed(
    client: &mut Client,
    guild: &str,
    tie: &Tie,
    values: &Map<String, Value>,
) -> Result<(), Fault> {
    let is_met = |need: &&Need| {
        let mut when = need.when.iter();
        when.all(|(key, value)| values.get(key) == Some(value))
    };
    for need in tie.needs.iter().filter(is_met) {
        let request = looked(&tie.name, &need.path, guild, values)?;
        let held = given(client, &request, &request.path)?;
        owned(held.get(GUILD_ID), guild, &tie.name)?;
    }
    Ok(())
}

pub(crate) fn standing(
    kinds: &Kinds,
    client: &mut Client,
    guild: &str,
    tie: &Tie,
    values: &Map<String, Value>,
) -> Result<Option<Map<String, Value>>, Fault> {
    let request = looked(&tie.name, &tie.look, guild, values)?;
    let held = match (client.send(&request, None), &tie.mark) {
        (Reply::Absent(_), Mark::Answer) => return Ok(None),
        (reply, _) => taken(reply, &request.path)?,
    };
    owned(held.get(GUILD_ID), guild, &tie.name)?;
    let rows = |under: &str| {
        let rows = held.get(under).and_then(Value::as_array);
        rows.ok_or_else(|| Fault::Unread {
            name: request.path.clone(),
            reason: format!("the answer holds no {under}"),
        })
    };
    let bare = |is_held: bool| is_held.then(Map::new);
    Ok(match &tie.mark {
        Mark::Answer => bare(true),
        Mark::Flag(key) => bare(held.get(key) == Some(&json!(true))),
        Mark::Named { under, place } => {
            let named = values.get(place);
            bare(rows(under)?.iter().any(|row| Some(row) == named))
        }
        Mark::Row { under, by, place } => {
            let mut rows = rows(under)?.iter();
            let row = rows.find(|row| row.get(by) == values.get(place));
            let keys = kinds.rows(&tie.fields).filter_map(|row| row.key.as_ref());
            row.map(|row| {
                keys.filter_map(|key| Some((key.clone(), row.get(key)?.clone())))
                    .collect()
            })
        }
    })
}
