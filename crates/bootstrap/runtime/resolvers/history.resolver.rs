use crate::resolvers::path::Paths;

impl Paths {
    #[must_use]
    pub fn changelogs(&self) -> Option<&str> {
        self.declaration.changelogs.as_deref()
    }

    #[must_use]
    pub fn archive(&self) -> Option<&str> {
        self.declaration.archive.as_deref()
    }

    #[must_use]
    pub fn temporary(&self) -> Option<&str> {
        self.declaration.temporary.as_deref()
    }

    #[must_use]
    pub fn insight(&self) -> Option<&str> {
        self.declaration.insight.as_deref()
    }

    #[must_use]
    pub fn figures(&self) -> Option<&str> {
        self.declaration.figures.as_deref()
    }

    #[must_use]
    pub fn plans(&self) -> Option<&str> {
        self.declaration.plans.as_deref()
    }

    #[must_use]
    pub fn docket(&self) -> Option<(&str, &str)> {
        self.declaration
            .docket
            .as_ref()
            .map(|docket| (docket.store.as_str(), docket.anchor.as_str()))
    }

    #[must_use]
    pub fn owned_records(&self) -> Vec<&str> {
        let (store, anchor) = self.docket().unzip();
        [
            self.declaration.upgrades.as_deref(),
            self.declaration.freshness.as_deref(),
            store,
            anchor,
        ]
        .into_iter()
        .flatten()
        .collect()
    }

    #[must_use]
    pub fn is_observation(&self, relative: &str) -> bool {
        let (store, anchor) = self.docket().unzip();
        let authored = self.citing().iter().any(|cited| cited == relative);
        [store, anchor, self.declaration.upgrades.as_deref()].contains(&Some(relative))
            || !authored
                && [self.changelogs(), self.archive()]
                    .into_iter()
                    .flatten()
                    .any(|home| Self::is_within(home, relative))
    }
}
