use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Value, json};

use crate::registries::finding::CHECKS;
use crate::types::finding::{Finding, Finds, Hints, Report, Severity, State};
use crate::types::section::Capture;

const CLEAN: &str = "clean";
const FOUND: &str = "found";
const UNRUN: &str = "not run";

pub(crate) fn hinted(file: &Value, kept: &Value, bot: Option<&str>) -> Hints {
    let rows = |place: &Value, key: &str| {
        let rows = place.get(key).and_then(Value::as_array);
        rows.cloned().unwrap_or_default()
    };
    let categories = rows(file, "categories");
    let within = categories.iter().flat_map(|row| rows(row, "channels"));
    let channels: Vec<Value> = within.chain(rows(file, "rootChannels")).collect();
    let marked = |rows: &[Value], kind: &str, mark: &str| -> BTreeSet<String> {
        let rows = rows
            .iter()
            .filter(|row| row.get(mark) == Some(&json!(true)));
        let ids = rows.filter_map(|row| {
            let name = || kept.get(kind)?.get(row.get("ref")?.as_str()?);
            let id = row.get("id").or_else(name)?;
            Some(id.as_str()?.to_string())
        });
        ids.collect()
    };
    Hints {
        divergent: marked(&categories, "categories", "intentionallyDivergent"),
        hooked: marked(&channels, "channels", "webhookExpected"),
        trusted: marked(&rows(file, "roles"), "roles", "trusted"),
        bot: bot.map(ToString::to_string),
    }
}

pub(crate) fn audited(capture: &Capture, hints: &Hints) -> Report {
    let state = State {
        rows: &capture.rows,
        hints,
    };
    let mut findings: Vec<Finding> = Vec::new();
    let mut checks = BTreeMap::new();
    for check in &CHECKS {
        let missing = check
            .needs
            .iter()
            .find(|name| !capture.rows.contains_key(**name));
        let found = match missing {
            Some(name) => {
                let reason = capture.unread.get(*name);
                let reason = reason.map_or("it was not asked for", String::as_str);
                Err(format!("{name} could not be read: {reason}"))
            }
            None => match check.finds {
                Finds::Always(finds) => Ok(finds(&state)),
                Finds::Asked(finds) => finds(&state),
            },
        };
        let standing = match found {
            Ok(found) if found.is_empty() => CLEAN.to_string(),
            Ok(found) => {
                findings.extend(found);
                FOUND.to_string()
            }
            Err(reason) => format!("{UNRUN}: {reason}"),
        };
        checks.insert(check.name, standing);
    }
    findings.sort_by_key(|finding| finding.severity);
    Report { findings, checks }
}

pub(crate) fn counted(findings: &[Finding]) -> Value {
    let count = |severity: Severity| {
        let of = findings.iter().filter(|row| row.severity == severity);
        of.count()
    };
    json!({
        "critical": count(Severity::Critical),
        "warning": count(Severity::Warning),
        "info": count(Severity::Info),
        "total": findings.len(),
    })
}
