use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use crate::formatters::slug::slug;
use crate::rules::finding::{is_everyone, is_managed, is_role, placed, rights, text};
use crate::types::finding::{Finding, Found, Severity, State};

const INCOMING: i64 = 1;
const TOPICLESS: [i64; 2] = [2, 13];
const KEYWORD: i64 = 1;
const SPAM: i64 = 3;
const NO_RIGHTS: &str = "0";

fn code(row: &Value, key: &str) -> Option<i64> {
    row.get(key).and_then(Value::as_i64)
}

fn sampled(names: &[&str], most: usize) -> String {
    let shown = names.iter().take(most).copied();
    let shown: Vec<&str> = shown.collect();
    let left = names.len().saturating_sub(most);
    let more = if left > 0 {
        format!(" and {left} more")
    } else {
        String::new()
    };
    format!("{}{more}", shown.join(", "))
}

fn single(
    severity: Severity,
    check: &'static str,
    says: &str,
    names: &[&str],
    most: usize,
) -> Vec<Finding> {
    if names.is_empty() {
        return Vec::new();
    }
    let says = format!("{} {says}: {}", names.len(), sampled(names, most));
    vec![Finding::of(severity, check, says)]
}

pub(crate) fn stale(state: &State<'_>) -> Vec<Finding> {
    let ids: BTreeSet<&str> = state
        .rows("roles")
        .iter()
        .map(|role| text(role, "id"))
        .collect();
    let mut found = Vec::new();
    for row in placed(state) {
        let gone = |right: &&Value| is_role(right) && !ids.contains(text(right, "id"));
        for right in rights(row).filter(gone) {
            let (name, id) = (text(row, "name"), text(right, "id"));
            let says = format!("{name:?} holds rights of the role {id}, which is gone");
            found.push(Finding::of(Severity::Warning, "stale-overwrite", says).on(row));
        }
    }
    found
}

pub(crate) fn orphaned(state: &State<'_>) -> Vec<Finding> {
    let ids: BTreeSet<&str> = placed(state).map(|row| text(row, "id")).collect();
    let is_orphan = |hook: &&Value| {
        code(hook, "type") == Some(INCOMING) && !ids.contains(text(hook, "channel_id"))
    };
    let hooks = state.rows("webhooks").iter().filter(is_orphan);
    let found = hooks.map(|hook| {
        let (name, place) = (text(hook, "name"), text(hook, "channel_id"));
        let says = format!("the webhook {name:?} stands on the channel {place}, which is gone");
        Finding::of(Severity::Warning, "orphan-webhook", says).on(hook)
    });
    found.collect()
}

fn alike<'held>(
    rows: impl Iterator<Item = (String, &'held str)>,
) -> impl Iterator<Item = (String, Vec<&'held str>)> {
    let mut groups: BTreeMap<String, Vec<&str>> = BTreeMap::new();
    for (key, value) in rows {
        groups.entry(key).or_default().push(value);
    }
    groups.into_iter().filter(|(_, rows)| rows.len() > 1)
}

pub(crate) fn doubled(state: &State<'_>) -> Vec<Finding> {
    let hooks = state.rows("webhooks").iter().map(|hook| {
        let key = format!("{:?} on {}", text(hook, "name"), text(hook, "channel_id"));
        (key, text(hook, "id"))
    });
    let found = alike(hooks).map(|(key, ids)| {
        let says = format!("{} webhooks are named {key}: {}", ids.len(), ids.join(", "));
        Finding::of(Severity::Warning, "duplicate-webhook", says)
    });
    found.collect()
}

pub(crate) fn collided(state: &State<'_>) -> Vec<Finding> {
    let mut found = Vec::new();
    for (section, kind) in [
        ("roles", "role"),
        ("channels", "channel"),
        ("categories", "category"),
    ] {
        let rows = state.rows(section).iter();
        let rows = rows.filter(|row| !is_managed(row) && !is_everyone(row, state));
        let named = rows.map(|row| (slug(text(row, "name")), text(row, "name")));
        for (slug, names) in alike(named.filter(|(slug, _)| !slug.is_empty())) {
            let says = format!("{kind} names meet in {slug:?}: {}", names.join(" | "));
            found.push(Finding::of(Severity::Warning, "slug-collision", says));
        }
    }
    found
}

pub(crate) fn untopical(state: &State<'_>) -> Vec<Finding> {
    let is_bare = |row: &&Value| {
        let is_spoken = code(row, "type").is_some_and(|code| TOPICLESS.contains(&code));
        !is_spoken && text(row, "topic").is_empty()
    };
    let bare = state.rows("channels").iter().filter(is_bare);
    let names: Vec<&str> = bare.map(|row| text(row, "name")).collect();
    let says = "channels have no topic";
    single(Severity::Info, "missing-topic", says, &names, 15)
}

pub(crate) fn unused(state: &State<'_>) -> Vec<Finding> {
    let held = placed(state)
        .flat_map(rights)
        .filter(|right| is_role(right));
    let held: BTreeSet<&str> = held.map(|right| text(right, "id")).collect();
    let is_unused = |role: &&Value| {
        let bits = role.pointer("/permissions/bits").and_then(Value::as_str);
        let is_bare = bits == Some(NO_RIGHTS) && !held.contains(text(role, "id"));
        is_bare && !is_managed(role) && !is_everyone(role, state)
    };
    let roles = state.rows("roles").iter().filter(is_unused);
    let names: Vec<&str> = roles.map(|role| text(role, "name")).collect();
    let says = "roles have no right of their own and none in a channel";
    single(Severity::Info, "unused-role", says, &names, 20)
}

pub(crate) fn uninvited(state: &State<'_>) -> Found {
    let invites = state.rows("invites");
    if invites.iter().any(|invite| code(invite, "uses").is_none()) {
        return Err("Discord told no uses of the invites".to_string());
    }
    let unused = invites
        .iter()
        .filter(|invite| code(invite, "uses") == Some(0));
    let codes: Vec<&str> = unused.map(|invite| text(invite, "code")).collect();
    let says = "invites were never used";
    Ok(single(Severity::Info, "unused-invite", says, &codes, 5))
}

pub(crate) fn unmoderated(state: &State<'_>) -> Vec<Finding> {
    let rules = state.rows("automod").iter();
    let held: Vec<i64> = rules
        .filter_map(|rule| code(rule, "trigger_type"))
        .collect();
    let wanted = [
        (KEYWORD, "missing-automod-keyword", "no rule filters words"),
        (SPAM, "missing-automod-spam", "no rule filters spam"),
    ];
    let missing = wanted.into_iter().filter(|(code, ..)| !held.contains(code));
    let found =
        missing.map(|(_, check, says)| Finding::of(Severity::Info, check, says.to_string()));
    found.collect()
}

pub(crate) fn unfed(state: &State<'_>) -> Found {
    if state.hints.hooked.is_empty() {
        return Err("no channel of a --config is marked webhookExpected".to_string());
    }
    let hooks = state.rows("webhooks").iter();
    let fed: BTreeSet<&str> = hooks.map(|hook| text(hook, "channel_id")).collect();
    let is_unfed = |row: &&Value| {
        let id = text(row, "id");
        state.hints.hooked.contains(id) && !fed.contains(id)
    };
    let rows = state.rows("channels").iter().filter(is_unfed);
    let found = rows.map(|row| {
        let says = format!(
            "the channel {:?} expects a webhook and has none",
            text(row, "name")
        );
        Finding::of(Severity::Warning, "feed-channel-missing-webhook", says).on(row)
    });
    Ok(found.collect())
}
