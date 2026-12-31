use std::path::Path;

use serde_json::Value;

use crate::readers::file::filed;
use crate::types::fault::Fault;
use crate::types::notice::Brand;

const BRAND: &str = "brand";
const PLACES: [&str; 3] = [
    "guild.declaration.json",
    "core/declarations/guild.declaration.json",
    "brand.json",
];
const PARTS: [&str; 3] = ["colors", "footer", "author"];

fn of(path: &str) -> Result<Option<Brand>, Fault> {
    let mut file = filed(path)?;
    let is_bare = PARTS.iter().any(|key| file.get(key).is_some());
    let brand = match file.get_mut(BRAND).map(Value::take) {
        Some(brand) if brand.is_object() => brand,
        _ if is_bare => file,
        _ => return Ok(None),
    };
    let brand = serde_json::from_value(brand).map_err(|error| Fault::Unread {
        name: format!("the brand in {path}"),
        reason: error.to_string(),
    })?;
    Ok(Some(brand))
}

pub fn read(beside: &Path, path: Option<&str>) -> Result<Brand, Fault> {
    if let Some(path) = path {
        return of(path)?.ok_or_else(|| Fault::Unread {
            name: format!("the brand in {path}"),
            reason: "it holds no brand".to_string(),
        });
    }
    for place in PLACES {
        let place = beside.join(place);
        if place.is_file()
            && let Some(brand) = of(&place.to_string_lossy())?
        {
            return Ok(brand);
        }
    }
    Ok(Brand::default())
}
