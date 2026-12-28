use std::collections::{BTreeMap, BTreeSet};

use serde::Deserialize;
use serde_json::{Map, Value};

use crate::converters::field::converted;
use crate::converters::guild::{is_note, named, right, rows, word, worded};
use crate::converters::identity::identity;
use crate::types::field::Form;
use crate::types::guild::{
    CATEGORIES, CHANNELS, Command, EVERYONE, Layout, MESSAGES, Named, ROLES, Refs, SERVER, WEBHOOKS,
};
use crate::types::kind::{Kind, Kinds};
use crate::types::notice::Brand;

const FILE: &str = "file";
const MODE: &str = "mode";
const REF: &str = "ref";
const CHANNEL: &str = "channel";
const TYPE: &str = "type";
const KEY: &str = "idempotencyKey";
const PERMISSIONS: &str = "permissions";
const ANY: &str = "10000000000000000";
const NESTED: [&str; 7] = [
    "policy",
    "brand",
    "brand/colors",
    "brand/footer",
    "brand/author",
    "delete",
    "onboarding",
];
const LISTS: [&str; 8] = [
    "roles",
    "categories",
    "rootChannels",
    "permissions",
    "messages",
    "webhooks",
    "delete/channels",
    "delete/categories",
];
const CONTENT: [&str; 3] = ["content", "embed", "components"];
const CHOICES: [&str; 2] = ["keep", "delete"];

struct Checking<'held> {
    kinds: &'held Kinds,
    layout: &'held Layout,
    refs: BTreeMap<&'static str, BTreeSet<String>>,
    faults: Vec<String>,
}

impl<'held> Checking<'held> {
    fn keys(&mut self, path: &str, row: &Map<String, Value>, known: &BTreeSet<&str>) {
        let is_unknown = |key: &&String| !is_note(key) && !known.contains(key.as_str());
        for key in row.keys().filter(is_unknown) {
            let known: Vec<&str> = known.iter().copied().collect();
            let known = known.join(", ");
            self.faults.push(format!("{path}: {key} is no key. The keys: {known}"));
        }
    }

    fn own(&self, table: &str) -> BTreeSet<&'held str> {
        let layout = self.layout;
        layout.keys(table).iter().map(String::as_str).collect()
    }

    fn values(&mut self, path: &str, kind: &Kind, row: &Map<String, Value>, own: &[String]) {
        let kinds = self.kinds;
        let words = worded(kinds, kind, row, own);
        for field in kinds.fields_of(kind) {
            let word = words.get(&field.name);
            let Some(word) = word.filter(|_| field.form != Form::Picture) else {
                continue;
            };
            if let Err(fault) = converted(field, word, None, &kinds.rights) {
                self.faults.push(format!("{path}: {fault}"));
            }
        }
    }

    fn known(&self, kind: &'held Kind, table: &str) -> BTreeSet<&'held str> {
        let is_plain = |form: &Form| table == SERVER || *form != Form::Picture;
        let fields = self.kinds.fields_of(kind);
        let fields = fields.filter(|field| is_plain(&field.form));
        let fields = fields.map(|field| field.name.as_str());
        self.own(table).into_iter().chain(fields).collect()
    }

    fn row(&mut self, named: &Named<'_>) {
        let (table, path, row) = (named.table, &named.path, named.row);
        let asked = word(row, TYPE);
        let kind = if table == CHANNELS && !asked.is_empty() {
            self.kinds.named(asked).filter(|kind| kind.noun == CHANNEL)
        } else {
            self.layout.kind_of(self.kinds, table)
        };
        let Some(kind) = kind else {
            self.faults.push(format!("{path}: no channel is a {asked:?}"));
            return;
        };
        let mut known = self.known(kind, table);
        if table == CHANNELS && asked.is_empty() {
            let alike = self.kinds.rows.iter().filter(|other| other.noun == kind.noun);
            known.extend(alike.flat_map(|kind| self.known(kind, table)));
        }
        self.keys(path, row, &known);
        self.values(path, kind, row, self.layout.keys(table));
        for key in [REF, "name"] {
            if word(row, key).is_empty() {
                self.faults.push(format!("{path}: it needs {key}"));
            }
        }
        let id = row.get("id").filter(|id| !id.is_null());
        if id.is_some_and(|id| id.as_str().and_then(identity).is_none()) {
            self.faults.push(format!("{path}: its id is no id"));
        }
        let name = word(row, REF).to_string();
        let seen = self.refs.entry(table).or_default();
        if !name.is_empty() && !seen.insert(name.clone()) {
            self.faults.push(format!("{path}: the ref {name} stands twice"));
        }
    }

    fn placed(&mut self, path: &str, tables: &[&str], name: &str) {
        let mut sets = tables.iter().filter_map(|table| self.refs.get(table));
        if identity(name).is_none() && !sets.any(|set| set.contains(name)) {
            let tables = tables.join(" or ");
            self.faults.push(format!("{path}: no one of {tables} has the ref {name:?}"));
        }
    }

    fn permissions(&mut self, file: &Value) {
        for (at, row) in rows(file, PERMISSIONS).iter().enumerate() {
            let path = format!("{PERMISSIONS}[{at}]");
            let Some(row) = row.as_object() else { continue };
            self.keys(&path, row, &self.own(PERMISSIONS));
            self.placed(&path, &[CHANNELS, CATEGORIES], word(row, CHANNEL));
            self.placed(&path, &[ROLES], word(row, "role"));
            if let Err(faults) = right(self.kinds, self.layout, row, (ANY, ANY)) {
                let faults = faults.iter().map(|fault| format!("{path}: {fault}"));
                self.faults.extend(faults);
            }
        }
    }

    fn messages(&mut self, file: &Value) {
        let kind = self.layout.kind_of(self.kinds, MESSAGES);
        let mut seen = BTreeSet::new();
        for (at, row) in rows(file, MESSAGES).iter().enumerate() {
            let path = format!("{MESSAGES}[{at}]");
            let (Some(row), Some(kind)) = (row.as_object(), kind) else {
                continue;
            };
            let own = self.own(MESSAGES).into_iter().chain(CONTENT);
            self.keys(&path, row, &own.collect());
            self.placed(&path, &[CHANNELS], word(row, CHANNEL));
            self.values(&path, kind, row, self.layout.keys(MESSAGES));
            if !CONTENT.iter().any(|key| row.contains_key(*key)) {
                let content = CONTENT.join(", ");
                self.faults.push(format!("{path}: it needs one of {content}"));
            }
            let key = (word(row, CHANNEL), word(row, KEY));
            if key.1.is_empty() || !seen.insert(key) {
                self.faults.push(format!("{path}: it needs a {KEY} of its own"));
            }
        }
    }

    fn whole(&mut self, file: &Value) {
        let empty = Map::new();
        self.keys(FILE, file.as_object().unwrap_or(&empty), &self.own(FILE));
        for table in NESTED {
            match file.pointer(&format!("/{table}")) {
                Some(Value::Object(row)) => self.keys(table, row, &self.own(table)),
                None | Some(Value::Null) => {}
                Some(_) => self.faults.push(format!("{table}: it is no object")),
            }
        }
        for list in LISTS.into_iter().chain(["delete/roles"]) {
            let value = file.pointer(&format!("/{list}"));
            let rows = value.map(Value::as_array);
            let is_id = |row: &Value| row.as_str().and_then(identity).is_some();
            let is_ids = list.contains('/');
            let is_whole = |rows: &Vec<Value>| {
                let mut rows = rows.iter();
                rows.all(|row| if is_ids { is_id(row) } else { row.is_object() })
            };
            if rows.is_some_and(|rows| !rows.is_some_and(is_whole)) {
                let what = if is_ids { "ids" } else { "objects" };
                self.faults.push(format!("{list}: it is no list of {what}"));
            }
        }
        let brand = file.get("brand").filter(|brand| brand.is_object());
        if let Some(Err(error)) = brand.map(Brand::deserialize) {
            self.faults.push(format!("brand: {error}"));
        }
        let policy = file.get("policy").and_then(Value::as_object);
        for (key, value) in policy.into_iter().flatten().filter(|(key, _)| !is_note(key)) {
            if !value.as_str().is_some_and(|word| CHOICES.contains(&word)) {
                self.faults.push(format!("policy.{key}: it takes keep or delete"));
            }
        }
    }
}

