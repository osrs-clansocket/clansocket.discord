use std::collections::BTreeSet;

use execution::{Change, Effect, Outcome, Reading, Service};
use serde_json::{Map, Value};

use crate::adapters::request::Client;
use crate::builders::effect::{place, plan, thing_of};
use crate::builders::request::{REASON, first, further, looked, mark, marked, reason, seen, tied};
use crate::readers::tie::standing;
use crate::resolvers::identity::{made, made_since, settled};
use crate::storage::mutation::Journal;
use crate::types::fault::Fault;
use crate::types::kind::{Kind, Kinds};
use crate::types::mutation::{Act, Step};
use crate::types::mutation_history::Entry;
use crate::types::request::{Reply, Request};
use crate::types::tie::Tie;

const ID: &str = "id";
const NAME: &str = "name";
const LOG: &str = "auditLog";
const NEWEST: &str = "?limit=100";
const TARGET: &str = "target_id";
const UNNAMED: &str = "the answer names no id";
const UNPLANNED: &str = "the change has no such call";

struct Calls<'held> {
    kinds: &'held Kinds,
    guild: &'held str,
    entry: &'held Entry,
    reason: Option<String>,
    client: &'held mut Client,
}

enum What<'held> {
    Kind(&'held Kind),
    Tie(&'held Tie),
}

struct Asked<'held> {
    what: What<'held>,
    step: Step,
    part: usize,
    further: Option<usize>,
}

impl Asked<'_> {
    fn id(&self, change: &Change) -> String {
        if let What::Tie(tie) = self.what {
            let thing = self.step.fields.get(&tie.thing).and_then(Value::as_str);
            return thing.unwrap_or_default().to_string();
        }
        let thing = thing_of(self.part);
        let held = self.step.id.as_deref().or_else(|| change.answer(&thing));
        held.unwrap_or_default().to_string()
    }
}

fn routes_by<'held>(asked: &Asked<'_>, kinds: &'held Kinds) -> &'held str {
    let routes = match asked.what {
        What::Kind(kind) => kinds.routes.get(&kind.routes),
        What::Tie(_) => None,
    };
    let by = routes.and_then(|routes| routes.by.as_deref());
    by.unwrap_or(NAME)
}

impl<'held> Calls<'held> {
    fn asked(&self, effect: &str, change: &Change) -> Option<Asked<'held>> {
        let (part, further) = place(effect)?;
        let step = &self.entry.parts.get(part)?.mutation.step;
        let ids = made(self.entry, |at| {
            change.answer(&thing_of(at)).map(ToString::to_string)
        });
        let tie = self.kinds.tied(&step.kind).map(What::Tie);
        let kind = || self.kinds.named(&step.kind).map(What::Kind);
        Some(Asked {
            what: tie.or_else(kind)?,
            step: settled(step, &ids),
            part,
            further,
        })
    }

    fn request(&self, asked: &Asked<'_>, change: &Change) -> Result<Option<Request>, Fault> {
        let step = &asked.step;
        let kind = match asked.what {
            What::Tie(tie) => return tied(tie, step, self.guild).map(Some),
            What::Kind(kind) => kind,
        };
        let Some(at) = asked.further else {
            return first(self.kinds, kind, step, self.guild);
        };
        let calls = further(kind, step, self.guild, &asked.id(change))?;
        Ok(calls.into_iter().nth(at))
    }

    fn logged(&mut self, part: usize) -> Option<String> {
        let log = self.kinds.sections.iter().find(|held| held.name == LOG)?;
        let (path, under) = (log.path.as_ref()?, log.under.as_ref()?);
        let mut request = looked(LOG, path, self.guild, &Map::new()).ok()?;
        request.path.push_str(NEWEST);
        let Reply::Given(answer) = self.client.send(&request, None) else {
            return None;
        };
        let mark = mark(self.entry.at_ms, part);
        let own = answer.get(under)?.as_array()?.iter().find(|row| {
            let said = row.get(REASON).and_then(Value::as_str);
            said.is_some_and(|said| said == mark || said.ends_with(&format!(" {mark}")))
        });
        own?.get(TARGET)?.as_str().map(ToString::to_string)
    }

    fn created(
        &mut self,
        request: &Request,
        (kind, asked): (&Kind, &Asked<'_>),
        change: &Change,
    ) -> Reading {
        if kind.marks.is_none()
            && let Some(answer) = self.logged(asked.part)
        {
            return Reading::Present { answer };
        }
        let routes = self.kinds.routes.get(&kind.routes);
        let Reply::Given(answer) = self.client.send(request, None) else {
            return Reading::Unknown;
        };
        let Some(things) = routes.and_then(|routes| routes.rows(&answer)) else {
            return Reading::Unknown;
        };
        let step = &asked.step;
        let sent = kind.marks.as_ref();
        let sent = sent.and_then(|key| step.fields.get_key_value(key));
        let own = sent.and_then(|(key, sent)| things.iter().find(|row| row.get(key) == Some(sent)));
        if let Some(answer) = own.and_then(|row| Some(row.get(ID)?.as_str()?.to_string())) {
            return Reading::Present { answer };
        }
        let by = routes_by(asked, self.kinds);
        let parts = 0..self.entry.parts.len();
        let known: BTreeSet<String> = parts
            .filter_map(|at| change.answer(&thing_of(at)).map(ToString::to_string))
            .collect();
        let mut found = made_since(things, step, self.entry.at_ms, by);
        found.retain(|id| !known.contains(id));
        if found.is_empty() {
            Reading::Absent
        } else {
            Reading::Unknown
        }
    }

    fn untied(&mut self, tie: &Tie, step: &Step, id: String) -> Reading {
        match standing(self.kinds, self.client, self.guild, tie, &step.fields) {
            Ok(None) => Reading::Present { answer: id },
            Ok(Some(_)) => Reading::Absent,
            Err(_) => Reading::Unknown,
        }
    }

    fn deleted(&mut self, request: &Request, id: String) -> Reading {
        match self.client.send(request, None) {
            Reply::Absent(_) => Reading::Present { answer: id },
            Reply::Given(_) => Reading::Absent,
            Reply::Refused(_) | Reply::Limited(_) | Reply::Unsure(_) => Reading::Unknown,
        }
    }
}

