use crate::adapters::guild::Server;
use crate::builders::tie::{proposed, valued};
use crate::readers::tie::{needed, standing};
use crate::types::argument::Words;
use crate::types::mutation::Mutation;
use crate::types::refusal::Refusal;

impl Server<'_> {
    pub(crate) fn tied(
        &mut self,
        name: &str,
        is_set: bool,
        words: &Words,
    ) -> Result<Option<Mutation>, Refusal> {
        let kinds = self.kinds;
        let row = kinds.tied(name);
        let row = row.ok_or_else(|| Refusal::of(format!("no kind {name}")))?;
        let values = valued(kinds, row, words, is_set)?;
        needed(&mut self.client, &self.guild, row, &values)?;
        let held = standing(kinds, &mut self.client, &self.guild, row, &values)?;
        Ok(proposed(kinds, row, is_set, &values, held.as_ref()))
    }
}
