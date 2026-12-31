use std::fmt::Write as _;

use crate::generators::module_root::{registries, render_exports, render_registries};
use crate::types::concern::{ConcernRole, Root};
use crate::types::module::Discovered;
use crate::types::taxonomy::Taxonomy;

const PLACED_PREFIX: &str = "placed_";
const SEPARATOR: char = '/';
const CRATE_FOLDER: &str = "env!(\"CARGO_MANIFEST_DIR\")";
const PATH_JOINER: &str = "::";
const TEST_ONLY: &str = "#[cfg(test)]\n    ";
const TEST_GATE: &str = "#[cfg(test)]\n";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Rendering {
    Included,
    Relative,
}

impl Rendering {
    fn source(self, entry: &Discovered) -> String {
        match self {
            Self::Included => format!(
                "concat!({CRATE_FOLDER}, {:?})",
                format!("{SEPARATOR}{}", entry.relative)
            ),
            Self::Relative => format!("{:?}", entry.relative),
        }
    }

    fn module(self, text: &mut String, gate: &str, entry: &Discovered) {
        let name = placed_name(entry);
        match self {
            Self::Included => {
                let _ = writeln!(text, "{gate}pub(crate) mod {name} {{");
                let _ = writeln!(text, "    include!({});", self.source(entry));
                let _ = writeln!(text, "}}");
            }
            Self::Relative => {
                let _ = writeln!(text, "{gate}#[path = {}]", self.source(entry));
                let _ = writeln!(text, "pub(crate) mod {name};");
            }
        }
    }
}

pub(crate) fn placed_name(entry: &Discovered) -> String {
    format!("{PLACED_PREFIX}{}_{}", entry.folder, entry.module)
}

fn exported(entry: &Discovered, exports: &[String]) -> bool {
    let named = format!("{}{PATH_JOINER}{}{PATH_JOINER}", entry.folder, entry.module);
    exports.iter().any(|export| export.starts_with(&named))
}

struct Named<'held> {
    exports: &'held [String],
    registered: &'held [&'held Discovered],
}

impl Named<'_> {
    fn test_only(&self, entry: &Discovered) -> bool {
        entry.tested
            && !entry.referenced
            && !exported(entry, self.exports)
            && !self.registered.contains(&entry)
    }
}

fn render_folders(
    text: &mut String,
    discovered: &[Discovered],
    role: ConcernRole,
    rendering: Rendering,
    named: &Named<'_>,
) {
    let exports = named.exports;
    let mut folders: Vec<&str> = discovered
        .iter()
        .filter(|entry| entry.role == role)
        .map(|entry| entry.folder.as_str())
        .collect();
    folders.dedup();
    let (gate, folder_module) = if role == ConcernRole::Test {
        (TEST_GATE, "mod")
    } else {
        ("", "pub(crate) mod")
    };
    for entry in discovered.iter().filter(|entry| entry.role == role) {
        let gate = if named.test_only(entry) {
            TEST_GATE
        } else {
            gate
        };
        rendering.module(text, gate, entry);
    }
    for folder in folders {
        let _ = writeln!(text, "{gate}{folder_module} {folder} {{");
        for entry in discovered
            .iter()
            .filter(|entry| entry.role == role && entry.folder == folder)
        {
            let condition = if entry.referenced || exported(entry, exports) {
                ""
            } else if entry.tested {
                TEST_ONLY
            } else {
                continue;
            };
            let _ = writeln!(
                text,
                "    {condition}pub(crate) use super::{} as {};",
                placed_name(entry),
                entry.module
            );
        }
        let _ = writeln!(text, "}}");
    }
}

fn render_text(text: &mut String, condition: &str, entry: &Discovered, rendering: Rendering) {
    let (kind, macro_name) = if entry.binary {
        ("[u8]", "include_bytes")
    } else {
        ("str", "include_str")
    };
    let _ = writeln!(
        text,
        "    {condition}pub(crate) const {}: &{kind} = {macro_name}!({});",
        entry.constant,
        rendering.source(entry)
    );
}

fn render_fixtures(
    text: &mut String,
    discovered: &[Discovered],
    rendering: Rendering,
    registered: bool,
) {
    let fixtures: Vec<&Discovered> = discovered
        .iter()
        .filter(|entry| entry.role == ConcernRole::Fixture)
        .collect();
    if fixtures.is_empty() {
        return;
    }
    let _ = writeln!(text, "#[cfg(test)]");
    let _ = writeln!(text, "pub(crate) mod fixtures {{");
    for entry in &fixtures {
        render_text(text, "", entry, rendering);
    }
    if registered {
        let _ = writeln!(text, "    pub(crate) const NAMES: &[&str] = &[");
        for entry in &fixtures {
            let _ = writeln!(text, "        {:?},", entry.constant);
        }
        let _ = writeln!(text, "    ];");
        let _ = writeln!(text, "    pub(crate) const TEXTS: &[(&str, &str)] = &[");
        for entry in fixtures.iter().filter(|entry| !entry.binary) {
            let _ = writeln!(text, "        ({:?}, {}),", entry.id, entry.constant);
        }
        let _ = writeln!(text, "    ];");
    }
    let _ = writeln!(text, "}}");
}

fn render_data(text: &mut String, discovered: &[Discovered], rendering: Rendering) {
    let named: Vec<&Discovered> = discovered
        .iter()
        .filter(|entry| entry.role == ConcernRole::Data && (entry.referenced || entry.tested))
        .collect();
    let mut folders: Vec<&str> = named.iter().map(|entry| entry.folder.as_str()).collect();
    folders.dedup();
    for folder in folders {
        let _ = writeln!(text, "pub(crate) mod {folder} {{");
        for entry in named.iter().filter(|entry| entry.folder == folder) {
            let condition = if entry.referenced { "" } else { TEST_ONLY };
            render_text(text, condition, entry, rendering);
        }
        let _ = writeln!(text, "}}");
    }
}

#[must_use]
pub fn render(
    taxonomy: &Taxonomy,
    discovered: &[Discovered],
    rendering: Rendering,
    root: Option<&Root>,
) -> String {
    let exports = root.map_or_default(|root| root.exports.as_slice());
    let filled = registries(taxonomy, root, discovered);
    let held: Vec<&Discovered> = filled
        .iter()
        .flat_map(|(_, entries)| entries.iter().copied())
        .collect();
    let named = Named {
        exports,
        registered: &held,
    };
    let mut text = String::new();
    render_folders(
        &mut text,
        discovered,
        ConcernRole::Module,
        rendering,
        &named,
    );
    let registered = render_registries(&mut text, &filled);
    render_data(&mut text, discovered, rendering);
    render_exports(&mut text, exports);
    render_folders(&mut text, discovered, ConcernRole::Test, rendering, &named);
    render_fixtures(&mut text, discovered, rendering, registered);
    text
}
