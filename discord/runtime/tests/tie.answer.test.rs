use bootstrap::Scratch;
use serde_json::{Value, json};

use crate::tests::mutation_answer::told;
use crate::tests::request_planted::{Answer, Failure};

const GUILD: &str = "100000000000000001";
const PLACE: &str = "100000000000000201";
const TARGET: &str = "100000000000000101";
const GIVEN: &str = "{}";
const CHANNEL: &str = r#"{"id":"100000000000000201","type":0,"guild_id":"100000000000000001","permission_overwrites":[{"id":"100000000000000101","type":0,"allow":"0","deny":"1024"}]}"#;
const OTHER: &str = r#"{"id":"100000000000000201","type":0,"guild_id":"100000000000000002","permission_overwrites":[]}"#;
const HOLDER: &str = r#"{"roles":["100000000000000101"]}"#;
const PLAIN: &str = r#"{"roles":[]}"#;
const PINNED: &str = r#"{"id":"100000000000000101","pinned":true}"#;
const STRANGER: &str = r#"{"code":10007,"message":"Unknown Member"}"#;

fn overwrite<'held>(tail: &[&'held str]) -> Vec<&'held str> {
    let head = ["channel:permission:set", "--channel", PLACE];
    let target = ["--target", TARGET, "--targetType", "role"];
    [&head[..], &target, tail].concat()
}

fn given(words: &[&str], answers: Vec<Answer>) -> Result<(Value, Vec<String>), Failure> {
    let scratch = Scratch::made("discord-tie-given")?;
    let (answer, heard) = told(&scratch, 1, words, answers)?;
    Ok((answer.map_err(|refusal| refusal.message)?, heard))
}

fn refused(words: &[&str], answers: Vec<Answer>, part: &str) -> Result<(), Failure> {
    let scratch = Scratch::made("discord-tie-refused")?;
    let (answer, _) = told(&scratch, 1, words, answers)?;
    let refusal = answer.err().ok_or("the command was taken")?;
    assert!(refusal.message.contains(part), "{}", refusal.message);
    Ok(())
}

#[test]
fn an_overwrite_goes_back_to_the_one_that_stood() -> Result<(), Failure> {
    let words = overwrite(&["--allow", "ViewChannel", "--apply"]);
    let answers = vec![(200, GIVEN, &[][..]), (200, CHANNEL, &[]), (204, "", &[])];
    let (answer, heard) = given(&words, answers)?;
    let mutation = &answer["plan"]["parts"][0]["mutation"];
    let row = |allow: &str, deny: &str| json!({"channel": PLACE, "target": TARGET, "type": 0, "allow": allow, "deny": deny});
    assert_eq!(mutation["step"]["fields"], row("1024", "0"));
    assert_eq!(mutation["inverse"]["fields"], row("0", "1024"));
    let path = format!("/channels/{PLACE}/permissions/{TARGET}");
    assert_eq!(heard[2], format!("PUT {path}"));
    assert_eq!(answer["result"]["id"], json!(TARGET));
    Ok(())
}

#[test]
fn a_relation_that_stands_or_is_absent_already_is_no_change() -> Result<(), Failure> {
    let same = json!({"dryRun": false, "changed": false});
    let role = |name| [name, "--member", PLACE, "--role", TARGET, "--apply"];
    let pin = ["message:pin", "--channel", PLACE, "--id", TARGET, "--apply"];
    let denied = overwrite(&["--deny", "ViewChannel", "--apply"]);
    let rows: [(&[&str], Vec<Answer>); 4] = [
        (
            &role("role:assign"),
            vec![(200, GIVEN, &[]), (200, HOLDER, &[])],
        ),
        (
            &role("role:unassign"),
            vec![(200, GIVEN, &[]), (200, PLAIN, &[])],
        ),
        (&pin, vec![(200, CHANNEL, &[]), (200, PINNED, &[])]),
        (&denied, vec![(200, GIVEN, &[]), (200, CHANNEL, &[])]),
    ];
    for (words, answers) in rows {
        let (answer, heard) = given(words, answers)?;
        assert_eq!(answer, same, "{words:?}");
        assert_eq!(heard.len(), 2);
    }
    Ok(())
}

#[test]
fn a_member_joins_a_thread_and_an_unsure_undo_is_settled_by_a_look() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-tie-thread")?;
    let words = [
        "thread:add-member",
        "--id",
        PLACE,
        "--user",
        TARGET,
        "--apply",
    ];
    let answers = vec![
        (200, CHANNEL, &[][..]),
        (200, PLAIN, &[]),
        (404, STRANGER, &[]),
        (204, "", &[]),
    ];
    let (answer, heard) = told(&scratch, 1, &words, answers)?;
    assert!(answer.is_ok(), "{answer:?}");
    let path = format!("/channels/{PLACE}/thread-members/{TARGET}");
    assert_eq!(heard[2..], [format!("GET {path}"), format!("PUT {path}")]);
    let words = ["undo", "--entry", "1", "--apply"];
    let answers = vec![(502, "", &[][..]), (404, STRANGER, &[])];
    let (answer, heard) = told(&scratch, 2, &words, answers)?;
    assert!(answer.is_ok(), "{answer:?}");
    assert_eq!(heard, [format!("DELETE {path}"), format!("GET {path}")]);
    Ok(())
}

#[test]
fn a_relation_with_an_unfit_side_is_refused_ahead_of_its_call() -> Result<(), Failure> {
    let both = overwrite(&["--allow", "Speak", "--deny", "Speak,Connect", "--apply"]);
    refused(&both, Vec::new(), "each right")?;
    refused(&overwrite(&["--apply"]), Vec::new(), "allow or deny")?;
    let words = overwrite(&["--allow", "Speak", "--apply"]);
    let role = format!("/guilds/{GUILD}/roles/{TARGET}");
    refused(&words, vec![(404, STRANGER, &[])], &role)?;
    let answers = vec![(200, GIVEN, &[][..]), (200, OTHER, &[])];
    refused(&words, answers, "another server")
}
