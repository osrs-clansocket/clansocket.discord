use serde_json::{Map, Value, json};

use crate::builders::mutation::{admitted, create, step};
use crate::builders::tie::proposed;
use crate::formatters::slug::slug;
use crate::types::argument::Words;
use crate::types::fault::Fault;
use crate::types::kind::{Kind, Kinds};
use crate::types::mutation::{Act, Mutation, Part, Step};
use crate::types::thread::Ticket;
use crate::types::tie::Tie;

const UNMADE: &str = "10000000000000000";
const MENTIONS: &str = "allowed_mentions";
const ARCHIVED: &str = "archived";
const THREAD: &str = "{thread}";
const LOCKED: &str = "locked";

fn missing(name: &str) -> Vec<Fault> {
    vec![Fault::Declaration {
        reason: format!("no kind {name}"),
    }]
}

fn shut(kind: &Kind, id: Option<String>, rows: &[(&str, bool)]) -> Step {
    let rows = rows.iter();
    Step {
        fields: rows
            .map(|(key, is)| ((*key).to_string(), json!(is)))
            .collect(),
        ..step(Act::Edit, kind, id)
    }
}

#[must_use]
pub fn opened(kind: &Kind, mut mutation: Mutation, held: &Map<String, Value>) -> Vec<Part> {
    let key = kind.shut.as_ref();
    let is_shut = |key: &&String| held.get(*key) == Some(&json!(true));
    let is_kept = |key: &&String| !mutation.step.fields.contains_key(*key);
    let Some(key) = key.filter(is_shut).filter(is_kept) else {
        return vec![mutation.into()];
    };
    let turned = |is_on: bool| shut(kind, mutation.step.id.clone(), &[(key, is_on)]);
    let closing = Mutation {
        step: turned(true),
        inverse: Some(turned(false)),
        lost: Vec::new(),
    };
    mutation.step.fields.insert(key.clone(), json!(false));
    if let Some(inverse) = &mut mutation.inverse {
        inverse.fields.insert(key.clone(), json!(true));
    }
    vec![
        mutation.into(),
        Part {
            mutation: closing,
            grounds: vec![0],
            replaces: None,
            names: None,
        },
    ]
}

fn message(kinds: &Kinds, ticket: &Ticket, id: &str, text: &str) -> Result<Mutation, Vec<Fault>> {
    let kind = kinds.named(&ticket.message);
    let kind = kind.ok_or_else(|| missing(&ticket.message))?;
    let words = [("channel", id), ("content", text)];
    let words = words.map(|(name, word)| (name.to_string(), word.to_string()));
    create(kinds, kind, &Words::from(words))
}

fn member<'held>(kinds: &'held Kinds, ticket: &Ticket) -> Result<&'held Tie, Vec<Fault>> {
    let tie = kinds.tied(&ticket.member);
    tie.ok_or_else(|| missing(&ticket.member))
}

pub(crate) fn ahead(kinds: &Kinds, ticket: &Ticket) -> Result<Tie, Vec<Fault>> {
    let tie = member(kinds, ticket)?;
    let needs = tie.needs.iter().filter(|need| !need.path.contains(THREAD));
    Ok(Tie {
        needs: needs.cloned().collect(),
        ..tie.clone()
    })
}

pub(crate) fn greeted(
    kinds: &Kinds,
    ticket: &Ticket,
    (user, topic, channel): (&str, &str, &str),
) -> Result<[Part; 3], Vec<Fault>> {
    let kind = kinds.named(&ticket.thread);
    let kind = kind.ok_or_else(|| missing(&ticket.thread))?;
    let name = Some(slug(topic)).filter(|name| !name.is_empty());
    let name = name.unwrap_or_else(|| ticket.unnamed.clone());
    let name: String = ticket
        .prefix
        .chars()
        .chain(name.chars())
        .take(ticket.most)
        .collect();
    let mut words = ticket.with.clone();
    words.insert("parent".to_string(), channel.to_string());
    words.insert("name".to_string(), name);
    let mut thread = create(kinds, kind, &words)?;
    thread.inverse = Some(shut(kind, None, &[(LOCKED, true), (ARCHIVED, true)]));
    let places = [("thread", UNMADE), ("user", user)];
    let places: Map<String, Value> = places
        .map(|(key, id)| (key.to_string(), json!(id)))
        .into_iter()
        .collect();
    let joined = proposed(kinds, member(kinds, ticket)?, true, &places, None);
    let mut joined = joined.ok_or_else(|| missing(&ticket.member))?;
    joined.inverse = None;
    let text = ticket
        .greets
        .replace("{user}", user)
        .replace("{topic}", topic);
    let mut greeting = message(kinds, ticket, UNMADE, &text)?;
    let mentions = json!({"parse": [], "users": [user]});
    greeting.step.fields.insert(MENTIONS.to_string(), mentions);
    greeting.inverse = None;
    let resting = |mutation, grounds| Part {
        mutation,
        grounds,
        replaces: None,
        names: None,
    };
    Ok([
        Part {
            mutation: thread,
            grounds: Vec::new(),
            replaces: Some(UNMADE.to_string()),
            names: None,
        },
        resting(joined, vec![0]),
        resting(greeting, vec![0, 1]),
    ])
}

pub(crate) fn closed(
    kinds: &Kinds,
    ticket: &Ticket,
    (kind, held): (&Kind, &Map<String, Value>),
    text: Option<&String>,
) -> Result<Vec<Part>, Vec<Fault>> {
    let id = admitted(kind, held)?;
    let is_on = |key: &str| held.get(key) == Some(&json!(true));
    let (is_archived, is_locked) = (is_on(ARCHIVED), is_on(LOCKED));
    if is_archived && is_locked && text.is_none() {
        return Ok(Vec::new());
    }
    let mut parts: Vec<Part> = Vec::new();
    if let Some(text) = text {
        let text = ticket.closes.replace("{message}", text);
        let mut said = message(kinds, ticket, &id, &text)?;
        said.inverse = said.inverse.filter(|_| !is_archived);
        parts.push(said.into());
    }
    let turned = |rows: &[(&str, bool)]| shut(kind, Some(id.clone()), rows);
    let mut then = |step: Step, inverse: Step| {
        let grounds = (0..parts.len()).collect();
        parts.push(Part {
            mutation: Mutation {
                step,
                inverse: Some(inverse),
                lost: Vec::new(),
            },
            grounds,
            replaces: None,
            names: None,
        });
    };
    if is_archived {
        then(
            turned(&[(ARCHIVED, false), (LOCKED, true)]),
            turned(&[(LOCKED, is_locked), (ARCHIVED, true)]),
        );
    } else if !is_locked {
        then(turned(&[(LOCKED, true)]), turned(&[(LOCKED, false)]));
    }
    then(turned(&[(ARCHIVED, true)]), turned(&[(ARCHIVED, false)]));
    Ok(parts)
}
