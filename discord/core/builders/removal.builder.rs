use std::collections::BTreeSet;

use serde_json::{Map, Value, json};

use crate::builders::mutation::{admitted, loss, placed, set, step, typed};
use crate::rules::field::{former, restored};
use crate::types::fault::Fault;
use crate::types::field::{Field, Form, Moment};
use crate::types::kind::{Kind, Kinds};
use crate::types::mutation::{Act, Content, Mutation};

const SHOWN: usize = 100;

fn is_on(field: &Field, held: &Map<String, Value>) -> bool {
    match (&field.form, former(field, held)) {
        (Form::Bit(bit), Some(held)) => held.as_u64().is_some_and(|bits| bits & bit != 0),
        (_, held) => held == Some(json!(true)),
    }
}

fn ground(kind: &Kind, content: Content) -> Option<String> {
    let says = kind.ground.as_ref()?;
    match content {
        Content::Empty => None,
        Content::Holds(Some(count)) => Some(format!("its {count} {says}")),
        Content::Holds(None) => Some(format!("its {says}")),
        Content::Unread => Some(format!("its {says}, whose count could not be read")),
    }
}

pub fn delete(
    kinds: &Kinds,
    kind: &Kind,
    held: &Map<String, Value>,
    content: Content,
) -> Result<Mutation, Vec<Fault>> {
    let mut made = step(Act::Delete, kind, Some(admitted(kind, held)?));
    placed(kind, &mut made, held);
    if let Some(end) = &kind.ends {
        let text = held.get(&end.key).and_then(Value::as_str);
        let text: String = text.unwrap_or_default().chars().take(SHOWN).collect();
        return Ok(Mutation {
            step: made,
            inverse: None,
            lost: vec![format!("{} {text:?}", end.says)],
        });
    }
    if let Some(ground) = ground(kind, content) {
        return Ok(Mutation {
            step: made,
            inverse: None,
            lost: vec![ground],
        });
    }
    let mut inverse = step(Act::Create, kind, None);
    typed(kind, &mut inverse);
    let mut lost = kind.renewed.clone();
    let mut is_whole = true;
    for field in kinds.fields_of(kind) {
        if field.at == Moment::Edit {
            lost.extend(is_on(field, held).then(|| field.says.clone()));
            continue;
        }
        match (loss(kind, field, held), former(field, held)) {
            (None, Some(former)) if !former.is_null() => {
                let former = restored(&field.form, former, &Value::Null);
                set(kind, &mut inverse, field, former);
            }
            (says, _) => {
                is_whole &= !field.required;
                lost.extend(says);
            }
        }
    }
    for key in &kind.carried {
        if let Some(value) = held.get(key).filter(|value| !value.is_null()) {
            inverse.fields.insert(key.clone(), value.clone());
        }
    }
    let named = kinds.fields_of(kind).filter_map(|field| field.key.as_ref());
    let named: BTreeSet<&String> = named.collect();
    for loss in &kind.lost {
        if !named.contains(&loss.key) && held.get(&loss.key).is_some_and(|value| !value.is_null()) {
            lost.push(loss.says.clone());
        }
    }
    Ok(Mutation {
        step: made,
        inverse: is_whole.then_some(inverse),
        lost,
    })
}
