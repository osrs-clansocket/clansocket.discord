use std::collections::BTreeMap;

use serde_json::{Value, json};

use crate::builders::guild::Making;
use crate::builders::guild_capture::{Wanted, filed};
use crate::builders::reference::{matched, refs_of, renewed};
use crate::converters::guild::worded;
use crate::tests::guild::{
    Failure, LOUD, MEMBER, TALK, compared, entry, kinds, layout, live, row, same,
};
use crate::types::guild::{CHANNELS, Given, SERVER, START};
use crate::types::mutation::Act;
use crate::validators::guild::refused;

const SHIPPED: &str = include_str!("../declarations/guild.declaration.json");

#[test]
fn the_shipped_file_is_whole_and_each_fault_is_named_with_its_place() -> Result<(), Failure> {
    let kinds = kinds()?;
    let layout = layout(&kinds)?;
    let faults = |name: &str, file: &Value| {
        let command = layout.command(name).ok_or("no command")?;
        let refs = refs_of(&Value::Null);
        Ok::<_, Failure>(refused((&kinds, layout), command, (file, &refs)))
    };
    let shipped = serde_json::from_str(SHIPPED)?;
    assert_eq!(faults("apply", &shipped)?, Vec::<String>::new());
    let planted = [
        ("/mode", json!("preset"), "apply takes no file"),
        ("/roles/0/colour", json!("x"), "roles[0]: colour is no key"),
        ("/roles/0/color", json!("red"), "roles[0]: color takes"),
        ("/roles/0/ref", json!("@everyone"), "stands twice"),
        (
            "/categories/0/channels/0/type",
            json!("hall"),
            "categories[0].channels[0]",
        ),
        ("/permissions/0/role", json!("nobody"), "permissions[0]"),
        ("/permissions/0/allow", json!("Fly"), "permissions[0]"),
        ("/webhooks/0/channel", json!("nowhere"), "webhooks[0]"),
        (
            "/policy",
            json!({"orphanRoles": "burn"}),
            "policy.orphanRoles",
        ),
        ("/delete", json!({"roles": ["x"]}), "delete/roles"),
        ("/messages", json!([{"channel": "talk"}]), "messages[0]"),
        ("/guild", json!({"filter": "some"}), "guild: filter takes"),
        ("/brand", json!({"colors": {"info": "red"}}), "brand: "),
    ];
    for (place, value, expected) in planted {
        let mut file = same();
        let (parent, key) = place.rsplit_once('/').ok_or("no place")?;
        file.pointer_mut(parent).ok_or("no parent")?[key] = value;
        let found = faults("apply", &file)?;
        assert!(
            found.iter().any(|fault| fault.contains(expected)),
            "{place}: {found:?}"
        );
    }
    let unkept = faults(
        "patch",
        &json!({"mode": "patch", "roles": [{"ref": "a", "name": "a"}]}),
    )?;
    assert!(unkept[0].contains("is not kept"), "{unkept:?}");
    let new = json!({"mode": "patch", "roles": [{"ref": "a", "name": "a", "_new": true}]});
    assert_eq!(faults("patch", &new)?, Vec::<String>::new());
    Ok(())
}

