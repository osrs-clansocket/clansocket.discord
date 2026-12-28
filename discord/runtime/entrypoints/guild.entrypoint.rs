use std::io::{self, Write};
use std::path::Path;
use std::process::ExitCode;
use std::time::{SystemTime, UNIX_EPOCH};

use discord::{Client, Journal, Order, Refusal, Server, declared, names, read_order};
use invocation::{Setting, Settings, passed, read_settings_with};
use serde_json::{Value, json};

const BESIDE: &str = ".env";
const STATE: &str = "journal";
const HELP: &str = "--help";
const TOKEN: &str = "DISCORD_BOT_TOKEN";
const GUILD: &str = "DISCORD_GUILD_ID";
const POSTURE: &str = "DESTRUCTIVE_POSTURE";
const STRICT: &str = "strict";
const FREE: &str = "yolo";
const UNSET_TOKEN: &str = "replace-with-bot-token";
const UNSET_GUILD: &str = "000000000000000000";
const ARGUMENTS: &str = "E_ARGS";
const CONFIGURED: &str = "E_CONFIG";
const PARTED: &str = "E_PART";
const REFUSED: u8 = 1;
const UNFINISHED: u8 = 2;
const SEPARATOR: &str = "; ";

const SETTINGS: [Setting; 3] = [
    setting(TOKEN, true),
    setting(GUILD, false),
    setting(POSTURE, false),
];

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

fn answered(order: &Order, settings: &Settings, kinds: &discord::Kinds) -> Result<Value, Refusal> {
    let unset = |name: &str| refusal(CONFIGURED, &[format!("{name}: required and not set")]);
    let token = settings.secret(TOKEN).map_err(|_| unset(TOKEN))?.exposed();
    if token == UNSET_TOKEN {
        return Err(unset(TOKEN));
    }
    let guild = order.guild.as_deref().or(settings.text(GUILD).ok());
    let guild = guild.filter(|guild| *guild != UNSET_GUILD);
    let guild = guild.ok_or_else(|| unset(GUILD))?;
    let is_free = posture(settings)?;
    let journal = Journal::open(Path::new(STATE), guild)?;
    let now = SystemTime::now().duration_since(UNIX_EPOCH);
    let now = now.map_err(|error| refusal(CONFIGURED, &[error]))?;
    let at_ms = u64::try_from(now.as_millis()).map_err(|error| refusal(CONFIGURED, &[error]))?;
    let mut server = Server {
        kinds,
        client: Client::new(token),
        journal,
        guild: guild.to_string(),
    };
    server.answer(order, at_ms, is_free)
}

fn text(value: &Value, is_pretty: bool) -> String {
    if is_pretty {
        format!("{value:#}")
    } else {
        value.to_string()
    }
}

fn told(answer: Result<Value, Refusal>, is_pretty: bool) -> ExitCode {
    match answer {
        Ok(data) => {
            let line = text(&json!({"ok": true, "data": data}), is_pretty);
            let written = writeln!(io::stdout(), "{line}");
            written.map_or(ExitCode::from(REFUSED), |()| ExitCode::SUCCESS)
        }
        Err(Refusal {
            code,
            message,
            data,
        }) => {
            let mut row = json!({"ok": false, "code": code, "message": message});
            if let Some(data) = data {
                row["data"] = data;
            }
            let _ = writeln!(io::stderr(), "{}", text(&row, is_pretty));
            ExitCode::from(if code == PARTED { UNFINISHED } else { REFUSED })
        }
    }
}

fn main() -> ExitCode {
    let kinds = match declared() {
        Ok(kinds) => kinds,
        Err(faults) => return told(Err(refusal(CONFIGURED, &faults)), false),
    };
    let words = match passed() {
        Ok(words) => words,
        Err(fault) => return told(Err(refusal(ARGUMENTS, &[fault])), false),
    };
    if words.is_empty() || words.first().is_some_and(|word| word == HELP) {
        return told(Ok(json!({"commands": names(&kinds)})), true);
    }
    let order = match read_order(&kinds, &words) {
        Ok(order) => order,
        Err(faults) => return told(Err(refusal(ARGUMENTS, &faults)), false),
    };
    let settings = read_settings_with(&SETTINGS, Path::new(BESIDE));
    let settings = settings.map_err(|faults| refusal(CONFIGURED, &faults));
    let answer = settings.and_then(|settings| answered(&order, &settings, &kinds));
    told(answer, order.is_pretty)
}
