use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use crate::grammars::concern::{concern_faults, registry_faults, unrooted_faults};
use crate::grammars::dialect::dialect_faults;
use crate::grammars::jurisdiction::{jurisdiction_faults, root_faults, since_faults};
use crate::grammars::word::{Under, slot_faults, word_faults};
use crate::readers::json::{self, ReadError};
use crate::resolvers::composition::{keyed, onto};
use crate::resolvers::declaration::NAME;
use crate::types::fault::TaxonomyFault;
use crate::types::grammar::Role;
use crate::types::name::Names;
use crate::types::taxonomy::Taxonomy;
use crate::types::version::Version;

const SEPARATOR: char = '/';
const KEBAB: char = '-';
const SNAKE: char = '_';
const WILDCARD: char = '*';
const MIN_FOLDERS: usize = 2;
const FOLDERS: &str = "folders";
const TOP: &str = "top";
const GRAMMAR_SEPARATOR: &str = "separator";
const GRAMMAR_CASE: &str = "case";
const CYCLE: &str = "import cycle";

pub(crate) fn imported(
    path: &Path,
    taxonomy: &Taxonomy,
    visited: &mut Vec<PathBuf>,
) -> Result<Vec<(String, Taxonomy)>, ReadError> {
    let folder = path.parent().unwrap_or_else(|| Path::new(""));
    let mut found = Vec::new();
    for import in &taxonomy.imports {
        let target = folder.join(&import.declaration);
        let canonical =
            fs::canonicalize(&target).map_err(|error| ReadError::Io(target.clone(), error))?;
        if visited.contains(&canonical) {
            return Err(ReadError::Refused(target, vec![CYCLE.to_string()]));
        }
        visited.push(canonical);
        found.push((import.root.clone(), load_visiting(&target, visited)?));
        visited.pop();
    }
    Ok(found)
}

fn extended(path: &Path, own: Taxonomy, visited: &mut Vec<PathBuf>) -> Result<Taxonomy, ReadError> {
    let Some(extends) = own.extends.clone() else {
        return Ok(own);
    };
    let target = path.parent().unwrap_or_else(|| Path::new("")).join(extends);
    let canonical =
        fs::canonicalize(&target).map_err(|error| ReadError::Io(target.clone(), error))?;
    if visited.contains(&canonical) {
        return Err(ReadError::Refused(target, vec![CYCLE.to_string()]));
    }
    visited.push(canonical);
    let base = load_visiting(&target, visited)?;
    visited.pop();
    if base.version != own.version {
        let fault = TaxonomyFault::BaseVersion(base.version.to_string());
        return Err(ReadError::Refused(
            path.to_path_buf(),
            vec![fault.to_string()],
        ));
    }
    Ok(onto(base, own))
}

fn load_visiting(path: &Path, visited: &mut Vec<PathBuf>) -> Result<Taxonomy, ReadError> {
    let parsed = |error| ReadError::Parse(path.to_path_buf(), error);
    let value: serde_json::Value = serde_json::from_str(&json::text(path)?).map_err(parsed)?;
    let mut taxonomy: Taxonomy = serde_json::from_value(value.clone()).map_err(parsed)?;
    keyed(&value, taxonomy.extends.is_some())
        .map_err(|found| ReadError::Refused(path.to_path_buf(), found))?;
    if taxonomy.version_of().is_some_and(Version::dialected) {
        taxonomy.names = Some(NAME.shipped()?);
        taxonomy.imported = imported(path, &taxonomy, visited)?;
        taxonomy = extended(path, taxonomy, visited)?;
    }
    let found = faults(&taxonomy);
    if found.is_empty() {
        Ok(taxonomy)
    } else {
        Err(ReadError::Refused(
            path.to_path_buf(),
            found.iter().map(ToString::to_string).collect(),
        ))
    }
}

pub fn load(path: &Path) -> Result<Taxonomy, ReadError> {
    let mut visited: Vec<PathBuf> = fs::canonicalize(path).into_iter().collect();
    load_visiting(path, &mut visited)
}

