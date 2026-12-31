use serde_json::{Map, json};

use crate::resolvers::mutation::{gone, undone};
use crate::types::mutation::{Act, Mutation, Part, Step};
use crate::types::mutation_history::{Entry, Held, Stood, Undo};

const MADE: &str = "100000000000000101";
const HELD: &str = "100000000000000201";

fn step(act: Act, id: Option<&str>) -> Step {
    Step {
        act,
        kind: "role".to_string(),
        id: id.map(ToString::to_string),
        fields: Map::new(),
        apart: Map::new(),
    }
}

fn part(step: Step, inverse: Option<Step>, grounds: &[usize]) -> Part {
    Part {
        mutation: Mutation {
            step,
            inverse,
            lost: Vec::new(),
        },
        grounds: grounds.to_vec(),
        replaces: None,
        names: None,
    }
}

fn stood(made: Option<&str>) -> Stood {
    Stood {
        made: made.map(ToString::to_string),
        is_begun: made.is_some(),
    }
}

fn held(at_ms: u64, inverse: Option<Step>, undoes: Option<u64>) -> Held {
    Held {
        entry: Entry {
            at_ms,
            command: format!("change {at_ms}"),
            reason: None,
            undoes,
            parts: vec![part(step(Act::Create, None), inverse, &[])],
        },
        stood: vec![stood(Some(MADE))],
        is_whole: true,
    }
}

fn creation(at_ms: u64) -> Held {
    held(at_ms, Some(step(Act::Delete, None)), None)
}

fn next(rows: &[Held]) -> Option<(u64, Option<String>, Vec<u64>)> {
    match undone(rows) {
        Undo::Next {
            entry,
            parts,
            passed,
            ..
        } => Some((entry.at_ms, parts[0].mutation.step.id.clone(), passed)),
        Undo::Open(_) | Undo::Nothing { .. } => None,
    }
}

#[test]
fn the_newest_change_goes_back_with_the_id_its_call_gave() {
    let made = Some(MADE.to_string());
    assert_eq!(
        next(&[creation(1), creation(2)]),
        Some((2, made, Vec::new()))
    );
    let edit = held(3, Some(step(Act::Edit, Some(HELD))), None);
    let id = Some(HELD.to_string());
    assert_eq!(next(&[creation(1), edit]), Some((3, id, Vec::new())));
}

#[test]
fn a_change_without_an_inverse_is_passed_over_by_name() {
    let rows = [creation(1), held(2, None, None), held(3, None, None)];
    let made = Some(MADE.to_string());
    assert_eq!(next(&rows), Some((1, made, vec![3, 2])));
    assert_eq!(undone(&rows[1..]), Undo::Nothing { passed: vec![3, 2] });
}

#[test]
fn a_change_goes_back_once_and_an_undo_never() {
    let rows = [creation(1), creation(2), held(3, None, Some(2))];
    assert_eq!(next(&rows).map(|(at, ..)| at), Some(1));
    let rows = [creation(1), held(2, None, Some(1))];
    assert_eq!(undone(&rows), Undo::Nothing { passed: Vec::new() });
}

#[test]
fn a_change_that_made_no_call_is_no_change() {
    let mut refused = creation(2);
    refused.stood = vec![stood(None)];
    assert_eq!(next(&[creation(1), refused]).map(|(at, ..)| at), Some(1));
    let mut undo = held(3, None, Some(1));
    undo.stood = vec![stood(None)];
    assert_eq!(next(&[creation(1), undo]).map(|(at, ..)| at), Some(1));
}

#[test]
fn the_parts_go_back_in_reverse_order_and_a_new_thing_keeps_its_place() {
    let gone = |id: &str| step(Act::Delete, Some(id));
    let mut child = step(Act::Create, None);
    child.fields.insert("parent_id".to_string(), json!(HELD));
    let mut change = held(1, None, None);
    change.entry.parts = vec![
        part(gone("1"), Some(child.clone()), &[]),
        part(gone("2"), None, &[]),
        part(gone("3"), Some(child), &[]),
        part(gone(HELD), Some(step(Act::Create, None)), &[0, 1, 2]),
    ];
    change.stood = vec![
        stood(Some("1")),
        stood(Some("2")),
        stood(None),
        stood(Some(HELD)),
    ];
    let Undo::Next { parts, left, .. } = undone(&[change]) else {
        panic!("the change has no undo");
    };
    let replaced: Vec<Option<&str>> = parts.iter().map(|part| part.replaces.as_deref()).collect();
    assert_eq!(replaced, [Some(HELD), Some("1")]);
    assert!(parts.iter().all(|part| part.mutation.step.id.is_none()));
    let grounds: Vec<&[usize]> = parts.iter().map(|part| part.grounds.as_slice()).collect();
    assert_eq!(grounds, [&[][..], &[0]]);
    assert_eq!(left, ["role 2"]);
}

#[test]
fn an_undo_that_stopped_half_way_is_continued() {
    let mut undo = held(3, None, Some(2));
    undo.is_whole = false;
    let entry = undo.entry.clone();
    assert_eq!(undone(&[creation(1), creation(2), undo]), Undo::Open(entry));
}

#[test]
fn an_undo_that_was_given_up_holds_no_older_change_back() {
    let given = |at_ms: u64| {
        let mut row = held(at_ms, None, Some(2));
        row.entry.parts.clear();
        (row.stood, row.is_whole) = (Vec::new(), false);
        row
    };
    let mut open = held(3, None, Some(2));
    open.is_whole = false;
    let mut failed = held(3, None, Some(2));
    failed.stood = vec![stood(None)];
    for tried in [open, failed] {
        let rows = [creation(1), creation(2), tried, given(4)];
        assert_eq!(next(&rows).map(|(at, ..)| at), Some(1));
        assert_eq!(gone(&rows).into_iter().collect::<Vec<u64>>(), [2]);
        assert_eq!(next(&rows[..3]).map_or(2, |(at, ..)| at), 2);
    }
}
