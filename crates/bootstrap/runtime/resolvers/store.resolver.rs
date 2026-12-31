use std::path::{Path, PathBuf};

use crate::resolvers::path::Paths;
use crate::types::store::{Harness, HarnessState, OperationState, Store, Transactions};

impl Paths {
    #[must_use]
    pub fn store(&self, root: &Path) -> Option<Store> {
        let declared = self.declaration.transactions.as_ref()?;
        Some(Store {
            folder: root.join(&declared.folder),
            lock: root.join(&declared.lock),
            journal: root.join(&declared.journal),
        })
    }

    #[must_use]
    pub fn advisories(&self) -> Option<PathBuf> {
        let declared = self.declaration.advisories.as_ref();
        self.joined(declared.map(|advisories| &advisories.store))
    }

    #[must_use]
    pub fn fetched_advisories(&self) -> Option<PathBuf> {
        let declared = self.declaration.advisories.as_ref();
        self.joined(declared.map(|advisories| &advisories.fetch))
    }

    #[must_use]
    pub fn vendored(&self) -> Option<(&str, &str)> {
        let declared = self.declaration.vendored.as_ref()?;
        Some((declared.config.as_str(), declared.folder.as_str()))
    }

    #[must_use]
    pub fn repository(&self) -> Option<PathBuf> {
        self.joined(self.declaration.repository.as_ref())
    }

    #[must_use]
    pub fn occurrences(&self) -> Option<PathBuf> {
        self.joined(self.declaration.occurrences.as_ref())
    }

    #[must_use]
    pub fn scratch(&self) -> Option<PathBuf> {
        self.joined(self.declaration.scratch.as_ref())
    }

    #[must_use]
    pub fn devices(&self) -> Option<PathBuf> {
        self.joined(self.declaration.devices.as_ref())
    }

    #[must_use]
    pub fn configs(&self) -> Option<&str> {
        self.declaration.configs.as_deref()
    }

    #[must_use]
    pub fn memory(&self, transcript: &Path) -> Option<(PathBuf, &str)> {
        let declared = self.declaration.memory.as_ref()?;
        let folder = transcript.parent()?.join(&declared.folder);
        Some((folder, declared.index.as_str()))
    }

    #[must_use]
    pub fn stores(&self) -> Vec<(&'static str, PathBuf)> {
        let declared = &self.declaration;
        let folder = |store: &Transactions| store.folder.clone();
        let mut named = vec![
            ("report", Some(declared.report.clone())),
            ("build", declared.build.clone()),
            ("lints", declared.lints.clone()),
            ("tests", declared.tests.clone()),
            ("transactions", declared.transactions.as_ref().map(folder)),
            ("occurrences", declared.occurrences.clone()),
            ("scratch", declared.scratch.clone()),
            ("temporary", declared.temporary.clone()),
            ("insight", declared.insight.clone()),
            (
                "advisories",
                declared.advisories.as_ref().map(|held| held.fetch.clone()),
            ),
            (
                "docket",
                declared.docket.as_ref().map(|held| held.store.clone()),
            ),
        ];
        if let Some(Harness {
            folder: _,
            plans,
            journal,
            seats,
            mail,
            repairs,
            holds,
            examinations,
            relaunches,
            disposals,
            operations,
            absence,
            grants,
            receipts,
            arrivals,
            changes,
            contributions,
            observations,
            verifications,
            restorations,
            attempts,
            histories,
            experiments,
            digests,
            stamps,
            verdicts,
            transactions,
        }) = &declared.harness
        {
            let operations = operations.as_ref();
            named.extend([
                ("plans", Some(plans.clone())),
                ("journal", Some(journal.clone())),
                ("seats", Some(seats.clone())),
                ("mail", Some(mail.clone())),
                ("repairs", Some(repairs.clone())),
                ("holds", holds.clone()),
                ("examinations", examinations.clone()),
                ("relaunches", relaunches.clone()),
                ("disposals", disposals.clone()),
                ("flights", operations.map(|held| held.store.clone())),
                ("records", operations.map(|held| held.records.clone())),
                ("locks", operations.map(|held| held.locks.clone())),
                ("absence", absence.clone()),
                ("grants", grants.clone()),
                ("receipts", receipts.clone()),
                ("arrivals", arrivals.clone()),
                ("changes", changes.clone()),
                ("contributions", contributions.clone()),
                ("observations", observations.clone()),
                ("verifications", verifications.clone()),
                ("restorations", restorations.clone()),
                ("attempts", attempts.clone()),
                ("histories", histories.clone()),
                ("experiments", experiments.clone()),
                ("digests", digests.clone()),
                ("stamps", stamps.clone()),
                ("verdicts", verdicts.clone()),
                ("settlements", transactions.as_ref().map(folder)),
            ]);
        }
        named
            .into_iter()
            .filter_map(|(name, path)| Some((name, self.root().join(path?))))
            .collect()
    }

    #[must_use]
    pub fn harness(&self) -> Option<HarnessState> {
        let declared = self.declaration.harness.as_ref()?;
        Some(HarnessState {
            folder: self.root().join(&declared.folder),
            plans: self.root().join(&declared.plans),
            journal: self.root().join(&declared.journal),
            seats: self.root().join(&declared.seats),
            mail: self.root().join(&declared.mail),
            repairs: self.root().join(&declared.repairs),
            holds: self.joined(declared.holds.as_ref()),
            examinations: self.joined(declared.examinations.as_ref()),
            relaunches: self.joined(declared.relaunches.as_ref()),
            disposals: self.joined(declared.disposals.as_ref()),
            operations: declared
                .operations
                .as_ref()
                .map(|operations| OperationState {
                    store: self.root().join(&operations.store),
                    records: self.root().join(&operations.records),
                    locks: self.root().join(&operations.locks),
                }),
            absence: self.joined(declared.absence.as_ref()),
            grants: self.joined(declared.grants.as_ref()),
            receipts: self.joined(declared.receipts.as_ref()),
            arrivals: self.joined(declared.arrivals.as_ref()),
            changes: self.joined(declared.changes.as_ref()),
            contributions: self.joined(declared.contributions.as_ref()),
            observations: self.joined(declared.observations.as_ref()),
            verifications: self.joined(declared.verifications.as_ref()),
            restorations: self.joined(declared.restorations.as_ref()),
            attempts: self.joined(declared.attempts.as_ref()),
            histories: self.joined(declared.histories.as_ref()),
            experiments: self.joined(declared.experiments.as_ref()),
            digests: self.joined(declared.digests.as_ref()),
            stamps: self.joined(declared.stamps.as_ref()),
            verdicts: self.joined(declared.verdicts.as_ref()),
            store: declared.transactions.as_ref().map(|store| Store {
                folder: self.root().join(&store.folder),
                lock: self.root().join(&store.lock),
                journal: self.root().join(&store.journal),
            }),
        })
    }
}
