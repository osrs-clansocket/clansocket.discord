use std::collections::{BTreeMap, BTreeSet};
use std::io::{self, Write};
use std::sync::Arc;
use std::sync::atomic::AtomicBool;

use serde_json::{Map, Value, json};
use signal_hook::consts::{SIGINT, SIGTERM};
use signal_hook::flag;

use crate::converters::history_guild::{entered, latest};
use crate::converters::identity::is_digits;
use crate::coordinators::guild::{joined, written};
use crate::endpoints::history::{Part, serve};
use crate::generators::history::{framed, live, saved};
use crate::readers::history::{formers, tracked};
use crate::readers::reference::kept;
use crate::resolvers::argument::Server;
use crate::types::argument::Refusal;
use crate::types::history_guild::{Row, Seen, Slice};
use crate::types::request::{Method, Reply, Request};

const HOST: &str = "127.0.0.1";
const PORT: u16 = 7400;
const LIMIT: usize = 500;
const SECOND: i32 = 1;
const COMMA: char = ',';

type Names = BTreeMap<String, Option<String>>;

fn limit(values: &Map<String, Value>) -> usize {
    let limit = values.get("limit").and_then(Value::as_u64);
    limit.and_then(|limit| usize::try_from(limit).ok()).unwrap_or(LIMIT)
}

fn stopped() -> io::Result<Arc<AtomicBool>> {
    let stop = Arc::new(AtomicBool::new(false));
    for signal in [SIGTERM, SIGINT] {
        flag::register_conditional_shutdown(signal, SECOND, Arc::clone(&stop))?;
        flag::register(signal, Arc::clone(&stop))?;
    }
    Ok(stop)
}

impl Server<'_> {
    fn guilds(&self, values: &Map<String, Value>) -> Result<Vec<String>, Refusal> {
        let asked = values.get("guilds").and_then(Value::as_str);
        let mut found: BTreeSet<String> = match asked {
            Some(word) => word.split(COMMA).map(|id| id.trim().to_string()).collect(),
            None => tracked(&self.beside)?,
        };
        if let Some(id) = found.iter().find(|id| !is_digits(id)) {
            return Err(Refusal::of(format!("guilds takes ids of digits, and got {id}")));
        }
        if asked.is_none() {
            found.extend(self.journal.guilds()?);
        }
        found.remove(&self.guild);
        Ok([self.guild.clone()].into_iter().chain(found).collect())
    }

    fn names(&mut self, values: &Map<String, Value>) -> Result<Names, Refusal> {
        let is_bare = values.get("bare") == Some(&json!(true));
        let mut names = Names::new();
        for guild in self.guilds(values)? {
            let request = Request::bare(Method::Get, format!("/guilds/{guild}"), None);
            let name = match (!is_bare).then(|| self.client.send(&request, None)) {
                Some(Reply::Given(row)) => row.get("name").and_then(Value::as_str).map(str::to_string),
                _ => None,
            };
            names.insert(guild, name);
        }
        Ok(names)
    }

    fn slice(&self, guild: &str, name: Option<&String>, limit: usize) -> Result<Slice, Refusal> {
        let mut rows: Vec<Row> = formers(&self.beside, guild)?;
        if let Some(journal) = self.journal.of(guild)? {
            for entry in journal.entries()? {
                let change = journal.change(entry.at_ms)?;
                rows.push(entered(&entry, change.as_ref()));
            }
        }
        Ok(Slice {
            guild: guild.to_string(),
            name: name.cloned(),
            refs: kept(&self.beside, guild)?,
            total: rows.len(),
            rows: latest(rows, limit),
        })
    }

    fn slices(&self, names: &Names, limit: usize) -> Result<Vec<Slice>, Refusal> {
        let own = names.iter().filter(|(guild, _)| **guild == self.guild);
        let others = names.iter().filter(|(guild, _)| **guild != self.guild);
        let slices = own.chain(others);
        slices.map(|(guild, name)| self.slice(guild, name.as_ref(), limit)).collect()
    }

    pub(crate) fn page(
        &self,
        names: &Names,
        limit: usize,
        (part, seen): (Part, &Seen),
    ) -> Result<String, String> {
        let guild = seen.guild.as_ref().unwrap_or(&self.guild);
        let name = names.get(guild).ok_or("no such server is shown here")?;
        let slice = |guild: &str, name: &Option<String>, limit| {
            self.slice(guild, name.as_ref(), limit).map_err(|refusal| refusal.message)
        };
        if part == Part::Entries {
            return Ok(live(&slice(guild, name, limit)?, seen));
        }
        let slices = self.slices(names, 0).map_err(|refusal| refusal.message)?;
        Ok(framed(&slices, &slice(guild, name, 0)?))
    }

    pub(crate) fn saved(&mut self, values: &Map<String, Value>, at_ms: u64) -> Result<Value, Refusal> {
        let names = self.names(values)?;
        let slices = self.slices(&names, limit(values))?;
        let path = values.get("out").and_then(Value::as_str).unwrap_or_default();
        let path = written(path, &saved(&slices, at_ms))?;
        let rows = slices.iter().map(|slice| {
            let (shown, total) = (slice.rows.len(), slice.total);
            json!({"guildId": slice.guild, "guildName": slice.name, "shown": shown, "total": total})
        });
        Ok(joined(json!({"guilds": rows.collect::<Vec<Value>>()}), path))
    }

    pub(crate) fn served(&mut self, values: &Map<String, Value>) -> Result<Value, Refusal> {
        let names = self.names(values)?;
        let host = values.get("host").and_then(Value::as_str).unwrap_or(HOST);
        let port = values.get("port").and_then(Value::as_u64);
        let port = port.and_then(|port| u16::try_from(port).ok()).unwrap_or(PORT);
        let unserved = |reason: String| Refusal::of(format!("{host}:{port}: {reason}"));
        let stop = stopped().map_err(|error| unserved(error.to_string()))?;
        let server = tiny_http::Server::http((host, port));
        let server = server.map_err(|error| unserved(error.to_string()))?;
        let guilds: Vec<&String> = names.keys().collect();
        let event = json!({"ok": true, "data": {
            "event": "inspector-listening",
            "url": format!("http://{}", server.server_addr()),
            "guilds": guilds,
        }});
        writeln!(io::stdout(), "{event}").map_err(|error| unserved(error.to_string()))?;
        let limit = limit(values);
        let page = |part: Part, seen: &Seen| self.page(&names, limit, (part, seen));
        serve(&server, host, &stop, page).map_err(unserved)?;
        Ok(json!({"event": "inspector-stopped"}))
    }
}
