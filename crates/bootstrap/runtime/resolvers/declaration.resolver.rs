use std::cell::RefCell;
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::time::SystemTime;

use serde::de::DeserializeOwned;
use serde_json::Value;

use crate::readers::file::present;
use crate::readers::json::{self, ReadError, staged_names, staged_text};
use crate::resolvers::setting::{Answers, ROOT, composed};
use crate::resolvers::setting_scope::{Opens, opened};

pub type Join = fn(&mut Value, &str, &Value) -> Result<(), String>;

type Marked = (PathBuf, u64, SystemTime);
type Parsed = Rc<Vec<(String, Value)>>;

thread_local! {
    static PARSED: RefCell<Option<(Vec<Marked>, Parsed)>> = const { RefCell::new(None) };
}

#[derive(Debug, Clone, Copy)]
pub struct Parts {
    pub folder: &'static str,
    pub suffix: &'static str,
    pub join: Join,
}

#[derive(Debug, Clone, Copy)]
pub struct Shipped {
    pub subject: &'static str,
    pub name: &'static str,
    pub path: &'static str,
    absent: &'static str,
    parts: Option<Parts>,
}

#[macro_export]
macro_rules! shipped {
    ($subject:literal) => {
        $crate::Shipped::at(
            $subject,
            concat!($subject, ".declaration.json"),
            concat!(
                env!("CARGO_MANIFEST_DIR"),
                "/core/declarations/",
                $subject,
                ".declaration.json"
            ),
            include_str!(concat!(
                env!("CARGO_MANIFEST_DIR"),
                "/core/declarations/",
                $subject,
                ".declaration.json"
            )),
        )
    };
}

pub const NAME: Shipped = shipped!("name");

const ANSWERS_KEY: &str = "layers";
const OPENS_KEY: &str = "opens";

fn taken<T: DeserializeOwned + Default>(value: &mut Value, key: &str) -> serde_json::Result<T> {
    let held = value.as_object_mut().and_then(|fields| fields.remove(key));
    let read = held.map(serde_json::from_value).transpose();
    read.map(Option::unwrap_or_default)
}

impl Parts {
    fn names(&self) -> Result<BTreeSet<String>, ReadError> {
        let folder = Path::new(self.folder);
        if let Some(listed) = staged_text(folder) {
            return Ok(listed.lines().map(str::to_string).collect());
        }
        let unread = |error| ReadError::Io(folder.to_path_buf(), error);
        let mut names: BTreeSet<String> = staged_names(folder).into_iter().collect();
        for entry in present(std::fs::read_dir(folder))
            .map_err(unread)?
            .into_iter()
            .flatten()
        {
            let name = entry.map_err(unread)?.file_name();
            names.insert(name.to_string_lossy().into_owned());
        }
        names.retain(|name| name.ends_with(self.suffix));
        Ok(names)
    }

    pub fn texts(&self) -> Result<Vec<(String, String)>, ReadError> {
        let folder = Path::new(self.folder);
        self.names()?
            .into_iter()
            .map(|name| json::text(&folder.join(&name)).map(|text| (name, text)))
            .collect()
    }

    fn marks(&self) -> Result<Option<Vec<Marked>>, ReadError> {
        let folder = Path::new(self.folder);
        if staged_text(folder).is_some() || !staged_names(folder).is_empty() {
            return Ok(None);
        }
        let marked = |name: &String| {
            let path = folder.join(name);
            let read = std::fs::metadata(&path)
                .and_then(|found| Ok((path.clone(), found.len(), found.modified()?)));
            read.map_err(|error| ReadError::Io(path, error))
        };
        self.names()?
            .iter()
            .map(marked)
            .collect::<Result<_, _>>()
            .map(Some)
    }

