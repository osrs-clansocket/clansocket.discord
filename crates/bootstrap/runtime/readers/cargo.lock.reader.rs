use std::collections::BTreeMap;

use crate::generators::reference::walked;
use crate::readers::cargo::{Section, quoted, sections};

const PACKAGE: &str = "package";
const SOURCE: &str = "source";
const REGISTRY: &str = "registry+";
const NAME: &str = "name";
const VERSION: &str = "version";
const DEPENDENCIES: &str = "dependencies";
const QUOTE: char = '"';
const SECTION_OPEN: char = '[';
const ARRAY_CLOSE: char = ']';
const ASSIGN: char = '=';
const VERSION_SEPARATOR: char = ' ';

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Locked {
    pub name: String,
    pub named: usize,
    pub version: Option<String>,
    pub source: Option<String>,
    pub registry: bool,
    pub dependencies: Vec<String>,
    pub line: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Package {
    pub name: String,
    pub version: String,
    pub line: usize,
}

fn scalar(section: &Section, key: &str) -> Option<(String, usize)> {
    section
        .entries
        .iter()
        .find(|entry| entry.key == key)
        .map(|entry| (entry.value.trim_matches(QUOTE).to_string(), entry.line))
}

fn named(text: &str) -> Vec<String> {
    quoted(text)
        .into_iter()
        .filter_map(|item| item.split(VERSION_SEPARATOR).next().map(str::to_string))
        .collect()
}

fn listed(lock: &str, header: usize) -> Vec<String> {
    let mut open = false;
    let mut found = Vec::new();
    for line in lock.lines().skip(header).map(str::trim) {
        if line.starts_with(SECTION_OPEN) {
            break;
        }
        if let Some((key, value)) = line.split_once(ASSIGN) {
            let wanted = key.trim() == DEPENDENCIES;
            if wanted {
                found.extend(named(value));
            }
            open = wanted && !value.contains(ARRAY_CLOSE);
        } else if open {
            found.extend(named(line));
            open = !line.contains(ARRAY_CLOSE);
        }
    }
    found
}

#[must_use]
pub fn locked(lock: &str) -> Vec<Locked> {
    sections(lock)
        .iter()
        .filter(|section| section.name == PACKAGE)
        .filter_map(|section| {
            let (name, named) = scalar(section, NAME)?;
            let source = scalar(section, SOURCE).map(|(source, _)| source);
            Some(Locked {
                name,
                named,
                version: scalar(section, VERSION).map(|(version, _)| version),
                registry: source
                    .as_ref()
                    .is_some_and(|source| source.starts_with(REGISTRY)),
                source,
                dependencies: listed(lock, section.line),
                line: section.line,
            })
        })
        .collect()
}

#[must_use]
pub fn packages(lock: &str) -> Vec<Package> {
    locked(lock)
        .into_iter()
        .filter(|locked| locked.registry)
        .filter_map(|locked| {
            Some(Package {
                version: locked.version?,
                name: locked.name,
                line: locked.line,
            })
        })
        .collect()
}

#[must_use]
pub fn reached<'a>(entries: &'a [Locked], start: &'a str) -> Vec<&'a Locked> {
    let mut named: BTreeMap<&str, Vec<&Locked>> = BTreeMap::new();
    for entry in entries {
        named.entry(entry.name.as_str()).or_default().push(entry);
    }
    let held = |name: &&'a str| named.get(name).into_iter().flatten().copied();
    let closure = walked([start], |name| {
        held(name).flat_map(|entry| entry.dependencies.iter().map(String::as_str))
    });
    closure.iter().flat_map(held).collect()
}

#[cfg(test)]
mod tests {
    use super::{locked, reached};

    const LOCK: &str = "version = 4\n\n[[package]]\nname = \"left\"\nversion = \"0.1.0\"\ndependencies = [\n \"middle\",\n]\n\n[[package]]\nname = \"middle\"\nversion = \"1.2.3\"\nsource = \"registry\"\nchecksum = \"00\"\ndependencies = [\n \"leaf 2.0.0\",\n]\n\n[[package]]\nname = \"leaf\"\nversion = \"2.0.0\"\nsource = \"registry\"\n\n[[package]]\nname = \"apart\"\nversion = \"0.1.0\"\ndependencies = [\"left\"]\n";

    #[test]
    fn the_closure_holds_every_package_a_package_reaches_and_no_other() {
        let entries = locked(LOCK);
        let mut found: Vec<(&str, bool)> = reached(&entries, "left")
            .into_iter()
            .map(|entry| (entry.name.as_str(), entry.source.is_none()))
            .collect();
        found.sort_unstable();
        assert_eq!(
            found,
            vec![("leaf", false), ("left", true), ("middle", false)]
        );
        let apart = entries.iter().find(|entry| entry.name == "apart");
        assert_eq!(
            apart.map(|entry| entry.dependencies.clone()),
            Some(vec!["left".to_string()])
        );
    }
}
