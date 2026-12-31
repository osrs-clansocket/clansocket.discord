use std::fmt;

use crate::grammars::dialect::split;
use crate::types::concern::Concern;
use crate::types::name::Names;
use crate::types::taxonomy::Taxonomy;
use crate::types::version::Version;

const KEBAB: char = '-';
const SNAKE: char = '_';

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NameError {
    Shape,
    Subject,
    Degenerate,
    Variant,
    Concern,
    Extension,
    Separator,
    Unmarked,
}

impl fmt::Display for NameError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(match self {
            Self::Shape => "name not <subject>[.<variant>].<concern>.<ext>",
            Self::Subject => "subject not declared",
            Self::Degenerate => "subject equals its concern",
            Self::Variant => "variant not declared",
            Self::Concern => "concern tag differs from its folder",
            Self::Extension => "extension not declared",
            Self::Separator => "slot word holds a separator",
            Self::Unmarked => "word boundary not marked in the dialect",
        })
    }
}

impl std::error::Error for NameError {}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FileName<'a> {
    pub subject: &'a str,
    pub variant: Option<&'a str>,
    pub concern: &'a str,
    pub extension: &'a str,
}

impl FileName<'_> {
    #[must_use]
    pub fn module(&self) -> String {
        let joined = match self.variant {
            Some(variant) => [self.subject, variant].join(&SNAKE.to_string()),
            None => self.subject.to_string(),
        };
        joined.replace(KEBAB, &SNAKE.to_string())
    }

    #[must_use]
    pub fn id(&self, separator: char) -> String {
        match self.variant {
            Some(variant) => [self.subject, variant].join(&separator.to_string()),
            None => self.subject.to_string(),
        }
    }

    #[must_use]
    pub fn constant(&self) -> String {
        self.module().to_uppercase()
    }

    #[must_use]
    pub fn variant_name(&self) -> String {
        self.module()
            .split(SNAKE)
            .map(|word| {
                let mut letters = word.chars();
                letters.next().map_or_else(String::new, |first| {
                    first.to_uppercase().chain(letters).collect::<String>()
                })
            })
            .collect()
    }
}

fn slotted<'a>(words: &[&'a str], extension: &'a str) -> Result<FileName<'a>, NameError> {
    match *words {
        [subject, concern] => Ok(FileName {
            subject,
            variant: None,
            concern,
            extension,
        }),
        [subject, variant, concern] => Ok(FileName {
            subject,
            variant: Some(variant),
            concern,
            extension,
        }),
        _ => Err(NameError::Shape),
    }
}

pub fn parse(name: &str, separator: char) -> Result<FileName<'_>, NameError> {
    let parts: Vec<&str> = name.split(separator).collect();
    if parts.iter().any(|part| part.is_empty()) || !(3..=4).contains(&parts.len()) {
        return Err(NameError::Shape);
    }
    let (extension, words) = parts.split_last().ok_or(NameError::Shape)?;
    slotted(words, extension)
}

#[must_use]
pub fn is_word(word: &str) -> bool {
    !word.is_empty()
        && word
            .chars()
            .all(|letter| letter.is_ascii_lowercase() || letter.is_ascii_digit())
}

#[must_use]
pub fn word_error(word: &str, names: Option<&Names>) -> Option<NameError> {
    if is_word(word) {
        None
    } else if names.is_some_and(|names| names.joined(word)) {
        Some(NameError::Separator)
    } else {
        Some(NameError::Unmarked)
    }
}

pub fn parse_in<'a>(taxonomy: &Taxonomy, name: &'a str) -> Result<FileName<'a>, NameError> {
    let separator = taxonomy.grammar.separator;
    if !taxonomy.version_of().is_some_and(Version::dialected) {
        return parse(name, separator);
    }
    let (stem, extension) = name.rsplit_once(separator).ok_or(NameError::Shape)?;
    if let Some(splitter) = taxonomy.grammar.splitter_of(extension) {
        let words = split(stem, splitter)?;
        return slotted(&words, extension);
    }
    let words: Vec<&str> = stem.split(separator).collect();
    if words.iter().any(|word| word.is_empty()) {
        return Err(NameError::Shape);
    }
    let parsed = slotted(&words, extension)?;
    match words
        .iter()
        .find_map(|word| word_error(word, taxonomy.names.as_ref()))
    {
        Some(error) => Err(error),
        None => Ok(parsed),
    }
}

pub fn validate<'a>(
    taxonomy: &Taxonomy,
    concern: &Concern,
    name: &'a str,
) -> Result<FileName<'a>, NameError> {
    let parsed = parse_in(taxonomy, name)?;
    let subject = parsed.subject.to_ascii_lowercase();
    let concern_word = parsed.concern.to_ascii_lowercase();
    if !taxonomy.is_subject(&subject) {
        return Err(NameError::Subject);
    }
    if subject == concern_word {
        return Err(NameError::Degenerate);
    }
    if let Some(variant) = parsed.variant
        && !taxonomy.is_variant(&variant.to_ascii_lowercase())
    {
        return Err(NameError::Variant);
    }
    if !concern.tags(&concern_word) {
        return Err(NameError::Concern);
    }
    if !taxonomy.has_extension(parsed.extension) {
        return Err(NameError::Extension);
    }
    Ok(parsed)
}