pub(crate) fn refused(
    (kinds, layout): (&Kinds, &Layout),
    command: &Command,
    (file, refs): (&Value, &Refs),
) -> Vec<String> {
    if !file.is_object() {
        return vec![format!("the {FILE} is no object")];
    }
    let mode = file.get(MODE).filter(|mode| !mode.is_null());
    let mode = mode.map_or(String::new(), |mode| mode.as_str().unwrap_or("?").to_string());
    let mut checking = Checking {
        kinds,
        layout,
        refs: BTreeMap::from([(ROLES, BTreeSet::from([EVERYONE.to_string()]))]),
        faults: Vec::new(),
    };
    if !command.takes.contains(&mode) {
        let takers = layout.commands.iter().filter(|other| other.takes.contains(&mode));
        let takers: Vec<&str> = takers.map(|other| other.name.as_str()).collect();
        let (name, takers) = (&command.name, takers.join(", "));
        let says = format!("{name} takes no file of the mode {mode:?}. Its command: {takers}");
        checking.faults.push(says);
    }
    checking.whole(file);
    if let Some(row) = file.get(SERVER).filter(|row| !row.is_null()) {
        let empty = Map::new();
        let row = row.as_object().unwrap_or(&empty);
        if let Some(kind) = layout.kind_of(kinds, SERVER) {
            checking.keys(SERVER, row, &checking.known(kind, SERVER));
            checking.values(SERVER, kind, row, &[]);
        }
    }
    let rows = named(file);
    for named in &rows {
        checking.row(named);
        let name = word(named.row, REF);
        let is_kept = refs.get(named.table).is_some_and(|refs| refs.contains_key(name));
        let is_new = named.row.get("_new") == Some(&Value::Bool(true));
        if command.known && is_new == is_kept {
            let says = if is_new { "is kept already" } else { "is not kept. _new makes it" };
            checking.faults.push(format!("{}: the ref {name:?} {says}", named.path));
        }
    }
    for table in [ROLES, CATEGORIES, CHANNELS] {
        let kept = refs.get(table).into_iter().flat_map(BTreeMap::keys).cloned();
        checking.refs.entry(table).or_default().extend(kept);
    }
    for named in rows.iter().filter(|named| named.table == WEBHOOKS) {
        checking.placed(&named.path, &[CHANNELS], word(named.row, CHANNEL));
    }
    checking.permissions(file);
    checking.messages(file);
    checking.faults
}
