use std::fs::{self, File};
use std::panic::{self, AssertUnwindSafe};
use std::sync::{Mutex, PoisonError};

use crate::resolvers::path::{
    SCRATCH_FILE as HELD, SCRATCH_FOLDER as INNER, SCRATCH_LINK as LINKED, workspace,
};
use crate::resolvers::scratch::{apart, home, owner};
use crate::tests::outcome::done;
use crate::writers::scratch::Presence::{Absent, Present};
use crate::writers::scratch::{JOINER, SCRATCH, Scratch, lock_of, presence};

#[test]
fn a_scratch_folder_is_removed_when_its_holder_ends_or_panics() {
    let held = done(Scratch::made(HELD));
    let root = held.root().to_path_buf();
    let mut trail = vec![Absent, presence(&root)];
    drop(held);
    trail.push(presence(&root));
    assert_eq!(trail, [Absent, Present, Absent]);
    assert_eq!(presence(&lock_of(&root)), Absent);
    for pair in trail.windows(2) {
        assert!(SCRATCH.contains(&(pair[0], pair[1])), "{pair:?}");
    }
    let made = Mutex::new(None);
    let failed = panic::catch_unwind(AssertUnwindSafe(|| {
        let held = done(Scratch::made(INNER));
        done(fs::write(held.root().join(HELD), HELD));
        *made.lock().unwrap_or_else(PoisonError::into_inner) = Some(held.root().to_path_buf());
        panic!("a failed assertion");
    }));
    let failed_root = made.into_inner().unwrap_or_else(PoisonError::into_inner);
    let failed_root = failed_root.unwrap_or_else(|| panic!("the scratch was never made"));
    assert!(failed.is_err());
    assert!(
        failed_root.starts_with(done(home())),
        "{}",
        failed_root.display()
    );
    assert_eq!(presence(&failed_root), Absent);
}

#[test]
fn two_holders_made_with_one_label_never_share_a_folder() {
    let first = done(Scratch::made(LINKED));
    let second = done(Scratch::made(LINKED));
    done(fs::write(first.root().join(HELD), HELD));
    assert_ne!(first.root(), second.root());
    assert_eq!(presence(&second.root().join(HELD)), Absent);
    let second_root = second.root().to_path_buf();
    drop(second);
    assert_eq!(presence(&first.root().join(HELD)), Present);
    assert_eq!(presence(&second_root), Absent);
}

#[test]
fn a_folder_made_apart_stands_outside_the_project_and_goes_with_its_holder() {
    let held = done(Scratch::made_apart(LINKED));
    let root = held.root().to_path_buf();
    assert!(root.starts_with(apart(done(owner()))));
    assert!(!root.starts_with(workspace()), "{}", root.display());
    assert_eq!(presence(&root), Present);
    drop(held);
    assert_eq!([presence(&root), presence(&lock_of(&root))], [Absent; 2]);
}

#[test]
fn a_folder_is_kept_while_its_lock_is_held_whatever_process_its_name_carries() {
    let base = done(home());
    let unlocked = base.join(format!("{LINKED}{JOINER}{}", u32::MAX - 1));
    let unclaimed = base.join(format!("{LINKED}{JOINER}{}", u32::MAX - 2));
    let foreign = base.join(format!("{LINKED}{JOINER}{}", u32::MAX));
    for folder in [&unlocked, &unclaimed, &foreign] {
        done(fs::create_dir_all(folder.join(INNER)));
    }
    done(fs::write(lock_of(&unclaimed), ""));
    done(fs::write(lock_of(&foreign), ""));
    let claim = done(File::open(lock_of(&foreign)));
    done(claim.lock());
    let live = done(Scratch::made(LINKED));
    let sweeping = done(Scratch::made(&format!("{LINKED}{INNER}")));
    let found = [
        presence(&unlocked),
        presence(&unclaimed),
        presence(&lock_of(&unclaimed)),
        presence(&foreign),
        presence(live.root()),
    ];
    drop((sweeping, live, claim));
    done(fs::remove_dir_all(&foreign));
    done(fs::remove_file(lock_of(&foreign)));
    assert_eq!(found, [Absent, Absent, Absent, Present, Present]);
}
