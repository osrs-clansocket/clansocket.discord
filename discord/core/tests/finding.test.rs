use std::collections::BTreeMap;

use serde_json::{Map, Value, json};

use crate::resolvers::finding::{audited, counted, hinted};
use crate::types::finding::{Finding, Hints, Report, Severity};
use crate::types::section::Capture;

type Failure = Box<dyn std::error::Error>;

fn right(id: &str, allow: &[&str], deny: &[&str]) -> Value {
    json!({"id": id, "type": 0, "allow": {"names": allow}, "deny": {"names": deny}})
}

fn role(id: &str, name: &str, position: i64, names: &[&str]) -> Value {
    let bits = if names.is_empty() { "0" } else { "1" };
    json!({
        "id": id, "name": name, "position": position, "managed": false, "permissions": {"bits": bits, "names": names}
    })
}

fn clean() -> Map<String, Value> {
    let rows = json!({
        "guild": {"id": "1", "name": "Clan"},
        "roles": [
            role("1", "@everyone", 0, &["ViewChannel", "SendMessages"]),
            role("2", "Member", 1, &["ViewChannel"]),
            role("3", "Clan", 2, &["Administrator"])
        ],
        "categories": [{"id": "10", "name": "hall", "type": 4}],
        "channels": [
            {"id": "20", "name": "talk", "type": 0, "topic": "x", "parent_id": "10"},
            {
                "id": "21", "name": "news", "type": 5, "topic": "x", "parent_id": "10",
                "permission_overwrites": [right("1", &[], &["SendMessages"])]
            },
            {"id": "22", "name": "voice", "type": 2, "parent_id": "10"}
        ],
        "webhooks": [{"id": "30", "name": "feed", "type": 1, "channel_id": "20"}],
        "invites": [{"code": "a", "uses": 1}],
        "automod": [{"trigger_type": 1}, {"trigger_type": 3}]
    });
    rows.as_object().cloned().unwrap_or_default()
}

fn hints() -> Hints {
    let file = json!({
        "rootChannels": [{"ref": "talk", "webhookExpected": true}]
    });
    let kept = json!({"channels": {"talk": "20"}});
    hinted(&file, &kept, Some("Clan"))
}

fn report(rows: Map<String, Value>, hints: &Hints) -> Report {
    let capture = Capture {
        rows,
        ..Capture::default()
    };
    audited(&capture, hints)
}

fn planted(place: &str, value: Value) -> Result<Vec<Finding>, Failure> {
    let mut rows = Value::Object(clean());
    let (parent, key) = place.rsplit_once('/').ok_or("no place")?;
    let parent = rows.pointer_mut(parent).ok_or("no parent")?;
    match parent {
        Value::Array(rows) => rows.push(value),
        parent => parent[key] = value,
    }
    let rows = rows.as_object().ok_or("no rows")?.clone();
    Ok(report(rows, &hints()).findings)
}

#[test]
fn a_sound_server_passes_every_check() {
    let report = report(clean(), &hints());
    assert_eq!(report.findings, Vec::new());
    assert_eq!(report.checks.len(), 14);
    let is_clean = |standing: &String| standing == "clean";
    assert!(report.checks.values().all(is_clean), "{:?}", report.checks);
}

