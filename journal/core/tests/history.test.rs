use super::{refusal, servers};
use crate::history_rule::{is_found, kept, label, named};
use crate::history_types::{Server, Tone};

const ANSWER: &str = r#"{"ok": true, "data": {"guilds": [
    {"guildId": "7", "guildName": null, "total": 9,
     "ids": {"roles": {"staff": "42", "count": 3}, "channels": {}, "note": "text"},
     "changes": [
        {"atMs": 2, "at": "later", "command": "role:edit", "reason": "Spring clean", "says": "edit role Mod",
         "tone": "open", "standing": "1 open", "body": {"parts": []}},
        {"atMs": 1, "at": "early", "command": "undo", "reason": null, "says": "",
         "tone": "bare", "standing": "no inverse", "body": null}
     ]},
    {"guildId": "8", "guildName": null, "total": 0, "ids": null, "changes": []}
]}}"#;

fn held() -> Result<Vec<Server>, String> {
    servers(ANSWER)
}

#[test]
fn the_answer_of_the_tool_reads_whole() -> Result<(), String> {
    let held = held()?;
    let tones: Vec<Tone> = held
        .iter()
        .flat_map(|server| &server.changes)
        .map(|change| change.tone)
        .collect();
    assert_eq!(tones, [Tone::Open, Tone::Bare]);
    assert_eq!(held.first().map(|server| server.total), Some(9));
    Ok(())
}

#[test]
fn an_answer_of_another_form_is_named() {
    let odd = ANSWER.replace("\"tone\": \"open\"", "\"tone\": \"new\"");
    for text in ["", "{}", "{\"data\": {}}", &odd] {
        assert!(servers(text).is_err(), "{text}");
    }
}

#[test]
fn a_refusal_gives_its_message_and_any_other_text_itself() {
    let told = r#"{"ok": false, "code": "E_ARGS", "message": "guilds takes ids"}"#;
    assert_eq!(refusal(told), "guilds takes ids");
    assert_eq!(refusal("no token\n"), "no token");
}

#[test]
fn a_search_reads_command_change_and_reason_in_any_case() -> Result<(), String> {
    let held = held()?;
    let found = |search: &str| {
        let changes = held.iter().flat_map(|server| &server.changes);
        changes.filter(|change| is_found(change, search)).count()
    };
    let counts = ["", " ROLE:", "mod", "spring", "undo", "parts"].map(found);
    assert_eq!(counts, [2, 1, 1, 1, 1, 0]);
    Ok(())
}

#[test]
fn a_server_keeps_the_name_a_bare_reading_leaves_out() -> Result<(), String> {
    let mut before = held()?;
    assert_eq!(before.first().map(label).as_deref(), Some("7"));
    for server in &mut before {
        server.guild_name = Some("Clan".to_owned());
    }
    let after = named(held()?, &before);
    assert_eq!(after, before);
    assert_eq!(after.first().map(label).as_deref(), Some("Clan (7)"));
    Ok(())
}

#[test]
fn an_empty_kind_of_kept_ids_is_left_out() -> Result<(), String> {
    let held = held()?;
    let kinds: Vec<_> = held.iter().flat_map(kept).collect();
    let rows = [("count", "3"), ("staff", "42")].map(|(name, id)| (name.to_owned(), id.to_owned()));
    assert_eq!(kinds, [("roles".to_owned(), rows.to_vec())]);
    Ok(())
}
