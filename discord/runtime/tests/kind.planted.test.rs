use serde_json::json;

use crate::adapters::request::Client;
use crate::readers::guild::list;
use crate::readers::kind::{Thing, read};
use crate::readers::removal::content;
use crate::resolvers::kind::declared;
use crate::tests::request_planted::{Answer, Failure, TOKEN, planted};
use crate::types::argument::Words;
use crate::types::fault::Fault;
use crate::types::mutation::Content;

const GUILD: &str = "100000000000000001";
const ID: &str = "100000000000000101";
const ROLE: &str = r#"{"id":"100000000000000101","name":"x"}"#;
const REFUSED: &str = r#"{"code":50001,"message":"Missing Access"}"#;
const CHANNELS: &str = r#"[
    {"id":"100000000000000201","parent_id":"100000000000000101","permission_overwrites":[
        {"id":"100000000000000101","type":0,"allow":"8","deny":"0"},
        {"id":"100000000000000102","type":0,"allow":"1","deny":"0"}
    ]},
    {"id":"100000000000000202","parent_id":"100000000000000101","permission_overwrites":[]},
    {"id":"100000000000000203","parent_id":null,"permission_overwrites":[]}
]"#;
const NONE: &str = r#"{"threads":[],"members":[],"has_more":false}"#;
const ELSEWHERE: &str = r#"{"threads":[{"id":"1","parent_id":"100000000000000109"}],"members":[]}"#;
const HERE: &str = r#"{"threads":[{"id":"1","parent_id":"100000000000000101"}],"members":[]}"#;

fn found(routes: &str, answers: Vec<Answer>) -> Result<(String, serde_json::Value), Failure> {
    let kinds = declared().map_err(|faults| format!("{faults:?}"))?;
    let (address, _heard) = planted(answers)?;
    let mut client = Client::at(&address, TOKEN);
    let thing = read(&kinds, &mut client, GUILD, routes, (ID, None))?;
    Ok((thing.kind.name.clone(), json!(thing.held)))
}

fn counted(kind: &str, answers: Vec<Answer>) -> Result<(Content, usize), Failure> {
    marked(kind, &json!({}), answers)
}

fn marked(
    kind: &str,
    held: &serde_json::Value,
    answers: Vec<Answer>,
) -> Result<(Content, usize), Failure> {
    let kinds = declared().map_err(|faults| format!("{faults:?}"))?;
    let kind = kinds.named(kind).ok_or("no such kind")?;
    let count = answers.len();
    let (address, heard) = planted(answers)?;
    let mut client = Client::at(&address, TOKEN);
    let held = held.as_object().cloned().unwrap_or_default();
    let content = content(&mut client, &Thing { kind, held }, GUILD, ID)?;
    let heard = heard.join().map_err(|_| "the planted service ended")?;
    assert_eq!(heard.len(), count);
    Ok((content, count))
}

#[test]
fn a_role_is_read_with_its_rights_in_channels() -> Result<(), Failure> {
    let (kind, held) = found("role", vec![(200, ROLE, &[]), (200, CHANNELS, &[])])?;
    assert_eq!(kind, "role");
    assert_eq!(
        held["overwrites"],
        json!([{"id": ID, "type": 0, "allow": "8", "deny": "0", "channel_id": "100000000000000201"}])
    );
    let (_, held) = found("role", vec![(200, ROLE, &[]), (403, REFUSED, &[])])?;
    assert_eq!(held.get("overwrites"), None);
    Ok(())
}

#[test]
fn the_type_of_a_channel_decides_its_kind() -> Result<(), Failure> {
    let news = r#"{"id":"100000000000000101","type":5,"guild_id":"100000000000000001"}"#;
    let (kind, _) = found("channel", vec![(200, news, &[])])?;
    assert_eq!(kind, "announcement");
    let thread = r#"{"id":"100000000000000101","type":11,"guild_id":"100000000000000001"}"#;
    let refused = found("channel", vec![(200, thread, &[])]);
    assert!(refused.is_err_and(|fault| fault.to_string().contains("Some(11)")));
    Ok(())
}

#[test]
fn a_list_holds_the_kinds_of_its_noun_by_their_place() -> Result<(), Failure> {
    let kinds = declared().map_err(|faults| format!("{faults:?}"))?;
    let rows = r#"[
        {"id":"1","type":0,"position":2},
        {"id":"2","type":4,"position":0},
        {"id":"3","type":2,"position":1}
    ]"#;
    let (address, _heard) = planted(vec![(200, rows, &[]), (200, rows, &[])])?;
    let mut client = Client::at(&address, TOKEN);
    let mut ids = |noun: &str| {
        let things = list(&kinds, &mut client, GUILD, (noun, None, &Words::new()))?.things;
        let ids = things.iter().map(|thing| thing.held["id"].to_string());
        Ok::<Vec<String>, Vec<Fault>>(ids.collect())
    };
    assert_eq!(
        ids("channel"),
        Ok(vec!["\"3\"".to_string(), "\"1\"".to_string()])
    );
    assert_eq!(ids("category"), Ok(vec!["\"2\"".to_string()]));
    Ok(())
}

#[test]
fn a_thing_of_another_server_is_refused() {
    let other = r#"{"id":"100000000000000101","type":1,"guild_id":"100000000000000009"}"#;
    let refused = found("webhook", vec![(200, other, &[])]).err();
    let fault = refused.and_then(|fault| fault.downcast::<Fault>().ok());
    assert!(matches!(fault.as_deref(), Some(Fault::Foreign { .. })));
}

#[test]
fn content_is_empty_only_after_every_look() -> Result<(), Failure> {
    let empty = || {
        vec![
            (200, "[]", &[][..]),
            (200, ELSEWHERE, &[]),
            (200, NONE, &[]),
        ]
    };
    let mut whole = empty();
    whole.push((200, NONE, &[]));
    assert_eq!(counted("text", whole)?.0, Content::Empty);
    let mut unread = empty();
    unread.push((403, REFUSED, &[]));
    assert_eq!(counted("text", unread)?.0, Content::Unread);
    let threads = vec![(403, REFUSED, &[][..]), (200, HERE, &[])];
    assert_eq!(counted("text", threads)?.0, Content::Holds(None));
    Ok(())
}

#[test]
fn an_empty_list_beside_a_last_message_is_no_empty_channel() -> Result<(), Failure> {
    let last = json!({"last_message_id": "100000000000000301"});
    let hidden = marked("voice", &last, vec![(200, "[]", &[])])?.0;
    assert_eq!(hidden, Content::Unread);
    let never = json!({"last_message_id": null});
    let empty = marked("voice", &never, vec![(200, "[]", &[])])?.0;
    assert_eq!(empty, Content::Empty);
    Ok(())
}

#[test]
fn a_look_over_the_whole_gives_its_count() -> Result<(), Failure> {
    let channels = vec![(200, CHANNELS, &[][..])];
    assert_eq!(counted("category", channels)?.0, Content::Holds(Some(2)));
    let members = r#"{"100000000000000101":3}"#;
    let members = vec![(200, members, &[][..])];
    assert_eq!(counted("role", members)?.0, Content::Holds(Some(3)));
    assert_eq!(counted("role", vec![(200, "{}", &[])])?.0, Content::Empty);
    Ok(())
}
