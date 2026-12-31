#[path = "runtime/builders/digest.builder.rs"]
pub(crate) mod placed_builders_digest;
#[path = "runtime/builders/module.builder.rs"]
pub(crate) mod placed_builders_module;
#[path = "core/generators/module.generator.rs"]
pub(crate) mod placed_generators_module;
#[path = "core/generators/module.root.generator.rs"]
pub(crate) mod placed_generators_module_root;
#[path = "core/generators/reference.generator.rs"]
pub(crate) mod placed_generators_reference;
#[path = "core/grammars/concern.grammar.rs"]
pub(crate) mod placed_grammars_concern;
#[path = "core/grammars/dialect.grammar.rs"]
pub(crate) mod placed_grammars_dialect;
#[path = "core/grammars/jurisdiction.grammar.rs"]
pub(crate) mod placed_grammars_jurisdiction;
#[path = "core/grammars/module.grammar.rs"]
pub(crate) mod placed_grammars_module;
#[path = "core/grammars/name.grammar.rs"]
pub(crate) mod placed_grammars_name;
#[path = "core/grammars/name.marker.grammar.rs"]
pub(crate) mod placed_grammars_name_marker;
#[path = "core/grammars/placement.grammar.rs"]
pub(crate) mod placed_grammars_placement;
#[path = "runtime/grammars/taxonomy.grammar.rs"]
pub(crate) mod placed_grammars_taxonomy;
#[path = "core/grammars/walk.grammar.rs"]
pub(crate) mod placed_grammars_walk;
#[path = "core/grammars/word.grammar.rs"]
pub(crate) mod placed_grammars_word;
#[path = "core/hashing/digest.hashing.rs"]
pub(crate) mod placed_hashing_digest;
#[path = "core/lexers/rust.lexer.rs"]
pub(crate) mod placed_lexers_rust;
#[path = "runtime/readers/cargo.reader.rs"]
pub(crate) mod placed_readers_cargo;
#[path = "runtime/readers/cargo.lock.reader.rs"]
pub(crate) mod placed_readers_cargo_lock;
#[path = "runtime/readers/file.reader.rs"]
pub(crate) mod placed_readers_file;
#[path = "runtime/readers/json.reader.rs"]
pub(crate) mod placed_readers_json;
#[path = "runtime/readers/module.reader.rs"]
pub(crate) mod placed_readers_module;
#[path = "runtime/readers/source.reader.rs"]
pub(crate) mod placed_readers_source;
#[path = "runtime/readers/thread.reader.rs"]
pub(crate) mod placed_readers_thread;
#[path = "runtime/resolvers/allowance.resolver.rs"]
pub(crate) mod placed_resolvers_allowance;
#[path = "core/resolvers/composition.resolver.rs"]
pub(crate) mod placed_resolvers_composition;
#[path = "runtime/resolvers/declaration.resolver.rs"]
pub(crate) mod placed_resolvers_declaration;
#[path = "runtime/resolvers/device.resolver.rs"]
pub(crate) mod placed_resolvers_device;
#[path = "runtime/resolvers/history.resolver.rs"]
pub(crate) mod placed_resolvers_history;
#[path = "runtime/resolvers/path.resolver.rs"]
pub(crate) mod placed_resolvers_path;
#[path = "runtime/resolvers/project.resolver.rs"]
pub(crate) mod placed_resolvers_project;
#[path = "runtime/resolvers/scratch.resolver.rs"]
pub(crate) mod placed_resolvers_scratch;
#[path = "core/resolvers/setting.resolver.rs"]
pub(crate) mod placed_resolvers_setting;
#[path = "core/resolvers/setting.scope.resolver.rs"]
pub(crate) mod placed_resolvers_setting_scope;
#[path = "runtime/resolvers/store.resolver.rs"]
pub(crate) mod placed_resolvers_store;
#[path = "runtime/resolvers/taxonomy.resolver.rs"]
pub(crate) mod placed_resolvers_taxonomy;
#[path = "core/types/concern.types.rs"]
pub(crate) mod placed_types_concern;
#[path = "core/types/device.types.rs"]
pub(crate) mod placed_types_device;
#[path = "core/types/dialect.types.rs"]
pub(crate) mod placed_types_dialect;
#[path = "core/types/exempt.types.rs"]
pub(crate) mod placed_types_exempt;
#[path = "core/types/fault.types.rs"]
pub(crate) mod placed_types_fault;
#[path = "core/types/grammar.types.rs"]
pub(crate) mod placed_types_grammar;
#[path = "core/types/module.types.rs"]
pub(crate) mod placed_types_module;
#[path = "core/types/name.types.rs"]
pub(crate) mod placed_types_name;
#[path = "core/types/path.types.rs"]
pub(crate) mod placed_types_path;
#[path = "core/types/rust.types.rs"]
pub(crate) mod placed_types_rust;
#[path = "core/types/source.types.rs"]
pub(crate) mod placed_types_source;
#[path = "core/types/store.types.rs"]
pub(crate) mod placed_types_store;
#[path = "core/types/taxonomy.types.rs"]
pub(crate) mod placed_types_taxonomy;
#[path = "core/types/taxonomy.marker.types.rs"]
pub(crate) mod placed_types_taxonomy_marker;
#[path = "core/types/taxonomy.tool.types.rs"]
pub(crate) mod placed_types_taxonomy_tool;
#[path = "core/types/token.types.rs"]
pub(crate) mod placed_types_token;
#[path = "core/types/version.types.rs"]
pub(crate) mod placed_types_version;
#[path = "runtime/writers/file.writer.rs"]
pub(crate) mod placed_writers_file;
#[path = "runtime/writers/scratch.writer.rs"]
pub(crate) mod placed_writers_scratch;
pub(crate) mod builders {
    pub(crate) use super::placed_builders_digest as digest;
    pub(crate) use super::placed_builders_module as module;
}
pub(crate) mod generators {
    pub(crate) use super::placed_generators_module as module;
    pub(crate) use super::placed_generators_module_root as module_root;
    pub(crate) use super::placed_generators_reference as reference;
}
pub(crate) mod grammars {
    pub(crate) use super::placed_grammars_concern as concern;
    pub(crate) use super::placed_grammars_dialect as dialect;
    pub(crate) use super::placed_grammars_jurisdiction as jurisdiction;
    pub(crate) use super::placed_grammars_module as module;
    pub(crate) use super::placed_grammars_name as name;
    pub(crate) use super::placed_grammars_name_marker as name_marker;
    pub(crate) use super::placed_grammars_placement as placement;
    pub(crate) use super::placed_grammars_taxonomy as taxonomy;
    pub(crate) use super::placed_grammars_walk as walk;
    pub(crate) use super::placed_grammars_word as word;
}
pub(crate) mod hashing {
    pub(crate) use super::placed_hashing_digest as digest;
}
pub(crate) mod lexers {
    pub(crate) use super::placed_lexers_rust as rust;
}
pub(crate) mod readers {
    pub(crate) use super::placed_readers_cargo as cargo;
    pub(crate) use super::placed_readers_cargo_lock as cargo_lock;
    pub(crate) use super::placed_readers_file as file;
    pub(crate) use super::placed_readers_json as json;
    pub(crate) use super::placed_readers_module as module;
    pub(crate) use super::placed_readers_source as source;
    pub(crate) use super::placed_readers_thread as thread;
}
pub(crate) mod resolvers {
    pub(crate) use super::placed_resolvers_composition as composition;
    pub(crate) use super::placed_resolvers_declaration as declaration;
    pub(crate) use super::placed_resolvers_device as device;
    pub(crate) use super::placed_resolvers_path as path;
    pub(crate) use super::placed_resolvers_project as project;
    pub(crate) use super::placed_resolvers_scratch as scratch;
    pub(crate) use super::placed_resolvers_setting as setting;
    pub(crate) use super::placed_resolvers_setting_scope as setting_scope;
    pub(crate) use super::placed_resolvers_taxonomy as taxonomy;
}
pub(crate) mod types {
    pub(crate) use super::placed_types_concern as concern;
    pub(crate) use super::placed_types_device as device;
    pub(crate) use super::placed_types_dialect as dialect;
    pub(crate) use super::placed_types_exempt as exempt;
    pub(crate) use super::placed_types_fault as fault;
    pub(crate) use super::placed_types_grammar as grammar;
    pub(crate) use super::placed_types_module as module;
    pub(crate) use super::placed_types_name as name;
    pub(crate) use super::placed_types_path as path;
    pub(crate) use super::placed_types_rust as rust;
    pub(crate) use super::placed_types_source as source;
    pub(crate) use super::placed_types_store as store;
    pub(crate) use super::placed_types_taxonomy as taxonomy;
    pub(crate) use super::placed_types_token as token;
    pub(crate) use super::placed_types_version as version;
}
pub(crate) mod writers {
    pub(crate) use super::placed_writers_file as file;
    pub(crate) use super::placed_writers_scratch as scratch;
}
pub use crate::builders::digest::stamp;
pub use crate::builders::module::build;
pub use crate::generators::module::Rendering;
pub use crate::generators::module::render;
pub use crate::generators::reference::References;
pub use crate::generators::reference::walked;
pub use crate::grammars::jurisdiction::covered;
pub use crate::grammars::module::code_only;
pub use crate::grammars::module::named_modules;
pub use crate::grammars::module::split_tests;
pub use crate::grammars::name::FileName;
pub use crate::grammars::name::NameError;
pub use crate::grammars::name::parse_in;
pub use crate::grammars::name_marker::generated as generated_name;
pub use crate::grammars::placement::Placed;
pub use crate::grammars::placement::PlacementError;
pub use crate::grammars::placement::place;
pub use crate::grammars::placement::tested;
pub use crate::grammars::taxonomy::faults as taxonomy_faults;
pub use crate::grammars::taxonomy::load as load_taxonomy;
pub use crate::grammars::taxonomy::upgrade_faults;
pub use crate::hashing::digest::digest;
pub use crate::hashing::digest::hex;
pub use crate::lexers::rust::scan as scan_rust;
pub use crate::readers::cargo::Base as DependencyBase;
pub use crate::readers::cargo::Dependency as CargoDependency;
pub use crate::readers::cargo::Entry as CargoEntry;
pub use crate::readers::cargo::Section as CargoSection;
pub use crate::readers::cargo::array as cargo_array;
pub use crate::readers::cargo::dependencies as cargo_dependencies;
pub use crate::readers::cargo::members as cargo_members;
pub use crate::readers::cargo::sections as cargo_sections;
pub use crate::readers::cargo::workspace_paths as cargo_workspace_paths;
pub use crate::readers::cargo_lock::Locked;
pub use crate::readers::cargo_lock::Package as LockedPackage;
pub use crate::readers::cargo_lock::locked;
pub use crate::readers::cargo_lock::packages as registry_packages;
pub use crate::readers::cargo_lock::reached;
pub use crate::readers::file::present as read_present;
pub use crate::readers::file::real as real_path;
pub use crate::readers::file::running as read_running;
pub use crate::readers::file::same as same_path;
pub use crate::readers::file::text as read_text;
pub use crate::readers::json::ReadError;
pub use crate::readers::json::STAGES;
pub use crate::readers::json::Staged;
pub use crate::readers::json::read as read_json;
pub use crate::readers::json::text as json_text;
pub use crate::readers::module::DiscoveryError;
pub use crate::readers::module::discover;
pub use crate::readers::module::repeated_ids;
pub use crate::readers::source::marked as sources_marked;
pub use crate::readers::source::stands as sources_stand;
pub use crate::readers::thread::children;
pub use crate::readers::thread::exiting as thread_exiting;
pub use crate::readers::thread::threads;
pub use crate::resolvers::composition::beside as extend_taxonomy;
pub use crate::resolvers::composition::onto as join_taxonomy;
pub use crate::resolvers::declaration::Join;
pub use crate::resolvers::declaration::NAME;
pub use crate::resolvers::declaration::Parts;
pub use crate::resolvers::declaration::Shipped;
pub use crate::resolvers::device::named as device_named;
pub use crate::resolvers::path::DECLARATION;
pub use crate::resolvers::path::LIBRARY;
pub use crate::resolvers::path::PathKey;
pub use crate::resolvers::path::Paths;
pub use crate::resolvers::path::RUNNING_PROGRAM;
pub use crate::resolvers::path::SCRATCH_FILE;
pub use crate::resolvers::path::SCRATCH_FOLDER;
pub use crate::resolvers::path::SCRATCH_LINK;
pub use crate::resolvers::path::SESSIONS;
pub use crate::resolvers::path::THREADS;
pub use crate::resolvers::path::anchor;
pub use crate::resolvers::path::workspace;
pub use crate::resolvers::project::kinds_of;
pub use crate::resolvers::taxonomy::FOREIGN_BASE;
pub use crate::resolvers::taxonomy::project as load_project;
pub use crate::types::concern::Concern;
pub use crate::types::concern::ConcernRole;
pub use crate::types::concern::Container;
pub use crate::types::concern::Ecosystems;
pub use crate::types::concern::EffectSign;
pub use crate::types::concern::Form;
pub use crate::types::concern::Import;
pub use crate::types::concern::LanguageSign;
pub use crate::types::concern::ManagerSign;
pub use crate::types::concern::MarkerFolder;
pub use crate::types::concern::Mirror;
pub use crate::types::concern::ReferenceForm;
pub use crate::types::concern::ReferenceSign;
pub use crate::types::concern::Registry;
pub use crate::types::concern::RegistryData;
pub use crate::types::concern::Resolved;
pub use crate::types::concern::Retired;
pub use crate::types::concern::Root;
pub use crate::types::concern::SubjectFolder;
pub use crate::types::concern::Surface;
pub use crate::types::concern::ToolSign;
pub use crate::types::dialect::Dialect;
pub use crate::types::dialect::Joiner;
pub use crate::types::dialect::LetterCase;
pub use crate::types::dialect::Splitter;
pub use crate::types::dialect::Template;
pub use crate::types::exempt::Exempt;
pub use crate::types::exempt::ExemptMatch;
pub use crate::types::exempt::ExemptScope;
pub use crate::types::exempt::matches_pattern;
pub use crate::types::fault::TaxonomyFault;
pub use crate::types::grammar::Case;
pub use crate::types::grammar::Grammar;
pub use crate::types::grammar::Role;
pub use crate::types::grammar::RootForm;
pub use crate::types::grammar::Scope;
pub use crate::types::grammar::SubjectSlot;
pub use crate::types::grammar::VariantSlot;
pub use crate::types::module::Discovered;
pub use crate::types::name::Fixed;
pub use crate::types::name::Generation;
pub use crate::types::name::Names;
pub use crate::types::name::Refused;
pub use crate::types::path::Bindings;
pub use crate::types::path::Declaration;
pub use crate::types::path::ProjectKind;
pub use crate::types::source::Cursor;
pub use crate::types::store::HarnessState;
pub use crate::types::store::OperationState;
pub use crate::types::store::Store;
pub use crate::types::store::Transactions;
pub use crate::types::taxonomy::Taxonomy;
pub use crate::types::token::Token;
pub use crate::types::version::VERSION;
pub use crate::types::version::Version;
pub use crate::writers::file::sweep as sweep_stale;
pub use crate::writers::file::whole as write_whole;
pub use crate::writers::scratch::Presence;
pub use crate::writers::scratch::SCRATCH;
pub use crate::writers::scratch::Scratch;
pub use crate::writers::scratch::presence;
#[cfg(test)]
#[path = "core/tests/outcome.test.rs"]
pub(crate) mod placed_tests_outcome;
#[cfg(test)]
#[path = "runtime/tests/scratch.test.rs"]
pub(crate) mod placed_tests_scratch;
#[cfg(test)]
#[path = "core/tests/source.test.rs"]
pub(crate) mod placed_tests_source;
#[cfg(test)]
mod tests {
    #[cfg(test)]
    pub(crate) use super::placed_tests_outcome as outcome;
}
