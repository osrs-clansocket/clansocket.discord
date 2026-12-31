use std::cell::RefCell;
use std::fmt;
use std::fs;
use std::marker::PhantomData;
use std::path::{Path, PathBuf};

use serde::de::DeserializeOwned;

use crate::writers::scratch::Presence;

#[derive(Debug)]
pub enum ReadError {
    Io(PathBuf, std::io::Error),
    Parse(PathBuf, serde_json::Error),
    Refused(PathBuf, Vec<String>),
}

impl fmt::Display for ReadError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Io(path, error) => write!(formatter, "{}: {error}", path.display()),
            Self::Refused(path, reasons) => {
                write!(
                    formatter,
                    "{}: refused: {}",
                    path.display(),
                    reasons.join(", ")
                )
            }
            Self::Parse(path, error) => {
                write!(formatter, "{}: schema mismatch: {error}", path.display())
            }
        }
    }
}

impl std::error::Error for ReadError {}

struct Staging {
    path: PathBuf,
    text: String,
    read: bool,
}

pub const STAGES: [(Presence, Presence); 2] = [
    (Presence::Absent, Presence::Present),
    (Presence::Present, Presence::Absent),
];

thread_local! {
    static STAGED: RefCell<Vec<Staging>> = const { RefCell::new(Vec::new()) };
}

fn placed(path: &Path) -> PathBuf {
    path.parent()
        .and_then(|folder| folder.canonicalize().ok())
        .zip(path.file_name())
        .map_or_else(|| path.to_path_buf(), |(folder, name)| folder.join(name))
}

#[derive(Debug)]
pub struct Staged {
    held: PhantomData<*const ()>,
}

impl Staged {
    #[must_use]
    pub fn over(path: &Path, text: String) -> Self {
        STAGED.with(|staged| {
            staged.borrow_mut().push(Staging {
                path: placed(path),
                text,
                read: false,
            });
        });
        Self { held: PhantomData }
    }

    #[must_use]
    pub fn read(&self) -> bool {
        STAGED.with(|staged| staged.borrow().last().is_some_and(|staging| staging.read))
    }
}

impl Drop for Staged {
    fn drop(&mut self) {
        STAGED.with(|staged| staged.borrow_mut().pop());
    }
}

pub(crate) fn staged_text(path: &Path) -> Option<String> {
    let placed = placed(path);
    STAGED.with(|staged| {
        let mut staged = staged.borrow_mut();
        let staging = staged
            .iter_mut()
            .rev()
            .find(|staging| staging.path == placed)?;
        staging.read = true;
        Some(staging.text.clone())
    })
}

pub(crate) fn staged_names(folder: &Path) -> Vec<String> {
    let folder = folder
        .canonicalize()
        .unwrap_or_else(|_| folder.to_path_buf());
    STAGED.with(|staged| {
        staged
            .borrow()
            .iter()
            .filter(|staging| staging.path.parent() == Some(folder.as_path()))
            .filter_map(|staging| staging.path.file_name()?.to_str().map(str::to_string))
            .collect()
    })
}

pub fn text(path: &Path) -> Result<String, ReadError> {
    if let Some(staged) = staged_text(path) {
        return Ok(staged);
    }
    fs::read_to_string(path).map_err(|error| ReadError::Io(path.to_path_buf(), error))
}

pub fn read<T: DeserializeOwned>(path: &Path) -> Result<T, ReadError> {
    let content = text(path)?;
    serde_json::from_str(&content).map_err(|error| ReadError::Parse(path.to_path_buf(), error))
}
