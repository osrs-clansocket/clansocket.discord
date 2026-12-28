use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Map, Value, json};

use crate::builders::effect::plan;
use crate::builders::guild::Making;
use crate::builders::reference::matched;
use crate::resolvers::kind::declared;
use crate::types::guild::{Compared, Given, Layout, Live, Row, SERVER, START, TABLES};
use crate::types::kind::Kinds;
use crate::types::mutation::{Entry, Part};

pub(crate) type Failure = Box<dyn std::error::Error>;

const GUILD: &str = "20000000000000001";
pub(crate) const MEMBER: &str = "20000000000000002";
const HALL: &str = "20000000000000010";
pub(crate) const TALK: &str = "20000000000000020";
pub(crate) const LOUD: &str = "20000000000000021";
const HOOK: &str = "20000000000000030";

pub(crate) fn kinds() -> Result<Kinds, Failure> {
    Ok(declared().map_err(|faults| format!("{faults:?}"))?)
}

pub(crate) fn layout(kinds: &Kinds) -> Result<&Layout, Failure> {
    Ok(kinds.layout.as_ref().ok_or("no layout")?)
}

pub(crate) fn row<'held>(kinds: &'held Kinds, kind: &str, held: Value) -> Result<Row<'held>, Failure> {
    let Value::Object(held) = held else {
        return Err("no object".into());
    };
    Ok(Row {
        kind: kinds.named(kind).ok_or("no kind")?,
        held,
    })
}

pub(crate) fn live(kinds: &Kinds) -> Result<Live<'_>, Failure> {
    let right = json!({"id": MEMBER, "type": 0, "allow": "1024", "deny": "0"});
    let everyone = json!({"id": GUILD, "name": "@everyone", "position": 0, "managed": false});
    let member = json!({
        "id": MEMBER, "name": "Member", "position": 1, "managed": false, "permissions": "0", "hoist": false
    });
    let bot = json!({"id": "20000000000000003", "name": "Bot", "position": 5, "managed": true});
    let hall = json!({"id": HALL, "type": 4, "name": "hall", "permission_overwrites": []});
    let talk = json!({
        "id": TALK, "type": 0, "name": "talk", "parent_id": HALL, "topic": "old", "permission_overwrites": [right]
    });
    let loud = json!({"id": LOUD, "type": 2, "name": "loud", "parent_id": HALL});
    let hook = json!({"id": HOOK, "type": 1, "name": "feed", "channel_id": TALK});
    let roles = vec![
        row(kinds, "role", everyone)?,
        row(kinds, "role", member)?,
        row(kinds, "role", bot)?,
    ];
    let channels = vec![row(kinds, "text", talk)?, row(kinds, "voice", loud)?];
    let tables = [
        roles,
        vec![row(kinds, "category", hall)?],
        channels,
        vec![row(kinds, "webhook", hook)?],
    ];
    Ok(Live {
        guild: GUILD.to_string(),
        rows: TABLES.into_iter().zip(tables).collect(),
    })
}

pub(crate) fn same() -> Value {
    json!({
        "roles": [{"ref": "member", "name": "Member", "hoist": false}],
        "categories": [{"ref": "hall", "name": "hall", "channels": [
            {"ref": "talk", "name": "talk", "type": "text", "topic": "old"},
            {"ref": "loud", "name": "loud", "type": "voice"}
        ]}],
        "permissions": [{"channel": "talk", "role": "member", "allow": "ViewChannel"}],
        "webhooks": [{"ref": "feed", "name": "feed", "channel": "talk"}]
    })
}

pub(crate) fn compared(kinds: &Kinds, file: &Value, given: &Given) -> Result<Compared, Failure> {
    let live = live(kinds)?;
    let refs = matched(file, &live, &Value::Null);
    let making = Making::of((kinds, layout(kinds)?), &live, (file, refs), given);
    let made = making.compared().map_err(|faults| faults.join("; "))?;
    let entry = entry(made.parts.clone());
    plan(kinds, &entry, GUILD).map_err(|fault| fault.to_string())?;
    Ok(made)
}

pub(crate) fn entry(parts: Vec<Part>) -> Entry {
    Entry {
        at_ms: 1,
        command: "apply".to_string(),
        reason: None,
        undoes: None,
        parts,
    }
}

