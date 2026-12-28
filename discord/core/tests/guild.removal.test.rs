use serde_json::json;

use crate::tests::guild::{Failure, HALL, LOUD, MEMBER, TALK, compared, kinds, said, same};
use crate::types::guild::{Compared, Given};

#[test]
fn a_replaced_channel_goes_last_and_everything_moves_to_its_successor() -> Result<(), Failure> {
    let mut file = same();
    file["categories"][0]["channels"][0]["type"] = json!("forum");
    file["permissions"] = json!([]);
    let made = compared(&kinds()?, &file, &Given::default())?;
    assert_eq!(
        said(&made.parts),
        ["Create forum", "Edit webhook", "Delete text"]
    );
    assert_eq!(made.parts[2].mutation.step.id.as_deref(), Some(TALK));
    assert_eq!(made.parts[2].grounds, [0, 1]);
    assert_eq!(made.deletes.keys().collect::<Vec<_>>(), [TALK]);
    let rights = &made.parts[0].mutation.step.fields["permission_overwrites"];
    assert_eq!(rights[0]["id"], json!(MEMBER));
    Ok(())
}

#[test]
fn a_replacement_is_held_as_a_whole_where_no_deletion_is_admitted() -> Result<(), Failure> {
    let mut file = same();
    file["categories"][0]["channels"][0]["type"] = json!("forum");
    let keeps = Given {
        keeps: true,
        ..Given::default()
    };
    let made = compared(&kinds()?, &file, &keeps)?;
    assert_eq!(said(&made.parts), Vec::<String>::new());
    assert_eq!(made.notes.len(), 1, "{:?}", made.notes);
    let note = &made.notes[0];
    for part in ["stays a text", "forum", "--skipDelete"] {
        assert!(note.contains(part), "{note}");
    }
    Ok(())
}

#[test]
fn a_swap_deletes_what_the_file_leaves_out_by_its_policy() -> Result<(), Failure> {
    let sweeps = Given {
        sweeps: true,
        ..Given::default()
    };
    let mut file = json!({"mode": "preset"});
    let made = compared(&kinds()?, &file, &sweeps)?;
    let gone = ["text", "voice", "category"].map(|kind| format!("Delete {kind}"));
    assert_eq!(said(&made.parts), gone);
    assert_eq!(made.parts[2].grounds, [0, 1]);
    file["policy"] = json!({"orphanChannels": "keep", "orphanRoles": "delete"});
    let made = compared(&kinds()?, &file, &sweeps)?;
    assert_eq!(said(&made.parts), ["Delete role"]);
    assert_eq!(made.deletes.keys().collect::<Vec<_>>(), [MEMBER]);
    assert!(made.notes[0].contains("it holds talk"), "{:?}", made.notes);
    let plain = compared(&kinds()?, &json!({}), &Given::default())?;
    assert_eq!(plain, Compared::default());
    Ok(())
}

#[test]
fn a_deletion_names_the_channels_inside_and_refuses_a_held_one() -> Result<(), Failure> {
    let kinds = kinds()?;
    let file = json!({"delete": {"categories": [HALL], "channels": ["20000000000000099"]}});
    let made = compared(&kinds, &file, &Given::default())?;
    assert_eq!(made.deletes.keys().collect::<Vec<_>>(), [HALL, TALK, LOUD]);
    let mut file = same();
    file["delete"] = json!({"channels": [TALK]});
    let refusal = compared(&kinds, &file, &Given::default()).err();
    let refusal = refusal.ok_or("a held channel was deleted")?.to_string();
    assert!(refusal.contains("stands in the file as well"), "{refusal}");
    Ok(())
}