impl Service for Calls<'_> {
    fn make(&mut self, effect: &Effect, change: &Change) -> Outcome {
        let failed = |reason: String| Outcome::Failed { reason };
        let Some(asked) = self.asked(&effect.identity, change) else {
            return failed(UNPLANNED.to_string());
        };
        let request = match self.request(&asked, change) {
            Ok(Some(request)) => request,
            Ok(None) => return failed(UNPLANNED.to_string()),
            Err(fault) => return failed(fault.to_string()),
        };
        let is_thing = matches!(asked.what, What::Kind(_)) && asked.further.is_none();
        let is_creation = is_thing && asked.step.act == Act::Create;
        let is_deletion = is_thing && asked.step.act == Act::Delete;
        let id = asked.id(change);
        let written = if is_creation {
            marked(self.entry.reason.as_deref(), self.entry.at_ms, asked.part).ok()
        } else {
            self.reason.clone()
        };
        match self.client.send(&request, written.as_deref()) {
            Reply::Given(value) if is_creation => match value.get(ID).and_then(Value::as_str) {
                Some(id) => Outcome::Done {
                    answer: id.to_string(),
                },
                None => Outcome::Uncertain {
                    reason: UNNAMED.to_string(),
                },
            },
            Reply::Given(_) => Outcome::Done { answer: id },
            Reply::Absent(_) if is_deletion => Outcome::Done { answer: id },
            Reply::Refused(reason) | Reply::Absent(reason) => failed(reason),
            Reply::Limited(wait) => {
                failed(format!("Discord takes this call in {} s", wait.as_secs()))
            }
            Reply::Unsure(reason) => Outcome::Uncertain { reason },
        }
    }

    fn read(&mut self, effect: &Effect, change: &Change) -> Reading {
        let asked = self.asked(&effect.identity, change);
        let Some(asked) = asked.filter(|asked| asked.further.is_none()) else {
            return Reading::Unknown;
        };
        let kind = match asked.what {
            What::Tie(tie) if asked.step.act == Act::Delete => {
                return self.untied(tie, &asked.step, asked.id(change));
            }
            What::Tie(_) => return Reading::Unknown,
            What::Kind(kind) => kind,
        };
        let Ok(request) = seen(self.kinds, kind, &asked.step, self.guild) else {
            return Reading::Unknown;
        };
        match asked.step.act {
            Act::Create => self.created(&request, (kind, &asked), change),
            Act::Delete => self.deleted(&request, asked.id(change)),
            Act::Edit => Reading::Unknown,
        }
    }
}

pub fn apply(
    kinds: &Kinds,
    client: &mut Client,
    journal: &Journal,
    guild: &str,
    entry: &Entry,
) -> Result<Change, Fault> {
    let written = entry.reason.as_deref().map(reason).transpose()?;
    let plan = plan(kinds, entry, guild)?;
    journal.keep(entry)?;
    let mut calls = Calls {
        kinds,
        guild,
        entry,
        reason: written,
        client,
    };
    journal.run(entry, &plan, &mut calls)
}
