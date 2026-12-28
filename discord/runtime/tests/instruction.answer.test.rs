use std::fs;
use std::os::unix::fs::PermissionsExt;

use bootstrap::Scratch;
use serde_json::{Value, json};

use crate::tests::mutation_answer::told;
use crate::tests::request_planted::{Answer, Failure};

const GUILD: &str = "100000000000000001";
const ID: &str = "100000000000000101";
const PLACE: &str = "100000000000000201";
const ROLE: &str = r#"{"id":"100000000000000101","name":"Mod","managed":false}"#;
const CATEGORY: &str =
    r#"{"id":"100000000000000101","type":4,"name":"x","guild_id":"100000000000000001"}"#;
const PLACES: &str = r#"[{"id":"100000000000000101","type":4,"name":"x"},{"id":"100000000000000201","type":0,"name":"talk","parent_id":"100000000000000101"}]"#;
const HOOK: &str = r#"{"id":"100000000000000101","type":1,"name":"x"}"#;
const ADDRESS: &str = "https://planted/hook";
const ADDRESSED: &str =
    r#"{"id":"100000000000000101","type":1,"name":"y","url":"https://planted/hook"}"#;
const HOUSE: &str = r#"{"id":"100000000000000201","type":0,"guild_id":"100000000000000001"}"#;
const PINNED: &str = r#"{"id":"100000000000000101","pinned":true}"#;
const LOOSE: &str = r#"{"id":"100000000000000101","pinned":false}"#;
const GUIDE: &str = r#"{"guild_id":"100000000000000001","enabled":true,"mode":1,"default_channel_ids":[],"prompts":[{"id":"100000000000000804","type":0,"title":"Why?","single_select":true,"required":false,"in_onboarding":true,"options":[]}]}"#;
const EVERYONE: &str =
    r#"[{"id":"100000000000000001","name":"@everyone","position":0,"managed":false}]"#;
const SERVER: &str = r#"{"id":"100000000000000001","name":"planted"}"#;

fn given(
    scratch: &Scratch,
    words: &[&str],
    answers: Vec<Answer>,
) -> Result<(Value, Vec<String>), Failure> {
    let (answer, heard) = told(scratch, 1, words, answers)?;
    Ok((answer.map_err(|refusal| refusal.message)?, heard))
}

fn mutation(answer: &Value) -> &Value {
    &answer["plan"]["parts"][0]["mutation"]
}

#[test]
fn a_category_is_made_by_one_call_and_renamed_by_its_name_alone() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-command-category")?;
    let words = ["category:create", "--name", "x", "--apply"];
    let (answer, heard) = given(&scratch, &words, vec![(200, CATEGORY, &[])])?;
    assert_eq!(
        mutation(&answer)["step"]["fields"],
        json!({"name": "x", "type": 4})
    );
    assert_eq!(heard, [format!("POST /guilds/{GUILD}/channels")]);
    let words = ["category:edit", "--id", ID, "--name", "y", "--apply"];
    let answers = vec![(200, CATEGORY, &[][..]), (200, CATEGORY, &[])];
    let (answer, _) = told(&scratch, 2, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(mutation(&answer)["step"]["fields"], json!({"name": "y"}));
    assert_eq!(mutation(&answer)["inverse"]["fields"], json!({"name": "x"}));
    Ok(())
}

#[test]
fn one_answer_is_listed_by_the_kinds_of_each_noun() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-command-list")?;
    for (name, id, kind) in [
        ("category:list", ID, "category"),
        ("channel:list", PLACE, "text"),
    ] {
        let (answer, _) = given(&scratch, &[name], vec![(200, PLACES, &[])])?;
        let rows = answer.as_array().ok_or("no list")?;
        assert_eq!(rows.len(), 1, "{answer}");
        assert_eq!(
            (&rows[0]["id"], &rows[0]["kind"]),
            (&json!(id), &json!(kind))
        );
    }
    Ok(())
}

#[test]
fn an_edited_webhook_sends_its_name_alone_and_leaves_no_address() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-command-hook")?;
    let words = ["webhook:edit", "--id", ID, "--name", "y", "--apply"];
    let answers = vec![(200, HOOK, &[][..]), (200, ADDRESSED, &[])];
    let (answer, heard) = given(&scratch, &words, answers)?;
    assert_eq!(mutation(&answer)["step"]["fields"], json!({"name": "y"}));
    assert_eq!(heard[1], format!("PATCH /webhooks/{ID}"));
    for name in ["journal.jsonl", "change.1.jsonl"] {
        let held = fs::read_to_string(scratch.root().join(GUILD).join(name))?;
        assert!(!held.contains(ADDRESS), "{name}");
    }
    Ok(())
}

