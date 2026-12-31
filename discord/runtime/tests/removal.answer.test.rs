use bootstrap::Scratch;
use serde_json::{Value, json};

use crate::converters::identity::made_id;
use crate::tests::mutation_answer::told;
use crate::tests::request_planted::Failure;

const PLACE: &str = "100000000000000201";
const AT_MS: u64 = 1_800_000_000_000;
const HOUSE: &str = r#"{"id":"100000000000000201","type":0,"guild_id":"100000000000000001"}"#;
const ELSEWHERE: &str = r#"{"id":"100000000000000201","type":0,"guild_id":"100000000000000009"}"#;

fn page(ages: std::ops::Range<u64>) -> &'static str {
    let rows: Vec<Value> = ages
        .map(|age| json!({"id": made_id(AT_MS - 1 - age, 0), "author": {"id": "1"}}))
        .collect();
    Box::leak(json!(rows).to_string().into_boxed_str())
}

fn id(age: u64) -> String {
    made_id(AT_MS - 1 - age, 0)
}

#[test]
fn a_purge_goes_out_as_its_preview_named_it() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-purge-bounds")?;
    let words = ["message:purge", "--channel", PLACE, "--count", "3"];
    let answers = vec![(200, HOUSE, &[][..]), (200, page(0..3), &[])];
    let (answer, _) = told(&scratch, AT_MS, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["plan"]["oldest"], json!(id(2)));
    assert_eq!(answer["plan"]["newest"], json!(id(0)));
    let (oldest, newest) = (id(2), id(0));
    let words = [
        "message:purge",
        "--channel",
        PLACE,
        "--oldest",
        &oldest,
        "--newest",
        &newest,
        "--apply",
    ];
    let answers = vec![
        (200, HOUSE, &[][..]),
        (200, page(0..5), &[]),
        (204, "", &[]),
    ];
    let (answer, heard) = told(&scratch, AT_MS, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    let sent = &answer["plan"]["parts"][0]["mutation"]["step"]["fields"]["messages"];
    assert_eq!(*sent, json!([id(0), id(1), id(2)]));
    let before = newest.parse::<u64>()? + 1;
    assert!(heard[1].contains(&format!("before={before}")), "{heard:?}");
    assert_eq!(
        heard[2],
        format!("POST /channels/{PLACE}/messages/bulk-delete")
    );
    Ok(())
}

#[test]
fn a_long_channel_is_read_page_by_page() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-purge-pages")?;
    let words = ["message:purge", "--channel", PLACE, "--count", "150"];
    let answers = vec![
        (200, HOUSE, &[][..]),
        (200, page(0..100), &[]),
        (200, page(100..150), &[]),
    ];
    let (answer, heard) = told(&scratch, AT_MS, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["plan"]["parts"].as_array().map(Vec::len), Some(2));
    assert!(heard[1].contains("limit=100"), "{heard:?}");
    assert!(heard[2].contains("limit=50"), "{heard:?}");
    assert!(
        heard[2].contains(&format!("before={}", id(99))),
        "{heard:?}"
    );
    Ok(())
}

#[test]
fn an_empty_channel_and_a_foreign_one_change_nothing() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-purge-nothing")?;
    let words = ["message:purge", "--channel", PLACE, "--apply"];
    let answers = vec![(200, HOUSE, &[][..]), (200, "[]", &[])];
    let (answer, _) = told(&scratch, AT_MS, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["changed"], json!(false));
    let (answer, _) = told(&scratch, AT_MS, &words, vec![(200, ELSEWHERE, &[])])?;
    assert!(answer.is_err_and(|refusal| refusal.message.contains("another server")));
    Ok(())
}
