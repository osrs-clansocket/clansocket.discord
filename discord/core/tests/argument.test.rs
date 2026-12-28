use crate::grammars::argument::read;
use crate::resolvers::instruction::names;
use crate::resolvers::kind::declared;
use crate::types::argument::{Ask, Order, Within, Words};

const ID: &str = "100000000000000101";

fn order(words: &[&str]) -> Result<Order, Vec<String>> {
    let kinds = declared().unwrap_or_else(|faults| panic!("{faults:?}"));
    let words: Vec<String> = words.iter().map(ToString::to_string).collect();
    read(&kinds, &words)
}

fn asked(words: &[&str]) -> Ask {
    order(words)
        .unwrap_or_else(|faults| panic!("{faults:?}"))
        .ask
}

fn refused(words: &[&str], part: &str) {
    let faults = order(words).err().unwrap_or_default();
    assert!(faults.join("; ").contains(part), "{words:?}: {faults:?}");
}

fn fields(rows: &[(&str, &str)]) -> Words {
    let rows = rows.iter();
    rows.map(|(name, word)| (name.to_string(), word.to_string()))
        .collect()
}

#[test]
fn the_one_thing_of_a_server_takes_no_id_and_is_neither_made_nor_deleted() {
    let edited = asked(&["guild:edit", "--name", "x", "--boostBar"]);
    let expected = Ask::Edit {
        id: String::new(),
        fields: fields(&[("name", "x"), ("boostBar", "true")]),
    };
    assert_eq!(edited, expected);
    assert_eq!(asked(&["guild:show"]), Ask::Show);
    refused(&["guild:edit", "--id", ID], "id");
    refused(&["guild:show", "--name", "x"], "name");
    for name in ["guild:create", "guild:delete", "guild:list", "role:show"] {
        refused(&[name], "no command");
    }
}

#[test]
fn a_message_is_named_with_its_channel() {
    let words = ["message:delete", "--id", ID, "--channel", "1"];
    let read = order(&words).unwrap_or_else(|faults| panic!("{faults:?}"));
    assert_eq!(read.place.as_deref(), Some("1"));
    let list = asked(&["message:list", "--channel", "1", "--limit", "5"]);
    let words = fields(&[("limit", "5")]);
    assert_eq!(list, Ask::List { words });
    refused(&["message:delete", "--id", ID], "channel");
    refused(&["message:list"], "channel");
    let both = [
        "message:list",
        "--channel",
        "1",
        "--before",
        "2",
        "--after",
        "3",
    ];
    refused(&both, "before");
    refused(&["channel:list", "--limit", "5"], "limit");
}

#[test]
fn the_kinds_give_the_commands_their_names() {
    let kinds = declared().unwrap_or_else(|faults| panic!("{faults:?}"));
    let expected = [
        "role:create",
        "role:edit",
        "role:delete",
        "role:list",
        "category:create",
        "category:edit",
        "category:delete",
        "category:list",
        "channel:create",
        "channel:edit",
        "channel:delete",
        "channel:list",
        "webhook:create",
        "webhook:edit",
        "webhook:delete",
        "message:create",
        "message:edit",
        "message:delete",
        "message:list",
        "message:purge",
        "guild:edit",
        "guild:show",
        "onboarding:edit",
        "onboarding:show",
        "thread:create",
        "thread:edit",
        "thread:delete",
        "thread:list",
        "channel:permission:set",
        "channel:permission:clear",
        "role:assign",
        "role:unassign",
        "thread:add-member",
        "thread:remove-member",
        "message:pin",
        "message:unpin",
        "ticket:open",
        "ticket:close",
        "state:extract",
        "state:dump",
        "state:snapshot",
        "audit:run",
        "inspector:snapshot",
        "inspector:read",
        "apply",
        "patch",
        "preset:swap",
        "undo",
        "resume",
        "abandon",
    ];
    assert_eq!(names(&kinds), expected);
}

