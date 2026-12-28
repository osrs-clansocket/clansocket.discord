#[path = "../../core/parsers/history.parser.rs"]
mod history_parser;
#[path = "../../runtime/readers/history.reader.rs"]
mod history_reader;
#[path = "../../core/rules/history.rule.rs"]
mod history_rule;
#[path = "../../core/types/history.types.rs"]
mod history_types;
#[path = "../views/history.view.rs"]
mod history_view;
#[path = "../widgets/mutation.widget.rs"]
mod mutation_widget;
#[path = "../widgets/reference.widget.rs"]
mod reference_widget;

use gtk4::prelude::*;
use gtk4::{Application, gio, glib};
use invocation::{Command, Exit, Flag, Kind, passed, read_arguments};

use history_reader::Source;
use history_view::open;

const NAME: &str = "com.clansocket.journal";
const PROGRAM: &str = "program";
const GUILDS: &str = "guilds";
const LIMIT: &str = "limit";
const BARE: &str = "skipLive";
const MOST: i64 = 1_000_000;
const COMMAND: Command = Command {
    operands: &[],
    flags: &[
        flag(PROGRAM, Kind::Text, true),
        flag(GUILDS, Kind::Text, false),
        flag(LIMIT, Kind::Number { from: 1, to: MOST }, false),
        flag(BARE, Kind::Switch, false),
    ],
    groups: &[],
};

const fn flag(name: &'static str, kind: Kind<'static>, required: bool) -> Flag<'static> {
    Flag {
        name,
        kind,
        required,
    }
}

fn arguments() -> Result<(Source, bool), String> {
    let words = passed().map_err(|fault| fault.to_string())?;
    let given = read_arguments(&COMMAND, &words).map_err(|faults| {
        let told: Vec<String> = faults.iter().map(ToString::to_string).collect();
        told.join("; ")
    })?;
    let source = Source {
        program: given.text(PROGRAM).unwrap_or_default().to_owned(),
        guilds: given.text(GUILDS).map(str::to_owned),
        limit: given.number(LIMIT),
    };
    Ok((source, given.is_on(BARE)))
}

fn main() -> Exit {
    let (source, is_bare) = match arguments() {
        Ok(given) => given,
        Err(reason) => {
            eprintln!("journal: arguments: {reason}");
            return Exit::Refused;
        }
    };
    let servers = match source.read(true) {
        Ok(servers) => servers,
        Err(reason) => {
            eprintln!("journal: {reason}");
            return Exit::Broken;
        }
    };
    let application = Application::builder()
        .application_id(NAME)
        .flags(gio::ApplicationFlags::NON_UNIQUE)
        .build();
    application.connect_activate(move |application| {
        open(application, &source, servers.clone(), is_bare);
    });
    if application.run_with_args::<&str>(&[]) == glib::ExitCode::SUCCESS {
        Exit::Passed
    } else {
        eprintln!("journal: the window did not open");
        Exit::Broken
    }
}

#[cfg(test)]
#[path = "../tests/history.exit.test.rs"]
mod tests;
