use std::fs::{self, File, OpenOptions};
use std::io;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use durability::{Holder, holder};

use crate::resolvers::scratch::{apart, home, owner};
use crate::writers::file::{closed, emptied};

pub const JOINER: char = '-';
const LOCKED: &str = ".lock";
const CLAIMS: usize = 3;
static MADE: AtomicU64 = AtomicU64::new(0);
const UNCLAIMED: &str = "another run removed the lock while it was claimed";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Presence {
    Absent,
    Present,
}

pub const SCRATCH: [(Presence, Presence); 2] = [
    (Presence::Absent, Presence::Present),
    (Presence::Present, Presence::Absent),
];

#[derive(Debug)]
pub struct Scratch {
    root: PathBuf,
    lock: PathBuf,
    _claim: File,
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = emptied(&self.root);
        let _ = fs::remove_file(&self.lock);
    }
}

#[must_use]
pub fn presence(root: &Path) -> Presence {
    match root.try_exists() {
        Ok(false) => Presence::Absent,
        Ok(true) | Err(_) => Presence::Present,
    }
}

fn shown(path: &Path, error: &io::Error) -> String {
    format!("{}: {error}", path.display())
}

#[must_use]
pub fn lock_of(root: &Path) -> PathBuf {
    let mut name = root.as_os_str().to_owned();
    name.push(LOCKED);
    PathBuf::from(name)
}

fn claimed(lock: &Path) -> Result<File, String> {
    for _ in 0..CLAIMS {
        let file = OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(false)
            .open(lock)
            .map_err(|error| shown(lock, &error))?;
        file.lock().map_err(|error| shown(lock, &error))?;
        let held = file.metadata().map_err(|error| shown(lock, &error))?.ino();
        match fs::metadata(lock) {
            Ok(found) if found.ino() == held => return Ok(file),
            Ok(_) => {}
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => return Err(shown(lock, &error)),
        }
    }
    Err(format!("{}: {UNCLAIMED}", lock.display()))
}

fn removed(path: &Path) -> Result<(), String> {
    let result = if path.is_dir() {
        emptied(path)
    } else {
        fs::remove_file(path)
    };
    match result {
        Err(error) if error.kind() != io::ErrorKind::NotFound => Err(shown(path, &error)),
        _ => Ok(()),
    }
}

pub fn swept(folder: &Path) -> Result<Vec<PathBuf>, String> {
    let mut gone = Vec::new();
    for entry in fs::read_dir(folder).map_err(|error| shown(folder, &error))? {
        let path = entry.map_err(|error| shown(folder, &error))?.path();
        let name = path.to_string_lossy();
        if let Some(root) = name.strip_suffix(LOCKED) {
            let found = holder(&path).map_err(|fault| fault.to_string())?;
            if let Holder::Departed(claim) = found {
                let root = PathBuf::from(root);
                removed(&root)?;
                removed(&path)?;
                drop(claim);
                gone.push(root);
            }
        } else if path.is_dir() {
            let lock = lock_of(&path);
            if !lock.try_exists().map_err(|error| shown(&lock, &error))? {
                removed(&path)?;
                gone.push(path);
            }
        }
    }
    Ok(gone)
}

impl Scratch {
    pub fn made(label: &str) -> Result<Self, String> {
        let base = home()?;
        fs::create_dir_all(&base).map_err(|error| shown(&base, &error))?;
        Self::below(&base, label)
    }

    pub fn made_apart(label: &str) -> Result<Self, String> {
        let owner = owner()?;
        let base = apart(owner);
        closed(&base, owner)?;
        Self::below(&base, label)
    }

    fn below(base: &Path, label: &str) -> Result<Self, String> {
        swept(base)?;
        let sequence = MADE.fetch_add(1, Ordering::Relaxed);
        let root = base.join(format!(
            "{label}{JOINER}{sequence}{JOINER}{}",
            std::process::id()
        ));
        let lock = lock_of(&root);
        let claim = claimed(&lock)?;
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).map_err(|error| shown(&root, &error))?;
        Ok(Self {
            root,
            lock,
            _claim: claim,
        })
    }

    #[must_use]
    pub fn root(&self) -> &Path {
        &self.root
    }

    #[must_use]
    pub fn planted(&self, segments: &[&str]) -> PathBuf {
        segments
            .iter()
            .fold(self.root.clone(), |path, segment| path.join(segment))
    }

    pub fn unfolded(&self, name: &str) -> Result<PathBuf, String> {
        let folder = self.root.join(name);
        fs::create_dir_all(&folder).map_err(|error| shown(&folder, &error))?;
        Ok(folder)
    }

    pub fn mirrored(&self, relative: &str, text: &str) -> Result<(), String> {
        let target = self.root.join(relative);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|error| shown(parent, &error))?;
        }
        fs::write(&target, text).map_err(|error| shown(&target, &error))
    }
}
