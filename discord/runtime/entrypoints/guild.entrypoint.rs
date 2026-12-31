use std::io::{self, Write};
use std::path::Path;

use discord::{Places, instructed};
use durability::present_ms;
use invocation::{Exit, passed};
use serde_json::json;

const JOURNAL: &str = "../../.harness/discord";

fn stopped(reason: &impl ToString, exit: Exit) -> Exit {
    let code = if exit == Exit::Refused {
        "E_ARGS"
    } else {
        "E_RUNTIME"
    };
    let row = json!({"ok": false, "code": code, "message": reason.to_string()});
    let _ = writeln!(io::stderr(), "{row}");
    exit
}

fn main() -> Exit {
    let words = match passed() {
        Ok(words) => words,
        Err(fault) => return stopped(&fault, Exit::Refused),
    };
    let at_ms = match present_ms() {
        Ok(at_ms) => at_ms,
        Err(fault) => return stopped(&fault, Exit::Broken),
    };
    let places = Places {
        beside: Path::new(""),
        journal: Path::new(JOURNAL),
    };
    let told = instructed(&words, places, at_ms);
    let written = if told.exit == Exit::Passed {
        writeln!(io::stdout(), "{}", told.text)
    } else {
        writeln!(io::stderr(), "{}", told.text)
    };
    if written.is_ok() {
        told.exit
    } else {
        Exit::Broken
    }
}
