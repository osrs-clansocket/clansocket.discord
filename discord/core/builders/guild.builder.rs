use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use crate::builders::mutation::{create, edit};
use crate::converters::guild::{named, word, worded};
use crate::converters::identity::is_digits;
use crate::types::argument::Words;
use crate::types::fault::Fault;
use crate::types::guild::{
    CATEGORIES, CHANNELS, Compared, Given, Layout, Live, Named, ROLES, Refs, Row, WEBHOOKS,
};
use crate::types::kind::{Kind, Kinds};
use crate::types::mutation::{Mutation, Part, Step};

const ID: &str = "id";
const NAME: &str = "name";
const REF: &str = "ref";
const TYPE: &str = "type";
const CHANNEL: &str = "channel";
const PARENT: &str = "parent_id";
const IN_PLACE: [&str; 2] = ["text", "announcement"];
const USUAL: &str = "text";
const NONE: &str = "null";

pub(crate) struct Gone {
    pub(crate) table: &'static str,
    pub(crate) id: String,
    pub(crate) after: Option<usize>,
    pub(crate) names: Option<String>,
}

pub(crate) struct Making<'held> {
    pub(crate) kinds: &'held Kinds,
    pub(crate) layout: &'held Layout,
    pub(crate) live: &'held Live<'held>,
    pub(crate) file: &'held Value,
    pub(crate) given: &'held Given,
    pub(crate) refs: Refs,
    pub(crate) made: BTreeMap<String, usize>,
    pub(crate) follows: BTreeMap<String, String>,
    pub(crate) touched: BTreeMap<String, usize>,
    pub(crate) tied: BTreeMap<String, BTreeSet<usize>>,
    pub(crate) gone: Vec<Gone>,
    pub(crate) done: Compared,
    pub(crate) faults: Vec<String>,
}

fn texts<'step>(value: &'step Value, found: &mut Vec<&'step str>) {
    match value {
        Value::String(text) => found.push(text),
        Value::Array(rows) => rows.iter().for_each(|row| texts(row, found)),
        Value::Object(rows) => rows.values().for_each(|row| texts(row, found)),
        Value::Null | Value::Bool(_) | Value::Number(_) => {}
    }
}

pub(crate) fn mentioned(step: &Step) -> Vec<&str> {
    let mut found: Vec<&str> = step.id.as_deref().into_iter().collect();
    let values = step.fields.values().chain(step.apart.values());
    values.for_each(|value| texts(value, &mut found));
    found
}

impl<'held> Making<'held> {
    pub(crate) fn of(
        (kinds, layout): (&'held Kinds, &'held Layout),
        live: &'held Live<'held>,
        (file, refs): (&'held Value, Refs),
        given: &'held Given,
    ) -> Self {
        Self {
            kinds,
            layout,
            live,
            file,
            given,
            refs,
            made: BTreeMap::new(),
            follows: BTreeMap::new(),
            touched: BTreeMap::new(),
            tied: BTreeMap::new(),
            gone: Vec::new(),
            done: Compared::default(),
            faults: Vec::new(),
        }
    }

    pub(crate) fn admitted<T>(&mut self, path: &str, made: Result<T, Vec<Fault>>) -> Option<T> {
        match made {
            Ok(made) => Some(made),
            Err(faults) => {
                let faults = faults.iter().map(|fault| format!("{path}: {fault}"));
                self.faults.extend(faults);
                None
            }
        }
    }

    pub(crate) fn push(
        &mut self,
        mutation: Mutation,
        more: BTreeSet<usize>,
        (names, replaces): (Option<String>, Option<String>),
    ) -> usize {
        let step = mentioned(&mutation.step).into_iter();
        let mut grounds = more;
        grounds.extend(step.filter_map(|id| self.made.get(id).copied()));
        let at = self.done.parts.len();
        if let Some(id) = &replaces {
            self.made.insert(id.clone(), at);
        }
        self.done.parts.push(Part {
            mutation,
            grounds: grounds.into_iter().collect(),
            replaces,
            names,
        });
        at
    }

    pub(crate) fn reference(&self, table: &str, name: &str) -> Option<String> {
        self.refs.get(table)?.get(name).cloned()
    }

    pub(crate) fn role(&self, name: &str) -> Option<String> {
        let id = self.reference(ROLES, name);
        let id = id.or_else(|| is_digits(name).then(|| name.to_string()))?;
        let is_here = self.made.contains_key(&id) || self.live.find(ROLES, &id).is_some();
        is_here.then_some(id)
    }

    pub(crate) fn standing(&self, name: &str) -> Option<String> {
        let id = self.reference(CHANNELS, name);
        let id = id.or_else(|| self.reference(CATEGORIES, name));
        let id = id.or_else(|| is_digits(name).then(|| name.to_string()))?;
        let id = self.follows.get(&id).cloned().unwrap_or(id);
        let tables = [CHANNELS, CATEGORIES].iter();
        let mut held = tables.filter_map(|table| self.live.find(table, &id));
        (self.made.contains_key(&id) || held.next().is_some()).then_some(id)
    }

    fn born(&mut self, named: &Named<'_>, kind: &Kind, words: &Words, former: Option<&Row<'_>>) {
        let made = create(self.kinds, kind, words);
        let Some(mut made) = self.admitted(&named.path, made) else {
            return;
        };
        let (table, name) = (named.table, word(named.row, REF));
        let id = format!("1{:016}", self.made.len());
        let rights = self.born_with((table, name), &id, former);
        made.step.fields.extend(rights);
        let title = word(named.row, NAME);
        let live = self.live;
        let is_twin = live.rows(table).iter().any(|row| row.text(NAME) == title);
        if former.is_none() && is_twin {
            let (path, kind) = (&named.path, &kind.name);
            let says = format!("{path}: a {kind} {title:?} stands already, and this is another");
            self.done.notes.push(says);
        }
        let parent = made.step.fields.get(PARENT).and_then(Value::as_str);
        let more = parent.and_then(|parent| self.tied.get(parent)).cloned();
        let title = Some(format!("{table}/{name}"));
        let marks = (title.clone(), Some(id.clone()));
        let at = self.push(made, more.unwrap_or_default(), marks);
        let rows = self.refs.entry(table.to_string()).or_default();
        rows.insert(name.to_string(), id.clone());
        if let Some(former) = former.map(|row| row.text(ID).to_string()) {
            self.follows.insert(former.clone(), id);
            self.gone.push(Gone {
                table,
                id: former,
                after: Some(at),
                names: title,
            });
        }
    }

    fn kind_of(&self, named: &Named<'_>, found: Option<&Row<'held>>) -> Option<&'held Kind> {
        if named.table != CHANNELS {
            return self.layout.kind_of(self.kinds, named.table);
        }
        match (word(named.row, TYPE), found) {
            ("", Some(row)) => Some(row.kind),
            ("", None) => self.kinds.named(USUAL),
            (name, _) => self.kinds.named(name),
        }
    }

