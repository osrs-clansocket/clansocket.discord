use std::collections::BTreeMap;

use invocation::{Command, Group, Kind as Takes, Limit, Values, read_arguments};

use crate::grammars::instruction::{
    APPLY, CASCADE, COMMA, DELETES, DRY, ENTRY, GUILD, ID, PRETTY, REASON, flag, parted, shape_of,
};
use crate::resolvers::instruction::{
    ABANDON, Bound, CREATE, DELETE, EDIT, LIST, PURGE, RESUME, SHOW, names,
};
use crate::types::argument::{Ask, Order, Within, Words};
use crate::types::field::Field;
use crate::types::kind::Kinds;

const TYPE: &str = "type";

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
                Some(entry) if act == ABANDON => Ask::Abandon { entry },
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
