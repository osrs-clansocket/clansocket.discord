use crate::grammars::dialect::split;
use crate::types::exempt::ExemptScope;
use crate::types::taxonomy::Taxonomy;
use crate::types::version::Version;

const SEPARATOR: char = '/';

#[must_use]
pub fn marker_in<'t>(taxonomy: &'t Taxonomy, name: &str) -> Option<&'t str> {
    let separator = taxonomy.grammar.separator;
    let dialected = taxonomy
        .version_of()
        .is_some_and(Version::dialected)
        .then(|| name.rsplit_once(separator))
        .flatten()
        .and_then(|(stem, extension)| {
            taxonomy
                .grammar
                .splitter_of(extension)
                .map(|splitter| (stem, splitter))
        });
    let Some((stem, splitter)) = dialected else {
        return taxonomy.marker_of(name);
    };
    let words = split(stem, splitter).ok()?;
    let last = words.last()?.to_ascii_lowercase();
    taxonomy
        .markers
        .iter()
        .find(|marker| **marker == last)
        .map(String::as_str)
}

#[must_use]
pub fn generated(taxonomy: &Taxonomy, file: &str) -> bool {
    let marker = taxonomy
        .names
        .as_ref()
        .map(|names| names.generation.marker.as_str());
    marker.is_some_and(|marker| {
        file.split(taxonomy.grammar.separator)
            .rev()
            .nth(1)
            .is_some_and(|word| word == marker)
    })
}

#[must_use]
pub fn exempt_name(taxonomy: &Taxonomy, relative: &str) -> bool {
    let name = relative.rsplit(SEPARATOR).next().unwrap_or(relative);
    taxonomy.exemption(relative, ExemptScope::Name).is_some() || marker_in(taxonomy, name).is_some()
}