#[test]
fn a_role_goes_and_its_members_end_its_undo() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-command-role")?;
    let words = ["role:delete", "--id", ID];
    let read = |counts| vec![(200, ROLE, &[][..]), (200, "[]", &[]), (200, counts, &[])];
    let (answer, _) = given(&scratch, &words, read(r#"{"100000000000000101":3}"#))?;
    assert_eq!(mutation(&answer)["inverse"], Value::Null);
    let lost = mutation(&answer)["lost"].to_string();
    assert!(lost.contains("its 3 members"), "{lost}");
    let words = [&words[..], &["--apply"]].concat();
    let mut answers = read("{}");
    answers.push((204, "", &[]));
    let (_, heard) = given(&scratch, &words, answers)?;
    assert_eq!(heard[3], format!("DELETE /guilds/{GUILD}/roles/{ID}"));
    Ok(())
}

#[test]
fn a_pin_is_removed_once() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-command-pin")?;
    let words = ["message:unpin", "--channel", PLACE, "--id", ID, "--apply"];
    let answers = vec![(200, HOUSE, &[][..]), (200, PINNED, &[]), (204, "", &[])];
    let (_, heard) = given(&scratch, &words, answers)?;
    assert_eq!(
        heard[2],
        format!("DELETE /channels/{PLACE}/messages/pins/{ID}")
    );
    let answers = vec![(200, HOUSE, &[][..]), (200, LOOSE, &[])];
    let (answer, heard) = given(&scratch, &words, answers)?;
    assert_eq!(answer, json!({"dryRun": false, "changed": false}));
    assert_eq!(heard.len(), 2);
    Ok(())
}

#[test]
fn the_guided_start_is_shown_in_words() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-command-start")?;
    let (answer, _) = given(&scratch, &["onboarding:show"], vec![(200, GUIDE, &[])])?;
    assert_eq!(answer["mode"], json!("advanced"));
    assert_eq!(answer["prompts"][0]["type"], json!("multiple_choice"));
    assert_eq!(answer["prompts"][0]["title"], json!("Why?"));
    Ok(())
}

#[test]
fn a_portable_snapshot_is_closed_and_holds_no_id_of_the_server() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-command-snapshot")?;
    let path = scratch.root().join("server.json");
    let out = path.to_string_lossy().to_string();
    let words = ["state:snapshot", "--out", &out, "--portable"];
    let answers = vec![
        (200, EVERYONE, &[][..]),
        (200, PLACES, &[]),
        (200, PLACES, &[]),
        (200, "[]", &[]),
        (200, SERVER, &[]),
        (200, GUIDE, &[]),
    ];
    let (answer, _) = given(&scratch, &words, answers)?;
    assert_eq!(answer["mode"], json!("preset"));
    assert_eq!(answer["counts"]["categories"], json!(1));
    let rights = fs::metadata(&path)?.permissions().mode() & 0o777;
    assert_eq!(rights, 0o600);
    let text = fs::read_to_string(&path)?;
    let file: Value = serde_json::from_str(&text)?;
    assert_eq!(
        file["categories"][0]["channels"][0]["name"],
        json!("talk"),
        "{text}"
    );
    for id in [GUILD, ID, PLACE, "100000000000000804"] {
        assert!(!text.contains(id), "{id}: {text}");
    }
    Ok(())
}

#[test]
fn a_count_outside_its_range_is_refused_ahead_of_a_call() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-command-range")?;
    let list = |word| ["message:list", "--channel", PLACE, "--limit", word];
    for word in ["0", "101", ""] {
        let (answer, _) = told(&scratch, 1, &list(word), Vec::new())?;
        let refusal = answer.err().ok_or(format!("{word:?} was taken"))?;
        assert!(refusal.message.contains("limit"), "{}", refusal.message);
    }
    for name in ["--maxBans", "--maxAudit", "--maxMembers"] {
        let words = ["state:extract", "--out", "x", name, "0"];
        let (answer, _) = told(&scratch, 1, &words, Vec::new())?;
        let refusal = answer.err().ok_or(format!("{name} 0 was taken"))?;
        let part = name.trim_start_matches('-');
        assert!(refusal.message.contains(part), "{}", refusal.message);
    }
    Ok(())
}
