use crate::grammars::name::{NameError, is_word, word_error};
use crate::types::fault::TaxonomyFault;
use crate::types::grammar::{Case, SubjectSlot};
use crate::types::name::Names;
use crate::types::taxonomy::Taxonomy;
use crate::types::version::Version;

const SEPARATOR: char = '/';

fn is_cased(word: &str, case: Case) -> bool {
    let joiner = case.joiner();
    let doubled: String = [joiner, joiner].iter().collect();
    !word.is_empty()
        && !word.starts_with(joiner)
        && !word.ends_with(joiner)
        && !word.contains(doubled.as_str())
        && word.chars().all(|letter| {
            letter.is_ascii_lowercase() || letter.is_ascii_digit() || letter == joiner
        })
}

pub fn repeats<'w>(words: impl IntoIterator<Item = &'w str>) -> Vec<String> {
    let mut seen: Vec<&str> = Vec::new();
    let mut found = Vec::new();
    for word in words {
        if seen.contains(&word) {
            found.push(word.to_string());
        } else {
            seen.push(word);
        }
    }
    found
}

#[derive(Debug, Clone, Copy)]
pub struct Under<'n> {
    pub version: Version,
    pub names: Option<&'n Names>,
}

impl Under<'_> {
    #[must_use]
    pub const fn two(&self) -> bool {
        self.version.dialected()
    }

    fn word_fault(&self, word: &str, case: Case) -> Option<TaxonomyFault> {
        if !self.two() {
            return (!is_cased(word, case)).then(|| TaxonomyFault::NotCased(word.to_string()));
        }
        match word_error(word, self.names)? {
            NameError::Separator => Some(TaxonomyFault::SeparatorInWord(word.to_string())),
            _ => Some(TaxonomyFault::NotCased(word.to_string())),
        }
    }

    #[must_use]
    pub fn holds_word(&self, word: &str, case: Case) -> bool {
        if self.two() {
            is_word(word)
        } else {
            is_cased(word, case)
        }
    }
}

fn tags(taxonomy: &Taxonomy) -> Vec<&str> {
    taxonomy
        .concerns
        .iter()
        .map(|concern| concern.tag.as_str())
        .collect()
}

fn collections(taxonomy: &Taxonomy) -> impl Iterator<Item = &str> {
    taxonomy
        .concerns
        .iter()
        .filter_map(|concern| concern.collection.as_deref())
}

fn refused_faults(taxonomy: &Taxonomy, names: &Names, version: Version) -> Vec<TaxonomyFault> {
    tags(taxonomy)
        .into_iter()
        .chain(taxonomy.subjects.iter().map(String::as_str))
        .chain(taxonomy.variants.iter().map(String::as_str))
        .chain(taxonomy.markers.iter().map(String::as_str))
        .chain(collections(taxonomy))
        .filter_map(|word| {
            names
                .refusal(word, version.number())
                .map(|class| TaxonomyFault::RefusedWord(word.to_string(), class.to_string()))
        })
        .collect()
}

pub fn word_faults(taxonomy: &Taxonomy, under: Under<'_>) -> Vec<TaxonomyFault> {
    let tags = tags(taxonomy);
    let case = taxonomy.grammar.case();
    let words = tags
        .iter()
        .copied()
        .chain(
            taxonomy
                .concerns
                .iter()
                .map(|concern| concern.folder.as_str()),
        )
        .chain(taxonomy.subjects.iter().map(String::as_str))
        .chain(taxonomy.variants.iter().map(String::as_str))
        .chain(taxonomy.members.iter().map(String::as_str))
        .chain(taxonomy.layers.iter().map(String::as_str))
        .chain(taxonomy.markers.iter().map(String::as_str))
        .chain(collections(taxonomy));
    let mut found: Vec<TaxonomyFault> = words
        .filter_map(|word| under.word_fault(word, case))
        .collect();
    if let (true, Some(names)) = (under.two(), under.names) {
        found.extend(refused_faults(taxonomy, names, under.version));
    }
    let slots: [Vec<&str>; 6] = [
        tags.clone(),
        taxonomy.subjects.iter().map(String::as_str).collect(),
        taxonomy.variants.iter().map(String::as_str).collect(),
        taxonomy.layers.iter().map(String::as_str).collect(),
        taxonomy
            .containers
            .iter()
            .map(|container| container.folder.as_str())
            .collect(),
        taxonomy
            .extensions
            .iter()
            .flatten()
            .map(String::as_str)
            .collect(),
    ];
    for slot in slots {
        found.extend(repeats(slot).into_iter().map(TaxonomyFault::Repeated));
    }
    let placed: Vec<String> = taxonomy
        .concerns
        .iter()
        .map(|concern| {
            let container = concern.container.as_deref().unwrap_or_default();
            [container, concern.folder.as_str()].join(&SEPARATOR.to_string())
        })
        .collect();
    found.extend(
        repeats(placed.iter().map(String::as_str))
            .into_iter()
            .map(TaxonomyFault::RepeatedFolder),
    );
    found
}

#[must_use]
pub fn slot_faults(taxonomy: &Taxonomy) -> Vec<TaxonomyFault> {
    let tags = tags(taxonomy);
    let mut found = Vec::new();
    for variant in &taxonomy.variants {
        if taxonomy.subjects.contains(variant) {
            found.push(TaxonomyFault::VariantIsSubject(variant.clone()));
        }
        if tags.contains(&variant.as_str()) {
            found.push(TaxonomyFault::VariantIsTag(variant.clone()));
        }
    }
    for marker in &taxonomy.markers {
        if tags.contains(&marker.as_str()) {
            found.push(TaxonomyFault::MarkerIsTag(marker.clone()));
        }
    }
    let positional = taxonomy.grammar.subject == SubjectSlot::Positional;
    for subject in &taxonomy.subjects {
        let tagged = tags.contains(&subject.as_str());
        if tagged && positional {
            found.push(TaxonomyFault::SubjectIsTag(subject.clone()));
        } else if tagged && !taxonomy.dual_role.contains(subject) {
            found.push(TaxonomyFault::UndeclaredDualRole(subject.clone()));
        }
    }
    for word in &taxonomy.dual_role {
        if positional || !(taxonomy.subjects.contains(word) && tags.contains(&word.as_str())) {
            found.push(TaxonomyFault::UnusedDualRole(word.clone()));
        }
    }
    found
}
