use serde::Deserialize;

const SEPARATOR: char = '/';
const WILDCARD: char = '*';

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ExemptScope {
    Tree,
    Name,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ExemptMatch {
    Prefix,
    Suffix,
    Name,
    Path,
}

#[derive(Debug, Clone, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct Exempt {
    pub scope: ExemptScope,
    #[serde(rename = "match")]
    pub matching: ExemptMatch,
    pub value: String,
    pub resolver: String,
    #[serde(skip)]
    pub origin: Option<String>,
}

impl Exempt {
    #[must_use]
    pub fn covers(&self, relative: &str) -> bool {
        let name = relative.rsplit(SEPARATOR).next().unwrap_or(relative);
        match self.matching {
            ExemptMatch::Prefix => relative.starts_with(self.value.as_str()),
            ExemptMatch::Suffix => name.ends_with(self.value.as_str()),
            ExemptMatch::Name => name == self.value,
            ExemptMatch::Path => relative == self.value,
        }
    }

    #[must_use]
    pub fn unmatchable(&self) -> bool {
        self.matching == ExemptMatch::Suffix && self.value.contains(SEPARATOR)
    }
}

#[must_use]
pub fn matches_pattern(pattern: &str, name: &str) -> bool {
    let parts: Vec<&str> = pattern.split(WILDCARD).collect();
    let [first, middle @ .., last] = parts.as_slice() else {
        return pattern == name;
    };
    if name.len() < first.len() + last.len() || !name.starts_with(first) || !name.ends_with(last) {
        return false;
    }
    let end = name.len() - last.len();
    let mut cursor = first.len();
    for part in middle {
        match name.get(cursor..end).and_then(|rest| rest.find(part)) {
            Some(at) => cursor += at + part.len(),
            None => return false,
        }
    }
    true
}
