use bootstrap::Scratch;
use serde_json::{Value, json};

use crate::tests::mutation_answer::told;
use crate::tests::request_planted::{Answer, Failure};

const GUILD: &str = "100000000000000001";
const ID: &str = "100000000000000101";
const PLACE: &str = "100000000000000201";
const TEXT: &str = r#"{"id":"100000000000000201","type":0,"guild_id":"100000000000000001"}"#;
const NEWS: &str = r#"{"id":"100000000000000201","type":5,"guild_id":"100000000000000001"}"#;
const FORUM: &str = r#"{"id":"100000000000000201","type":15,"guild_id":"100000000000000001"}"#;
const CHANNELS: &str = r#"[{"id":"100000000000000201","type":15}]"#;
const THREAD: &str = r#"{"id":"100000000000000101","type":11,"guild_id":"100000000000000001","parent_id":"100000000000000201","name":"x","flags":16,"thread_metadata":{"archived":true,"auto_archive_duration":1440,"locked":true}}"#;
const OPEN: &str = r#"{"id":"100000000000000101","type":11,"guild_id":"100000000000000001","parent_id":"100000000000000201","name":"x","flags":18,"thread_metadata":{"archived":false,"auto_archive_duration":1440,"locked":false}}"#;
const ACTIVE: &str = r#"{"threads":[{"id":"100000000000000101","type":11,"parent_id":"100000000000000201","name":"x","flags":18,"thread_metadata":{"archived":false,"auto_archive_duration":1440}}],"members":[]}"#;
const LOG: &str =
    r#"{"audit_log_entries":[{"target_id":"100000000000000101","reason":"csd 1.0"}]}"#;

fn given(words: &[&str], answers: Vec<Answer>) -> Result<(Value, Vec<String>), Failure> {
    let scratch = Scratch::made("discord-kind-given")?;
    let (answer, heard) = told(&scratch, 1, words, answers)?;
    Ok((answer.map_err(|refusal| refusal.message)?, heard))
}

fn refused(words: &[&str], answers: Vec<Answer>, part: &str) -> Result<(), Failure> {
    let scratch = Scratch::made("discord-kind-refused")?;
    let (answer, _) = told(&scratch, 1, words, answers)?;
    let refusal = answer.err().ok_or("the command was taken")?;
    assert!(refusal.message.contains(part), "{}", refusal.message);
    Ok(())
}

fn creation<'held>(kind: &'held str, tail: &[&'held str]) -> Vec<&'held str> {
    let head = ["thread:create", "--type", kind, "--parent", PLACE];
    [&head[..], &["--name", "x", "--apply"], tail].concat()
}

fn edit<'held>(tail: &[&'held str]) -> Vec<&'held str> {
    [&["thread:edit", "--id", ID, "--apply"][..], tail].concat()
}

fn fields(answer: &Value, part: usize, step: &str) -> Value {
    answer["plan"]["parts"][part]["mutation"][step]["fields"].clone()
}

#[test]
fn a_post_carries_its_message_and_notifies_nobody() -> Result<(), Failure> {
    let words = creation("post", &["--message", "hello @everyone"]);
    let answers = vec![(200, FORUM, &[][..]), (201, OPEN, &[])];
    let (answer, heard) = given(&words, answers)?;
    let message = json!({"content": "hello @everyone", "allowed_mentions": {"parse": []}});
    let made = json!({"parent_id": PLACE, "name": "x", "message": message});
    assert_eq!(fields(&answer, 0, "step"), made);
    let path = format!("/channels/{PLACE}");
    assert_eq!(
        heard,
        [format!("GET {path}"), format!("POST {path}/threads")]
    );
    Ok(())
}

#[test]
fn the_parent_decides_which_threads_it_takes() -> Result<(), Failure> {
    let private = creation("private-thread", &[]);
    refused(&private, vec![(200, NEWS, &[])], "stands under text alone")?;
    let post = creation("post", &["--message", "hello"]);
    refused(&post, vec![(200, TEXT, &[])], "forum or media")?;
    refused(&creation("post", &[]), Vec::new(), "message")?;
    let public = creation("public-thread", &["--message", "hello"]);
    refused(&public, Vec::new(), "no field message")
}

#[test]
fn an_unsure_thread_is_found_by_its_mark_in_the_audit_log() -> Result<(), Failure> {
    let answers = vec![(200, TEXT, &[][..]), (502, "", &[]), (200, LOG, &[])];
    let (answer, heard) = given(&creation("public-thread", &[]), answers)?;
    assert_eq!(answer["result"]["id"], json!(ID));
    assert_eq!(
        heard[2],
        format!("GET /guilds/{GUILD}/audit-logs?limit=100")
    );
    Ok(())
}

#[test]
fn a_closed_thread_is_opened_for_an_edit_and_closed_again() -> Result<(), Failure> {
    let answers = vec![
        (200, THREAD, &[][..]),
        (200, TEXT, &[]),
        (200, "{}", &[]),
        (200, "{}", &[]),
    ];
    let (answer, heard) = given(&edit(&["--locked", "false"]), answers)?;
    let opened = json!({"locked": false, "archived": false});
    assert_eq!(fields(&answer, 0, "step"), opened);
    assert_eq!(fields(&answer, 1, "step"), json!({"archived": true}));
    let former = json!({"locked": true, "archived": true});
    assert_eq!(fields(&answer, 0, "inverse"), former);
    assert_eq!(fields(&answer, 1, "inverse"), json!({"archived": false}));
    assert_eq!(heard[2], heard[3]);
    let answers = vec![(200, THREAD, &[][..]), (200, TEXT, &[]), (200, "{}", &[])];
    let (answer, heard) = given(&edit(&["--archived", "false"]), answers)?;
    assert_eq!(fields(&answer, 0, "step"), json!({"archived": false}));
    assert_eq!(heard.len(), 3);
    Ok(())
}

#[test]
fn a_pin_keeps_the_other_marks_of_a_post() -> Result<(), Failure> {
    let words = edit(&["--pinned", "--archived", "false"]);
    let answers = vec![(200, THREAD, &[][..]), (200, FORUM, &[]), (200, "{}", &[])];
    let (answer, _) = given(&words, answers)?;
    let pinned = json!({"flags": 18, "archived": false});
    assert_eq!(fields(&answer, 0, "step"), pinned);
    let answers = vec![(200, OPEN, &[][..]), (200, FORUM, &[])];
    let (answer, _) = given(&edit(&["--pinned"]), answers)?;
    assert_eq!(answer["changed"], json!(false));
    let answers = vec![(200, OPEN, &[][..]), (200, TEXT, &[])];
    refused(&edit(&["--pinned"]), answers, "no field pinned")
}

#[test]
fn the_open_threads_are_listed_with_their_kind() -> Result<(), Failure> {
    let answers = vec![(200, ACTIVE, &[][..]), (200, CHANNELS, &[])];
    let (answer, _) = given(&["thread:list"], answers)?;
    assert_eq!(answer[0]["kind"], json!("post"));
    assert_eq!(answer[0]["pinned"], json!(true));
    assert_eq!(answer[0]["autoArchive"], json!("1440"));
    Ok(())
}
