use bootstrap::Scratch;
use serde_json::{Value, json};

use crate::adapters::request::Client;
use crate::grammars::argument::read;
use crate::resolvers::argument::Server;
use crate::resolvers::kind::declared;
use crate::storage::mutation::Journal;
use crate::tests::request_planted::{Answer, Failure, TOKEN, planted};
use crate::types::argument::Refusal;
use crate::types::notice::Notices;

const GUILD: &str = "100000000000000001";
const ID: &str = "100000000000000101";
const PLACE: &str = "100000000000000201";
pub(crate) const ROLE: &str =
    r#"{"id":"100000000000000101","name":"Mod","hoist":true,"managed":false}"#;
const CATEGORY: &str = r#"{"id":"100000000000000101","type":4,"name":"x"}"#;
const CHILD: &str = r#"[{"id":"100000000000000201","type":2,"name":"hall","parent_id":"100000000000000101"},{"id":"100000000000000202","type":0,"parent_id":null}]"#;
const NEW: &str = r#"{"id":"100000000000000301","type":4,"name":"x"}"#;
const HALL: &str = r#"{"id":"100000000000000302","type":2,"name":"hall"}"#;
const HOOK: &str = r#"{"id":"100000000000000101","type":1,"name":"x"}"#;
const ADDRESS: &str = "https://planted/hook";
const ADDRESSED: &str = r#"{"id":"100000000000000101","type":1,"url":"https://planted/hook"}"#;
pub(crate) const REFUSED: &str = r#"{"code":50013,"message":"Missing Permissions"}"#;

pub(crate) type Told = (Result<Value, Refusal>, Vec<String>);

pub(crate) fn told(
    scratch: &Scratch,
    at_ms: u64,
    words: &[&str],
    answers: Vec<Answer>,
) -> Result<Told, Failure> {
    let kinds = declared().map_err(|faults| format!("{faults:?}"))?;
    let words: Vec<String> = words.iter().map(ToString::to_string).collect();
    let order = read(&kinds, &words).map_err(|faults| faults.join("; "))?;
    let count = answers.len();
    let (address, heard) = planted(answers)?;
    let mut server = Server {
        kinds: &kinds,
        client: Client::at(&address, TOKEN),
        journal: Journal::open(scratch.root(), GUILD)?,
        guild: GUILD.to_string(),
        beside: scratch.root().to_path_buf(),
        notices: Notices::default(),
    };
    let answer = server.answer(&order, at_ms, false);
    let heard = heard.join().map_err(|_| "the planted service ended")?;
    if heard.len() < count {
        return Err(format!("{heard:?} are fewer calls than {count}: {answer:?}").into());
    }
    let named = |call: &String| call.split(" Bot").next().unwrap_or_default().to_string();
    Ok((answer, heard.iter().map(named).collect()))
}

fn lines(scratch: &Scratch) -> Result<usize, Failure> {
    Ok(Journal::open(scratch.root(), GUILD)?.entries()?.len())
}

#[test]
fn a_command_without_its_word_shows_the_plan_alone() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-answer-plan")?;
    let words = ["role:edit", "--id", ID, "--name", "Staff"];
    let answers = vec![(200, ROLE, &[][..]), (200, "[]", &[])];
    let (answer, heard) = told(&scratch, 1, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["dryRun"], json!(true));
    assert_eq!(
        answer["plan"]["parts"][0]["mutation"]["step"]["fields"],
        json!({"name": "Staff"})
    );
    assert_eq!(
        answer["plan"]["parts"][0]["mutation"]["inverse"]["fields"],
        json!({"name": "Mod"})
    );
    assert!(heard.iter().all(|call| call.starts_with("GET")));
    assert_eq!(lines(&scratch)?, 0);
    Ok(())
}

#[test]
fn an_edit_to_the_present_values_changes_nothing() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-answer-same")?;
    let words = ["role:edit", "--id", ID, "--name", "Mod", "--apply"];
    let answers = vec![(200, ROLE, &[][..]), (200, "[]", &[])];
    let (answer, _) = told(&scratch, 1, &words, answers)?;
    assert_eq!(answer, Ok(json!({"dryRun": false, "changed": false})));
    assert_eq!(lines(&scratch)?, 0);
    Ok(())
}

#[test]
fn the_address_of_a_webhook_reaches_the_caller_and_no_file() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-answer-hook")?;
    let words = [
        "webhook:create",
        "--name",
        "x",
        "--channel",
        PLACE,
        "--apply",
    ];
    let answers = vec![(200, HOOK, &[][..]), (200, ADDRESSED, &[])];
    let (answer, _) = told(&scratch, 1, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["result"]["url"], json!(ADDRESS));
    let answers = vec![(200, HOOK, &[][..]), (403, REFUSED, &[])];
    let (hidden, _) = told(&scratch, 2, &words, answers)?;
    let hidden = hidden.map_err(|refusal| refusal.message)?;
    let unread = hidden["result"]["unread"].as_str().unwrap_or_default();
    assert!(unread.contains("Missing Permissions"), "{hidden}");
    for name in ["journal.jsonl", "change.1.jsonl"] {
        let held = std::fs::read_to_string(scratch.root().join(GUILD).join(name))?;
        assert!(!held.contains(ADDRESS), "{name}");
    }
    Ok(())
}

#[test]
fn a_list_says_each_field_in_its_words() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-answer-list")?;
    let roles = r#"[{"id":"1","name":"Mod","permissions":"8","position":1}]"#;
    let (answer, _) = told(&scratch, 1, &["role:list"], vec![(200, roles, &[])])?;
    let row =
        json!({"id": "1", "kind": "role", "name": "Mod", "perms": "Administrator", "position": 1});
    assert_eq!(answer, Ok(json!([row])));
    Ok(())
}

