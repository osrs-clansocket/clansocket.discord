use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Map, Value, json};

use crate::converters::history_guild::{entered, latest};
use crate::converters::identity::is_digits;
use crate::coordinators::guild::{joined, written};
use crate::generators::history::{saved, standing};
use crate::readers::history::{formers, tracked};
use crate::readers::reference::kept;
use crate::resolvers::argument::Server;
use crate::types::argument::Refusal;
use crate::types::history_guild::{Row, Slice};
use crate::types::request::{Method, Reply, Request};
use durability::stamped;

const LIMIT: usize = 500;
const COMMA: char = ',';

type Names = BTreeMap<String, Option<String>>;

fn limit(values: &Map<String, Value>) -> usize {
    let limit = values.get("limit").and_then(Value::as_u64);
    limit
        .and_then(|limit| usize::try_from(limit).ok())
        .unwrap_or(LIMIT)
}

fn shown(row: &Row) -> Value {
    let (tone, standing) = standing(row);
    json!({
        "atMs": row.at_ms,
        "at": stamped(row.at_ms),
        "command": row.command,
        "reason": row.reason,
        "says": row.says,
        "tone": tone,
        "standing": standing,
        "body": row.body,
    })
}

impl Server<'_> {
    fn guilds(&self, values: &Map<String, Value>) -> Result<Vec<String>, Refusal> {
        let asked = values.get("guilds").and_then(Value::as_str);
        let mut found: BTreeSet<String> = match asked {
            Some(word) => word.split(COMMA).map(|id| id.trim().to_string()).collect(),
            None => tracked(&self.beside)?,
        };
        if let Some(id) = found.iter().find(|id| !is_digits(id)) {
            return Err(Refusal::of(format!(
                "guilds takes ids of digits, and got {id}"
            )));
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
                Some(Reply::Given(row)) => {
                    row.get("name").and_then(Value::as_str).map(str::to_string)
                }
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
        slices
            .map(|(guild, name)| self.slice(guild, name.as_ref(), limit))
            .collect()
    }

    pub(crate) fn saved(
        &mut self,
        values: &Map<String, Value>,
        at_ms: u64,
    ) -> Result<Value, Refusal> {
        let names = self.names(values)?;
        let slices = self.slices(&names, limit(values))?;
        let path = values
            .get("out")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let path = written(path, &saved(&slices, at_ms))?;
        let rows = slices.iter().map(|slice| {
            let (shown, total) = (slice.rows.len(), slice.total);
            json!({"guildId": slice.guild, "guildName": slice.name, "shown": shown, "total": total})
        });
        Ok(joined(
            json!({"guilds": rows.collect::<Vec<Value>>()}),
            path,
        ))
    }

    pub(crate) fn listed(&mut self, values: &Map<String, Value>) -> Result<Value, Refusal> {
        let names = self.names(values)?;
        let slices = self.slices(&names, limit(values))?;
        let guilds = slices.iter().map(|slice| {
            let rows: Vec<Value> = slice.rows.iter().map(shown).collect();
            json!({
                "guildId": slice.guild,
                "guildName": slice.name,
                "ids": slice.refs,
                "total": slice.total,
                "changes": rows,
            })
        });
        Ok(json!({"guilds": guilds.collect::<Vec<Value>>()}))
    }
}
