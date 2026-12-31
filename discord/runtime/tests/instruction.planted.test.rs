use std::fs;

use bootstrap::Scratch;
use invocation::Exit;
use serde_json::{Value, json};

use crate::orchestrators::instruction::{FILE, Places, Told, instructed, told};
use crate::tests::request_planted::Failure;
use crate::types::refusal::Refusal;

const GUILD: &str = "100000000000000001";
const SET: &str = "DISCORD_BOT_TOKEN=planted\nDISCORD_GUILD_ID=100000000000000001\n";

fn answer_of(words: &[String], scratch: &Scratch) -> Told {
    let journal = scratch.root().join("kept/journal");
    let places = Places {
        beside: scratch.root(),
        journal: &journal,
    };
    instructed(words, places, 1)
}

fn asked(settings: &str, words: &[&str]) -> Result<(Value, Exit, bool), Failure> {
    let scratch = Scratch::made("discord-program")?;
    fs::write(scratch.root().join(FILE), settings)?;
    let words: Vec<String> = words.iter().map(ToString::to_string).collect();
    let told = answer_of(&words, &scratch);
    let has_journal = scratch.root().join("kept/journal").exists();
    Ok((serde_json::from_str(&told.text)?, told.exit, has_journal))
}

#[test]
fn the_help_needs_no_setting_and_touches_nothing() -> Result<(), Failure> {
    let (tree, _, _) = asked("", &["--json-tree"])?;
    let described = tree["data"].as_array().map_or(0, Vec::len);
    assert!(described > 0, "{tree}");
    for words in [&[][..], &["--help"]] {
        let (answer, exit, has_journal) = asked("", words)?;
        let commands = answer["data"]["commands"].as_array().map_or(0, Vec::len);
        assert_eq!(commands, described);
        assert_eq!((exit, has_journal), (Exit::Passed, false));
    }
    let (answer, _, _) = asked("", &["role:create", "--help"])?;
    assert_eq!(
        answer["data"]["usage"],
        json!("csdiscord role:create --name <name>")
    );
    let (answer, exit, _) = asked("", &["role:fly", "--help"])?;
    assert_eq!(
        (answer["code"].as_str(), exit),
        (Some("E_ARGS"), Exit::Refused)
    );
    assert!(tree["data"][0]["flags"].is_array());
    Ok(())
}

#[test]
fn a_missing_a_placeholder_and_a_wrong_setting_are_named_ahead_of_any_effect() -> Result<(), Failure>
{
    let cases = [
        ("", "DISCORD_BOT_TOKEN"),
        (
            "DISCORD_BOT_TOKEN=replace-with-bot-token\n",
            "DISCORD_BOT_TOKEN",
        ),
        ("DISCORD_BOT_TOKEN=planted\n", "DISCORD_GUILD_ID"),
        (
            "DISCORD_BOT_TOKEN=planted\nDISCORD_GUILD_ID=000000000000000000\n",
            "DISCORD_GUILD_ID",
        ),
        (
            &format!("{SET}DESTRUCTIVE_POSTURE=loose\n"),
            "DESTRUCTIVE_POSTURE",
        ),
    ];
    for (settings, name) in cases {
        let (answer, exit, has_journal) = asked(settings, &["state:dump"])?;
        assert_eq!(answer["code"], json!("E_CONFIG"), "{settings}");
        assert!(answer["message"].to_string().contains(name), "{answer}");
        assert!(!answer.to_string().contains("planted"), "{answer}");
        assert_eq!((exit, has_journal), (Exit::Refused, false));
    }
    Ok(())
}

#[test]
fn a_command_that_asks_nothing_of_discord_is_answered() -> Result<(), Failure> {
    let (answer, exit, has_journal) = asked(SET, &["state:dump"])?;
    let data = json!({"guildId": GUILD, "exists": false, "refs": null});
    assert_eq!(answer, json!({"ok": true, "data": data}));
    assert_eq!((exit, has_journal), (Exit::Passed, true));
    let (answer, _, _) = asked(SET, &["state:dump", "--guild", "7"])?;
    assert_eq!(answer["data"]["guildId"], json!("7"));
    let scratch = Scratch::made("discord-program-journal")?;
    let set = format!("{SET}DISCORD_JOURNAL_FOLDER=other\n");
    fs::write(scratch.root().join(FILE), set)?;
    answer_of(&["state:dump".to_string()], &scratch);
    assert!(scratch.root().join("other").join(GUILD).exists());
    assert!(!scratch.root().join("kept/journal").exists());
    Ok(())
}

#[test]
fn a_word_is_taken_from_its_file() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-program-word")?;
    fs::write(scratch.root().join(FILE), SET)?;
    fs::write(scratch.root().join("ids"), "7")?;
    for words in [&["--guild=@file:ids"][..], &["--guild", "@file:ids"]] {
        let words = ["state:dump"].iter().chain(words).map(ToString::to_string);
        let words: Vec<String> = words.collect();
        let answer: Value = serde_json::from_str(&answer_of(&words, &scratch).text)?;
        assert_eq!(answer["data"]["guildId"], json!("7"), "{words:?}");
    }
    let words = ["state:dump", "--guild", "@file:none"].map(ToString::to_string);
    let told = answer_of(&words, &scratch);
    assert!(told.text.contains("none: No such file"), "{}", told.text);
    Ok(())
}

#[test]
fn a_change_done_in_part_has_its_own_exit() {
    let refusal = |code| Refusal {
        code,
        message: "x".to_string(),
        data: Some(json!([1])),
    };
    assert_eq!(told(Err(refusal("E_PART")), false).exit, Exit::Failed);
    let told = told(Err(refusal("E_RUNTIME")), false);
    assert_eq!(told.exit, Exit::Refused);
    assert!(told.text.contains(r#""data":[1]"#), "{}", told.text);
}