fn said(parts: &[Part]) -> Vec<String> {
    let said = parts.iter().map(|part| {
        let step = &part.mutation.step;
        format!("{:?} {}", step.act, step.kind)
    });
    said.collect()
}

#[test]
fn a_server_like_its_file_needs_no_change() -> Result<(), Failure> {
    let made = compared(&kinds()?, &same(), &Given::default())?;
    assert_eq!(made, Compared::default());
    Ok(())
}

#[test]
fn a_new_channel_rests_on_its_category_and_role_and_is_born_with_its_rights() -> Result<(), Failure> {
    let file = json!({
        "roles": [{"ref": "staff", "name": "Staff"}],
        "categories": [{"ref": "desk", "name": "desk", "channels": [
            {"ref": "notes", "name": "notes", "type": "text"}
        ]}],
        "permissions": [
            {"channel": "notes", "role": "@everyone", "deny": "ViewChannel"},
            {"channel": "notes", "role": "staff", "allow": ["ViewChannel"]}
        ],
        "messages": [{"channel": "notes", "content": "hello", "idempotencyKey": "a"}],
        "webhooks": [{"ref": "bell", "name": "bell", "channel": "notes"}]
    });
    let made = compared(&kinds()?, &file, &Given::default())?;
    let expected = ["role", "category", "text", "message", "webhook"];
    assert_eq!(said(&made.parts), expected.map(|kind| format!("Create {kind}")));
    let grounds: Vec<&[usize]> = made.parts.iter().map(|part| part.grounds.as_slice()).collect();
    assert_eq!(grounds, [&[][..], &[], &[0, 1], &[2], &[2]]);
    let rights = &made.parts[2].mutation.step.fields["permission_overwrites"];
    let staff = made.parts[0].replaces.as_ref();
    assert_eq!(rights[0]["id"].as_str(), staff.map(String::as_str));
    assert_eq!(rights[1], json!({"id": GUILD, "type": 0, "allow": "0", "deny": "1024"}));
    assert_eq!(made.parts[2].names.as_deref(), Some("channels/notes"));
    Ok(())
}

#[test]
fn a_replaced_channel_goes_last_and_everything_moves_to_its_successor() -> Result<(), Failure> {
    let mut file = same();
    file["categories"][0]["channels"][0]["type"] = json!("forum");
    file["permissions"] = json!([]);
    let made = compared(&kinds()?, &file, &Given::default())?;
    assert_eq!(said(&made.parts), ["Create forum", "Edit webhook", "Delete text"]);
    assert_eq!(made.parts[2].mutation.step.id.as_deref(), Some(TALK));
    assert_eq!(made.parts[2].grounds, [0, 1]);
    assert_eq!(made.deletes.keys().collect::<Vec<_>>(), [TALK]);
    let rights = &made.parts[0].mutation.step.fields["permission_overwrites"];
    assert_eq!(rights[0]["id"], json!(MEMBER));
    let keeps = Given { keeps: true, ..Given::default() };
    let made = compared(&kinds()?, &file, &keeps)?;
    assert_eq!(said(&made.parts), ["Create forum", "Edit webhook"]);
    Ok(())
}

#[test]
fn a_text_channel_turns_into_an_announcement_in_place() -> Result<(), Failure> {
    let mut file = same();
    file["categories"][0]["channels"][0]["type"] = json!("announcement");
    let made = compared(&kinds()?, &file, &Given::default())?;
    assert_eq!(said(&made.parts), ["Edit text"]);
    assert_eq!(made.parts[0].mutation.step.fields, Map::from_iter([("type".to_string(), json!(5))]));
    Ok(())
}

#[test]
fn a_changed_right_is_set_and_an_unnamed_one_is_told() -> Result<(), Failure> {
    let mut file = same();
    file["permissions"] = json!([{"channel": "talk", "role": "@everyone", "deny": "SendMessages"}]);
    let made = compared(&kinds()?, &file, &Given::default())?;
    assert_eq!(said(&made.parts), ["Create overwrite"]);
    assert_eq!(made.notes.len(), 1, "{:?}", made.notes);
    assert!(made.notes[0].contains(MEMBER));
    Ok(())
}

