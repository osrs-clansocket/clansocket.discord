use std::fs::{self, DirBuilder};
#[cfg(unix)]
use std::os::unix::fs::DirBuilderExt;
use std::path::{Path, PathBuf};

use durability::{append_line, read_lines};
use execution::{Change, Plan, Service, read_change, run};

use crate::builders::effect::{place, thing_of};
use crate::builders::request::GUILD;
use crate::converters::identity::is_digits;
use crate::types::fault::Fault;
use crate::types::mutation_history::{Entry, Held, Stood};

const JOURNAL: &str = "journal.jsonl";
const ENDING: &str = "jsonl";
#[cfg(unix)]
const OWNER: u32 = 0o700;

pub struct Journal {
    folder: PathBuf,
}

fn stood(change: Option<&Change>, part: usize) -> Stood {
    let effects = change.iter().flat_map(|change| {
        let effects = change.plan.effects.iter();
        effects.filter(|effect| change.answer(&effect.identity).is_some())
    });
    let mut own = effects.filter_map(|effect| place(&effect.identity));
    Stood {
        made: change
            .and_then(|change| change.answer(&thing_of(part)))
            .map(ToString::to_string),
        is_begun: own.any(|(of, _)| of == part),
    }
}

fn unkept(error: &impl ToString) -> Fault {
    Fault::Unkept {
        reason: error.to_string(),
    }
}

impl Journal {
    pub fn open(state: &Path, guild: &str) -> Result<Self, Fault> {
        if !is_digits(guild) {
            return Err(Fault::Unfit {
                name: GUILD.to_string(),
                expects: "an id of digits".to_string(),
                got: guild.to_string(),
            });
        }
        let folder = state.join(guild);
        let mut builder = DirBuilder::new();
        builder.recursive(true);
        #[cfg(unix)]
        builder.mode(OWNER);
        builder.create(&folder).map_err(|error| unkept(&error))?;
        Ok(Self { folder })
    }

    pub(crate) fn guilds(&self) -> Result<Vec<String>, Fault> {
        let state = self.folder.parent();
        let folders = state.map(fs::read_dir).transpose();
        let folders = folders.map_err(|error| unkept(&error))?;
        let mut found = Vec::new();
        for folder in folders.into_iter().flatten() {
            let name = folder.map_err(|error| unkept(&error))?.file_name();
            found.extend(
                name.to_str()
                    .filter(|name| is_digits(name))
                    .map(ToString::to_string),
            );
        }
        Ok(found)
    }

    pub(crate) fn of(&self, guild: &str) -> Result<Option<Self>, Fault> {
        let folder = self.folder.with_file_name(guild);
        let is_kept = folder.try_exists().map_err(|error| unkept(&error))?;
        Ok(is_kept.then_some(Self { folder }))
    }

    fn record(&self, at_ms: u64) -> PathBuf {
        self.folder.join(format!("change.{at_ms}.{ENDING}"))
    }

    pub fn entries(&self) -> Result<Vec<Entry>, Fault> {
        let held = read_lines(&self.folder.join(JOURNAL), |line| {
            serde_json::from_str::<Entry>(line)
        });
        held.map(|held| held.lines).map_err(|error| unkept(&error))
    }

    pub fn change(&self, at_ms: u64) -> Result<Option<Change>, Fault> {
        read_change(&self.record(at_ms)).map_err(|error| unkept(&error))
    }

    pub fn held(&self) -> Result<Vec<Held>, Fault> {
        let entries = self.entries()?.into_iter();
        let held = entries.map(|entry| {
            let change = self.change(entry.at_ms)?;
            let parts = 0..entry.parts.len();
            Ok(Held {
                stood: parts.map(|part| stood(change.as_ref(), part)).collect(),
                is_whole: change
                    .as_ref()
                    .is_some_and(|change| change.left().is_empty()),
                entry,
            })
        });
        held.collect()
    }

    pub(crate) fn keep(&self, entry: &Entry) -> Result<(), Fault> {
        let held = self.entries()?;
        let at_ms = entry.at_ms;
        if let Some(held) = held.iter().find(|held| held.at_ms == at_ms) {
            return (held == entry).then_some(()).ok_or(Fault::Taken { at_ms });
        }
        let line = serde_json::to_string(entry).map_err(|error| unkept(&error))?;
        append_line(&self.folder.join(JOURNAL), &line, |line| {
            serde_json::from_str::<Entry>(line).is_ok()
        })
        .map_err(|error| unkept(&error))
    }

    pub(crate) fn run(
        &self,
        entry: &Entry,
        plan: &Plan,
        service: &mut impl Service,
    ) -> Result<Change, Fault> {
        run(&self.record(entry.at_ms), plan, service).map_err(|error| unkept(&error))
    }
}
