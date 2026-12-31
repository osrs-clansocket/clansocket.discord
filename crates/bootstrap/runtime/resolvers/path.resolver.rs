use std::path::{Path, PathBuf};

use crate::readers::json::{self, ReadError};
use crate::resolvers::device::filled;
use crate::resolvers::project::kinds_of;
use crate::types::device::Slot;
use crate::types::path::{Bindings, Declaration, ProjectKind};

pub const DECLARATION: &str = "declarations/paths.declaration.json";
pub const GENERATED_MODULES: &str = "modules.generated.rs";
pub const RUNNING_PROGRAM: &str = "/proc/self/exe";
pub const THREADS: &str = "/proc/self/task";
pub const SESSIONS: &str = ".claude/sessions";
pub const SCRATCH_FILE: &str = "held";
pub const SCRATCH_LINK: &str = "linked";
pub const SCRATCH_FOLDER: &str = "inner";

#[must_use]
pub fn anchor(start: &Path) -> Option<&Path> {
    start
        .ancestors()
        .find(|folder| folder.join(DECLARATION).is_file())
}

#[must_use]
pub fn workspace() -> &'static Path {
    anchor(Path::new(env!("CARGO_MANIFEST_DIR")))
        .unwrap_or_else(|| panic!("no folder above the crate holds the paths declaration"))
}

const SEPARATOR: char = '/';
pub const LIBRARY: &str = "lib.rs";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PathKey {
    Taxonomy,
    Manifest,
    Readme,
    Source,
    Report,
}

#[derive(Debug)]
pub struct Paths {
    root: PathBuf,
    pub(crate) declaration: Declaration,
    projects: Vec<ProjectKind>,
    slots: Vec<Slot>,
}

impl Paths {
    pub const NOWHERE: &str = "/dev/null";
    pub fn load(root: &Path) -> Result<Self, ReadError> {
        let path = root.join(DECLARATION);
        let mut declaration: Declaration = json::read(&path)?;
        let slots = filled(root, &path, &mut declaration)?;
        let projects = kinds_of(&declaration).ok_or_else(|| {
            ReadError::Refused(
                path.clone(),
                vec![
                    "project kind: cargo with lockfile, meson, autotools, or meson with cargo expected"
                        .to_string(),
                ],
            )
        })?;
        Ok(Self {
            root: root.to_path_buf(),
            declaration,
            projects,
            slots,
        })
    }

    #[must_use]
    pub fn is_sibling(&self, store: &str, text: &str) -> bool {
        let slot = self.slots.iter().find(|slot| slot.store == store);
        slot.is_some_and(|slot| {
            text.split_once(&slot.before)
                .is_some_and(|(_, rest)| rest.contains(&slot.after))
        })
    }

    #[must_use]
    pub fn root(&self) -> &Path {
        &self.root
    }

    #[must_use]
    pub fn source_of<'a>(&'a self, member: Option<&'a str>) -> &'a str {
        member.unwrap_or(&self.declaration.source)
    }

    #[must_use]
    pub fn projects(&self) -> &[ProjectKind] {
        &self.projects
    }

    #[must_use]
    pub fn is(&self, kind: ProjectKind) -> bool {
        self.projects.contains(&kind)
    }

    #[must_use]
    pub fn relative(&self, key: PathKey) -> &str {
        match key {
            PathKey::Taxonomy => &self.declaration.taxonomy,
            PathKey::Manifest => &self.declaration.manifest,
            PathKey::Readme => &self.declaration.readme,
            PathKey::Source => &self.declaration.source,
            PathKey::Report => &self.declaration.report,
        }
    }

    #[must_use]
    pub fn resolve(&self, key: PathKey) -> PathBuf {
        self.root.join(self.relative(key))
    }

    #[must_use]
    pub fn cargo(&self) -> Option<&str> {
        self.declaration.cargo.as_deref()
    }

    #[must_use]
    pub fn lockfile(&self) -> Option<&str> {
        self.declaration.lockfile.as_deref()
    }

    #[must_use]
    pub fn toolchain(&self) -> Option<&str> {
        self.declaration.toolchain.as_deref()
    }

    #[must_use]
    pub fn meson(&self) -> Option<&str> {
        self.declaration.meson.as_deref()
    }

    #[must_use]
    pub fn fixtures(&self) -> Option<&str> {
        self.declaration.fixtures.as_deref()
    }

    pub(crate) fn joined(&self, relative: Option<&String>) -> Option<PathBuf> {
        relative.map(|relative| self.root.join(relative))
    }

    #[must_use]
    pub fn protocol(&self) -> Option<PathBuf> {
        self.joined(self.declaration.protocol.as_ref())
    }

    #[must_use]
    pub fn upgrades(&self) -> Option<PathBuf> {
        self.joined(self.declaration.upgrades.as_ref())
    }

    #[must_use]
    pub fn documents(&self) -> &[String] {
        &self.declaration.documents
    }

    #[must_use]
    pub fn taxonomies(&self) -> Vec<PathBuf> {
        self.declaration
            .taxonomies
            .iter()
            .map(|relative| self.root.join(relative))
            .collect()
    }

    #[must_use]
    pub fn build(&self) -> Option<PathBuf> {
        self.joined(self.declaration.build.as_ref())
    }

    #[must_use]
    pub fn lints(&self) -> Option<PathBuf> {
        let declared = &self.declaration;
        self.joined(declared.lints.as_ref().or(declared.build.as_ref()))
    }

    #[must_use]
    pub fn tests(&self) -> Option<PathBuf> {
        let declared = &self.declaration;
        self.joined(declared.tests.as_ref().or(declared.build.as_ref()))
    }

    #[must_use]
    pub fn settings(&self) -> Option<PathBuf> {
        self.joined(self.declaration.settings.as_ref())
    }

    #[must_use]
    pub fn participants(&self) -> Option<PathBuf> {
        self.joined(self.declaration.participants.as_ref())
    }

    #[must_use]
    pub fn rename_ignore(&self) -> Option<PathBuf> {
        self.joined(self.declaration.rename_ignore.as_ref())
    }

    #[must_use]
    pub fn system(&self) -> &[String] {
        &self.declaration.system
    }

    #[must_use]
    pub fn freshness(&self) -> Option<&str> {
        self.declaration.freshness.as_deref()
    }

    #[must_use]
    pub fn bindings(&self) -> Option<&Bindings> {
        self.declaration.bindings.as_ref()
    }

    #[must_use]
    pub fn composition(&self) -> Option<PathBuf> {
        self.joined(self.declaration.composition.as_ref())
    }

    #[must_use]
    pub fn citing(&self) -> &[String] {
        &self.declaration.citing
    }

    #[must_use]
    pub fn member_cargo(&self, member: &str) -> Option<String> {
        self.cargo()
            .map(|cargo| format!("{member}{SEPARATOR}{cargo}"))
    }

    #[must_use]
    pub fn is_within(member: &str, relative: &str) -> bool {
        relative
            .strip_prefix(member)
            .is_some_and(|rest| rest.starts_with(SEPARATOR))
    }

    #[must_use]
    pub fn is_anchor(&self, relative: &str) -> bool {
        self.declaration
            .anchors
            .iter()
            .any(|anchor| anchor == relative)
    }
}
