use std::path::PathBuf;

use serde::Deserialize;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Transactions {
    pub folder: String,
    pub lock: String,
    pub journal: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Store {
    pub folder: PathBuf,
    pub lock: PathBuf,
    pub journal: PathBuf,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Harness {
    pub folder: String,
    pub plans: String,
    pub journal: String,
    pub seats: String,
    pub mail: String,
    pub repairs: String,
    pub holds: Option<String>,
    pub examinations: Option<String>,
    pub relaunches: Option<String>,
    pub disposals: Option<String>,
    pub operations: Option<Operations>,
    pub absence: Option<String>,
    pub grants: Option<String>,
    pub receipts: Option<String>,
    pub arrivals: Option<String>,
    pub changes: Option<String>,
    pub contributions: Option<String>,
    pub observations: Option<String>,
    pub verifications: Option<String>,
    pub restorations: Option<String>,
    pub attempts: Option<String>,
    pub histories: Option<String>,
    pub experiments: Option<String>,
    pub digests: Option<String>,
    pub stamps: Option<String>,
    pub verdicts: Option<String>,
    pub transactions: Option<Transactions>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Operations {
    pub store: String,
    pub records: String,
    pub locks: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OperationState {
    pub store: PathBuf,
    pub records: PathBuf,
    pub locks: PathBuf,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HarnessState {
    pub folder: PathBuf,
    pub plans: PathBuf,
    pub journal: PathBuf,
    pub seats: PathBuf,
    pub mail: PathBuf,
    pub repairs: PathBuf,
    pub holds: Option<PathBuf>,
    pub examinations: Option<PathBuf>,
    pub relaunches: Option<PathBuf>,
    pub disposals: Option<PathBuf>,
    pub operations: Option<OperationState>,
    pub absence: Option<PathBuf>,
    pub grants: Option<PathBuf>,
    pub receipts: Option<PathBuf>,
    pub arrivals: Option<PathBuf>,
    pub changes: Option<PathBuf>,
    pub contributions: Option<PathBuf>,
    pub observations: Option<PathBuf>,
    pub verifications: Option<PathBuf>,
    pub restorations: Option<PathBuf>,
    pub attempts: Option<PathBuf>,
    pub histories: Option<PathBuf>,
    pub experiments: Option<PathBuf>,
    pub digests: Option<PathBuf>,
    pub stamps: Option<PathBuf>,
    pub verdicts: Option<PathBuf>,
    pub store: Option<Store>,
}
