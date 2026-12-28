use serde_json::{Map, Value, json};

use crate::builders::removal::delete;
use crate::resolvers::kind::declared;
use crate::types::mutation::{Content, Mutation};

fn deleted(kind: &str, held: Value) -> Mutation {
    let kinds = declared().unwrap_or_else(|faults| panic!("{faults:?}"));
    let row = kinds.named(kind).unwrap_or_else(|| panic!("no {kind}"));
    let held: Map<String, Value> =
        serde_json::from_value(held).unwrap_or_else(|error| panic!("{error}"));
    delete(&kinds, row, &held, Content::Empty).unwrap_or_else(|faults| panic!("{faults:?}"))
}

fn thread() -> Value {
    json!({
        "id": "100000000000000101", "type": 11, "parent_id": "100000000000000201", "name": "x",
        "auto_archive_duration": 1440, "rate_limit_per_user": 0, "archived": true, "locked": false,
        "flags": 2, "applied_tags": []
    })
}

#[test]
fn what_a_creation_cannot_set_is_named_as_lost() {
    let mutation = deleted("public-thread", thread());
    let inverse = mutation.inverse.map(|step| Value::Object(step.fields));
    let expected = json!({
        "type": 11, "parent_id": "100000000000000201", "name": "x",
        "auto_archive_duration": 1440, "rate_limit_per_user": 0
    });
    assert_eq!(inverse, Some(expected));
    assert!(mutation.lost.contains(&"whether it is closed".to_string()));
    let locked = "whether moderators alone can write in it".to_string();
    assert!(!mutation.lost.contains(&locked));
}

#[test]
fn a_thing_that_lacks_a_required_field_does_not_come_back() {
    let mutation = deleted("post", thread());
    assert_eq!(mutation.inverse, None);
    let words = mutation.lost.join("; ");
    assert!(words.contains("message"), "{words}");
    assert!(words.contains("on top of its forum"), "{words}");
}
