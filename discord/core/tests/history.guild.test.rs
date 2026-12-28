use serde_json::{Value, json};

use crate::converters::history_guild::{entered, formerly, latest};
use crate::generators::history::{live, saved};
use crate::types::history_guild::{Row, Seen, Slice};
use crate::types::mutation::Entry;

type Failure = Box<dyn std::error::Error>;

const HOOK: &str = r#"{"ts":"2026-10-12T23:55:00.000Z","verb":"webhook:create","reason":"feed","plan":{"description":"a hook"},"result":{"url":"https://discord.com/api/webhooks/1/planted-secret","token":"planted-token"},"inverse":{"verb":"webhook:delete","args":{"id":"1"}}}"#;
const RUN: &str = r#"{"ts":"2026-10-12T23:56:00.000Z","verb":"apply","plan":{},"result":{"summary":"3 of 5","errors":2},"inverse":null}"#;
const GONE: &str = r#"{"ts":"2026-10-12T23:57:00.000Z","verb":"message:delete","plan":{"content":"</pre><script>alert(1)</script>"},"inverse":null}"#;
const UNDO: &str = r#"{"ts":"2026-10-12T23:58:00.000Z","verb":"undo","plan":{"undoOf":{"ts":"2026-10-12T23:55:00.000Z"}},"inverse":null}"#;

fn rows() -> Result<Vec<Row>, String> {
    [HOOK, RUN, GONE, UNDO].into_iter().map(formerly).collect()
}

fn slice(rows: Vec<Row>, name: &str) -> Slice {
    Slice {
        guild: "7".to_string(),
        name: Some(name.to_string()),
        refs: json!({"roles": {"staff": "42"}, "channels": {}}),
        total: rows.len(),
        rows,
    }
}

#[test]
fn a_page_tells_the_standing_of_each_change() -> Result<(), Failure> {
    let page = live(&slice(latest(rows()?, 9), "Clan"), &Seen::default());
    let at = |text: &str| page.find(text).ok_or(format!("{text} is missing"));
    let order = [
        at("<strong>undo</strong><span class=\"standing done\">undo<")?,
        at("<strong>message:delete</strong><span class=\"standing bare\">no inverse<")?,
        at("<strong>apply</strong><span class=\"standing open\">2 open<")?,
        at("<strong>webhook:create</strong><span class=\"standing undone\">undone<")?,
    ];
    assert!(order.is_sorted(), "{order:?}");
    at("<h2>4 of 4 changes</h2>")?;
    at("<dt>staff</dt><dd>42</dd>")?;
    assert!(!page.contains("<h3>channels"));
    assert!(!page.contains("<pre>"));
    Ok(())
}

#[test]
fn a_page_leaves_out_what_opens_a_webhook_and_runs_no_text() -> Result<(), Failure> {
    let slice = slice(latest(rows()?, 9), "<b>Clan</b>");
    let page = saved(&[slice], 0);
    for secret in ["planted-secret", "planted-token"] {
        assert!(!page.contains(secret), "{secret}");
    }
    assert!(!page.contains("<script"));
    assert!(page.contains("&lt;/pre&gt;&lt;script&gt;alert(1)"));
    assert!(page.contains("&lt;b&gt;Clan&lt;/b&gt; (7)"));
    assert!(page.contains("saved 1970-01-01T00:00:00.000Z"));
    Ok(())
}

#[test]
fn a_search_and_an_opened_change_stay_in_the_address() -> Result<(), Failure> {
    let slice = slice(latest(rows()?, 9), "Clan");
    let open = slice.rows[3].at_ms;
    let seen = Seen {
        guild: None,
        search: "FEED".to_string(),
        open: Some(open),
    };
    let page = live(&slice, &seen);
    assert_eq!(page.matches("<article").count(), 1);
    assert!(page.contains("<h2>1 of 4 changes</h2>"));
    assert!(page.contains("href=\"/entries?guild=7&amp;q=FEED\" aria-expanded=\"true\""));
    assert!(page.contains("<pre>"));
    let shut = live(&slice, &Seen { open: None, ..seen });
    assert!(shut.contains(&format!("&amp;q=FEED&amp;open={open}\" aria-expanded=\"false\"")));
    Ok(())
}

#[test]
fn a_change_with_no_call_is_open_and_the_latest_are_kept() -> Result<(), Failure> {
    let step = json!({"act": "create", "kind": "role", "id": null, "fields": {"name": "Staff"}, "apart": {}});
    let part = json!({"mutation": {"step": step, "inverse": null, "lost": []}, "grounds": [], "replaces": null});
    let parts: Vec<Value> = vec![part; 5];
    let entry = json!({"at_ms": 9, "command": "undo", "reason": null, "undoes": 3, "parts": parts});
    let entry: Entry = serde_json::from_value(entry)?;
    let row = entered(&entry, None);
    assert_eq!(row.open, 1);
    assert_eq!(row.says, "create role Staff, create role Staff, create role Staff, 2 more");
    assert!(!row.has_inverse);
    let former = Row { at_ms: 3, undoes: None, open: 0, ..row.clone() };
    let kept = latest(vec![former.clone(), row], 9);
    assert!(!kept[1].is_undone);
    let kept = latest(kept, 1);
    assert_eq!(kept.iter().map(|row| row.at_ms).collect::<Vec<u64>>(), [9]);
    Ok(())
}
