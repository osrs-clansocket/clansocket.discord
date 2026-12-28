use serde_json::{Value, json};

use crate::adapters::request::Client;
use crate::readers::answer::taken;
use crate::types::notice::Notices;
use crate::types::request::{Method, Request};

const UNSET: &str = "no audit channel is set";

pub(crate) fn posted(client: &mut Client, notices: &Notices, embed: &Value) -> Value {
    let Some(channel) = &notices.channel else {
        return json!({"posted": false, "reason": UNSET});
    };
    let body = json!({"embeds": [embed], "allowed_mentions": {"parse": []}});
    let path = format!("/channels/{channel}/messages");
    let request = Request::bare(Method::Post, path, Some(body));
    match taken(client.send(&request, None), "the notice") {
        Ok(_) => json!({"posted": true}),
        Err(fault) => json!({"posted": false, "reason": fault.to_string()}),
    }
}
