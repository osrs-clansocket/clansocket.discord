use std::collections::BTreeMap;

use serde_json::Value;

use crate::adapters::guild::Server;
use crate::builders::guild_message::key_of;
use crate::converters::guild::{rows, word};
use crate::converters::kind::worded;
use crate::readers::guild::queried;
use crate::readers::guild_message::Latest;
use crate::readers::history::pasts;
use crate::resolvers::mutation::sent_before;
use crate::types::guild::{CHANNELS, Given, Layout, Live, MESSAGES, Refs};
use crate::types::refusal::Refusal;

const TEXTS: [&str; 3] = ["/content", "/embeds/0/title", "/embeds/0/description"];

fn is_same(message: &Value, made: &Value) -> bool {
    let text = |value: &Value, place: &str| {
        let text = value.pointer(place).and_then(Value::as_str);
        text.unwrap_or_default().to_string()
    };
    let mut places = TEXTS.iter();
    places.all(|place| text(message, place) == text(made, place))
}

impl Server<'_> {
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
