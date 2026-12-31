use serde_json::{Value, json};

use crate::builders::effect::plan;
use crate::builders::thread::{closed, greeted};
use crate::formatters::slug::slug;
use crate::resolvers::kind::declared;
use crate::types::kind::Kinds;
use crate::types::mutation::Part;
use crate::types::mutation_history::Entry;

type Failure = Box<dyn std::error::Error>;

const USER: &str = "100000000000000901";
const PLACE: &str = "100000000000000201";
const ID: &str = "100000000000000701";
const GUILD: &str = "100000000000000001";

fn kinds() -> Result<Kinds, Failure> {
    Ok(declared().map_err(|faults| format!("{faults:?}"))?)
}

fn closing(is_archived: bool, is_locked: bool, text: Option<&str>) -> Result<Vec<Part>, Failure> {
    let kinds = kinds()?;
    let ticket = kinds.ticket.as_ref().ok_or("no ticket")?;
    let kind = kinds.named("private-thread").ok_or("no thread")?;
    let held = json!({"id": ID, "archived": is_archived, "locked": is_locked});
    let held = held.as_object().ok_or("no object")?;
    let text = text.map(ToString::to_string);
    let parts = closed(&kinds, ticket, (kind, held), text.as_ref());
    Ok(parts.map_err(|faults| format!("{faults:?}"))?)
}

fn steps(parts: &[Part]) -> Vec<(Value, Value)> {
    let fields = parts.iter().map(|part| {
        let inverse = part.mutation.inverse.as_ref();
        let inverse = inverse.map(|step| json!(step.fields));
        (json!(part.mutation.step.fields), json!(inverse))
    });
    fields.collect()
}

#[test]
fn a_name_keeps_letters_and_digits_alone() {
    let rows = [
        ("API key: not working!", "api-key-not-working"),
        ("--A  b--", "a-b"),
        ("é", ""),
        ("", ""),
    ];
    for (name, expected) in rows {
        assert_eq!(slug(name), expected);
    }
}

#[test]
fn a_ticket_is_a_thread_with_its_member_and_a_greeting() -> Result<(), Failure> {
    let kinds = kinds()?;
    let ticket = kinds.ticket.as_ref().ok_or("no ticket")?;
    let topic = "Raids @everyone {user}";
    let parts = greeted(&kinds, ticket, (USER, topic, PLACE));
    let parts = parts.map_err(|faults| format!("{faults:?}"))?;
    let thread = &parts[0].mutation.step.fields;
    assert_eq!(thread["name"], json!("ticket-raids-everyone-user"));
    assert_eq!(thread["type"], json!(12));
    assert_eq!(thread["invitable"], json!(false));
    let greeting = &parts[2].mutation.step.fields;
    assert_eq!(
        greeting["allowed_mentions"],
        json!({"parse": [], "users": [USER]})
    );
    let text = greeting["content"].as_str().ok_or("no text")?;
    assert!(text.starts_with(&format!("<@{USER}>: opened ticket for **{topic}**")));
    let undo = parts[0].mutation.inverse.as_ref().ok_or("no inverse")?;
    assert_eq!(
        json!(undo.fields),
        json!({"locked": true, "archived": true})
    );
    let entry = Entry {
        at_ms: 1,
        command: "ticket:open".to_string(),
        reason: None,
        undoes: None,
        parts: parts.to_vec(),
    };
    let plan = plan(&kinds, &entry, GUILD).map_err(|fault| fault.to_string())?;
    let grounds: Vec<Option<Vec<String>>> = plan
        .effects
        .into_iter()
        .map(|effect| effect.grounds)
        .collect();
    let names = |rows: &[&str]| Some(rows.iter().map(ToString::to_string).collect());
    assert_eq!(
        grounds,
        [
            names(&[]),
            names(&["0.first"]),
            names(&["0.first", "1.first"])
        ]
    );
    Ok(())
}

#[test]
fn a_long_topic_ends_at_the_bound_and_an_empty_one_has_a_name() -> Result<(), Failure> {
    let kinds = kinds()?;
    let ticket = kinds.ticket.as_ref().ok_or("no ticket")?;
    for (topic, expected) in [
        ("x".repeat(90), format!("ticket-{}", "x".repeat(53))),
        ("!".to_string(), "ticket-untitled".to_string()),
    ] {
        let parts = greeted(&kinds, ticket, (USER, &topic, PLACE));
        let parts = parts.map_err(|faults| format!("{faults:?}"))?;
        assert_eq!(parts[0].mutation.step.fields["name"], json!(expected));
    }
    Ok(())
}

#[test]
fn a_closing_gives_back_each_former_state() -> Result<(), Failure> {
    let open = steps(&closing(false, false, None)?);
    assert_eq!(
        open,
        [
            (json!({"locked": true}), json!({"locked": false})),
            (json!({"archived": true}), json!({"archived": false})),
        ]
    );
    let locked = steps(&closing(false, true, None)?);
    assert_eq!(
        locked,
        [(json!({"archived": true}), json!({"archived": false}))]
    );
    let archived = steps(&closing(true, false, None)?);
    assert_eq!(
        archived,
        [
            (
                json!({"archived": false, "locked": true}),
                json!({"archived": true, "locked": false})
            ),
            (json!({"archived": true}), json!({"archived": false})),
        ]
    );
    assert_eq!(closing(true, true, None)?, Vec::new());
    Ok(())
}

#[test]
fn the_last_word_comes_ahead_of_the_closing() -> Result<(), Failure> {
    let parts = closing(true, true, Some("Resolved"))?;
    let said = &parts[0].mutation;
    assert_eq!(
        said.step.fields["content"],
        json!("Ticket closed: Resolved")
    );
    assert_eq!(said.step.fields["channel_id"], json!(ID));
    assert_eq!(said.inverse, None);
    let last = parts.last().ok_or("no part")?;
    assert_eq!(json!(last.mutation.step.fields), json!({"archived": true}));
    assert_eq!(last.grounds, [0, 1]);
    assert!(
        closing(false, false, Some("x"))?[0]
            .mutation
            .inverse
            .is_some()
    );
    Ok(())
}