#[test]
fn a_category_with_channels_stays() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-answer-kept")?;
    let words = ["category:delete", "--id", ID, "--apply"];
    let answers = vec![(200, CATEGORY, &[][..]), (200, CHILD, &[])];
    let (answer, heard) = told(&scratch, 1, &words, answers)?;
    let refusal = answer.err().ok_or("the category went")?;
    assert!(
        refusal.message.contains("its 1 channels"),
        "{}",
        refusal.message
    );
    assert_eq!(heard.len(), 2);
    let words = ["channel:edit", "--id", ID, "--name", "y"];
    let (answer, _) = told(&scratch, 1, &words, vec![(200, CATEGORY, &[])])?;
    let refusal = answer.err().ok_or("a category was edited as a channel")?;
    assert!(refusal.message.contains("category"), "{}", refusal.message);
    Ok(())
}

#[test]
fn a_category_goes_with_the_channels_its_preview_named_and_comes_back() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-answer-cascade")?;
    let read = || {
        vec![
            (200, CATEGORY, &[][..]),
            (200, CHILD, &[]),
            (200, CHILD, &[]),
            (200, "[]", &[]),
        ]
    };
    let words = ["category:delete", "--id", ID, "--cascade", "--apply"];
    let (answer, heard) = told(&scratch, 1, &words, read())?;
    let refusal = answer.err().ok_or("an unnamed channel went")?;
    let named = format!("hall ({PLACE})");
    assert!(refusal.message.ends_with(&named), "{}", refusal.message);
    assert!(heard.iter().all(|call| call.starts_with("GET")));
    assert_eq!(lines(&scratch)?, 0);
    let words = [
        "category:delete",
        "--id",
        ID,
        "--cascade",
        "--deletes",
        PLACE,
        "--apply",
    ];
    let mut answers = read();
    answers.extend([(200, "{}", &[][..]), (200, "{}", &[])]);
    let (answer, heard) = told(&scratch, 2, &words, answers)?;
    assert!(answer.is_ok(), "{answer:?}");
    let gone = [PLACE, ID].map(|id| format!("DELETE /channels/{id}"));
    assert_eq!(heard[4..], gone);
    let words = ["undo", "--entry", "2", "--apply"];
    let answers = vec![(200, NEW, &[][..]), (200, HALL, &[])];
    let (answer, heard) = told(&scratch, 3, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    let ids = json!(["100000000000000301", "100000000000000302"]);
    assert_eq!(answer["result"]["ids"], ids);
    assert_eq!(heard.len(), 2);
    Ok(())
}

#[test]
fn an_undo_takes_the_change_its_preview_named() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-answer-undo")?;
    let words = ["role:create", "--name", "Mod", "--apply"];
    let (answer, _) = told(&scratch, 1, &words, vec![(200, ROLE, &[])])?;
    assert!(answer.is_ok(), "{answer:?}");
    let (answer, heard) = told(&scratch, 2, &["undo"], Vec::new())?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["plan"]["undoes"], json!(1));
    assert_eq!(heard.len(), 0);
    let (answer, _) = told(&scratch, 2, &["undo", "--apply"], Vec::new())?;
    assert!(answer.is_err_and(|refusal| refusal.message.ends_with(" 1")));
    let words = ["undo", "--entry", "1", "--apply"];
    let (answer, heard) = told(&scratch, 2, &words, vec![(204, "", &[])])?;
    assert!(answer.is_ok(), "{answer:?}");
    assert_eq!(heard, [format!("DELETE /guilds/{GUILD}/roles/{ID}")]);
    let (answer, _) = told(&scratch, 3, &["undo"], Vec::new())?;
    assert!(answer.is_err_and(|refusal| refusal.message.contains("nothing to undo")));
    Ok(())
}

#[test]
fn an_undo_of_a_creation_whose_thing_is_gone_is_done() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-answer-gone")?;
    let words = ["role:create", "--name", "Mod", "--apply"];
    let (answer, _) = told(&scratch, 1, &words, vec![(200, ROLE, &[])])?;
    assert!(answer.is_ok(), "{answer:?}");
    let words = ["undo", "--entry", "1", "--apply"];
    let gone = r#"{"code":10011,"message":"Unknown Role"}"#;
    let (answer, _) = told(&scratch, 2, &words, vec![(404, gone, &[])])?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["result"]["open"], json!([]));
    let (answer, _) = told(&scratch, 3, &["undo"], Vec::new())?;
    assert!(answer.is_err_and(|refusal| refusal.message.contains("nothing to undo")));
    Ok(())
}

#[test]
fn a_change_done_in_part_ends_with_its_own_code_and_is_resumed() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-answer-part")?;
    let words = ["role:create", "--name", "Mod", "--position", "3", "--apply"];
    let answers = vec![(200, ROLE, &[][..]), (403, REFUSED, &[])];
    let (answer, _) = told(&scratch, 1, &words, answers)?;
    let refusal = answer.err().ok_or("the change ended as whole")?;
    assert_eq!(refusal.code, "E_PART");
    let data = refusal.data.unwrap_or_default();
    assert_eq!(data["result"]["id"], json!(ID));
    let failed = json!("Missing Permissions (code 50013)");
    assert_eq!(data["result"]["open"][0]["failed"], failed);
    let words = ["resume", "--entry", "1", "--apply"];
    let (answer, heard) = told(&scratch, 2, &words, vec![(200, "[]", &[])])?;
    assert!(answer.is_ok(), "{answer:?}");
    assert_eq!(heard, [format!("PATCH /guilds/{GUILD}/roles")]);
    assert_eq!(lines(&scratch)?, 1);
    Ok(())
}
