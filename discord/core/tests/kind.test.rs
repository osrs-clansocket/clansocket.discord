use serde_json::{Value, json};

use crate::resolvers::kind::{declared, read};

fn planted(change: impl Fn(&mut Value)) -> Vec<String> {
    let mut text = json!({
        "version": 1,
        "rights": {"ViewChannel": 10},
        "routes": {"room": {"all": "/rooms", "one": "/rooms/{id}"}},
        "fields": {
            "room.name": {"name": "name", "key": "name", "form": {"text": {"least": 1, "most": 9}}, "says": "its name"},
            "room.rights": {"name": "rights", "key": "rights", "says": "its rights", "form": {"records": {
                "most": 2, "by": "id",
                "fields": [{"name": "id", "key": "id", "form": "identity", "says": "a target"}]
            }}}
        },
        "kinds": [{"name": "room", "noun": "room", "type": 0, "routes": "room", "fields": ["room.name", "room.rights"], "renewed": []}]
    });
    change(&mut text);
    match read(&text.to_string()) {
        Ok(_) => Vec::new(),
        Err(faults) => faults.iter().map(ToString::to_string).collect(),
    }
}

#[test]
fn the_shipped_declaration_is_whole() {
    let kinds = declared().unwrap_or_else(|faults| panic!("{faults:?}"));
    let named = |code| kinds.coded(code).map(|kind| kind.name.as_str());
    let types = [0, 2, 4, 5, 13, 15, 16].map(named);
    let expected = [
        "text",
        "voice",
        "category",
        "announcement",
        "stage",
        "forum",
        "media",
    ];
    assert_eq!(types, expected.map(Some));
    assert!(kinds.named("role").is_some() && kinds.named("webhook").is_some());
    assert!(kinds.named("thread").is_none());
}

#[test]
fn a_relation_with_a_place_it_does_not_name_is_refused() {
    let tie = |change: fn(&mut Value)| {
        planted(|text| {
            text["ties"] = json!([{
                "name": "guest", "set": "guest:add", "clear": "guest:remove",
                "path": "/rooms/{name}", "places": ["room.name"], "thing": "name",
                "look": "/rooms/{name}", "mark": "answer"
            }]);
            change(&mut text["ties"][0]);
        })
    };
    assert_eq!(tie(|_| ()), Vec::<String>::new());
    let refused = |change: fn(&mut Value), words: &str| {
        let faults = tie(change);
        assert!(
            faults.iter().any(|fault| fault.contains(words)),
            "{faults:?}"
        );
    };
    refused(
        |tie| tie["look"] = json!("/rooms/{guest}"),
        "no place guest",
    );
    refused(|tie| tie["thing"] = json!("guest"), "no place guest");
    refused(
        |tie| tie["places"] = json!(["room.guest"]),
        "no field room.guest",
    );
    refused(|tie| tie["name"] = json!("room"), "a second kind");
}

#[test]
fn a_broken_declaration_is_refused_by_name() {
    assert_eq!(planted(|_| ()), Vec::<String>::new());
    let refused = |change: fn(&mut Value), words: &str| {
        let faults = planted(change);
        assert!(
            faults.iter().any(|fault| fault.contains(words)),
            "{words}: {faults:?}"
        );
    };
    refused(|text| text["version"] = json!(2), "version 2");
    refused(|text| text["routes"] = json!({}), "no routes room");
    refused(
        |text| {
            let call = json!({"method": "patch", "path": "/rooms", "body": "row"});
            text["kinds"][0]["apart"] = json!({"topic": call});
        },
        "a call for no field topic",
    );
    let alone = "a ground and a look need each other";
    refused(|text| text["kinds"][0]["ground"] = json!("guests"), alone);
    refused(
        |text| text["kinds"][0]["looks"] = json!([{"path": "/rooms"}]),
        alone,
    );
    refused(
        |text| {
            let gather = json!({"key": "topic", "path": "/", "inside": "a", "names": "b"});
            text["kinds"][0]["gathers"] = json!([gather]);
        },
        "a reading for no field topic",
    );
    refused(|text| text["rights"]["Far"] = json!(64), "Far: no bit 64");
    refused(
        |text| text["kinds"][0]["fields"][0] = json!("room.topic"),
        "no field room.topic",
    );
    refused(
        |text| text["kinds"][0]["fields"][1] = json!("room.name"),
        "two fields name",
    );
    refused(
        |text| {
            let kind = text["kinds"][0].clone();
            text["kinds"] = json!([kind.clone(), kind]);
        },
        "a second kind",
    );
    refused(
        |text| text["fields"]["room.name"]["form"]["text"]["least"] = json!(10),
        "least is above most",
    );
    refused(
        |text| text["fields"]["room.name"]["key"] = Value::Null,
        "room.name: it has no key",
    );
    refused(
        |text| text["fields"]["room.rights"]["form"]["records"]["by"] = json!("target"),
        "no part has the key target",
    );
    refused(
        |text| text["kinds"][0]["colour"] = json!("red"),
        "unknown field",
    );
}
