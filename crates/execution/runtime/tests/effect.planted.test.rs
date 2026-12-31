use std::collections::VecDeque;
use std::fmt::Display;
use std::fs::File;
use std::path::PathBuf;

use bootstrap::Scratch;
use durability::append_line;

use crate::engines::effect::{Service, close, run};
use crate::readers::effect::read;
use crate::tests::effect::answered;
use crate::types::effect::{Change, Effect, Outcome, Plan, Reading, Repeat, Standing, VERSION};
use crate::types::fault::Fault;

const RECORD: &str = "change.ndjson";

fn done<T, E: Display>(result: Result<T, E>) -> T {
    result.unwrap_or_else(|error| panic!("{error}"))
}

fn planted(label: &str) -> (Scratch, PathBuf) {
    let folder = done(Scratch::made(label));
    let record = folder.root().join(RECORD);
    (folder, record)
}

#[derive(Default)]
struct Planted {
    outcomes: VecDeque<Outcome>,
    readings: VecDeque<Reading>,
    calls: Vec<String>,
}

impl Service for Planted {
    fn make(&mut self, effect: &Effect, change: &Change) -> Outcome {
        let before = change.answer("thread").unwrap_or("none");
        self.calls
            .push(format!("make {} {before}", effect.identity));
        self.outcomes.pop_front().unwrap_or_else(|| Outcome::Done {
            answer: format!("{}-1", effect.identity),
        })
    }

    fn read(&mut self, effect: &Effect, _: &Change) -> Reading {
        self.calls.push(format!("read {}", effect.identity));
        self.readings.pop_front().unwrap_or(Reading::Unknown)
    }
}

fn plan(repeat: Repeat) -> Plan {
    let effect = |name: &str| Effect {
        identity: name.to_string(),
        says: format!("make {name}"),
        repeat,
        grounds: None,
    };
    Plan {
        version: VERSION,
        identity: "ticket".to_string(),
        purpose: "open a ticket".to_string(),
        effects: vec![effect("thread"), effect("member")],
    }
}

fn uncertain() -> Outcome {
    Outcome::Uncertain {
        reason: "no answer".to_string(),
    }
}

#[test]
fn a_whole_run_hands_each_answer_on_and_a_second_run_makes_nothing() {
    let (_folder, record) = planted("effect-whole");
    let plan = plan(Repeat::Second);
    let mut service = Planted::default();
    let change = done(run(&record, &plan, &mut service));
    assert_eq!(service.calls, ["make thread none", "make member thread-1"]);
    assert_eq!(change.closed(), Some("every effect is done"));
    let again = done(run(&record, &plan, &mut service));
    assert_eq!(service.calls.len(), 2);
    assert_eq!(again, change);
}

#[test]
fn a_failed_effect_stops_the_run_and_the_next_run_goes_on_from_it() {
    let (_folder, record) = planted("effect-failed");
    let plan = plan(Repeat::Second);
    let mut service = Planted::default();
    let reason = || "refused".to_string();
    let outcomes = [answered("41"), Outcome::Failed { reason: reason() }];
    service.outcomes.extend(outcomes);
    let change = done(run(&record, &plan, &mut service));
    assert_eq!(change.standing("member"), Standing::Failed(reason()));
    assert_eq!(change.closed(), None);
    let change = done(run(&record, &plan, &mut service));
    let calls = ["make thread none", "make member 41", "make member 41"];
    assert_eq!(service.calls, calls);
    assert_eq!(change.left(), Vec::<&Effect>::new());
}

fn grounded() -> Plan {
    let effect = |name: &str, grounds: &[&str]| Effect {
        identity: name.to_string(),
        says: format!("make {name}"),
        repeat: Repeat::Second,
        grounds: Some(grounds.iter().map(ToString::to_string).collect()),
    };
    Plan {
        effects: vec![
            effect("role", &[]),
            effect("channel", &["role"]),
            effect("message", &["channel"]),
            effect("webhook", &[]),
        ],
        ..plan(Repeat::Second)
    }
}

