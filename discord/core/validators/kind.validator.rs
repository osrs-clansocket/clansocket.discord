use std::collections::BTreeSet;

use crate::types::fault::Fault;
use crate::types::field::{Field, Form};
use crate::types::kind::{Kind, Kinds, VERSION};
use crate::validators::tie;

fn refused(reason: String) -> Fault {
    Fault::Declaration { reason }
}

fn formed(row: &str, form: &Form, faults: &mut Vec<Fault>) {
    let is_reversed = match form {
        Form::Text { least, most, .. } => least > most,
        Form::Number { least, most } => least > most,
        _ => false,
    };
    if is_reversed {
        faults.push(refused(format!("{row}: least is above most")));
    }
    match form {
        Form::Record { fields, .. } => nested(row, fields, faults),
        Form::Records {
            by,
            takes,
            disjoint,
            fields,
            ..
        } => {
            nested(row, fields, faults);
            let keys: BTreeSet<&String> = fields
                .iter()
                .filter_map(|field| field.key.as_ref())
                .collect();
            for key in [by].into_iter().chain(takes).chain(disjoint) {
                if !keys.contains(key) {
                    faults.push(refused(format!("{row}: no part has the key {key}")));
                }
            }
        }
        _ => {}
    }
}

fn nested(row: &str, fields: &[Field], faults: &mut Vec<Fault>) {
    for field in fields {
        let row = format!("{row}.{}", field.name);
        if field.key.is_none() && !matches!(field.form, Form::Record { .. }) {
            faults.push(refused(format!("{row}: it has no key")));
        }
        formed(&row, &field.form, faults);
    }
}

fn whole(kinds: &Kinds, kind: &Kind, faults: &mut Vec<Fault>) {
    if !kinds.routes.contains_key(&kind.routes) {
        let routes = &kind.routes;
        faults.push(refused(format!("{}: no routes {routes}", kind.name)));
    }
    let mut names = BTreeSet::new();
    for row in &kind.fields {
        match kinds.fields.get(row) {
            None => faults.push(refused(format!("{}: no field {row}", kind.name))),
            Some(field) if !names.insert(&field.name) => {
                faults.push(refused(format!("{}: two fields {}", kind.name, field.name)));
            }
            Some(_) => {}
        }
    }
    let keys: BTreeSet<&String> = kinds
        .fields_of(kind)
        .filter_map(|field| field.key.as_ref())
        .collect();
    for key in kind.apart.keys().filter(|key| !keys.contains(key)) {
        faults.push(refused(format!("{}: a call for no field {key}", kind.name)));
    }
    let pictures: BTreeSet<&String> = kinds
        .fields_of(kind)
        .filter(|field| field.form == Form::Picture)
        .filter_map(|field| field.key.as_ref())
        .collect();
    for key in kind.images.keys().filter(|key| !pictures.contains(key)) {
        faults.push(refused(format!("{}: {key} holds no picture", kind.name)));
    }
    let gathered = kind.gathers.iter().map(|gather| &gather.key);
    for key in gathered.filter(|key| !keys.contains(key)) {
        faults.push(refused(format!(
            "{}: a reading for no field {key}",
            kind.name
        )));
    }
    let placed = kind.place.iter().chain(&kind.some);
    for key in placed.filter(|key| !keys.contains(key)) {
        faults.push(refused(format!("{}: no field sets {key}", kind.name)));
    }
    let words = kind.query.iter().chain(&kind.purge);
    for row in words.filter(|row| !kinds.fields.contains_key(*row)) {
        faults.push(refused(format!("{}: no field {row}", kind.name)));
    }
    if kind.ground.is_some() == kind.looks.is_empty() {
        let name = &kind.name;
        faults.push(refused(format!(
            "{name}: a ground and a look need each other"
        )));
    }
}

pub(crate) fn checked(kinds: Kinds) -> Result<Kinds, Vec<Fault>> {
    let mut faults = Vec::new();
    if kinds.version != VERSION {
        faults.push(refused(format!(
            "version {} where {VERSION} is known",
            kinds.version
        )));
    }
    for (name, bit) in &kinds.rights {
        if *bit >= u64::BITS {
            faults.push(refused(format!("{name}: no bit {bit}")));
        }
    }
    for (row, field) in &kinds.fields {
        if field.key.is_none() {
            faults.push(refused(format!("{row}: it has no key")));
        }
        formed(row, &field.form, &mut faults);
    }
    let mut names = BTreeSet::new();
    let mut codes = BTreeSet::new();
    for kind in &kinds.rows {
        let mut is_free = |code: i64| match kind.under.as_slice() {
            [] => codes.insert((code, None)),
            under => under.iter().all(|place| codes.insert((code, Some(*place)))),
        };
        let is_new = names.insert(&kind.name) && kind.code.is_none_or(&mut is_free);
        if !is_new {
            faults.push(refused(format!(
                "{}: a second kind of its name or type",
                kind.name
            )));
        }
        whole(&kinds, kind, &mut faults);
    }
    for tie in &kinds.ties {
        if !names.insert(&tie.name) {
            faults.push(refused(format!("{}: a second kind of its name", tie.name)));
        }
        faults.extend(tie::faults(&kinds, tie));
    }
    if faults.is_empty() {
        Ok(kinds)
    } else {
        Err(faults)
    }
}
