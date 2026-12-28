use std::process::Command;

use crate::history_parser::{refusal, servers};
use crate::history_types::Server;

const COMMAND: &str = "inspector:read";
const BARE: &str = "--skipLive";
const LIMIT: &str = "--limit";
const GUILDS: &str = "--guilds";

#[derive(Debug, Clone)]
pub struct Source {
    pub program: String,
    pub guilds: Option<String>,
    pub limit: Option<i64>,
}

impl Source {
    fn words(&self, is_bare: bool) -> Vec<String> {
        let limit = self
            .limit
            .map(|limit| [LIMIT.to_owned(), limit.to_string()]);
        let guilds = self.guilds.clone().map(|ids| [GUILDS.to_owned(), ids]);
        [COMMAND.to_owned()]
            .into_iter()
            .chain(is_bare.then(|| BARE.to_owned()))
            .chain(limit.into_iter().flatten())
            .chain(guilds.into_iter().flatten())
            .collect()
    }

    pub fn read(&self, is_bare: bool) -> Result<Vec<Server>, String> {
        let told = |reason: String| format!("{}: {reason}", self.program);
        let answer = Command::new(&self.program)
            .args(self.words(is_bare))
            .output()
            .map_err(|error| told(error.to_string()))?;
        if !answer.status.success() {
            let said = refusal(&String::from_utf8_lossy(&answer.stderr));
            let is_silent = said.is_empty();
            return Err(told(if is_silent {
                answer.status.to_string()
            } else {
                said
            }));
        }
        servers(&String::from_utf8_lossy(&answer.stdout)).map_err(told)
    }
}

#[cfg(test)]
#[path = "../tests/history.request.test.rs"]
mod tests;
