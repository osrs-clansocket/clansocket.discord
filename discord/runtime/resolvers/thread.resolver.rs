use serde_json::{Map, Value};

use crate::builders::identity::numbered;
use crate::builders::thread::{closed, greeted, member};
use crate::readers::guild::queried;
use crate::readers::reference::kept;
use crate::readers::tie::needed;
use crate::resolvers::argument::Server;
use crate::types::argument::Words;
use crate::types::refusal::Refusal;
use crate::types::mutation::{Act, Part};
use crate::types::tie::Tie;

const THREAD: &str = "{thread}";
const NOUN: &str = "thread";
const HOMELESS: &str =
    "no channel of the tickets is known: name it with --channel, or keep it as channels.tickets";
const UNDECLARED: &str = "the kinds declare no ticket";

fn text<'held>(values: &'held Map<String, Value>, key: &str) -> &'held str {
    values.get(key).and_then(Value::as_str).unwrap_or_default()
}

impl Server<'_> {
    pub(crate) fn ticketed(
        &mut self,
        is_open: bool,
        words: &Words,
        at_ms: u64,
    ) -> Result<Vec<Part>, Refusal> {
        let kinds = self.kinds;
        let ticket = kinds.ticket.as_ref();
        let ticket = ticket.ok_or_else(|| Refusal::of(UNDECLARED))?;
        let rows = if is_open { &ticket.asks } else { &ticket.ends };
        let values = queried(kinds, rows, words)?;
        let mut parts = if is_open {
            let user = text(&values, "user");
            let kept = kept(&self.beside, &self.guild)?;
            let given = values.get("channel").or_else(|| kept.pointer(&ticket.kept));
            let channel = given.and_then(Value::as_str);
            let channel = channel.ok_or_else(|| Refusal::of(HOMELESS))?;
            let asked = (user, text(&values, "topic"), channel);
            let parts = greeted(kinds, ticket, asked)?;
            let [thread, _, _] = &parts;
            if let Some(kind) = kinds.named(&ticket.thread) {
                self.placed(kind, &thread.mutation)?;
            }
            let tie = member(kinds, ticket)?;
            let ahead = tie.needs.iter().filter(|need| !need.path.contains(THREAD));
            let ahead = Tie {
                needs: ahead.cloned().collect(),
                ..tie.clone()
            };
            needed(&mut self.client, &self.guild, &ahead, &values)?;
            parts.to_vec()
        } else {
            let thing = self.thing(NOUN, text(&values, "id"), None)?;
            let said = words.get("message");
            closed(kinds, ticket, (thing.kind, &thing.held), said)?
        };
        for part in &mut parts {
            let step = &mut part.mutation.step;
            let kind = kinds.named(&step.kind);
            if let Some(kind) = kind.filter(|_| step.act == Act::Create) {
                numbered(kinds, kind, step, at_ms);
            }
        }
        Ok(parts)
    }
}
