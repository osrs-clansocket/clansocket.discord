use serde_json::{Map, Value, json};

use crate::converters::history::{past, renamed};
use crate::converters::identity::read_whole_stamp;
use crate::grammars::argument::read;
use crate::resolvers::instruction::names;
use crate::resolvers::kind::declared;
use crate::types::argument::Ask;
use durability::stamped;

type Failure = Box<dyn std::error::Error>;

fn words(command: &str, name: &str, words: &Value) -> Result<Vec<String>, Failure> {
    let kinds = declared().map_err(|faults| format!("{faults:?}"))?;
    let words: Map<String, Value> = words.as_object().ok_or("no object")?.clone();
    Ok(renamed(&kinds.former, command, name, &words))
}

#[test]
fn a_time_is_read_as_it_was_written() {
    assert_eq!(read_whole_stamp("1970-01-01T00:00:00.000Z"), Some(0));
    assert_eq!(
        read_whole_stamp("2016-04-30T11:18:25.796Z"),
        Some(1_462_015_105_796)
    );
    for at_ms in [951_782_399_999, 951_782_400_000, 1_709_251_199_001] {
        assert_eq!(read_whole_stamp(&stamped(at_ms)), Some(at_ms));
    }
    for text in [
        "",
        "2026-02-30T00:00:00.000Z",
        "2026-13-01T00:00:00.000Z",
        "2026-01-01T00:00:00Z",
        "2026-00-01T00:00:00.000Z",
        "2026-01-00T00:00:00.000Z",
    ] {
        assert_eq!(read_whole_stamp(text), None, "{text}");
    }
}

#[test]
fn a_former_line_gives_its_inverse_and_what_it_undid() -> Result<(), Failure> {
    let line = json!({
        "ts": "1970-01-01T00:00:01.000Z", "verb": "role:position", "via": "apply", "plan": {},
        "inverse": {"verb": "role:position", "args": {"id": "1", "position": 3}}
    });
    let read = past(&line.to_string())?;
    assert_eq!((read.at_ms, read.command.as_str()), (1000, "role:position"));
    let (name, args) = read.inverse.ok_or("no inverse")?;
    assert_eq!((name.as_str(), args.len()), ("role:position", 2));
    let line = json!({
        "ts": "1970-01-01T00:00:02.000Z", "verb": "undo", "plan": {"undoOf": {"ts": "1970-01-01T00:00:01.000Z"}},
        "inverse": null
    });
    let read = past(&line.to_string())?;
    assert_eq!((read.inverse, read.undoes), (None, Some(1000)));
    assert!(past(r#"{"verb":"undo"}"#).is_err());
    assert!(past("{").is_err());
    Ok(())
}

#[test]
fn a_renamed_command_keeps_its_meaning() -> Result<(), Failure> {
    let rows = [
        (
            "guild:set",
            "guild:set",
            json!({"description": "a = b"}),
            "guild:edit --description=a = b",
        ),
        (
            "role:position",
            "role:position",
            json!({"id": "1", "position": 3}),
            "role:edit --id=1 --position=3",
        ),
        (
            "thread:lock",
            "thread:lock",
            json!({"id": "1", "unlock": true}),
            "thread:edit --id=1 --locked=false",
        ),
        (
            "ticket:close",
            "thread:archive",
            json!({"id": "1", "unarchive": true}),
            "thread:edit --id=1 --archived=false",
        ),
        (
            "thread:pin",
            "thread:unpin",
            json!({"id": "1"}),
            "thread:edit --id=1 --pinned=false",
        ),
        (
            "thread:create",
            "channel:delete",
            json!({"id": "1"}),
            "thread:delete --id=1",
        ),
        (
            "channel:create",
            "channel:delete",
            json!({"id": "1"}),
            "channel:delete --id=1",
        ),
        (
            "role:assign",
            "role:assign",
            json!({"member": "1", "role": "2", "add": false}),
            "role:unassign --member=1 --role=2",
        ),
        (
            "role:assign",
            "role:assign",
            json!({"member": "1", "role": "2", "add": true}),
            "role:assign --member=1 --role=2",
        ),
        (
            "ticket:open",
            "ticket:close",
            json!({"threadId": "1", "reason": "x"}),
            "ticket:close --id=1",
        ),
        (
            "channel:edit",
            "channel:edit",
            json!({"id": "1", "topic": null, "nsfw": false}),
            "channel:edit --id=1 --nsfw=false",
        ),
    ];
    for (command, name, args, expected) in rows {
        assert_eq!(words(command, name, &args)?.join(" "), expected);
    }
    Ok(())
}

#[test]
fn an_empty_former_text_is_read_as_a_cleared_one() -> Result<(), Failure> {
    let kinds = declared().map_err(|faults| format!("{faults:?}"))?;
    let words = words("guild:set", "guild:set", &json!({"description": ""}))?;
    assert_eq!(words, ["guild:edit", "--description="]);
    let order = read(&kinds, &words).map_err(|faults| faults.join("; "))?;
    let Ask::Edit { fields, .. } = order.ask else {
        return Err("no edit".into());
    };
    assert_eq!(fields.get("description").map(String::as_str), Some(""));
    Ok(())
}

#[test]
fn each_renaming_leads_to_a_command_that_stands() -> Result<(), Failure> {
    let kinds = declared().map_err(|faults| format!("{faults:?}"))?;
    let known = names(&kinds);
    for row in &kinds.former {
        assert!(known.contains(&row.to), "{row:?}");
    }
    Ok(())
}
