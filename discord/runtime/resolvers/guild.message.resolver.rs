use std::collections::BTreeMap;

use serde_json::{Map, Value, json};

use crate::builders::guild_message::key_of;
use crate::builders::request::{listing, looked};
use crate::converters::guild::{rows, word, worded};
use crate::readers::guild::queried;
use crate::readers::history::pasts;
use crate::readers::answer::given;
use crate::resolvers::argument::Server;
use crate::resolvers::identity::{made, settled};
use crate::types::refusal::Refusal;
use crate::types::fault::Fault;
use crate::types::guild::{CHANNELS, Given, Layout, Live, MESSAGES, Refs};
use crate::types::mutation_history::Held;

const ME: &str = "/users/@me";
const MESSAGE: &str = "/channels/{channel_id}/messages/{id}";
const PLACE: &str = "channel_id";
const LATEST: u64 = 100;
const TEXTS: [&str; 3] = ["/content", "/embeds/0/title", "/embeds/0/description"];

type Latest = Result<Vec<Value>, Fault>;

fn is_same(message: &Value, made: &Value) -> bool {
    let text = |value: &Value, place: &str| {
        let text = value.pointer(place).and_then(Value::as_str);
        text.unwrap_or_default().to_string()
    };
    let mut places = TEXTS.iter();
    places.all(|place| text(message, place) == text(made, place))
}

fn sent_before(held: &[Held], names: &str, channel: &str) -> Option<String> {
    for row in held.iter().rev() {
        let ids = made(&row.entry, |at| row.stood.get(at)?.made.clone());
        for (part, stood) in row.entry.parts.iter().zip(&row.stood) {
            let step = settled(&part.mutation.step, &ids);
            let is_there = step.fields.get(PLACE).and_then(Value::as_str) == Some(channel);
            if is_there && stood.made.is_some() && part.names.as_deref() == Some(names) {
                return stood.made.clone();
            }
        }
    }
    None
}

impl Server<'_> {
    fn is_there(&mut self, channel: &str, id: &str) -> bool {
        let of = [(PLACE, channel), ("id", id)];
        let of = of.map(|(key, id)| (key.to_string(), json!(id)));
        let request = looked(MESSAGES, MESSAGE, &self.guild, &Map::from_iter(of));
        request.is_ok_and(|request| given(&mut self.client, &request, MESSAGES).is_ok())
    }

    fn latest(&mut self, layout: &Layout, channel: &str) -> Latest {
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

    pub(crate) fn told(
        &mut self,
        layout: &Layout,
        (file, refs, live): (&Value, &Refs, &Live<'_>),
        all: &mut Given,
    ) -> Result<(), Refusal> {
        let messages = rows(file, MESSAGES).iter().filter_map(Value::as_object);
        let Some(kind) = layout.kind_of(self.kinds, MESSAGES) else {
            return Ok(());
        };
        let held = self.journal.held()?;
        let pasts = pasts(&self.beside, &self.guild)?;
        let mut channels: BTreeMap<String, Latest> = BTreeMap::new();
        for row in messages {
            let (name, key) = (word(row, "channel"), word(row, "idempotencyKey"));
            let id = refs.get(CHANNELS).and_then(|refs| refs.get(name));
            let id = id.map_or(name, String::as_str);
            if live.find(CHANNELS, id).is_none() {
                continue;
            }
            let names = key_of(name, key);
            let past = pasts.iter().rev().filter_map(|past| past.message.as_ref());
            let mut past = past.filter(|(channel, held, _)| channel == id && held == key);
            let former = sent_before(&held, &names, id);
            let former = former.or_else(|| past.next().map(|(.., message)| message.clone()));
            if former.is_some_and(|message| self.is_there(id, &message)) {
                all.sent.insert(names);
                continue;
            }
            if !channels.contains_key(id) {
                let latest = self.latest(layout, id);
                channels.insert(id.to_string(), latest);
            }
            let words = worded(self.kinds, kind, row, layout.keys(MESSAGES));
            let made = queried(self.kinds, &kind.fields, &words)?;
            let made = Value::Object(made);
            match channels.get(id) {
                Some(Ok(latest)) if latest.iter().any(|message| is_same(message, &made)) => {
                    all.sent.insert(names);
                }
                Some(Err(fault)) => {
                    all.unread.insert(names, fault.to_string());
                }
                Some(Ok(_)) | None => {}
            }
        }
        Ok(())
    }
}
