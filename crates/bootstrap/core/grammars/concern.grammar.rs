use crate::types::concern::Form;
use crate::types::fault::TaxonomyFault;
use crate::types::taxonomy::Taxonomy;
use crate::types::version::Version;

const REGISTRY: &str = "registry";
const REGISTRIES: &str = "registries";

#[must_use]
pub fn registry_faults(taxonomy: &Taxonomy, version: Version) -> Vec<TaxonomyFault> {
    let mut found = Vec::new();
    if version.rooted_registries() {
        for concern in taxonomy
            .concerns
            .iter()
            .filter(|concern| concern.registry.is_some())
        {
            found.push(TaxonomyFault::RemovedVersion(format!(
                "{} {REGISTRY}",
                concern.tag
            )));
        }
        for root in &taxonomy.roots {
            for tag in root.registries.keys() {
                if taxonomy.concern_tagged(tag).is_none() {
                    found.push(TaxonomyFault::RegistryConcern(tag.clone()));
                }
            }
        }
    } else if taxonomy
        .roots
        .iter()
        .any(|root| !root.registries.is_empty())
    {
        found.push(TaxonomyFault::SinceVersion(REGISTRIES.to_string()));
    }
    found
}

#[must_use]
pub fn unrooted_faults(taxonomy: &Taxonomy) -> Vec<TaxonomyFault> {
    if !taxonomy.roots.is_empty() {
        return Vec::new();
    }
    taxonomy
        .concerns
        .iter()
        .filter(|concern| concern.registry.is_some())
        .map(|concern| TaxonomyFault::RegistryUnrooted(concern.tag.clone()))
        .collect()
}

#[must_use]
pub fn concern_faults(taxonomy: &Taxonomy) -> Vec<TaxonomyFault> {
    let mut found = Vec::new();
    for concern in &taxonomy.concerns {
        let named = concern.folder == concern.tag;
        let fits = match concern.form {
            None => true,
            Some(Form::Collection) => {
                named || concern.collection.as_deref() == Some(concern.folder.as_str())
            }
            Some(Form::Mass) => named,
            Some(Form::Unit) => !named,
        };
        if !fits {
            found.push(TaxonomyFault::FormMismatch(concern.tag.clone()));
        }
        match (&concern.layer, taxonomy.layers.is_empty()) {
            (Some(layer), _) if !taxonomy.layers.contains(layer) => {
                found.push(TaxonomyFault::UnknownLayer(concern.tag.clone()));
            }
            (None, false) => found.push(TaxonomyFault::MissingLayer(concern.tag.clone())),
            _ => {}
        }
    }
    for container in &taxonomy.containers {
        if let Some(tag) = &container.bucket {
            let holds = taxonomy
                .concern_tagged(tag)
                .is_some_and(|concern| concern.folder == container.folder);
            if !holds {
                found.push(TaxonomyFault::BucketNotConcern(container.folder.clone()));
            }
        }
    }
    for member in taxonomy.member_folders() {
        let clashes = taxonomy.container(member).is_some()
            || taxonomy
                .concerns
                .iter()
                .any(|concern| concern.folder == member);
        if clashes {
            found.push(TaxonomyFault::MemberIsFolder(member.to_string()));
        }
    }
    found
}
