use serde_json::{Value, json};

use crate::builders::removal_message::swept;
use crate::builders::request::first;
use crate::converters::identity::made_id;
use crate::resolvers::kind::declared;
use crate::types::removal::{Sweep, Swept};
use crate::types::request::Method;

const NOW: u64 = 1_800_000_000_000;
const DAY_MS: u64 = 86_400_000;
const PLACE: &str = "100000000000000201";
const WRITER: &str = "100000000000000901";

type Failure = Box<dyn std::error::Error>;

fn message(age_ms: u64, writer: &str) -> Value {
    json!({"id": made_id(NOW - age_ms, 0), "author": {"id": writer}})
}

fn sweep(user: Option<&str>, is_old: bool) -> Sweep {
    Sweep {
        count: 100,
        user: user.map(ToString::to_string),
        oldest: None,
        newest: None,
        is_old,
    }
}

fn taken(messages: &[Value], sweep: &Sweep) -> Result<(Swept, Vec<String>), Failure> {
    let kinds = declared().map_err(|faults| format!("{faults:?}"))?;
    let kind = kinds.named("message").ok_or("no kind message")?;
    let swept = swept(kind, PLACE, messages, sweep, NOW);
    let calls = swept.parts.iter().map(|part| {
        let request =
            first(&kinds, kind, &part.mutation.step, "1").map_err(|fault| fault.to_string())?;
        let request = request.ok_or("the part has no call")?;
        let method = match request.method {
            Method::Post => "POST",
            Method::Delete => "DELETE",
            _ => "another",
        };
        let ids = request
            .body
            .map(|body| body["messages"].as_array().map_or(0, Vec::len));
        Ok(format!("{method} {} {ids:?}", request.path))
    });
    let calls: Result<Vec<String>, String> = calls.collect();
    Ok((swept, calls?))
}

#[test]
fn a_hundred_go_in_one_call_and_the_last_one_alone() -> Result<(), Failure> {
    let messages: Vec<Value> = (0..101).map(|age| message(age, WRITER)).collect();
    let (swept, calls) = taken(&messages, &sweep(None, false))?;
    let place = format!("/channels/{PLACE}/messages");
    let last = made_id(NOW - 100, 0);
    let expected = [
        format!("POST {place}/bulk-delete Some(100)"),
        format!("DELETE {place}/{last} None"),
    ];
    assert_eq!(calls, expected);
    assert_eq!(swept.ends, Some((last, made_id(NOW, 0))));
    assert!(
        swept
            .parts
            .iter()
            .all(|part| part.mutation.inverse.is_none())
    );
    Ok(())
}

#[test]
fn an_old_message_stays_without_its_word() -> Result<(), Failure> {
    let messages = [
        message(DAY_MS, WRITER),
        message(2 * DAY_MS, "1"),
        message(3 * DAY_MS, WRITER),
        message(14 * DAY_MS, WRITER),
        message(400 * DAY_MS, WRITER),
    ];
    let (swept, calls) = taken(&messages, &sweep(Some(WRITER), false))?;
    assert_eq!(calls.len(), 1);
    assert!(calls[0].ends_with("Some(2)"), "{calls:?}");
    assert!(swept.left[0].starts_with("2 older"), "{:?}", swept.left);
    let ends = (made_id(NOW - 3 * DAY_MS, 0), made_id(NOW - DAY_MS, 0));
    assert_eq!(swept.ends, Some(ends));
    let (swept, calls) = taken(&messages, &sweep(Some(WRITER), true))?;
    assert_eq!(calls.len(), 3);
    assert!(calls[1..].iter().all(|call| call.starts_with("DELETE")));
    assert_eq!(swept.left, Vec::<String>::new());
    let ends = (made_id(NOW - 400 * DAY_MS, 0), made_id(NOW - DAY_MS, 0));
    assert_eq!(swept.ends, Some(ends));
    Ok(())
}

#[test]
fn nothing_found_is_no_part() -> Result<(), Failure> {
    let (swept, calls) = taken(&[], &sweep(None, true))?;
    assert_eq!(calls, Vec::<String>::new());
    assert_eq!(swept, Swept::default());
    Ok(())
}
