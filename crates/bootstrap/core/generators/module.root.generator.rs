use std::collections::BTreeSet;
use std::fmt::Write as _;

use crate::generators::module::placed_name;
use crate::types::concern::{ConcernRole, Registry, Root};
use crate::types::module::Discovered;
use crate::types::taxonomy::Taxonomy;

fn render_registry(text: &mut String, registry: &Registry, entries: &[&Discovered]) {
    let kind = &registry.kind;
    let _ = writeln!(text, "    #[derive(Debug, Clone, Copy, PartialEq, Eq)]");
    let _ = writeln!(text, "    pub enum {kind} {{");
    for entry in entries {
        let _ = writeln!(text, "        {},", entry.variant_name);
    }
    let _ = writeln!(text, "    }}");
    let _ = writeln!(text, "    impl {kind} {{");
    let _ = writeln!(text, "        #[must_use]");
    let _ = writeln!(text, "        pub const fn name(self) -> &'static str {{");
    let _ = writeln!(text, "            match self {{");
    for entry in entries {
        let _ = writeln!(
            text,
            "                Self::{} => {:?},",
            entry.variant_name, entry.id
        );
    }
    let _ = writeln!(text, "            }}");
    let _ = writeln!(text, "        }}");
    let _ = writeln!(text, "    }}");
    let _ = writeln!(
        text,
        "    pub static {}: &[(&str, &{})] = &[",
        registry.list, registry.item
    );
    for entry in entries {
        let _ = writeln!(
            text,
            "        ({:?}, &{}),",
            entry.id,
            registered(registry, entry)
        );
    }
    let _ = writeln!(text, "    ];");
}

fn registered(registry: &Registry, entry: &Discovered) -> String {
    match &registry.data {
        Some(data) if entry.role == ConcernRole::Data => format!(
            "crate::{}(|operand| crate::{}(operand, {}::{}))",
            data.export, data.run, registry.kind, entry.variant_name
        ),
        _ => format!("crate::{}::{}", placed_name(entry), registry.export),
    }
}

fn entries_of<'held>(
    registry: &Registry,
    tag: &str,
    discovered: &'held [Discovered],
) -> Vec<&'held Discovered> {
    let coded = |entry: &&Discovered| entry.role == ConcernRole::Module && entry.tag == tag;
    let mut entries: Vec<&Discovered> = discovered.iter().filter(coded).collect();
    let names: BTreeSet<&str> = entries.iter().map(|entry| entry.id.as_str()).collect();
    let declared = |entry: &&Discovered| {
        registry.data.as_ref().is_some_and(|data| {
            entry.role == ConcernRole::Data
                && entry.tag == data.tag
                && entry.keys.contains(&data.key)
                && !names.contains(entry.id.as_str())
        })
    };
    let rows: Vec<&Discovered> = discovered.iter().filter(declared).collect();
    entries.extend(rows);
    entries.sort_by(|one, other| one.module.cmp(&other.module));
    entries
}

pub(crate) fn registries<'held>(
    taxonomy: &'held Taxonomy,
    root: Option<&'held Root>,
    discovered: &'held [Discovered],
) -> Vec<(&'held Registry, Vec<&'held Discovered>)> {
    taxonomy
        .concerns
        .iter()
        .filter_map(|concern| {
            let registry = taxonomy.registry_of(root, concern)?;
            let entries = entries_of(registry, &concern.tag, discovered);
            (!entries.is_empty()).then_some((registry, entries))
        })
        .collect()
}

pub(crate) fn render_registries(
    text: &mut String,
    filled: &[(&Registry, Vec<&Discovered>)],
) -> bool {
    if filled.is_empty() {
        return false;
    }
    let _ = writeln!(text, "pub(crate) mod registry {{");
    for (registry, entries) in filled {
        render_registry(text, registry, entries);
    }
    let _ = writeln!(text, "}}");
    true
}

pub(crate) fn render_exports(text: &mut String, exports: &[String]) {
    for export in exports {
        let _ = writeln!(text, "pub use crate::{export};");
    }
}
