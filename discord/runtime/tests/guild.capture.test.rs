use std::fs;
use std::os::unix::fs::PermissionsExt;

use bootstrap::Scratch;
use serde_json::{Value, json};

use crate::tests::mutation_answer::told;
use crate::tests::request_planted::{Answer, Failure};

const CHANNELS: &str = r#"[{"id":"1","type":4,"name":"hall"},{"id":"2","type":0,"name":"talk","permission_overwrites":[{"id":"9","type":0,"allow":"1024","deny":"0"}]}]"#;
const HOOKS: &str =
    r#"[{"id":"3","name":"feed","token":"planted-token","url":"https://planted/hook"}]"#;
const DENIED: &str = r#"{"code":50013,"message":"Missing Permissions"}"#;
const NO_SCREEN: &str = r#"{"code":10069,"message":"Unknown guild Welcome Screen"}"#;

fn users(from: u64, count: u64) -> &'static str {
    let rows: Vec<Value> = (from..from + count)
        .map(|id| json!({"user": {"id": id.to_string()}}))
        .collect();
    Box::leak(json!(rows).to_string().into_boxed_str())
}

fn capture(
    scratch: &Scratch,
    more: &[&str],
    answers: Vec<Answer>,
) -> Result<(Value, Value, Vec<String>), Failure> {
    let path = scratch.root().join("capture.json");
    let name = path.to_string_lossy().to_string();
    let words = [&["state:extract", "--out", &name][..], more].concat();
    let (answer, heard) = told(scratch, 0, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["writtenTo"], json!(name));
    let rights = fs::metadata(&path)?.permissions().mode();
    assert_eq!(rights & 0o777, 0o600);
    Ok((
        answer,
        serde_json::from_str(&fs::read_to_string(path)?)?,
        heard,
    ))
}

#[test]
fn a_capture_masks_the_addresses_and_names_what_it_could_not_read() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-capture-masked")?;
    let more = [
        "--sections",
        "categories,channels,webhooks,invites,welcomeScreen",
    ];
    let answers = || {
        vec![
            (200, CHANNELS, &[][..]),
            (200, HOOKS, &[]),
            (403, DENIED, &[]),
            (404, NO_SCREEN, &[]),
        ]
    };
    let (answer, file, heard) = capture(&scratch, &more, answers())?;
    assert_eq!(heard.len(), 4, "{heard:?}");
    assert_eq!(file["categories"].as_array().map(Vec::len), Some(1));
    assert_eq!(
        file["channels"][0]["permission_overwrites"][0]["allow"],
        json!({"bits": "1024", "names": ["ViewChannel"]})
    );
    assert_eq!(file["webhooks"][0]["token"], Value::Null);
    assert_eq!(file["webhooks"][0]["url"], Value::Null);
    assert_eq!(file["webhooks"][0]["name"], json!("feed"));
    assert_eq!(file["welcomeScreen"], Value::Null);
    assert_eq!(answer["counts"]["invites"], json!("unread"));
    let reason = file["unread"]["invites"].as_str();
    assert!(reason.is_some_and(|reason| reason.contains("Missing Permissions")));
    let more = [&more[..], &["--unmask"]].concat();
    let (_, file, _) = capture(&scratch, &more, answers())?;
    assert_eq!(file["webhooks"][0]["token"], json!("planted-token"));
    Ok(())
}

#[test]
fn members_are_read_past_one_page_and_a_cap_is_told() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-capture-pages")?;
    let more = ["--sections", "members", "--maxMembers", "1500"];
    let answers = vec![(200, users(1, 1000), &[][..]), (200, users(1001, 500), &[])];
    let (answer, file, heard) = capture(&scratch, &more, answers)?;
    assert_eq!(file["members"].as_array().map(Vec::len), Some(1500));
    assert_eq!(answer["capped"], json!(["members"]));
    assert!(heard[0].ends_with("/members?limit=1000"), "{heard:?}");
    assert!(
        heard[1].ends_with("/members?limit=500&after=1000"),
        "{heard:?}"
    );
    let answers = vec![(200, users(1, 1000), &[][..]), (200, users(1001, 20), &[])];
    let (answer, _, _) = capture(&scratch, &more, answers)?;
    assert_eq!(answer["capped"], json!([]));
    assert_eq!(answer["counts"]["members"], json!(1020));
    Ok(())
}