#[test]
fn each_check_finds_what_was_planted_for_it() -> Result<(), Failure> {
    let everyone = |allow: &[&str], deny: &[&str]| json!([right("1", allow, deny)]);
    let rows = [
        (
            "/channels/0/permission_overwrites",
            everyone(&["ManageRoles"], &[]),
            "dangerous-everyone-overwrite",
        ),
        (
            "/roles/0/permissions/names",
            json!(["SendMessages", "BanMembers"]),
            "dangerous-everyone-base-perm",
        ),
        (
            "/roles/-",
            role("4", "Modern", 1, &["ManageThreads"]),
            "role-inflation",
        ),
        (
            "/roles/-",
            role("4", "Upper", 9, &["ViewChannel"]),
            "bot-hierarchy",
        ),
        (
            "/channels/0/permission_overwrites",
            json!([right("99", &[], &[])]),
            "stale-overwrite",
        ),
        (
            "/webhooks/-",
            json!({"id": "31", "name": "x", "type": 1, "channel_id": "99"}),
            "orphan-webhook",
        ),
        (
            "/webhooks/-",
            json!({"id": "31", "name": "feed", "type": 1, "channel_id": "20"}),
            "duplicate-webhook",
        ),
        (
            "/channels/-",
            json!({"id": "23", "name": "Talk!", "type": 0, "topic": "x"}),
            "slug-collision",
        ),
        ("/channels/0/topic", json!(null), "missing-topic"),
        ("/roles/-", role("4", "Idle", 1, &[]), "unused-role"),
        (
            "/invites/-",
            json!({"code": "b", "uses": 0}),
            "unused-invite",
        ),
        (
            "/automod/0/trigger_type",
            json!(4),
            "missing-automod-keyword",
        ),
        ("/automod/1/trigger_type", json!(4), "missing-automod-spam"),
        (
            "/webhooks/0/channel_id",
            json!("21"),
            "feed-channel-missing-webhook",
        ),
        (
            "/channels/1/permission_overwrites",
            json!([]),
            "announcement-open-posting",
        ),
    ];
    for (place, value, expected) in rows {
        let found = planted(place, value)?;
        let names: Vec<&str> = found.iter().map(|finding| finding.check).collect();
        assert_eq!(names, [expected], "{found:?}");
    }
    Ok(())
}

#[test]
fn a_hidden_category_with_a_shown_channel_is_told_unless_marked() {
    let mut rows = clean();
    rows["categories"][0]["permission_overwrites"] = json!([right("1", &[], &["ViewChannel"])]);
    rows["channels"][0]["permission_overwrites"] = json!([right("1", &["ViewChannel"], &[])]);
    let found = report(rows.clone(), &hints()).findings;
    assert_eq!(found.len(), 1, "{found:?}");
    assert_eq!(found[0].entity_id.as_deref(), Some("20"));
    let file = json!({"categories": [{"ref": "hall", "id": "10", "intentionallyDivergent": true}]});
    let marked = hinted(&file, &Value::Null, Some("Clan"));
    assert_eq!(report(rows, &marked).findings, Vec::new());
}

#[test]
fn a_trusted_role_is_named_by_the_file_and_not_by_its_name() {
    let mut rows = clean();
    let role = role("4", "Moderator", 1, &["BanMembers"]);
    if let Some(roles) = rows["roles"].as_array_mut() {
        roles.push(role);
    }
    let found = report(rows.clone(), &hints()).findings;
    assert_eq!(found[0].severity, Severity::Critical);
    let file = json!({"roles": [{"ref": "mod", "trusted": true}]});
    let trusted = hinted(&file, &json!({"roles": {"mod": "4"}}), Some("Clan"));
    assert_eq!(report(rows, &trusted).findings, Vec::new());
}

#[test]
fn a_check_that_did_not_run_says_why() {
    let mut rows = clean();
    rows.remove("webhooks");
    rows["invites"] = json!([{"code": "a"}]);
    let capture = Capture {
        rows,
        unread: BTreeMap::from([("webhooks".to_string(), "Missing Permissions".to_string())]),
        capped: Vec::new(),
    };
    let report = audited(&capture, &Hints::default());
    let standing = |name: &str| report.checks[name].as_str();
    let refused = "not run: webhooks could not be read: Missing Permissions";
    assert_eq!(standing("orphan-webhooks"), refused);
    assert_eq!(standing("duplicate-webhooks"), refused);
    assert!(standing("bot-hierarchy").starts_with("not run: no --botRoleName"));
    assert!(standing("unused-invites").starts_with("not run: "));
    assert_eq!(standing("stale-overwrites"), "clean");
}

#[test]
fn findings_are_counted_by_severity() {
    let finding = |severity| Finding::of(severity, "x", String::new());
    let rows = [
        finding(Severity::Info),
        finding(Severity::Info),
        finding(Severity::Critical),
    ];
    let expected = json!({"critical": 1, "warning": 0, "info": 2, "total": 3});
    assert_eq!(counted(&rows), expected);
}
