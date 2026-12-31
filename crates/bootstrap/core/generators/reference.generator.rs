use std::collections::{BTreeMap, BTreeSet};

pub type Tried = Vec<String>;

#[derive(Debug, Default, Clone, PartialEq, Eq)]
struct Holder {
    keys: BTreeSet<String>,
    names: BTreeSet<Tried>,
}

#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct References {
    holders: BTreeMap<String, Holder>,
    keyed: BTreeMap<String, BTreeSet<String>>,
}

impl References {
    pub fn remove(&mut self, holder: &str) {
        let Some(gone) = self.holders.remove(holder) else {
            return;
        };
        for key in &gone.keys {
            if let Some(held) = self.keyed.get_mut(key) {
                held.remove(holder);
                if held.is_empty() {
                    self.keyed.remove(key);
                }
            }
        }
    }

    pub fn insert(
        &mut self,
        holder: &str,
        keys: impl IntoIterator<Item = String>,
        names: impl IntoIterator<Item = Tried>,
    ) {
        self.remove(holder);
        let held = Holder {
            keys: keys.into_iter().collect(),
            names: names.into_iter().collect(),
        };
        for key in &held.keys {
            let holders = self.keyed.entry(key.clone()).or_default();
            holders.insert(holder.to_string());
        }
        self.holders.insert(holder.to_string(), held);
    }

    fn resolved(&self, name: &Tried) -> impl Iterator<Item = &str> {
        let held = name.iter().find_map(|key| self.keyed.get(key));
        held.into_iter().flatten().map(String::as_str)
    }

    fn names(&self, holder: &str) -> impl Iterator<Item = &Tried> {
        let held = self.holders.get(holder);
        held.into_iter().flat_map(|held| &held.names)
    }

    #[must_use]
    pub fn targets(&self, holder: &str) -> BTreeSet<&str> {
        self.names(holder)
            .flat_map(|name| self.resolved(name))
            .filter(|target| *target != holder)
            .collect()
    }

    #[must_use]
    pub fn unresolved(&self, holder: &str) -> BTreeSet<&Tried> {
        self.names(holder)
            .filter(|name| self.resolved(name).next().is_none())
            .collect()
    }

    #[must_use]
    pub fn modules(&self, holder: &str) -> BTreeSet<&BTreeSet<String>> {
        self.names(holder)
            .filter_map(|name| name.iter().find_map(|key| self.keyed.get(key)))
            .filter(|files| files.iter().any(|file| file != holder))
            .collect()
    }

    #[must_use]
    pub fn reached<'a>(&'a self, starts: &[&'a str]) -> BTreeSet<&'a str> {
        walked(starts.iter().copied(), |next| self.targets(next))
    }
}

pub fn walked<T: Ord, E: IntoIterator<Item = T>>(
    starts: impl IntoIterator<Item = T>,
    edges: impl Fn(&T) -> E,
) -> BTreeSet<T> {
    let mut queue: Vec<T> = starts.into_iter().collect();
    let mut found = BTreeSet::new();
    while let Some(next) = queue.pop() {
        if !found.contains(&next) {
            queue.extend(edges(&next));
            found.insert(next);
        }
    }
    found
}
