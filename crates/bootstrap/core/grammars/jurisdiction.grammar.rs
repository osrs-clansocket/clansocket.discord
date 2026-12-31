use crate::grammars::name_marker::exempt_name;
use crate::grammars::placement::{Placed, place};
use crate::grammars::word::{Under, repeats};
use crate::types::concern::Root;
use crate::types::fault::TaxonomyFault;
use crate::types::grammar::RootForm;
use crate::types::name::Names;
use crate::types::taxonomy::Taxonomy;

const SEPARATOR: char = '/';
const DOT: char = '.';
const WILDCARD: char = '*';
const PARENT: &str = "..";
const SPLITTERS: &str = "splitters";
const DIALECTS: &str = "dialects";
const MARKER_FOLDERS: &str = "marker_folders";
const TEST_MARKERS: &str = "test_markers";
const FIXTURE_MARKERS: &str = "fixture_markers";
const TEST_MIRRORS: &str = "test_mirrors";
const GENERATION: &str = "generation";
const IMPORTS: &str = "imports";
const EXTENDS: &str = "extends";

fn root_shaped(taxonomy: &Taxonomy, root: &Root, under: Under<'_>) -> bool {
    let case = taxonomy.grammar.case();
    match taxonomy.grammar.root_form {
        RootForm::Dotted => root
            .folder
            .split_once(DOT)
            .is_some_and(|(project, subject)| {
                under.holds_word(project, case) && under.holds_word(subject, case)
            }),
        RootForm::Path => {
            !root.folder.starts_with(SEPARATOR)
                && root
                    .folder
                    .split(SEPARATOR)
                    .all(|part| !part.is_empty() && part != PARENT)
        }
    }
}

pub fn root_faults(taxonomy: &Taxonomy, under: Under<'_>) -> Vec<TaxonomyFault> {
    let mut found = Vec::new();
    for root in &taxonomy.roots {
        if !root_shaped(taxonomy, root, under) {
            found.push(TaxonomyFault::RootShape(root.folder.clone()));
        }
        if root.containers.is_empty() {
            found.push(TaxonomyFault::RootEmpty(root.folder.clone()));
        }
        if let Some(resolved) = &root.resolved {
            let tail = format!("{SEPARATOR}{}", resolved.path);
            let parts_hold = resolved
                .path
                .split(SEPARATOR)
                .all(|part| !part.is_empty() && part != PARENT);
            if !parts_hold || !root.folder.ends_with(&tail) {
                found.push(TaxonomyFault::RootResolved(root.folder.clone()));
            }
        }
        found.extend(
            repeats(root.containers.iter().map(String::as_str))
                .into_iter()
                .map(TaxonomyFault::Repeated),
        );
        for container in &root.containers {
            if taxonomy.container(container).is_none() {
                found.push(TaxonomyFault::RootContainer(container.clone()));
            }
        }
    }
    for pattern in &taxonomy.ignored {
        let literal: String = pattern
            .chars()
            .filter(|letter| *letter != WILDCARD)
            .collect();
        if literal.is_empty() {
            found.push(TaxonomyFault::IgnoreWildcard(pattern.clone()));
        } else if pattern.starts_with(WILDCARD)
            && literal.starts_with(DOT)
            && !literal.contains(SEPARATOR)
        {
            found.push(TaxonomyFault::IgnoreExtension(pattern.clone()));
        }
    }
    for exempt in &taxonomy.exempt {
        if exempt.resolver.trim().is_empty() {
            found.push(TaxonomyFault::ExemptWithoutResolver(exempt.value.clone()));
        }
        if under.version.bounded_jurisdiction() && exempt.unmatchable() {
            found.push(TaxonomyFault::SuffixPath(exempt.value.clone()));
        }
    }
    found
}

#[must_use]
pub fn covered(taxonomy: &Taxonomy, relative: &str) -> bool {
    match place(taxonomy, relative) {
        Ok(Placed::Outside) => {
            !relative.contains(SEPARATOR)
                && (taxonomy.root_fixed.iter().any(|fixed| fixed == relative)
                    || exempt_name(taxonomy, relative))
        }
        _ => true,
    }
}

#[must_use]
pub fn since_faults(taxonomy: &Taxonomy) -> Vec<TaxonomyFault> {
    let grammar = &taxonomy.grammar;
    [
        (SPLITTERS, grammar.splitters.is_empty()),
        (DIALECTS, grammar.dialects.is_empty()),
        (MARKER_FOLDERS, taxonomy.marker_folders.is_empty()),
        (TEST_MARKERS, taxonomy.test_markers.is_empty()),
        (FIXTURE_MARKERS, taxonomy.fixture_markers.is_empty()),
        (TEST_MIRRORS, taxonomy.test_mirrors.is_empty()),
        (GENERATION, taxonomy.generation.is_empty()),
        (IMPORTS, taxonomy.imports.is_empty()),
        (EXTENDS, taxonomy.extends.is_none()),
    ]
    .into_iter()
    .filter(|(_, empty)| !empty)
    .map(|(field, _)| TaxonomyFault::SinceVersion(field.to_string()))
    .collect()
}

#[must_use]
pub fn jurisdiction_faults(taxonomy: &Taxonomy, names: Option<&Names>) -> Vec<TaxonomyFault> {
    let mut found = Vec::new();
    for bound in &taxonomy.marker_folders {
        if taxonomy
            .concerns
            .iter()
            .any(|concern| concern.folder == bound.folder)
        {
            found.push(TaxonomyFault::MarkerFolderIsConcern(bound.folder.clone()));
        }
    }
    let used = taxonomy
        .marker_folders
        .iter()
        .map(|bound| &bound.marker)
        .chain(&taxonomy.test_markers)
        .chain(&taxonomy.fixture_markers);
    for marker in used {
        if !taxonomy.markers.contains(marker) {
            found.push(TaxonomyFault::MarkerUndeclared(marker.clone()));
        }
    }
    for mirror in &taxonomy.test_mirrors {
        if taxonomy.roots.iter().any(|root| root.folder == mirror.root) {
            found.push(TaxonomyFault::MirrorIsRoot(mirror.root.clone()));
        }
        if !taxonomy
            .roots
            .iter()
            .any(|root| root.folder == mirror.mirrors)
        {
            found.push(TaxonomyFault::MirrorUnknown(mirror.mirrors.clone()));
        }
    }
    let Some(names) = names else {
        return found;
    };
    for folder in &taxonomy.generation {
        if !names.is_generation(folder) {
            found.push(TaxonomyFault::GenerationShape(folder.clone()));
        }
    }
    for exempt in &taxonomy.exempt {
        if !names.has_class(&exempt.resolver) {
            found.push(TaxonomyFault::ResolverClass(exempt.value.clone()));
        }
    }
    for root in &taxonomy.roots {
        if let Some(resolved) = &root.resolved
            && !names.has_class(&resolved.resolver)
        {
            found.push(TaxonomyFault::ResolvedClass(root.folder.clone()));
        }
    }
    found
}
