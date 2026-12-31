use std::collections::BTreeMap;

use serde::Deserialize;

const SEPARATOR: char = '/';

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Deserialize, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ConcernRole {
    Module,
    Binary,
    Data,
    Fixture,
    Test,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Form {
    Collection,
    Unit,
    Mass,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct Registry {
    pub list: String,
    pub kind: String,
    pub item: String,
    pub export: String,
    #[serde(default)]
    pub data: Option<RegistryData>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct RegistryData {
    pub tag: String,
    pub key: String,
    pub export: String,
    pub run: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct Concern {
    pub tag: String,
    pub folder: String,
    pub role: ConcernRole,
    pub container: Option<String>,
    #[serde(default)]
    pub layer: Option<String>,
    #[serde(default)]
    pub registry: Option<Registry>,
    #[serde(default)]
    pub collection: Option<String>,
    #[serde(default)]
    pub form: Option<Form>,
}

impl Concern {
    #[must_use]
    pub fn tags(&self, word: &str) -> bool {
        self.tag == word || self.collection.as_deref() == Some(word)
    }
}

#[derive(Debug, Clone, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct Container {
    pub folder: String,
    pub fixed: Vec<String>,
    #[serde(default)]
    pub bucket: Option<String>,
}

#[derive(Debug, Clone, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct Root {
    pub folder: String,
    pub containers: Vec<String>,
    #[serde(default)]
    pub order: Option<u32>,
    #[serde(default)]
    pub exports: Vec<String>,
    #[serde(default)]
    pub macros: Vec<String>,
    #[serde(default)]
    pub registries: BTreeMap<String, Registry>,
    #[serde(default)]
    pub resolved: Option<Resolved>,
    #[serde(default)]
    pub retired: Option<Retired>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct Retired {
    pub extensions: Vec<String>,
    pub files: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct Resolved {
    pub path: String,
    pub resolver: String,
}

impl Root {
    #[must_use]
    pub fn member_depth(&self) -> usize {
        self.resolved
            .as_ref()
            .map_or(0, |resolved| resolved.path.split(SEPARATOR).count())
    }

    #[must_use]
    pub fn holds(&self, container: &str) -> bool {
        self.containers.iter().any(|known| known == container)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct MarkerFolder {
    pub marker: String,
    pub folder: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct Mirror {
    pub root: String,
    pub mirrors: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct SubjectFolder {
    pub root: String,
    pub container: String,
    pub subject: String,
    pub concerns: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct EffectSign {
    pub extensions: Vec<String>,
    pub tokens: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ReferenceForm {
    Crate,
    Dotted,
    Relative,
    Suffix,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct ReferenceSign {
    pub extensions: Vec<String>,
    pub form: ReferenceForm,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct LanguageSign {
    pub identity: String,
    pub extensions: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct ManagerSign {
    pub identity: String,
    pub languages: Vec<String>,
    pub markers: Vec<String>,
    #[serde(default)]
    pub lockfiles: Vec<String>,
    #[serde(default)]
    pub workspace: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Surface {
    Lint,
    Format,
    Types,
    Duplication,
    Dependencies,
}

impl Surface {
    #[must_use]
    pub const fn word(self) -> &'static str {
        match self {
            Self::Lint => "lint",
            Self::Format => "format",
            Self::Types => "types",
            Self::Duplication => "duplication",
            Self::Dependencies => "dependencies",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct ToolSign {
    pub identity: String,
    pub languages: Vec<String>,
    pub surfaces: Vec<Surface>,
    #[serde(default)]
    pub files: Vec<String>,
    #[serde(default)]
    pub manifests: Vec<String>,
    #[serde(default)]
    pub keys: Vec<String>,
    #[serde(default)]
    pub exclusions: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct Ecosystems {
    #[serde(default)]
    pub languages: Vec<LanguageSign>,
    #[serde(default)]
    pub managers: Vec<ManagerSign>,
    #[serde(default)]
    pub tools: Vec<ToolSign>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct Import {
    pub root: String,
    pub declaration: String,
}
