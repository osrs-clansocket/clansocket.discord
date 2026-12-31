use bootstrap::Scratch;
use execution::{Change, Standing};
use serde_json::{Map, Value, json};

use crate::adapters::request::Client;
use crate::orchestrators::mutation::apply;
use crate::resolvers::kind::declared;
use crate::storage::mutation::Journal;
use crate::tests::request_planted::{Answer, Failure, TOKEN, planted};
use crate::types::fault::Fault;
use crate::types::mutation::{Act, Mutation, Part, Step};
use crate::types::mutation_history::Entry;

const GUILD: &str = "100000000000000001";
const PLACE: &str = "100000000000000201";
const AT_MS: u64 = 1_800_000_000_000;
const NEW: &str = "1593540245192704000";
const ROLE: &str = r#"{"id":"1593540245192704000","name":"x"}"#;
const ROLES: &str =
    r#"[{"id":"175928847299117063","name":"x"},{"id":"1593540245192704000","name":"x"}]"#;
const LOG: &str = r#"{"audit_log_entries":[{"target_id":"7","reason":"csd 1800000000000.01"},{"target_id":"1593540245192704000","reason":"tidy csd 1800000000000.0"}]}"#;
const EMPTY_LOG: &str = r#"{"audit_log_entries":[]}"#;
const REFUSED: &str = r#"{"code":50013,"message":"Missing Permissions"}"#;
const GONE: &str = r#"{"code":10003,"message":"Unknown Channel"}"#;

fn object(value: Value) -> Map<String, Value> {
    match value {
        Value::Object(object) => object,
        _ => Map::new(),
    }
}

fn entry(kind: &str, act: Act, id: Option<&str>, apart: Value) -> Entry {
    let fields = match act {
        Act::Delete => json!({}),
        Act::Create | Act::Edit => json!({"name": "x"}),
    };
    Entry {
        at_ms: AT_MS,
        command: format!("{kind} of a case"),
        reason: None,
        undoes: None,
        parts: vec![Part::from(Mutation {
            step: Step {
                act,
                kind: kind.to_string(),
                id: id.map(ToString::to_string),
                fields: object(fields),
                apart: object(apart),
            },
            inverse: None,
            lost: Vec::new(),
        })],
    }
}

fn parted() -> Value {
    json!({
        "overwrites": [{"channel_id": PLACE, "allow": "8", "deny": "0"}],
        "position": 3
    })
}

fn applied(
    scratch: &Scratch,
    entry: &Entry,
    answers: Vec<Answer>,
) -> Result<(Change, Vec<String>), Failure> {
    let kinds = declared().map_err(|faults| format!("{faults:?}"))?;
    let journal = Journal::open(scratch.root(), GUILD)?;
    let (address, heard) = planted(answers)?;
    let mut client = Client::at(&address, TOKEN);
    let change = apply(&kinds, &mut client, &journal, GUILD, entry)?;
    let heard = heard.join().map_err(|_| "the planted service ended")?;
    let named = |call: &String| call.split(" Bot").next().unwrap_or_default().to_string();
    Ok((change, heard.iter().map(named).collect()))
}

#[test]
fn a_part_that_failed_is_made_later_and_the_creation_is_not_repeated() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-mutation-part")?;
    let entry = entry("role", Act::Create, None, parted());
    let answers = vec![(200, ROLE, &[][..]), (403, REFUSED, &[]), (200, "[]", &[])];
    let (change, heard) = applied(&scratch, &entry, answers)?;
    let overwrite = format!("PUT /channels/{PLACE}/permissions/{NEW}");
    let roles = format!("/guilds/{GUILD}/roles");
    assert_eq!(
        heard,
        [
            format!("POST {roles}"),
            overwrite.clone(),
            format!("PATCH {roles}")
        ]
    );
    assert_eq!(change.answer("0.first"), Some(NEW));
    let left: Vec<&str> = change.left().iter().map(|row| row.says.as_str()).collect();
    assert_eq!(
        left,
        [format!(
            "the role is set at /channels/{PLACE}/permissions/0"
        )]
    );
    let (change, heard) = applied(&scratch, &entry, vec![(204, "", &[])])?;
    assert_eq!(heard, [overwrite]);
    assert!(change.is_whole());
    assert_eq!(
        Journal::open(scratch.root(), GUILD)?.entries()?,
        std::slice::from_ref(&entry)
    );
    Ok(())
}

#[test]
fn a_refused_creation_stops_its_parts() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-mutation-refused")?;
    let entry = entry("role", Act::Create, None, parted());
    let (change, heard) = applied(&scratch, &entry, vec![(403, REFUSED, &[])])?;
    assert_eq!(heard.len(), 1);
    let reason = "Missing Permissions (code 50013)".to_string();
    assert_eq!(change.standing("0.first"), Standing::Failed(reason));
    assert_eq!(change.left().len(), 3);
    Ok(())
}

#[test]
fn an_unsure_creation_is_settled_by_its_mark_in_the_audit_log() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-mutation-unsure")?;
    let entry = entry("role", Act::Create, None, json!({}));
    let answers = vec![(502, "", &[][..]), (200, LOG, &[])];
    let (change, heard) = applied(&scratch, &entry, answers)?;
    let log = format!("GET /guilds/{GUILD}/audit-logs?limit=100");
    assert_eq!(heard, [format!("POST /guilds/{GUILD}/roles"), log]);
    assert_eq!(change.answer("0.first"), Some(NEW));
    Ok(())
}

