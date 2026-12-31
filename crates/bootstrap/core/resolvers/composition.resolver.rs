use crate::types::fault::TaxonomyFault;
use crate::types::taxonomy::Taxonomy;

const BASE_KEYS: [&str; 7] = [
    "grammar",
    "layers",
    "containers",
    "ignored",
    "effects",
    "references",
    "ecosystems",
];
const REQUIRED_KEYS: [&str; 2] = ["containers", "ignored"];

fn joined<T>(base: Vec<T>, own: Vec<T>) -> Vec<T> {
    base.into_iter().chain(own).collect()
}

#[must_use]
pub fn onto(base: Taxonomy, own: Taxonomy) -> Taxonomy {
    Taxonomy {
        version: own.version,
        extends: own.extends,
        grammar: base.grammar,
        concerns: joined(base.concerns, own.concerns),
        subjects: joined(base.subjects, own.subjects),
        variants: joined(base.variants, own.variants),
        extensions: match (base.extensions, own.extensions) {
            (Some(base), Some(own)) => Some(joined(base, own)),
            (base, None) => base,
            (None, own) => own,
        },
        root_fixed: joined(base.root_fixed, own.root_fixed),
        containers: base.containers,
        ignored: base.ignored,
        members: joined(base.members, own.members),
        member_fixed: joined(base.member_fixed, own.member_fixed),
        layers: base.layers,
        dual_role: joined(base.dual_role, own.dual_role),
        roots: joined(base.roots, own.roots),
        exempt: joined(base.exempt, own.exempt),
        markers: joined(base.markers, own.markers),
        marker_folders: joined(base.marker_folders, own.marker_folders),
        test_markers: joined(base.test_markers, own.test_markers),
        fixture_markers: joined(base.fixture_markers, own.fixture_markers),
        test_mirrors: joined(base.test_mirrors, own.test_mirrors),
        generation: joined(base.generation, own.generation),
        imports: joined(base.imports, own.imports),
        subject_folders: joined(base.subject_folders, own.subject_folders),
        effects: base.effects,
        references: base.references,
        ecosystems: base.ecosystems,
        composed: joined(base.composed, own.composed),
        imported: joined(base.imported, own.imported),
        scope: joined(base.scope, own.scope),
        extended: joined(base.extended, own.extended),
        names: own.names,
    }
}

fn distinct<T, K: PartialEq>(items: &mut Vec<T>, key: impl Fn(&T) -> K) {
    let mut seen: Vec<K> = Vec::new();
    items.retain(|item| {
        let key = key(item);
        let first = !seen.contains(&key);
        if first {
            seen.push(key);
        }
        first
    });
}

fn scoped(own: &Taxonomy) -> Vec<String> {
    own.roots
        .iter()
        .map(|root| root.folder.clone())
        .chain(own.test_mirrors.iter().map(|mirror| mirror.root.clone()))
        .collect()
}

#[must_use]
pub fn beside(whole: Taxonomy, project: &Taxonomy, own: Taxonomy) -> Taxonomy {
    let mut view = onto(project.clone(), own.clone());
    view.scope = scoped(&own);
    let mut whole = onto(whole, own);
    distinct(&mut whole.concerns, |concern| {
        (
            concern.tag.clone(),
            concern.folder.clone(),
            concern.container.clone(),
        )
    });
    for words in [
        &mut whole.subjects,
        &mut whole.variants,
        &mut whole.markers,
        &mut whole.dual_role,
    ] {
        distinct(words, String::clone);
    }
    if let Some(extensions) = &mut whole.extensions {
        distinct(extensions, String::clone);
    }
    whole.extended.push(view);
    whole
}

pub(crate) fn keyed(value: &serde_json::Value, extending: bool) -> Result<(), Vec<String>> {
    let refused: Vec<String> = if extending {
        BASE_KEYS
            .iter()
            .filter(|key| value.get(**key).is_some())
            .map(|key| TaxonomyFault::BaseKey((*key).to_string()).to_string())
            .collect()
    } else {
        REQUIRED_KEYS
            .iter()
            .filter(|key| value.get(**key).is_none())
            .map(|key| TaxonomyFault::MissingKey((*key).to_string()).to_string())
            .collect()
    };
    if refused.is_empty() {
        Ok(())
    } else {
        Err(refused)
    }
}
