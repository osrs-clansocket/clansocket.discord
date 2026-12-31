use std::path::{Path, PathBuf};

use crate::readers::source::{mark, sources};
use crate::resolvers::path::anchor;

const MANIFEST_DIR: &str = "CARGO_MANIFEST_DIR";
const PACKAGE: &str = "CARGO_PKG_NAME";

fn variable(name: &str) -> Result<String, String> {
    std::env::var(name).map_err(|_| format!("{name} is not set by cargo"))
}

fn stamped(key: &str) -> Result<Vec<PathBuf>, String> {
    let (manifest, package) = (variable(MANIFEST_DIR)?, variable(PACKAGE)?);
    let root = anchor(Path::new(&manifest))
        .ok_or_else(|| "no folder above the crate holds the paths declaration".to_string())?;
    let held = sources(root, &package)?;
    println!("cargo::rustc-env={key}={}", mark(&package, &held));
    Ok(held.watched)
}

pub fn stamp(key: &str) {
    match stamped(key) {
        Ok(watched) => {
            for path in watched {
                println!("cargo::rerun-if-changed={}", path.display());
            }
        }
        Err(error) => println!("cargo::error={error}"),
    }
}
