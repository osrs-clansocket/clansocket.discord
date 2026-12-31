use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};

use crate::hashing::digest::{Digest, digest, hex};
use crate::readers::cargo_lock::{locked, reached};
use crate::resolvers::path::Paths;
use crate::resolvers::taxonomy;
use crate::types::concern::ConcernRole;
use crate::types::taxonomy::Taxonomy;

const COMPILED: [&str; 2] = ["rs", "toml"];
const BETWEEN: char = ' ';
const NO_LOCKFILE: &str = "the paths declaration names no lockfile";
const NO_ROOT: &str = "no declared root";

#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct Sources {
    files: BTreeMap<String, Digest>,
    packages: BTreeSet<String>,
    pub watched: Vec<PathBuf>,
}

fn push(bytes: &mut Vec<u8>, part: &[u8]) {
    count(bytes, part.len());
    bytes.extend_from_slice(part);
}

fn count(bytes: &mut Vec<u8>, length: usize) {
    bytes.extend_from_slice(&(length as u64).to_le_bytes());
}

impl Sources {
    #[must_use]
    pub fn digest(&self) -> Digest {
        let mut bytes = Vec::new();
        count(&mut bytes, self.files.len());
        for (path, content) in &self.files {
            push(&mut bytes, path.as_bytes());
            push(&mut bytes, content);
        }
        count(&mut bytes, self.packages.len());
        for package in &self.packages {
            push(&mut bytes, package.as_bytes());
        }
        digest(&bytes)
    }

    fn gathered(&mut self, root: &Path, folder: &Path, taxonomy: &Taxonomy) -> Result<(), String> {
        let listed =
            fs::read_dir(folder).map_err(|error| format!("{}: {error}", folder.display()))?;
        for entry in listed {
            let path = entry
                .map_err(|error| format!("{}: {error}", folder.display()))?
                .path();
            let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
                continue;
            };
            if path.is_dir() {
                let tests = taxonomy.concerns.iter().any(|concern| {
                    concern.folder == name
                        && matches!(concern.role, ConcernRole::Test | ConcernRole::Fixture)
                });
                if !tests && !taxonomy.is_ignored(name) {
                    self.gathered(root, &path, taxonomy)?;
                }
                continue;
            }
            let compiled = path
                .extension()
                .and_then(|extension| extension.to_str())
                .is_some_and(|extension| COMPILED.contains(&extension));
            if compiled {
                let bytes =
                    fs::read(&path).map_err(|error| format!("{}: {error}", path.display()))?;
                let relative = path.strip_prefix(root).unwrap_or(&path);
                self.files
                    .insert(relative.display().to_string(), digest(&bytes));
            }
        }
        Ok(())
    }
}

pub fn sources(root: &Path, package: &str) -> Result<Sources, String> {
    let paths = Paths::load(root).map_err(|error| error.to_string())?;
    let taxonomy = taxonomy::project(&paths).map_err(|error| error.to_string())?;
    let lockfile = root.join(paths.lockfile().ok_or(NO_LOCKFILE)?);
    let lock = fs::read_to_string(&lockfile)
        .map_err(|error| format!("{}: {error}", lockfile.display()))?;
    let mut held = Sources {
        watched: vec![lockfile],
        ..Sources::default()
    };
    for entry in reached(&locked(&lock), package) {
        held.packages.insert(format!(
            "{} {} {}",
            entry.name,
            entry.version.as_deref().unwrap_or_default(),
            entry.source.as_deref().unwrap_or_default()
        ));
        if entry.source.is_none() {
            let folder = taxonomy
                .roots
                .iter()
                .map(|declared| root.join(&declared.folder))
                .find(|folder| {
                    folder.file_name().and_then(|name| name.to_str()) == Some(entry.name.as_str())
                })
                .ok_or_else(|| format!("{}: {NO_ROOT}", entry.name))?;
            held.gathered(root, &folder, &taxonomy)?;
            held.watched.push(folder);
        }
    }
    Ok(held)
}

pub fn marked(root: &Path, package: &str) -> Result<String, String> {
    Ok(mark(package, &sources(root, package)?))
}

#[must_use]
pub fn mark(package: &str, sources: &Sources) -> String {
    format!("{package}{BETWEEN}{}", hex(&sources.digest()))
}

pub fn stands(root: &Path, marked: &str) -> Result<bool, String> {
    let (package, _) = marked
        .split_once(BETWEEN)
        .ok_or_else(|| format!("{marked}: {NO_ROOT}"))?;
    Ok(self::marked(root, package)? == marked)
}

#[cfg(test)]
mod tests {
    use super::Sources;
    use crate::hashing::digest::digest;
    use crate::resolvers::path::{Paths, workspace};
    use crate::resolvers::taxonomy;
    use crate::tests::outcome::done;
    use crate::writers::scratch::Scratch;

    #[test]
    fn a_source_and_a_manifest_change_the_digest_and_a_test_or_a_declaration_leaves_it() {
        let scratch = done(Scratch::made("sources"));
        let root = scratch.root();
        let taxonomy = done(taxonomy::project(&done(Paths::load(workspace()))));
        let digest_after = |name: &str, text: &str| {
            done(scratch.mirrored(name, text));
            let mut held = Sources::default();
            done(held.gathered(root, root, &taxonomy));
            held.digest()
        };
        let first = digest_after("walk.reader.rs", "1");
        for (name, reaches) in [
            ("walk.reader.rs", true),
            ("Cargo.toml", true),
            ("tests/walk.test.rs", false),
            ("walk.declaration.json", false),
        ] {
            let before = digest_after("walk.lexer.rs", "1");
            assert_eq!(digest_after(name, "2") != before, reaches, "{name}");
        }
        assert_ne!(digest_after("walk.lexer.rs", "1"), first);
    }

    #[test]
    fn a_locked_package_changes_the_digest_and_bytes_never_move_between_its_parts() {
        let mut left = Sources::default();
        left.packages.insert("leaf 2.0.0".to_string());
        let mut right = Sources::default();
        right.packages.insert("leaf 2.0.1".to_string());
        assert_ne!(left.digest(), right.digest());
        let mut apart = Sources::default();
        apart
            .files
            .insert("leaf 2.0.0".to_string(), digest(b"leaf"));
        assert_ne!(apart.digest(), left.digest());
    }
}
