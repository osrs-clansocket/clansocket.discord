use serde::Deserialize;

use crate::types::device::Marker;
use crate::types::store::{Harness, Transactions};

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Declaration {
    pub taxonomy: String,
    #[serde(default)]
    pub taxonomies: Vec<String>,
    pub manifest: String,
    pub cargo: Option<String>,
    pub lockfile: Option<String>,
    #[serde(default)]
    pub toolchain: Option<String>,
    pub meson: Option<String>,
    pub autotools: Option<String>,
    pub readme: String,
    pub source: String,
    pub report: String,
    #[serde(default)]
    pub build: Option<String>,
    #[serde(default)]
    pub lints: Option<String>,
    #[serde(default)]
    pub tests: Option<String>,
    pub fixtures: Option<String>,
    pub anchors: Vec<String>,
    #[serde(default)]
    pub unsafe_allowed: Vec<String>,
    #[serde(default)]
    pub process_starters: Vec<String>,
    #[serde(default)]
    pub write_owners: Vec<String>,
    #[serde(default)]
    pub byte_writers: Vec<String>,
    #[serde(default)]
    pub environment_readers: Vec<String>,
    #[serde(default)]
    pub path_texts: Vec<String>,
    #[serde(default)]
    pub annotations_allowed: Vec<String>,
    #[serde(default)]
    pub protocol: Option<String>,
    #[serde(default)]
    pub upgrades: Option<String>,
    #[serde(default)]
    pub documents: Vec<String>,
    #[serde(default)]
    pub archive: Option<String>,
    #[serde(default)]
    pub plans: Option<String>,
    #[serde(default)]
    pub citing: Vec<String>,
    #[serde(default)]
    pub(crate) advisories: Option<Advisories>,
    #[serde(default)]
    pub(crate) vendored: Option<Vendored>,
    #[serde(default)]
    pub occurrences: Option<String>,
    #[serde(default)]
    pub scratch: Option<String>,
    #[serde(default)]
    pub temporary: Option<String>,
    #[serde(default)]
    pub insight: Option<String>,
    #[serde(default)]
    pub figures: Option<String>,
    #[serde(default)]
    pub rename_ignore: Option<String>,
    #[serde(default)]
    pub settings: Option<String>,
    #[serde(default)]
    pub local: Option<String>,
    #[serde(default)]
    pub participants: Option<String>,
    #[serde(default)]
    pub system: Vec<String>,
    #[serde(default)]
    pub freshness: Option<String>,
    #[serde(default)]
    pub bindings: Option<Bindings>,
    #[serde(default)]
    pub changelogs: Option<String>,
    #[serde(default)]
    pub devices: Option<String>,
    #[serde(default)]
    pub configs: Option<String>,
    #[serde(default)]
    pub composition: Option<String>,
    #[serde(default)]
    pub(crate) repository: Option<String>,
    #[serde(default)]
    pub transactions: Option<Transactions>,
    #[serde(default)]
    pub(crate) docket: Option<Docket>,
    #[serde(default)]
    pub(crate) harness: Option<Harness>,
    #[serde(default)]
    pub(crate) memory: Option<Memory>,
    #[serde(default)]
    pub(crate) device: Option<Marker>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Memory {
    pub folder: String,
    pub index: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Docket {
    pub store: String,
    pub anchor: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Advisories {
    pub store: String,
    pub fetch: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Vendored {
    pub config: String,
    pub folder: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProjectKind {
    Cargo,
    Meson,
    Autotools,
}

impl ProjectKind {
    #[must_use]
    pub fn name(self) -> &'static str {
        match self {
            Self::Cargo => "cargo",
            Self::Meson => "meson",
            Self::Autotools => "autotools",
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Bindings {
    pub rules: String,
    pub skills: String,
    #[serde(default)]
    pub hooks: Option<String>,
    #[serde(default)]
    pub settings: Option<String>,
    #[serde(default)]
    pub binding: Option<String>,
    #[serde(default)]
    pub writing: Option<String>,
    #[serde(default)]
    pub plugin: Option<String>,
    #[serde(default)]
    pub manifest: Option<String>,
}
