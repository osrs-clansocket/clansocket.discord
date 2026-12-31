use serde::Deserialize;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Refused {
    pub class: String,
    pub words: Vec<String>,
    #[serde(default)]
    pub since: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Generation {
    pub prefix: String,
    pub suffix: String,
    pub marker: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Fixed {
    pub class: String,
    pub resolver: String,
    pub names: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Names {
    pub separators: Vec<char>,
    pub refused: Vec<Refused>,
    pub generation: Generation,
    pub fixed: Vec<Fixed>,
}

impl Names {
    #[must_use]
    pub fn joined(&self, word: &str) -> bool {
        word.chars().any(|letter| self.separators.contains(&letter))
    }

    #[must_use]
    pub fn refusal(&self, word: &str, version: u32) -> Option<&str> {
        self.refused
            .iter()
            .filter(|refused| refused.since.is_none_or(|since| since <= version))
            .find(|refused| refused.words.iter().any(|listed| listed == word))
            .map(|refused| refused.class.as_str())
    }

    #[must_use]
    pub fn is_generation(&self, folder: &str) -> bool {
        folder
            .strip_prefix(self.generation.prefix.as_str())
            .and_then(|rest| rest.strip_suffix(self.generation.suffix.as_str()))
            .is_some_and(|middle| !middle.is_empty())
    }

    #[must_use]
    pub fn has_class(&self, class: &str) -> bool {
        self.fixed.iter().any(|fixed| fixed.class == class)
    }
}
