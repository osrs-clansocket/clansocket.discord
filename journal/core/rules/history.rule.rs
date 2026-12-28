use std::collections::BTreeMap;

use serde_json::Value;

use crate::history_types::{Change, Server, Tone};

pub fn is_found(change: &Change, search: &str) -> bool {
    let needle = search.trim().to_lowercase();
    let reason = change.reason.as_deref().unwrap_or_default();
    [&change.command, &change.says, reason]
        .iter()
        .any(|text| text.to_lowercase().contains(&needle))
}

pub fn label(server: &Server) -> String {
    let id = &server.guild_id;
    server
        .guild_name
        .as_ref()
        .map_or_else(|| id.clone(), |name| format!("{name} ({id})"))
}

pub const fn class_of(tone: Tone) -> &'static str {
    match tone {
        Tone::Open => "error",
        Tone::Undone => "dim-label",
        Tone::Done => "success",
        Tone::Bare => "warning",
    }
}

pub fn kept(server: &Server) -> Vec<(String, Vec<(String, String)>)> {
    let kinds = server.ids.as_object().into_iter().flatten();
    let kinds = kinds.filter_map(|(kind, rows)| {
        let rows = rows.as_object().filter(|rows| !rows.is_empty())?;
        let rows = rows.iter().map(|(name, id)| {
            let id = id.as_str().map_or_else(|| id.to_string(), str::to_owned);
            (name.clone(), id)
        });
        Some((kind.clone(), rows.collect()))
    });
    kinds.collect()
}

pub fn named(mut servers: Vec<Server>, before: &[Server]) -> Vec<Server> {
    let known = before.iter().filter_map(|held| {
        let name = held.guild_name.as_ref()?;
        Some((held.guild_id.as_str(), name))
    });
    let known: BTreeMap<&str, &String> = known.collect();
    for server in &mut servers {
        let name = known.get(server.guild_id.as_str());
        let name = name.map(ToString::to_string);
        server.guild_name = server.guild_name.take().or(name);
    }
    servers
}

pub fn body(value: &Value) -> String {
    format!("{value:#}")
}
