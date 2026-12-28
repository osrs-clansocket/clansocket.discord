use bootstrap::Scratch;
use serde_json::json;

use crate::tests::mutation_answer::told;
use crate::tests::request_planted::Failure;

const USER: &str = "100000000000000901";
const PLACE: &str = "100000000000000201";
const THREAD: &str = "100000000000000701";
const HOUSE: &str = r#"{"id":"100000000000000201","type":0,"guild_id":"100000000000000001"}"#;
const VOICE: &str = r#"{"id":"100000000000000201","type":2,"guild_id":"100000000000000001"}"#;
const MEMBER: &str = r#"{"user":{"id":"100000000000000901"},"roles":[]}"#;
const MADE: &str = r#"{"id":"100000000000000701","type":12,"name":"ticket-raids","parent_id":"100000000000000201","guild_id":"100000000000000001","thread_metadata":{"archived":false,"locked":false,"auto_archive_duration":4320}}"#;
const CHANNELS: &str =
    r#"[{"id":"100000000000000201","type":0},{"id":"100000000000000202","type":0}]"#;
const ACTIVE: &str = r#"{"threads":[{"id":"100000000000000701","type":11,"parent_id":"100000000000000201"},{"id":"100000000000000703","type":11,"parent_id":"100000000000000202"}]}"#;
const CLOSED: &str = r#"{"threads":[{"id":"100000000000000702","type":11,"parent_id":"100000000000000201","thread_metadata":{"archived":true}}],"has_more":true}"#;
const DENIED: &str = r#"{"code":50001,"message":"Missing Access"}"#;
const SAID: &str = r#"{"id":"100000000000000601","content":"x"}"#;

fn opening<'held>() -> [&'held str; 8] {
    [
        "ticket:open",
        "--user",
        USER,
        "--topic",
        "Raids",
        "--channel",
        PLACE,
        "--apply",
    ]
}

#[test]
fn a_ticket_opens_in_three_calls_and_its_undo_closes_it() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-ticket-open")?;
    let answers = vec![
        (200, HOUSE, &[][..]),
        (200, MEMBER, &[]),
        (201, MADE, &[]),
        (204, "", &[]),
        (200, SAID, &[]),
    ];
    let (answer, heard) = told(&scratch, 1, &opening(), answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["result"]["open"], json!([]));
    let calls = [
        format!("POST /channels/{PLACE}/threads"),
        format!("PUT /channels/{THREAD}/thread-members/{USER}"),
        format!("POST /channels/{THREAD}/messages"),
    ];
    assert_eq!(heard[2..], calls);
    let words = ["undo", "--entry", "1", "--apply"];
    let (answer, heard) = told(&scratch, 2, &words, vec![(200, MADE, &[])])?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(heard, [format!("PATCH /channels/{THREAD}")]);
    assert_eq!(
        answer["plan"]["parts"][0]["mutation"]["step"]["fields"],
        json!({"archived": true, "locked": true})
    );
    Ok(())
}

#[test]
fn closed_threads_are_listed_with_what_was_not_read() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-thread-closed")?;
    let words = [
        "thread:list",
        "--archived",
        "--limit",
        "2",
        "--parent",
        PLACE,
    ];
    let answers = vec![
        (200, ACTIVE, &[][..]),
        (200, CHANNELS, &[]),
        (200, CLOSED, &[]),
        (403, DENIED, &[]),
    ];
    let (answer, heard) = told(&scratch, 1, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    let path = format!("/channels/{PLACE}/threads/archived");
    assert_eq!(heard[2], format!("GET {path}/public?limit=2"));
    assert_eq!(heard[3], format!("GET {path}/private?limit=2"));
    let ids: Vec<&serde_json::Value> = answer["rows"]
        .as_array()
        .ok_or("no rows")?
        .iter()
        .map(|row| &row["id"])
        .collect();
    assert_eq!(ids, ["100000000000000701", "100000000000000702"]);
    assert_eq!(answer["more"], json!([{"parent": PLACE, "type": "public"}]));
    assert_eq!(answer["unread"][0]["type"], json!("private"));
    let reason = answer["unread"][0]["reason"].as_str();
    assert!(reason.is_some_and(|reason| reason.contains("Missing Access")));
    Ok(())
}

#[test]
fn an_unknown_parent_has_no_list() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-thread-parent")?;
    let words = ["thread:list", "--parent", THREAD];
    let answers = vec![(200, ACTIVE, &[][..]), (200, CHANNELS, &[])];
    let (answer, _) = told(&scratch, 1, &words, answers)?;
    assert!(answer.is_err_and(|refusal| refusal.message.contains("no channel has the id")));
    Ok(())
}

#[test]
fn a_text_channel_becomes_an_announcement_channel_and_back() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-channel-type")?;
    let words = [
        "channel:edit",
        "--id",
        PLACE,
        "--type",
        "announcement",
        "--apply",
    ];
    let answers = vec![(200, HOUSE, &[][..]), (200, HOUSE, &[])];
    let (answer, _) = told(&scratch, 1, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    let shown = &answer["plan"]["parts"][0]["mutation"];
    assert_eq!(shown["step"]["fields"], json!({"type": 5}));
    assert_eq!(shown["inverse"]["fields"], json!({"type": 0}));
    let (answer, _) = told(&scratch, 2, &words, vec![(200, VOICE, &[])])?;
    assert!(answer.is_err(), "{answer:?}");
    Ok(())
}

#[test]
fn a_ticket_stands_in_a_text_channel_alone() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-ticket-place")?;
    let (answer, _) = told(&scratch, 1, &opening(), vec![(200, VOICE, &[])])?;
    let refusal = answer.err().ok_or("a voice channel was taken")?;
    assert!(
        refusal.message.contains("stands under"),
        "{}",
        refusal.message
    );
    Ok(())
}

#[test]
fn a_ticket_closes_after_its_last_word() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-ticket-close")?;
    let words = [
        "ticket:close",
        "--id",
        THREAD,
        "--message",
        "Resolved",
        "--apply",
    ];
    let answers = vec![
        (200, MADE, &[][..]),
        (200, HOUSE, &[]),
        (200, SAID, &[]),
        (200, MADE, &[]),
        (200, MADE, &[]),
    ];
    let (answer, heard) = told(&scratch, 1, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["result"]["open"], json!([]));
    let calls = [
        format!("POST /channels/{THREAD}/messages"),
        format!("PATCH /channels/{THREAD}"),
        format!("PATCH /channels/{THREAD}"),
    ];
    assert_eq!(heard[2..], calls);
    Ok(())
}
