use std::fs;
use std::io::ErrorKind;
use std::mem;
use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::hashing::digest::{digest, hex};
use crate::readers::json::{self, ReadError};
use crate::resolvers::path::Paths;
use crate::types::device::{Marker, Slot};
use crate::types::path::Declaration;

const SLOT: &str = "{device}";
const UNNAMED: &str = "unnamed";
const NAME: &str = "name";
const JOIN: u8 = 0;
const NO_NAME: &str = "a store path holds the slot of a device: the manifest names no project";
const NO_MARKER: &str = "a store path holds the slot of a device: no key names its record";

#[must_use]
pub fn named(record: &str, project: &str, width: usize) -> String {
    let mut bytes = project.as_bytes().to_vec();
    bytes.push(JOIN);
    bytes.extend_from_slice(record.trim().as_bytes());
    let mut name = hex(&digest(&bytes));
    name.truncate(width);
    name
}

fn recorded(marker: &Marker, project: &str) -> Result<String, ReadError> {
    let path = Path::new(&marker.identity);
    match fs::read_to_string(path) {
        Ok(text) if !text.trim().is_empty() => {
            Ok(marker.shown(&named(&text, project, marker.width)))
        }
        Ok(_) => Ok(UNNAMED.to_string()),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(UNNAMED.to_string()),
        Err(error) => Err(ReadError::Io(path.to_path_buf(), error)),
    }
}

pub(crate) fn filled(
    root: &Path,
    path: &Path,
    declaration: &mut Declaration,
) -> Result<Vec<Slot>, ReadError> {
    let faults = declaration
        .device
        .as_ref()
        .map_or_else(Vec::new, Marker::faults);
    if !faults.is_empty() {
        return Err(ReadError::Refused(path.to_path_buf(), faults));
    }
    let Some(harness) = declaration.harness.as_mut() else {
        return Ok(Vec::new());
    };
    let slotted: Vec<&mut String> = [Some(&mut harness.plans), harness.absence.as_mut()]
        .into_iter()
        .flatten()
        .filter(|held| held.contains(SLOT))
        .collect();
    if slotted.is_empty() {
        return Ok(Vec::new());
    }
    let refused = |reason: &str| ReadError::Refused(path.to_path_buf(), vec![reason.to_string()]);
    let marker = declaration.device.as_ref();
    let marker = marker.ok_or_else(|| refused(NO_MARKER))?;
    let manifest: Value = json::read(&root.join(&declaration.manifest))?;
    let project = manifest.get(NAME).and_then(Value::as_str);
    let project = project.ok_or_else(|| refused(NO_NAME))?;
    let device = recorded(marker, &project.trim().to_ascii_lowercase())?;
    Ok(slotted
        .into_iter()
        .map(|held| {
            let store = held.replace(SLOT, &device);
            let form = mem::replace(held, store.clone());
            let (before, after) = form.split_once(SLOT).unwrap_or_default();
            Slot {
                store,
                before: before.to_string(),
                after: after.to_string(),
            }
        })
        .collect())
}

impl Paths {
    #[must_use]
    pub fn shown_device(&self, identity: &str) -> String {
        self.declaration
            .device
            .as_ref()
            .map_or_else(|| identity.to_string(), |marker| marker.shown(identity))
    }

