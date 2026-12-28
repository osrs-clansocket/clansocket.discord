use serde_json::json;

use crate::converters::embed::{embeds, mentions, objects};

const MOST: usize = 2;
const LONGEST: usize = 10;

#[test]
fn one_object_is_a_list_of_one() {
    assert_eq!(
        objects(r#"{"type":1}"#, MOST),
        Some(vec![json!({"type": 1})])
    );
    assert_eq!(objects("[]", MOST), Some(Vec::new()));
    for word in ["", "[1]", "[{},{},{}]", "{", "\"x\""] {
        assert_eq!(objects(word, MOST), None, "{word}");
    }
}

#[test]
fn every_text_of_the_embeds_counts_towards_one_sum() {
    let whole = json!([
        {"title": "12", "description": "3", "url": "https://example.org/not-counted"},
        {"footer": {"text": "4é"}, "author": {"name": "6"}, "fields": [{"name": "78", "value": "9"}, {"name": "0"}]}
    ]);
    assert_eq!(
        embeds(&whole.to_string(), MOST, LONGEST),
        Some(whole.clone())
    );
    assert_eq!(embeds(&whole.to_string(), MOST, LONGEST - 1), None);
    assert_eq!(embeds(&whole.to_string(), MOST - 1, LONGEST), None);
}

#[test]
fn nobody_is_notified_by_a_word_that_is_not_known() {
    assert_eq!(mentions("none"), Some(json!({"parse": []})));
    assert_eq!(
        mentions("users, roles"),
        Some(json!({"parse": ["users", "roles"]}))
    );
    for word in ["", "all", "none,users", "Users"] {
        assert_eq!(mentions(word), None, "{word}");
    }
}
