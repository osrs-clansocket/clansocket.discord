use serde_json::Value;

use crate::types::finding::{Finding, Found, Severity, State};

const DANGEROUS: [&str; 9] = [
    "Administrator",
    "ManageGuild",
    "ManageRoles",
    "ManageChannels",
    "ManageWebhooks",
    "ManageMessages",
    "BanMembers",
    "KickMembers",
    "MentionEveryone",
];
const WIDE: [&str; 6] = [
    "ManageRoles",
    "ManageChannels",
    "ManageWebhooks",
    "ManageMessages",
    "ModerateMembers",
    "ManageThreads",
];
const WIDEST: [&str; 4] = ["Administrator", "ManageGuild", "BanMembers", "KickMembers"];
const VIEW: &str = "ViewChannel";
const SEND: &str = "SendMessages";
const ANNOUNCEMENT: i64 = 5;
const ROLE: i64 = 0;
pub(crate) const ALLOW: &str = "/allow/names";
pub(crate) const DENY: &str = "/deny/names";
pub(crate) const BASE: &str = "/permissions/names";

pub(crate) fn text<'held>(row: &'held Value, key: &str) -> &'held str {
    row.get(key).and_then(Value::as_str).unwrap_or_default()
}

pub(crate) fn names<'held>(row: &'held Value, place: &str) -> Vec<&'held str> {
    let names = row.pointer(place).and_then(Value::as_array);
    let names = names.into_iter().flatten();
    names.filter_map(Value::as_str).collect()
}

pub(crate) fn rights(row: &Value) -> impl Iterator<Item = &Value> {
    let rows = row.get("permission_overwrites").and_then(Value::as_array);
    rows.into_iter().flatten()
}

pub(crate) fn is_role(right: &Value) -> bool {
    right.get("type").and_then(Value::as_i64) == Some(ROLE)
}

pub(crate) fn placed<'held>(
    state: &State<'held>,
) -> impl Iterator<Item = &'held Value> + use<'held> {
    let categories = state.rows("categories").iter();
    state.rows("channels").iter().chain(categories)
}

fn everyone<'held>(row: &'held Value, state: &State<'_>) -> Option<&'held Value> {
    rights(row).find(|right| text(right, "id") == state.guild("id"))
}

pub(crate) fn is_everyone(role: &Value, state: &State<'_>) -> bool {
    text(role, "id") == state.guild("id")
}

fn position(role: &Value) -> i64 {
    let position = role.get("position").and_then(Value::as_i64);
    position.unwrap_or_default()
}

pub(crate) fn is_managed(role: &Value) -> bool {
    role.get("managed") == Some(&Value::Bool(true))
}

fn highest(state: &State<'_>) -> i64 {
    let roles = state.rows("roles").iter();
    let own = roles.filter(|role| !is_managed(role) && !is_everyone(role, state));
    own.map(position).max().unwrap_or_default()
}

pub(crate) fn dangerous(state: &State<'_>) -> Vec<Finding> {
    let mut found = Vec::new();
    for row in placed(state) {
        let allowed = everyone(row, state).map(|right| names(right, ALLOW));
        for name in allowed.into_iter().flatten() {
            if DANGEROUS.contains(&name) {
                let says = format!("@everyone has {name} allowed on {}", text(row, "name"));
                found.push(
                    Finding::of(Severity::Critical, "dangerous-everyone-overwrite", says).on(row),
                );
            }
        }
    }
    let mut roles = state.rows("roles").iter();
    if let Some(role) = roles.find(|role| is_everyone(role, state)) {
        for name in names(role, BASE) {
            if DANGEROUS.contains(&name) {
                let says = format!("@everyone has {name} on the whole server");
                found.push(
                    Finding::of(Severity::Critical, "dangerous-everyone-base-perm", says).on(role),
                );
            }
        }
    }
    found
}

