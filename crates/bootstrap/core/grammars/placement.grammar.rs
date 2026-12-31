use std::fmt;

use crate::grammars::dialect::split;
use crate::grammars::name::{FileName, NameError, validate};
use crate::grammars::name_marker::{exempt_name, generated, marker_in};
use crate::grammars::walk::{Region, Terminal, Walk};
use crate::types::concern::{Concern, ConcernRole};
use crate::types::exempt::ExemptScope;
use crate::types::grammar::Scope;
use crate::types::taxonomy::{Taxonomy, below};

const SEPARATOR: char = '/';

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PlacementError {
    Name(NameError),
    UnknownRootFile,
    UnknownFolder,
    NestedInBucket,
    TooDeep,
    MarkerOutside,
    MarkerFolder,
    Generation,
    Mirror,
}

impl fmt::Display for PlacementError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        let text = match self {
            Self::Name(error) => return error.fmt(formatter),
            Self::UnknownRootFile => "root file not declared",
            Self::UnknownFolder => "folder not declared",
            Self::NestedInBucket => "folder inside a flat bucket",
            Self::TooDeep => "deeper than container, concern and file",
            Self::MarkerOutside => "marked file outside its marker folder",
            Self::MarkerFolder => "unmarked file in a marker folder",
            Self::Generation => "unmarked file in a generation folder",
            Self::Mirror => "file in a test mirror carries no test or fixture marker",
        };
        formatter.write_str(text)
    }
}

impl std::error::Error for PlacementError {}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Placed<'t, 'a> {
    Fixed,
    Outside,
    Sourced {
        concern: &'t Concern,
    },
    Named {
        concern: &'t Concern,
        name: FileName<'a>,
    },
}

#[must_use]
pub fn tested(taxonomy: &Taxonomy, file: &str) -> Option<String> {
    sourced(taxonomy, file).map(|(_, source)| source)
}

fn sourced<'t>(taxonomy: &'t Taxonomy, file: &str) -> Option<(&'t Concern, String)> {
    let separator = taxonomy.grammar.separator;
    let (stem, extension) = file.rsplit_once(separator)?;
    let splitter = taxonomy.grammar.splitter_of(extension)?;
    let words = split(stem, splitter).ok()?;
    let last = *words.last()?;
    let concern = taxonomy.concern_tagged(&last.to_ascii_lowercase())?;
    if words.len() < 2 || !matches!(concern.role, ConcernRole::Test | ConcernRole::Fixture) {
        return None;
    }
    let subject = stem.strip_suffix(last)?;
    let subject = splitter.joiner.mark().map_or(subject, |mark| {
        subject.strip_suffix(mark).unwrap_or(subject)
    });
    Some((concern, format!("{subject}{separator}{extension}")))
}

fn beside<'t>(
    taxonomy: &'t Taxonomy,
    concern: &Concern,
    file: &str,
) -> Option<(&'t Concern, String)> {
    if matches!(concern.role, ConcernRole::Test | ConcernRole::Fixture) {
        return None;
    }
    sourced(taxonomy, file)
}

