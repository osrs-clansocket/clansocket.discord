use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Map, Value};

use crate::builders::tie::right;
use crate::converters::field::converted;
use crate::converters::guild::{named, rows, word};
use crate::converters::identity::identity;
use crate::converters::kind::{is_note, worded};
use crate::types::field::Form;
use crate::types::guild::{
    CATEGORIES, CHANNELS, Command, EVERYONE, Layout, MESSAGES, Named, ROLES, Refs, SERVER, WEBHOOKS,
};
use crate::types::kind::{Kind, Kinds};

pub(crate) const FILE: &str = "file";
const MODE: &str = "mode";
const REF: &str = "ref";
const CHANNEL: &str = "channel";
const TYPE: &str = "type";
const KEY: &str = "idempotencyKey";
const PERMISSIONS: &str = "permissions";
const ANY: &str = "10000000000000000";
const CONTENT: [&str; 3] = ["content", "embed", "components"];

pub(crate) struct Checking<'held> {
    kinds: &'held Kinds,
    layout: &'held Layout,
    refs: BTreeMap<&'static str, BTreeSet<String>>,
    pub(crate) faults: Vec<String>,
}

impl<'held> Checking<'held> {
    pub(crate) fn keys(&mut self, path: &str, row: &Map<String, Value>, known: &BTreeSet<&str>) {
        let is_unknown = |key: &&String| !is_note(key) && !known.contains(key.as_str());
        for key in row.keys().filter(is_unknown) {
            let known: Vec<&str> = known.iter().copied().collect();
            let known = known.join(", ");
            self.faults
                .push(format!("{path}: {key} is no key. The keys: {known}"));
        }
    }

    pub(crate) fn own(&self, table: &str) -> BTreeSet<&'held str> {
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
            self.faults
                .push(format!("{path}: no channel is a {asked:?}"));
            return;
        };
        let mut known = self.known(kind, table);
        if table == CHANNELS && asked.is_empty() {
            let alike = self
                .kinds
                .rows
                .iter()
                .filter(|other| other.noun == kind.noun);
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
            self.faults
                .push(format!("{path}: the ref {name} stands twice"));
        }
    }

    fn placed(&mut self, path: &str, tables: &[&str], name: &str) {
        let mut sets = tables.iter().filter_map(|table| self.refs.get(table));
        if identity(name).is_none() && !sets.any(|set| set.contains(name)) {
            let tables = tables.join(" or ");
            self.faults
                .push(format!("{path}: no one of {tables} has the ref {name:?}"));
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
                self.faults
                    .push(format!("{path}: it needs one of {content}"));
            }
            let key = (word(row, CHANNEL), word(row, KEY));
            if key.1.is_empty() || !seen.insert(key) {
                self.faults
                    .push(format!("{path}: it needs a {KEY} of its own"));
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
    let mode = mode.map_or(String::new(), |mode| {
        mode.as_str().unwrap_or("?").to_string()
    });
    let mut checking = Checking {
        kinds,
        layout,
        refs: BTreeMap::from([(ROLES, BTreeSet::from([EVERYONE.to_string()]))]),
        faults: Vec::new(),
    };
    if !command.takes.contains(&mode) {
        let takers = layout
            .commands
            .iter()
            .filter(|other| other.takes.contains(&mode));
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
        let is_kept = refs
            .get(named.table)
            .is_some_and(|refs| refs.contains_key(name));
        let is_new = named.row.get("_new") == Some(&Value::Bool(true));
        if command.known && is_new == is_kept {
            let says = if is_new {
                "is kept already"
            } else {
                "is not kept. _new makes it"
            };
            checking
                .faults
                .push(format!("{}: the ref {name:?} {says}", named.path));
        }
    }
    for table in [ROLES, CATEGORIES, CHANNELS] {
        let kept = refs
            .get(table)
            .into_iter()
            .flat_map(BTreeMap::keys)
            .cloned();
        checking.refs.entry(table).or_default().extend(kept);
    }
    for named in rows.iter().filter(|named| named.table == WEBHOOKS) {
        checking.placed(&named.path, &[CHANNELS], word(named.row, CHANNEL));
    }
    checking.permissions(file);
    checking.messages(file);
    checking.faults
}
