use serde::Deserialize;

use crate::types::concern::{
    Concern, Container, Ecosystems, EffectSign, Import, MarkerFolder, Mirror, ReferenceSign,
    Registry, Root, SubjectFolder,
};
use crate::types::exempt::{Exempt, ExemptScope, matches_pattern};
use crate::types::grammar::{Grammar, SubjectSlot, VariantSlot};
use crate::types::name::Names;
use crate::types::version::{FIRST_VERSION, Version};

const SEPARATOR: char = '/';

const fn default_version() -> u32 {
    FIRST_VERSION
}

#[derive(Debug, Clone, Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct Taxonomy {
    #[serde(default = "default_version")]
    pub version: u32,
    #[serde(default)]
    pub extends: Option<String>,
    #[serde(default)]
    pub grammar: Grammar,
    pub concerns: Vec<Concern>,
    pub subjects: Vec<String>,
    pub variants: Vec<String>,
    #[serde(default)]
    pub extensions: Option<Vec<String>>,
    pub root_fixed: Vec<String>,
    #[serde(default)]
    pub containers: Vec<Container>,
    #[serde(default)]
    pub ignored: Vec<String>,
    #[serde(default)]
    pub members: Vec<String>,
    #[serde(default)]
    pub member_fixed: Vec<String>,
    #[serde(default)]
    pub layers: Vec<String>,
    #[serde(default)]
    pub dual_role: Vec<String>,
    #[serde(default)]
    pub roots: Vec<Root>,
    #[serde(default)]
    pub exempt: Vec<Exempt>,
    #[serde(default)]
    pub markers: Vec<String>,
    #[serde(default)]
    pub marker_folders: Vec<MarkerFolder>,
    #[serde(default)]
    pub test_markers: Vec<String>,
    #[serde(default)]
    pub fixture_markers: Vec<String>,
    #[serde(default)]
    pub test_mirrors: Vec<Mirror>,
    #[serde(default)]
    pub generation: Vec<String>,
    #[serde(default)]
    pub imports: Vec<Import>,
    #[serde(default)]
    pub subject_folders: Vec<SubjectFolder>,
    #[serde(default)]
    pub effects: Vec<EffectSign>,
    #[serde(default)]
    pub references: Vec<ReferenceSign>,
    #[serde(default)]
    pub ecosystems: Ecosystems,
    #[serde(skip)]
    pub composed: Vec<String>,
    #[serde(skip)]
    pub imported: Vec<(String, Taxonomy)>,
    #[serde(skip)]
    pub scope: Vec<String>,
    #[serde(skip)]
    pub extended: Vec<Taxonomy>,
    #[serde(skip)]
    pub names: Option<Names>,
}

#[must_use]
pub fn below<'p>(folder: &str, components: &[&'p str]) -> Option<Vec<&'p str>> {
    let depth = folder.split(SEPARATOR).count();
    let held = components.len() > depth
        && folder
            .split(SEPARATOR)
            .zip(components)
            .all(|(part, component)| part == *component);
    held.then(|| components[depth..].to_vec())
}

impl Taxonomy {
    #[must_use]
    pub const fn version_of(&self) -> Option<Version> {
        Version::of(self.version)
    }

    #[must_use]
    pub fn concern_in(&self, container: Option<&str>, folder: &str) -> Option<&Concern> {
        self.concerns
            .iter()
            .find(|concern| concern.folder == folder && concern.container.as_deref() == container)
    }

    #[must_use]
    pub fn concern_tagged(&self, tag: &str) -> Option<&Concern> {
        self.concerns.iter().find(|concern| concern.tag == tag)
    }

    #[must_use]
    pub fn container(&self, folder: &str) -> Option<&Container> {
        self.containers
            .iter()
            .find(|container| container.folder == folder)
    }

    #[must_use]
    pub fn is_ignored(&self, name: &str) -> bool {
        self.ignored
            .iter()
            .any(|pattern| matches_pattern(pattern, name))
    }

    #[must_use]
    pub fn has_extension(&self, extension: &str) -> bool {
        self.extensions
            .as_ref()
            .is_none_or(|known| known.iter().any(|declared| declared == extension))
    }

    #[must_use]
    pub fn declares_extension(&self, extension: &str) -> bool {
        self.extensions
            .as_ref()
            .is_some_and(|known| known.iter().any(|declared| declared == extension))
    }

    #[must_use]
    pub fn is_member(&self, folder: &str) -> bool {
        self.member_folders().any(|member| member == folder)
    }

    pub fn member_folders(&self) -> impl Iterator<Item = &str> {
        self.members
            .iter()
            .chain(&self.composed)
            .map(String::as_str)
    }

    fn reach(&self, relative: &str) -> Option<usize> {
        self.scope
            .iter()
            .filter(|folder| {
                relative
                    .strip_prefix(folder.as_str())
                    .is_some_and(|rest| rest.starts_with(SEPARATOR))
            })
            .map(String::len)
            .max()
    }

    #[must_use]
    pub fn over(&self, relative: &str) -> &Self {
        self.extended
            .iter()
            .filter_map(|view| view.reach(relative).map(|depth| (depth, view)))
            .max_by_key(|(depth, _)| *depth)
            .map_or(self, |(_, view)| view)
    }

    #[must_use]
    pub fn views(&self) -> Vec<&Self> {
        if self.extended.is_empty() {
            vec![self]
        } else {
            self.extended.iter().collect()
        }
    }

    #[must_use]
    pub fn root_named(&self, folder: &str) -> Option<&Root> {
        self.roots.iter().find(|root| root.folder == folder)
    }

    #[must_use]
    pub fn registry_of<'a>(
        &'a self,
        root: Option<&'a Root>,
        concern: &'a Concern,
    ) -> Option<&'a Registry> {
        root.and_then(|root| root.registries.get(&concern.tag))
            .or(concern.registry.as_ref())
    }

    #[must_use]
    pub fn root_of<'p>(&self, components: &[&'p str]) -> Option<(&Root, Vec<&'p str>)> {
        self.roots
            .iter()
            .filter_map(|root| {
                let depth = root.folder.split(SEPARATOR).count();
                below(&root.folder, components).map(|rest| (root, depth, rest))
            })
            .max_by_key(|(_, depth, _)| *depth)
            .map(|(root, _, rest)| (root, rest))
    }

    #[must_use]
    pub fn exemption(&self, relative: &str, scope: ExemptScope) -> Option<&Exempt> {
        self.exempt
            .iter()
            .find(|exempt| exempt.scope == scope && exempt.covers(relative))
    }

    #[must_use]
    pub fn is_subject(&self, word: &str) -> bool {
        self.subjects.iter().any(|subject| subject == word)
            || (self.grammar.subject == SubjectSlot::Positional
                && self.concerns.iter().any(|concern| concern.tags(word)))
    }

    #[must_use]
    pub fn is_variant(&self, word: &str) -> bool {
        self.variants.iter().any(|variant| variant == word)
            || (self.grammar.variant == VariantSlot::VariantsOrSubjects
                && self.subjects.iter().any(|subject| subject == word))
    }
}
