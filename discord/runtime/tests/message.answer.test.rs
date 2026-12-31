use std::fs;

use bootstrap::Scratch;
use serde_json::{Value, json};

use crate::adapters::request::Client;
use crate::tests::mutation_answer::told;
use crate::tests::request_planted::{Failure, TOKEN, planted};
use crate::types::request::{Method, Reply, Request, Upload};

const PLACE: &str = "100000000000000201";
const ID: &str = "100000000000000601";
const AT_MS: u64 = 1_800_000_000_000;
const NONCE: &str = "1593540240998400000";
const NEW: &str = "1593540245192704000";
const HOUSE: &str = r#"{"id":"100000000000000201","type":0,"guild_id":"100000000000000001"}"#;
const ELSEWHERE: &str = r#"{"id":"100000000000000201","type":0,"guild_id":"100000000000000009"}"#;
const HELD: &str = r#"{"id":"100000000000000601","channel_id":"100000000000000201","content":"old","embeds":[],"components":[],"pinned":true,"timestamp":"2026-12-02T10:00:00.000Z","author":{"id":"100000000000000901","username":"owner"}}"#;
const LAST: &str = r#"[{"id":"1593540245192704002","content":"hi"},{"id":"1593540245192704000","content":"hi","nonce":"1593540240998400000"},{"id":"1593540245192704001","content":"another"},{"id":"100000000000000601","content":"hi"}]"#;

fn path(more: &str) -> String {
    format!("/channels/{PLACE}/messages{more}")
}

#[test]
fn a_message_notifies_nobody_and_is_sent_once() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-message-sent")?;
    let words = [
        "message:create",
        "--channel",
        PLACE,
        "--content",
        "hi",
        "--apply",
    ];
    let answers = vec![(200, HOUSE, &[][..]), (502, "", &[]), (200, LAST, &[])];
    let (answer, heard) = told(&scratch, AT_MS, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["result"]["id"], json!(NEW));
    assert_eq!(
        answer["plan"]["parts"][0]["mutation"]["step"]["fields"],
        json!({
            "channel_id": PLACE, "content": "hi", "allowed_mentions": {"parse": []}, "nonce": NONCE, "enforce_nonce": true
        })
    );
    let calls = [
        format!("GET /channels/{PLACE}"),
        format!("POST {}", path("")),
        format!("GET {}", path("?limit=100")),
    ];
    assert_eq!(heard, calls);
    let words = ["undo", "--entry", "1800000000000", "--apply"];
    let (answer, heard) = told(&scratch, AT_MS + 1, &words, vec![(204, "", &[])])?;
    assert!(answer.is_ok(), "{answer:?}");
    assert_eq!(heard, [format!("DELETE {}", path(&format!("/{NEW}")))]);
    Ok(())
}

#[test]
fn a_message_without_a_part_or_for_another_server_is_not_sent() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-message-refused")?;
    let words = ["message:create", "--channel", PLACE, "--mentions", "users"];
    let (answer, _) = told(&scratch, 1, &words, Vec::new())?;
    let refusal = answer.err().ok_or("an empty message was taken")?;
    let says = "one of content, embed, components, attach";
    assert!(refusal.message.contains(says), "{}", refusal.message);
    let words = [
        "message:create",
        "--channel",
        PLACE,
        "--content",
        "x",
        "--apply",
    ];
    let (answer, _) = told(&scratch, 1, &words, vec![(200, ELSEWHERE, &[])])?;
    let refusal = answer.err().ok_or("another server was written to")?;
    assert!(
        refusal.message.contains("another server"),
        "{}",
        refusal.message
    );
    Ok(())
}