fn grammar_faults(taxonomy: &Taxonomy, under: Under<'_>) -> Vec<TaxonomyFault> {
    let mut found = Vec::new();
    let grammar = &taxonomy.grammar;
    if under.two() && grammar.case.is_some() {
        found.push(TaxonomyFault::GrammarShape(GRAMMAR_CASE.to_string()));
    }
    for (name, depths, least) in [
        (FOLDERS, &grammar.folders, MIN_FOLDERS),
        (TOP, &grammar.top, 1),
    ] {
        let shaped = depths.len() >= least
            && depths.iter().all(|roles| !roles.is_empty())
            && depths
                .last()
                .is_some_and(|roles| roles.contains(&Role::Concern));
        if !shaped {
            found.push(TaxonomyFault::GrammarShape(name.to_string()));
        }
    }
    if !grammar
        .folders
        .first()
        .is_some_and(|roles| roles.contains(&Role::Container))
    {
        found.push(TaxonomyFault::GrammarShape(FOLDERS.to_string()));
    }
    let separator = grammar.separator;
    if separator.is_alphanumeric()
        || separator.is_whitespace()
        || [KEBAB, SNAKE, SEPARATOR, WILDCARD].contains(&separator)
    {
        found.push(TaxonomyFault::GrammarShape(GRAMMAR_SEPARATOR.to_string()));
    }
    found
}

fn ecosystem_faults(taxonomy: &Taxonomy) -> Vec<TaxonomyFault> {
    let ecosystems = &taxonomy.ecosystems;
    let mut found = Vec::new();
    for identities in [
        ecosystems
            .languages
            .iter()
            .map(|language| &language.identity)
            .collect::<Vec<_>>(),
        ecosystems
            .managers
            .iter()
            .map(|manager| &manager.identity)
            .collect(),
        ecosystems.tools.iter().map(|tool| &tool.identity).collect(),
    ] {
        for (place, identity) in identities.iter().enumerate() {
            if identities[..place].contains(identity) {
                found.push(TaxonomyFault::EcosystemRepeated((*identity).clone()));
            }
        }
    }
    let declared: BTreeSet<&str> = ecosystems
        .languages
        .iter()
        .map(|language| language.identity.as_str())
        .collect();
    found.extend(
        ecosystems
            .managers
            .iter()
            .flat_map(|manager| &manager.languages)
            .chain(ecosystems.tools.iter().flat_map(|tool| &tool.languages))
            .filter(|named| !declared.contains(named.as_str()))
            .map(|named| TaxonomyFault::EcosystemLanguage(named.clone())),
    );
    found
}

fn faults_under(taxonomy: &Taxonomy, under: Under<'_>) -> Vec<TaxonomyFault> {
    let mut found = grammar_faults(taxonomy, under);
    found.extend(ecosystem_faults(taxonomy));
    found.extend(word_faults(taxonomy, under));
    found.extend(slot_faults(taxonomy));
    found.extend(concern_faults(taxonomy));
    found.extend(root_faults(taxonomy, under));
    if under.two() {
        found.extend(dialect_faults(taxonomy));
        found.extend(jurisdiction_faults(taxonomy, under.names));
        if under.names.is_none() {
            found.push(TaxonomyFault::Names(NAME.name.to_string()));
        }
    } else {
        found.extend(since_faults(taxonomy));
    }
    found
}

#[must_use]
pub fn faults(taxonomy: &Taxonomy) -> Vec<TaxonomyFault> {
    let version = taxonomy.version_of();
    let mut found: Vec<TaxonomyFault> = version
        .is_none()
        .then(|| TaxonomyFault::UnknownVersion(taxonomy.version.to_string()))
        .into_iter()
        .collect();
    let read = (version.is_some_and(Version::dialected) && taxonomy.names.is_none())
        .then(|| NAME.shipped());
    let names = match &read {
        Some(Ok(names)) => Some(names),
        Some(Err(error)) => {
            found.push(TaxonomyFault::Names(error.to_string()));
            None
        }
        None => taxonomy.names.as_ref(),
    };
    let own = version.unwrap_or(Version::One);
    found.extend(faults_under(
        taxonomy,
        Under {
            version: own,
            names,
        },
    ));
    found.extend(registry_faults(taxonomy, own));
    found
}

#[must_use]
pub fn upgrade_faults(taxonomy: &Taxonomy, names: &Names) -> Vec<TaxonomyFault> {
    let own = taxonomy.version_of().unwrap_or(Version::One);
    let mut found = faults_under(
        taxonomy,
        Under {
            version: Version::CURRENT,
            names: Some(names),
        },
    );
    found.extend(registry_faults(taxonomy, own));
    if !own.rooted_registries() {
        found.extend(unrooted_faults(taxonomy));
    }
    found
}
