use serde_json::{Map, Value, json};

use crate::adapters::guild::Server;
use crate::builders::request::{listing, looked};
use crate::readers::answer::given;
use crate::types::fault::Fault;
use crate::types::guild::{Layout, MESSAGES};

const ME: &str = "/users/@me";
const MESSAGE: &str = "/channels/{channel_id}/messages/{id}";
const PLACE: &str = "channel_id";
const LATEST: u64 = 100;

pub(crate) type Latest = Result<Vec<Value>, Fault>;

impl Server<'_> {
    pub(crate) fn is_there(&mut self, channel: &str, id: &str) -> bool {
        let of = [(PLACE, channel), ("id", id)];
        let of = of.map(|(key, id)| (key.to_string(), json!(id)));
        let request = looked(MESSAGES, MESSAGE, &self.guild, &Map::from_iter(of));
        request.is_ok_and(|request| given(&mut self.client, &request, MESSAGES).is_ok())
    }

    pub(crate) fn latest(&mut self, layout: &Layout, channel: &str) -> Latest {
        let unread = |reason: &str| Fault::Unread {
            name: MESSAGES.to_string(),
            reason: reason.to_string(),
        };
        let me = looked(ME, ME, &self.guild, &Map::new())?;
        let me = given(&mut self.client, &me, ME)?;
        let kind = layout.kind_of(self.kinds, MESSAGES);
        let kind = kind.ok_or_else(|| unread("no kind is a message"))?;
        let values = [(PLACE, json!(channel)), ("limit", json!(LATEST))];
        let values = values.map(|(key, value)| (key.to_string(), value));
        let request = listing(self.kinds, kind, &self.guild, &Map::from_iter(values))?;
        let answer = given(&mut self.client, &request, MESSAGES)?;
        let rows = answer
            .as_array()
            .ok_or_else(|| unread("the answer is no list"))?;
        let is_own = |row: &&Value| row.pointer("/author/id") == me.get("id");
        Ok(rows.iter().filter(is_own).cloned().collect())
    }
}
