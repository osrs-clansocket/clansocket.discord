#[cfg(unix)]
use std::fs::Permissions;
use std::fs::{self, DirBuilder, Metadata};
use std::io::{self, ErrorKind};
#[cfg(unix)]
use std::os::unix::fs::{DirBuilderExt, MetadataExt, PermissionsExt};
use std::path::Path;

use durability::{Rights, replace};

#[cfg(unix)]
const OWN: u32 = 0o700;
#[cfg(unix)]
const OTHERS: u32 = 0o077;
const FOREIGN: &str = "is no folder that its owner alone may enter";

pub fn sweep(root: &Path, files: &[String]) -> Result<Vec<String>, String> {
    durability::sweep(root, files).map_err(|fault| fault.to_string())
}

pub fn whole(target: &Path, text: &str) -> Result<(), String> {
    replace(target, text, Rights::Kept).map_err(|fault| fault.to_string())
}

#[cfg(unix)]
fn private(builder: &mut DirBuilder) {
    builder.mode(OWN);
}

#[cfg(not(unix))]
fn private(_: &mut DirBuilder) {}

#[cfg(unix)]
fn is_own(found: &Metadata, owner: u32) -> bool {
    found.is_dir() && found.uid() == owner && found.mode() & OTHERS == 0
}

#[cfg(not(unix))]
fn is_own(found: &Metadata, _: u32) -> bool {
    found.is_dir()
}

#[cfg(unix)]
fn writable(folder: &Path) -> io::Result<()> {
    fs::set_permissions(folder, Permissions::from_mode(OWN))
}

#[cfg(not(unix))]
fn writable(folder: &Path) -> io::Result<()> {
    let mut rights = fs::metadata(folder)?.permissions();
    rights.set_readonly(false);
    fs::set_permissions(folder, rights)
}

pub fn closed(folder: &Path, owner: u32) -> Result<(), String> {
    let shown = |error: io::Error| format!("{}: {error}", folder.display());
    let mut builder = DirBuilder::new();
    private(&mut builder);
    match builder.create(folder) {
        Err(error) if error.kind() != ErrorKind::AlreadyExists => return Err(shown(error)),
        _ => {}
    }
    let found = fs::symlink_metadata(folder).map_err(shown)?;
    if is_own(&found, owner) {
        Ok(())
    } else {
        Err(format!("{}: {FOREIGN}", folder.display()))
    }
}

fn opened(folder: &Path) -> io::Result<()> {
    writable(folder)?;
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        if entry.file_type()?.is_dir() {
            opened(&entry.path())?;
        }
    }
    Ok(())
}

pub fn emptied(folder: &Path) -> io::Result<()> {
    fs::remove_dir_all(folder).or_else(|error| {
        if error.kind() != ErrorKind::PermissionDenied {
            return Err(error);
        }
        opened(folder)?;
        fs::remove_dir_all(folder)
    })
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::os::unix::fs::{MetadataExt, PermissionsExt};

    use super::{FOREIGN, closed, emptied, sweep, whole};
    use crate::resolvers::path::{SCRATCH_FILE as HELD, SCRATCH_FOLDER as INNER};
    use crate::tests::outcome::done;
    use crate::writers::scratch::Scratch;

    #[test]
    fn a_write_replaces_the_file_whole_and_keeps_its_mode() {
        let held = done(Scratch::made("writer-whole"));
        let target = held.root().join(HELD);
        done(fs::write(&target, "old"));
        done(fs::set_permissions(
            &target,
            fs::Permissions::from_mode(0o750),
        ));
        assert_eq!(whole(&target, "new"), Ok(()));
        assert_eq!(done(fs::read_to_string(&target)), "new");
        let mode = done(fs::metadata(&target)).permissions().mode() & 0o777;
        assert_eq!(mode, 0o750);
        assert_eq!(done(fs::read_dir(held.root())).count(), 1);
    }

    #[test]
    fn a_failed_write_names_its_target_and_a_leftover_is_swept_by_its_name() {
        let held = done(Scratch::made("writer-failed"));
        let target = held.root().join(HELD);
        done(fs::create_dir_all(&target));
        let refused = whole(&target, "new").err().unwrap_or_default();
        assert!(
            refused.starts_with(&target.display().to_string()),
            "{refused}"
        );
        assert!(target.is_dir());
        let left = format!(".{HELD}.1.partial");
        done(fs::write(held.root().join(&left), "old"));
        let files = [left.clone(), HELD.to_string()];
        assert_eq!(sweep(held.root(), &files), Ok(vec![left]));
        assert_eq!(done(fs::read_dir(held.root())).count(), 1);
    }

    #[test]
    fn a_folder_that_refuses_its_own_owner_is_emptied_whole() {
        let held = done(Scratch::made("writer-emptied"));
        let shut = held.root().join(INNER);
        let inner = shut.join(INNER);
        done(fs::create_dir_all(&inner));
        done(fs::write(inner.join(HELD), "old"));
        for folder in [&inner, &shut] {
            done(fs::set_permissions(
                folder,
                fs::Permissions::from_mode(0o000),
            ));
        }
        assert!(emptied(&shut).is_ok());
        assert!(!done(shut.try_exists()));
        assert!(emptied(&shut).is_err());
    }

    #[test]
    fn a_closed_folder_is_made_once_and_one_others_may_enter_is_refused() {
        let held = done(Scratch::made("writer-closed"));
        let owner = done(fs::metadata(held.root())).uid();
        let folder = held.root().join(INNER);
        assert_eq!(closed(&folder, owner), Ok(()));
        assert_eq!(closed(&folder, owner), Ok(()));
        let refused = Err(format!("{}: {FOREIGN}", folder.display()));
        assert_eq!(closed(&folder, owner + 1), refused);
        done(fs::set_permissions(
            &folder,
            fs::Permissions::from_mode(0o755),
        ));
        assert_eq!(closed(&folder, owner), refused);
    }
}