#[test]
fn a_swap_deletes_what_the_file_leaves_out_by_its_policy() -> Result<(), Failure> {
    let sweeps = Given { sweeps: true, ..Given::default() };
    let mut file = json!({"mode": "preset"});
    let made = compared(&kinds()?, &file, &sweeps)?;
    let gone = ["text", "voice", "category"].map(|kind| format!("Delete {kind}"));
    assert_eq!(said(&made.parts), gone);
    assert_eq!(made.parts[2].grounds, [0, 1]);
    file["policy"] = json!({"orphanChannels": "keep", "orphanRoles": "delete"});
    let made = compared(&kinds()?, &file, &sweeps)?;
    assert_eq!(said(&made.parts), ["Delete role"]);
    assert_eq!(made.deletes.keys().collect::<Vec<_>>(), [MEMBER]);
    assert!(made.notes[0].contains("it holds talk"), "{:?}", made.notes);
    let plain = compared(&kinds()?, &json!({}), &Given::default())?;
    assert_eq!(plain, Compared::default());
    Ok(())
}

#[test]
fn a_deletion_names_the_channels_inside_and_refuses_a_held_one() -> Result<(), Failure> {
    let kinds = kinds()?;
    let file = json!({"delete": {"categories": [HALL], "channels": ["20000000000000099"]}});
    let made = compared(&kinds, &file, &Given::default())?;
    assert_eq!(made.deletes.keys().collect::<Vec<_>>(), [HALL, TALK, LOUD]);
    let mut file = same();
    file["delete"] = json!({"channels": [TALK]});
    let refusal = compared(&kinds, &file, &Given::default()).err();
    let refusal = refusal.ok_or("a held channel was deleted")?.to_string();
    assert!(refusal.contains("stands in the file as well"), "{refusal}");
    Ok(())
}

#[test]
fn a_sent_message_and_an_unread_channel_send_nothing() -> Result<(), Failure> {
    let mut file = same();
    file["messages"] = json!([
        {"channel": "talk", "content": "a", "idempotencyKey": "a"},
        {"channel": "talk", "content": "b", "idempotencyKey": "b"}
    ]);
    let given = Given {
        sent: BTreeSet::from(["messages/talk/a".to_string()]),
        unread: BTreeMap::from([("messages/talk/b".to_string(), "refused".to_string())]),
        ..Given::default()
    };
    let made = compared(&kinds()?, &file, &given)?;
    assert_eq!(made.parts, Vec::new());
    assert_eq!(made.notes.len(), 2);
    let made = compared(&kinds()?, &file, &Given::default())?;
    let nonces = made.parts.iter().map(|part| &part.mutation.step.fields["nonce"]);
    let nonces: Vec<&Value> = nonces.collect();
    assert_ne!(nonces[0], nonces[1]);
    Ok(())
}

#[test]
fn the_guided_start_names_things_by_their_refs() -> Result<(), Failure> {
    let kinds = kinds()?;
    let mut live = live(&kinds)?;
    let start = json!({
        "id": GUILD, "enabled": false, "mode": 0, "default_channel_ids": [], "prompts": []
    });
    live.rows.insert(START, vec![row(&kinds, "onboarding", start)?]);
    live.rows.insert(SERVER, Vec::new());
    let mut file = same();
    file["onboarding"] = json!({"mode": 1, "defaultChannels": ["talk"], "defaultChannelIds": [LOUD]});
    let given = Given::default();
    let made = |file: &Value| {
        let refs = matched(file, &live, &Value::Null);
        let making = Making::of((&kinds, layout(&kinds)?), &live, (file, refs), &given);
        Ok::<_, Failure>(making.compared())
    };
    let parts = made(&file)?.map_err(|faults| faults.join("; "))?.parts;
    let fields = &parts[0].mutation.step.fields;
    assert_eq!(fields["default_channel_ids"], json!([TALK, LOUD]));
    assert_eq!(fields["mode"], json!(1));
    file["onboarding"]["defaultChannels"] = json!(["gone"]);
    assert!(made(&file)?.is_err_and(|faults| faults[0].contains("\"gone\"")));
    Ok(())
}

