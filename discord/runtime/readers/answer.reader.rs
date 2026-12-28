use serde_json::Value;

use crate::adapters::request::Client;
use crate::types::fault::Fault;
use crate::types::request::{Reply, Request};

pub(crate) const ID: &str = "id";
pub(crate) const TYPE: &str = "type";
pub(crate) const PARENT: &str = "parent_id";
pub(crate) const GUILD_ID: &str = "guild_id";
const OTHER: &str = "it stands on another server";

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

pub(crate) fn owned(place: Option<&Value>, guild: &str, name: &str) -> Result<(), Fault> {
    if place.is_some_and(|place| place.as_str() != Some(guild)) {
        return Err(Fault::Foreign {
            kind: name.to_string(),
            reason: OTHER.to_string(),
        });
    }
    Ok(())
}
