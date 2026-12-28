use serde_json::{Map, Value, json};

use crate::builders::mutation::{Asked, create, edit};
use crate::builders::removal::delete;
use crate::fixtures::GUILD;
use crate::resolvers::kind::declared;
use crate::types::fault::Fault;
use crate::types::kind::Kinds;
use crate::types::mutation::{Act, Content, Mutation, Step};

fn kinds() -> Kinds {
    declared().unwrap_or_else(|faults| panic!("{faults:?}"))
}

fn asked(words: &[(&str, &str)]) -> Asked {
    let words = words.iter();
    words
        .map(|(name, word)| (name.to_string(), word.to_string()))
        .collect()
}

fn object(value: Value) -> Map<String, Value> {
    match value {
        Value::Object(object) => object,
        other => panic!("no object: {other}"),
    }
}

fn answered(path: &str, name: &str) -> Map<String, Value> {
    let guild: Value = serde_json::from_str(GUILD).unwrap_or_else(|error| panic!("{error}"));
    let route = format!("/guilds/100000000000000001/{path}");
    let things = guild["answers"][&route].as_array().into_iter().flatten();
    let mut found = things.filter(|thing| thing["name"] == name).cloned();
    object(found.next().unwrap_or_else(|| panic!("no {name}")))
}

fn edited(kind: &str, held: &Map<String, Value>, words: &[(&str, &str)]) -> Option<Mutation> {
    let kinds = kinds();
    let row = kinds.named(kind).unwrap_or_else(|| panic!("no {kind}"));
    edit(&kinds, row, held, &asked(words)).unwrap_or_else(|faults| panic!("{faults:?}"))
}

fn deleted(kind: &str, held: &Map<String, Value>, content: Content) -> Mutation {
    let kinds = kinds();
    let row = kinds.named(kind).unwrap_or_else(|| panic!("no {kind}"));
    delete(&kinds, row, held, content).unwrap_or_else(|faults| panic!("{faults:?}"))
}

fn inverse(mutation: &Mutation) -> &Step {
    let inverse = mutation.inverse.as_ref();
    inverse.unwrap_or_else(|| panic!("no inverse: {mutation:?}"))
}

#[test]
fn a_creation_names_every_fault_and_undoes_as_a_deletion() {
    let kinds = kinds();
    let forum = kinds.named("forum").unwrap_or_else(|| panic!("no forum"));
    let made = create(
        &kinds,
        forum,
        &asked(&[("name", "ideas"), ("defaultSort", "creation")]),
    );
    let made = made.unwrap_or_else(|faults| panic!("{faults:?}"));
    assert_eq!(
        Value::Object(made.step.fields.clone()),
        json!({"type": 15, "name": "ideas", "default_sort_order": 1})
    );
    assert_eq!(
        (inverse(&made).act, &inverse(&made).id),
        (Act::Delete, &None)
    );
    let voice = kinds.named("voice").unwrap_or_else(|| panic!("no voice"));
    let faults = create(
        &kinds,
        voice,
        &asked(&[("topic", "Talk"), ("slowmode", "x")]),
    );
    let faults = faults.err().unwrap_or_default();
    assert!(matches!(
        faults.as_slice(),
        [
            Fault::Missing { .. },
            Fault::Unfit { .. },
            Fault::Unknown { .. }
        ]
    ));
}

#[test]
fn an_edit_sends_the_changed_fields_alone_and_undoes_to_the_former_ones() {
    let general = answered("channels", "general");
    let words = [("name", "general"), ("slowmode", "5"), ("topic", "")];
    let made = edited("text", &general, &words).unwrap_or_else(|| panic!("no change"));
    assert_eq!(
        Value::Object(made.step.fields.clone()),
        json!({"topic": null})
    );
    let back = inverse(&made);
    assert_eq!(Value::Object(back.fields.clone()), json!({"topic": "Talk"}));
    assert_eq!(back.id.as_deref(), Some("100000000000000201"));
    assert_eq!(edited("text", &general, &words[..2]), None);
}

