use serde_json::{Value, json};

use crate::converters::field::converted;
use crate::converters::kind::said;
use crate::resolvers::kind::declared;
use crate::types::fault::Fault;

const LEADER: &str = "100000000000000101";
const MEMBER: &str = "100000000000000102";

fn read(row: &str, word: &str, held: &Value) -> Option<Value> {
    let kinds = declared().unwrap_or_else(|faults| panic!("{faults:?}"));
    match converted(&kinds.fields[row], word, Some(held), &kinds.rights) {
        Ok(value) => Some(value),
        Err(Fault::Unfit { got, .. }) => {
            assert_eq!(got, word, "{row}");
            None
        }
        Err(fault) => panic!("{row}: {fault}"),
    }
}

#[test]
fn each_form_takes_its_words_and_refuses_the_others() {
    let long = "x".repeat(101);
    let cases = [
        ("channel.name", "general", Some(json!("general"))),
        ("channel.name", "", None),
        ("channel.name", &long, None),
        ("webhook.name", "Relay", Some(json!("Relay"))),
        ("webhook.name", "My Discord feed", None),
        ("channel.slowmode", "21600", Some(json!(21600))),
        ("channel.slowmode", "21601", None),
        ("channel.slowmode", "", None),
        ("channel.slowmode", "5s", None),
        ("role.hoist", "true", Some(json!(true))),
        ("role.hoist", "no", None),
        ("channel.parent", LEADER, Some(json!(LEADER))),
        ("channel.parent", "1234", None),
        ("channel.parent", "null", Some(Value::Null)),
        ("channel.topic", "null", Some(json!("null"))),
        ("channel.topic", "", Some(Value::Null)),
        ("forum.defaultSort", "creation", Some(json!(1))),
        ("forum.defaultSort", "newest", None),
        (
            "webhook.avatar",
            "data:image/png;base64,AAAA",
            Some(json!("data:image/png;base64,AAAA")),
        ),
        ("webhook.avatar", "https://example.org/a.png", None),
        ("thread.autoArchive", "60", Some(json!(60))),
        ("thread.autoArchive", "90", None),
        ("post.tags", LEADER, Some(json!([LEADER]))),
        ("post.tags", "", Some(json!([]))),
        ("post.tags", "1234", None),
        ("post.pinned", "true", Some(json!(2))),
        ("post.message", "", None),
        ("webhook.avatar", "data:image/bmp;base64,AAAA", None),
    ];
    for (row, word, expected) in cases {
        assert_eq!(read(row, word, &Value::Null), expected, "{row}: {word}");
    }
}

#[test]
fn a_value_is_said_in_the_words_a_command_takes() {
    let kinds = declared().unwrap_or_else(|faults| panic!("{faults:?}"));
    let colours =
        json!({"primary_color": 0x00_10FF, "secondary_color": null, "tertiary_color": null});
    let cases = [
        ("role.perms", json!("8"), json!("Administrator")),
        ("role.color", colours, json!("#0010FF")),
        ("role.hoist", json!(true), json!("true")),
        ("channel.slowmode", json!(5), json!("5")),
        ("forum.defaultSort", json!(1), json!("creation")),
    ];
    for (row, held, expected) in cases {
        let word = said(&kinds.fields[row], &held, &kinds.rights);
        let word = word
            .as_str()
            .map_or_else(|| word.to_string(), ToString::to_string);
        assert_eq!(json!(word), expected, "{row}");
        assert_eq!(read(row, &word, &Value::Null), Some(held), "{row}");
    }
    let unknown = json!((1_u64 << 63).to_string());
    assert_eq!(
        said(&kinds.fields["role.perms"], &unknown, &kinds.rights),
        unknown
    );
}

#[test]
fn a_mark_changes_its_own_bit_alone() {
    let row = "post.pinned";
    assert_eq!(read(row, "true", &json!(16)), Some(json!(18)));
    assert_eq!(read(row, "false", &json!(18)), Some(json!(16)));
    assert_eq!(read(row, "yes", &json!(18)), None);
    assert_eq!(read(row, "true", &Value::Null), Some(json!(2)));
    assert_eq!(read(row, "true", &json!("16")), None);
}

#[test]
fn rights_are_read_by_name_or_number_and_never_guessed() {
    let row = "role.perms";
    let none = Value::Null;
    assert_eq!(
        read(row, "ViewChannel, SendMessages", &none),
        Some(json!("3072"))
    );
    assert_eq!(
        read(row, "BypassSlowmode", &none),
        Some(json!("4503599627370496"))
    );
    assert_eq!(read(row, "8", &none), Some(json!("8")));
    assert_eq!(read(row, "", &none), Some(json!("0")));
    assert_eq!(read(row, "ViewChannels", &none), None);
}

#[test]
fn a_colour_keeps_the_other_two_of_a_gradient() {
    let held = json!({"primary_color": 1, "secondary_color": 2, "tertiary_color": null});
    assert_eq!(
        read("role.color", "#F1C40F", &held),
        Some(json!({"primary_color": 15_844_367, "secondary_color": 2, "tertiary_color": null}))
    );
    assert_eq!(read("role.color", "F1C40F", &held), None);
    assert_eq!(read("role.color", "#F1C40", &held), None);
}

#[test]
fn rights_in_a_channel_are_one_entry_for_each_target() {
    let row = "channel.rights";
    let entry = |id: &str, allow: &str, deny: &str| json!({"targetId": id, "targetType": "role", "allowBits": allow, "denyBits": deny});
    let read = |entries: Value| read(row, &entries.to_string(), &Value::Null);
    assert_eq!(
        read(json!([
            entry(MEMBER, "", "ViewChannel"),
            entry(LEADER, "ViewChannel", "")
        ])),
        Some(json!([
            {"id": LEADER, "type": 0, "allow": "1024", "deny": "0"},
            {"id": MEMBER, "type": 0, "allow": "0", "deny": "1024"}
        ]))
    );
    assert_eq!(
        read(json!([entry(LEADER, "ViewChannel", "ViewChannel,Speak")])),
        None
    );
    assert_eq!(
        read(json!([
            entry(LEADER, "Speak", ""),
            entry(LEADER, "", "Stream")
        ])),
        None
    );
    assert_eq!(read(json!([{"targetId": LEADER}])), None);
    assert_eq!(
        read(json!([{"targetId": LEADER, "targetType": "role", "allow": "8"}])),
        None
    );
    assert_eq!(
        read(json!({"targetId": LEADER, "targetType": "role"})),
        None
    );
}

#[test]
fn a_tag_named_as_a_held_one_keeps_its_id() {
    let held = json!([{"id": LEADER, "name": "Open", "moderated": false, "emoji_id": null, "emoji_name": null}]);
    let asked =
        json!([{"name": "Open", "moderated": true}, {"name": "Done", "emoji": {"name": "✅"}}]);
    assert_eq!(
        read("forum.tags", &asked.to_string(), &held),
        Some(json!([
            {"id": LEADER, "name": "Open", "moderated": true, "emoji_id": null, "emoji_name": null},
            {"name": "Done", "moderated": false, "emoji_id": null, "emoji_name": "✅"}
        ]))
    );
    let both = json!([{"name": "Open", "emoji": {"name": "✅", "id": LEADER}}]);
    assert_eq!(read("forum.tags", &both.to_string(), &held), None);
}