    fn changed(&mut self, named: &Named<'_>, kind: &Kind, mut words: Words, row: &Row<'_>) {
        let own = row.kind.own.as_ref();
        let own = own.filter(|own| row.held.get(&own.key) != Some(&own.value));
        if let Some(own) = own {
            let says = format!("{}: it stays as it is. Its reason: {}", named.path, own.says);
            self.done.notes.push(says);
            return;
        }
        if row.kind.name != kind.name {
            let pair = [row.kind.name.as_str(), kind.name.as_str()];
            if !pair.iter().all(|name| IN_PLACE.contains(name)) {
                self.born(named, kind, &words, Some(row));
                return;
            }
            words.insert(TYPE.to_string(), kind.name.clone());
        }
        let made = edit(self.kinds, row.kind, &row.held, &words);
        if let Some(made) = self.admitted(&named.path, made).flatten() {
            let at = self.push(made, BTreeSet::new(), (None, None));
            self.touched.insert(row.text(ID).to_string(), at);
        }
    }

    fn thing(&mut self, named: &Named<'_>) {
        let live = self.live;
        let id = self.reference(named.table, word(named.row, REF));
        let found = id.and_then(|id| live.find(named.table, &id));
        let Some(kind) = self.kind_of(named, found) else {
            let asked = word(named.row, TYPE);
            self.faults.push(format!("{}: no kind {asked:?}", named.path));
            return;
        };
        let mut words = worded(self.kinds, kind, named.row, self.layout.keys(named.table));
        if named.table == CHANNELS {
            let parent = named.parent.and_then(|name| self.reference(CATEGORIES, name));
            let is_housed = found.is_some_and(|row| !row.text(PARENT).is_empty());
            let parent = parent.or_else(|| is_housed.then(|| NONE.to_string()));
            words.extend(parent.map(|parent| ("parent".to_string(), parent)));
        }
        if named.table == WEBHOOKS {
            let Some(place) = self.standing(word(named.row, CHANNEL)) else {
                self.faults.push(format!("{}: its channel is unknown", named.path));
                return;
            };
            words.insert(CHANNEL.to_string(), place);
        }
        match found {
            Some(row) => self.changed(named, kind, words, row),
            None => self.born(named, kind, &words, None),
        }
    }

    fn things(&mut self, table: &str) {
        for named in named(self.file).iter().filter(|named| named.table == table) {
            self.thing(named);
        }
    }

    pub(crate) fn compared(mut self) -> Result<Compared, Vec<String>> {
        self.things(ROLES);
        self.things(CATEGORIES);
        self.rights_on(CATEGORIES);
        self.things(CHANNELS);
        self.rights_on(CHANNELS);
        self.unplaced();
        self.settled();
        self.greeted();
        self.said();
        self.things(WEBHOOKS);
        self.cleared();
        if self.faults.is_empty() {
            Ok(self.done)
        } else {
            Err(self.faults)
        }
    }
}
