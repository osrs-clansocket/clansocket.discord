use serde::Deserialize;
use serde_json::{Map, Value};

use crate::converters::guild::is_note;
use crate::converters::identity::identity;
use crate::types::notice::Brand;
use crate::validators::guild::{Checking, FILE};

const NESTED: [&str; 7] = [
    "policy",
    "brand",
    "brand/colors",
    "brand/footer",
    "brand/author",
    "delete",
    "onboarding",
];
const LISTS: [&str; 9] = [
    "roles",
    "categories",
    "rootChannels",
    "permissions",
    "messages",
    "webhooks",
    "delete/channels",
    "delete/categories",
    "delete/roles",
];
const CHOICES: [&str; 2] = ["keep", "delete"];

fn is_identity(row: &Value) -> bool {
    row.as_str().and_then(identity).is_some()
}

impl Checking<'_> {
    fn lists(&mut self, file: &Value) {
        for list in LISTS {
            let is_ids = list.contains('/');
            let is_fit = |row: &Value| {
                if is_ids {
                    is_identity(row)
                } else {
                    row.is_object()
                }
            };
            let rows = file.pointer(&format!("/{list}")).map(Value::as_array);
            let is_whole = |rows: &Vec<Value>| rows.iter().all(is_fit);
            if rows.is_some_and(|rows| !rows.is_some_and(is_whole)) {
                let what = if is_ids { "ids" } else { "objects" };
                self.faults.push(format!("{list}: it is no list of {what}"));
            }
        }
    }

    fn policy(&mut self, file: &Value) {
        let policy = file.get("policy").and_then(Value::as_object);
        let rows = policy.into_iter().flatten();
        for (key, value) in rows.filter(|(key, _)| !is_note(key)) {
            if !value.as_str().is_some_and(|word| CHOICES.contains(&word)) {
                self.faults
                    .push(format!("policy.{key}: it takes keep or delete"));
            }
        }
    }

    pub(crate) fn whole(&mut self, file: &Value) {
        let empty = Map::new();
        self.keys(FILE, file.as_object().unwrap_or(&empty), &self.own(FILE));
        for table in NESTED {
            match file.pointer(&format!("/{table}")) {
                Some(Value::Object(row)) => self.keys(table, row, &self.own(table)),
                None | Some(Value::Null) => {}
                Some(_) => self.faults.push(format!("{table}: it is no object")),
            }
        }
        self.lists(file);
        let brand = file.get("brand").filter(|brand| brand.is_object());
        if let Some(Err(error)) = brand.map(Brand::deserialize) {
            self.faults.push(format!("brand: {error}"));
        }
        self.policy(file);
    }
}
