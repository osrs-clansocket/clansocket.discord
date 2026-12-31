use serde_json::{Value, json};

use crate::formatters::instruction::{described, tree};
use crate::grammars::argument::read;
use crate::grammars::instruction::shape_of;
use crate::resolvers::instruction::names;
use crate::resolvers::kind::declared;

fn flag<'held>(row: &'held Value, name: &str) -> &'held Value {
    let mut flags = row["flags"].as_array().into_iter().flatten();
    let found = flags.find(|flag| flag["name"] == json!(name));
    found.unwrap_or_else(|| panic!("no flag {name}: {row}"))
}

#[test]
fn every_command_and_each_of_its_flags_is_described() {
    let kinds = declared().unwrap_or_else(|faults| panic!("{faults:?}"));
    let names = names(&kinds);
    assert_eq!(tree(&kinds).as_array().map(Vec::len), Some(names.len()));
    for name in &names {
        let shape = shape_of(&kinds, name).unwrap_or_else(|| panic!("no shape {name}"));
        let row = described(&kinds, name).unwrap_or_else(|| panic!("no row {name}"));
        let count = shape.flags.len() + usize::from(!shape.types.is_empty());
        let flags = row["flags"].as_array().cloned().unwrap_or_default();
        assert_eq!(flags.len(), count, "{name}");
        for flag in flags {
            for key in ["name", "takes", "says"] {
                assert_ne!(flag[key].as_str().unwrap_or_default(), "", "{name}: {flag}");
            }
        }
    }
}

#[test]
fn a_command_is_read_once_each_flag_its_usage_names_is_given() {
    let kinds = declared().unwrap_or_else(|faults| panic!("{faults:?}"));
    for name in names(&kinds) {
        let given = read(&kinds, std::slice::from_ref(&name));
        let row = described(&kinds, &name).unwrap_or_else(|| panic!("no row {name}"));
        let usage = row["usage"].as_str().unwrap_or_default();
        assert!(given.is_ok() || usage.contains("--"), "{usage}: {given:?}");
    }
}

#[test]
fn a_description_names_what_a_flag_takes_and_whether_the_command_changes() {
    let kinds = declared().unwrap_or_else(|faults| panic!("{faults:?}"));
    let row = |name: &str| described(&kinds, name).unwrap_or_else(|| panic!("no row {name}"));
    let channel = row("channel:create");
    assert!(
        flag(&channel, "type")["takes"]
            .to_string()
            .contains("voice")
    );
    assert_eq!(channel["changes"], json!(true));
    assert_eq!(
        flag(&row("thread:create"), "message")["required"],
        json!(false)
    );
    assert_eq!(flag(&row("thread:create"), "name")["required"], json!(true));
    let list = row("message:list");
    assert_eq!(
        list["usage"],
        json!("csdiscord message:list --channel <channel>")
    );
    for name in ["message:list", "guild:show", "audit:run", "inspector:read"] {
        assert_eq!(row(name)["changes"], json!(false), "{name}");
    }
    for name in ["undo", "apply", "message:purge", "role:edit"] {
        assert_eq!(row(name)["changes"], json!(true), "{name}");
    }
    assert_eq!(described(&kinds, "role:fly"), None);
}