#[test]
fn a_new_thing_of_the_same_name_without_the_mark_is_never_taken() -> Result<(), Failure> {
    for (status, log) in [(200, EMPTY_LOG), (403, REFUSED)] {
        let scratch = Scratch::made("discord-mutation-foreign")?;
        let entry = entry("role", Act::Create, None, json!({}));
        let answers = vec![(502, "", &[][..]), (status, log, &[]), (200, ROLES, &[])];
        let (change, heard) = applied(&scratch, &entry, answers)?;
        assert_eq!(heard.len(), 3);
        assert_eq!(change.answer("0.first"), None);
        assert!(matches!(change.standing("0.first"), Standing::Uncertain(_)));
    }
    Ok(())
}

#[test]
fn an_unsure_removal_is_done_once_the_thing_is_gone() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-mutation-removal")?;
    let entry = entry("text", Act::Delete, Some(PLACE), json!({}));
    let answers = vec![(502, "", &[][..]), (404, GONE, &[])];
    let (change, heard) = applied(&scratch, &entry, answers)?;
    let path = format!("/channels/{PLACE}");
    assert_eq!(heard, [format!("DELETE {path}"), format!("GET {path}")]);
    assert!(change.is_whole());
    Ok(())
}

fn joined(mut first: Entry, second: Entry, replaces: Option<&str>) -> Entry {
    first.parts[0].replaces = replaces.map(ToString::to_string);
    first.parts.extend(second.parts);
    first.parts[1].grounds = vec![0];
    first
}

#[test]
fn a_part_waits_for_its_ground_and_takes_its_new_id() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-mutation-ground")?;
    let category = entry("category", Act::Create, None, json!({}));
    let mut channel = entry("text", Act::Create, None, json!({}));
    let fields = &mut channel.parts[0].mutation.step.fields;
    fields.insert("parent_id".to_string(), json!(PLACE));
    let both = joined(category, channel, Some(PLACE));
    let (change, heard) = applied(&scratch, &both, vec![(403, REFUSED, &[])])?;
    assert_eq!(heard.len(), 1);
    assert_eq!(change.standing("1.first"), Standing::Untried);
    let answers = vec![
        (200, ROLE, &[][..]),
        (502, "", &[]),
        (200, EMPTY_LOG, &[]),
        (200, ROLES, &[]),
    ];
    let (change, heard) = applied(&scratch, &both, answers)?;
    let path = format!("/guilds/{GUILD}/channels");
    let calls = [format!("POST {path}"), format!("POST {path}")];
    assert_eq!(heard[..2], calls);
    assert_eq!(heard[3], format!("GET {path}"));
    assert_eq!(change.answer("0.first"), Some(NEW));
    assert_ne!(change.answer("1.first"), Some(NEW));
    Ok(())
}

#[test]
fn a_part_that_names_a_new_thing_without_its_ground_is_refused() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-mutation-groundless")?;
    let role = entry("role", Act::Create, None, json!({}));
    let renamed = entry("role", Act::Edit, Some(PLACE), json!({}));
    let mut both = joined(role, renamed, Some(PLACE));
    both.parts[1].grounds.clear();
    assert!(applied(&scratch, &both, Vec::new()).is_err());
    both.parts[1].grounds = vec![1];
    assert!(applied(&scratch, &both, Vec::new()).is_err());
    let journal = Journal::open(scratch.root(), GUILD)?;
    assert_eq!(journal.entries()?.len(), 0);
    Ok(())
}

#[test]
fn a_replaced_thing_goes_by_its_own_id() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-mutation-replaced")?;
    let role = entry("role", Act::Create, None, json!({}));
    let former = entry("role", Act::Delete, Some(PLACE), json!({}));
    let both = joined(role, former, Some(PLACE));
    let answers = vec![(200, ROLE, &[][..]), (204, "", &[])];
    let (_, heard) = applied(&scratch, &both, answers)?;
    assert_eq!(heard[1], format!("DELETE /guilds/{GUILD}/roles/{PLACE}"));
    Ok(())
}

#[test]
fn the_journal_holds_the_change_before_its_first_call() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-mutation-journal")?;
    let kinds = declared().map_err(|faults| format!("{faults:?}"))?;
    let journal = Journal::open(scratch.root(), GUILD)?;
    let mut client = Client::at("http://127.0.0.1:1", TOKEN);
    let mut asked = entry("text", Act::Edit, Some(PLACE), json!({}));
    let change = apply(&kinds, &mut client, &journal, GUILD, &asked)?;
    assert!(matches!(change.standing("0.first"), Standing::Failed(_)));
    assert_eq!(journal.entries()?, [asked.clone()]);
    asked.command = "another change".to_string();
    let taken = apply(&kinds, &mut client, &journal, GUILD, &asked);
    assert_eq!(taken.err(), Some(Fault::Taken { at_ms: AT_MS }));
    assert_eq!(journal.entries()?.len(), 1);
    assert!(Journal::open(scratch.root(), "../1").is_err());
    Ok(())
}