pub(crate) fn inflated(state: &State<'_>) -> Vec<Finding> {
    let highest = highest(state);
    let guild = state.guild("name").to_lowercase();
    let is_owner = |role: &Value| {
        let is_top = position(role) == highest && names(role, BASE).contains(&"Administrator");
        text(role, "name").to_lowercase() == guild || is_top
    };
    let is_exempt = |role: &Value| {
        is_managed(role)
            || is_everyone(role, state)
            || is_owner(role)
            || state.hints.trusted.contains(text(role, "id"))
    };
    let mut found = Vec::new();
    for role in state.rows("roles").iter().filter(|role| !is_exempt(role)) {
        for name in names(role, BASE) {
            let severity = if WIDEST.contains(&name) {
                Severity::Critical
            } else if WIDE.contains(&name) {
                Severity::Warning
            } else {
                continue;
            };
            let says = format!(
                "the role {:?} has {name} on the whole server",
                text(role, "name")
            );
            found.push(Finding::of(severity, "role-inflation", says).on(role));
        }
    }
    found
}

pub(crate) fn divergent(state: &State<'_>) -> Vec<Finding> {
    let mut found = Vec::new();
    for category in state.rows("categories") {
        let id = text(category, "id");
        let Some(right) = everyone(category, state) else {
            continue;
        };
        if state.hints.divergent.contains(id) {
            continue;
        }
        let channels = state.rows("channels").iter();
        for child in channels.filter(|child| text(child, "parent_id") == id) {
            let Some(own) = everyone(child, state) else {
                continue;
            };
            let both = |first: &str, second: &str| {
                names(right, first).contains(&VIEW) && names(own, second).contains(&VIEW)
            };
            let says = match (both(ALLOW, DENY), both(DENY, ALLOW)) {
                (true, _) => "shows itself to @everyone, and hidden is",
                (_, true) => "is hidden from @everyone, and shown is",
                _ => continue,
            };
            let (category, name) = (text(category, "name"), text(child, "name"));
            let says = format!("the category {category:?} {says} {name:?}");
            found.push(Finding::of(Severity::Warning, "cat-child-view-divergence", says).on(child));
        }
    }
    found
}

pub(crate) fn lowered(state: &State<'_>) -> Found {
    let name = state.hints.bot.as_ref();
    let name = name.ok_or("no --botRoleName names the role of the bot")?;
    let mut roles = state.rows("roles").iter();
    let role = roles.find(|role| text(role, "name") == name);
    let role = role.ok_or_else(|| format!("no role has the name {name:?}"))?;
    let (own, highest) = (position(role), highest(state));
    if own >= highest {
        return Ok(Vec::new());
    }
    let says = format!(
        "the bot's role {name:?} stands at {own}, below the highest role at {highest}. The bot changes no role at {own} or above"
    );
    Ok(vec![
        Finding::of(Severity::Warning, "bot-hierarchy", says).on(role),
    ])
}

fn after(can_send: bool, right: Option<&Value>) -> bool {
    match right {
        Some(right) if names(right, ALLOW).contains(&SEND) => true,
        Some(right) if names(right, DENY).contains(&SEND) => false,
        _ => can_send,
    }
}

pub(crate) fn posted(state: &State<'_>) -> Vec<Finding> {
    let mut roles = state.rows("roles").iter();
    let base = roles.find(|role| is_everyone(role, state));
    let base = base.is_none_or(|role| names(role, BASE).contains(&SEND));
    let is_open = |channel: &&Value| {
        let parent = text(channel, "parent_id");
        let mut categories = state.rows("categories").iter();
        let category = categories.find(|category| text(category, "id") == parent);
        let within = after(
            base,
            category.and_then(|category| everyone(category, state)),
        );
        let is_news = channel.get("type").and_then(Value::as_i64) == Some(ANNOUNCEMENT);
        is_news && after(within, everyone(channel, state))
    };
    let open = state.rows("channels").iter().filter(is_open);
    let found = open.map(|channel| {
        let name = text(channel, "name");
        let says = format!("everyone can post in the announcement channel {name:?}");
        Finding::of(Severity::Warning, "announcement-open-posting", says).on(channel)
    });
    found.collect()
}