fn mirrored<'t, 'a>(
    taxonomy: &'t Taxonomy,
    components: &[&'a str],
    relative: &'a str,
) -> Option<Result<Placed<'t, 'a>, PlacementError>> {
    taxonomy.test_mirrors.iter().find_map(|mirror| {
        let rest = below(&mirror.root, components)?;
        let (file, folders) = rest.split_last()?;
        let marked = marker_in(taxonomy, file).is_some_and(|marker| taxonomy.marks_test(marker));
        let under_test = if marked {
            None
        } else {
            sourced(taxonomy, file)
        };
        if !marked && under_test.is_none() {
            return Some(Err(PlacementError::Mirror));
        }
        let root = taxonomy
            .roots
            .iter()
            .find(|root| root.folder == mirror.mirrors)?;
        let Some((concern, subject)) = under_test else {
            return Some(place_in(taxonomy, Region::Root(root), &rest, relative));
        };
        let source: Vec<&str> = std::iter::once(root.folder.as_str())
            .chain(folders.iter().copied())
            .chain(std::iter::once(subject.as_str()))
            .collect();
        if taxonomy
            .exemption(&source.join(&SEPARATOR.to_string()), ExemptScope::Tree)
            .is_some()
        {
            return Some(Ok(Placed::Fixed));
        }
        let named: Vec<&str> = folders
            .iter()
            .copied()
            .chain(std::iter::once(subject.as_str()))
            .collect();
        let source = place_in(taxonomy, Region::Root(root), &named, relative);
        Some(source.map(|_| Placed::Sourced { concern }))
    })
}

pub fn place<'t, 'a>(
    taxonomy: &'t Taxonomy,
    relative: &'a str,
) -> Result<Placed<'t, 'a>, PlacementError> {
    let taxonomy = taxonomy.over(relative);
    if taxonomy.exemption(relative, ExemptScope::Tree).is_some() {
        return Ok(Placed::Fixed);
    }
    let components: Vec<&'a str> = relative.split(SEPARATOR).collect();
    if components.iter().any(|part| taxonomy.is_ignored(part)) {
        return Ok(Placed::Outside);
    }
    if let Some((file, folders)) = components.split_last()
        && folders.iter().any(|folder| taxonomy.is_generation(folder))
    {
        return if generated(taxonomy, file) {
            Ok(Placed::Fixed)
        } else {
            Err(PlacementError::Generation)
        };
    }
    for (root, imported) in &taxonomy.imported {
        if let Some(rest) = below(root, &components) {
            let start = relative.len() - rest.join(&SEPARATOR.to_string()).len();
            return place(imported, &relative[start..]);
        }
    }
    if let Some(placed) = mirrored(taxonomy, &components, relative) {
        return placed;
    }
    if let Some((root, rest)) = taxonomy.root_of(&components) {
        return place_in(taxonomy, Region::Root(root), &rest, relative);
    }
    match components.split_first() {
        Some((member, rest)) if !rest.is_empty() && taxonomy.is_member(member) => place_in(
            taxonomy,
            Region::Member(&taxonomy.member_fixed),
            rest,
            relative,
        ),
        _ if taxonomy.grammar.scope == Scope::Roots => Ok(Placed::Outside),
        _ if exempt_name(taxonomy, relative) && components.len() == 1 => Ok(Placed::Fixed),
        _ => place_in(
            taxonomy,
            Region::Top(&taxonomy.root_fixed),
            &components,
            relative,
        ),
    }
}

fn place_in<'t, 'a>(
    taxonomy: &'t Taxonomy,
    region: Region<'t>,
    components: &[&'a str],
    relative: &str,
) -> Result<Placed<'t, 'a>, PlacementError> {
    let Some((file, folders)) = components.split_last() else {
        return Err(PlacementError::UnknownFolder);
    };
    if folders.is_empty() {
        return match region {
            Region::Top(fixed) | Region::Member(fixed)
                if fixed.iter().any(|known| known == file) =>
            {
                Ok(Placed::Fixed)
            }
            Region::Top(_) | Region::Member(_) => Err(PlacementError::UnknownRootFile),
            Region::Root(_) if exempt_name(taxonomy, relative) => Ok(Placed::Fixed),
            Region::Root(_) => Err(PlacementError::UnknownFolder),
        };
    }
    if folders.len() > region.depths(taxonomy).len() {
        return Err(PlacementError::TooDeep);
    }
    let bucketed = folders
        .first()
        .and_then(|first| region.container(taxonomy, first))
        .is_some_and(|held| held.bucket.is_some());
    if bucketed && folders.len() > 1 {
        return Err(PlacementError::NestedInBucket);
    }
    let walk = Walk {
        taxonomy,
        region,
        folders,
        file,
    };
    let concern = match walk.resolve(0, None, None) {
        None => return Err(PlacementError::UnknownFolder),
        Some(Terminal::Fixed) => return Ok(Placed::Fixed),
        Some(Terminal::Marker(marker)) => {
            return if marker_in(taxonomy, file) == Some(marker) {
                Ok(Placed::Fixed)
            } else {
                Err(PlacementError::MarkerFolder)
            };
        }
        Some(Terminal::Concern(concern)) => concern,
    };
    if marker_in(taxonomy, file).is_some_and(|marker| taxonomy.folder_of_marker(marker).is_some()) {
        return Err(PlacementError::MarkerOutside);
    }
    if let Some((test, source)) = beside(taxonomy, concern, file) {
        let source = validate(taxonomy, concern, &source).map_err(PlacementError::Name);
        return source.map(|_| Placed::Sourced { concern: test });
    }
    if exempt_name(taxonomy, relative) {
        return Ok(Placed::Fixed);
    }
    let name = validate(taxonomy, concern, file).map_err(PlacementError::Name)?;
    Ok(Placed::Named { concern, name })
}
