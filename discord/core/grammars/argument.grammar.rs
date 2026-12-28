use std::collections::BTreeMap;

use invocation::{Command, Flag, Group, Kind as Takes, Limit, Values, read_arguments};

use crate::converters::identity::is_digits;
use crate::resolvers::instruction::{
    ALONE, CREATE, DELETE, EDIT, JOINER, LIST, PURGE, RESUME, SHOW, UNDO, acts, fields_of, named_of, names, of_noun,
    Bound, bound_of, rows_of, tie_of,
};
use crate::types::argument::{Ask, Order, Within, Words};
use crate::types::field::{Field, Form};
use crate::types::kind::Kinds;
use crate::types::tie::Tie;

const CASCADE: &str = "cascade";
const DELETES: &str = "deletes";
const COMMA: char = ',';
const ID: &str = "id";
const TYPE: &str = "type";
const ENTRY: &str = "entry";
const APPLY: &str = "apply";
const DRY: &str = "dry";
const REASON: &str = "reason";
const GUILD: &str = "guild";
const PRETTY: &str = "pretty";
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

const fn flag<'held>(name: &'held str, kind: Takes<'held>, required: bool) -> Flag<'held> {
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

fn text(values: &Values<'_>, name: &str) -> Option<String> {
    values.text(name).map(ToString::to_string)
}

fn words(values: &Values<'_>, fields: &BTreeMap<&str, &Field>) -> Words {
    let given = fields.keys().filter_map(|name| {
        let switch = values.switch(name).map(|is_on| is_on.to_string());
        let word = switch.or_else(|| text(values, name))?;
        Some((name.to_string(), word))
    });
    given.collect()
}

fn within(values: &Values<'_>) -> Within {
    let named = values.text(DELETES).map(|ids| ids.split(COMMA));
    Within {
        is_taken: values.is_on(CASCADE),
        named: named
            .into_iter()
            .flatten()
            .map(ToString::to_string)
            .collect(),
    }
}

fn asked(act: &str, only: Option<&str>, values: &Values<'_>, fields: Words) -> Ask {
    let id = text(values, ID).unwrap_or_default();
    match act {
        CREATE => {
            let kind = text(values, TYPE).or(only.map(ToString::to_string));
            let kind = kind.unwrap_or_default();
            Ask::Create { kind, fields }
        }
        EDIT => Ask::Edit { id, fields },
        DELETE => Ask::Delete {
            id,
            within: within(values),
        },
        LIST => Ask::List { words: fields },
        PURGE => Ask::Purge { words: fields },
        SHOW => Ask::Show,
        _ => {
            let entry = values.number(ENTRY);
            match entry.and_then(|entry| u64::try_from(entry).ok()) {
                Some(entry) if act == RESUME => Ask::Resume { entry },
                entry => Ask::Undo { entry },
            }
        }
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
    only: Option<&'held str>,
    either: Vec<&'held str>,
    tie: Option<(&'held Tie, bool)>,
    bound: Option<Bound>,
}

fn parted(name: &str) -> (&str, &str) {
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
        UNDO | RESUME => flags.push(flag(
            ENTRY,
            Takes::Number {
                from: 0,
                to: i64::MAX,
            },
            act == RESUME,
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
    let needed = fields.keys().filter(|name| act == CREATE && is_needed(name));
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

pub fn read(kinds: &Kinds, given: &[String]) -> Result<Order, Vec<String>> {
    let unknown = |name: &str| {
        let known = names(kinds).join(", ");
        vec![format!("{name}: no command. The commands: {known}")]
    };
    let (name, rest) = given.split_first().ok_or_else(|| unknown("(nothing)"))?;
    let (noun, act) = parted(name);
    let shape = shape_of(kinds, name).ok_or_else(|| unknown(name))?;
    let mut flags = shape.flags.clone();
    if !shape.types.is_empty() {
        flags.push(flag(TYPE, Takes::Choice(&shape.types), true));
    }
    let mut groups = vec![Group {
        flags: &[APPLY, DRY],
        limit: Limit::Most,
    }];
    if act == LIST && !shape.either.is_empty() {
        groups.push(Group {
            flags: &shape.either,
            limit: Limit::Most,
        });
    }
    let command = Command {
        operands: &[],
        flags: &flags,
        groups: &groups,
    };
    let values = read_arguments(&command, rest)
        .map_err(|faults| faults.iter().map(ToString::to_string).collect::<Vec<_>>())?;
    let fields = words(&values, &shape.fields);
    let ask = match (shape.tie, shape.bound) {
        (Some((tie, is_set)), _) => Ask::Tie {
            name: tie.name.clone(),
            is_set,
            fields,
        },
        (None, Some(Bound::Ticket(is_open))) => Ask::Ticket {
            is_open,
            words: fields,
        },
        (None, Some(Bound::Reading)) => Ask::Read { words: fields },
        (None, Some(Bound::Layout)) => Ask::Compare { words: fields },
        (None, None) => asked(act, shape.only, &values, fields),
    };
    let switched = |name| values.switch(name);
    Ok(Order {
        name: name.clone(),
        noun: (!noun.is_empty()).then(|| noun.to_string()),
        ask,
        place: shape.place.and_then(|field| text(&values, &field.name)),
        applies: switched(APPLY).or_else(|| switched(DRY).map(|is_dry| !is_dry)),
        reason: text(&values, REASON),
        guild: text(&values, GUILD),
        is_pretty: values.is_on(PRETTY),
    })
}