#[test]
fn an_edit_restores_the_parts_it_changed_alone() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-message-edited")?;
    let words = [
        "message:edit",
        "--channel",
        PLACE,
        "--id",
        ID,
        "--content",
        "new",
        "--apply",
    ];
    let answers = vec![(200, HOUSE, &[][..]), (200, HELD, &[]), (200, HELD, &[])];
    let (answer, heard) = told(&scratch, 1, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    let shown = &answer["plan"]["parts"][0]["mutation"];
    let sent = |text: &str| json!({"channel_id": PLACE, "content": text, "allowed_mentions": {"parse": []}});
    assert_eq!(shown["step"]["fields"], sent("new"));
    assert_eq!(shown["inverse"]["fields"], sent("old"));
    assert_eq!(heard[2], format!("PATCH {}", path(&format!("/{ID}"))));
    Ok(())
}

#[test]
fn a_deleted_message_shows_its_text_and_has_no_undo() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-message-deleted")?;
    let words = ["message:delete", "--channel", PLACE, "--id", ID, "--apply"];
    let answers = vec![(200, HOUSE, &[][..]), (200, HELD, &[]), (204, "", &[])];
    let (answer, _) = told(&scratch, 1, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    let shown = &answer["plan"]["parts"][0]["mutation"];
    assert_eq!(shown["inverse"], Value::Null);
    assert_eq!(shown["lost"], json!(["the message with the text \"old\""]));
    let (answer, _) = told(&scratch, 2, &["undo"], Vec::new())?;
    assert!(answer.is_err_and(|refusal| refusal.message.contains("have no inverse")));
    Ok(())
}

#[test]
fn a_list_reads_the_part_that_was_asked_for() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-message-list")?;
    let words = [
        "message:list",
        "--channel",
        PLACE,
        "--limit",
        "2",
        "--before",
        ID,
    ];
    let rows: &'static str = concat!(
        r#"[{"id":"100000000000000601","content":"old","embeds":[],"pinned":true,"timestamp":"2026-12-02T10:00:00.000Z","#,
        r#""author":{"id":"100000000000000901","username":"owner"}}]"#
    );
    let answers = vec![(200, HOUSE, &[][..]), (200, rows, &[])];
    let (answer, heard) = told(&scratch, 1, &words, answers)?;
    let expected = json!([{
        "id": ID, "kind": "message", "content": "old", "embed": [], "pinned": true, "createdAt": "2026-12-02T10:00:00.000Z",
        "editedAt": null, "author": "owner", "authorId": "100000000000000901", "attachments": null, "reactions": null
    }]);
    assert_eq!(answer, Ok(expected));
    assert!(heard[1].starts_with(&format!("GET {}", path("?"))));
    let asked = heard[1].split(['?', '&']).skip(1);
    let mut asked: Vec<&str> = asked.collect();
    asked.sort_unstable();
    assert_eq!(asked, [&format!("before={ID}"), "limit=2"]);
    Ok(())
}

#[test]
fn a_file_goes_out_with_its_message_unless_it_changed() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-message-file")?;
    let file = scratch.root().join("note.txt");
    fs::write(&file, "a note")?;
    let path = file.to_string_lossy().to_string();
    let words = ["message:create", "--channel", PLACE, "--attach", &path];
    let (answer, _) = told(&scratch, 1, &words, vec![(200, HOUSE, &[])])?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(
        answer["plan"]["parts"][0]["mutation"]["step"]["fields"]["attachments"],
        json!([{"id": 0, "filename": "note.txt", "path": path, "bytes": 6}])
    );
    let (address, heard) = planted(vec![(200, HELD, &[])])?;
    let mut client = Client::at(&address, TOKEN);
    let upload = |bytes: u64| Request {
        files: vec![Upload {
            filename: "note.txt".to_string(),
            path: path.clone(),
            bytes,
        }],
        ..Request::bare(
            Method::Post,
            "/x".to_string(),
            Some(json!({"content": "x"})),
        )
    };
    assert!(matches!(client.send(&upload(5), None), Reply::Refused(_)));
    assert!(matches!(client.send(&upload(6), None), Reply::Given(_)));
    let heard = heard.join().map_err(|_| "the planted service ended")?;
    for part in [
        "name=\"payload_json\"",
        "{\"content\":\"x\"}",
        "filename=\"note.txt\"",
        "a note",
    ] {
        assert!(heard[0].contains(part), "{part}: {heard:?}");
    }
    Ok(())
}