#[test]
fn present_values_in_another_spelling_are_no_change() {
    let role = answered("roles", "Leader");
    assert_eq!(
        edited(
            "role",
            &role,
            &[("color", "#f1c40f"), ("perms", "Administrator")]
        ),
        None
    );
    let ideas = answered("channels", "ideas");
    let tags = json!([{"name": "Open", "emoji": {"name": "🟢"}}]).to_string();
    let words = [
        ("tags", tags.as_str()),
        ("defaultReaction", r#"{"name":"👍"}"#),
    ];
    assert_eq!(edited("forum", &ideas, &words), None);
}

#[test]
fn a_place_among_roles_is_a_call_of_its_own() {
    let role = answered("roles", "Leader");
    let made = edited("role", &role, &[("position", "3"), ("hoist", "false")]);
    let made = made.unwrap_or_else(|| panic!("no change"));
    assert_eq!(
        Value::Object(made.step.apart.clone()),
        json!({"position": 3})
    );
    assert_eq!(
        Value::Object(made.step.fields.clone()),
        json!({"hoist": false})
    );
    assert_eq!(
        Value::Object(inverse(&made).apart.clone()),
        json!({"position": 2})
    );
}

#[test]
fn a_field_that_cannot_be_read_back_is_named_as_lost() {
    let mut hook = object(json!({
        "id": "100000000000000301", "type": 1, "name": "Feed",
        "channel_id": "100000000000000201", "avatar": "a1b2"
    }));
    let picture = ("avatar", "data:image/png;base64,AAAA");
    let made = edited("webhook", &hook, &[picture]).unwrap_or_else(|| panic!("no change"));
    assert_eq!(
        (made.inverse, made.lost),
        (None, vec!["its picture".to_string()])
    );
    let gone = deleted("webhook", &hook, Content::Unread);
    assert_eq!(gone.lost, ["its id", "its address", "its picture"]);
    assert!(!inverse(&gone).fields.contains_key("avatar"));
    hook.insert("avatar".to_string(), Value::Null);
    let made = edited("webhook", &hook, &[picture]).unwrap_or_else(|| panic!("no change"));
    assert_eq!(
        Value::Object(inverse(&made).fields.clone()),
        json!({"avatar": null})
    );
    hook.remove("channel_id");
    let gone = deleted("webhook", &hook, Content::Empty);
    assert!(
        gone.lost
            .iter()
            .any(|lost| lost.starts_with("channel, as the reading"))
    );
}

#[test]
fn a_deletion_restores_every_declared_field_and_names_the_rest() {
    let voice = deleted("voice", &answered("channels", "Voice"), Content::Empty);
    let fields = &inverse(&voice).fields;
    assert_eq!(
        (&fields["bitrate"], &fields["user_limit"]),
        (&json!(64000), &json!(10))
    );
    assert!(!fields.contains_key("parent_id") && !fields.contains_key("id"));
    let ideas = deleted("forum", &answered("channels", "ideas"), Content::Empty);
    let fields = &inverse(&ideas).fields;
    assert_eq!(fields["default_forum_layout"], json!(2));
    assert_eq!(fields["default_auto_archive_duration"], json!(1440));
    assert_eq!(
        fields["available_tags"],
        json!([{"name": "Open", "moderated": false, "emoji_id": null, "emoji_name": "🟢"}])
    );
    assert_eq!(ideas.lost, ["its id", "the ids of its tags"]);
    let role = deleted("role", &answered("roles", "Leader"), Content::Empty);
    assert!(
        role.lost
            .iter()
            .any(|lost| lost.starts_with("overwrites, as the reading"))
    );
}

#[test]
fn content_ends_the_inverse_of_a_deletion() {
    let general = answered("channels", "general");
    let held = deleted("text", &general, Content::Holds(Some(3)));
    assert_eq!(
        (held.inverse, held.lost),
        (None, vec!["its 3 messages or threads".to_string()])
    );
    let unread = deleted("text", &general, Content::Unread);
    assert_eq!(unread.inverse, None);
}

#[test]
fn a_fixed_field_and_a_thing_another_party_manages_stay() {
    let kinds = kinds();
    let role = kinds.named("role").unwrap_or_else(|| panic!("no role"));
    let mut held = answered("roles", "Leader");
    let once = edit(&kinds, role, &held, &asked(&[("overwrites", "[]")]));
    assert!(once.is_err_and(|faults| matches!(faults.as_slice(), [Fault::Once { .. }])));
    held.insert("managed".to_string(), json!(true));
    let refused = |faults: Vec<Fault>| matches!(faults.as_slice(), [Fault::Foreign { .. }]);
    assert!(edit(&kinds, role, &held, &asked(&[("name", "x")])).is_err_and(refused));
    assert!(delete(&kinds, role, &held, Content::Empty).is_err_and(refused));
    held.remove("managed");
    assert!(delete(&kinds, role, &held, Content::Empty).is_err_and(refused));
}
