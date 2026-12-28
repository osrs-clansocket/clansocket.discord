use std::fs;

use bootstrap::Scratch;
use serde_json::{Value, json};

use crate::tests::mutation_answer::told;
use crate::tests::request_planted::{Answer, Failure};

const REFS: &str = ".csd-refs.100000000000000001.json";
const ROLES: &str =
    r#"[{"id":"100000000000000001","name":"@everyone","position":0,"managed":false}]"#;
const HALL: &str = r#"[{"id":"100000000000000010","type":4,"name":"hall"},{"id":"100000000000000020","type":0,"name":"talk","parent_id":"100000000000000010"}]"#;
const MADE: &str = r#"{"id":"100000000000000040"}"#;
const DENIED: &str = r#"{"code":50013,"message":"Missing Permissions"}"#;

fn state() -> Vec<Answer> {
    vec![
        (200, ROLES, &[][..]),
        (200, HALL, &[]),
        (200, HALL, &[]),
        (200, "[]", &[]),
    ]
}

fn filed(scratch: &Scratch, file: &Value) -> Result<String, Failure> {
    let path = scratch.root().join("server.json");
    fs::write(&path, file.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

fn refs(scratch: &Scratch) -> Result<Value, Failure> {
    let text = fs::read_to_string(scratch.root().join(REFS))?;
    Ok(serde_json::from_str(&text)?)
}

#[test]
fn an_applied_file_keeps_the_ids_it_matched_and_made() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-apply")?;
    let hall =
        json!({"ref": "hall", "name": "hall", "channels": [{"ref": "talk", "name": "talk"}]});
    let file = json!({"roles": [{"ref": "staff", "name": "Staff"}], "categories": [hall]});
    let path = filed(&scratch, &file)?;
    let words = ["apply", "--config", &path];
    let (answer, heard) = told(&scratch, 1, &words, state())?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["plan"]["parts"].as_array().map(Vec::len), Some(1));
    assert!(heard.iter().all(|call| call.starts_with("GET")));
    assert!(!scratch.root().join(REFS).exists());
    let words = ["apply", "--config", &path, "--apply"];
    let mut answers = state();
    answers.push((403, DENIED, &[]));
    let (answer, _) = told(&scratch, 2, &words, answers)?;
    assert!(answer.is_err());
    let held = refs(&scratch)?;
    assert_eq!(held["channels"], json!({"talk": "100000000000000020"}));
    let words = ["resume", "--entry", "2", "--apply"];
    let (answer, _) = told(&scratch, 3, &words, vec![(200, MADE, &[])])?;
    assert!(answer.is_ok(), "{answer:?}");
    assert_eq!(
        refs(&scratch)?["roles"]["staff"],
        json!("100000000000000040")
    );
    Ok(())
}

#[test]
fn a_deletion_goes_with_the_ids_of_its_preview_alone() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-swap")?;
    let path = filed(
        &scratch,
        &json!({"mode": "preset", "policy": {"orphanCategories": "keep"}}),
    )?;
    let words = ["preset:swap", "--config", &path];
    let (answer, heard) = told(&scratch, 1, &words, Vec::new())?;
    assert!(answer.is_err_and(|refusal| refusal.message.contains("--allowDestructive")));
    assert_eq!(heard.len(), 0);
    let words = [
        "preset:swap",
        "--config",
        &path,
        "--allowDestructive",
        "--apply",
    ];
    let looked = || {
        let mut answers = state();
        answers.extend([(200, "[]", &[][..]), (200, r#"{"threads":[]}"#, &[])]);
        answers.extend([(200, r#"{"threads":[]}"#, &[][..]); 2]);
        answers
    };
    let (answer, heard) = told(&scratch, 1, &words, looked())?;
    let refusal = answer.err().ok_or("an unnamed channel went")?;
    assert!(
        refusal.message.contains("100000000000000020"),
        "{}",
        refusal.message
    );
    assert!(heard.iter().all(|call| call.starts_with("GET")));
    let words = [&words[..], &["--deletes", "100000000000000020"]].concat();
    let mut answers = looked();
    answers.push((200, "{}", &[]));
    let (answer, heard) = told(&scratch, 2, &words, answers)?;
    assert!(answer.is_ok(), "{answer:?}");
    let last = heard.last().map(String::as_str);
    assert_eq!(last, Some("DELETE /channels/100000000000000020"));
    Ok(())
}

#[test]
fn a_message_that_stands_in_the_channel_is_sent_once() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-said-once")?;
    let hall =
        json!({"ref": "hall", "name": "hall", "channels": [{"ref": "talk", "name": "talk"}]});
    let message = json!({"channel": "talk", "content": "hello", "idempotencyKey": "a"});
    let path = filed(
        &scratch,
        &json!({"categories": [hall], "messages": [message]}),
    )?;
    let words = ["apply", "--config", &path, "--apply"];
    let mut answers = state();
    answers.extend([
        (200, r#"{"id":"5"}"#, &[][..]),
        (
            200,
            r#"[{"id":"7","author":{"id":"6"},"content":"hello"}]"#,
            &[],
        ),
        (200, MADE, &[]),
    ]);
    let (answer, heard) = told(&scratch, 1, &words, answers)?;
    assert!(answer.is_ok(), "{answer:?}");
    assert!(heard.last().is_some_and(|call| call.starts_with("POST")));
    let mut answers = state();
    answers.push((200, MADE, &[]));
    let (answer, heard) = told(&scratch, 2, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["changed"], json!(false));
    let last = heard.last().map(String::as_str);
    let message = "GET /channels/100000000000000020/messages/100000000000000040";
    assert_eq!(last, Some(message));
    Ok(())
}

#[test]
fn a_checked_file_asks_the_service_nothing() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-only-checked")?;
    let path = filed(&scratch, &json!({"roles": []}))?;
    let words = ["apply", "--config", &path, "--validateOnly"];
    let (answer, _) = told(&scratch, 1, &words, Vec::new())?;
    assert_eq!(answer, Ok(json!({"valid": true, "configPath": path})));
    let path = filed(&scratch, &json!({"rolls": []}))?;
    let words = ["apply", "--config", &path];
    let (answer, _) = told(&scratch, 1, &words, Vec::new())?;
    assert!(answer.is_err_and(|refusal| refusal.message.contains("rolls is no key")));
    Ok(())
}
