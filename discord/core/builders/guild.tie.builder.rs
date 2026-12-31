use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Map, Value, json};

use crate::builders::guild::Making;
use crate::builders::tie::{proposed, right};
use crate::converters::guild::{named, rows, word};
use crate::types::guild::{CATEGORIES, CHANNELS, Named, Row};

const HELD: &str = "permission_overwrites";
const PERMISSIONS: &str = "permissions";
const CHANNEL: &str = "channel";
const TARGET: &str = "target";
const ID: &str = "id";
const NAME: &str = "name";

fn text<'held>(row: &'held Value, key: &str) -> Option<&'held str> {
    row.get(key)?.as_str()
}

impl Making<'_> {
    fn is_channel(&self, name: &str) -> bool {
        let is_named = |row: &Named<'_>| row.table == CHANNELS && word(row.row, "ref") == name;
        self.reference(CHANNELS, name).is_some() || named(self.file).iter().any(is_named)
    }

    fn rights(&mut self, names: &[&str], id: &str) -> Vec<Map<String, Value>> {
        let mut found = Vec::new();
        let file = self.file;
        for (at, row) in rows(file, PERMISSIONS).iter().enumerate() {
            let Some(row) = row.as_object() else { continue };
            if !names.contains(&word(row, CHANNEL)) {
                continue;
            }
            let (path, name) = (format!("{PERMISSIONS}[{at}]"), word(row, "role"));
            let Some(role) = self.role(name) else {
                self.faults.push(format!("{path}: no role is {name:?}"));
                continue;
            };
            let made = right(self.kinds, self.layout, row, (id, &role));
            found.extend(self.admitted(&path, made));
        }
        found
    }

    pub(crate) fn born_with(
        &mut self,
        (table, name): (&str, &str),
        id: &str,
        former: Option<&Row<'_>>,
    ) -> Option<(String, Value)> {
        if table != CHANNELS && table != CATEGORIES {
            return None;
        }
        let held = former.and_then(|row| row.held.get(HELD)?.as_array());
        let held = held.into_iter().flatten();
        let held = held.filter_map(|row| Some((text(row, ID)?.to_string(), row.clone())));
        let mut rights: BTreeMap<String, Value> = held.collect();
        let old = former.map_or(name, |row| row.text(ID));
        let is_shared = table == CATEGORIES && self.is_channel(name);
        let names: &[&str] = if is_shared { &[] } else { &[name, old] };
        for mut right in self.rights(names, id) {
            right.remove(CHANNEL);
            let target = right.remove(TARGET).unwrap_or_default();
            let place = target.as_str().unwrap_or_default().to_string();
            right.insert(ID.to_string(), target);
            rights.insert(place, Value::Object(right));
        }
        let rights: Vec<Value> = rights.into_values().collect();
        (!rights.is_empty()).then(|| (HELD.to_string(), json!(rights)))
    }

    fn names(&self, table: &str, id: &str) -> Vec<String> {
        let refs = self.refs.get(table).into_iter().flatten();
        let is_own = |name: &str| table == CHANNELS || !self.is_channel(name);
        let refs = refs.filter(|(name, held)| *held == id && is_own(name));
        let refs = refs.map(|(name, _)| name.clone());
        refs.chain([id.to_string()]).collect()
    }

    fn righted(&mut self, row: &Row<'_>, names: &[String]) {
        let id = row.text(ID);
        let names: Vec<&str> = names.iter().map(String::as_str).collect();
        let held = row.held.get(HELD).and_then(Value::as_array);
        let held = held.map_or_default(Vec::as_slice);
        let ids = held.iter().filter_map(|right| text(right, ID));
        let mut beside: BTreeSet<&str> = ids.collect();
        let known = held.iter().rev().map(|right| (text(right, ID), right));
        let known: BTreeMap<Option<&str>, &Value> = known.collect();
        let kinds = self.kinds;
        let Some(tie) = kinds.tied(&self.layout.right) else {
            return;
        };
        for values in self.rights(&names, id) {
            let target = values.get(TARGET).and_then(Value::as_str);
            let former = known.get(&target).copied();
            beside.remove(target.unwrap_or_default());
            let keys = kinds
                .rows(&tie.fields)
                .filter_map(|field| field.key.clone());
            let former = former.map(|right| {
                let rows = keys.filter_map(|key| Some((key.clone(), right.get(&key)?.clone())));
                rows.collect::<Map<String, Value>>()
            });
            if let Some(made) = proposed(kinds, tie, true, &values, former.as_ref()) {
                let at = self.push(made, BTreeSet::new(), (None, None));
                self.tied.entry(id.to_string()).or_default().insert(at);
            }
        }
        if names.len() > 1 && !beside.is_empty() {
            let beside: Vec<&str> = beside.into_iter().collect();
            let (name, beside) = (row.text(NAME), beside.join(", "));
            let says = format!("{name} keeps the rights of {beside}. The file names none of them");
            self.done.notes.push(says);
        }
    }

    pub(crate) fn rights_on(&mut self, table: &str) {
        let live = self.live;
        for row in live.rows(table) {
            if !self.follows.contains_key(row.text(ID)) {
                let names = self.names(table, row.text(ID));
                self.righted(row, &names);
            }
        }
    }

    pub(crate) fn unplaced(&mut self) {
        for (at, row) in rows(self.file, PERMISSIONS).iter().enumerate() {
            let name = text(row, CHANNEL).unwrap_or_default();
            if self.standing(name).is_none() {
                let says = format!("{PERMISSIONS}[{at}]: no channel is {name:?}");
                self.faults.push(says);
            }
        }
    }
}
