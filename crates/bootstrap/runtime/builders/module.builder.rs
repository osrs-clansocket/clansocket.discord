use std::ffi::OsStr;
use std::path::{Path, PathBuf};

use crate::generators::module;
use crate::readers::module::discover;
use crate::resolvers::path::{GENERATED_MODULES, Paths, anchor};
use crate::resolvers::taxonomy;
use crate::writers::file;

const OUT_DIR: &str = "OUT_DIR";
const MANIFEST_DIR: &str = "CARGO_MANIFEST_DIR";
const SEPARATOR: &str = "/";

fn generate_into(
    root: &Path,
    member: Option<&str>,
    output: &Path,
    key: &str,
) -> Result<Vec<PathBuf>, String> {
    let paths = Paths::load(root).map_err(|error| error.to_string())?;
    let taxonomy = taxonomy::project(&paths).map_err(|error| error.to_string())?;
    let discovered = discover(&paths, &taxonomy, member).map_err(|error| error.to_string())?;
    let declared = member.and_then(|folder| taxonomy.root_named(folder));
    let generated = output.join(GENERATED_MODULES);
    file::whole(
        &generated,
        &module::render(
            &taxonomy,
            &discovered,
            module::Rendering::Included,
            declared,
        ),
    )?;
    println!("cargo::rustc-env={key}={}", generated.display());
    let mut watched = vec![root.join(paths.source_of(member))];
    if let Some(fixtures) = paths.fixtures() {
        let base = member.map_or_else(|| root.to_path_buf(), |inner| root.join(inner));
        watched.push(base.join(fixtures));
    }
    let declarations = taxonomy::sources(&paths).map_err(|error| error.to_string())?;
    watched.extend(
        declarations
            .iter()
            .filter_map(|declaration| declaration.parent())
            .map(Path::to_path_buf),
    );
    Ok(watched)
}

pub fn build(key: &str) {
    let Some(manifest) = std::env::var_os(MANIFEST_DIR) else {
        println!("cargo::error={MANIFEST_DIR} is not set by cargo");
        return;
    };
    let crate_folder = Path::new(&manifest);
    let Some(workspace) = anchor(crate_folder) else {
        println!("cargo::error=no folder above the crate holds the paths declaration");
        return;
    };
    let member = crate_folder.strip_prefix(workspace).ok().and_then(declared);
    generate(workspace, member.as_deref(), key);
}

fn declared(folder: &Path) -> Option<String> {
    let parts: Option<Vec<&str>> = folder.iter().map(OsStr::to_str).collect();
    parts.map(|parts| parts.join(SEPARATOR))
}

fn generate(root: &Path, member: Option<&str>, key: &str) {
    let Some(output) = std::env::var_os(OUT_DIR) else {
        println!("cargo::error={OUT_DIR} is not set by cargo");
        return;
    };
    match generate_into(root, member, Path::new(&output), key) {
        Ok(watched) => {
            for path in watched {
                println!("cargo::rerun-if-changed={}", path.display());
            }
        }
        Err(error) => println!("cargo::error={error}"),
    }
}
