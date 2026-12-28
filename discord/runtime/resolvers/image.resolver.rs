use serde_json::Value;

use crate::adapters::guild::Server;
use crate::converters::kind::worded;
use crate::readers::image;
use crate::types::argument::Words;
use crate::types::field::Form;
use crate::types::guild::{Live, SERVER};
use crate::types::refusal::Refusal;

const PASSED: &str = "the server has a picture there, and it stays";

impl Server<'_> {
    pub(crate) fn pictured(
        &self,
        live: &Live<'_>,
        file: &Value,
    ) -> Result<(Words, Vec<String>), Refusal> {
        let row = file.get(SERVER).and_then(Value::as_object);
        let (Some(row), Some(held)) = (row, live.rows(SERVER).first()) else {
            return Ok((Words::new(), Vec::new()));
        };
        let mut words = worded(self.kinds, held.kind, row, &[]);
        let mut notes = Vec::new();
        let fields = self.kinds.fields_of(held.kind);
        for field in fields.filter(|field| field.form == Form::Picture) {
            let Some(word) = words.get(&field.name) else {
                continue;
            };
            let key = field.key.as_deref().unwrap_or_default();
            let is_held = held.held.get(key).is_some_and(|value| !value.is_null());
            let is_empty = word.is_empty();
            if is_held && !is_empty {
                notes.push(format!("{SERVER}.{}: {PASSED}", field.name));
            }
            if is_held || is_empty {
                words.remove(&field.name);
            }
        }
        let words = image::given(&self.client, self.kinds, held.kind, &words)?;
        Ok((words, notes))
    }
}
