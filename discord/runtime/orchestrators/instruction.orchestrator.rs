use std::fs;
use std::path::Path;

use invocation::{Exit, Setting, Settings, read_settings_with};
use serde_json::{Value, json};

use crate::adapters::guild::Server;
use crate::adapters::request::Client;
use crate::formatters::instruction::{described, tree};
use crate::grammars::argument::read;
use crate::readers::notice::read as read_brand;
use crate::resolvers::instruction::names;
use crate::resolvers::kind::declared;
use crate::storage::mutation::Journal;
use crate::types::argument::Order;
use crate::types::kind::Kinds;
use crate::types::notice::Notices;
use crate::types::refusal::{PARTED, Refusal};

pub(crate) const FILE: &str = ".env";
const HELP: &str = "--help";
const TREE: &str = "--json-tree";
const FLAG: &str = "--";
const FROM_FILE: &str = "@file:";
const TOKEN: &str = "DISCORD_BOT_TOKEN";
const GUILD: &str = "DISCORD_GUILD_ID";
const POSTURE: &str = "DESTRUCTIVE_POSTURE";
const CHANNEL: &str = "DISCORD_AUDIT_CHANNEL_ID";
const BRAND: &str = "BRAND_CONFIG_PATH";
const STRICT: &str = "strict";
const FREE: &str = "yolo";
const UNSET_TOKEN: &str = "replace-with-bot-token";
const UNSET_ID: &str = "000000000000000000";
const ARGUMENTS: &str = "E_ARGS";
const CONFIGURED: &str = "E_CONFIG";
const SEPARATOR: &str = "; ";

const FOLDER: &str = "DISCORD_JOURNAL_FOLDER";

const SETTINGS: [Setting; 6] = [
    setting(TOKEN, true),
    setting(GUILD, false),
    setting(POSTURE, false),
    setting(CHANNEL, false),
    setting(BRAND, false),
    setting(FOLDER, false),
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Told {
    pub text: String,
    pub exit: Exit,
}

const fn setting(name: &'static str, secret: bool) -> Setting {
    Setting {
        name,
        required: secret,
        secret,
    }
}

fn refusal(code: &'static str, faults: &[impl ToString]) -> Refusal {
    let words: Vec<String> = faults.iter().map(ToString::to_string).collect();
    Refusal {
        code,
        message: words.join(SEPARATOR),
        data: None,
    }
}

fn posture(settings: &Settings) -> Result<bool, Refusal> {
    match settings.text(POSTURE).unwrap_or(STRICT) {
        STRICT => Ok(false),
        FREE => Ok(true),
        other => Err(refusal(
            CONFIGURED,
            &[format!("{POSTURE} is {STRICT} or {FREE}, and got {other}")],
        )),
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Places<'a> {
    pub beside: &'a Path,
    pub journal: &'a Path,
}

fn answered(
    kinds: &Kinds,
    order: &Order,
    Places { beside, journal }: Places<'_>,
    at_ms: u64,
) -> Result<Value, Refusal> {
    let settings = read_settings_with(&SETTINGS, &beside.join(FILE));
    let settings = settings.map_err(|faults| refusal(CONFIGURED, &faults))?;
    let unset = |name: &str| refusal(CONFIGURED, &[format!("{name}: required and not set")]);
    let token = settings.secret(TOKEN).map_err(|_| unset(TOKEN))?.exposed();
    if token == UNSET_TOKEN {
        return Err(unset(TOKEN));
    }
    let guild = order.guild.as_deref().or(settings.text(GUILD).ok());
    let guild = guild.filter(|guild| *guild != UNSET_ID);
    let guild = guild.ok_or_else(|| unset(GUILD))?;
    let is_free = posture(&settings)?;
    let channel = settings.text(CHANNEL).ok().filter(|id| *id != UNSET_ID);
    let notices = Notices {
        channel: channel.map(ToString::to_string),
        brand: read_brand(beside, settings.text(BRAND).ok())?,
    };
    let folder = settings.text(FOLDER).ok();
    let folder = folder.map_or_else(|| journal.to_path_buf(), |folder| beside.join(folder));
    let mut server = Server {
        kinds,
        client: Client::new(token),
        journal: Journal::open(&folder, guild)?,
        guild: guild.to_string(),
        beside: beside.to_path_buf(),
        notices,
    };
    server.answer(order, at_ms, is_free)
}

pub(crate) fn told(answer: Result<Value, Refusal>, is_pretty: bool) -> Told {
    let text = |row: &Value| {
        if is_pretty {
            format!("{row:#}")
        } else {
            row.to_string()
        }
    };
    let Refusal {
        code,
        message,
        data,
    } = match answer {
        Ok(data) => {
            return Told {
                text: text(&json!({"ok": true, "data": data})),
                exit: Exit::Passed,
            };
        }
        Err(refusal) => refusal,
    };
    let mut row = json!({"ok": false, "code": code, "message": message});
    if let Some(data) = data {
        row["data"] = data;
    }
    Told {
        text: text(&row),
        exit: if code == PARTED {
            Exit::Failed
        } else {
            Exit::Refused
        },
    }
}

fn filed(words: &[String], beside: &Path) -> Result<Vec<String>, String> {
    let words = words.iter().map(|word| {
        let (name, value) = match word.split_once('=') {
            Some((name, value)) if name.starts_with(FLAG) => (format!("{name}="), value),
            _ => (String::new(), word.as_str()),
        };
        let Some(path) = value.strip_prefix(FROM_FILE) else {
            return Ok(word.clone());
        };
        let text = fs::read_to_string(beside.join(path));
        let text = text.map_err(|error| format!("{path}: {error}"))?;
        Ok(format!("{name}{text}"))
    });
    words.collect()
}

fn helped(kinds: &Kinds, words: &[String]) -> Option<Value> {
    let Some((first, rest)) = words.split_first() else {
        return Some(json!({"commands": names(kinds)}));
    };
    match first.as_str() {
        HELP => Some(json!({"commands": names(kinds)})),
        TREE => Some(tree(kinds)),
        name if rest.iter().any(|word| word == HELP) => described(kinds, name),
        _ => None,
    }
}

#[must_use]
pub fn instructed(words: &[String], places: Places<'_>, at_ms: u64) -> Told {
    let kinds = match declared() {
        Ok(kinds) => kinds,
        Err(faults) => return told(Err(refusal(CONFIGURED, &faults)), false),
    };
    if let Some(row) = helped(&kinds, words) {
        return told(Ok(row), true);
    }
    let words = match filed(words, places.beside) {
        Ok(words) => words,
        Err(fault) => return told(Err(refusal(ARGUMENTS, &[fault])), false),
    };
    match read(&kinds, &words) {
        Ok(order) => told(answered(&kinds, &order, places, at_ms), order.is_pretty),
        Err(faults) => told(Err(refusal(ARGUMENTS, &faults)), false),
    }
}
