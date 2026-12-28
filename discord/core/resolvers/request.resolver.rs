use std::ops::RangeInclusive;
use std::time::Duration;

use serde_json::{Value, json};

use crate::converters::identity::made_at;
use crate::types::mutation::Step;
use crate::types::request::Reply;

const APART_MS: u64 = 10_000;
const GIVEN: RangeInclusive<u16> = 200..=299;
const ABSENT: u16 = 404;
const LIMITED: u16 = 429;
const BROKEN: u16 = 500;
const UNKNOWN: RangeInclusive<u64> = 10_001..=10_999;
const PAUSE: Duration = Duration::from_secs(1);
const LEAF: &str = "_errors";

fn faults(at: &str, errors: &Value, found: &mut Vec<String>) {
    for (key, value) in errors.as_object().into_iter().flatten() {
        if key == LEAF {
            let leaves = value.as_array().into_iter().flatten();
            let words = leaves.filter_map(|leaf| leaf.get("message")?.as_str());
            found.extend(words.map(|word| format!("{at}: {word}")));
        } else if at.is_empty() {
            faults(key, value, found);
        } else {
            faults(&format!("{at}.{key}"), value, found);
        }
    }
}

fn said(status: u16, body: &Value) -> String {
    let message = body.get("message").and_then(Value::as_str);
    let mut words = vec![match (message, code(body)) {
        (Some(message), Some(code)) => format!("{message} (code {code})"),
        (Some(message), None) => format!("{message} (status {status})"),
        (None, _) => format!("status {status} without a message"),
    }];
    faults("", &body["errors"], &mut words);
    words.join("; ")
}

fn code(body: &Value) -> Option<u64> {
    body.get("code")?.as_u64()
}

pub(crate) fn answered(status: u16, text: &str) -> Reply {
    if GIVEN.contains(&status) {
        if text.is_empty() {
            return Reply::Given(Value::Null);
        }
        return serde_json::from_str(text).map_or_else(
            |error| Reply::Unsure(format!("the answer could not be read: {error}")),
            Reply::Given,
        );
    }
    let body: Value = serde_json::from_str(text).unwrap_or_default();
    match status {
        LIMITED => {
            let seconds = body.get("retry_after").and_then(Value::as_f64);
            let wait = seconds.and_then(|seconds| Duration::try_from_secs_f64(seconds).ok());
            Reply::Limited(wait.unwrap_or(PAUSE))
        }
        ABSENT if code(&body).is_some_and(|code| UNKNOWN.contains(&code)) => {
            Reply::Absent(said(status, &body))
        }
        BROKEN.. => Reply::Unsure(said(status, &body)),
        _ => Reply::Refused(said(status, &body)),
    }
}

fn is_alike(held: Option<&Value>, asked: Option<&Value>) -> bool {
    let text = |value: Option<&Value>| value.filter(|value| **value != json!("")).cloned();
    text(held).unwrap_or_default() == text(asked).unwrap_or_default()
}

pub(crate) fn made_since(things: &[Value], step: &Step, at_ms: u64, by: &str) -> Vec<String> {
    let name = step.fields.get(by);
    let since = at_ms.saturating_sub(APART_MS);
    let named = things.iter().filter(|thing| is_alike(thing.get(by), name));
    let ids = named.filter_map(|thing| thing.get("id")?.as_str());
    ids.filter(|id| made_at(id).is_some_and(|made| made >= since))
        .map(ToString::to_string)
        .collect()
}

pub(crate) fn rest(remaining: Option<&str>, after: Option<&str>) -> Option<Duration> {
    let is_spent = remaining?.trim() == "0";
    let seconds: f64 = after?.trim().parse().ok()?;
    Duration::try_from_secs_f64(seconds)
        .ok()
        .filter(|_| is_spent)
}
