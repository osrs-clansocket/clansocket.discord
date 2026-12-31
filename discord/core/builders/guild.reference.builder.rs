use crate::builders::guild::Making;
use crate::converters::identity::is_digits;
use crate::types::guild::{CATEGORIES, CHANNELS, ROLES};

impl Making<'_> {
    pub(crate) fn reference(&self, table: &str, name: &str) -> Option<String> {
        self.refs.get(table)?.get(name).cloned()
    }

    pub(crate) fn role(&self, name: &str) -> Option<String> {
        let id = self.reference(ROLES, name);
        let id = id.or_else(|| is_digits(name).then(|| name.to_string()))?;
        let is_here = self.made.contains_key(&id) || self.live.find(ROLES, &id).is_some();
        is_here.then_some(id)
    }

    pub(crate) fn standing(&self, name: &str) -> Option<String> {
        let id = self.reference(CHANNELS, name);
        let id = id.or_else(|| self.reference(CATEGORIES, name));
        let id = id.or_else(|| is_digits(name).then(|| name.to_string()))?;
        let id = self.follows.get(&id).cloned().unwrap_or(id);
        let tables = [CHANNELS, CATEGORIES].iter();
        let mut held = tables.filter_map(|table| self.live.find(table, &id));
        (self.made.contains_key(&id) || held.next().is_some()).then_some(id)
    }
}
