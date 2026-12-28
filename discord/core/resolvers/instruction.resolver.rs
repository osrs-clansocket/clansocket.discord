use std::collections::{BTreeMap, BTreeSet};

use crate::types::field::{Field, Moment};
use crate::types::kind::{Kind, Kinds};
use crate::types::tie::Tie;

const SERVER: &str = "{guild}";
const PLACE: char = '{';
pub(crate) const JOINER: char = ':';
pub(crate) const CREATE: &str = "create";
pub(crate) const EDIT: &str = "edit";
pub(crate) const DELETE: &str = "delete";
pub(crate) const LIST: &str = "list";
pub(crate) const PURGE: &str = "purge";
pub(crate) const SHOW: &str = "show";
pub(crate) const UNDO: &str = "undo";
pub(crate) const RESUME: &str = "resume";
pub(crate) const ABANDON: &str = "abandon";
pub(crate) const ALONE: [&str; 3] = [UNDO, RESUME, ABANDON];
const ACTS: [&str; 3] = [CREATE, EDIT, DELETE];
const SOLE: [&str; 2] = [EDIT, SHOW];

pub(crate) fn of_noun<'held>(kinds: &'held Kinds, noun: &str) -> Vec<&'held Kind> {
    let kinds = kinds.rows.iter();
    kinds.filter(|kind| kind.noun == noun).collect()
}

fn is_listed(kinds: &Kinds, kind: &Kind) -> bool {
    let routes = kinds.routes.get(&kind.routes);
    let is_free = |path: &str| !path.replace(SERVER, "").contains(PLACE);
    kind.place.is_some() || routes.is_some_and(|routes| is_free(routes.listed()))
}

pub(crate) fn acts(kinds: &Kinds, noun: &str) -> Vec<&'static str> {
    let Some(first) = of_noun(kinds, noun).into_iter().next() else {
        return Vec::new();
    };
    if first.sole {
        return SOLE.to_vec();
    }
    let mut acts = ACTS.to_vec();
    if is_listed(kinds, first) {
        acts.push(LIST);
    }
    if !first.purge.is_empty() {
        acts.push(PURGE);
    }
    acts
}

#[must_use]
pub fn names(kinds: &Kinds) -> Vec<String> {
    let mut seen = BTreeSet::new();
    let nouns = kinds.rows.iter().map(|kind| &kind.noun);
    let nouns = nouns.filter(|noun| seen.insert(*noun));
    let acts = nouns.flat_map(|noun| {
        let acts = acts(kinds, noun).into_iter();
        acts.map(move |act| format!("{noun}{JOINER}{act}"))
    });
    let ties = kinds.ties.iter();
    let ties = ties.flat_map(|tie| [tie.set.clone(), tie.clear.clone()]);
    let tickets = kinds.ticket.iter();
    let tickets = tickets.flat_map(|ticket| [ticket.open.clone(), ticket.close.clone()]);
    let layout = kinds.layout.iter().flat_map(|layout| &layout.commands);
    acts.chain(ties)
        .chain(tickets)
        .chain(kinds.readings.iter().map(|reading| reading.name.clone()))
        .chain(layout.map(|command| command.name.clone()))
        .chain(ALONE.map(ToString::to_string))
        .collect()
}

pub(crate) fn fields_of<'held>(
    kinds: &'held Kinds,
    alike: &[&'held Kind],
    act: &str,
) -> BTreeMap<&'held str, &'held Field> {
    let asked = |kind: &'held Kind| match act {
        LIST => kind.query.as_slice(),
        _ => kind.purge.as_slice(),
    };
    if act == LIST || act == PURGE {
        let rows = alike.iter().flat_map(|kind| kinds.rows(asked(kind)));
        return named_of(rows);
    }
    let fields = alike.iter().flat_map(|kind| kinds.fields_of(kind));
    let settable = fields.filter(|field| match act {
        CREATE => field.at != Moment::Edit,
        EDIT => field.at != Moment::Creation,
        _ => false,
    });
    named_of(settable)
}

pub(crate) fn tie_of<'held>(kinds: &'held Kinds, name: &str) -> Option<(&'held Tie, bool)> {
    let mut ties = kinds.ties.iter();
    let tie = ties.find(|tie| tie.set == name || tie.clear == name)?;
    Some((tie, tie.set == name))
}

pub(crate) fn rows_of<'held>(
    kinds: &'held Kinds,
    tie: &'held Tie,
    is_set: bool,
) -> BTreeMap<&'held str, &'held Field> {
    let body = if is_set { tie.fields.as_slice() } else { &[] };
    named_of(kinds.rows(&tie.places).chain(kinds.rows(body)))
}

pub(crate) fn named_of<'held>(
    rows: impl Iterator<Item = &'held Field>,
) -> BTreeMap<&'held str, &'held Field> {
    rows.map(|field| (field.name.as_str(), field)).collect()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Bound {
    Reading,
    Layout,
    Ticket(bool),
}

pub(crate) fn bound_of<'held>(kinds: &'held Kinds, name: &str) -> Option<(&'held [String], Bound)> {
    let mut readings = kinds.readings.iter();
    if let Some(reading) = readings.find(|reading| reading.name == name) {
        return Some((&reading.words, Bound::Reading));
    }
    let layout = kinds.layout.as_ref();
    if let Some(command) = layout.and_then(|layout| layout.command(name)) {
        return Some((&command.words, Bound::Layout));
    }
    let ticket = kinds.ticket.as_ref()?;
    if ticket.open == name {
        return Some((&ticket.asks, Bound::Ticket(true)));
    }
    (ticket.close == name).then_some((&ticket.ends, Bound::Ticket(false)))
}