#[test]
fn a_command_is_read_with_the_fields_of_its_kinds() {
    let kind = "role".to_string();
    let hoist = fields(&[("name", "Mod"), ("hoist", "true"), ("mentionable", "false")]);
    let words = [
        "role:create",
        "--name",
        "Mod",
        "--hoist",
        "--mentionable",
        "false",
    ];
    assert_eq!(
        asked(&words),
        Ask::Create {
            kind,
            fields: hoist
        }
    );
    let kind = "forum".to_string();
    let words = ["channel:create", "--type", "forum", "--name", "help"];
    let help = fields(&[("name", "help")]);
    assert_eq!(asked(&words), Ask::Create { kind, fields: help });
    let id = ID.to_string();
    let words = ["channel:edit", "--id", ID, "--topic", ""];
    let fields = fields(&[("topic", "")]);
    assert_eq!(
        asked(&words),
        Ask::Edit {
            id: id.clone(),
            fields
        }
    );
    let deleted = asked(&["category:delete", "--id", ID]);
    let within = Within::default();
    let alone = Ask::Delete {
        id: id.clone(),
        within,
    };
    assert_eq!(deleted, alone);
    let words = [
        "category:delete",
        "--id",
        ID,
        "--cascade",
        "--deletes",
        "7,8",
    ];
    let within = Within {
        is_taken: true,
        named: vec!["7".to_string(), "8".to_string()],
    };
    assert_eq!(asked(&words), Ask::Delete { id, within });

    assert_eq!(
        asked(&["undo", "--entry", "7"]),
        Ask::Undo { entry: Some(7) }
    );
}

#[test]
fn a_relation_is_set_and_cleared_by_two_commands() {
    let pin = |is_set| Ask::Tie {
        name: "pin".to_string(),
        is_set,
        fields: fields(&[("channel", ID), ("id", ID)]),
    };
    for (name, is_set) in [("message:pin", true), ("message:unpin", false)] {
        assert_eq!(asked(&[name, "--channel", ID, "--id", ID]), pin(is_set));
    }
}

#[test]
fn a_change_applies_by_its_own_word_alone() {
    let applies = |words: &[&str]| order(words).map(|order| order.applies);
    assert_eq!(applies(&["undo"]), Ok(None));
    assert_eq!(applies(&["undo", "--apply"]), Ok(Some(true)));
    assert_eq!(applies(&["undo", "--dry"]), Ok(Some(false)));
    refused(&["undo", "--apply", "--dry"], "--apply, --dry");
    refused(&["undo", "--apply", "no"], "no");
}

#[test]
fn a_flag_stands_once() {
    let words = ["role:edit", "--id", ID, "--name", "x", "--name", "y"];
    refused(&words, "--name");
}

#[test]
fn a_command_refuses_what_it_does_not_declare() {
    refused(&[], "no command");
    refused(&["role:rename"], "role:create");
    refused(&["role:assign", "--member", ID], "--role");
    let words = ["channel:permission:clear", "--channel", ID, "--target", ID];
    refused(&[&words[..], &["--allow", "Speak"]].concat(), "--allow");
    refused(&["role:undo"], "no command");
    refused(&["webhook:list"], "no command");
    refused(&["resume"], "--entry");
    refused(&["abandon"], "--entry");
    refused(&["channel:create", "--name", "x"], "--type");
    refused(&["channel:create", "--type", "thread"], "announcement");
    refused(&["thread:create", "--locked"], "--locked");
    refused(&["role:edit", "--name", "x"], "--id");
    refused(&["role:edit", "--id", "1/2", "--name", "x"], "digits");
    refused(
        &["role:edit", "--id", ID, "--overwrites", "[]"],
        "--overwrites",
    );
    refused(&["role:delete", "--id", ID, "--name", "x"], "--name");
    refused(&["role:delete", "--id", ID, "--cascade"], "--cascade");
    refused(&["category:delete", "--id", ID, "--deletes", "7,"], "comma");
}