#[test]
fn a_server_written_as_a_file_needs_no_change_and_names_what_it_leaves_out() -> Result<(), Failure>
{
    let kinds = kinds()?;
    let layout = layout(&kinds)?;
    let mut live = live(&kinds)?;
    let forum = json!({
        "id": "20000000000000022", "type": 15, "name": "talk", "topic": null, "nsfw": true, "position": 3,
        "available_tags": [{"id": "20000000000000050", "name": "bug", "moderated": true, "emoji_id": null, "emoji_name": "x"}],
        "default_sort_order": 1, "default_reaction_emoji": {"emoji_id": null, "emoji_name": "y"},
        "permission_overwrites": [{"id": "20000000000000088", "type": 1, "allow": "1024", "deny": "0"}]
    });
    let forum = row(&kinds, "forum", forum)?;
    live.rows.entry(CHANNELS).or_default().push(forum);
    let server = json!({"id": "20000000000000001", "name": "Clan", "description": null, "verification_level": 2, "icon": "h"});
    live.rows
        .insert(SERVER, vec![row(&kinds, "server", server)?]);
    let option = json!({"id": "20000000000000061", "title": "a", "description": null, "channel_ids": [TALK], "role_ids": [MEMBER], "emoji": null});
    let prompt = json!({
        "id": "20000000000000060", "type": 0, "title": "q", "single_select": true, "required": false, "in_onboarding": true, "options": [option]
    });
    let start = json!({"id": "20000000000000001", "enabled": true, "mode": 1, "default_channel_ids": [LOUD], "prompts": [prompt]});
    live.rows
        .insert(START, vec![row(&kinds, "onboarding", start)?]);
    let mut wanted = Wanted {
        is_portable: false,
        has_rights: true,
    };
    let (file, left) = filed(&kinds, &live, "preset", wanted);
    let left = left.join("; ");
    for part in ["Bot", "20000000000000088", "icon"] {
        assert!(left.contains(part), "{left}");
    }
    assert_eq!(file["rootChannels"][0]["ref"], json!("talk-2"));
    assert_eq!(
        file["onboarding"]["prompts"][0]["options"][0]["roles"],
        json!(["member"])
    );
    let command = layout.command("preset:swap").ok_or("no command")?;
    let none = refs_of(&Value::Null);
    assert_eq!(
        refused((&kinds, layout), command, (&file, &none)),
        Vec::<String>::new()
    );
    let server = file["guild"].as_object().ok_or("no server")?;
    let own = live.rows(SERVER)[0].kind;
    let given = Given {
        server: worded(&kinds, own, server, &[]),
        sweeps: true,
        ..Given::default()
    };
    let refs = matched(&file, &live, &json!({}));
    let making = Making::of((&kinds, layout), &live, (&file, refs), &given);
    let made = making.compared().map_err(|faults| faults.join("; "))?;
    assert_eq!((made.parts, made.deletes), (Vec::new(), BTreeMap::new()));
    assert_eq!(made.notes.len(), 1, "{:?}", made.notes);
    assert!(made.notes[0].contains("20000000000000088"));
    wanted.is_portable = true;
    let (file, _) = filed(&kinds, &live, "preset", wanted);
    let text = file.to_string();
    assert!(!text.contains("\"id\""), "{text}");
    assert!(!text.contains(TALK), "{text}");
    Ok(())
}

#[test]
fn a_guided_start_that_names_a_gone_channel_is_written_without_it() -> Result<(), Failure> {
    const GONE: &str = "20000000000000099";
    let kinds = kinds()?;
    let layout = layout(&kinds)?;
    let mut live = live(&kinds)?;
    let start = json!({"id": "20000000000000001", "enabled": false, "mode": 0, "default_channel_ids": [GONE, LOUD, GONE], "prompts": []});
    live.rows
        .insert(START, vec![row(&kinds, "onboarding", start)?]);
    let wanted = Wanted {
        is_portable: false,
        has_rights: true,
    };
    let (file, left) = filed(&kinds, &live, "preset", wanted);
    let told: Vec<&String> = left.iter().filter(|line| line.contains(GONE)).collect();
    assert_eq!(told.len(), 1, "{left:?}");
    let named = file["onboarding"]["defaultChannels"].as_array();
    assert_eq!(named.map(Vec::len), Some(1), "{file}");
    let command = layout.command("preset:swap").ok_or("no command")?;
    let found = refused((&kinds, layout), command, (&file, &refs_of(&Value::Null)));
    assert_eq!(found, Vec::<String>::new());
    Ok(())
}

#[test]
fn a_kept_id_leads_before_a_name_and_a_gone_one_leaves() -> Result<(), Failure> {
    let kinds = kinds()?;
    let live = live(&kinds)?;
    let kept = json!({"channels": {"talk": LOUD, "gone": "20000000000000077"}});
    let refs = matched(&same(), &live, &kept);
    assert_eq!(
        refs["channels"],
        BTreeMap::from([("talk".to_string(), LOUD.to_string())])
    );
    assert_eq!(refs["roles"].len(), 1);
    Ok(())
}

#[test]
fn a_finished_change_names_its_new_things_and_an_undo_names_the_returned_one() -> Result<(), Failure>
{
    let file = json!({"roles": [{"ref": "staff", "name": "Staff"}]});
    let made = compared(&kinds()?, &file, &Given::default())?;
    let made = entry(made.parts);
    let answers = BTreeMap::from([(0, "9".to_string())]);
    let kept = renewed(&json!({"roles": {}}), &made, &answers).ok_or("no new id")?;
    assert_eq!(kept["roles"], json!({"staff": "9"}));
    let mut returned = made.clone();
    returned.parts[0].names = None;
    returned.parts[0].replaces = Some("9".to_string());
    assert_eq!(returned.parts[0].mutation.step.act, Act::Create);
    let answers = BTreeMap::from([(0, "12".to_string())]);
    let kept = renewed(&kept, &returned, &answers).ok_or("no returned id")?;
    assert_eq!(kept["roles"], json!({"staff": "12"}));
    assert_eq!(renewed(&kept, &returned, &BTreeMap::new()), None);
    Ok(())
}
