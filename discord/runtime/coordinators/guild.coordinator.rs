use std::path::{Path, absolute};

use durability::{Rights, replace};
use serde_json::{Map, Value, json};

use crate::adapters::guild::Server;
use crate::builders::guild_capture::{Wanted, filed as file_of};
use crate::readers::guild::queried;
use crate::readers::section::captured;
use crate::types::argument::{Order, Words};
use crate::types::kind::Kinds;
use crate::types::refusal::Refusal;
use crate::types::section::{Capture, Reading, Section};
use durability::stamped;

const EVERY: &str = "all";
const CAPTURE: &str = "state:extract";
const KEPT: &str = "state:dump";
const AUDIT: &str = "audit:run";
const SNAPSHOT: &str = "state:snapshot";
const PAGE: &str = "inspector:snapshot";
const LISTED: &str = "inspector:read";
const PRESET: &str = "preset";
const SECTIONS: &str = "sections";
pub(crate) const OUT: &str = "out";
const SEPARATOR: char = ',';

pub(crate) fn written(path: &str, text: &str) -> Result<Map<String, Value>, Refusal> {
    let unwritten = |reason: String| Refusal::of(format!("{path}: {reason}"));
    let target = absolute(Path::new(path)).map_err(|error| unwritten(error.to_string()))?;
    let is_replaced = target.try_exists();
    let is_replaced = is_replaced.map_err(|error| unwritten(error.to_string()))?;
    replace(&target, text, Rights::Closed).map_err(|error| unwritten(error.to_string()))?;
    Ok(Map::from_iter([
        ("writtenTo".to_string(), json!(target.to_string_lossy())),
        ("replaced".to_string(), json!(is_replaced)),
    ]))
}

pub(crate) fn joined(mut answer: Value, told: Map<String, Value>) -> Value {
    if let Some(answer) = answer.as_object_mut() {
        answer.extend(told);
    }
    answer
}

pub(crate) fn lines(value: &Value) -> String {
    format!("{value:#}\n")
}

fn counted(capture: &Capture, wanted: &[&Section]) -> Map<String, Value> {
    let rows = wanted.iter().map(|section| {
        let count = match capture.rows.get(&section.name) {
            Some(Value::Array(rows)) => json!(rows.len()),
            Some(Value::Null) => json!(0),
            Some(_) => json!(1),
            None => json!("unread"),
        };
        (section.name.clone(), count)
    });
    rows.collect()
}

pub(crate) fn wanted<'held>(
    kinds: &'held Kinds,
    word: Option<&str>,
) -> Result<Vec<&'held Section>, Refusal> {
    let sections = kinds.sections.iter();
    let Some(word) = word else {
        return Ok(sections.filter(|section| !section.apart).collect());
    };
    let names: Vec<&str> = word.split(SEPARATOR).map(str::trim).collect();
    if names.contains(&EVERY) {
        return Ok(sections.collect());
    }
    let known = sections.clone().map(|section| section.name.as_str());
    let known: Vec<&str> = known.collect();
    if let Some(name) = names.iter().find(|name| !known.contains(*name)) {
        let known = known.join(", ");
        return Err(Refusal::of(format!(
            "no section is a {name}. The sections: {known}"
        )));
    }
    let wanted = sections.filter(|section| names.contains(&section.name.as_str()));
    Ok(wanted.collect())
}

impl Server<'_> {
    fn capture(&mut self, values: &Map<String, Value>, at_ms: u64) -> Result<Value, Refusal> {
        let word = |key: &str| values.get(key).and_then(Value::as_str);
        let kinds = self.kinds;
        let wanted = wanted(kinds, word(SECTIONS))?;
        let capture = captured(kinds, &mut self.client, &self.guild, &wanted, values);
        let is_masked = values.get("unmask") != Some(&json!(true));
        let names: Vec<&str> = wanted.iter().map(|section| section.name.as_str()).collect();
        let mut whole = json!({
            "extractedAt": stamped(at_ms),
            "guildId": self.guild,
            "sectionsIncluded": names,
            "maskSecrets": is_masked,
            "unread": capture.unread,
            "capped": capture.capped,
        });
        let counts = counted(&capture, &wanted);
        if let Some(whole) = whole.as_object_mut() {
            whole.extend(capture.rows);
        }
        let path = written(word(OUT).unwrap_or_default(), &lines(&whole))?;
        let answer = json!({
            "maskSecrets": is_masked,
            "counts": counts,
            "unread": capture.unread,
            "capped": capture.capped,
        });
        Ok(joined(answer, path))
    }

    fn dumped(&self, values: &Map<String, Value>) -> Result<Value, Refusal> {
        let kept = self.kept()?;
        let answer = json!({
            "guildId": self.guild,
            "exists": !kept.is_null(),
            "refs": kept,
        });
        let Some(path) = values.get(OUT).and_then(Value::as_str) else {
            return Ok(answer);
        };
        let path = written(path, &lines(&answer))?;
        Ok(joined(answer, path))
    }

    fn snapshot(&mut self, values: &Map<String, Value>) -> Result<Value, Refusal> {
        let word = |key: &str| values.get(key).and_then(Value::as_str);
        let is_on = |key: &str| values.get(key) == Some(&json!(true));
        let layout = self.kinds.layout.as_ref();
        let layout = layout.ok_or_else(|| Refusal::of("no layout is declared"))?;
        let (live, unread) = self.whole(layout)?;
        let wanted = Wanted {
            is_portable: is_on("portable"),
            has_rights: !is_on("bare"),
        };
        let mode = word("mode").unwrap_or(PRESET);
        let (file, mut left) = file_of(self.kinds, &live, mode, wanted);
        left.extend(unread);
        let rows = file.as_object().into_iter().flatten();
        let counts =
            rows.filter_map(|(key, rows)| Some((key.clone(), json!(rows.as_array()?.len()))));
        let counts: Map<String, Value> = counts.collect();
        let path = written(word(OUT).unwrap_or_default(), &lines(&file))?;
        Ok(joined(
            json!({"mode": mode, "counts": counts, "leftOut": left}),
            path,
        ))
    }

    pub(crate) fn read(
        &mut self,
        order: &Order,
        words: &Words,
        at_ms: u64,
        applies: bool,
    ) -> Result<Value, Refusal> {
        let kinds = self.kinds;
        let mut readings = kinds.readings.iter();
        let reading: Option<&Reading> = readings.find(|reading| reading.name == order.name);
        let reading = reading.ok_or_else(|| Refusal::of(format!("no reading {}", order.name)))?;
        let values = queried(kinds, &reading.words, words)?;
        match reading.name.as_str() {
            CAPTURE => self.capture(&values, at_ms),
            KEPT => self.dumped(&values),
            AUDIT => self.audit(&values, at_ms, applies),
            SNAPSHOT => self.snapshot(&values),
            PAGE => self.saved(&values, at_ms),
            LISTED => self.listed(&values),
            name => Err(Refusal::of(format!("no reading {name}"))),
        }
    }
}
