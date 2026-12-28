use std::collections::BTreeSet;

use serde_json::Value;

use crate::builders::guild::{Gone, Making};
use crate::builders::mutation::mentioned;
use crate::builders::removal::delete;
use crate::converters::guild::{named, rows, word};
use crate::types::guild::{CATEGORIES, CHANNELS, Named, ROLES, Row, WEBHOOKS};
use crate::types::kind::Kind;
use crate::types::mutation::{Act, Content};

const ID: &str = "id";
const NAME: &str = "name";
const PARENT: &str = "parent_id";
const DELETE: &str = "delete";
const POSITION: &str = "position";
const MANAGED: &str = "managed";
const ORDER: [&str; 4] = [WEBHOOKS, CHANNELS, CATEGORIES, ROLES];

fn position(value: Option<&Value>) -> i64 {
    value.and_then(Value::as_i64).unwrap_or_default()
}

impl Making<'_> {
    fn claimed(&self) -> BTreeSet<String> {
        let named = named(self.file);
        let own = named.iter().filter_map(|row| row.row.get(ID)?.as_str());
        let own = own.map(ToString::to_string);
        let refs = named
            .iter()
            .filter_map(|row| self.reference(row.table, word(row.row, "ref")));
        own.chain(refs).chain([self.live.guild.clone()]).collect()
    }

    fn drop(&mut self, table: &'static str, id: &str) {
        if !self.gone.iter().any(|gone| gone.id == id) {
            self.gone.push(Gone {
                table,
                id: id.to_string(),
                after: None,
                names: None,
            });
        }
    }

    fn asked(&mut self, claimed: &BTreeSet<String>) {
        let live = self.live;
        let spec = self.file.get(DELETE).unwrap_or(&Value::Null);
        for table in [CHANNELS, CATEGORIES, ROLES] {
            for id in rows(spec, table).iter().filter_map(Value::as_str) {
                if claimed.contains(id) {
                    let says = format!("{DELETE}.{table}: {id} stands in the file as well");
                    self.faults.push(says);
                } else if live.find(table, id).is_some() {
                    self.drop(table, id);
                }
            }
        }
        let categories = rows(spec, CATEGORIES).iter().filter_map(Value::as_str);
        let categories: BTreeSet<&str> = categories.collect();
        for row in live.rows(CHANNELS) {
            let id = row.text(ID);
            if categories.contains(row.text(PARENT)) && !claimed.contains(id) {
                self.drop(CHANNELS, id);
            }
        }
    }

    fn swept(&mut self, claimed: &BTreeSet<String>) {
        let live = self.live;
        let given = self.file.get("policy");
        let managed = live.rows(ROLES).iter();
        let managed = managed.filter(|row| row.held.get(MANAGED) == Some(&Value::Bool(true)));
        let above = managed.map(|row| position(row.held.get(POSITION))).max();
        for (policy, usual) in &self.layout.policy {
            let asked = given.and_then(|given| given.get(policy)?.as_str());
            if asked.unwrap_or(usual) != DELETE {
                continue;
            }
            let table = ORDER.into_iter();
            let mut table = table.filter(|table| policy.to_lowercase().ends_with(table));
            let Some(table) = table.next() else { continue };
            for row in live.rows(table) {
                let is_below = position(row.held.get(POSITION)) < above.unwrap_or(-1);
                let is_own = row.kind.own.as_ref();
                let is_own = is_own.is_none_or(|own| row.held.get(&own.key) == Some(&own.value));
                let is_free = table != ROLES || is_below;
                if is_free && is_own && !claimed.contains(row.text(ID)) {
                    self.drop(table, row.text(ID));
                }
            }
        }
    }

    fn emptied(&mut self, id: &str, name: &str) -> Option<BTreeSet<usize>> {
        let live = self.live;
        let mut grounds = BTreeSet::new();
        let inside = live.rows(CHANNELS).iter();
        for row in inside.filter(|row| row.text(PARENT) == id) {
            let part = self.touched.get(row.text(ID)).copied();
            let is_out = part.is_some_and(|at| {
                let step = &self.done.parts[at].mutation.step;
                step.act == Act::Delete || step.fields.contains_key(PARENT)
            });
            let Some(at) = part.filter(|_| is_out) else {
                let says = format!("the category {name} stays: it holds {}", row.text(NAME));
                self.done.notes.push(says);
                return None;
            };
            grounds.insert(at);
        }
        Some(grounds)
    }

    fn removed(&mut self, gone: Gone) {
        let live = self.live;
        let Some(row) = live.find(gone.table, &gone.id) else {
            return;
        };
        let mut grounds = BTreeSet::from_iter(gone.after);
        let content = self.given.contents.get(&gone.id).copied();
        let mut content = content.unwrap_or(Content::Unread);
        if gone.table == CATEGORIES {
            let Some(inner) = self.emptied(&gone.id, row.text(NAME)) else {
                return;
            };
            grounds.extend(inner);
            content = Content::Empty;
        }
        for (at, part) in self.done.parts.iter().enumerate() {
            let mut inverse = part.mutation.inverse.iter().flat_map(mentioned);
            if inverse.any(|id| id == gone.id) {
                grounds.insert(at);
            }
        }
        let made = delete(self.kinds, row.kind, &row.held, content);
        if let Some(made) = self.admitted(DELETE, made) {
            let at = self.push(made, grounds, (gone.names, None));
            let name = format!("{} {}", row.kind.noun, row.text(NAME));
            self.touched.insert(gone.id.clone(), at);
            self.done.deletes.insert(gone.id, name);
        }
    }

    pub(crate) fn stays(&mut self, named: &Named<'_>, kind: &Kind, row: &Row<'_>) {
        let (path, held, asked) = (&named.path, &row.kind.name, &kind.name);
        let says = format!(
            "{path}: it stays a {held}. The change to {asked} deletes it, and --skipDelete leaves that out"
        );
        self.done.notes.push(says);
    }

    pub(crate) fn cleared(&mut self) {
        if self.given.keeps {
            self.gone.clear();
            return;
        }
        let claimed = self.claimed();
        self.asked(&claimed);
        if self.given.sweeps {
            self.swept(&claimed);
        }
        let mut gone = std::mem::take(&mut self.gone);
        gone.sort_by_key(|gone| ORDER.iter().position(|table| *table == gone.table));
        for gone in gone {
            self.removed(gone);
        }
    }
}