    fn parsed(&self) -> Result<Parsed, ReadError> {
        let marks = self.marks()?;
        let standing = PARSED.with_borrow(|kept| {
            let (held, parsed) = kept.as_ref()?;
            (Some(held) == marks.as_ref()).then(|| Rc::clone(parsed))
        });
        if let Some(parsed) = standing {
            return Ok(parsed);
        }
        let parts: Result<Vec<(String, Value)>, ReadError> = self
            .texts()?
            .into_iter()
            .map(|(name, text)| match serde_json::from_str(&text) {
                Ok(part) => Ok((name, part)),
                Err(error) => Err(ReadError::Parse(Path::new(self.folder).join(name), error)),
            })
            .collect();
        let parsed: Parsed = Rc::new(parts?);
        if let Some(marks) = marks {
            PARSED.set(Some((marks, Rc::clone(&parsed))));
        }
        Ok(parsed)
    }

    fn joined(&self, value: &mut Value) -> Result<(), ReadError> {
        for (name, part) in self.parsed()?.iter() {
            let identity = name.strip_suffix(self.suffix).unwrap_or(name);
            (self.join)(value, identity, part).map_err(|refused| {
                ReadError::Refused(Path::new(self.folder).join(name), vec![refused])
            })?;
        }
        Ok(())
    }
}

impl Shipped {
    #[must_use]
    pub const fn at(
        subject: &'static str,
        name: &'static str,
        path: &'static str,
        absent: &'static str,
    ) -> Self {
        Self {
            subject,
            name,
            path,
            absent,
            parts: None,
        }
    }

    #[must_use]
    pub const fn with(self, parts: Parts) -> Self {
        Self {
            parts: Some(parts),
            ..self
        }
    }

    pub fn text(&self) -> Result<String, ReadError> {
        if let Some(staged) = staged_text(Path::new(self.path)) {
            return Ok(staged);
        }
        let read = present(std::fs::read_to_string(self.path))
            .map_err(|error| ReadError::Io(PathBuf::from(self.path), error))?;
        Ok(read.unwrap_or_else(|| self.absent.to_string()))
    }

    pub fn whole(&self) -> Result<String, ReadError> {
        let mut whole = self.text()?;
        if let Some(parts) = self.parts {
            for (name, text) in parts.texts()? {
                whole.push_str(&name);
                whole.push_str(&text);
            }
        }
        Ok(whole)
    }

    fn answered(&self) -> Result<(Value, Answers, Opens), ReadError> {
        let parsed = |error| ReadError::Parse(PathBuf::from(self.name), error);
        let mut value: Value = serde_json::from_str(&self.text()?).map_err(parsed)?;
        let answers = taken(&mut value, ANSWERS_KEY).map_err(parsed)?;
        let opens = taken(&mut value, OPENS_KEY).map_err(parsed)?;
        if let Some(parts) = self.parts {
            parts.joined(&mut value)?;
        }
        Ok((value, answers, opens))
    }

    pub fn received(
        &self,
        held: Option<&Value>,
        (scope, layer): (&str, &Value),
    ) -> Result<(Value, Vec<String>), ReadError> {
        let (_, answers, opens) = self.answered()?;
        let mut refused = Vec::new();
        let mut value = held.cloned().unwrap_or_default();
        if let Some(admitted) = opened((layer, ROOT), scope, &opens, &mut refused) {
            composed(&mut value, &admitted, ROOT, &answers, &mut refused);
        }
        Ok((value, refused))
    }

    pub fn shipped<T: DeserializeOwned>(&self) -> Result<T, ReadError> {
        serde_json::from_value(self.answered()?.0)
            .map_err(|error| ReadError::Parse(PathBuf::from(self.name), error))
    }

    fn resolved(&self, settings: &Value) -> Result<(Value, Vec<String>), ReadError> {
        let (mut value, answers, _) = self.answered()?;
        let mut conflicts = Vec::new();
        if let Some(layer) = settings.get(self.subject) {
            composed(&mut value, layer, ROOT, &answers, &mut conflicts);
        }
        Ok((value, conflicts))
    }

    pub fn layered<T: DeserializeOwned>(&self, settings: &Value) -> Result<T, ReadError> {
        let (value, conflicts) = self.resolved(settings)?;
        if !conflicts.is_empty() {
            return Err(ReadError::Refused(PathBuf::from(self.name), conflicts));
        }
        serde_json::from_value(value)
            .map_err(|error| ReadError::Parse(PathBuf::from(self.name), error))
    }
}
