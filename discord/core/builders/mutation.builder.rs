use std::collections::BTreeMap;

use serde_json::{Map, Value, json};

use crate::converters::field::converted;
use crate::converters::image::is_encoded;
use crate::rules::field::{former, restored};
use crate::types::fault::Fault;
use crate::types::field::{Field, Moment};
use crate::types::kind::{Kind, Kinds};
use crate::types::mutation::{Act, Mutation, Part, Step};

const ID: &str = "id";
const TYPE: &str = "type";

pub type Asked = BTreeMap<String, String>;

pub(crate) fn step(act: Act, kind: &Kind, id: Option<String>) -> Step {
    Step {
        act,
        kind: kind.name.clone(),
        id,
        fields: Map::new(),
        apart: Map::new(),
    }
}

pub(crate) fn set(kind: &Kind, step: &mut Step, field: &Field, value: Value) {
    if let Some(key) = &field.key {
        let place = if kind.apart.contains_key(key) {
            &mut step.apart
        } else {
            &mut step.fields
        };
        place.insert(key.clone(), value);
    }
}

pub(crate) fn loss(kind: &Kind, field: &Field, held: &Map<String, Value>) -> Option<String> {
    let row = kind
        .lost
        .iter()
        .find(|loss| Some(&loss.key) == field.key.as_ref());
    match former(field, held) {
        None => Some(format!("{}, as the reading did not give it", field.name)),
        Some(value) => row
            .filter(|_| !value.is_null() && !value.as_str().is_some_and(is_encoded))
            .map(|loss| loss.says.clone()),
    }
}

fn gathered<'held>(
    kinds: &'held Kinds,
    kind: &'held Kind,
    held: &Map<String, Value>,
    asked: &Asked,
) -> Result<Vec<(&'held Field, Value)>, Vec<Fault>> {
    let mut faults = Vec::new();
    let mut values = Vec::new();
    for (name, word) in asked {
        let Some(field) = kinds.fields_of(kind).find(|field| &field.name == name) else {
            faults.push(Fault::Unknown {
                kind: kind.name.clone(),
                name: name.clone(),
                known: kinds
                    .fields_of(kind)
                    .map(|field| field.name.clone())
                    .collect(),
            });
            continue;
        };
        let former = former(field, held);
        match converted(field, word, former.as_ref(), &kinds.rights) {
            Ok(value) => values.push((field, value)),
            Err(fault) => faults.push(fault),
        }
    }
    if faults.is_empty() {
        Ok(values)
    } else {
        Err(faults)
    }
}

pub(crate) fn admitted(kind: &Kind, held: &Map<String, Value>) -> Result<String, Vec<Fault>> {
    if let Some(own) = &kind.own
        && held.get(&own.key) != Some(&own.value)
    {
        return Err(vec![Fault::Foreign {
            kind: kind.name.clone(),
            reason: own.says.clone(),
        }]);
    }
    let id = held.get(ID).and_then(Value::as_str);
    id.map(ToString::to_string).ok_or_else(|| {
        vec![Fault::Missing {
            kind: kind.name.clone(),
            name: ID.to_string(),
        }]
    })
}

fn untimely(kinds: &Kinds, kind: &Kind, asked: &Asked, is_new: bool) -> Vec<Fault> {
    let fields = kinds.fields_of(kind);
    let given = fields.filter(|field| asked.contains_key(&field.name));
    let faults = given.filter_map(|field| {
        let (kind, name) = (kind.name.clone(), field.name.clone());
        match field.at {
            Moment::Creation if !is_new => Some(Fault::Once { kind, name }),
            Moment::Edit if is_new => Some(Fault::Later { kind, name }),
            Moment::Always | Moment::Creation | Moment::Edit => None,
        }
    });
    faults.collect()
}

pub(crate) fn typed(kind: &Kind, step: &mut Step) {
    if let Some(code) = kind.code.filter(|_| !kind.untyped) {
        step.fields.insert(TYPE.to_string(), json!(code));
    }
}

pub(crate) fn placed(kind: &Kind, step: &mut Step, held: &Map<String, Value>) {
    let place = kind.place.as_ref();
    if let Some((key, value)) = place.and_then(|key| Some((key, held.get(key)?))) {
        step.fields.insert(key.clone(), value.clone());
    }
}

