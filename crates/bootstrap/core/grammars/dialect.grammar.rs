use crate::grammars::name::NameError;
use crate::grammars::word::repeats;
use crate::types::dialect::{Joiner, LetterCase, Splitter, Template};
use crate::types::fault::TaxonomyFault;
use crate::types::taxonomy::Taxonomy;

const OPEN: char = '{';
const CLOSE: char = '}';
const ADJACENT: &str = "}{";
const SPACED: &str = "} {";

fn cased(word: &str, case: LetterCase) -> bool {
    let mut letters = word.chars();
    let Some(first) = letters.next() else {
        return false;
    };
    let alphanumeric = word.chars().all(|letter| letter.is_ascii_alphanumeric());
    alphanumeric
        && match case {
            LetterCase::Lower => word
                .chars()
                .all(|letter| letter.is_ascii_lowercase() || letter.is_ascii_digit()),
            LetterCase::Upper => word
                .chars()
                .all(|letter| letter.is_ascii_uppercase() || letter.is_ascii_digit()),
            LetterCase::Title => {
                first.is_ascii_uppercase()
                    && letters.all(|letter| letter.is_ascii_lowercase() || letter.is_ascii_digit())
            }
        }
}

fn title_words(stem: &str) -> Vec<&str> {
    let mut words = Vec::new();
    let mut start = 0;
    for (index, letter) in stem.char_indices().skip(1) {
        if letter.is_ascii_uppercase() {
            words.push(&stem[start..index]);
            start = index;
        }
    }
    words.push(&stem[start..]);
    words
}

pub fn split<'a>(stem: &'a str, splitter: &Splitter) -> Result<Vec<&'a str>, NameError> {
    let words: Vec<&str> = match (splitter.template, splitter.joiner.mark()) {
        (Template::Adjacent | Template::Space, None) => {
            let inner = stem
                .strip_prefix(OPEN)
                .and_then(|rest| rest.strip_suffix(CLOSE))
                .ok_or(NameError::Unmarked)?;
            let between = if splitter.template == Template::Adjacent {
                ADJACENT
            } else {
                SPACED
            };
            inner.split(between).collect()
        }
        (Template::None, Some(mark)) => stem.split(mark).collect(),
        (Template::None, None) if splitter.case == LetterCase::Title => title_words(stem),
        _ => return Err(NameError::Unmarked),
    };
    if words.iter().all(|word| cased(word, splitter.case)) {
        Ok(words)
    } else {
        Err(NameError::Unmarked)
    }
}

pub fn dialect_faults(taxonomy: &Taxonomy) -> Vec<TaxonomyFault> {
    let grammar = &taxonomy.grammar;
    let mut found: Vec<TaxonomyFault> = repeats(
        grammar
            .splitters
            .iter()
            .map(|splitter| splitter.name.as_str()),
    )
    .into_iter()
    .map(TaxonomyFault::Repeated)
    .collect();
    for splitter in &grammar.splitters {
        let marked = match (splitter.template, splitter.joiner) {
            (Template::None, Joiner::Unjoined) => splitter.case == LetterCase::Title,
            (Template::None, _) | (_, Joiner::Unjoined) => true,
            _ => false,
        };
        if !marked {
            found.push(TaxonomyFault::SplitterShape(splitter.name.clone()));
        }
    }
    for dialect in &grammar.dialects {
        if !grammar
            .splitters
            .iter()
            .any(|splitter| splitter.name == dialect.splitter)
        {
            found.push(TaxonomyFault::DialectSplitter(dialect.splitter.clone()));
        }
        if dialect.extensions.is_empty() {
            found.push(TaxonomyFault::DialectEmpty(dialect.splitter.clone()));
        }
    }
    found.extend(
        repeats(
            grammar
                .dialects
                .iter()
                .flat_map(|dialect| dialect.extensions.iter().map(String::as_str)),
        )
        .into_iter()
        .map(TaxonomyFault::ExtensionBound),
    );
    found
}
