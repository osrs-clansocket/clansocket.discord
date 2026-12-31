use std::collections::BTreeMap;

use crate::types::concern::{ReferenceForm, Surface};
use crate::types::taxonomy::Taxonomy;

fn once<'a>(words: impl Iterator<Item = &'a String>) -> Vec<&'a str> {
    let mut seen: Vec<&str> = Vec::new();
    for word in words {
        if !seen.contains(&word.as_str()) {
            seen.push(word);
        }
    }
    seen
}

impl Taxonomy {
    #[must_use]
    pub fn policy_files(&self) -> Vec<&str> {
        once(self.ecosystems.tools.iter().flat_map(|tool| &tool.files))
    }

    #[must_use]
    pub fn policy_keys(&self, manifest: &str) -> Vec<&str> {
        once(
            self.ecosystems
                .tools
                .iter()
                .filter(|tool| tool.manifests.iter().any(|named| named == manifest))
                .flat_map(|tool| &tool.keys),
        )
    }

    fn is_relative(&self, language: &str) -> bool {
        let signs = self.references.iter();
        let relative: Vec<&String> = signs
            .filter(|sign| sign.form == ReferenceForm::Relative)
            .flat_map(|sign| &sign.extensions)
            .collect();
        let languages = self.ecosystems.languages.iter();
        languages
            .filter(|sign| sign.identity == language)
            .flat_map(|sign| &sign.extensions)
            .any(|held| relative.contains(&held))
    }

    #[must_use]
    pub fn alias_manifests(&self) -> Vec<&str> {
        let tools = self.ecosystems.tools.iter();
        let typed = tools.filter(|tool| {
            tool.surfaces.contains(&Surface::Types)
                && tool.languages.iter().any(|held| self.is_relative(held))
        });
        once(typed.flat_map(|tool| &tool.manifests))
    }

    #[must_use]
    pub fn lockfiles(&self) -> Vec<&str> {
        once(
            self.ecosystems
                .managers
                .iter()
                .flat_map(|manager| &manager.lockfiles),
        )
    }

    #[must_use]
    pub fn workspaces(&self) -> Vec<(&str, Vec<&str>)> {
        let mut found: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
        for manager in &self.ecosystems.managers {
            let Some(workspace) = &manager.workspace else {
                continue;
            };
            let held = found.entry(workspace.as_str()).or_default();
            for lockfile in &manager.lockfiles {
                if !held.contains(&lockfile.as_str()) {
                    held.push(lockfile);
                }
            }
        }
        found.into_iter().collect()
    }

    #[must_use]
    pub fn exclusion_openers(&self) -> Vec<&str> {
        once(
            self.ecosystems
                .tools
                .iter()
                .flat_map(|tool| &tool.exclusions),
        )
    }
}