    #[must_use]
    pub fn local(&self) -> Option<PathBuf> {
        self.joined(self.declaration.local.as_ref())
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::Path;

    use serde_json::{Value, json};

    use super::{UNNAMED, named};
    use crate::resolvers::path::{DECLARATION, Paths, workspace};
    use crate::tests::outcome::done;
    use crate::writers::scratch::Scratch;

    const RECORD: &str = "0123456789abcdef0123456789abcdef\n";
    const OTHER_RECORD: &str = "fedcba9876543210fedcba9876543210\n";
    const WIDTH: usize = 16;
    const MANIFEST: &str = "manifest.json";
    const PLANS: &str = "held/plan.{device}.store.json";
    const PLAIN: &str = "held/plan.store.json";

    fn planted(root: &Path, plans: &str, identity: &Path) {
        planted_with(root, plans, identity, &json!({}));
    }

    fn planted_with(root: &Path, plans: &str, identity: &Path, names: &Value) {
        let shipped = done(fs::read_to_string(workspace().join(DECLARATION)));
        let mut declared: Value = done(serde_json::from_str(&shipped));
        declared["manifest"] = json!(MANIFEST);
        declared["device"] = json!({"identity": identity, "width": WIDTH, "names": names});
        declared["harness"] = json!({"folder": "held", "plans": plans, "journal": "held/journal",
            "seats": "held/seats", "mail": "held/mail", "repairs": "held/repairs",
            "absence": "held/absence.store.json"});
        let path = root.join(DECLARATION);
        done(path.parent().map_or(Ok(()), fs::create_dir_all));
        done(fs::write(&path, declared.to_string()));
        done(fs::write(root.join(MANIFEST), "{\"name\": \" Planted \"}"));
    }

    fn plans_of(paths: &Paths) -> String {
        let plans = paths.harness().map(|state| state.plans);
        let name = plans.as_deref().and_then(Path::file_name);
        name.map_or_else(String::new, |name| name.to_string_lossy().into_owned())
    }

    #[test]
    fn a_slot_takes_the_name_of_the_record_and_two_records_name_two_stores() {
        let scratch = done(Scratch::made("slot"));
        let root = scratch.root();
        let record = root.join("record");
        let mut stores = Vec::new();
        for text in [RECORD, OTHER_RECORD] {
            done(fs::write(&record, text));
            planted(root, PLANS, &record);
            let paths = done(Paths::load(root));
            let expected = format!("plan.{}.store.json", named(text, "planted", WIDTH));
            assert_eq!(plans_of(&paths), expected);
            let listed = paths
                .stores()
                .into_iter()
                .find(|(name, _)| *name == "plans");
            assert!(listed.is_some_and(|(_, path)| path.ends_with(&expected)));
            stores.push(expected);
        }
        assert_ne!(stores[0], stores[1]);
    }

    #[test]
    fn a_listed_device_shows_its_name_and_an_unlisted_one_its_identity() {
        let scratch = done(Scratch::made("listed"));
        let root = scratch.root();
        let record = root.join("record");
        let (own, other) = (
            named(RECORD, "planted", WIDTH),
            named(OTHER_RECORD, "planted", WIDTH),
        );
        planted_with(root, PLANS, &record, &json!({&own: "first"}));
        done(fs::write(&record, RECORD));
        let paths = done(Paths::load(root));
        assert_eq!(plans_of(&paths), format!("plan.first.{own}.store.json"));
        assert_eq!(paths.shown_device(&own), format!("first.{own}"));
        assert_eq!(paths.shown_device(&other), other);
        done(fs::write(&record, OTHER_RECORD));
        let expected = format!("plan.{other}.store.json");
        assert_eq!(plans_of(&done(Paths::load(root))), expected);
    }

    #[test]
    fn two_devices_share_a_name_and_one_that_is_no_plain_word_refuses_the_load() {
        let scratch = done(Scratch::made("shared"));
        let root = scratch.root();
        planted_with(root, PLAIN, root, &json!({"aa": "first", "bb": "first"}));
        let paths = done(Paths::load(root));
        assert_ne!(paths.shown_device("aa"), paths.shown_device("bb"));
        for (names, is_loaded) in [
            (json!({"aa": "first", "bb": "second"}), true),
            (json!({"aa": ""}), false),
            (json!({"aa": "First"}), false),
            (json!({"aa": "a.b"}), false),
            (json!({"aa": "a/b"}), false),
        ] {
            planted_with(root, PLAIN, root, &names);
            assert_eq!(Paths::load(root).is_ok(), is_loaded, "{names}");
        }
    }

    #[test]
    fn an_absent_or_empty_record_gives_one_word_and_an_unreadable_one_refuses() {
        let scratch = done(Scratch::made("record"));
        let root = scratch.root();
        let unnamed = format!("plan.{UNNAMED}.store.json");
        planted(root, PLANS, &root.join("absent"));
        assert_eq!(plans_of(&done(Paths::load(root))), unnamed);
        let record = root.join("record");
        done(fs::write(&record, "\n"));
        planted(root, PLANS, &record);
        assert_eq!(plans_of(&done(Paths::load(root))), unnamed);
        planted(root, PLANS, root);
        assert!(Paths::load(root).is_err());
    }

    #[test]
    fn a_path_with_no_slot_stays_as_it_is_and_opens_no_record() {
        let scratch = done(Scratch::made("plain"));
        let root = scratch.root();
        planted(root, PLAIN, root);
        let paths = done(Paths::load(root));
        assert_eq!(plans_of(&paths), "plan.store.json");
        assert!(!paths.is_sibling(PLAIN, "held/plan.other.store.json"));
    }

    #[test]
    fn the_store_of_another_device_is_a_sibling_and_another_file_is_none() {
        let scratch = done(Scratch::made("sibling"));
        let root = scratch.root();
        let record = root.join("record");
        done(fs::write(&record, RECORD));
        planted(root, PLANS, &record);
        let paths = done(Paths::load(root));
        let own = format!("held/{}", plans_of(&paths));
        for (text, expected) in [
            ("held/plan.0011.store.json", true),
            ("rg name held/plan.0011.store.json", true),
            ("held/absence.0011.store.json", false),
            ("held/seat.store.json", false),
        ] {
            assert_eq!(paths.is_sibling(&own, text), expected, "{text}");
        }
    }
}
