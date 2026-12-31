use serde_json::{Map, Value, json};

use crate::types::finding::{Report, Severity};
use crate::types::kind::Kinds;
use crate::types::mutation::{Act, Part};
use crate::types::mutation_history::Entry;
use crate::types::notice::{Brand, Tone};
use durability::stamped;

const TITLE: &str = "csdiscord";
const AUDIT: &str = "Server Audit";
const DEFAULT: &str = "default";
const NAME: &str = "name";
const ROLE: &str = "role";
const PLACES: [&str; 3] = ["channel", "category", "thread"];
const MOST: usize = 900;
const LINES: [(Severity, &str); 3] = [
    (Severity::Critical, "Critical"),
    (Severity::Warning, "Warnings"),
    (Severity::Info, "Info"),
];

fn listed(title: &str, lines: &[String]) -> Option<Value> {
    if lines.is_empty() {
        return None;
    }
    let mut size = 0;
    let is_fit = |line: &String| {
        size += line.chars().count() + 1;
        size <= MOST
    };
    let rows = lines.iter().map(|line| format!("- {line}"));
    let mut rows: Vec<String> = rows.take_while(is_fit).collect();
    let left = lines.len() - rows.len();
    rows.extend((left > 0).then(|| format!("and {left} more")));
    let name = format!("{title} ({})", lines.len());
    Some(json!({"name": name, "value": rows.join("\n")}))
}

fn text<'held>(row: &'held Map<String, Value>, key: &str) -> Option<&'held str> {
    row.get(key)?.as_str()
}

fn named(kinds: &Kinds, part: &Part, id: Option<&String>) -> String {
    let step = &part.mutation.step;
    let noun = kinds.named(&step.kind).map(|kind| kind.noun.as_str());
    let id = id.or(step.id.as_ref());
    match (step.act, noun, id) {
        (Act::Create | Act::Edit, Some(ROLE), Some(id)) => format!("<@&{id}>"),
        (Act::Create | Act::Edit, Some(noun), Some(id)) if PLACES.contains(&noun) => {
            format!("<#{id}>")
        }
        _ => {
            let inverse = part.mutation.inverse.as_ref();
            let name = text(&step.fields, NAME);
            let name = name.or_else(|| text(&inverse?.fields, NAME));
            let id = id.map_or("", String::as_str);
            let words = [step.kind.as_str(), name.unwrap_or_default(), id];
            let words = words.into_iter().filter(|word| !word.is_empty());
            words.collect::<Vec<&str>>().join(" ")
        }
    }
}

fn tied(part: &Part) -> String {
    let step = &part.mutation.step;
    let values = step.fields.iter().filter_map(|(key, value)| {
        let value = value
            .as_str()
            .map_or_else(|| value.to_string(), ToString::to_string);
        (key != "type").then(|| format!("{key} {value}"))
    });
    let values: Vec<String> = values.collect();
    format!("{}: {}", step.kind, values.join(", "))
}

fn fields_of(part: &Part) -> String {
    let step = &part.mutation.step;
    let keys = step.fields.keys().chain(step.apart.keys());
    let keys: Vec<String> = keys.map(|key| format!("`{key}`")).collect();
    keys.join(" ")
}

fn bare(mut row: Value) -> Value {
    if let Some(row) = row.as_object_mut() {
        row.retain(|_, value| !value.is_null());
    }
    row
}

pub(crate) fn branded(mut embed: Value, brand: &Brand, tone: Tone) -> Value {
    let colour = brand.colors.get(tone.name());
    let colour = colour.or_else(|| brand.colors.get(DEFAULT));
    embed["color"] = json!(colour.copied().unwrap_or_else(|| tone.colour()));
    if let Some(footer) = &brand.footer {
        embed["footer"] = bare(json!({"text": footer.text, "icon_url": footer.icon_url}));
    }
    if let Some(author) = &brand.author {
        let icon = &author.icon_url;
        embed["author"] = bare(json!({"name": author.name, "icon_url": icon, "url": author.url}));
    }
    if let Some(url) = &brand.thumbnail_url {
        embed["thumbnail"] = json!({"url": url});
    }
    embed
}

pub(crate) fn changed(
    kinds: &Kinds,
    entry: &Entry,
    (ids, open): (&[Option<String>], &[Value]),
    brand: &Brand,
) -> Value {
    let (mut made, mut edited, mut gone, mut ties) = (vec![], vec![], vec![], vec![]);
    let mut done = 0;
    for (part, id) in entry.parts.iter().zip(ids) {
        if id.is_none() {
            continue;
        }
        done += 1;
        let step = &part.mutation.step;
        if kinds.tied(&step.kind).is_some() {
            let sign = if step.act == Act::Delete {
                "cleared"
            } else {
                "set"
            };
            ties.push(format!("{sign} {}", tied(part)));
            continue;
        }
        let name = named(kinds, part, id.as_ref());
        match step.act {
            Act::Create => made.push(name),
            Act::Edit => edited.push(format!("{name} {}", fields_of(part))),
            Act::Delete => gone.push(name),
        }
    }
    let left = open.iter().map(|row| {
        let reason = row.get("failed").or_else(|| row.get("unsure"));
        let reason = reason.and_then(Value::as_str).unwrap_or("it was not tried");
        let says = row.get("says").and_then(Value::as_str).unwrap_or_default();
        format!("{says}: {reason}")
    });
    let left: Vec<String> = left.collect();
    let reason = entry
        .reason
        .as_ref()
        .map(|reason| json!({"name": "Reason", "value": reason}));
    let fields = [
        listed("Created", &made),
        listed("Changed", &edited),
        listed("Relations", &ties),
        listed("Deleted", &gone),
        listed("Open", &left),
        reason,
    ];
    let fields: Vec<Value> = fields.into_iter().flatten().collect();
    let tone = match (left.is_empty(), done) {
        (true, 1) => Tone::Info,
        (true, _) => Tone::Success,
        (false, 0) => Tone::Error,
        (false, _) => Tone::Warning,
    };
    let embed = json!({
        "title": format!("{TITLE} {}", entry.command),
        "description": format!("**{done}** of {} parts done", entry.parts.len()),
        "fields": fields,
        "timestamp": stamped(entry.at_ms),
    });
    branded(embed, brand, tone)
}

pub(crate) fn audited(report: &Report, brand: &Brand, at_ms: u64) -> Value {
    let of = |severity: Severity| {
        let rows = report
            .findings
            .iter()
            .filter(|row| row.severity == severity);
        rows.map(|row| row.message.clone()).collect::<Vec<String>>()
    };
    let mut fields: Vec<Value> = LINES
        .iter()
        .filter_map(|(severity, title)| listed(title, &of(*severity)))
        .collect();
    let unrun = report
        .checks
        .iter()
        .filter(|(_, standing)| standing.starts_with("not run"));
    let unrun: Vec<String> = unrun
        .map(|(name, standing)| format!("{name}: {standing}"))
        .collect();
    fields.extend(listed("Checks that did not run", &unrun));
    let tone = match (of(Severity::Critical).len(), of(Severity::Warning).len()) {
        (0, 0) => Tone::Success,
        (0, _) => Tone::Warning,
        _ => Tone::Error,
    };
    let run = report.checks.len() - unrun.len();
    let embed = json!({
        "title": AUDIT,
        "description": format!("**{}** findings of {run} checks", report.findings.len()),
        "fields": fields,
        "timestamp": stamped(at_ms),
    });
    branded(embed, brand, tone)
}
