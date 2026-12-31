use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use crate::grammars::taxonomy::{faults, imported, load};
use crate::readers::json::{self, ReadError};
use crate::resolvers::composition::{beside, keyed};
use crate::resolvers::declaration::NAME;
use crate::resolvers::path::{PathKey, Paths};
use crate::types::fault::TaxonomyFault;
use crate::types::taxonomy::Taxonomy;

pub const FOREIGN_BASE: &str = "a root's taxonomy extends a base the project's taxonomy does not";

fn canonical(path: &Path) -> Result<PathBuf, ReadError> {
    fs::canonicalize(path).map_err(|error| ReadError::Io(path.to_path_buf(), error))
}

fn based(path: &Path, extends: Option<&String>) -> Result<Option<PathBuf>, ReadError> {
    extends
        .map(|base| canonical(&path.parent().unwrap_or_else(|| Path::new("")).join(base)))
        .transpose()
}

fn refused(path: &Path, found: Vec<String>) -> ReadError {
    ReadError::Refused(path.to_path_buf(), found)
}

fn extension(
    (root, path): (&Path, &Path),
    project: &Taxonomy,
    base: Option<&PathBuf>,
) -> Result<Taxonomy, ReadError> {
    let parsed = |error| ReadError::Parse(path.to_path_buf(), error);
    let value: serde_json::Value = serde_json::from_str(&json::text(path)?).map_err(parsed)?;
    let mut own: Taxonomy = serde_json::from_value(value.clone()).map_err(parsed)?;
    keyed(&value, true).map_err(|found| refused(path, found))?;
    if based(path, own.extends.as_ref())?.as_ref() != base {
        return Err(refused(path, vec![FOREIGN_BASE.to_string()]));
    }
    if own.version != project.version {
        let fault = TaxonomyFault::BaseVersion(project.version.to_string());
        return Err(refused(path, vec![fault.to_string()]));
    }
    own.names = Some(NAME.shipped()?);
    let mut visited = vec![canonical(path)?];
    own.imported = imported(path, &own, &mut visited)?;
    let origin = path.strip_prefix(root).unwrap_or(path).to_string_lossy();
    for row in &mut own.exempt {
        row.origin = Some(origin.to_string());
    }
    Ok(own)
}

fn followed(path: &Path, found: &mut BTreeSet<PathBuf>) -> Result<(), ReadError> {
    let path = canonical(path)?;
    if !found.insert(path.clone()) {
        return Ok(());
    }
    let parsed = |error| ReadError::Parse(path.clone(), error);
    let value: serde_json::Value = serde_json::from_str(&json::text(&path)?).map_err(parsed)?;
    let imports = value["imports"].as_array().into_iter().flatten();
    let named = imports.map(|import| &import["declaration"]);
    let folder = path.parent().unwrap_or_else(|| Path::new(""));
    for target in named.chain([&value["extends"]]) {
        if let Some(target) = target.as_str() {
            followed(&folder.join(target), found)?;
        }
    }
    Ok(())
}

pub(crate) fn sources(paths: &Paths) -> Result<BTreeSet<PathBuf>, ReadError> {
    let mut found = BTreeSet::new();
    followed(&paths.resolve(PathKey::Taxonomy), &mut found)?;
    for root in paths.taxonomies() {
        followed(&root, &mut found)?;
    }
    Ok(found)
}

pub fn project(paths: &Paths) -> Result<Taxonomy, ReadError> {
    let path = paths.resolve(PathKey::Taxonomy);
    let project = load(&path)?;
    let base = based(&path, project.extends.as_ref())?;
    let mut taxonomy = project.clone();
    for root in paths.taxonomies() {
        let own = extension((paths.root(), &root), &project, base.as_ref())?;
        taxonomy = beside(taxonomy, &project, own);
        let found = taxonomy.extended.last().map_or_default(faults);
        if !found.is_empty() {
            return Err(refused(
                &root,
                found.iter().map(ToString::to_string).collect(),
            ));
        }
    }
    Ok(taxonomy)
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;
    use std::fs;

    use super::{based, canonical, followed, load, sources};
    use crate::resolvers::path::{PathKey, Paths};
    use crate::tests::outcome::done;
    use crate::{Scratch, workspace};

    #[test]
    fn a_declaration_brings_each_file_it_extends_or_imports_and_a_circle_ends() {
        let scratch = done(Scratch::made("taxonomy-sources"));
        let place = |name: &str| scratch.root().join(name);
        done(fs::create_dir_all(place("base")));
        let planted = [
            ("own", r#"{"extends": "base/middle"}"#),
            (
                "base/middle",
                r#"{"extends": "last", "imports": [{"declaration": "../beside"}]}"#,
            ),
            ("base/last", r#"{"extends": "../own"}"#),
            ("beside", "{}"),
            ("apart", "{}"),
        ];
        for (name, text) in planted {
            done(fs::write(place(name), text));
        }
        let mut found = BTreeSet::new();
        done(followed(&place("own"), &mut found));
        let wanted = ["own", "base/middle", "base/last", "beside"];
        assert_eq!(
            found,
            wanted.map(|name| done(canonical(&place(name)))).into()
        );
        done(fs::remove_file(place("beside")));
        assert!(followed(&place("own"), &mut BTreeSet::new()).is_err());
    }

    #[test]
    fn the_base_of_this_project_is_among_its_sources() {
        let paths = done(Paths::load(workspace()));
        let project = paths.resolve(PathKey::Taxonomy);
        let extends = done(load(&project)).extends;
        let base = done(based(&project, extends.as_ref()));
        assert!(base.is_some_and(|base| done(sources(&paths)).contains(&base)));
    }
}
