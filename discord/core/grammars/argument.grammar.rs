use std::collections::{BTreeMap, BTreeSet};

use invocation::{Command, Flag, Group, Kind as Takes, Limit, Values, read_arguments};

use crate::converters::field::is_digits;
use crate::types::argument::{Ask, Order, Within, Words};
use crate::types::field::{Field, Form, Moment};
use crate::types::kind::{Kind, Kinds};
use crate::types::tie::Tie;

const SERVER: &str = "{guild}";
const PLACE: char = '{';
const JOINER: char = ':';
const CREATE: &str = "create";
const EDIT: &str = "edit";
const DELETE: &str = "delete";
const LIST: &str = "list";
const CASCADE: &str = "cascade";
const DELETES: &str = "deletes";
const COMMA: char = ',';
const ACTS: [&str; 4] = [CREATE, EDIT, DELETE, LIST];
const UNDO: &str = "undo";
const RESUME: &str = "resume";
const ALONE: [&str; 2] = [UNDO, RESUME];
const ID: &str = "id";
const TYPE: &str = "type";
const ENTRY: &str = "entry";
const APPLY: &str = "apply";
const DRY: &str = "dry";
const REASON: &str = "reason";
const GUILD: &str = "guild";
const PRETTY: &str = "pretty";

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

fn of_noun<'held>(kinds: &'held Kinds, noun: &str) -> Vec<&'held Kind> {
    let kinds = kinds.kinds.iter();
    kinds.filter(|kind| kind.noun == noun).collect()
}

fn is_listed(kinds: &Kinds, noun: &str) -> bool {
    let mut alike = of_noun(kinds, noun).into_iter();
    let routes = alike.next().and_then(|kind| kinds.routes.get(&kind.routes));
    routes.is_some_and(|routes| !routes.listed().replace(SERVER, "").contains(PLACE))
}

#[must_use]
pub fn names(kinds: &Kinds) -> Vec<String> {
    let mut seen = BTreeSet::new();
    let nouns = kinds.kinds.iter().map(|kind| &kind.noun);
    let nouns = nouns.filter(|noun| seen.insert(*noun));
    let acts = nouns.flat_map(|noun| {
        let is_listed = is_listed(kinds, noun);
        let acts = ACTS.into_iter();
        let acts = acts.filter(move |act| *act != LIST || is_listed);
        acts.map(move |act| format!("{noun}{JOINER}{act}"))
    });
    let ties = kinds.ties.iter();
    let ties = ties.flat_map(|tie| [tie.set.clone(), tie.clear.clone()]);
    acts.chain(ties)
        .chain(ALONE.map(ToString::to_string))
        .collect()
}

fn fields_of<'held>(
    kinds: &'held Kinds,
    alike: &[&'held Kind],
    act: &str,
) -> BTreeMap<&'held str, &'held Field> {
    let fields = alike.iter().flat_map(|kind| kinds.fields_of(kind));
    let settable = fields.filter(|field| match act {
        CREATE => field.at != Moment::Edit,
        EDIT => field.at != Moment::Creation,
        _ => false,
    });
    settable.map(|field| (field.name.as_str(), field)).collect()
}

fn tie_of<'held>(kinds: &'held Kinds, name: &str) -> Option<(&'held Tie, bool)> {
    let mut ties = kinds.ties.iter();
    let tie = ties.find(|tie| tie.set == name || tie.clear == name)?;
    Some((tie, tie.set == name))
}

fn rows_of<'held>(
    kinds: &'held Kinds,
    tie: &'held Tie,
    is_set: bool,
) -> BTreeMap<&'held str, &'held Field> {
    let body = if is_set { tie.fields.as_slice() } else { &[] };
    let rows = kinds.rows(&tie.places).chain(kinds.rows(body));
    rows.map(|field| (field.name.as_str(), field)).collect()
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
        LIST => Ask::List,
        _ => {
            let entry = values.number(ENTRY);
            match entry.and_then(|entry| u64::try_from(entry).ok()) {
                Some(entry) if act == RESUME => Ask::Resume { entry },
                entry => Ask::Undo { entry },
            }
        }
    }
}

pub fn read(kinds: &Kinds, given: &[String]) -> Result<Order, Vec<String>> {
    let unknown = |name: &str| {
        let known = names(kinds).join(", ");
        vec![format!("{name}: no command. The commands: {known}")]
    };
    let (name, rest) = given.split_first().ok_or_else(|| unknown("(nothing)"))?;
    let (noun, act) = name.split_once(JOINER).unwrap_or(("", name));
    let alike = of_noun(kinds, noun);
    let is_known = if noun.is_empty() {
        ALONE.contains(&act)
    } else {
        !alike.is_empty()
            && (ACTS.contains(&act) && act != LIST || act == LIST && is_listed(kinds, noun))
    };
    let tie = tie_of(kinds, name);
    if !is_known && tie.is_none() {
        return Err(unknown(name));
    }
    let fields = match tie {
        Some((tie, is_set)) => rows_of(kinds, tie, is_set),
        None => fields_of(kinds, &alike, act),
    };
    let labels: Vec<&str> = alike.iter().map(|kind| kind.name.as_str()).collect();
    let mut flags = SHARED.to_vec();
    flags.extend(
        fields
            .values()
            .map(|row| flag(&row.name, taken(row), tie.is_some() && row.required)),
    );
    match act {
        CREATE if labels.len() > 1 => flags.push(flag(TYPE, Takes::Choice(&labels), true)),
        EDIT | DELETE => flags.push(flag(ID, DIGITS, true)),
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
    let command = Command {
        operands: &[],
        flags: &flags,
        groups: &[Group {
            flags: &[APPLY, DRY],
            limit: Limit::Most,
        }],
    };
    let values = read_arguments(&command, rest)
        .map_err(|faults| faults.iter().map(ToString::to_string).collect::<Vec<_>>())?;
    let fields = words(&values, &fields);
    let ask = match tie {
        Some((tie, is_set)) => Ask::Tie {
            name: tie.name.clone(),
            is_set,
            fields,
        },
        None => asked(act, labels.first().copied(), &values, fields),
    };
    let switched = |name| values.switch(name);
    Ok(Order {
        name: name.clone(),
        noun: (!noun.is_empty()).then(|| noun.to_string()),
        ask,
        applies: switched(APPLY).or_else(|| switched(DRY).map(|is_dry| !is_dry)),
        reason: text(&values, REASON),
        guild: text(&values, GUILD),
        is_pretty: values.is_on(PRETTY),
    })
}
