use std::collections::BTreeMap;

use serde_json::{Map, Value, json};

use crate::adapters::request::Client;
use crate::builders::request::looked;
use crate::converters::section::{fitting, masked, spelled};
use crate::readers::guild::list;
use crate::readers::answer::given;
use crate::types::argument::Words;
use crate::types::fault::Fault;
use crate::types::kind::Kinds;
use crate::types::request::Reply;
use crate::types::section::{Capture, Page, Section};

const THREAD: &str = "thread";
const CLOSED: &str = "archived";

type Found = (Value, bool, Option<String>);

fn told(faults: &[Fault]) -> String {
    let words: Vec<String> = faults.iter().map(ToString::to_string).collect();
    words.join("; ")
}

fn rows(answer: Value, under: Option<&String>) -> Option<Value> {
    match under {
        Some(key) => answer.get(key).cloned(),
        None => Some(answer),
    }
}

struct Reader<'held> {
    kinds: &'held Kinds,
    client: &'held mut Client,
    guild: &'held str,
    asked: BTreeMap<String, Result<Value, String>>,
}

impl Reader<'_> {
    fn once(&mut self, section: &Section, path: &str) -> Result<Value, String> {
        if let Some(answer) = self.asked.get(path) {
            return answer.clone();
        }
        let request = looked(&section.name, path, self.guild, &Map::new());
        let request = request.map_err(|fault| fault.to_string())?;
        let answer = match self.client.send(&request, None) {
            Reply::Given(value) => Ok(value),
            Reply::Absent(_) if section.absent => Ok(Value::Null),
            Reply::Absent(reason) | Reply::Refused(reason) | Reply::Unsure(reason) => Err(reason),
            Reply::Limited(wait) => Err(format!("Discord takes this call in {} s", wait.as_secs())),
        };
        self.asked.insert(path.to_string(), answer.clone());
        answer
    }

    fn paged(
        &mut self,
        section: &Section,
        path: &str,
        (page, most): (&Page, u64),
    ) -> Result<(Value, bool), String> {
        let mut found: Vec<Value> = Vec::new();
        let mut last: Option<String> = None;
        loop {
            let left = most.saturating_sub(u64::try_from(found.len()).unwrap_or(u64::MAX));
            if left == 0 {
                return Ok((Value::Array(found), true));
            }
            let limit = left.min(page.limit);
            let request = looked(&section.name, path, self.guild, &Map::new());
            let mut request = request.map_err(|fault| fault.to_string())?;
            request.path = format!("{}?limit={limit}", request.path);
            if let Some(last) = &last {
                request.path = format!("{}&{}={last}", request.path, page.word);
            }
            let answer = given(self.client, &request, &section.name);
            let answer = answer.map_err(|fault| fault.to_string())?;
            let answer = rows(answer, section.under.as_ref());
            let Some(Value::Array(rows)) = answer else {
                return Err("the answer is no list".to_string());
            };
            let count = u64::try_from(rows.len()).unwrap_or(u64::MAX);
            let id = rows.last().and_then(|row| row.pointer(&page.by)?.as_str());
            last = id.map(ToString::to_string);
            found.extend(rows);
            if count < limit || last.is_none() {
                return Ok((Value::Array(found), false));
            }
        }
    }

    fn threads(&mut self) -> Result<Found, String> {
        let words = Words::from([(CLOSED.to_string(), true.to_string())]);
        let listed = list(self.kinds, self.client, self.guild, (THREAD, None, &words));
        let listed = listed.map_err(|faults| told(&faults))?;
        let unread = json!(listed.unread);
        let missed = !listed.unread.is_empty();
        let missed = missed.then(|| format!("closed threads stay out: {unread}"));
        let rows = listed.things.into_iter();
        let rows = rows.map(|thing| Value::Object(thing.held)).collect();
        Ok((rows, !listed.more.is_empty(), missed))
    }

    fn section(&mut self, section: &Section, caps: &Map<String, Value>) -> Result<Found, String> {
        let Some(path) = &section.path else {
            return self.threads();
        };
        if let Some(page) = &section.page {
            let most = caps.get(&page.cap).and_then(Value::as_u64);
            let most = most.unwrap_or(page.most);
            let (rows, is_capped) = self.paged(section, path, (page, most))?;
            return Ok((rows, is_capped, None));
        }
        let answer = self.once(section, path)?;
        let answer = rows(answer, section.under.as_ref());
        let answer = answer.ok_or_else(|| "the answer is no list".to_string())?;
        Ok((fitting(answer, section.fit.as_ref()), false, None))
    }
}

pub(crate) fn captured(
    kinds: &Kinds,
    client: &mut Client,
    guild: &str,
    wanted: &[&Section],
    caps: &Map<String, Value>,
) -> Capture {
    let mut reader = Reader {
        kinds,
        client,
        guild,
        asked: BTreeMap::new(),
    };
    let is_open = caps.get("unmask") == Some(&json!(true));
    let mut capture = Capture::default();
    for section in wanted {
        let name = section.name.clone();
        match reader.section(section, caps) {
            Ok((value, is_capped, missed)) => {
                capture
                    .unread
                    .extend(missed.map(|missed| (name.clone(), missed)));
                let secrets = if is_open {
                    &[]
                } else {
                    section.secrets.as_slice()
                };
                let value = spelled(masked(value, secrets), &kinds.rights);
                capture.rows.insert(name.clone(), value);
                capture.capped.extend(is_capped.then_some(name));
            }
            Err(reason) => {
                capture.unread.insert(name, reason);
            }
        }
    }
    capture
}
