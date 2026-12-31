use crate::types::path::Declaration;
use crate::types::path::ProjectKind;

#[must_use]
pub fn kinds_of(declaration: &Declaration) -> Option<Vec<ProjectKind>> {
    let cargo = match (declaration.cargo.is_some(), declaration.lockfile.is_some()) {
        (true, true) => Some(ProjectKind::Cargo),
        (false, false) => None,
        _ => return None,
    };
    let (meson, autotools) = (declaration.meson.is_some(), declaration.autotools.is_some());
    let native = match (meson, autotools) {
        (true, false) => Some(ProjectKind::Meson),
        (false, true) => Some(ProjectKind::Autotools),
        (false, false) => None,
        (true, true) => return None,
    };
    if cargo.is_some() && native == Some(ProjectKind::Autotools) {
        return None;
    }
    let kinds: Vec<ProjectKind> = native.into_iter().chain(cargo).collect();
    (!kinds.is_empty()).then_some(kinds)
}
