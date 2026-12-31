use std::collections::BTreeMap;

use serde_json::{Map, Value, json};

use crate::builders::notice::{audited, branded, changed};
use crate::resolvers::kind::declared;
use crate::types::finding::{Finding, Report, Severity};
use crate::types::mutation::{Act, Mutation, Part, Step};
use crate::types::mutation_history::Entry;
use crate::types::notice::{Brand, Tone};

type Failure = Box<dyn std::error::Error>;

fn part(act: Act, kind: &str, id: Option<&str>, fields: &Value) -> Part {
    let step = Step {
        act,
        kind: kind.to_string(),
        id: id.map(ToString::to_string),
        fields: fields.as_object().cloned().unwrap_or_default(),
        apart: Map::new(),
    };
    Mutation {
        step,
        inverse: None,
        lost: Vec::new(),
    }
    .into()
}

fn entry(parts: Vec<Part>) -> Entry {
    Entry {
        at_ms: 0,
        command: "apply".to_string(),
        reason: Some("tidy".to_string()),
        undoes: None,
        parts,
    }
}

fn field<'held>(notice: &'held Value, title: &str) -> Option<&'held str> {
    let mut fields = notice["fields"].as_array()?.iter();
    let is_it = |field: &&Value| {
        field["name"]
            .as_str()
            .is_some_and(|name| name.starts_with(title))
    };
    fields.find(is_it)?["value"].as_str()
}

#[test]
fn a_notice_names_what_was_made_changed_deleted_and_left_open() -> Result<(), Failure> {
    let kinds = declared().map_err(|faults| format!("{faults:?}"))?;
    let entry = entry(vec![
        part(Act::Create, "role", None, &json!({"name": "Staff"})),
        part(
            Act::Edit,
            "text",
            Some("20"),
            &json!({"topic": "a secret plan"}),
        ),
        part(Act::Delete, "webhook", Some("30"), &json!({})),
        part(
            Act::Create,
            "overwrite",
            None,
            &json!({"channel": "20", "target": "1"}),
        ),
        part(Act::Create, "voice", None, &json!({"name": "hall"})),
    ]);
    let ids = ["1", "20", "30", "1"].map(|id| Some(id.to_string()));
    let ids = [&ids[..], &[None]].concat();
    let open = [json!({"says": "the voice stands", "failed": "Missing Permissions"})];
    let notice = changed(&kinds, &entry, (&ids, &open), &Brand::default());
    assert_eq!(notice["title"], json!("csdiscord apply"));
    assert_eq!(notice["timestamp"], json!("1970-01-01T00:00:00.000Z"));
    assert_eq!(notice["description"], json!("**4** of 5 parts done"));
    assert_eq!(field(&notice, "Created"), Some("- <@&1>"));
    assert_eq!(field(&notice, "Changed"), Some("- <#20> `topic`"));
    assert_eq!(field(&notice, "Deleted"), Some("- webhook 30"));
    assert_eq!(
        field(&notice, "Open"),
        Some("- the voice stands: Missing Permissions")
    );
    assert_eq!(field(&notice, "Reason"), Some("tidy"));
    assert_eq!(notice["color"], json!(0xFE_E75C));
    assert!(!notice.to_string().contains("secret"));
    Ok(())
}

#[test]
fn a_brand_gives_its_colour_and_leaves_out_what_it_lacks() -> Result<(), Failure> {
    let brand = json!({
        "colors": {"default": 1, "error": 2}, "footer": {"text": "foot"}, "author": {"name": "clan", "iconUrl": "i"}, "thumbnailUrl": "t"
    });
    let brand: Brand = serde_json::from_value(brand)?;
    let made = branded(json!({"title": "x"}), &brand, Tone::Error);
    let expected = json!({
        "title": "x", "color": 2, "footer": {"text": "foot"}, "author": {"name": "clan", "icon_url": "i"}, "thumbnail": {"url": "t"}
    });
    assert_eq!(made, expected);
    assert_eq!(branded(json!({}), &brand, Tone::Info)["color"], json!(1));
    let bare = branded(json!({}), &Brand::default(), Tone::Success);
    assert_eq!(bare, json!({"color": 5_763_719}));
    Ok(())
}

#[test]
fn a_long_list_ends_at_a_whole_line_inside_the_bound_of_a_field() {
    let long = "x".repeat(99);
    let rows = (0..30).map(|_| Finding::of(Severity::Warning, "check", long.clone()));
    let report = Report {
        findings: rows.collect(),
        checks: BTreeMap::from([("a", "clean".to_string()), ("b", "not run: x".to_string())]),
    };
    let notice = audited(&report, &Brand::default(), 0);
    let text = field(&notice, "Warnings (30)").unwrap_or_default();
    assert!(text.chars().count() <= 1024, "{}", text.len());
    assert!(text.ends_with("and 22 more"), "{text}");
    assert_eq!(notice["description"], json!("**30** findings of 1 checks"));
    assert_eq!(
        field(&notice, "Checks that did not run"),
        Some("- b: not run: x")
    );
}
