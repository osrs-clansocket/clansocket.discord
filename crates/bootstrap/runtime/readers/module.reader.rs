use std::collections::{BTreeMap, BTreeSet};
use std::fmt;
use std::fs;
use std::path::Path;

use crate::grammars::module::{code_only, named_modules, split_tests};
use crate::grammars::placement::{Placed, PlacementError, place};
use crate::resolvers::path::Paths;
use crate::types::concern::{ConcernRole, Root};
use crate::types::module::Discovered;
use crate::types::taxonomy::Taxonomy;

const SEPARATOR: char = '/';
const SOURCE: &str = "rs";

#[derive(Debug)]
pub enum DiscoveryError {
    Walk(String, std::io::Error),
    Placement(String, PlacementError),
    Unnamed(String),
    Data(String, serde_json::Error),
    RepeatedId {
        id: String,
        first: String,
        second: String,
    },
    RepeatedModule {
        first: String,
        second: String,
    },
}

impl fmt::Display for DiscoveryError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Walk(path, error) => write!(formatter, "{path}: {error}"),
            Self::Placement(path, error) => write!(formatter, "{path}: {error}"),
            Self::Data(path, error) => write!(formatter, "{path}: {error}"),
            Self::Unnamed(path) => write!(formatter, "{path}: name not UTF-8"),
            Self::RepeatedId { id, first, second } => {
                write!(formatter, "{second}: registry id {id}: taken by {first}")
            }
            Self::RepeatedModule { first, second } => write!(
                formatter,
                "{second}: its concern and subject name the module of {first}; one crate holds one file per concern and subject"
            ),
        }
    }
}

impl std::error::Error for DiscoveryError {}

fn walk(
    root: &Path,
    relative: &str,
    taxonomy: &Taxonomy,
    found: &mut Vec<String>,
) -> Result<(), DiscoveryError> {
    let directory = root.join(relative);
    let entries = fs::read_dir(&directory)
        .map_err(|error| DiscoveryError::Walk(relative.to_string(), error))?;
    for entry in entries {
        let entry = entry.map_err(|error| DiscoveryError::Walk(relative.to_string(), error))?;
        let name = entry
            .file_name()
            .into_string()
            .map_err(|_| DiscoveryError::Unnamed(relative.to_string()))?;
        if taxonomy.is_ignored(&name) {
            continue;
        }
        let child = format!("{relative}{SEPARATOR}{name}");
        let kind = entry
            .file_type()
            .map_err(|error| DiscoveryError::Walk(child.clone(), error))?;
        if kind.is_dir() {
            walk(root, &child, taxonomy, found)?;
        } else {
            found.push(child);
        }
    }
    Ok(())
}

fn within(member: Option<&str>, relative: &str) -> String {
    member.map_or_else(
        || relative.to_string(),
        |inner| format!("{inner}{SEPARATOR}{relative}"),
    )
}

fn role_of(concern: ConcernRole, extension: &str) -> ConcernRole {
    if concern == ConcernRole::Module && extension != SOURCE {
        ConcernRole::Data
    } else {
        concern
    }
}

fn inside(member: Option<&str>, path: &str) -> String {
    member
        .and_then(|inner| path.strip_prefix(inner))
        .and_then(|rest| rest.strip_prefix(SEPARATOR))
        .unwrap_or(path)
        .to_string()
}

fn is_loose(source: &str, path: &str) -> bool {
    let path = Path::new(path);
    let is_source = path
        .extension()
        .is_some_and(|extension| extension == SOURCE);
    !is_source && path.parent() == Some(Path::new(source))
}

