use std::time::Duration;

use serde_json::{Map, Value, json};

use crate::builders::request::{first, further, reason};
use crate::resolvers::identity::made_since;
use crate::resolvers::kind::declared;
use crate::resolvers::request::{answered, rest};
use crate::types::fault::Fault;
use crate::types::mutation::{Act, Step};
use crate::types::request::{Method, Reply, Request};

const GUILD: &str = "100000000000000001";
const ONE: &str = "100000000000000101";
const PLACE: &str = "100000000000000201";

fn step(kind: &str, act: Act, id: Option<&str>, fields: Value, apart: Value) -> Step {
    let object = |value| match value {
        Value::Object(object) => object,
        _ => Map::new(),
    };
    Step {
        act,
        kind: kind.to_string(),
        id: id.map(ToString::to_string),
        fields: object(fields),
        apart: object(apart),
    }
}

fn calls(step: &Step, id: &str) -> Result<Vec<Request>, Fault> {
    let kinds = declared().unwrap_or_else(|faults| panic!("{faults:?}"));
    let kind = kinds.named(&step.kind);
    let kind = kind.unwrap_or_else(|| panic!("no {}", step.kind));
    let mut calls: Vec<Request> = first(&kinds, kind, step, GUILD)?.into_iter().collect();
    calls.extend(further(kind, step, GUILD, id)?);
    Ok(calls)
}

fn call(method: Method, path: &str, body: Option<Value>) -> Request {
    Request::bare(method, path.to_string(), body)
}

#[test]
fn each_act_becomes_the_call_its_kind_declares() {
    let named = json!({"name": "x"});
    let hook = json!({"name": "x", "channel_id": PLACE});
    let cases = [
        (
            step("text", Act::Create, None, named.clone(), json!({})),
            call(
                Method::Post,
                &format!("/guilds/{GUILD}/channels"),
                Some(named.clone()),
            ),
        ),
        (
            step("forum", Act::Edit, Some(ONE), named.clone(), json!({})),
            call(
                Method::Patch,
                &format!("/channels/{ONE}"),
                Some(named.clone()),
            ),
        ),
        (
            step("role", Act::Delete, Some(ONE), json!({}), json!({})),
            call(
                Method::Delete,
                &format!("/guilds/{GUILD}/roles/{ONE}"),
                None,
            ),
        ),
        (
            step("webhook", Act::Create, None, hook.clone(), json!({})),
            call(
                Method::Post,
                &format!("/channels/{PLACE}/webhooks"),
                Some(named),
            ),
        ),
        (
            step("webhook", Act::Edit, Some(ONE), hook.clone(), json!({})),
            call(Method::Patch, &format!("/webhooks/{ONE}"), Some(hook)),
        ),
    ];
    for (step, expected) in cases {
        assert_eq!(calls(&step, ONE), Ok(vec![expected]));
    }
}

#[test]
fn a_part_of_its_own_takes_the_id_and_one_call_for_each_entry() {
    let overwrite = json!([{"channel_id": PLACE, "allow": "8", "deny": "0"}]);
    let apart = json!({"position": 3, "overwrites": overwrite});
    let role = step("role", Act::Edit, Some(ONE), json!({}), apart);
    assert_eq!(
        calls(&role, ONE),
        Ok(vec![
            call(
                Method::Put,
                &format!("/channels/{PLACE}/permissions/{ONE}"),
                Some(json!({"allow": "8", "deny": "0", "type": 0})),
            ),
            call(
                Method::Patch,
                &format!("/guilds/{GUILD}/roles"),
                Some(json!([{"id": ONE, "position": 3}])),
            ),
        ])
    );
}

#[test]
fn a_path_takes_digits_alone() {
    let absent = step("text", Act::Delete, None, json!({}), json!({}));
    let outside = step("text", Act::Delete, Some("1/../2"), json!({}), json!({}));
    for step in [absent, outside] {
        assert!(matches!(calls(&step, ONE), Err(Fault::Missing { .. })));
    }
}

#[test]
fn an_answer_has_one_of_five_standings() {
    let form = r#"{"code":50035,"message":"Invalid Form Body","errors":{"name":{"_errors":[{"code":"X","message":"too long"}]}}}"#;
    let refused = |says: &str| Reply::Refused(says.to_string());
    let cases = [
        (200, r#"{"id":"1"}"#, Reply::Given(json!({"id": "1"}))),
        (204, "", Reply::Given(Value::Null)),
        (
            404,
            r#"{"code":10003,"message":"Unknown Channel"}"#,
            Reply::Absent("Unknown Channel (code 10003)".to_string()),
        ),
        (
            404,
            r#"{"code":0,"message":"404: Not Found"}"#,
            refused("404: Not Found (code 0)"),
        ),
        (
            400,
            form,
            refused("Invalid Form Body (code 50035); name: too long"),
        ),
        (403, "<html>", refused("status 403 without a message")),
        (
            429,
            r#"{"retry_after":0.25,"message":"slow"}"#,
            Reply::Limited(Duration::from_millis(250)),
        ),
        (429, "", Reply::Limited(Duration::from_secs(1))),
        (
            502,
            "",
            Reply::Unsure("status 502 without a message".to_string()),
        ),
    ];
    for (status, text, expected) in cases {
        assert_eq!(answered(status, text), expected, "{status}: {text}");
    }
    assert!(matches!(answered(200, "{"), Reply::Unsure(_)));
}

#[test]
fn a_spent_limit_asks_for_a_rest() {
    assert_eq!(
        rest(Some("0"), Some("1.5")),
        Some(Duration::from_millis(1500))
    );
    assert_eq!(rest(Some("1"), Some("1.5")), None);
    assert_eq!(rest(None, Some("1.5")), None);
    assert_eq!(rest(Some("0"), Some("-1")), None);
}

#[test]
fn the_time_in_an_id_tells_a_new_thing_from_an_old_one() {
    let id = "175928847299117063";
    let made = 1_462_015_105_796;
    let role = step("role", Act::Create, None, json!({"name": "x"}), json!({}));
    let named = [
        json!({"id": id, "name": "x"}),
        json!({"id": id, "name": "y"}),
    ];
    assert_eq!(made_since(&named, &role, made + 10_000, "name"), [id]);
    assert_eq!(made_since(&named, &role, made + 10_001, "name").len(), 0);
}

#[test]
fn a_reason_is_written_for_a_header() {
    assert_eq!(reason("Ré 1\n"), Ok("R%C3%A9%201%0A".to_string()));
    assert!(reason("").is_err() && reason(&"x".repeat(513)).is_err());
}
