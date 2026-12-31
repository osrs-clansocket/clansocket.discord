use std::fs::File;
use std::path::Path;

use durability::{Holder, append_line, holder};

use crate::readers::effect::read;
use crate::resolvers::effect::admitted;
use crate::types::effect::{
    Change, Effect, Event, Outcome, Plan, Reading, Repeat, Standing, WHOLE,
};
use crate::types::fault::Fault;

const HERE: &str = ".";

pub trait Service {
    fn make(&mut self, effect: &Effect, change: &Change) -> Outcome;
    fn read(&mut self, effect: &Effect, change: &Change) -> Reading;
}

fn claimed(record: &Path) -> Result<Option<File>, Fault> {
    let folder = record
        .parent()
        .filter(|folder| !folder.as_os_str().is_empty())
        .unwrap_or(Path::new(HERE));
    match holder(folder)? {
        Holder::Live => Err(Fault::Taken),
        Holder::Departed(claim) => Ok(claim),
    }
}

fn written(record: &Path, event: &Event) -> Result<(), Fault> {
    let line = serde_json::to_string(event).map_err(Fault::Written)?;
    append_line(record, &line, |line| {
        serde_json::from_str::<Event>(line).is_ok()
    })?;
    Ok(())
}

fn taken(record: &Path, change: &mut Change, event: &Event) -> Result<(), Fault> {
    let mut next = change.clone();
    next.take(event).map_err(|cause| Fault::Misplaced {
        line: 0,
        cause: cause.to_string(),
    })?;
    written(record, event)?;
    *change = next;
    Ok(())
}

fn settled(
    record: &Path,
    change: &mut Change,
    effect: &Effect,
    service: &mut impl Service,
) -> Result<bool, Fault> {
    let answer = match service.read(effect, change) {
        Reading::Unknown => return Ok(false),
        Reading::Present { answer } => Some(answer),
        Reading::Absent => None,
    };
    let effect = effect.identity.clone();
    taken(record, change, &Event::Settled { effect, answer })?;
    Ok(true)
}

fn made(
    record: &Path,
    change: &mut Change,
    effect: &Effect,
    service: &mut impl Service,
) -> Result<(), Fault> {
    let name = || effect.identity.clone();
    taken(record, change, &Event::Started { effect: name() })?;
    let outcome = service.make(effect, change);
    let ended = Event::Ended {
        effect: name(),
        outcome,
    };
    taken(record, change, &ended)
}

fn attempted(
    record: &Path,
    change: &mut Change,
    effect: &Effect,
    service: &mut impl Service,
) -> Result<(), Fault> {
    let name = effect.identity.as_str();
    let is_uncertain = |change: &Change| matches!(change.standing(name), Standing::Uncertain(_));
    if is_uncertain(change)
        && !settled(record, change, effect, service)?
        && effect.repeat == Repeat::Second
    {
        return Ok(());
    }
    if change.answer(name).is_none() {
        made(record, change, effect, service)?;
        if is_uncertain(change) {
            settled(record, change, effect, service)?;
        }
    }
    Ok(())
}

pub fn run(record: &Path, plan: &Plan, service: &mut impl Service) -> Result<Change, Fault> {
    admitted(plan)?;
    let _claim = claimed(record)?;
    let mut change = if let Some(change) = read(record)? {
        change
    } else {
        let plan = plan.clone();
        written(record, &Event::Opened { plan: plan.clone() })?;
        Change::opened(plan)
    };
    if change.plan != *plan {
        return Err(Fault::Other {
            held: change.plan.identity,
            asked: plan.identity.clone(),
        });
    }
    if change.closed().is_some() {
        return Ok(change);
    }
    for effect in &plan.effects {
        if change.is_grounded(effect) {
            attempted(record, &mut change, effect, service)?;
        }
    }
    if !change.left().is_empty() {
        return Ok(change);
    }
    let reason = WHOLE.to_string();
    taken(record, &mut change, &Event::Closed { reason })?;
    Ok(change)
}

pub fn close(record: &Path, reason: &str) -> Result<Change, Fault> {
    let _claim = claimed(record)?;
    let mut change = read(record)?.ok_or(Fault::Unopened)?;
    let reason = reason.to_string();
    taken(record, &mut change, &Event::Closed { reason })?;
    Ok(change)
}
