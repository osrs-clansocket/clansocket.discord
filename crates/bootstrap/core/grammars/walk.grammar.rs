use crate::types::concern::{Concern, Container, Root};
use crate::types::grammar::Role;
use crate::types::taxonomy::Taxonomy;

#[derive(Debug, Clone, Copy)]
pub enum Region<'t> {
    Top(&'t [String]),
    Member(&'t [String]),
    Root(&'t Root),
}

impl<'t> Region<'t> {
    #[must_use]
    pub fn depths(self, taxonomy: &'t Taxonomy) -> &'t [Vec<Role>] {
        match self {
            Self::Top(_) | Self::Member(_) => &taxonomy.grammar.top,
            Self::Root(_) => &taxonomy.grammar.folders,
        }
    }

    #[must_use]
    pub fn container(self, taxonomy: &'t Taxonomy, name: &str) -> Option<&'t Container> {
        taxonomy.container(name).filter(|_| match self {
            Self::Top(_) | Self::Member(_) => true,
            Self::Root(root) => root.holds(name),
        })
    }

    fn unbound_anywhere(self, taxonomy: &'t Taxonomy) -> bool {
        matches!(self, Self::Member(_))
            || !self
                .depths(taxonomy)
                .first()
                .is_some_and(|roles| roles.contains(&Role::Concern))
    }
}

#[derive(Debug, Clone, Copy)]
pub enum Terminal<'t> {
    Fixed,
    Concern(&'t Concern),
    Marker(&'t str),
}

pub struct Walk<'t, 'p> {
    pub taxonomy: &'t Taxonomy,
    pub region: Region<'t>,
    pub folders: &'p [&'p str],
    pub file: &'p str,
}

impl<'t> Walk<'t, '_> {
    fn concern_at(&self, container: Option<&'t Container>, name: &str) -> Option<&'t Concern> {
        let bound = container.map(|held| held.folder.as_str());
        self.taxonomy.concern_in(bound, name).or_else(|| {
            (bound.is_some() && self.region.unbound_anywhere(self.taxonomy))
                .then(|| self.taxonomy.concern_in(None, name))
                .flatten()
        })
    }

    fn container_end(&self, held: &'t Container) -> Option<Terminal<'t>> {
        if held.fixed.iter().any(|fixed| fixed == self.file) {
            return Some(Terminal::Fixed);
        }
        held.bucket
            .as_deref()
            .and_then(|tag| self.taxonomy.concern_tagged(tag))
            .map(Terminal::Concern)
    }

    #[must_use]
    pub fn resolve(
        &self,
        index: usize,
        after: Option<Role>,
        container: Option<&'t Container>,
    ) -> Option<Terminal<'t>> {
        let name = self.folders.get(index)?;
        let last = index + 1 == self.folders.len();
        let roles = self.region.depths(self.taxonomy).get(index)?;
        for role in roles
            .iter()
            .copied()
            .filter(|role| after.is_none_or(|prior| *role > prior))
        {
            let found = match role {
                Role::Container => match self.region.container(self.taxonomy, name) {
                    Some(held) if last => self.container_end(held),
                    Some(held) if held.bucket.is_none() => {
                        self.resolve(index + 1, Some(role), Some(held))
                    }
                    _ => None,
                },
                Role::Subject if !last && self.taxonomy.is_subject(name) => {
                    self.resolve(index + 1, Some(role), container)
                }
                Role::Concern if last => self
                    .concern_at(container, name)
                    .map(Terminal::Concern)
                    .or_else(|| self.taxonomy.marker_of_folder(name).map(Terminal::Marker)),
                Role::Subject | Role::Concern => None,
            };
            if found.is_some() {
                return found;
            }
        }
        None
    }
}
