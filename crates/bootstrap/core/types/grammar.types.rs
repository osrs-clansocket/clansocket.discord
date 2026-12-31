use serde::Deserialize;

use crate::types::dialect::{Dialect, Splitter};

const DOT: char = '.';

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Deserialize, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Container,
    Subject,
    Concern,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Case {
    #[default]
    Kebab,
    Snake,
}

impl Case {
    #[must_use]
    pub const fn joiner(self) -> char {
        match self {
            Self::Kebab => '-',
            Self::Snake => '_',
        }
    }

    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::Kebab => "kebab",
            Self::Snake => "snake",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, serde::Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum SubjectSlot {
    #[default]
    Declared,
    Positional,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, serde::Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum VariantSlot {
    #[default]
    Variants,
    VariantsOrSubjects,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Scope {
    #[default]
    Project,
    Roots,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum RootForm {
    #[default]
    Dotted,
    Path,
}

const fn default_separator() -> char {
    DOT
}

fn default_folders() -> Vec<Vec<Role>> {
    vec![
        vec![Role::Container],
        vec![Role::Subject, Role::Concern],
        vec![Role::Concern],
    ]
}

fn default_top() -> Vec<Vec<Role>> {
    vec![vec![Role::Container, Role::Concern], vec![Role::Concern]]
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct Grammar {
    #[serde(default)]
    pub case: Option<Case>,
    #[serde(default = "default_separator")]
    pub separator: char,
    #[serde(default = "default_folders")]
    pub folders: Vec<Vec<Role>>,
    #[serde(default = "default_top")]
    pub top: Vec<Vec<Role>>,
    #[serde(default)]
    pub subject: SubjectSlot,
    #[serde(default)]
    pub variant: VariantSlot,
    #[serde(default)]
    pub scope: Scope,
    #[serde(default)]
    pub root_form: RootForm,
    #[serde(default)]
    pub splitters: Vec<Splitter>,
    #[serde(default)]
    pub dialects: Vec<Dialect>,
}

impl Default for Grammar {
    fn default() -> Self {
        Self {
            case: None,
            separator: default_separator(),
            folders: default_folders(),
            top: default_top(),
            subject: SubjectSlot::default(),
            variant: VariantSlot::default(),
            scope: Scope::default(),
            root_form: RootForm::default(),
            splitters: Vec::new(),
            dialects: Vec::new(),
        }
    }
}

impl Grammar {
    #[must_use]
    pub fn case(&self) -> Case {
        self.case.unwrap_or_default()
    }

    #[must_use]
    pub fn splitter_of(&self, extension: &str) -> Option<&Splitter> {
        let dialect = self
            .dialects
            .iter()
            .find(|dialect| dialect.extensions.iter().any(|bound| bound == extension))?;
        self.splitters
            .iter()
            .find(|splitter| splitter.name == dialect.splitter)
    }
}
