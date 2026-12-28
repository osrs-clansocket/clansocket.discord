use execution::{Effect, Plan, Repeat, VERSION};

use crate::builders::request::{first, further, tied};
use crate::resolvers::identity::{made, settled};
use crate::types::fault::Fault;
use crate::types::kind::{Kind, Kinds};
use crate::types::mutation::{Act, Part, Step};
use crate::types::mutation_history::Entry;
use crate::types::tie::Tie;

const FIRST: &str = "first";
const FURTHER: &str = "further.";
const JOINER: char = '.';
const UNMADE: &str = "0";

#[must_use]
pub(crate) fn thing_of(part: usize) -> String {
    format!("{part}{JOINER}{FIRST}")
}

#[must_use]
pub fn place(effect: &str) -> Option<(usize, Option<usize>)> {
    let (part, call) = effect.split_once(JOINER)?;
    let part = part.parse().ok()?;
    if call == FIRST {
        return Some((part, None));
    }
    let at = call.strip_prefix(FURTHER)?.parse().ok()?;
    Some((part, Some(at)))
}

fn said(act: Act, kind: &Kind) -> String {
    let name = &kind.name;
    match act {
        Act::Create => format!("the {name} stands"),
        Act::Edit => format!("the {name} holds its new values"),
        Act::Delete => format!("the {name} is gone"),
    }
}

fn declared(reason: String) -> Fault {
    Fault::Declaration { reason }
}

fn grounds(at: usize, part: &Part, calls: &[Vec<String>]) -> Result<Vec<String>, Fault> {
    let mut found = Vec::new();
    for ground in &part.grounds {
        let earlier = calls.get(*ground).ok_or_else(|| {
            declared(format!(
                "part {at} rests on part {ground}, which comes later"
            ))
        })?;
        found.extend(earlier.iter().cloned());
    }
    Ok(found)
}

fn single(tie: &Tie, step: &Step, guild: &str) -> Result<(String, Repeat), Fault> {
    let path = tied(tie, step, guild)?.path;
    let name = &tie.name;
    Ok(match step.act {
        Act::Delete => (format!("the {name} is gone: {path}"), Repeat::Second),
        Act::Create | Act::Edit => (format!("the {name} stands: {path}"), Repeat::Same),
    })
}

fn named(step: &Step, id: Option<&String>) -> String {
    match (step.act, id) {
        (Act::Edit | Act::Delete, Some(id)) => format!(": {id}"),
        _ => String::new(),
    }
}

pub fn plan(kinds: &Kinds, entry: &Entry, guild: &str) -> Result<Plan, Fault> {
    let mut effects = Vec::new();
    let mut calls: Vec<Vec<String>> = Vec::new();
    for (at, part) in entry.parts.iter().enumerate() {
        let asked = &part.mutation.step;
        let rested = made(entry, |ground| {
            part.grounds.contains(&ground).then(|| UNMADE.to_string())
        });
        let step = settled(asked, &rested);
        if settled(asked, &made(entry, |_| Some(UNMADE.to_string()))) != step {
            return Err(declared(format!(
                "part {at} names a thing whose part it does not rest on"
            )));
        }
        let grounds = grounds(at, part, &calls)?;
        if let Some(tie) = kinds.tied(&step.kind) {
            let (says, repeat) = single(tie, &step, guild)?;
            effects.push(Effect {
                identity: thing_of(at),
                says,
                repeat,
                grounds: Some(grounds),
            });
            calls.push(vec![thing_of(at)]);
            continue;
        }
        let kind = kinds.named(&step.kind);
        let kind = kind.ok_or_else(|| declared(format!("no kind {}", step.kind)))?;
        let mut own = Vec::new();
        if first(kinds, kind, &step, guild)?.is_some() {
            own.push(thing_of(at));
            effects.push(Effect {
                identity: thing_of(at),
                says: format!("{}{}", said(step.act, kind), named(&step, step.id.as_ref())),
                repeat: match step.act {
                    Act::Create | Act::Delete => Repeat::Second,
                    Act::Edit => Repeat::Same,
                },
                grounds: Some(grounds.clone()),
            });
        }
        let mut under = grounds;
        if step.act == Act::Create {
            under.push(thing_of(at));
        }
        let id = step.id.as_deref().unwrap_or(UNMADE);
        for (call, request) in further(kind, &step, guild, id)?.iter().enumerate() {
            let identity = format!("{at}{JOINER}{FURTHER}{call}");
            own.push(identity.clone());
            effects.push(Effect {
                identity,
                says: format!("the {} is set at {}", kind.name, request.path),
                repeat: Repeat::Same,
                grounds: Some(under.clone()),
            });
        }
        calls.push(own);
    }
    Ok(Plan {
        version: VERSION,
        identity: entry.at_ms.to_string(),
        purpose: entry.command.clone(),
        effects,
    })
}