pub fn discover(
    paths: &Paths,
    taxonomy: &Taxonomy,
    member: Option<&str>,
) -> Result<Vec<Discovered>, DiscoveryError> {
    let mut relative = Vec::new();
    let source = paths.source_of(member);
    walk(paths.root(), source, taxonomy, &mut relative)?;
    relative.retain(|path| !is_loose(source, path));
    if let Some(fixtures) = paths.fixtures() {
        let folder = within(member, fixtures);
        if paths.root().join(&folder).is_dir() {
            walk(paths.root(), &folder, taxonomy, &mut relative)?;
        }
    }
    let root = member.and_then(|folder| taxonomy.root_named(folder));
    let keyed: BTreeSet<&str> = root
        .into_iter()
        .flat_map(|root| root.registries.values())
        .filter_map(|registry| registry.data.as_ref())
        .map(|data| data.tag.as_str())
        .collect();
    let mut discovered = Vec::new();
    let mut texts = Vec::new();
    for path in &relative {
        let placed = place(taxonomy, path)
            .map_err(|error| DiscoveryError::Placement(path.clone(), error))?;
        if let Placed::Named { concern, name } = placed {
            let role = role_of(concern.role, name.extension);
            let embedded = matches!(role, ConcernRole::Fixture | ConcernRole::Data);
            let binary = embedded
                && fs::read(paths.root().join(path))
                    .map_err(|error| DiscoveryError::Walk(path.clone(), error))
                    .map(|bytes| std::str::from_utf8(&bytes).is_err())?;
            let mut keys = Vec::new();
            if role != ConcernRole::Fixture && !binary {
                let text = fs::read_to_string(paths.root().join(path))
                    .map_err(|error| DiscoveryError::Walk(path.clone(), error))?;
                if role == ConcernRole::Data && keyed.contains(concern.tag.as_str()) {
                    let held: serde_json::Map<String, serde_json::Value> =
                        serde_json::from_str(&text)
                            .map_err(|error| DiscoveryError::Data(path.clone(), error))?;
                    keys.extend(held.into_iter().map(|(key, _)| key));
                }
                texts.push(if role == ConcernRole::Test {
                    (String::new(), code_only(&text))
                } else {
                    split_tests(&code_only(&text))
                });
            }
            discovered.push(Discovered {
                folder: concern.folder.clone(),
                module: name.module(),
                role,
                tag: concern.tag.clone(),
                subject: name.subject.to_string(),
                id: name.id(taxonomy.grammar.separator),
                constant: name.constant(),
                variant_name: name.variant_name(),
                relative: inside(member, path),
                referenced: false,
                tested: false,
                binary,
                keys,
            });
        }
    }
    let named = |side: fn(&(String, String)) -> &str| -> BTreeSet<(&str, &str)> {
        texts
            .iter()
            .flat_map(|text| named_modules(side(text)))
            .collect()
    };
    let by_library = named(|(library, _)| library);
    let by_tests = named(|(_, tests)| tests);
    for entry in &mut discovered {
        let name = if entry.role == ConcernRole::Data {
            &entry.constant
        } else {
            &entry.module
        };
        let path = (entry.folder.as_str(), name.as_str());
        let (referenced, tested) = (by_library.contains(&path), by_tests.contains(&path));
        entry.referenced = referenced;
        entry.tested = tested;
    }
    discovered.sort();
    repeated_ids(taxonomy, root, &discovered)?;
    Ok(discovered)
}

pub fn repeated_ids(
    taxonomy: &Taxonomy,
    root: Option<&Root>,
    discovered: &[Discovered],
) -> Result<(), DiscoveryError> {
    let mut modules = BTreeMap::new();
    for entry in discovered {
        if let Some(first) = modules.insert((&entry.folder, &entry.module), entry) {
            return Err(DiscoveryError::RepeatedModule {
                first: first.relative.clone(),
                second: entry.relative.clone(),
            });
        }
    }
    for concern in taxonomy
        .concerns
        .iter()
        .filter(|concern| taxonomy.registry_of(root, concern).is_some())
    {
        let entries = discovered
            .iter()
            .filter(|entry| entry.role == ConcernRole::Module && entry.tag == concern.tag);
        let mut ids = BTreeMap::new();
        for entry in entries {
            if let Some(first) = ids.insert(&entry.id, entry) {
                return Err(DiscoveryError::RepeatedId {
                    id: entry.id.clone(),
                    first: first.relative.clone(),
                    second: entry.relative.clone(),
                });
            }
        }
    }
    Ok(())
}
