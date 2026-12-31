use std::collections::BTreeMap;

use invocation::{Flag, Kind as Takes};

use crate::converters::identity::is_digits;
use crate::resolvers::instruction::{
    ABANDON, ALONE, Bound, CREATE, DELETE, EDIT, JOINER, LIST, PURGE, RESUME, SHOW, UNDO, acts,
    bound_of, fields_of, named_of, of_noun, rows_of, tie_of,
};
use crate::types::field::{Field, Form};
use crate::types::kind::Kinds;
use crate::types::tie::Tie;

pub(crate) const CASCADE: &str = "cascade";
pub(crate) const DELETES: &str = "deletes";
pub(crate) const COMMA: char = ',';
pub(crate) const ID: &str = "id";
pub(crate) const ENTRY: &str = "entry";
pub(crate) const APPLY: &str = "apply";
pub(crate) const DRY: &str = "dry";
pub(crate) const REASON: &str = "reason";
pub(crate) const GUILD: &str = "guild";
pub(crate) const PRETTY: &str = "pretty";
const PLACED: [&str; 4] = [EDIT, DELETE, LIST, PURGE];

const DIGITS: Takes<'static> = Takes::Form {
    admits: is_digits,
    says: "an id of digits",
};
const WORD: Takes<'static> = Takes::Form {
    admits: |_| true,
    says: "a text",
};
const IDS: Takes<'static> = Takes::Form {
    admits: |word| word.split(COMMA).all(is_digits),
    says: "ids of digits with a comma between two",
};
const SHARED: [Flag<'static>; 5] = [
    flag(APPLY, Takes::Switch, false),
    flag(DRY, Takes::Switch, false),
    flag(REASON, Takes::Text, false),
    flag(GUILD, DIGITS, false),
    flag(PRETTY, Takes::Switch, false),
];

pub(crate) const fn flag<'held>(
    name: &'held str,
    kind: Takes<'held>,
    required: bool,
) -> Flag<'held> {
    Flag {
        name,
        kind,
        required,
    }
}

fn taken(field: &Field) -> Takes<'static> {
    match field.form {
        Form::Switch | Form::Bit(_) => Takes::Switch,
        _ => WORD,
    }
}

type Names = Vec<String>;

pub(crate) struct Shape<'held> {
    pub(crate) flags: Vec<Flag<'held>>,
    pub(crate) fields: BTreeMap<&'held str, &'held Field>,
    pub(crate) types: Vec<&'held str>,
    pub(crate) place: Option<&'held Field>,
    pub(crate) changes: bool,
    pub(crate) needed: Names,
    pub(crate) only: Option<&'held str>,
    pub(crate) either: Vec<&'held str>,
    pub(crate) tie: Option<(&'held Tie, bool)>,
    pub(crate) bound: Option<Bound>,
}

pub(crate) fn parted(name: &str) -> (&str, &str) {
    name.split_once(JOINER).unwrap_or(("", name))
}

pub(crate) fn shape_of<'held>(kinds: &'held Kinds, name: &str) -> Option<Shape<'held>> {
    let (noun, act) = parted(name);
    let alike = of_noun(kinds, noun);
    let is_known = if noun.is_empty() {
        ALONE.contains(&act)
    } else {
        acts(kinds, noun).contains(&act)
    };
    let tie = tie_of(kinds, name);
    let bound = bound_of(kinds, name);
    if !is_known && tie.is_none() && bound.is_none() {
        return None;
    }
    let fields = match (tie, bound) {
        (Some((tie, is_set)), _) => rows_of(kinds, tie, is_set),
        (None, Some((rows, _))) => named_of(kinds.rows(rows)),
        (None, None) => fields_of(kinds, &alike, act),
    };
    let is_bound = tie.is_some() || bound.is_some();
    let labels: Vec<&str> = alike.iter().map(|kind| kind.name.as_str()).collect();
    let is_sole = alike.iter().any(|kind| kind.sole);
    let either: Vec<&str> = alike
        .iter()
        .flat_map(|kind| kind.either.iter().map(String::as_str))
        .collect();
    let mut places = alike.iter().filter_map(|kind| kinds.place_of(kind));
    let place = places.next().filter(|_| PLACED.contains(&act));
    let mut flags = SHARED.to_vec();
    flags.extend(place.map(|field| flag(&field.name, DIGITS, true)));
    flags.extend(
        fields
            .values()
            .map(|row| flag(&row.name, taken(row), is_bound && row.required)),
    );
    match act {
        EDIT | DELETE if !is_sole => flags.push(flag(ID, DIGITS, true)),
        UNDO | RESUME | ABANDON => flags.push(flag(
            ENTRY,
            Takes::Number {
                from: 0,
                to: i64::MAX,
            },
            act != UNDO,
        )),
        _ => {}
    }
    if act == DELETE && alike.iter().any(|kind| kind.kept) {
        flags.push(flag(CASCADE, Takes::Switch, false));
        flags.push(flag(DELETES, IDS, false));
    }
    let bound = bound.map(|(_, bound)| bound);
    let only = labels.first().copied();
    let is_typed = act == CREATE && labels.len() > 1;
    let is_needed = |name: &str| {
        let mut alike = alike.iter();
        alike.all(|kind| {
            let mut own = kinds.fields_of(kind);
            own.any(|field| field.name == name && field.required)
        })
    };
    let needed = fields
        .keys()
        .filter(|name| act == CREATE && is_needed(name));
    let needed: Names = needed.map(ToString::to_string).collect();
    Some(Shape {
        flags,
        fields,
        types: if is_typed { labels } else { Vec::new() },
        place,
        changes: !matches!(act, LIST | SHOW) && bound != Some(Bound::Reading),
        needed,
        only,
        either,
        tie,
        bound,
    })
}
