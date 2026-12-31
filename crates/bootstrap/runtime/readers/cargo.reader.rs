#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entry {
    pub key: String,
    pub value: String,
    pub line: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Section {
    pub name: String,
    pub line: usize,
    pub entries: Vec<Entry>,
}

#[must_use]
pub fn sections(text: &str) -> Vec<Section> {
    let mut sections: Vec<Section> = Vec::new();
    for (index, raw) in text.lines().enumerate() {
        let line = raw.trim();
        if let Some(name) = line
            .strip_prefix('[')
            .and_then(|rest| rest.strip_suffix(']'))
        {
            sections.push(Section {
                name: name.trim_matches(['[', ']']).trim().to_string(),
                line: index + 1,
                entries: Vec::new(),
            });
            continue;
        }
        let (Some(section), Some((key, value))) = (sections.last_mut(), line.split_once('='))
        else {
            continue;
        };
        section.entries.push(Entry {
            key: key.trim().to_string(),
            value: value
                .chars()
                .filter(|letter| !letter.is_whitespace())
                .collect(),
            line: index + 1,
        });
    }
    sections
}

const WORKSPACE: &str = "workspace";
const MEMBERS: &str = "members";
const WORKSPACE_DEPENDENCIES: &str = "workspace.dependencies";
const KINDS: [&str; 3] = ["dev-dependencies", "build-dependencies", "dependencies"];
const PATH: &str = "path";
const INLINE_PATH: &str = "path=\"";
const INLINE_INHERITED: &str = "workspace=true";
const TRUE: &str = "true";
const QUOTE: char = '"';
const DOT: char = '.';
const ARRAY_CLOSE: char = ']';

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Base {
    Member,
    Workspace,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Dependency {
    pub name: String,
    pub path: String,
    pub base: Base,
    pub line: usize,
}

pub(crate) fn quoted(text: &str) -> Vec<String> {
    text.split(QUOTE)
        .skip(1)
        .step_by(2)
        .map(str::to_string)
        .collect()
}

#[must_use]
pub fn members(text: &str) -> Vec<String> {
    array(text, WORKSPACE, MEMBERS)
}

#[must_use]
pub fn array(text: &str, wanted: &str, field: &str) -> Vec<String> {
    let mut section = "";
    let mut collected = String::new();
    let mut open = false;
    for raw in text.lines() {
        let line = raw.trim();
        if open {
            collected.push_str(line);
            if line.contains(ARRAY_CLOSE) {
                break;
            }
            continue;
        }
        if let Some(name) = line
            .strip_prefix('[')
            .and_then(|rest| rest.strip_suffix(']'))
        {
            section = name.trim();
            continue;
        }
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        if section == wanted && key.trim() == field {
            collected.push_str(value);
            if value.contains(ARRAY_CLOSE) {
                break;
            }
            open = true;
        }
    }
    quoted(&collected)
}

fn is_table(section: &str) -> bool {
    section != WORKSPACE_DEPENDENCIES
        && KINDS.iter().any(|kind| {
            section
                .strip_suffix(kind)
                .is_some_and(|prefix| prefix.is_empty() || prefix.ends_with(DOT))
        })
}

fn single(section: &str) -> Option<&str> {
    KINDS.iter().find_map(|kind| {
        let (prefix, name) = section.split_once(&format!("{kind}{DOT}"))?;
        (prefix.is_empty() || prefix.ends_with(DOT)).then_some(name)
    })
}

fn inline_path(value: &str) -> Option<String> {
    let (_, rest) = value.split_once(INLINE_PATH)?;
    rest.split_once(QUOTE).map(|(path, _)| path.to_string())
}

fn inherited<'a>(workspace: &'a [(String, String)], name: &str) -> Option<&'a str> {
    workspace
        .iter()
        .find(|(known, _)| known == name)
        .map(|(_, path)| path.as_str())
}

#[must_use]
pub fn workspace_paths(text: &str) -> Vec<(String, String)> {
    sections(text)
        .into_iter()
        .filter(|section| section.name == WORKSPACE_DEPENDENCIES)
        .flat_map(|section| section.entries)
        .filter_map(|entry| match entry.key.split_once(DOT) {
            Some((name, PATH)) => Some((name.to_string(), quoted(&entry.value).pop()?)),
            Some(_) => None,
            None => Some((entry.key.clone(), inline_path(&entry.value)?)),
        })
        .collect()
}

fn entry_dependency(entry: &Entry, workspace: &[(String, String)]) -> Option<Dependency> {
    let (name, field) = match entry.key.split_once(DOT) {
        Some((name, field)) => (name, Some(field)),
        None => (entry.key.as_str(), None),
    };
    let (path, base) = match field {
        Some(PATH) => (quoted(&entry.value).pop()?, Base::Member),
        Some(WORKSPACE) if entry.value == TRUE => {
            (inherited(workspace, name)?.to_string(), Base::Workspace)
        }
        Some(_) => return None,
        None if entry.value.contains(INLINE_INHERITED) => {
            (inherited(workspace, name)?.to_string(), Base::Workspace)
        }
        None => (inline_path(&entry.value)?, Base::Member),
    };
    Some(Dependency {
        name: name.to_string(),
        path,
        base,
        line: entry.line,
    })
}

#[must_use]
pub fn dependencies(text: &str, workspace: &[(String, String)]) -> Vec<Dependency> {
    let mut found = Vec::new();
    for section in sections(text) {
        if is_table(&section.name) {
            found.extend(
                section
                    .entries
                    .iter()
                    .filter_map(|entry| entry_dependency(entry, workspace)),
            );
        } else if let Some(name) = single(&section.name) {
            let field = |key: &str| section.entries.iter().find(|entry| entry.key == key);
            let resolved = match (field(PATH), field(WORKSPACE)) {
                (Some(entry), _) => quoted(&entry.value).pop().map(|path| (path, Base::Member)),
                (None, Some(entry)) if entry.value == TRUE => {
                    inherited(workspace, name).map(|path| (path.to_string(), Base::Workspace))
                }
                (None, _) => None,
            };
            if let Some((path, base)) = resolved {
                found.push(Dependency {
                    name: name.to_string(),
                    path,
                    base,
                    line: section.line,
                });
            }
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::sections;

    #[test]
    fn sections_hold_their_entries_with_values_unspaced() {
        let read = sections(
            "[package]\nname = \"a\"\n\n[lints.clippy]\nall = { level = \"deny\", priority = -1 }\n[[bin]]\nname = \"b\"\n",
        );
        let names: Vec<&str> = read.iter().map(|section| section.name.as_str()).collect();
        assert_eq!(names, vec!["package", "lints.clippy", "bin"]);
        assert_eq!(read[1].entries[0].key, "all");
        assert_eq!(read[1].entries[0].value, "{level=\"deny\",priority=-1}");
        assert_eq!(read[1].entries[0].line, 5);
    }
}
