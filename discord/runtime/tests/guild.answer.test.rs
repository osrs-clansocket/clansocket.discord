use std::fs;

use bootstrap::Scratch;
use serde_json::{Value, json};

use crate::storage::mutation::Journal;
use crate::tests::mutation_answer::told;
use crate::tests::request_planted::Failure;

const GUILD: &str = "100000000000000001";
const AT_MS: u64 = 1_800_000_000_000;
const MADE: &str = "1593540240998400000";
const SERVER: &str = r#"{"id":"100000000000000001","name":"x","owner_id":"100000000000000901","icon":"a_1f","banner":null,"verification_level":2,"preferred_locale":"en-GB","approximate_member_count":3}"#;
const TWO: &str = r#"[{"id":"1"},{"id":"2"}]"#;
const ONE: &str = r#"[{"id":"1"}]"#;
const OLD: &str = "GIF89a-old";
const GUIDE: &str = r#"{"guild_id":"100000000000000001","enabled":true,"mode":0,"default_channel_ids":[],"prompts":[{"id":"100000000000000804","type":0,"title":"What do you play?","single_select":true,"required":false,"in_onboarding":true,"options":[{"id":"100000000000000805","title":"Raids","description":null,"channel_ids":["100000000000000202"],"role_ids":["100000000000000101"],"emoji":{"id":null,"name":"x","animated":false}}]}]}"#;

fn prompts(further: &[Value]) -> String {
    let raids = json!({
        "title": "Raids", "channels": ["100000000000000202"], "roles": ["100000000000000101"], "emoji": {"name": "x"}
    });
    let mut options = vec![raids];
    options.extend_from_slice(further);
    json!([{
        "type": "multiple_choice", "title": "What do you play?", "singleSelect": true, "required": false,
        "inOnboarding": true, "options": options
    }])
    .to_string()
}

#[test]
fn the_server_shows_its_settings_and_its_counts() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-guild-show")?;
    let answers = vec![
        (200, SERVER, &[][..]),
        (200, SERVER, &[]),
        (200, SERVER, &[]),
        (200, TWO, &[]),
        (200, ONE, &[]),
    ];
    let (answer, heard) = told(&scratch, 1, &["guild:show"], answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    let expected = json!({
        "id": GUILD, "kind": "server", "name": "x", "verification": "medium", "locale": "en-GB", "icon": "a_1f",
        "banner": null, "ownerId": "100000000000000901", "createdAt": "2015-10-03T22:44:17.910Z",
        "memberCount": 3, "channelCount": 2, "roleCount": 1
    });
    assert_eq!(answer, expected);
    assert_eq!(heard[2], format!("GET /guilds/{GUILD}?with_counts=true"));
    Ok(())
}

#[test]
fn a_picture_comes_from_a_file_and_the_former_one_goes_back() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-guild-picture")?;
    let file = scratch.root().join("new.gif");
    fs::write(&file, "GIF89a-newer")?;
    let path = file.to_string_lossy().to_string();
    let words = ["guild:edit", "--icon", &path, "--apply"];
    let answers = vec![(200, SERVER, &[][..]), (200, OLD, &[]), (200, SERVER, &[])];
    let (answer, heard) = told(&scratch, 1, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    let shown = &answer["plan"]["parts"][0]["mutation"];
    assert_eq!(
        shown["step"]["fields"],
        json!({"icon": "a gif picture of 12 bytes"})
    );
    assert_eq!(
        heard,
        [
            format!("GET /guilds/{GUILD}"),
            format!("GET /icons/{GUILD}/a_1f.gif "),
            format!("PATCH /guilds/{GUILD}")
        ]
    );
    let entries = Journal::open(scratch.root(), GUILD)?.entries()?;
    let inverse = entries[0].parts[0].mutation.inverse.as_ref();
    let icon = inverse.map(|step| step.fields["icon"].clone());
    assert_eq!(icon, Some(json!("data:image/gif;base64,R0lGODlhLW9sZA==")));
    let words = ["undo", "--entry", "1", "--apply"];
    let (answer, heard) = told(&scratch, 2, &words, vec![(200, SERVER, &[])])?;
    assert!(answer.is_ok(), "{answer:?}");
    assert_eq!(heard, [format!("PATCH /guilds/{GUILD}")]);
    Ok(())
}

