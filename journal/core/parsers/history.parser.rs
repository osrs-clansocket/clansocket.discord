use serde::Deserialize;

use crate::history_types::Server;

#[derive(Deserialize)]
struct Answer {
    data: Held,
}

#[derive(Deserialize)]
struct Held {
    guilds: Vec<Server>,
}

#[derive(Deserialize)]
struct Refusal {
    message: String,
}

pub fn servers(text: &str) -> Result<Vec<Server>, String> {
    let answer: Answer = serde_json::from_str(text).map_err(|error| error.to_string())?;
    Ok(answer.data.guilds)
}

pub fn refusal(text: &str) -> String {
    serde_json::from_str::<Refusal>(text)
        .map_or_else(|_| text.trim().to_owned(), |refusal| refusal.message)
}

#[cfg(test)]
#[path = "../tests/history.test.rs"]
mod tests;
