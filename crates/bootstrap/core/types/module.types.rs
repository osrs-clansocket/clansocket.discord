use crate::types::concern::ConcernRole;

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Discovered {
    pub folder: String,
    pub module: String,
    pub role: ConcernRole,
    pub tag: String,
    pub subject: String,
    pub id: String,
    pub constant: String,
    pub variant_name: String,
    pub relative: String,
    pub referenced: bool,
    pub tested: bool,
    pub binary: bool,
    pub keys: Vec<String>,
}
