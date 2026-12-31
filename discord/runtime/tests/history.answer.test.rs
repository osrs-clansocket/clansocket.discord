use std::fs;

use bootstrap::Scratch;
use serde_json::json;

use crate::tests::mutation_answer::{REFUSED, ROLE, told};
use crate::tests::request_planted::Failure;

const FORMER: &str = "mutations.100000000000000001.jsonl";
const KEPT: &str = ".csd-refs.100000000000000001.json";
const HALL: &str =
    r#"{"id":"100000000000000201","type":0,"name":"new","guild_id":"100000000000000001"}"#;
const LOBBY: &str =
    r#"{"id":"100000000000000202","type":0,"name":"lobby","guild_id":"100000000000000001"}"#;
const MEMBER: &str = r#"{"user":{"id":"100000000000000901"},"roles":[]}"#;
const LINES: [&str; 4] = [
    r#"{"ts":"2026-10-12T23:54:59.000Z","verb":"channel:edit","plan":{},"inverse":{"verb":"channel:edit","args":{"id":"100000000000000201","name":"old"}}}"#,
    r#"{"ts":"2026-10-12T23:55:00.000Z","verb":"channel:edit","plan":{},"inverse":{"verb":"channel:edit","args":{"id":"100000000000000202","name":"lobby"}}}"#,
    r#"{"ts":"2026-10-12T23:55:01.000Z","verb":"message:delete","plan":{},"inverse":null}"#,
    r#"{"ts":"2026-10-12T23:55:02.000Z","verb":"apply","plan":{},"inverse":null}"#,
];
const FIRST_MS: u64 = 1_791_849_299_000;

#[test]
fn a_former_change_is_undone_once() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-former-undo")?;
    fs::write(
        scratch.root().join(FORMER),
        format!("{}\n", LINES.join("\n")),
    )?;
    let calls = |last: Option<&'static str>| {
        let mut answers = vec![(200, LOBBY, &[][..]), (200, HALL, &[])];
        answers.extend(last.map(|last| (200, last, &[][..])));
        answers
    };
    let (answer, _) = told(&scratch, 1, &["undo"], calls(None))?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["plan"]["undoes"], json!(FIRST_MS));
    assert_eq!(answer["plan"]["passed"].as_array().map(Vec::len), Some(3));
    let entry = FIRST_MS.to_string();
    let words = ["undo", "--entry", &entry, "--apply"];
    let (answer, heard) = told(&scratch, 2, &words, calls(Some(HALL)))?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(heard[2], "PATCH /channels/100000000000000201");
    assert_eq!(
        answer["plan"]["parts"][0]["mutation"]["step"]["fields"],
        json!({"name": "old"})
    );
    let (answer, _) = told(&scratch, 3, &["undo"], vec![(200, LOBBY, &[])])?;
    assert!(answer.is_err_and(|refusal| refusal.message.contains("nothing to undo")));
    Ok(())
}

#[test]
fn a_former_change_whose_undo_failed_whole_is_offered_again_until_it_is_given_up()
-> Result<(), Failure> {
    let scratch = Scratch::made("discord-former-failed")?;
    fs::write(
        scratch.root().join(FORMER),
        format!("{}\n", LINES[..2].join("\n")),
    )?;
    let entry = FIRST_MS.to_string();
    let words = ["undo", "--entry", &entry, "--apply"];
    let answers = vec![(200, LOBBY, &[][..]), (200, HALL, &[]), (403, REFUSED, &[])];
    let (answer, _) = told(&scratch, 1, &words, answers)?;
    assert!(answer.is_err(), "{answer:?}");
    let answers = vec![(200, LOBBY, &[][..]), (200, HALL, &[])];
    let (answer, _) = told(&scratch, 2, &["undo"], answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["plan"]["undoes"], json!(FIRST_MS));
    let words = ["abandon", "--entry", &entry, "--apply"];
    let (answer, heard) = told(&scratch, 3, &words, Vec::new())?;
    assert!(answer.is_ok(), "{answer:?}");
    assert_eq!(heard.len(), 0);
    let (answer, _) = told(&scratch, 4, &["undo"], vec![(200, LOBBY, &[])])?;
    assert!(answer.is_err_and(|refusal| refusal.message.contains("nothing to undo")));
    Ok(())
}

#[test]
fn only_a_tried_undo_that_stands_next_is_given_up() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-abandon")?;
    let refused = |at_ms: u64, entry: &str, reason: &str| -> Result<(), Failure> {
        let words = ["abandon", "--entry", entry, "--apply"];
        let (answer, heard) = told(&scratch, at_ms, &words, Vec::new())?;
        assert_eq!(heard.len(), 0);
        let refusal = answer.err().ok_or("the undo was given up")?;
        assert!(refusal.message.contains(reason), "{}", refusal.message);
        Ok(())
    };
    refused(1, "1", "no change holds back")?;
    for at_ms in [1, 2] {
        let words = ["role:create", "--name", "Mod", "--apply"];
        let (answer, _) = told(&scratch, at_ms, &words, vec![(200, ROLE, &[])])?;
        assert!(answer.is_ok(), "{answer:?}");
    }
    refused(3, "2", "was not tried")?;
    refused(3, "1", "Its --entry is 2")?;
    let words = ["undo", "--entry", "2", "--apply"];
    let (answer, _) = told(&scratch, 4, &words, vec![(403, REFUSED, &[])])?;
    assert!(answer.is_err(), "{answer:?}");
    let (answer, _) = told(&scratch, 5, &["abandon", "--entry", "2"], Vec::new())?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["dryRun"], json!(true));
    let words = ["abandon", "--entry", "2", "--apply"];
    let (answer, _) = told(&scratch, 6, &words, Vec::new())?;
    assert!(answer.is_ok(), "{answer:?}");
    let (answer, _) = told(&scratch, 7, &["undo"], Vec::new())?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["plan"]["undoes"], json!(1));
    Ok(())
}

#[test]
fn a_former_change_that_cannot_be_read_is_named() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-former-refused")?;
    let line = r#"{"ts":"2026-10-12T23:54:59.000Z","verb":"x:edit","inverse":{"verb":"x:edit","args":{}}}"#;
    fs::write(scratch.root().join(FORMER), format!("{line}\n"))?;
    let (answer, _) = told(&scratch, 1, &["undo"], Vec::new())?;
    let refusal = answer.err().ok_or("an unknown command was taken")?;
    let says = "the former x:edit of 2026-10-12T23:54:59.000Z: x:edit: no command";
    assert!(refusal.message.starts_with(says), "{}", refusal.message);
    fs::write(scratch.root().join(FORMER), "{\n{}\n")?;
    let (answer, _) = told(&scratch, 1, &["undo"], Vec::new())?;
    assert!(answer.is_err_and(|refusal| refusal.message.contains("the former journal")));
    Ok(())
}

#[test]
fn a_ticket_takes_the_kept_channel() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-kept-channel")?;
    let words = [
        "ticket:open",
        "--user",
        "100000000000000901",
        "--topic",
        "x",
    ];
    let (answer, _) = told(&scratch, 1, &words, Vec::new())?;
    assert!(answer.is_err_and(|refusal| refusal.message.contains("--channel")));
    let kept = json!({"channels": {"tickets": "100000000000000201"}});
    fs::write(scratch.root().join(KEPT), kept.to_string())?;
    let answers = vec![(200, HALL, &[][..]), (200, MEMBER, &[])];
    let (answer, heard) = told(&scratch, 1, &words, answers)?;
    assert!(answer.is_ok(), "{answer:?}");
    assert_eq!(heard[0], "GET /channels/100000000000000201");
    Ok(())
}
