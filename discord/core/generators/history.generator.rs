use crate::converters::address::encoded;
use crate::converters::identity::stamped;
use crate::types::history_guild::{Row, Seen, Slice};

const UNDO: &str = "undo";
const STYLE: &str = r#"
:root { color-scheme: dark; }
* { box-sizing: border-box; }
body { margin: 0; background: #1a1b1f; color: #e4e4e7; font: 13px/1.45 ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
a { color: inherit; }
header { display: flex; flex-wrap: wrap; gap: 8px 24px; align-items: baseline; padding: 14px 20px; background: #0f1014; border-bottom: 1px solid #2a2b30; }
h1 { margin: 0; font-size: 15px; }
h2 { margin: 0 0 12px; font-size: 12px; color: #a1a1aa; }
nav a { margin-right: 12px; color: #a1a1aa; }
nav a[aria-current] { color: #fafafa; font-weight: 600; }
input { padding: 6px 10px; background: #14151a; border: 1px solid #52525b; border-radius: 6px; color: #fafafa; font: inherit; }
.framed { display: flex; flex-direction: column; height: 100vh; }
iframe { flex: 1; width: 100%; border: 0; }
main { display: grid; grid-template-columns: 280px 1fr; }
aside { padding: 16px; background: #14151a; border-right: 1px solid #2a2b30; }
aside dl { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; margin: 4px 0 12px 12px; font-size: 11px; }
dt, dd { margin: 0; overflow-wrap: anywhere; }
dd, .soft { color: #a1a1aa; }
.timeline { padding: 16px 20px; min-width: 0; }
.entry { margin-bottom: 8px; background: #14151a; border: 1px solid #2a2b30; border-radius: 8px; }
.head { display: flex; flex-wrap: wrap; gap: 4px 12px; padding: 10px 14px; cursor: pointer; text-decoration: none; }
.says { flex: 1; color: #a1a1aa; overflow-wrap: anywhere; }
.standing { padding: 1px 8px; border-radius: 4px; background: #27272a; }
.done { background: #14532d; color: #86efac; }
.open { background: #7f1d1d; color: #fecaca; }
.bare { background: #422006; color: #fcd34d; }
.reason { font-style: italic; color: #c7d2fe; }
pre { margin: 0; padding: 10px 14px; border-top: 1px solid #2a2b30; font-size: 11px; white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 700px) { main { display: block; } }
"#;

pub(crate) fn escaped(text: &str) -> String {
    let mut found = String::with_capacity(text.len());
    for letter in text.chars() {
        match letter {
            '&' => found.push_str("&amp;"),
            '<' => found.push_str("&lt;"),
            '>' => found.push_str("&gt;"),
            '"' => found.push_str("&quot;"),
            '\'' => found.push_str("&#39;"),
            _ => found.push(letter),
        }
    }
    found
}

fn document(title: &str, body: &str) -> String {
    let title = escaped(title);
    format!(
        "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width\">\n<title>csdiscord journal: {title}</title>\n<style>{STYLE}</style>\n</head>\n{body}\n</html>\n"
    )
}

fn label(slice: &Slice) -> String {
    let guild = &slice.guild;
    let name = slice.name.as_ref();
    name.map_or_else(|| guild.clone(), |name| format!("{name} ({guild})"))
}

fn standing(row: &Row) -> (&'static str, String) {
    if row.open > 0 {
        return ("open", format!("{} open", row.open));
    }
    if row.is_undone {
        return ("undone", "undone".to_string());
    }
    if row.command == UNDO {
        return ("done", "undo".to_string());
    }
    if row.has_inverse {
        return ("done", "done".to_string());
    }
    ("bare", "no inverse".to_string())
}

fn head(row: &Row) -> String {
    let (tone, standing) = standing(row);
    let reason = row.reason.as_deref().map(escaped);
    let reason = reason.map(|reason| format!("<span class=\"reason\">{reason}</span>"));
    format!(
        "<strong>{}</strong><span class=\"standing {tone}\">{standing}</span><span class=\"says\">{}</span>{}<time class=\"soft\">{}</time>",
        escaped(&row.command),
        escaped(&row.says),
        reason.unwrap_or_default(),
        stamped(row.at_ms),
    )
}

fn body(row: &Row) -> String {
    format!("<pre>{}</pre>", escaped(&format!("{:#}", row.body)))
}

fn refs(slice: &Slice) -> String {
    let kinds = slice.refs.as_object().into_iter().flatten();
    let kinds = kinds.filter_map(|(kind, rows)| Some((kind, rows.as_object()?)));
    let kinds = kinds.filter(|(_, rows)| !rows.is_empty());
    let kinds = kinds.map(|(kind, rows)| {
        let count = rows.len();
        let rows = rows.iter().map(|(name, id)| {
            let id = id.as_str().map_or_else(|| id.to_string(), ToString::to_string);
            format!("<dt>{}</dt><dd>{}</dd>", escaped(name), escaped(&id))
        });
        let rows: String = rows.collect();
        format!("<h3>{} ({count})</h3><dl>{rows}</dl>", escaped(kind))
    });
    let kinds: String = kinds.collect();
    let kinds = if kinds.is_empty() {
        "<p class=\"soft\">no id is kept for this server</p>".to_string()
    } else {
        kinds
    };
    format!("<aside><h2>Kept ids</h2>{kinds}</aside>")
}

fn part(slice: &Slice, entries: &str, shown: usize) -> String {
    let entries = if entries.is_empty() {
        "<p class=\"soft\">no change to show</p>"
    } else {
        entries
    };
    format!(
        "<main>{}<section class=\"timeline\"><h2>{shown} of {} changes</h2>{entries}</section></main>",
        refs(slice),
        slice.total,
    )
}

fn is_found(row: &Row, search: &str) -> bool {
    let reason = row.reason.as_deref().unwrap_or_default();
    let mut texts = [row.command.as_str(), &row.says, reason].into_iter();
    texts.any(|text| text.to_lowercase().contains(search))
}

fn place(guild: &str, seen: &Seen, open: Option<u64>) -> String {
    let open = open.map_or_default(|at| format!("&open={at}"));
    let search = encoded(&seen.search);
    escaped(&format!("/entries?guild={guild}&q={search}{open}"))
}

pub(crate) fn live(slice: &Slice, seen: &Seen) -> String {
    let search = seen.search.to_lowercase();
    let rows = slice.rows.iter().filter(|row| is_found(row, &search));
    let rows: Vec<&Row> = rows.collect();
    let entries = rows.iter().map(|row| {
        let is_open = seen.open == Some(row.at_ms);
        let next = place(&slice.guild, seen, (!is_open).then_some(row.at_ms));
        let body = if is_open { body(row) } else { String::new() };
        let head = head(row);
        format!(
            "<article class=\"entry\"><a class=\"head\" href=\"{next}\" aria-expanded=\"{is_open}\">{head}</a>{body}</article>"
        )
    });
    let entries: String = entries.collect();
    let part = part(slice, &entries, rows.len());
    document(&label(slice), &format!("<body>{part}</body>"))
}

pub(crate) fn framed(slices: &[Slice], active: &Slice) -> String {
    let links = slices.iter().map(|slice| {
        let is_active = slice.guild == active.guild;
        let mark = if is_active { " aria-current=\"page\"" } else { "" };
        let label = escaped(&label(slice));
        format!("<a href=\"/?guild={}\"{mark}>{label}</a>", slice.guild)
    });
    let links: String = links.collect();
    let guild = &active.guild;
    let body = format!(
        "<body class=\"framed\"><header><h1>csdiscord journal</h1><nav aria-label=\"Servers\">{links}</nav><form action=\"/entries\" target=\"entries\"><input type=\"hidden\" name=\"guild\" value=\"{guild}\"><input type=\"search\" name=\"q\" aria-label=\"Search the changes\" placeholder=\"command, change or reason\"></form></header><iframe name=\"entries\" title=\"Changes\" src=\"/entries?guild={guild}\"></iframe></body>"
    );
    document(&label(active), &body)
}

pub(crate) fn saved(slices: &[Slice], at_ms: u64) -> String {
    let links = slices.iter().map(|slice| {
        let label = escaped(&label(slice));
        format!("<a href=\"#g{}\">{label}</a>", slice.guild)
    });
    let links: String = links.collect();
    let parts = slices.iter().map(|slice| {
        let entries = slice.rows.iter().map(|row| {
            let (head, body) = (head(row), body(row));
            format!("<details class=\"entry\"><summary class=\"head\">{head}</summary>{body}</details>")
        });
        let entries: String = entries.collect();
        let part = part(slice, &entries, slice.rows.len());
        let label = escaped(&label(slice));
        format!("<section id=\"g{}\"><header><h2>{label}</h2></header>{part}</section>", slice.guild)
    });
    let parts: String = parts.collect();
    let body = format!(
        "<body><header><h1>csdiscord journal</h1><nav aria-label=\"Servers\">{links}</nav><span class=\"soft\">saved {}</span></header>{parts}</body>",
        stamped(at_ms),
    );
    let title = slices.first().map_or_default(label);
    document(&title, &body)
}