fn sent(kind: &Kind, step: &mut Step) {
    for (key, value) in &kind.sends {
        let entry = step.fields.entry(key.clone());
        entry.or_insert_with(|| value.clone());
    }
}

pub fn create(kinds: &Kinds, kind: &Kind, asked: &Asked) -> Result<Mutation, Vec<Fault>> {
    let fixed = untimely(kinds, kind, asked, true);
    if !fixed.is_empty() {
        return Err(fixed);
    }
    let missing: Vec<Fault> = kinds
        .fields_of(kind)
        .filter(|field| field.required && !asked.contains_key(&field.name))
        .map(|field| Fault::Missing {
            kind: kind.name.clone(),
            name: field.name.clone(),
        })
        .collect();
    let values = match gathered(kinds, kind, &Map::new(), asked) {
        Ok(values) if missing.is_empty() => values,
        Ok(_) => return Err(missing),
        Err(faults) => return Err(missing.into_iter().chain(faults).collect()),
    };
    let mut made = step(Act::Create, kind, None);
    typed(kind, &mut made);
    for (field, value) in values {
        set(kind, &mut made, field, value);
    }
    let is_given = |key: &String| {
        let value = made.fields.get(key);
        value.is_some_and(|value| !value.is_null() && *value != json!([]))
    };
    if !kind.some.is_empty() && !kind.some.iter().any(is_given) {
        let fields = kinds.fields_of(kind);
        let some = fields.filter(|field| field.key.as_ref().is_some_and(|key| kind.some.contains(key)));
        let names: Vec<&str> = some.map(|field| field.name.as_str()).collect();
        return Err(vec![Fault::Missing {
            kind: kind.name.clone(),
            name: format!("one of {}", names.join(", ")),
        }]);
    }
    sent(kind, &mut made);
    let mut gone = step(Act::Delete, kind, None);
    placed(kind, &mut gone, &made.fields);
    Ok(Mutation {
        step: made,
        inverse: Some(gone),
        lost: Vec::new(),
    })
}

pub fn edit(
    kinds: &Kinds,
    kind: &Kind,
    held: &Map<String, Value>,
    asked: &Asked,
) -> Result<Option<Mutation>, Vec<Fault>> {
    let id = admitted(kind, held)?;
    let fixed = untimely(kinds, kind, asked, false);
    if !fixed.is_empty() {
        return Err(fixed);
    }
    let mut made = step(Act::Edit, kind, Some(id.clone()));
    let mut inverse = step(Act::Edit, kind, Some(id));
    let mut lost = Vec::new();
    for (field, value) in gathered(kinds, kind, held, asked)? {
        let former = former(field, held);
        if former.as_ref() == Some(&value) {
            continue;
        }
        match (loss(kind, field, held), former) {
            (None, Some(former)) => {
                let former = restored(&field.form, former, &value);
                set(kind, &mut inverse, field, former);
            }
            (says, _) => lost.extend(says),
        }
        set(kind, &mut made, field, value);
    }
    if made.fields.is_empty() && made.apart.is_empty() {
        return Ok(None);
    }
    let is_reversible = !inverse.fields.is_empty() || !inverse.apart.is_empty();
    for step in [&mut made, &mut inverse] {
        sent(kind, step);
        placed(kind, step, held);
    }
    Ok(Some(Mutation {
        step: made,
        inverse: is_reversible.then_some(inverse),
        lost,
    }))
}

#[must_use]
pub fn opened(kind: &Kind, mut mutation: Mutation, held: &Map<String, Value>) -> Vec<Part> {
    let key = kind.shut.as_ref();
    let is_shut = |key: &&String| held.get(*key) == Some(&json!(true));
    let is_kept = |key: &&String| !mutation.step.fields.contains_key(*key);
    let Some(key) = key.filter(is_shut).filter(is_kept) else {
        return vec![mutation.into()];
    };
    let turned = |is_on: bool| Step {
        fields: Map::from_iter([(key.clone(), json!(is_on))]),
        ..step(Act::Edit, kind, mutation.step.id.clone())
    };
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
