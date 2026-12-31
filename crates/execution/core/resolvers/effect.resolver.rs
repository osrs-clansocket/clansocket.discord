use std::collections::{BTreeMap, BTreeSet};

use crate::types::effect::{Change, Effect, Event, Outcome, Plan, Standing, VERSION};
use crate::types::fault::Fault;

const UNENDED: &str = "started, with no end on record";
const VERSIONED: &str = "its version is not the one this program reads";
const UNNAMED: &str = "an identity is empty";
const EMPTY: &str = "it names no effect";
const REPEATED: &str = "two effects share one identity";
const UNGROUNDED: &str = "an effect rests on one that does not come before it";
const REOPENED: &str = "a second opening";
const CLOSED: &str = "it follows the end of the change";
const UNKNOWN: &str = "it names no effect of the plan";
const REDONE: &str = "it starts an effect that is done";
const UNSTARTED: &str = "it ends an effect that was not started";

fn is_ungrounded(plan: &Plan) -> bool {
    let mut earlier = BTreeSet::new();
    plan.effects.iter().any(|effect| {
        let mut grounds = effect.grounds.iter().flatten();
        let missing = grounds.any(|ground| !earlier.contains(ground));
        earlier.insert(&effect.identity);
        missing
    })
}

pub(crate) fn admitted(plan: &Plan) -> Result<(), Fault> {
    let names: Vec<&str> = plan
        .effects
        .iter()
        .map(|effect| effect.identity.as_str())
        .collect();
    let apart: BTreeSet<&str> = names.iter().copied().collect();
    let faults = [
        (plan.version != VERSION, VERSIONED),
        (plan.identity.is_empty() || apart.contains(&""), UNNAMED),
        (names.is_empty(), EMPTY),
        (apart.len() != names.len(), REPEATED),
        (is_ungrounded(plan), UNGROUNDED),
    ];
    let found = faults.into_iter().find(|(broken, _)| *broken);
    found.map_or(Ok(()), |(_, says)| Err(Fault::Unplanned(says.to_string())))
}

impl Change {
    pub(crate) fn opened(plan: Plan) -> Self {
        Self {
            plan,
            standings: BTreeMap::new(),
            closed: None,
        }
    }

    pub(crate) fn is_grounded(&self, effect: &Effect) -> bool {
        let is_done = |name: &str| self.answer(name).is_some();
        if let Some(grounds) = &effect.grounds {
            return grounds.iter().all(|ground| is_done(ground));
        }
        let names = self.plan.effects.iter().map(|row| row.identity.as_str());
        let mut earlier = names.take_while(|name| *name != effect.identity);
        earlier.all(is_done)
    }

    fn placed(&mut self, effect: &str, standing: Standing) -> Result<(), &'static str> {
        let held = self.standing(effect);
        let known = self.plan.effects.iter().any(|row| row.identity == effect);
        let is_start = standing == Standing::Uncertain(UNENDED.to_string());
        let refused = [
            (!known, UNKNOWN),
            (is_start && matches!(held, Standing::Done(_)), REDONE),
            (
                !is_start && !matches!(held, Standing::Uncertain(_)),
                UNSTARTED,
            ),
        ];
        if let Some((_, says)) = refused.into_iter().find(|(broken, _)| *broken) {
            return Err(says);
        }
        self.standings.insert(effect.to_string(), standing);
        Ok(())
    }

    pub(crate) fn take(&mut self, event: &Event) -> Result<(), &'static str> {
        if self.closed.is_some() {
            return Err(CLOSED);
        }
        match event {
            Event::Opened { .. } => Err(REOPENED),
            Event::Started { effect } => {
                self.placed(effect, Standing::Uncertain(UNENDED.to_string()))
            }
            Event::Ended { effect, outcome } => {
                let standing = match outcome {
                    Outcome::Done { answer } => Standing::Done(answer.clone()),
                    Outcome::Failed { reason } => Standing::Failed(reason.clone()),
                    Outcome::Uncertain { reason } => Standing::Uncertain(reason.clone()),
                };
                self.placed(effect, standing)
            }
            Event::Settled { effect, answer } => {
                let found = answer.clone().map(Standing::Done);
                self.placed(effect, found.unwrap_or_default())
            }
            Event::Closed { reason } => {
                self.closed = Some(reason.clone());
                Ok(())
            }
        }
    }
}

pub(crate) fn folded(events: Vec<Event>) -> Result<Option<Change>, Fault> {
    let mut events = events.into_iter();
    let mut change = match events.next() {
        None => return Ok(None),
        Some(Event::Opened { plan }) => Change::opened(plan),
        Some(_) => return Err(Fault::Unopened),
    };
    admitted(&change.plan)?;
    for (at, event) in events.enumerate() {
        change.take(&event).map_err(|cause| Fault::Misplaced {
            line: at + 2,
            cause: cause.to_string(),
        })?;
    }
    Ok(Some(change))
}
