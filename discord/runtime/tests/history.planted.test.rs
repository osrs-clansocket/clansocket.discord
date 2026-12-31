use std::fs;
use std::os::unix::fs::PermissionsExt;

use bootstrap::Scratch;
use serde_json::json;

use crate::tests::mutation_answer::told;
use crate::tests::request_planted::Failure;

const OWN: &str = "100000000000000001";
const OTHER: &str = "100000000000000002";
const KEPT: &str = "100000000000000003";
const LINE: &str =
    r#"{"ts":"2026-10-12T23:55:00.000Z","verb":"role:edit","plan":{},"inverse":null}"#;

#[test]
fn the_read_journal_holds_each_change_with_its_standing_and_no_webhook() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-page-read")?;
    let hidden = r#"{"ts":"2026-10-12T23:56:00.000Z","verb":"undo","reason":"see https://discord.com/api/webhooks/1/secret","plan":{"undoOf":{"ts":"2026-10-12T23:55:00.000Z"}},"result":{"token":"secret"}}"#;
    let text = format!("{LINE}\n{hidden}\n");
    fs::write(
        scratch.root().join(format!("mutations.{OTHER}.jsonl")),
        text,
    )?;
    let refs = scratch.root().join(format!(".csd-refs.{OTHER}.json"));
    fs::write(refs, r#"{"roles":{"staff":"42"}}"#)?;
    let words = ["inspector:read", "--skipLive", "--guilds", OTHER];
    let (answer, heard) = told(&scratch, 1, &words, Vec::new())?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert!(heard.is_empty(), "{heard:?}");
    assert!(!answer.to_string().contains("secret"), "{answer}");
    let held = &answer["guilds"][1];
    assert_eq!(held["guildId"], json!(OTHER));
    assert_eq!(held["ids"]["roles"]["staff"], json!("42"));
    assert_eq!(held["total"], json!(2));
    let row_of = |index: usize| {
        let row = &held["changes"][index];
        ["at", "command", "standing", "tone"].map(|key| row[key].as_str().unwrap_or_default())
    };
    assert_eq!(
        row_of(0),
        ["2026-10-12T23:56:00.000Z", "undo", "undo", "done"]
    );
    assert_eq!(
        row_of(1),
        ["2026-10-12T23:55:00.000Z", "role:edit", "undone", "undone"]
    );
    let words = [&words[..], &["--limit", "1"]].concat();
    let (answer, _) = told(&scratch, 1, &words, Vec::new())?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(
        answer["guilds"][1]["changes"].as_array().map(Vec::len),
        Some(1)
    );
    assert_eq!(answer["guilds"][1]["total"], json!(2));
    Ok(())
}

#[test]
fn a_saved_page_is_closed_and_holds_every_server_with_a_journal() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-page-saved")?;
    let file = |name: String, text: &str| fs::write(scratch.root().join(name), text);
    file(format!("mutations.{OTHER}.jsonl"), &format!("{LINE}\n"))?;
    file(
        format!(".csd-refs.{KEPT}.json"),
        r#"{"roles":{"staff":"42"}}"#,
    )?;
    file("mutations.example.jsonl".to_string(), "none")?;
    let path = scratch.root().join("page.html");
    let name = path.to_string_lossy().to_string();
    let words = ["inspector:snapshot", "--out", &name];
    let denied = r#"{"code":50001,"message":"Missing Access"}"#;
    let answers = vec![
        (200, r#"{"id":"1","name":"Clan"}"#, &[][..]),
        (403, denied, &[]),
        (403, denied, &[]),
    ];
    let (answer, heard) = told(&scratch, 1, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(heard[0], format!("GET /guilds/{OWN}"));
    let guilds = json!([
        {"guildId": OWN, "guildName": "Clan", "shown": 0, "total": 0},
        {"guildId": OTHER, "guildName": null, "shown": 1, "total": 1},
        {"guildId": KEPT, "guildName": null, "shown": 0, "total": 0},
    ]);
    assert_eq!(answer["guilds"], guilds);
    assert_eq!(fs::metadata(&path)?.permissions().mode() & 0o777, 0o600);
    let page = fs::read_to_string(&path)?;
    assert!(page.contains("<strong>role:edit</strong>"));
    assert!(page.contains("<dt>staff</dt><dd>42</dd>"));
    let words = [&words[..], &["--skipLive", "--guilds", OTHER]].concat();
    let (answer, _) = told(&scratch, 1, &words, Vec::new())?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["guilds"].as_array().map(Vec::len), Some(2));
    assert!(!scratch.root().join(OTHER).exists());
    let words = [&words[..3], &["--skipLive", "--guilds", "../x"]].concat();
    let (answer, _) = told(&scratch, 1, &words, Vec::new())?;
    assert!(answer.is_err_and(|refusal| refusal.message.contains("ids of digits")));
    Ok(())
}
