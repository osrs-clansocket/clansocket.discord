use crate::resolvers::effect::{admitted, folded};
use crate::types::effect::{
    Change, Effect, Event, Outcome, Plan, Repeat, Shortfall, Standing, VERSION,
};

fn plan(effects: &[&str]) -> Plan {
    let effect = |name: &&str| Effect {
        identity: name.to_string(),
        says: format!("make {name}"),
        repeat: Repeat::Second,
        grounds: None,
    };
    Plan {
        version: VERSION,
        identity: "ticket".to_string(),
        purpose: "open a ticket".to_string(),
        effects: effects.iter().map(effect).collect(),
    }
}

fn started(effect: &str) -> Event {
    Event::Started {
        effect: effect.to_string(),
    }
}

fn ended(effect: &str, outcome: Outcome) -> Event {
    Event::Ended {
        effect: effect.to_string(),
        outcome,
    }
}

pub(crate) fn answered(answer: &str) -> Outcome {
    Outcome::Done {
        answer: answer.to_string(),
    }
}

fn read(events: &[Event]) -> Result<Change, String> {
    let plan = plan(&["thread", "member"]);
    let events = [&[Event::Opened { plan }], events].concat();
    let found = folded(events).map_err(|fault| fault.to_string())?;
    found.ok_or_else(String::new)
}

#[test]
fn a_started_effect_without_an_end_is_uncertain_and_the_rest_untried() {
    let change = read(&[
        started("thread"),
        ended("thread", answered("41")),
        started("member"),
    ])
    .unwrap_or_else(|error| panic!("{error}"));
    assert_eq!(change.answer("thread"), Some("41"));
    assert!(matches!(change.standing("member"), Standing::Uncertain(_)));
    let left: Vec<&str> = change
        .left()
        .iter()
        .map(|effect| effect.identity.as_str())
        .collect();
    assert_eq!(left, ["member"]);
    assert_eq!(change.closed(), None);
}

#[test]
fn an_answer_or_a_shortfall_becomes_the_outcome_of_its_own_kind() {
    let reason = || "refused".to_string();
    let failed = Shortfall::Failed { reason: reason() };
    let uncertain = Shortfall::Uncertain { reason: reason() };
    assert_eq!(failed.to_string(), "the effect failed: refused");
    assert_eq!(uncertain.to_string(), "the effect is uncertain: refused");
    let cases = [
        (Ok("41".to_string()), answered("41")),
        (Err(failed), Outcome::Failed { reason: reason() }),
        (Err(uncertain), Outcome::Uncertain { reason: reason() }),
    ];
    for (made, expected) in cases {
        assert_eq!(Outcome::from(made), expected);
    }
}

#[test]
fn a_reading_settles_an_uncertain_effect_alone() {
    let settled = |answer: Option<&str>| Event::Settled {
        effect: "thread".to_string(),
        answer: answer.map(str::to_string),
    };
    let standing = |answer| {
        let change = read(&[started("thread"), settled(answer)]);
        change.map(|change| change.standing("thread"))
    };
    assert_eq!(standing(Some("41")), Ok(Standing::Done("41".to_string())));
    assert_eq!(standing(None), Ok(Standing::Untried));
    let unstarted = "event 2: it ends an effect that was not started";
    assert_eq!(read(&[settled(None)]), Err(unstarted.to_string()));
}

#[test]
fn an_event_out_of_its_place_is_refused_with_its_number() {
    let closed = Event::Closed {
        reason: "given up".to_string(),
    };
    let cases = [
        (
            vec![started("other")],
            "event 2: it names no effect of the plan",
        ),
        (
            vec![ended("thread", answered("41"))],
            "event 2: it ends an effect that was not started",
        ),
        (
            vec![
                started("thread"),
                ended("thread", answered("41")),
                started("thread"),
            ],
            "event 4: it starts an effect that is done",
        ),
        (
            vec![closed, started("thread")],
            "event 3: it follows the end of the change",
        ),
    ];
    for (events, expected) in cases {
        assert_eq!(read(&events), Err(expected.to_string()));
    }
    let fault = folded(vec![started("thread")]).err();
    let fault = fault.map(|fault| fault.to_string());
    assert_eq!(fault.as_deref(), Some("the record holds no change"));
}

#[test]
fn a_plan_without_effects_or_with_two_of_one_name_is_refused() {
    assert!(admitted(&plan(&["thread"])).is_ok());
    for effects in [&[][..], &["thread", "thread"], &[""]] {
        assert!(admitted(&plan(effects)).is_err(), "{effects:?}");
    }
    let later = Plan {
        version: VERSION + 1,
        ..plan(&["thread"])
    };
    assert!(admitted(&later).is_err());
}

#[test]
fn a_ground_is_an_effect_that_comes_before_the_one_it_carries() {
    let refused = "an effect rests on one that does not come before it";
    let cases = [
        ("thread", true),
        ("member", false),
        ("greeting", false),
        ("other", false),
    ];
    for (ground, is_admitted) in cases {
        let mut plan = plan(&["thread", "member", "greeting"]);
        plan.effects[1].grounds = Some(vec![ground.to_string()]);
        match admitted(&plan) {
            Ok(()) => assert!(is_admitted, "{ground}"),
            Err(fault) => {
                assert!(!is_admitted, "{ground}");
                assert!(fault.to_string().contains(refused), "{fault}");
            }
        }
    }
}

#[test]
fn a_plan_without_grounds_is_written_as_before_and_an_older_text_reads_back() {
    let older = r#"{"identity":"thread","says":"make thread","repeat":"second"}"#;
    let mut effect = plan(&["thread"]).effects.remove(0);
    let text = |effect: &Effect| serde_json::to_string(effect).unwrap_or_default();
    assert_eq!(text(&effect), older);
    assert_eq!(
        serde_json::from_str::<Effect>(older).ok(),
        Some(effect.clone())
    );
    effect.grounds = Some(Vec::new());
    let newer = text(&effect);
    assert!(newer.contains(r#""grounds":[]"#), "{newer}");
    assert_eq!(serde_json::from_str::<Effect>(&newer).ok(), Some(effect));
}