#[test]
fn the_first_picture_is_removed_again() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-guild-first")?;
    let file = scratch.root().join("first.gif");
    fs::write(&file, "GIF89a-first")?;
    let path = file.to_string_lossy().to_string();
    let words = ["guild:edit", "--banner", &path, "--apply"];
    let answers = vec![(200, SERVER, &[][..]), (200, SERVER, &[])];
    let (answer, heard) = told(&scratch, 1, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    let shown = &answer["plan"]["parts"][0]["mutation"];
    assert_eq!(shown["inverse"]["fields"], json!({"banner": null}));
    assert_eq!(shown["lost"], json!([]));
    assert_eq!(heard.len(), 2, "{heard:?}");
    let words = ["undo", "--entry", "1", "--apply"];
    let (answer, heard) = told(&scratch, 2, &words, vec![(200, SERVER, &[])])?;
    assert!(answer.is_ok(), "{answer:?}");
    assert_eq!(heard, [format!("PATCH /guilds/{GUILD}")]);
    Ok(())
}

#[test]
fn a_former_picture_that_is_not_read_is_named_as_lost() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-guild-lost")?;
    let words = ["guild:edit", "--icon", "null"];
    let answers = vec![(200, SERVER, &[][..]), (404, "", &[])];
    let (answer, _) = told(&scratch, 1, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    let shown = &answer["plan"]["parts"][0]["mutation"];
    assert_eq!(shown["inverse"], Value::Null);
    assert_eq!(shown["lost"], json!(["its former picture"]));
    Ok(())
}

#[test]
fn a_folder_and_another_file_are_no_picture() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-guild-folder")?;
    let file = scratch.root().join("note.txt");
    fs::write(&file, "a note")?;
    let folder = scratch.root().to_string_lossy().to_string();
    let file = file.to_string_lossy().to_string();
    for (path, says) in [(&folder, "it is no file"), (&file, "it is no gif")] {
        let words = ["guild:edit", "--icon", path, "--apply"];
        let (answer, _) = told(&scratch, 1, &words, vec![(200, SERVER, &[])])?;
        let refusal = answer.err().ok_or("the picture was taken")?;
        assert!(refusal.message.contains(says), "{}", refusal.message);
    }
    Ok(())
}

#[test]
fn a_question_that_stands_keeps_its_ids_and_a_new_answer_gets_one() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-guild-guide")?;
    let more = prompts(&[json!({"title": "Skills"})]);
    let words = ["onboarding:edit", "--prompts", &more, "--apply"];
    let answers = vec![(200, GUIDE, &[][..]), (200, GUIDE, &[])];
    let (answer, heard) = told(&scratch, AT_MS, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    let path = format!("/guilds/{GUILD}/onboarding");
    assert_eq!(heard, [format!("GET {path}"), format!("PUT {path}")]);
    let made = &answer["plan"]["parts"][0]["mutation"]["step"]["fields"]["prompts"][0];
    assert_eq!(made["id"], json!("100000000000000804"));
    let options = &made["options"];
    assert_eq!(options[0]["id"], json!("100000000000000805"));
    assert_eq!(options[0]["emoji_name"], json!("x"));
    assert_eq!(
        options[1],
        json!({
            "id": MADE, "title": "Skills", "description": null, "channel_ids": [], "role_ids": [],
            "emoji_id": null, "emoji_name": null
        })
    );
    Ok(())
}

#[test]
fn the_same_questions_change_nothing() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-guild-same")?;
    let same = prompts(&[]);
    let words = [
        "onboarding:edit",
        "--prompts",
        &same,
        "--mode",
        "default",
        "--apply",
    ];
    let (answer, _) = told(&scratch, AT_MS, &words, vec![(200, GUIDE, &[])])?;
    assert_eq!(answer, Ok(json!({"dryRun": false, "changed": false})));
    Ok(())
}
