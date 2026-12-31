use serde::Deserialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, serde::Serialize)]
pub enum Joiner {
    #[serde(rename = ".")]
    Dot,
    #[serde(rename = "_")]
    Underscore,
    #[serde(rename = "-")]
    Hyphen,
    #[serde(rename = " ")]
    Space,
    #[serde(rename = "none")]
    Unjoined,
}

impl Joiner {
    #[must_use]
    pub const fn mark(self) -> Option<char> {
        match self {
            Self::Dot => Some('.'),
            Self::Underscore => Some('_'),
            Self::Hyphen => Some('-'),
            Self::Space => Some(' '),
            Self::Unjoined => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum LetterCase {
    Lower,
    Upper,
    Title,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Template {
    #[default]
    None,
    Adjacent,
    Space,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct Splitter {
    pub name: String,
    pub joiner: Joiner,
    pub case: LetterCase,
    #[serde(default)]
    pub template: Template,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct Dialect {
    pub splitter: String,
    pub extensions: Vec<String>,
}