#[test]
fn an_audit_reads_the_server_and_tells_one_severity() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-audit")?;
    let words = ["audit:run", "--severity", "warning"];
    let answers = vec![
        (200, r#"{"id":"100000000000000001","name":"x"}"#, &[][..]),
        (
            200,
            r#"[{"id":"100000000000000001","name":"@everyone","position":0,"permissions":"0"}]"#,
            &[],
        ),
        (200, CHANNELS, &[]),
        (200, HOOKS, &[]),
        (403, DENIED, &[]),
        (200, "[]", &[]),
    ];
    let (answer, heard) = told(&scratch, 0, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert!(heard.iter().all(|call| call.starts_with("GET")));
    let found = answer["findings"].as_array().ok_or("no findings")?;
    let names: Vec<&Value> = found.iter().map(|finding| &finding["check"]).collect();
    assert_eq!(names, ["stale-overwrite"]);
    assert_eq!(answer["counts"]["info"], json!(3));
    let standing = answer["checks"]["unused-invites"].as_str();
    assert!(standing.is_some_and(|standing| standing.contains("Missing Permissions")));
    Ok(())
}

#[test]
fn a_file_that_stood_is_told_and_a_report_that_was_not_posted_is_a_change_in_part()
-> Result<(), Failure> {
    let scratch = Scratch::made("discord-report")?;
    let path = scratch
        .root()
        .join("report.json")
        .to_string_lossy()
        .to_string();
    let words = ["state:dump", "--out", &path];
    for is_replaced in [false, true] {
        let (answer, _) = told(&scratch, 1, &words, Vec::new())?;
        let answer = answer.map_err(|refusal| refusal.message)?;
        assert_eq!(answer["writtenTo"], json!(path));
        assert_eq!(answer["replaced"], json!(is_replaced));
    }
    let answers = || (0..6).map(|_| (403, DENIED, &[][..])).collect();
    let (answer, heard) = told(&scratch, 1, &["audit:run", "--post"], answers())?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert!(
        heard.iter().all(|call| call.starts_with("GET")),
        "{heard:?}"
    );
    assert_eq!(answer["dryRun"], json!(true));
    assert!(answer["plan"].is_object() && answer["audit"].is_null());
    let words = ["audit:run", "--post", "--apply", "--out", &path];
    let (answer, _) = told(&scratch, 1, &words, answers())?;
    let refusal = answer.err().ok_or("a report without its post passed")?;
    assert_eq!(refusal.code, "E_PART");
    assert!(refusal.message.contains("no audit channel is set"));
    let data = refusal.data.unwrap_or_default();
    assert_eq!(
        (&data["writtenTo"], &data["replaced"]),
        (&json!(path), &json!(true))
    );
    let below = format!("{path}/below");
    for (applies, is_part) in [("--apply", true), ("--dry", false)] {
        let words = ["audit:run", "--post", applies, "--out", &below];
        let (answer, _) = told(&scratch, 1, &words, answers())?;
        let refusal = answer.err().ok_or("an unwritten report passed")?;
        assert!(refusal.message.contains("below: "), "{}", refusal.message);
        assert_eq!(refusal.data.is_some(), is_part);
    }
    Ok(())
}

#[test]
fn an_unknown_section_is_refused_ahead_of_a_call() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-capture-unknown")?;
    let words = ["state:extract", "--out", "x", "--sections", "guild,rolls"];
    let (answer, _) = told(&scratch, 1, &words, Vec::new())?;
    let refusal = answer.err().ok_or("an unknown section was taken")?;
    assert!(refusal.message.contains("no section is a rolls"));
    Ok(())
}

#[test]
fn the_kept_ids_are_told_with_their_absence() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-kept-ids")?;
    let (answer, _) = told(&scratch, 1, &["state:dump"], Vec::new())?;
    assert_eq!(
        answer.map(|answer| answer["exists"].clone()),
        Ok(json!(false))
    );
    let kept = json!({"roles": {"mod": "1"}});
    let path = scratch.root().join(".csd-refs.100000000000000001.json");
    fs::write(path, kept.to_string())?;
    let (answer, _) = told(&scratch, 1, &["state:dump"], Vec::new())?;
    assert_eq!(answer.map(|answer| answer["refs"].clone()), Ok(kept));
    Ok(())
}