#[test]
fn an_effect_whose_ground_is_open_waits_while_the_independent_ones_go_on() {
    let reason = || "refused".to_string();
    let cases = [
        (
            Outcome::Failed { reason: reason() },
            vec!["make role none", "make webhook none"],
        ),
        (
            uncertain(),
            vec!["make role none", "read role", "make webhook none"],
        ),
    ];
    for (outcome, calls) in cases {
        let (_folder, record) = planted("effect-grounded");
        let mut service = Planted::default();
        service.outcomes.push_back(outcome);
        let change = done(run(&record, &grounded(), &mut service));
        assert_eq!(service.calls, calls);
        for name in ["channel", "message"] {
            assert_eq!(change.standing(name), Standing::Untried, "{name}");
        }
        assert_eq!(change.answer("webhook"), Some("webhook-1"));
        assert_eq!(change.closed(), None);
        service.calls.clear();
        service.readings.push_back(Reading::Absent);
        let change = done(run(&record, &grounded(), &mut service));
        let made = ["make role none", "make channel none", "make message none"];
        assert!(service.calls.ends_with(&made.map(String::from)));
        assert!(!service.calls.iter().any(|call| call.contains("webhook")));
        assert_eq!(change.closed(), Some("every effect is done"));
    }
}

#[test]
fn a_run_stopped_inside_an_effect_is_read_ahead_of_any_repeat() {
    let answer = "41".to_string();
    let cases = [
        (
            Reading::Present { answer },
            vec!["read thread", "make member 41"],
        ),
        (
            Reading::Absent,
            vec!["read thread", "make thread none", "make member thread-1"],
        ),
        (Reading::Unknown, vec!["read thread"]),
    ];
    for (reading, calls) in cases {
        let (_folder, record) = planted("effect-stopped");
        let plan = plan(Repeat::Second);
        let opened = done(serde_json::to_string(&plan));
        let lines = [
            format!("{{\"opened\":{{\"plan\":{opened}}}}}"),
            "{\"started\":{\"effect\":\"thread\"}}".to_string(),
        ];
        for line in lines {
            done(append_line(&record, &line, |_| true));
        }
        let mut service = Planted::default();
        service.readings.push_back(reading);
        done(run(&record, &plan, &mut service));
        assert_eq!(service.calls, calls);
    }
}

#[test]
fn a_call_without_an_answer_is_read_and_repeated_only_where_that_adds_nothing() {
    let (_folder, record) = planted("effect-second");
    let mut service = Planted::default();
    service.outcomes.push_back(uncertain());
    for _ in 0..2 {
        let change = done(run(&record, &plan(Repeat::Second), &mut service));
        assert!(matches!(change.standing("thread"), Standing::Uncertain(_)));
    }
    let calls = ["make thread none", "read thread", "read thread"];
    assert_eq!(service.calls, calls);
    let (_folder, record) = planted("effect-same");
    let mut service = Planted::default();
    service.outcomes.push_back(uncertain());
    done(run(&record, &plan(Repeat::Same), &mut service));
    let change = done(run(&record, &plan(Repeat::Same), &mut service));
    assert_eq!(service.calls[2..4], ["read thread", "make thread none"]);
    assert_eq!(change.left(), Vec::<&Effect>::new());
}

#[test]
fn a_change_closed_by_a_person_keeps_what_was_left_and_admits_no_further_effect() {
    let (_folder, record) = planted("effect-closed");
    let plan = plan(Repeat::Second);
    let mut service = Planted::default();
    service.outcomes.push_back(uncertain());
    done(run(&record, &plan, &mut service));
    let closed = done(close(&record, "looked at by hand"));
    assert_eq!(closed.closed(), Some("looked at by hand"));
    assert_eq!(closed.left().len(), 2);
    let before = service.calls.len();
    assert_eq!(done(run(&record, &plan, &mut service)), closed);
    assert_eq!(service.calls.len(), before);
    assert_eq!(done(read(&record)), Some(closed));
}

#[test]
fn a_record_of_another_plan_and_a_folder_another_run_holds_are_refused() {
    let (folder, record) = planted("effect-other");
    let mut service = Planted::default();
    done(run(&record, &plan(Repeat::Second), &mut service));
    let other = Plan {
        identity: "other".to_string(),
        ..plan(Repeat::Second)
    };
    let refused = run(&record, &other, &mut service);
    assert!(matches!(refused, Err(Fault::Other { .. })));
    let held = done(File::open(folder.root()));
    done(held.lock());
    let refused = run(&record, &plan(Repeat::Second), &mut service);
    assert!(matches!(refused, Err(Fault::Taken)));
}
